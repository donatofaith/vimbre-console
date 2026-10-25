CREATE OR REPLACE FUNCTION private.bootstrap_company_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare company uuid; company_name text; person_name text; invite public.invitations; staff_inv private.console_staff_invites;
begin
 if new.raw_app_meta_data->>'console_invite_hash' is not null then
  select * into staff_inv from private.console_staff_invites where token_hash=new.raw_app_meta_data->>'console_invite_hash' for update;
  if not found or staff_inv.email<>lower(new.email) or staff_inv.accepted_at is not null or staff_inv.revoked_at is not null or staff_inv.expires_at<=now() or new.email_confirmed_at is null or not exists(select 1 from public.staff_members where user_id=staff_inv.created_by and active and role='owner') then raise exception 'Staff invitation is unavailable';end if;
  insert into public.staff_members(user_id,full_name,role)values(new.id,staff_inv.full_name,staff_inv.role);
  update private.console_staff_invites set accepted_at=now()where id=staff_inv.id;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)values(staff_inv.created_by,'staff_invitation_accepted','allowed','staff',new.id::text);
  return new;
 end if;
 if new.raw_user_meta_data->>'invitation_id' is not null then
  select * into invite from public.invitations where id=(new.raw_user_meta_data->>'invitation_id')::uuid
   and email=lower(new.email) and status='pending' and expires_at>now() and invited_user_id is null;
  if not found then raise exception 'Invitation is unavailable';end if;
  perform 1 from public.companies where id=invite.company_id for update;
  select * into invite from public.invitations where id=invite.id and email=lower(new.email) and status='pending' and expires_at>now() and invited_user_id is null for update;
  if not found then raise exception 'Invitation is unavailable';end if;
  insert into public.profiles(id,company_id,full_name,email,role,department_id,active)
   values(new.id,invite.company_id,invite.full_name,lower(new.email),invite.role,invite.department_id,false);
  update public.invitations set invited_user_id=new.id where id=invite.id;
  return new;
 end if;
 company_name:=btrim(new.raw_user_meta_data->>'company_name');person_name:=btrim(new.raw_user_meta_data->>'full_name');
 if company_name is null or char_length(company_name) not between 1 and 120 or person_name is null or char_length(person_name) not between 1 and 100 or new.email is null then raise exception 'A valid company name, full name and email are required';end if;
 insert into public.companies(name,contact_email,created_by) values(company_name,lower(new.email),new.id) returning id into company;
 insert into public.profiles(id,company_id,full_name,email,role) values(new.id,company,person_name,lower(new.email),'hr_admin');
 return new;
end; $function$

