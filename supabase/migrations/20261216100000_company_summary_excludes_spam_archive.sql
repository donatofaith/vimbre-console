-- Keep company health, company ticket counts and company detail queues aligned with support triage.
-- Explicit projections only. Existing membership, MFA, session and page guards
-- stay authoritative. No content table privileges are granted to Console.
create or replace function private.console_company_summary(p_company uuid,p_role text)returns jsonb
language sql stable security definer set search_path='' as $$
 with account as(select c.id,private.billing_effective_plan(c.id)plan,b.status provider_status,b.price_id,
 exists(select 1 from private.console_company_access where company_id=c.id)suspended,
 exists(select 1 from private.billing_plan_choices where company_id=c.id)chosen
 from public.companies c left join private.billing_live_accounts b on b.company_id=c.id where c.id=p_company),
 summary as(select jsonb_build_object(
 'seats_used',(select count(*)from public.profiles where company_id=a.id and active),
 'last_active_at',greatest((select max(u.last_sign_in_at)from auth.users u join public.profiles p on p.id=u.id where p.company_id=a.id),(select max(created_at)from public.activity_log where company_id=a.id)),
 'open_tickets',(select count(*)from public.console_support_tickets where company_id=a.id and status<>'resolved' and spam_at is null and archived_at is null),
 'account_status',case when a.suspended then 'suspended'when p_role='growth'then 'open'when a.plan='trial'then 'trialing'when a.plan='enterprise'then 'contract'when a.plan in('starter','growth','business')then case when a.provider_status='active'then 'active'else 'complimentary'end when a.provider_status in('past_due','unpaid')then 'past_due'when a.provider_status='canceled'then 'canceled'when a.chosen then 'free'else 'setup'end
 )||case when p_role='growth'then '{}'::jsonb else jsonb_build_object(
 'plan_name',case a.plan when 'trial'then case a.price_id when 'price_1UVUXb4AwSci2kG6vvor5nsm'then 'Starter'when 'price_1UVUXg4AwSci2kG6AX2jfzEK'then 'Growth'when 'price_1UVUXm4AwSci2kG6lxKPqCNa'then 'Business'else 'Trial'end when 'starter'then 'Starter'when 'growth'then 'Growth'when 'business'then 'Business'when 'enterprise'then 'Enterprise'else 'Free'end,
 'seat_limit',case a.plan when 'free'then 3 when 'starter'then 10 when 'growth'then 50 when 'business'then 250 when 'trial'then case a.price_id when 'price_1UVUXb4AwSci2kG6vvor5nsm'then 10 when 'price_1UVUXg4AwSci2kG6AX2jfzEK'then 50 when 'price_1UVUXm4AwSci2kG6lxKPqCNa'then 250 end end)end data from account a)
 select data from summary
$$;
revoke all on function private.console_company_summary(uuid,text)from public,anon,authenticated,service_role,console_backend;

create or replace function private.console_company_workspace(p_company uuid default null,p_search text default '',p_page integer default 0)returns jsonb
language plpgsql security definer set search_path='' as $$
declare gate jsonb;result jsonb;staff_role text;begin
 if p_company is null then
  gate:=private.console_request('companies',p_search,p_page);
 else
  gate:=private.console_account_actions('company',jsonb_build_object('id',p_company));
 end if;
 if not coalesce((gate->>'ok')::boolean,false)then return gate;end if;
 select role into staff_role from public.staff_members where user_id=auth.uid()and active;
 if staff_role is null then return jsonb_build_object('ok',false,'code','access_denied');end if;
 if p_company is null then
  select coalesce(jsonb_agg(item||private.console_company_summary((item->>'id')::uuid,staff_role)order by ordinal),'[]'::jsonb)into result
  from jsonb_array_elements(gate->'data')with ordinality entries(item,ordinal);
 else
  result:=(gate->'data')||private.console_company_summary(p_company,staff_role)||jsonb_build_object(
   'main_contact',(select jsonb_build_object('full_name',p.full_name,'email',p.email)from public.profiles p join public.companies c on c.id=p.company_id where p.company_id=p_company and p.active and p.role='hr_admin'order by(p.id=c.created_by)desc,p.created_at,p.id limit 1),
   'usage',case when staff_role in('owner','customer_success','growth')then(select jsonb_build_object('as_of',day,'active_people',active_people,'decisions',decisions,'context_added',context_added,'roles_filled',roles_filled,'done_tasks',done_tasks,'cover_moments',role_views)from private.console_company_daily where company_id=p_company order by day desc limit 1)end,
   'support_tickets',case when exists(select 1 from public.staff_permissions where role=staff_role and page='support')then coalesce((select jsonb_agg(to_jsonb(t))from(select id,ticket_number,subject,category,status,updated_at from public.console_support_tickets where company_id=p_company and spam_at is null and archived_at is null and(staff_role<>'engineering'or category='bug')order by updated_at desc,id limit 10)t),'[]'::jsonb)else '[]'::jsonb end);
 end if;
 return jsonb_build_object('ok',true,'data',result);
end $$;
revoke all on function private.console_company_workspace(uuid,text,integer)from public,anon,service_role,console_backend;
grant execute on function private.console_company_workspace(uuid,text,integer)to authenticated;
create or replace function public.console_company_workspace(p_company uuid default null,p_search text default '',p_page integer default 0)returns jsonb
language sql security invoker set search_path=''as $$select private.console_company_workspace(p_company,p_search,p_page)$$;
revoke all on function public.console_company_workspace(uuid,text,integer)from public,anon,service_role;
grant execute on function public.console_company_workspace(uuid,text,integer)to authenticated;
