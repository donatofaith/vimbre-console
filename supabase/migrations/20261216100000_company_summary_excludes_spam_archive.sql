-- Company-level open ticket counts must exclude spam and archived conversations.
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
revoke all on function private.console_company_summary(uuid,text) from public,anon,authenticated,service_role,console_backend;
