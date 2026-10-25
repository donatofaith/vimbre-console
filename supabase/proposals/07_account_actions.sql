create table private.console_company_notes(id uuid primary key default gen_random_uuid(),company_id uuid not null references public.companies(id),staff_user_id uuid not null references public.staff_members(user_id),body text not null check(length(body)between 1 and 5000),created_at timestamptz not null default now());
alter table private.console_company_notes enable row level security;
revoke all on private.console_company_notes from public,anon,authenticated,service_role,console_backend;
create table private.console_company_access(company_id uuid primary key references public.companies(id),suspended_at timestamptz not null default now(),suspended_by uuid not null references public.staff_members(user_id));
create table private.console_suspended_profiles(company_id uuid not null references public.companies(id),user_id uuid not null references public.profiles(id),primary key(company_id,user_id));
alter table private.console_company_access enable row level security;alter table private.console_suspended_profiles enable row level security;
revoke all on private.console_company_access,private.console_suspended_profiles from public,anon,authenticated,service_role,console_backend;
create table private.console_account_mail(id uuid primary key default gen_random_uuid(),actor uuid not null references public.staff_members(user_id),target uuid not null,kind text not null,created_at timestamptz not null default now());
alter table private.console_account_mail enable row level security;
revoke all on private.console_account_mail from public,anon,authenticated,service_role,console_backend;
create function private.console_suspension_guard()returns trigger language plpgsql security definer set search_path=''as $$begin
 if new.active then
  perform pg_advisory_xact_lock(hashtextextended(new.company_id::text,0));
  if exists(select 1 from private.console_company_access where company_id=new.company_id)then raise exception 'This company is suspended'using errcode='42501';end if;
 end if;return new;end $$;
revoke all on function private.console_suspension_guard()from public,anon,authenticated,service_role,console_backend;
create trigger console_company_suspension before insert or update of active,company_id on public.profiles for each row execute function private.console_suspension_guard();
create function private.console_account_actions(p_action text,p_payload jsonb default '{}')returns jsonb language plpgsql security definer set search_path=''as $$
declare guard jsonb;staff public.staff_members;cid uuid;pid uuid;v_target uuid;result jsonb;body text;before_state boolean;inv public.invitations;
begin
 guard:=private.console_request('self','',0);if not coalesce((guard->>'ok')::boolean,false)then return guard;end if;
 select * into staff from public.staff_members where user_id=auth.uid()and active;
 if p_action='person'then
  if not exists(select 1 from public.staff_permissions where role=staff.role and page='people')then insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'account_access','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
  pid:=(p_payload->>'id')::uuid;select company_id into cid from public.profiles where id=pid;
 elsif p_action='reset_password'then
  if staff.role not in('owner','support')then insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'account_access','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
  pid:=(p_payload->>'id')::uuid;select company_id into cid from public.profiles where id=pid and active;
 elsif p_action='resend_invitation'then
  if staff.role not in('owner','support')then insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'account_access','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
  select * into inv from public.invitations where id=(p_payload->>'id')::uuid and status='pending'for update;
  if not found then return jsonb_build_object('ok',false,'code','not_found');end if;cid:=inv.company_id;
 else
  if not exists(select 1 from public.staff_permissions where role=staff.role and page='companies')then insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'account_access','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
  cid:=(p_payload->>'id')::uuid;
 end if;
 if cid is null or not exists(select 1 from public.companies where id=cid)then return jsonb_build_object('ok',false,'code','not_found');end if;
 if p_action='company'then
  select jsonb_build_object('id',c.id,'name',c.name,'contact_email',c.contact_email,'created_at',c.created_at,'people',(select count(*)from public.profiles where company_id=cid),'active_people',(select count(*)from public.profiles where company_id=cid and active),'suspended',exists(select 1 from private.console_company_access where company_id=cid),'last_sign_in_at',(select max(u.last_sign_in_at)from auth.users u join public.profiles p on p.id=u.id where p.company_id=cid),'notes',case when staff.role in('owner','customer_success')then coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'body',n.body,'author',s.full_name,'created_at',n.created_at)order by n.created_at desc)from private.console_company_notes n join public.staff_members s on s.user_id=n.staff_user_id where n.company_id=cid),'[]'::jsonb)else '[]'::jsonb end,'billing',case when staff.role='growth'then null when staff.role in('owner','finance')then(select jsonb_build_object('plan_name',b.plan_name,'status',b.status,'trial_end',b.trial_end,'renewal',b.current_period_end,'customer_id',b.customer_id,'amount_minor',b.amount_minor,'currency',b.currency)from public.console_billing_subscriptions b where company_id=cid order by updated_at desc limit 1)else(select jsonb_build_object('plan_name',b.plan_name,'status',b.status,'trial_end',b.trial_end,'renewal',b.current_period_end)from public.console_billing_subscriptions b where company_id=cid order by updated_at desc limit 1)end,'invitations',case when staff.role in('owner','support')then coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'full_name',i.full_name,'email',i.email,'expires_at',i.expires_at))from public.invitations i where i.company_id=cid and status='pending'),'[]'::jsonb)else '[]'::jsonb end,'events',coalesce((select jsonb_agg(to_jsonb(e))from(select l.action,l.created_at,s.full_name actor from public.staff_activity_log l left join public.staff_members s on s.user_id=l.staff_user_id where l.target_type='company'and l.target_id=cid::text order by l.id desc limit 50)e),'[]'::jsonb))into result from public.companies c where c.id=cid;
 elsif p_action='person'then
  select jsonb_build_object('id',p.id,'full_name',p.full_name,'email',p.email,'role',p.role,'active',p.active,'company',c.name,'company_id',c.id,'last_sign_in_at',u.last_sign_in_at,'created_at',p.created_at)into result from public.profiles p join public.companies c on c.id=p.company_id join auth.users u on u.id=p.id where p.id=pid;
 elsif p_action='add_note'then
  if staff.role not in('owner','customer_success')then insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'account_access','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
  body:=btrim(coalesce(p_payload->>'body',''));if length(body)not between 1 and 5000 then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  insert into private.console_company_notes(company_id,staff_user_id,body)values(cid,staff.user_id,body);result:=jsonb_build_object('saved',true);
 elsif p_action='extend_trial'then
  if staff.role not in('owner','customer_success')then insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'account_extend_trial','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
  select jsonb_build_object('subscription_id',id,'trial_end',trial_end)into result from public.console_billing_subscriptions where company_id=cid and status='trialing'and live order by updated_at desc limit 1;
  if result is null then return jsonb_build_object('ok',false,'code','trial_unavailable');end if;
 elsif p_action in('suspend','reopen')then
  if staff.role<>'owner'then insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'account_access','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
  if not exists(select 1 from public.companies where id=cid and name=p_payload->>'confirm_name')then return jsonb_build_object('ok',false,'code','name_mismatch');end if;
  perform pg_advisory_xact_lock(hashtextextended(cid::text,0));
  before_state:=exists(select 1 from private.console_company_access where company_id=cid);
  if p_action='suspend'and not before_state then
   insert into private.console_company_access(company_id,suspended_by)values(cid,staff.user_id);
   insert into private.console_suspended_profiles(company_id,user_id)select cid,id from public.profiles where company_id=cid and active;
   update public.profiles set active=false where company_id=cid and active;
  elsif p_action='reopen'and before_state then
   delete from private.console_company_access where company_id=cid;
   update public.profiles set active=true where company_id=cid and id in(select user_id from private.console_suspended_profiles where company_id=cid);
   delete from private.console_suspended_profiles where company_id=cid;
  end if;result:=jsonb_build_object('saved',true);
 elsif p_action in('reset_password','resend_invitation')then
  if exists(select 1 from private.console_company_access where company_id=cid)then return jsonb_build_object('ok',false,'code','company_suspended');end if;
  v_target:=coalesce(pid,inv.id);perform pg_advisory_xact_lock(hashtextextended('console_mail_'||v_target::text,0));
  if exists(select 1 from private.console_account_mail where target=v_target and actor=staff.user_id and created_at>now()-interval '1 minute')then return jsonb_build_object('ok',false,'code','rate_limited');end if;
  if(select count(*)from private.console_account_mail where actor=staff.user_id and created_at>now()-interval '1 hour')>=30 then return jsonb_build_object('ok',false,'code','rate_limited');end if;
  insert into private.console_account_mail(actor,target,kind)values(staff.user_id,v_target,p_action);
  if p_action='reset_password'then select jsonb_build_object('email',email)into result from public.profiles where id=pid;
  else update public.invitations set expires_at=now()+interval '48 hours',last_requested_at=now()where id=inv.id;result:=jsonb_build_object('email',inv.email,'full_name',inv.full_name,'invitation_id',inv.id,'invited_user_id',inv.invited_user_id);end if;
 else return jsonb_build_object('ok',false,'code','invalid_input');end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)values(staff.user_id,'account_'||p_action,'allowed',case when pid is null then 'company'else 'person'end,coalesce(pid,cid)::text);
 return jsonb_build_object('ok',true,'data',result);
exception when invalid_text_representation then return jsonb_build_object('ok',false,'code','invalid_input');end $$;
revoke all on function private.console_account_actions(text,jsonb)from public,anon,service_role;
grant execute on function private.console_account_actions(text,jsonb)to authenticated;
create function public.console_account_actions(p_action text,p_payload jsonb default '{}')returns jsonb language sql security invoker set search_path=''as $$select private.console_account_actions(p_action,p_payload)$$;
revoke all on function public.console_account_actions(text,jsonb)from public,anon,service_role;
grant execute on function public.console_account_actions(text,jsonb)to authenticated;
