create function private.console_support_actions(p_action text,p_payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare gate jsonb;u uuid:=(private.console_identity()->>'user_id')::uuid;s public.staff_members;t public.console_support_tickets;r jsonb;target uuid;request uuid;mid uuid;tag text;old jsonb;
begin
 gate:=private.console_request('self','',0);if not coalesce((gate->>'ok')::boolean,false) then return gate;end if;
 select * into s from public.staff_members where user_id=u and active;
 if p_action in ('support_reply','support_tags','saved_replies','saved_reply_save','saved_reply_delete') then
  if (p_action='saved_replies' and s.role not in ('owner','support','customer_success','engineering')) or (p_action<>'saved_replies' and s.role not in ('owner','support')) then
   insert into public.staff_activity_log(staff_user_id,action,outcome)values(u,left(p_action,80),'denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
  if p_action='saved_replies' then select coalesce(jsonb_agg(to_jsonb(x) order by title),'[]') into r from public.console_saved_replies x;return jsonb_build_object('ok',true,'data',r);end if;
  if p_action='saved_reply_save' then
   if s.role<>'owner' or length(btrim(coalesce(p_payload->>'title',''))) not between 1 and 120 or length(btrim(coalesce(p_payload->>'body',''))) not between 1 and 5000 then return jsonb_build_object('ok',false,'code','invalid_input');end if;
   insert into public.console_saved_replies(id,title,body)values(coalesce(nullif(p_payload->>'id','')::uuid,gen_random_uuid()),btrim(p_payload->>'title'),btrim(p_payload->>'body'))on conflict(id)do update set title=excluded.title,body=excluded.body,updated_at=now() returning id into target;
  elsif p_action='saved_reply_delete' then
   if s.role<>'owner' then return jsonb_build_object('ok',false,'code','access_denied');end if;target:=(p_payload->>'id')::uuid;delete from public.console_saved_replies where id=target;
  else
   target:=(p_payload->>'ticket_id')::uuid;select * into t from public.console_support_tickets where id=target for update;
   if not found then return jsonb_build_object('ok',false,'code','not_found');end if;
   if p_action='support_tags' then
    if jsonb_typeof(p_payload->'tags')<>'array' or jsonb_array_length(p_payload->'tags')>10 or exists(select 1 from jsonb_array_elements_text(p_payload->'tags')v where length(v) not between 1 and 30) then return jsonb_build_object('ok',false,'code','invalid_input');end if;
    update public.console_support_tickets set tags=array(select distinct btrim(v) from jsonb_array_elements_text(p_payload->'tags')v),updated_at=now() where id=target;
   else
    request:=coalesce(nullif(p_payload->>'request_id','')::uuid,gen_random_uuid());
    if request is null or length(btrim(coalesce(p_payload->>'body',''))) not between 1 and 10000 then return jsonb_build_object('ok',false,'code','invalid_input');end if;
    select id into mid from public.console_ticket_messages where sender_staff=u and request_id=request;
    if mid is not null then return jsonb_build_object('ok',true,'data',jsonb_build_object('id',mid));end if;
    insert into public.console_ticket_messages(ticket_id,sender_kind,sender_staff,body,request_id)values(target,'staff',u,btrim(p_payload->>'body'),request)returning id into mid;
    update public.console_support_tickets set first_reply_at=coalesce(first_reply_at,now()),status='waiting_customer',assigned_staff=coalesce(assigned_staff,u),updated_at=now() where id=target;
    r:=jsonb_build_object('id',mid,'email','pending');
   end if;
  end if;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)values(u,p_action,'allowed','support',target);
  return jsonb_build_object('ok',true,'data',coalesce(r,'{}'));
 end if;
 r:=private.console_stage_one(p_action,p_payload);
 if p_action='support_detail' and coalesce((r->>'ok')::boolean,false) and s.role in ('owner','support') then r:=jsonb_set(r,'{data,delivery}',private.console_support_delivery((p_payload->>'ticket_id')::uuid));end if;
 if not coalesce((r->>'ok')::boolean,false) and r->>'code'='access_denied' then insert into public.staff_activity_log(staff_user_id,action,outcome)values(u,left(p_action,80),'denied');end if;
 return r;
exception when invalid_text_representation then return jsonb_build_object('ok',false,'code','invalid_input');
end $$;
grant create on schema private to console_backend;
alter function private.console_support_actions(text,jsonb) owner to console_backend;
revoke create on schema private from console_backend;
revoke all on function private.console_support_actions(text,jsonb) from public,anon,service_role;
grant execute on function private.console_support_actions(text,jsonb) to authenticated;
create function public.console_support_actions(p_action text,p_payload jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select private.console_support_actions(p_action,p_payload)$$;
revoke all on function public.console_support_actions(text,jsonb) from public,anon,service_role;
grant execute on function public.console_support_actions(text,jsonb) to authenticated;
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

create function private.console_today() returns jsonb language plpgsql security definer set search_path='' as $$
declare gate jsonb;s public.staff_members;out jsonb;ready boolean;week_start timestamptz:=date_trunc('week',now() at time zone 'UTC') at time zone 'UTC';
begin
 gate:=private.console_request('self','',0);if not coalesce((gate->>'ok')::boolean,false) then return gate;end if;
 select * into s from public.staff_members where user_id=auth.uid() and active;
 select exists(select 1 from public.console_billing_subscriptions where stripe_updated_at is not null) into ready;
 out:=jsonb_build_object('new_companies',(select count(*) from public.companies where created_at>=week_start),'previous_week',(select count(*) from public.companies where created_at>=week_start-interval '1 week' and created_at<week_start));
 if s.role in ('owner','customer_success','growth','engineering') then out:=out||jsonb_build_object('active_companies',(select count(distinct p.company_id) from public.profiles p join auth.users u on u.id=p.id where p.active and u.last_sign_in_at>=now()-interval '7 days'));end if;
 if s.role in ('owner','finance') then out:=out||jsonb_build_object('paying_companies',case when ready then(select count(distinct company_id) from public.console_billing_subscriptions where status='active' and stripe_updated_at is not null)end,'monthly_billing',case when ready then(select sum(amount_minor::numeric/case when billing_interval='year' then 12 else 1 end) from public.console_billing_subscriptions where status='active' and currency='gbp' and stripe_updated_at is not null)end,'trials_ending',case when ready then(select count(*) from public.console_billing_subscriptions where status='trialing' and trial_end between now() and now()+interval '7 days')end,'failed_payments',case when ready then(select count(*) from public.console_billing_subscriptions where status in ('past_due','unpaid'))end);end if;
 if s.role in ('owner','support','customer_success','engineering') then out:=out||jsonb_build_object('tickets_waiting',(select count(*) from public.console_support_tickets where status in ('new','open') and (s.role<>'engineering' or category='bug')),'oldest_ticket',(select min(created_at) from public.console_support_tickets where status in ('new','open') and (s.role<>'engineering' or category='bug')));end if;
 if s.role in ('owner','finance','engineering') then out:=out||jsonb_build_object('ai_cost',null);end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome)values(s.user_id,'today','allowed');
 return jsonb_build_object('ok',true,'data',out);
end $$;
revoke all on function private.console_today() from public,anon,service_role;
grant execute on function private.console_today() to authenticated;
create function public.console_today() returns jsonb language sql security invoker set search_path='' as $$select private.console_today()$$;
revoke all on function public.console_today() from public,anon,service_role;
grant execute on function public.console_today() to authenticated;
