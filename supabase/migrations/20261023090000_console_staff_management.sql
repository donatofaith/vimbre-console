-- Stage One / Staff Management.
-- Grant the backend role the narrow table capability needed for controlled updates.
grant update on public.staff_members to console_backend;
create policy console_staff_update on public.staff_members for update to console_backend using(true) with check(true);
-- Staff rows remain separate from Vimbre customer profiles.
-- No Auth users are created, deleted, or promoted by this migration.

create or replace function private.console_staff_manage(
  p_action text,
  p_target_user_id uuid default null,
  p_role text default null,
  p_full_name text default null
) returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  identity jsonb := private.console_identity();
  uid uuid;
  current_staff public.staff_members;
  target_staff public.staff_members;
  allowed_roles text[] := array['owner','finance','support','customer_success','growth','engineering'];
begin
  uid := nullif(identity->>'user_id','')::uuid;

  if uid is null or not coalesce((identity->>'confirmed')::boolean,false) then
    return jsonb_build_object('ok',false,'code','sign_in');
  end if;
  if identity->>'aal' is distinct from 'aal2' then
    return jsonb_build_object('ok',false,'code','mfa_required');
  end if;
  if nullif(identity->>'session_id','') is null or not coalesce((identity->>'valid')::boolean,false) then
    return jsonb_build_object('ok',false,'code','session_expired');
  end if;

  select * into current_staff from public.staff_members where user_id=uid and active;
  if not found or current_staff.role <> 'owner' then
    insert into public.staff_activity_log(staff_user_id,action,outcome)
    values(uid,'team_'||left(coalesce(p_action,'unknown'),40),'denied');
    return jsonb_build_object('ok',false,'code','access_denied');
  end if;

  -- Read-only list is intentionally limited to Console staff metadata.
  if p_action='list' then
    insert into public.staff_activity_log(staff_user_id,action,outcome) values(uid,'team_list','allowed');
    return jsonb_build_object('ok',true,'data',coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id',s.user_id,'full_name',s.full_name,'role',s.role,
        'active',s.active,'created_at',s.created_at
      ) order by s.created_at asc)
      from public.staff_members s
    ),'[]'::jsonb));
  end if;

  if p_action not in ('change_role','suspend','restore') or p_target_user_id is null then
    return jsonb_build_object('ok',false,'code','invalid_input');
  end if;

  select * into target_staff from public.staff_members where user_id=p_target_user_id for update;
  if not found then return jsonb_build_object('ok',false,'code','not_found'); end if;

  -- Prevent accidentally removing the final active Owner or demoting oneself.
  if p_action='change_role' then
    if p_role is null or not (p_role=any(allowed_roles)) then
      return jsonb_build_object('ok',false,'code','invalid_input');
    end if;
    if target_staff.role='owner' and p_role<>'owner' and target_staff.active
      and (select count(*) from public.staff_members where role='owner' and active)>1
      and p_target_user_id=uid then
      return jsonb_build_object('ok',false,'code','cannot_change_own_owner_role');
    end if;
    if target_staff.role='owner' and p_role<>'owner' and target_staff.active
      and (select count(*) from public.staff_members where role='owner' and active)<=1 then
      return jsonb_build_object('ok',false,'code','last_owner_required');
    end if;
    update public.staff_members set role=p_role where user_id=p_target_user_id;
  elsif p_action='suspend' then
    if target_staff.role='owner' and target_staff.active
      and (select count(*) from public.staff_members where role='owner' and active)<=1 then
      return jsonb_build_object('ok',false,'code','last_owner_required');
    end if;
    if p_target_user_id=uid then
      return jsonb_build_object('ok',false,'code','cannot_suspend_self');
    end if;
    update public.staff_members set active=false where user_id=p_target_user_id;
    update public.staff_console_sessions set revoked=true where user_id=p_target_user_id and not revoked;
  else
    update public.staff_members set active=true where user_id=p_target_user_id;
  end if;

  insert into public.staff_activity_log(staff_user_id,action,outcome)
  values(uid,'team_'||p_action,'allowed');

  return jsonb_build_object('ok',true,'data',jsonb_build_object(
    'user_id',p_target_user_id,
    'role',(select role from public.staff_members where user_id=p_target_user_id),
    'active',(select active from public.staff_members where user_id=p_target_user_id)
  ));
end $$;

revoke all on function private.console_staff_manage(text,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function private.console_staff_manage(text,uuid,text,text) to console_backend,authenticated;

create or replace function public.console_staff_manage(
  p_action text,
  p_target_user_id uuid default null,
  p_role text default null,
  p_full_name text default null
) returns jsonb
language sql
security invoker
set search_path=''
as $$ select private.console_staff_manage(p_action,p_target_user_id,p_role,p_full_name) $$;

revoke all on function public.console_staff_manage(text,uuid,text,text) from public,anon,service_role;
grant execute on function public.console_staff_manage(text,uuid,text,text) to authenticated;

-- Match the least-privilege owner used by the existing Console request function.
grant create on schema private to console_backend;
alter function private.console_staff_manage(text,uuid,text,text) owner to console_backend;
revoke create on schema private from console_backend;

