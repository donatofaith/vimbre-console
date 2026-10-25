create table private.console_support_access(id uuid primary key default gen_random_uuid(),ticket_id uuid not null references public.console_support_tickets(id),staff_user_id uuid not null references public.staff_members(user_id),customer_user_id uuid not null references public.profiles(id),reason text not null check(length(btrim(reason))between 10 and 300),requested_at timestamptz not null default now(),approved_at timestamptz,expires_at timestamptz,revoked_at timestamptz);
create index console_support_access_ticket_idx on private.console_support_access(ticket_id,requested_at desc);
alter table private.console_support_access enable row level security;
revoke all on private.console_support_access from public,anon,authenticated,service_role,console_backend;
create function private.console_support_access(p_action text,p_payload jsonb default '{}')returns jsonb language plpgsql security definer set search_path=''as $$
declare gate jsonb;t public.console_support_tickets;a private.console_support_access;result jsonb;u uuid:=auth.uid();s public.staff_members;
begin
 gate:=private.console_custom_gate('support');if not coalesce((gate->>'ok')::boolean,false)then return gate;end if;
 select *into s from public.staff_members where user_id=u and active;
 if s.role not in('owner','support')then insert into public.staff_activity_log(staff_user_id,action,outcome)values(u,'support_access','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
 select *into t from public.console_support_tickets where id=(p_payload->>'ticket_id')::uuid;
 if not found or t.customer_user_id is null then return jsonb_build_object('ok',false,'code','not_found');end if;
 if p_action='request'then
  if t.status='resolved'or length(btrim(coalesce(p_payload->>'reason','')))not between 10 and 300 then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  perform pg_advisory_xact_lock(hashtextextended(t.id::text,0));
  if not exists(select 1 from private.console_support_access where ticket_id=t.id and staff_user_id=u and revoked_at is null and requested_at>now()-interval '24 hours'and(expires_at is null or expires_at>now()))then insert into private.console_support_access(ticket_id,staff_user_id,customer_user_id,reason)values(t.id,u,t.customer_user_id,btrim(p_payload->>'reason'));end if;
  result:=jsonb_build_object('requested',true);
 elsif p_action='list'then
  select coalesce(jsonb_agg(jsonb_build_object('id',req.id,'staff_name',member.full_name,'reason',req.reason,'requested_at',req.requested_at,'approved_at',req.approved_at,'expires_at',req.expires_at,'revoked_at',req.revoked_at,'mine',req.staff_user_id=u)order by req.requested_at desc),'[]'::jsonb)into result from private.console_support_access req join public.staff_members member on member.user_id=req.staff_user_id where req.ticket_id=t.id;
 elsif p_action='read'then
  select *into a from private.console_support_access where id=(p_payload->>'id')::uuid and ticket_id=t.id and staff_user_id=u and customer_user_id=t.customer_user_id and approved_at is not null and expires_at>now()and revoked_at is null;
  if not found or t.status='resolved'or not exists(select 1 from public.profiles where id=t.customer_user_id and company_id=t.company_id and active)or not exists(select 1 from auth.users where id=t.customer_user_id and email_confirmed_at is not null and(banned_until is null or banned_until<now()))then insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)values(u,'support_diagnostics','denied','support',t.id);return jsonb_build_object('ok',false,'code','access_denied');end if;
  select jsonb_build_object('name',p.full_name,'email',p.email,'role',p.role,'account_active',p.active,'timezone',w.timezone,'reminder_time',w.reminder_time,'reminder_email_enabled',w.email_enabled,'email_delivery_ready',coalesce((select enabled from private.task_delivery_config where singleton),false),'reminders_failed_7_days',(select count(*)from private.task_mail_queue q where q.owner_id=p.id and q.created_at>=now()-interval '7 days'and q.state in('failed','uncertain')),'expires_at',a.expires_at)into result from public.profiles p left join public.work_preferences w on w.owner_id=p.id and w.company_id=p.company_id where p.id=t.customer_user_id and p.company_id=t.company_id;
 else return jsonb_build_object('ok',false,'code','invalid_input');end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)values(u,'support_access_'||p_action,'allowed','support',t.id);return jsonb_build_object('ok',true,'data',result);
exception when invalid_text_representation or check_violation then return jsonb_build_object('ok',false,'code','invalid_input');end $$;
revoke all on function private.console_support_access(text,jsonb)from public,anon,service_role,console_backend;grant execute on function private.console_support_access(text,jsonb)to authenticated;
create function public.console_support_access(p_action text,p_payload jsonb default '{}')returns jsonb language sql security invoker set search_path=''as $$select private.console_support_access(p_action,p_payload)$$;
revoke all on function public.console_support_access(text,jsonb)from public,anon,service_role;grant execute on function public.console_support_access(text,jsonb)to authenticated;
create function private.customer_support_access(p_action text,p_payload jsonb default '{}')returns jsonb language plpgsql security definer set search_path=''as $$
declare t public.console_support_tickets;a private.console_support_access;u uuid:=auth.uid();result jsonb;
begin
 select *into t from public.console_support_tickets where id=(p_payload->>'ticket_id')::uuid and customer_user_id=u and exists(select 1 from public.profiles p join auth.users au on au.id=p.id where p.id=u and p.company_id=console_support_tickets.company_id and p.active and au.email_confirmed_at is not null and(au.banned_until is null or au.banned_until<now()));
 if not found then return jsonb_build_object('ok',false,'code','access_denied');end if;
 if p_action='list'then
  select coalesce(jsonb_agg(jsonb_build_object('id',req.id,'staff_name',member.full_name,'reason',req.reason,'requested_at',req.requested_at,'approved_at',req.approved_at,'expires_at',req.expires_at,'revoked_at',req.revoked_at)order by req.requested_at desc),'[]'::jsonb)into result from private.console_support_access req join public.staff_members member on member.user_id=req.staff_user_id and member.active and member.role in('owner','support')where req.ticket_id=t.id and req.customer_user_id=u and req.requested_at>now()-interval '24 hours';
 elsif p_action='approve'then
  update private.console_support_access set approved_at=now(),expires_at=now()+interval '30 minutes'where id=(p_payload->>'id')::uuid and ticket_id=t.id and customer_user_id=u and approved_at is null and revoked_at is null and requested_at>now()-interval '24 hours'and t.status<>'resolved'and exists(select 1 from public.staff_members where user_id=staff_user_id and active and role in('owner','support'));
  if not found then return jsonb_build_object('ok',false,'code','access_denied');end if;result:=jsonb_build_object('approved',true);
 elsif p_action='revoke'then
  update private.console_support_access set revoked_at=coalesce(revoked_at,now())where id=(p_payload->>'id')::uuid and ticket_id=t.id and customer_user_id=u;result:=jsonb_build_object('revoked',found);
 else return jsonb_build_object('ok',false,'code','invalid_input');end if;
 if p_action in('approve','revoke')then insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id,changes)values(null,'customer_support_access_'||p_action,'allowed','support',t.id,jsonb_build_object('customer_id',u,'approval_id',p_payload->>'id'));end if;
 return jsonb_build_object('ok',true,'data',result);
exception when invalid_text_representation then return jsonb_build_object('ok',false,'code','invalid_input');end $$;
revoke all on function private.customer_support_access(text,jsonb)from public,anon,service_role,console_backend;grant execute on function private.customer_support_access(text,jsonb)to authenticated;
create function public.customer_support_access(p_action text,p_payload jsonb default '{}')returns jsonb language sql security invoker set search_path=''as $$select private.customer_support_access(p_action,p_payload)$$;
revoke all on function public.customer_support_access(text,jsonb)from public,anon,service_role;grant execute on function public.customer_support_access(text,jsonb)to authenticated;
