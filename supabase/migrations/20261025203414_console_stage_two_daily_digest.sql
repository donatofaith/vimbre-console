create function private.console_reporting_tick(p_clock timestamptz default now())returns void language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare london timestamp:=p_clock at time zone 'Europe/London';payload jsonb;d date:=(now()at time zone 'UTC')::date;
begin
 perform private.console_collect_day();
 if extract(hour from london)=8 then
  payload:=jsonb_build_object('money',private.console_money(d),'attention',private.console_attention('owner'),'companies',(select count(*)from public.companies),'new_companies',(select count(*)from public.companies where created_at>=now()-interval '7 days'),'tickets_waiting',(select count(*)from public.console_support_tickets where status in('new','open')),'oldest_ticket',(select min(created_at)from public.console_support_tickets where status in('new','open')),'snapshot',(select taken_at from private.console_daily_runs where day=d));
  insert into private.console_digest_queue(user_id,london_day,payload)select s.user_id,london::date,payload from public.staff_members s join private.console_digest_preferences p on p.user_id=s.user_id and p.enabled where s.active and s.role='owner'on conflict(user_id,london_day)do nothing;
 end if;
 if exists(select 1 from private.console_digest_queue where status='pending')then
  perform net.http_post(url:='https://ijyjrooarwoafkykvzjp.supabase.co/functions/v1/console-daily-digest',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='myday_dispatch_token')),body:='{}'::jsonb,timeout_milliseconds:=10000);
 end if;
end $$;
revoke all on function private.console_reporting_tick(timestamptz)from public,anon,authenticated,service_role,console_backend;
create function private.console_digest_service(p_action text,p_hash text,p_id uuid default null,p_lease uuid default null,p_status text default null)returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare q private.console_digest_queue;result jsonb;
begin
 if auth.jwt()->>'role'is distinct from 'service_role'or not exists(select 1 from private.task_delivery_config where singleton and token_hash=p_hash)then raise insufficient_privilege;end if;
 if p_action='claim'then
  update private.console_digest_queue set status='failed'where status='sending'and lease_until<now();
  select * into q from private.console_digest_queue where status='pending'order by created_at for update skip locked limit 1;
  if not found then return null;end if;
  if not exists(select 1 from public.staff_members s join private.console_digest_preferences p on p.user_id=s.user_id and p.enabled join auth.users u on u.id=s.user_id where s.user_id=q.user_id and s.active and s.role='owner'and u.email_confirmed_at is not null and(u.banned_until is null or u.banned_until<now()))or q.london_day<>(now()at time zone 'Europe/London')::date then update private.console_digest_queue set status='failed'where id=q.id;return null;end if;
  update private.console_digest_queue set status='sending',lease=gen_random_uuid(),lease_until=now()+interval '3 minutes'where id=q.id returning * into q;
  select jsonb_build_object('id',q.id,'lease',q.lease,'email',u.email,'day',q.london_day,'payload',q.payload)into result from auth.users u where u.id=q.user_id;return result;
 elsif p_action='finish'and p_status in('accepted','failed')then
  update private.console_digest_queue set status=p_status,lease_until=null where id=p_id and lease=p_lease and status='sending';return jsonb_build_object('ok',found);
 end if;raise exception 'Invalid digest action';end $$;
revoke all on function private.console_digest_service(text,text,uuid,uuid,text)from public,anon,authenticated;
grant execute on function private.console_digest_service(text,text,uuid,uuid,text)to service_role;
create function public.console_digest_service(p_action text,p_hash text,p_id uuid default null,p_lease uuid default null,p_status text default null)returns jsonb language sql security invoker set search_path=''as $$select private.console_digest_service(p_action,p_hash,p_id,p_lease,p_status)$$;
revoke all on function public.console_digest_service(text,text,uuid,uuid,text)from public,anon,authenticated;
grant execute on function public.console_digest_service(text,text,uuid,uuid,text)to service_role;
