-- Record Brevo SMTP acceptance separately from confirmed recipient-server delivery.
-- Do not requeue or resend existing emails: historic accepted responses remain unconfirmed.
ALTER TABLE private.console_marketing_email_queue
 ADD COLUMN IF NOT EXISTS provider_message_id text,
 ADD COLUMN IF NOT EXISTS delivery_status text,
 ADD COLUMN IF NOT EXISTS delivery_event_at timestamptz,
 ADD COLUMN IF NOT EXISTS delivered_at timestamptz,
 ADD COLUMN IF NOT EXISTS delivery_reason text;
UPDATE private.console_marketing_email_queue
 SET delivery_status=CASE status WHEN 'accepted' THEN 'accepted' WHEN 'failed' THEN 'failed'
   WHEN 'suppressed' THEN 'suppressed' ELSE 'pending' END
 WHERE delivery_status IS NULL;
ALTER TABLE private.console_marketing_email_queue
 ALTER COLUMN delivery_status SET DEFAULT 'pending',
 ALTER COLUMN delivery_status SET NOT NULL;
ALTER TABLE private.console_marketing_email_queue
 ADD CONSTRAINT console_marketing_delivery_status_check
 CHECK (delivery_status IN ('pending','accepted','delivered','soft_bounce','hard_bounce','deferred','blocked','invalid','error','spam','failed','suppressed'));
CREATE UNIQUE INDEX IF NOT EXISTS console_marketing_brevo_message_uidx
 ON private.console_marketing_email_queue(provider_message_id)
 WHERE provider_message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS console_marketing_broadcast_delivery_idx
 ON private.console_marketing_email_queue(broadcast_id,delivery_status);

-- Generate an independent secret entirely inside Vault; never place it in source code.
DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name='vimbre_brevo_delivery_hook') THEN
  PERFORM vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),
   'vimbre_brevo_delivery_hook','Brevo authenticated transactional delivery events');
 END IF;
END $$;

-- Only the Edge Function's service_role can read the webhook registration token,
-- and only after proving possession of the already deployed internal dispatch secret.
CREATE OR REPLACE FUNCTION public.console_brevo_delivery_setup(p_bootstrap text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role'
  OR p_bootstrap IS NULL
  OR length(p_bootstrap)<>64
  OR p_bootstrap IS DISTINCT FROM
   (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='myday_dispatch_token')
 THEN RAISE insufficient_privilege; END IF;
 RETURN (SELECT decrypted_secret FROM vault.decrypted_secrets
   WHERE name='vimbre_brevo_delivery_hook');
END $$;
REVOKE ALL ON FUNCTION public.console_brevo_delivery_setup(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.console_brevo_delivery_setup(text) TO service_role;

-- The worker saves Brevo's real messageId. Existing accepted emails with no ID
-- remain labelled Accepted, not Delivered. No automatic retry on ambiguous failures.
CREATE OR REPLACE FUNCTION public.console_marketing_mail_finish(
 p_hash text,p_id uuid,p_lease uuid,p_status text,p_message_id text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE matched integer;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role'
  OR p_hash !~ '^[a-f0-9]{64}$'
  OR NOT EXISTS (SELECT 1 FROM private.task_delivery_config
      WHERE singleton AND token_hash=p_hash)
 THEN RAISE insufficient_privilege; END IF;
 IF p_status NOT IN ('accepted','failed') OR
   (p_status='accepted' AND (p_message_id IS NULL OR length(p_message_id) NOT BETWEEN 5 AND 500))
 THEN RETURN jsonb_build_object('ok',false,'code','invalid_input'); END IF;
 UPDATE private.console_marketing_email_queue
 SET status=p_status,updated_at=now(),
  accepted_at=CASE WHEN p_status='accepted' THEN now() ELSE NULL END,
  provider_message_id=CASE WHEN p_status='accepted'
       THEN COALESCE(provider_message_id,p_message_id) ELSE provider_message_id END,
  delivery_status=CASE WHEN delivery_event_at IS NOT NULL THEN delivery_status ELSE p_status END,
  lease_until=NULL,lease_token=NULL
 WHERE id=p_id AND lease_token=p_lease AND status='sending'
   AND (provider_message_id IS NULL OR provider_message_id=p_message_id);
 GET DIAGNOSTICS matched=ROW_COUNT;
 RETURN jsonb_build_object('ok',matched=1);
END $$;
REVOKE ALL ON FUNCTION public.console_marketing_mail_finish(text,uuid,uuid,text,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.console_marketing_mail_finish(text,uuid,uuid,text,text)
 TO service_role;

-- Authenticate each webhook at the database boundary, and enforce both ID and
-- recipient-email matching. Unknown events must never modify a customer email.
CREATE OR REPLACE FUNCTION public.console_brevo_delivery_event(
 p_token text,p_queue_id uuid,p_message_id text,p_email text,
 p_event text,p_reason text,p_event_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE q private.console_marketing_email_queue;
        mapped text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role'
  OR p_token IS NULL OR p_token !~ '^[a-f0-9]{64}$'
  OR p_token IS DISTINCT FROM
      (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='vimbre_brevo_delivery_hook')
 THEN RAISE insufficient_privilege; END IF;
 mapped:=lower(coalesce(p_event,''));
 IF mapped NOT IN ('delivered','hard_bounce','soft_bounce','deferred',
                    'blocked','invalid','error','spam')
 THEN RETURN jsonb_build_object('ok',false,'code','ignored_event'); END IF;
 IF p_email IS NULL OR length(p_email)>320 OR
    (p_queue_id IS NULL AND nullif(p_message_id,'') IS NULL)
 THEN RETURN jsonb_build_object('ok',false,'code','invalid_event'); END IF;
 SELECT mail.* INTO q
 FROM private.console_marketing_email_queue mail
 JOIN public.profiles recipient ON recipient.id=mail.recipient_id
 WHERE lower(recipient.email)=lower(p_email)
  AND (mail.provider_message_id=p_message_id OR (p_queue_id=mail.id
     AND (mail.provider_message_id IS NULL OR mail.provider_message_id=p_message_id)))
 FOR UPDATE OF mail;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'code','unmatched'); END IF;
 IF p_event_at IS NOT NULL AND
  (p_event_at<q.created_at-interval '10 minutes' OR
   p_event_at>now()+interval '10 minutes')
 THEN RETURN jsonb_build_object('ok',false,'code','invalid_time'); END IF;
 IF q.delivery_event_at IS NOT NULL AND
    coalesce(p_event_at,now())<q.delivery_event_at
 THEN RETURN jsonb_build_object('ok',true,'code','older_event'); END IF;
 IF q.delivery_status='delivered' AND mapped='deferred'
 THEN RETURN jsonb_build_object('ok',true,'code','already_delivered'); END IF;
 UPDATE private.console_marketing_email_queue
 SET provider_message_id=coalesce(provider_message_id,nullif(p_message_id,'')),
  delivery_status=mapped,delivery_event_at=coalesce(p_event_at,now()),
  delivered_at=CASE WHEN mapped='delivered' THEN coalesce(p_event_at,now())
                    ELSE delivered_at END,
  delivery_reason=CASE WHEN mapped IN ('delivered') THEN NULL
       ELSE left(nullif(btrim(coalesce(p_reason,'')),''),500) END,
  updated_at=now()
 WHERE id=q.id;
 RETURN jsonb_build_object('ok',true,'code','recorded');
END $$;
REVOKE ALL ON FUNCTION public.console_brevo_delivery_event(text,uuid,text,text,text,text,timestamptz)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.console_brevo_delivery_event(text,uuid,text,text,text,text,timestamptz)
 TO service_role;

-- Signed-in MFA-verified Console owners can see counts, not recipient email addresses.
CREATE OR REPLACE FUNCTION public.console_marketing_delivery_summary()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE gate jsonb; uid uuid:=auth.uid(); result jsonb;
BEGIN
 gate:=private.console_request('self','',0);
 IF NOT coalesce((gate->>'ok')::boolean,false) THEN RETURN gate; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.staff_members
   WHERE user_id=uid AND active AND role='owner')
 THEN RETURN jsonb_build_object('ok',false,'code','access_denied'); END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(s)),'[]'::jsonb) INTO result FROM (
  SELECT q.broadcast_id,
   count(*)::integer AS total,
   count(*) FILTER(WHERE q.delivery_status='delivered')::integer AS delivered,
   count(*) FILTER(WHERE q.delivery_status IN ('hard_bounce','soft_bounce'))::integer AS bounced,
   count(*) FILTER(WHERE q.delivery_status IN ('failed','blocked','invalid','error','spam'))::integer AS failed,
   count(*) FILTER(WHERE q.delivery_status='deferred')::integer AS deferred,
   count(*) FILTER(WHERE q.delivery_status='accepted')::integer AS accepted,
   count(*) FILTER(WHERE q.delivery_status IN ('pending','suppressed'))::integer AS pending
  FROM private.console_marketing_email_queue q
  JOIN public.console_broadcasts b ON b.id=q.broadcast_id
  GROUP BY q.broadcast_id
  ORDER BY max(b.created_at) DESC LIMIT 100
 ) s;
 RETURN jsonb_build_object('ok',true,'data',result);
END $$;
REVOKE ALL ON FUNCTION public.console_marketing_delivery_summary() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.console_marketing_delivery_summary() TO authenticated;
