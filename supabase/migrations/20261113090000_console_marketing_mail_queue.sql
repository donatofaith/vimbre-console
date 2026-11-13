-- Consent-aware, opt-in only Brevo deliveries. Never mail a past broadcast.
create table if not exists private.console_marketing_email_queue (
 id uuid primary key default gen_random_uuid(),
 broadcast_id uuid not null references public.console_broadcasts(id) on delete cascade,
 recipient_id uuid not null references auth.users(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','sending','accepted','failed','suppressed')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 accepted_at timestamptz, lease_token uuid,lease_until timestamptz,
 attempts integer not null default 0,
 unique(broadcast_id,recipient_id)
);
revoke all on private.console_marketing_email_queue from public,anon,authenticated;
create index if not exists console_marketing_queue_status_idx on private.console_marketing_email_queue(status,created_at);

create or replace function public.console_marketing_mail_service(
 p_action text,p_hash text,p_id uuid default null,p_lease uuid default null,p_status text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare q private.console_marketing_email_queue; rec record;
begin
 if auth.jwt()->>'role' is distinct from 'service_role'
  or p_hash !~ '^[a-f0-9]{64}$'
  or not exists(select 1 from private.task_delivery_config where singleton and token_hash=p_hash)
  then raise insufficient_privilege;end if;
 if p_action='claim' then
  update private.console_marketing_email_queue set status='failed',updated_at=now()
   where status='sending' and lease_until<now();
  for q in select * from private.console_marketing_email_queue
    where status='pending' order by created_at for update skip locked limit 15 loop
    select p.email,coalesce(nullif(split_part(btrim(p.full_name),' ',1),''),'there') first_name,
      c.name company_name,b.title,b.body,b.link,pref.unsubscribe_token
    into rec
    from public.profiles p join public.companies c on c.id=p.company_id
    join public.console_broadcasts b on b.id=q.broadcast_id
    join private.console_contact_preferences pref on pref.user_id=p.id
    join auth.users a on a.id=p.id
    where p.id=q.recipient_id and p.active and pref.email_consent='subscribed'
      and a.email_confirmed_at is not null and (a.banned_until is null or a.banned_until<now())
      and b.email_enabled and b.status='sent' and b.sent_at is not null
      and (b.expires_at is null or b.expires_at>now())
      and exists(select 1 from public.staff_members s where s.user_id=coalesce(b.confirmed_by,b.created_by) and s.active and s.role='owner');
    if not found then
      update private.console_marketing_email_queue set status='suppressed',updated_at=now() where id=q.id;
      continue;
    end if;
    update private.console_marketing_email_queue set status='sending',updated_at=now(),attempts=attempts+1,
      lease_token=gen_random_uuid(),lease_until=now()+interval '3 minutes'
      where id=q.id returning * into q;
    return jsonb_build_object('id',q.id,'lease',q.lease_token,'email',rec.email,
       'first_name',rec.first_name,'company_name',rec.company_name,
       'title',replace(replace(rec.title,'{first_name}',rec.first_name),'{company_name}',rec.company_name),
       'body',replace(replace(rec.body,'{first_name}',rec.first_name),'{company_name}',rec.company_name),
       'link',rec.link,'unsubscribe_token',rec.unsubscribe_token);
  end loop;
  return null;
 elsif p_action='finish' and p_status in ('accepted','failed') then
  update private.console_marketing_email_queue set status=p_status,updated_at=now(),
   accepted_at=case when p_status='accepted' then now() end,lease_until=null,lease_token=null
   where id=p_id and lease_token=p_lease and status='sending';
  return jsonb_build_object('ok',found);
 end if;
 raise exception 'Invalid marketing mail action';
end $$;
revoke all on function public.console_marketing_mail_service(text,text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.console_marketing_mail_service(text,text,uuid,uuid,text) to service_role;

CREATE OR REPLACE FUNCTION private.console_deliver_broadcasts()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.console_broadcasts;r record;n integer:=0;
begin
 for b in select * from public.console_broadcasts where status='scheduled' and scheduled_at<=now() and (expires_at is null or expires_at>now()) order by scheduled_at for update skip locked limit 10 loop
  -- Membership changes revoke queued delivery rights, including removal of a sender.
  if not exists(select 1 from public.staff_members s where s.user_id=coalesce(b.confirmed_by,b.created_by) and s.active and (s.role='owner' or (s.role='customer_success' and b.audience='company') or (s.role='support' and b.audience='person' and exists(select 1 from public.console_support_tickets t where t.id=b.ticket_id and t.customer_user_id::text=b.audience_value)))) then continue;end if;
  for r in select q.* from private.console_broadcast_recipients q join public.profiles p on p.id=q.recipient_id and p.company_id=q.company_id and p.active where q.broadcast_id=b.id and q.delivered_at is null order by q.recipient_id for update of q skip locked limit 200 loop
   insert into private.console_user_notifications(recipient_id,company_id,title,body,link,kind,source_id,expires_at)values(r.recipient_id,r.company_id,replace(replace(b.title,'{first_name}',r.first_name),'{company_name}',r.company_name),replace(replace(b.body,'{first_name}',r.first_name),'{company_name}',r.company_name),b.link,'broadcast',b.id,b.expires_at) on conflict do nothing;
   if b.email_enabled then
    insert into private.console_marketing_email_queue(broadcast_id,recipient_id)
      select b.id,r.recipient_id from private.console_contact_preferences pref
      where pref.user_id=r.recipient_id and pref.email_consent='subscribed'
      on conflict(broadcast_id,recipient_id) do nothing;
   end if;
   update private.console_broadcast_recipients set delivered_at=now() where broadcast_id=b.id and recipient_id=r.recipient_id;n:=n+1;
  end loop;
  if not exists(select 1 from private.console_broadcast_recipients q join public.profiles p on p.id=q.recipient_id and p.company_id=q.company_id and p.active where q.broadcast_id=b.id and q.delivered_at is null) then update public.console_broadcasts set status='sent',sent_at=now() where id=b.id;end if;
 end loop;
 return n;
end $function$
;
CREATE OR REPLACE FUNCTION private.console_delivery_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$begin
 perform private.console_deliver_broadcasts();
 if exists(select 1 from private.console_mail_queue where status='pending') then
 perform net.http_post(url:='https://ijyjrooarwoafkykvzjp.supabase.co/functions/v1/console-support-mail',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='myday_dispatch_token')),body:='{}'::jsonb,timeout_milliseconds:=10000);
 end if;
 if exists(select 1 from private.console_marketing_email_queue where status='pending') then
  perform net.http_post(
   url:='https://ijyjrooarwoafkykvzjp.supabase.co/functions/v1/console-marketing-mail',
   headers:=jsonb_build_object('Content-Type','application/json',
     'Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='myday_dispatch_token')),
   body:='{}'::jsonb,timeout_milliseconds:=10000);
 end if;
end $function$
;
