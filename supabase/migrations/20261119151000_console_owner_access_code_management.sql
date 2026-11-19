-- Owners can inspect access-code metadata and issue/revoke company-specific
-- grants. Issued plaintext codes are returned once and are NEVER persisted.
-- This is separate from Stripe coupons and payment transactions.
create or replace function public.console_access_code_actions(
 p_action text, p_company uuid, p_payload jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path to ''
as $function$
declare
 staff_role text;
 issued jsonb;
 wanted uuid;
 days integer;
 result jsonb;
begin
 if auth.uid() is null or (auth.jwt()->>'aal') is distinct from 'aal2' then
  return jsonb_build_object('ok',false,'code','mfa_required');
 end if;
 select role into staff_role from public.staff_members
 where user_id=auth.uid() and active;
 if staff_role is distinct from 'owner' then
  return jsonb_build_object('ok',false,'code','access_denied');
 end if;
 if p_company is null or not exists(select 1 from public.companies where id=p_company) then
  return jsonb_build_object('ok',false,'code','not_found');
 end if;
 if p_action='list' then
  select coalesce(jsonb_agg(jsonb_build_object(
   'id',c.id,'plan',c.plan,'redeemed',c.redeemed_at is not null,
   'redeemed_at',c.redeemed_at,'created_at',c.created_at,
   'expires_at',case when c.expires_at='infinity'::timestamptz then null else c.expires_at end,
   'lifetime',c.expires_at='infinity'::timestamptz,
   'revoked',c.revoked_at is not null,
   'active',c.revoked_at is null and c.redeemed_at is not null and c.expires_at>now()
  ) order by c.created_at desc),'[]'::jsonb) into result
  from private.billing_access_codes c where c.company_id=p_company;
  return jsonb_build_object('ok',true,'data',result);
 elsif p_action='issue' then
  if coalesce(p_payload->>'plan','') not in ('starter','growth','business')
     or jsonb_typeof(coalesce(p_payload->'lifetime','false'::jsonb)) <> 'boolean'
     or jsonb_typeof(coalesce(p_payload->'days','30'::jsonb)) <> 'number'
     or (p_payload->>'days') !~ '^[0-9]{1,3}$' then
   return jsonb_build_object('ok',false,'code','invalid_input');
  end if;
  days:=(coalesce(p_payload->>'days','30'))::integer;
  if days not between 1 and 365 then
   return jsonb_build_object('ok',false,'code','invalid_input');
  end if;
  if coalesce((p_payload->>'lifetime')::boolean,false) then
   issued:=private.billing_issue_lifetime_access_code(p_company,p_payload->>'plan');
  else
   issued:=private.billing_issue_access_code(p_company,p_payload->>'plan',days);
  end if;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)
  values(auth.uid(),'access_code_issue','allowed','company',p_company);
  return jsonb_build_object('ok',true,'data',issued);
 elsif p_action='revoke' then
  if coalesce(p_payload->>'id','') !~ '^[0-9a-fA-F-]{36}$' then
   return jsonb_build_object('ok',false,'code','invalid_input');
  end if;
  wanted:=(p_payload->>'id')::uuid;
  update private.billing_access_codes set revoked_at=now()
  where id=wanted and company_id=p_company and revoked_at is null;
  if not found then return jsonb_build_object('ok',false,'code','not_found');end if;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)
  values(auth.uid(),'access_code_revoke','allowed','company',p_company);
  return jsonb_build_object('ok',true,'data',jsonb_build_object('revoked',true));
 end if;
 return jsonb_build_object('ok',false,'code','invalid_input');
exception when invalid_text_representation or numeric_value_out_of_range then
 return jsonb_build_object('ok',false,'code','invalid_input');
end;
$function$;
revoke all on function public.console_access_code_actions(text,uuid,jsonb) from public, anon;
grant execute on function public.console_access_code_actions(text,uuid,jsonb) to authenticated;
