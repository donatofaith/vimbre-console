-- Finance receipt policies already call this helper for SELECT, INSERT and DELETE.
-- Keep it read-only: storage operations must not revive or extend a Console session.
CREATE OR REPLACE FUNCTION private.console_finance_allowed()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
 WITH identity AS MATERIALIZED (SELECT private.console_identity() AS claims)
 SELECT EXISTS (
   SELECT 1
   FROM identity i
   JOIN public.staff_members m ON m.user_id=(i.claims->>'user_id')::uuid
   JOIN public.staff_console_sessions s ON s.user_id=m.user_id
     AND s.session_id=(i.claims->>'session_id')::uuid
   WHERE m.active AND m.role IN ('owner','finance')
     AND i.claims->>'aal'='aal2'
     AND COALESCE((i.claims->>'confirmed')::boolean,false)
     AND COALESCE((i.claims->>'valid')::boolean,false)
     AND NOT s.revoked
     AND s.last_activity_at>now()-interval '2 hours'
 );
$function$;
