create table private.console_investor_drafts(month date primary key check(extract(day from month)=1),body text not null check(length(body)<=10000),version integer not null default 1,updated_by uuid not null references public.staff_members(user_id),updated_at timestamptz not null default now());
create table private.console_investor_shares(id uuid primary key default gen_random_uuid(),token_hash text unique not null check(token_hash~'^[a-f0-9]{64}$'),payload jsonb not null,expires_at timestamptz not null,revoked boolean not null default false,created_by uuid not null references public.staff_members(user_id),created_at timestamptz not null default now());
alter table private.console_investor_drafts enable row level security;
alter table private.console_investor_shares enable row level security;
revoke all on private.console_investor_drafts,private.console_investor_shares from public,anon,authenticated,service_role,console_backend;
create function private.console_investor_numbers(p_month date)returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare rows jsonb:='[]';m date;d date;r jsonb;cfg private.console_reporting_settings;previous date;
begin
 select *into cfg from private.console_reporting_settings;
 for m in select generate_series(p_month-interval '11 months',p_month,interval '1 month')::date loop
  select max(day)into d from private.console_daily_runs where day>=m and day<m+interval '1 month'and day<=(now()at time zone 'UTC')::date;
  r:=private.console_money(d);previous:=m-1;
  rows:=rows||jsonb_build_array(jsonb_build_object('month',m,'snapshot_day',d,'complete',d=(m+interval '1 month')::date-1,'mrr',r->'mrr','arr',r->'arr','growth_percent',r->'growth_percent','paying_companies',r->'paying_companies','new_companies',case when coalesce((r->>'billing_ready')::boolean,false)and coalesce((r->>'history_ready')::boolean,false)then(select count(*)from private.console_company_daily c where c.day=d and c.gbp_paying and not exists(select 1 from private.console_company_daily old where old.day=previous and old.company_id=c.company_id and old.gbp_paying))end,'lost_companies',r->'companies_lost','retention_percent',r->'retention_percent','margin_percent',r->'margin_percent','runway_months',r->'runway_months','started_companies',case when cfg.onboarding_confirmed and d is not null then(select count(*)from private.console_company_daily where day=d and onboarding_steps=5 and joined_at>=m and joined_at<m+interval '1 month')end,'finance_entered_by_hand',exists(select 1 from private.console_finance_inputs where month=m)));
 end loop;
 return jsonb_build_object('month',p_month,'currency','GBP','rows',rows,'onboarding_confirmed',cfg.onboarding_confirmed,'cohorts',coalesce((select jsonb_agg(to_jsonb(x))from(select to_char(c.joined_at,'YYYY-MM')cohort,count(w4.day)observed_4,count(*)filter(where w4.active_people>0)active_4,count(w8.day)observed_8,count(*)filter(where w8.active_people>0)active_8,count(w12.day)observed_12,count(*)filter(where w12.active_people>0)active_12 from private.console_company_daily c left join private.console_company_daily w4 on w4.company_id=c.company_id and w4.day=(c.joined_at at time zone 'UTC')::date+28 left join private.console_company_daily w8 on w8.company_id=c.company_id and w8.day=(c.joined_at at time zone 'UTC')::date+56 left join private.console_company_daily w12 on w12.company_id=c.company_id and w12.day=(c.joined_at at time zone 'UTC')::date+84 where c.day=(select max(day)from private.console_daily_runs where day<(p_month+interval '1 month'))group by 1 order by 1 desc limit 12)x),'[]'::jsonb));
end $$;
revoke all on function private.console_investor_numbers(date)from public,anon,authenticated,service_role,console_backend;
create function private.console_investor(p_action text,p_payload jsonb default '{}')returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare gate jsonb;s public.staff_members;r jsonb;m date:=date_trunc('month',coalesce((p_payload->>'month')::date,current_date))::date;target uuid;expiry timestamptz;
begin
 gate:=private.console_custom_gate('investor');if not coalesce((gate->>'ok')::boolean,false)then return gate;end if;
 select *into s from public.staff_members where user_id=auth.uid()and active;
 if s.role not in('owner','finance')or(p_action<>'read'and s.role<>'owner')then insert into public.staff_activity_log(staff_user_id,action,outcome)values(s.user_id,'investor_access','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
 if m>date_trunc('month',current_date)::date or m<date '2020-01-01'then return jsonb_build_object('ok',false,'code','invalid_input');end if;
 if p_action='read'then
  perform private.console_collect_day();r:=private.console_investor_numbers(m)||jsonb_build_object('draft',coalesce((select jsonb_build_object('body',body,'version',version)from private.console_investor_drafts where month=m),'{"body":"","version":0}'::jsonb),'shares',case when s.role='owner'then coalesce((select jsonb_agg(jsonb_build_object('id',id,'expires_at',expires_at,'revoked',revoked,'created_at',created_at)order by created_at desc)from private.console_investor_shares where created_by=s.user_id),'[]'::jsonb)else '[]'::jsonb end);
 elsif p_action='save'then
  insert into private.console_investor_drafts(month,body,updated_by)values(m,p_payload->>'body',s.user_id)on conflict(month)do update set body=excluded.body,updated_by=s.user_id,updated_at=now(),version=console_investor_drafts.version+1 where console_investor_drafts.version=(p_payload->>'version')::integer returning jsonb_build_object('body',body,'version',version)into r;
  if r is null then return jsonb_build_object('ok',false,'code','conflict');end if;
 elsif p_action='share'then
  expiry:=(p_payload->>'expires_at')::timestamptz;if expiry<=now()or expiry>now()+interval '30 days'or coalesce(p_payload->>'hash','')!~'^[a-f0-9]{64}$'then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  r:=private.console_investor_numbers(m)||jsonb_build_object('body',coalesce((select body from private.console_investor_drafts where month=m),''));
  insert into private.console_investor_shares(token_hash,payload,expires_at,created_by)values(p_payload->>'hash',r,expiry,s.user_id)returning id into target;r:=jsonb_build_object('id',target,'expires_at',expiry);
 elsif p_action='revoke'then
  target:=(p_payload->>'id')::uuid;update private.console_investor_shares set revoked=true where id=target; r:=jsonb_build_object('saved',found);
 else return jsonb_build_object('ok',false,'code','invalid_input');end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)values(s.user_id,'investor_'||p_action,'allowed','investor',target);
 return jsonb_build_object('ok',true,'data',r);
exception when check_violation or not_null_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow then return jsonb_build_object('ok',false,'code','invalid_input');end $$;
revoke all on function private.console_investor(text,jsonb)from public,anon,service_role,console_backend;
grant execute on function private.console_investor(text,jsonb)to authenticated;
create function public.console_investor(p_action text,p_payload jsonb default '{}')returns jsonb language sql security invoker set search_path=''as $$select private.console_investor(p_action,p_payload)$$;
revoke all on function public.console_investor(text,jsonb)from public,anon,service_role;
grant execute on function public.console_investor(text,jsonb)to authenticated;
create function private.console_investor_shared(p_hash text)returns jsonb language sql security definer set search_path=''as $$select payload||jsonb_build_object('expires_at',expires_at)from private.console_investor_shares where token_hash=p_hash and not revoked and expires_at>now()and exists(select 1 from public.staff_members s where s.user_id=created_by and s.active and s.role='owner')$$;
revoke all on function private.console_investor_shared(text)from public,service_role,console_backend;
grant execute on function private.console_investor_shared(text)to anon,authenticated;
create function public.console_investor_shared(p_hash text)returns jsonb language sql security invoker set search_path=''as $$select private.console_investor_shared(p_hash)$$;
revoke all on function public.console_investor_shared(text)from public,service_role;
grant usage on schema private to anon;
grant execute on function public.console_investor_shared(text)to anon,authenticated;
