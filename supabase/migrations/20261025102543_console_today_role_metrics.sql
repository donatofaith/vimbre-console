create function private.console_today() returns jsonb language plpgsql security definer set search_path='' as $$
declare gate jsonb;s public.staff_members;out jsonb;ready boolean;week_start timestamptz:=date_trunc('week',now() at time zone 'UTC') at time zone 'UTC';
begin
 gate:=private.console_request('self','',0);if not coalesce((gate->>'ok')::boolean,false) then return gate;end if;
 select * into s from public.staff_members where user_id=auth.uid() and active;
 select exists(select 1 from public.console_billing_subscriptions where stripe_updated_at is not null) into ready;
 out:=jsonb_build_object('new_companies',(select count(*) from public.companies where created_at>=week_start),'previous_week',(select count(*) from public.companies where created_at>=week_start-interval '1 week' and created_at<week_start),'active_companies',(select count(distinct p.company_id) from public.profiles p join auth.users u on u.id=p.id where p.active and u.last_sign_in_at>=now()-interval '7 days'));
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
