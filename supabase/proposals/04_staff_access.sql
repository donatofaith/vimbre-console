-- Explicit invitations are the only new-staff registration authority.
create table private.console_staff_invites(
 id uuid primary key default gen_random_uuid(),email text not null,full_name text not null,
 role text not null check(role in ('owner','finance','support','customer_success','growth','engineering')),
 token_hash text not null unique check(length(token_hash)=64),created_by uuid not null references public.staff_members(user_id),
 created_at timestamptz not null default now(),expires_at timestamptz not null default now()+interval '48 hours',
 accepted_at timestamptz,revoked_at timestamptz,delivery text not null default 'pending' check(delivery in ('pending','accepted','failed')),
 request_id uuid not null unique
);
create unique index console_staff_pending_email on private.console_staff_invites(email) where accepted_at is null and revoked_at is null;
alter table private.console_staff_invites enable row level security;
revoke all on private.console_staff_invites from public,anon,authenticated,service_role,console_backend;
alter table public.staff_members add column removed_at timestamptz;
create table private.console_staff_resets(id uuid primary key default gen_random_uuid(),target uuid not null references public.staff_members(user_id),actor uuid not null references public.staff_members(user_id),created_at timestamptz not null default now(),completed_at timestamptz,was_active boolean not null);
alter table private.console_staff_resets enable row level security;
revoke all on private.console_staff_resets from public,anon,authenticated,service_role,console_backend;

create function private.console_staff_access(p_action text,p_payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare guard jsonb;actor public.staff_members;target public.staff_members;inv private.console_staff_invites;uid uuid:=auth.uid();tid uuid;result jsonb;rid uuid;
begin
 if p_action='accept_existing' then
  select * into inv from private.console_staff_invites where token_hash=p_payload->>'hash' for update;
  if not found or inv.accepted_at is not null or inv.revoked_at is not null or inv.expires_at<=now() or not exists(select 1 from public.staff_members where user_id=inv.created_by and active and role='owner') or not exists(select 1 from auth.users where id=uid and lower(email)=inv.email and email_confirmed_at is not null and (banned_until is null or banned_until<now())) then return jsonb_build_object('ok',false,'code','invitation_unavailable');end if;
  if exists(select 1 from public.staff_members where user_id=uid and removed_at is null) then return jsonb_build_object('ok',false,'code','already_staff');end if;
  insert into public.staff_members(user_id,full_name,role)values(uid,inv.full_name,inv.role)on conflict(user_id)do update set full_name=excluded.full_name,role=excluded.role,active=true,removed_at=null where staff_members.removed_at is not null;
  update private.console_staff_invites set accepted_at=now() where id=inv.id;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)values(inv.created_by,'staff_invitation_accepted','allowed','staff',uid::text);
  return jsonb_build_object('ok',true);
 end if;
 guard:=private.console_request('self','',0);if not coalesce((guard->>'ok')::boolean,false)then return guard;end if;
 select * into actor from public.staff_members where user_id=uid and active;
 if actor.role<>'owner' then insert into public.staff_activity_log(staff_user_id,action,outcome)values(uid,'staff_access','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
 if jsonb_typeof(p_payload)<>'object' then return jsonb_build_object('ok',false,'code','invalid_input');end if;
 perform pg_advisory_xact_lock(hashtextextended('console_staff_owners',0));
 if p_action='list' then
  return jsonb_build_object('ok',true,'data',jsonb_build_object('members',coalesce((select jsonb_agg(jsonb_build_object('user_id',s.user_id,'full_name',s.full_name,'email',u.email,'role',s.role,'active',s.active,'removed_at',s.removed_at,'created_at',s.created_at,'last_sign_in_at',u.last_sign_in_at) order by s.created_at)from public.staff_members s join auth.users u on u.id=s.user_id),'[]'::jsonb),'invitations',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'email',i.email,'full_name',i.full_name,'role',i.role,'expires_at',i.expires_at,'delivery',i.delivery)order by i.created_at desc)from private.console_staff_invites i where accepted_at is null and revoked_at is null),'[]'::jsonb),'history',coalesce((select jsonb_agg(to_jsonb(h)) from(select l.action,l.target_id,l.changes,l.created_at,s.full_name actor from public.staff_activity_log l left join public.staff_members s on s.user_id=l.staff_user_id where l.target_type='staff' order by l.id desc limit 50)h),'[]'::jsonb)));
 elsif p_action='invite' then
  if length(btrim(coalesce(p_payload->>'full_name','')))not between 1 and 120 or length(coalesce(p_payload->>'email',''))>254 or (p_payload->>'email')!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or coalesce(p_payload->>'role','')not in('owner','finance','support','customer_success','growth','engineering') or coalesce(p_payload->>'hash','')!~'^[a-f0-9]{64}$' then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  if exists(select 1 from private.console_staff_invites where request_id=(p_payload->>'request_id')::uuid)then return jsonb_build_object('ok',false,'code','already_requested');end if;
  if (select count(*)from private.console_staff_invites where created_by=uid and created_at>now()-interval '1 hour')>=20 then return jsonb_build_object('ok',false,'code','rate_limited');end if;
  if exists(select 1 from public.staff_members s join auth.users u on u.id=s.user_id where lower(u.email)=lower(p_payload->>'email')and s.removed_at is null) then return jsonb_build_object('ok',false,'code','already_staff');end if;
  update private.console_staff_invites set revoked_at=now()where email=lower(p_payload->>'email') and accepted_at is null and revoked_at is null and expires_at<=now();
  if exists(select 1 from private.console_staff_invites where email=lower(p_payload->>'email')and accepted_at is null and revoked_at is null)then return jsonb_build_object('ok',false,'code','invitation_pending');end if;
  insert into private.console_staff_invites(email,full_name,role,token_hash,created_by,request_id)values(lower(p_payload->>'email'),btrim(p_payload->>'full_name'),p_payload->>'role',p_payload->>'hash',uid,(p_payload->>'request_id')::uuid)returning * into inv;
  result:=jsonb_build_object('id',inv.id,'email',inv.email,'full_name',inv.full_name);
 elsif p_action='revoke_invitation' then
  update private.console_staff_invites set revoked_at=now()where id=(p_payload->>'id')::uuid and accepted_at is null and revoked_at is null returning * into inv;
  if not found then return jsonb_build_object('ok',false,'code','not_found');end if;result:=jsonb_build_object('id',inv.id);
 else
  tid:=(p_payload->>'user_id')::uuid;select * into target from public.staff_members where user_id=tid for update;
  if not found or target.removed_at is not null then return jsonb_build_object('ok',false,'code','not_found');end if;
  if tid=uid then return jsonb_build_object('ok',false,'code','cannot_change_self');end if;
  if target.active and target.role='owner' and (select count(*)from public.staff_members where role='owner'and active)<=1 and p_action in('remove','suspend','change_role','reset_mfa')then return jsonb_build_object('ok',false,'code','last_owner_required');end if;
  if p_action='change_role' and coalesce(p_payload->>'role','')in('owner','finance','support','customer_success','growth','engineering')then update public.staff_members set role=p_payload->>'role'where user_id=tid;
  elsif p_action in('remove','suspend')then update public.staff_members set active=false,removed_at=case when p_action='remove'then now()end where user_id=tid;
  elsif p_action='restore'then update public.staff_members set active=true where user_id=tid;
  elsif p_action='reset_mfa'then
   if exists(select 1 from private.console_staff_resets where target=tid and completed_at is null and created_at>now()-interval '10 minutes')then return jsonb_build_object('ok',false,'code','reset_pending');end if;
   insert into private.console_staff_resets(target,actor,was_active)values(tid,uid,target.active)returning id into rid;
   update public.staff_members set active=false where user_id=tid;
  else return jsonb_build_object('ok',false,'code','invalid_input');end if;
  update public.staff_console_sessions set revoked=true where user_id=tid;
  result:=jsonb_build_object('user_id',tid,'reset_id',rid);
 end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id,changes)values(uid,'staff_'||p_action,'allowed','staff',coalesce(tid::text,inv.id::text),case when p_action='change_role'then jsonb_build_object('old_role',target.role,'new_role',p_payload->>'role')else '{}'::jsonb end);
 return jsonb_build_object('ok',true,'data',result);
exception when invalid_text_representation then return jsonb_build_object('ok',false,'code','invalid_input');
end $$;
revoke all on function private.console_staff_access(text,jsonb)from public,anon,service_role;
grant execute on function private.console_staff_access(text,jsonb)to authenticated;
create function public.console_staff_access(p_action text,p_payload jsonb default '{}')returns jsonb language sql security invoker set search_path=''as $$select private.console_staff_access(p_action,p_payload)$$;
revoke all on function public.console_staff_access(text,jsonb)from public,anon,service_role;
grant execute on function public.console_staff_access(text,jsonb)to authenticated;

-- Only the Auth admin worker can look up an invitation before creating an Auth account.
create function private.console_staff_service(p_action text,p_payload jsonb)returns jsonb language plpgsql security definer set search_path=''as $$
declare inv private.console_staff_invites;r private.console_staff_resets;result jsonb;
begin
 if auth.jwt()->>'role'is distinct from 'service_role'then raise insufficient_privilege;end if;
 if p_action='lookup' then
  select * into inv from private.console_staff_invites where token_hash=p_payload->>'hash'and accepted_at is null and revoked_at is null and expires_at>now()and exists(select 1 from public.staff_members where user_id=created_by and active and role='owner');
  if not found then return null;end if;return jsonb_build_object('id',inv.id,'email',inv.email,'full_name',inv.full_name);
 elsif p_action='delivery' then update private.console_staff_invites set delivery=p_payload->>'status'where id=(p_payload->>'id')::uuid;return jsonb_build_object('ok',found);
 elsif p_action='reset_finish'then
  select * into r from private.console_staff_resets where id=(p_payload->>'id')::uuid and completed_at is null for update;
  if not found or not exists(select 1 from public.staff_members where user_id=r.actor and active and role='owner')or exists(select 1 from auth.mfa_factors where user_id=r.target)then return jsonb_build_object('ok',false);end if;
  update public.staff_members set active=r.was_active where user_id=r.target and removed_at is null;
  update private.console_staff_resets set completed_at=now()where id=r.id;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)values(r.actor,'staff_reset_mfa_completed','allowed','staff',r.target::text);return jsonb_build_object('ok',true);
 end if;raise exception 'Invalid service action';end $$;
revoke all on function private.console_staff_service(text,jsonb)from public,anon,authenticated;
grant execute on function private.console_staff_service(text,jsonb)to service_role;
create function public.console_staff_service(p_action text,p_payload jsonb)returns jsonb language sql security invoker set search_path=''as $$select private.console_staff_service(p_action,p_payload)$$;
revoke all on function public.console_staff_service(text,jsonb)from public,anon,authenticated;
grant execute on function public.console_staff_service(text,jsonb)to service_role;
-- Legacy clients use the same lock, idle guard and self-change rules.
create or replace function private.console_staff_manage(p_action text,p_target_user_id uuid default null,p_role text default null,p_full_name text default null)returns jsonb language plpgsql security definer set search_path=''as $$declare r jsonb;begin
 r:=private.console_staff_access(p_action,jsonb_build_object('user_id',p_target_user_id,'role',p_role));
 if p_action='list'and coalesce((r->>'ok')::boolean,false)then return jsonb_build_object('ok',true,'data',r->'data'->'members');end if;return r;end $$;
-- Existing least-privilege owner delegates only into the guarded staff API.
grant execute on function private.console_staff_access(text,jsonb)to console_backend;
