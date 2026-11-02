-- Existing Today membership/MFA/session/role guards remain unchanged.
-- Only approved account metadata, support summaries and recorded aggregates.
create function private.console_today_snapshot_value(p_key text,p_day date)returns numeric
language sql stable security definer set search_path=''as $$
 select case p_key
 when 'active_companies'then(select count(*)from private.console_company_daily where day=p_day and active_people>0)
 when 'paying_companies'then case when r.billing_ready then(select count(*)from private.console_company_daily where day=p_day and gbp_paying)end
 when 'monthly_billing'then case when r.billing_ready then(select coalesce(sum(gbp_mrr),0)from private.console_company_daily where day=p_day)end
 when 'trials_ending'then case when r.billing_ready then(select count(*)from private.console_company_daily where day=p_day and trial_end>=r.taken_at and trial_end<r.taken_at+interval '7 days')end
 when 'failed_payments'then case when r.billing_ready then(select count(*)from private.console_company_daily where day=p_day and payment_failed)end
 when 'ai_cost_usd'then(select coalesce(sum(cost_usd),0)from private.console_ai_daily where day=p_day)
 end from private.console_daily_runs r where r.day=p_day
$$;
revoke all on function private.console_today_snapshot_value(text,date)from public,anon,authenticated,service_role,console_backend;

create function private.console_today_workspace()returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC'as $$
declare gate jsonb;out jsonb;staff_role text;d date:=(now()at time zone'UTC')::date;month_start date:=date_trunc('month',d)::date;week_start timestamptz:=date_trunc('week',now()at time zone'UTC')at time zone'UTC';k text;v numeric;previous numeric;series jsonb;trends jsonb:='{}';comparisons jsonb:='{}';
begin
 gate:=private.console_today();if not coalesce((gate->>'ok')::boolean,false)then return gate;end if;
 select role into staff_role from public.staff_members where user_id=auth.uid()and active;
 if staff_role is null or not exists(select 1 from public.staff_permissions where role=staff_role and page='today')then return jsonb_build_object('ok',false,'code','access_denied');end if;
 out:=gate->'data';
 if out?'ai_cost_usd'then
  select case when count(*)filter(where cost is null)>0 then null else coalesce(sum(cost),0)end into v from public.ai_usage where status<>'pending'and created_at>=month_start::timestamptz and created_at<=now();
  out:=jsonb_set(out,'{ai_cost_usd}',coalesce(to_jsonb(v),'null'::jsonb));
 end if;
 if exists(select 1 from public.staff_permissions where role=staff_role and page='companies')then
  out:=out||jsonb_build_object('latest_companies',coalesce((select jsonb_agg(to_jsonb(c))from(select id,name,created_at from public.companies order by created_at desc,id limit 5)c),'[]'::jsonb));
  select count(*)into previous from public.companies where created_at>=week_start-interval '7 days'and created_at<=now()-interval '7 days';
  comparisons:=comparisons||jsonb_build_object('new_companies',jsonb_build_object('previous',previous,'delta',(out->>'new_companies')::numeric-previous,'label','Same point last week'));
  select jsonb_agg(jsonb_build_object('day',day,'value',(select count(*)from public.companies where created_at>=day::timestamptz and created_at<least((day+1)::timestamptz,now())) )order by day)into series from(select (d-n)::date as day from generate_series(0,13)n)days;
  trends:=trends||jsonb_build_object('new_companies',jsonb_build_object('label','Daily signups','series',series));
 end if;
 if out?'tickets_waiting'and exists(select 1 from public.staff_permissions where role=staff_role and page='support')then
  out:=out||jsonb_build_object('latest_tickets',coalesce((select jsonb_agg(to_jsonb(t))from(select id,ticket_number,subject,company_name,category,status,created_at from public.console_support_tickets where staff_role<>'engineering'or category='bug'order by created_at desc,id limit 5)t),'[]'::jsonb));
 end if;
 foreach k in array array['active_companies','paying_companies','monthly_billing','trials_ending','failed_payments','ai_cost_usd']loop
  if out?k then
   previous:=case when k='ai_cost_usd'and d-7<month_start then null else private.console_today_snapshot_value(k,d-7)end;
   if out->k<>'null'::jsonb and previous is not null then comparisons:=comparisons||jsonb_build_object(k,jsonb_build_object('previous',previous,'delta',(out->>k)::numeric-previous,'label','Snapshot 7 days ago'));end if;
   select jsonb_agg(jsonb_build_object('day',day,'value',private.console_today_snapshot_value(k,day))order by day)into series from(select(d-n)::date as day from generate_series(0,13)n where k<>'ai_cost_usd'or d-n>=month_start)days;
   trends:=trends||jsonb_build_object(k,jsonb_build_object('label',case when k='ai_cost_usd'then 'Recorded month to date cost'else 'Recorded daily snapshots'end,'series',series));
  end if;
 end loop;
 out:=out||jsonb_build_object('checked_at',now(),'snapshot_at',(select taken_at from private.console_daily_runs where day=d),'trends',trends,'comparisons',comparisons);
 return jsonb_build_object('ok',true,'data',out);
end $$;
revoke all on function private.console_today_workspace()from public,anon,service_role,console_backend;
grant execute on function private.console_today_workspace()to authenticated;
create function public.console_today_workspace()returns jsonb language sql security invoker set search_path=''as $$select private.console_today_workspace()$$;
revoke all on function public.console_today_workspace()from public,anon,service_role;
grant execute on function public.console_today_workspace()to authenticated;
