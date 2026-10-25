create function private.console_mail_service(p_action text,p_hash text,p_id uuid default null,p_lease uuid default null,p_status text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare q private.console_mail_queue;r jsonb;
begin
 if auth.jwt()->>'role' is distinct from 'service_role' or not exists(select 1 from private.task_delivery_config where singleton and token_hash=p_hash) then raise insufficient_privilege;end if;
 if p_action='claim' then
  -- A timed-out send is ambiguous; never resend it blindly after the worker vanishes.
  update private.console_mail_queue set status='failed' where status='sending' and lease_until<now();
  select * into q from private.console_mail_queue where status='pending' order by created_at for update skip locked limit 1;
  if not found then return null;end if;
  if not exists(select 1 from public.profiles p join public.console_support_tickets t on t.customer_user_id=p.id and t.company_id=p.company_id where p.id=q.recipient_id and p.active and t.id=q.ticket_id) then update private.console_mail_queue set status='failed' where id=q.id;return null;end if;
  update private.console_mail_queue set status='sending',attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '3 minutes' where id=q.id returning * into q;
  select jsonb_build_object('id',q.id,'lease',q.lease_token,'email',p.email,'name',p.full_name,'ticket_id',t.id,'ticket_number',t.ticket_number) into r from public.profiles p join public.console_support_tickets t on t.id=q.ticket_id where p.id=q.recipient_id;
  return r;
 elsif p_action='finish' and p_status in ('accepted','failed') then
  update private.console_mail_queue set status=p_status,accepted_at=case when p_status='accepted' then now() end,lease_until=null where id=p_id and lease_token=p_lease and status='sending';
  return jsonb_build_object('ok',found);
 end if;
 raise exception 'Invalid mail action';
end $$;
revoke all on function private.console_mail_service(text,text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function private.console_mail_service(text,text,uuid,uuid,text) to service_role;
create function public.console_mail_service(p_action text,p_hash text,p_id uuid default null,p_lease uuid default null,p_status text default null) returns jsonb language sql security invoker set search_path='' as $$select private.console_mail_service(p_action,p_hash,p_id,p_lease,p_status)$$;
revoke all on function public.console_mail_service(text,text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.console_mail_service(text,text,uuid,uuid,text) to service_role;
create function private.console_delivery_tick() returns void language plpgsql security definer set search_path='' as $$begin
 perform private.console_deliver_broadcasts();
 if exists(select 1 from private.console_mail_queue where status='pending') then
 perform net.http_post(url:='https://ijyjrooarwoafkykvzjp.supabase.co/functions/v1/console-support-mail',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='myday_dispatch_token')),body:='{}'::jsonb,timeout_milliseconds:=10000);
 end if;
end $$;
revoke all on function private.console_delivery_tick() from public,anon,authenticated,service_role,console_backend;
-- The job is installed separately after endpoint verification, never during local checks.

