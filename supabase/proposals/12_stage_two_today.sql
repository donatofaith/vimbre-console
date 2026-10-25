create or replace function private.console_today()returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare gate jsonb;s public.staff_members;out jsonb;d date:=(now()at time zone 'UTC')::date;finance jsonb;week_start timestamptz:=date_trunc('week',now()at time zone 'UTC')at time zone 'UTC';
begin
 gate:=private.console_request('self','',0);if not coalesce((gate->>'ok')::boolean,false)then return gate;end if;select * into s from public.staff_members where user_id=auth.uid()and active;
 perform private.console_collect_day();
 out:=jsonb_build_object('new_companies',(select count(*)from public.companies where created_at>=week_start),'previous_week',(select count(*)from public.companies where created_at>=week_start-interval '1 week'and created_at<week_start));
 if s.role in('owner','customer_success','growth','engineering')then out:=out||jsonb_build_object('active_companies',(select count(*)from private.console_company_daily where day=d and active_people>0));end if;
 if s.role in('owner','finance')then finance:=private.console_money(d);out:=out||jsonb_build_object('paying_companies',finance->'paying_companies','monthly_billing',finance->'mrr','trials_ending',case when(finance->>'billing_ready')::boolean then(select count(*)from private.console_company_daily where day=d and trial_end between now()and now()+interval '7 days')end,'failed_payments',case when(finance->>'billing_ready')::boolean then(select count(*)from private.console_company_daily where day=d and payment_failed)end);end if;
 if s.role in('owner','support','customer_success','engineering')then out:=out||jsonb_build_object('tickets_waiting',(select count(*)from public.console_support_tickets where status in('new','open')and(s.role<>'engineering'or category='bug')),'oldest_ticket',(select min(created_at)from public.console_support_tickets where status in('new','open')and(s.role<>'engineering'or category='bug')));end if;
 if s.role in('owner','finance','engineering')then out:=out||jsonb_build_object('ai_cost_usd',(select coalesce(sum(cost_usd),0)from private.console_ai_daily where day=d));end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome)values(s.user_id,'today','allowed');return jsonb_build_object('ok',true,'data',out);
end $$;
