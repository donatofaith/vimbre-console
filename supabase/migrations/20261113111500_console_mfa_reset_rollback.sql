-- Restore the previous staff status if Supabase Auth fails during
-- an owner-authorized MFA reset. Never reinstate revoked sessions.
CREATE OR REPLACE FUNCTION private.console_staff_service(p_action text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare inv private.console_staff_invites;r private.console_staff_resets;result jsonb;
begin
 if auth.jwt()->>'role'is distinct from 'service_role'then raise insufficient_privilege;end if;
 if p_action='lookup' then
  select * into inv from private.console_staff_invites where token_hash=p_payload->>'hash'and accepted_at is null and revoked_at is null and expires_at>now()and exists(select 1 from public.staff_members where user_id=created_by and active and role='owner');
  if not found then return null;end if;return jsonb_build_object('id',inv.id,'email',inv.email,'full_name',inv.full_name);
 elsif p_action='delivery' then update private.console_staff_invites set delivery=p_payload->>'status'where id=(p_payload->>'id')::uuid;return jsonb_build_object('ok',found);
 elsif p_action='reset_abort' then
  select * into r from private.console_staff_resets
   where id=(p_payload->>'id')::uuid and completed_at is null for update;
  if not found or not exists (
    select 1 from public.staff_members where user_id=r.actor and active and role='owner'
  ) then return jsonb_build_object('ok',false);end if;
  -- The Auth admin request failed. Restore the previous state, never an
  -- unrequested privilege. Previously revoked sessions stay revoked.
  update public.staff_members set active=r.was_active
   where user_id=r.target and removed_at is null;
  update private.console_staff_resets set completed_at=now() where id=r.id;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)
   values(r.actor,'staff_reset_mfa_aborted','allowed','staff',r.target);
  return jsonb_build_object('ok',true);
 elsif p_action='reset_finish'then
  select * into r from private.console_staff_resets where id=(p_payload->>'id')::uuid and completed_at is null for update;
  if not found or not exists(select 1 from public.staff_members where user_id=r.actor and active and role='owner')or exists(select 1 from auth.mfa_factors where user_id=r.target)then return jsonb_build_object('ok',false);end if;
  update public.staff_members set active=r.was_active where user_id=r.target and removed_at is null;
  update private.console_staff_resets set completed_at=now()where id=r.id;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)values(r.actor,'staff_reset_mfa_completed','allowed','staff',r.target);return jsonb_build_object('ok',true);
 end if;raise exception 'Invalid service action';end $function$
