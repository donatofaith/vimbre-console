-- Stage Two reporting inputs and aggregate-only reporting API.
create table if not exists public.console_finance_inputs (
 month date primary key,
 cash_balance numeric(14,2) not null default 0 check(cash_balance>=0),
 other_monthly_costs numeric(14,2) not null default 0 check(other_monthly_costs>=0),
 marketing_spend numeric(14,2) not null default 0 check(marketing_spend>=0),
 updated_by uuid references public.staff_members(user_id),
 updated_at timestamptz not null default now()
);
create table if not exists public.console_forecast_assumptions (
 id boolean primary key default true check(id),
 new_paying_companies numeric(10,2) not null default 1 check(new_paying_companies>=0),
 monthly_churn numeric(5,2) not null default 5 check(monthly_churn between 0 and 100),
 average_monthly_price numeric(14,2) not null default 99 check(average_monthly_price>=0),
 upgrade_share numeric(5,2) not null default 0 check(upgrade_share between 0 and 100),
 updated_by uuid references public.staff_members(user_id),
 updated_at timestamptz not null default now()
);
insert into public.console_forecast_assumptions(id) values(true) on conflict do nothing;
insert into public.staff_permissions(role,page,access) values('owner','digest','full') on conflict(role,page) do update set access='full';
create table if not exists public.console_digest_settings (
 id boolean primary key default true check(id),
 recipient_email text not null default '',
 send_time time not null default '08:00',
 enabled boolean not null default false,
 updated_by uuid references public.staff_members(user_id),
 updated_at timestamptz not null default now(),
 check(length(recipient_email)<=320 and (recipient_email='' or position('@' in recipient_email)>1))
);
insert into public.console_digest_settings(id) values(true) on conflict do nothing;
alter table public.console_finance_inputs enable row level security;
alter table public.console_forecast_assumptions enable row level security;
alter table public.console_digest_settings enable row level security;
revoke all on public.console_finance_inputs,public.console_forecast_assumptions,public.console_digest_settings from public,anon,authenticated,service_role;
grant select,insert,update on public.console_finance_inputs,public.console_forecast_assumptions,public.console_digest_settings to console_backend;
create policy console_finance_backend on public.console_finance_inputs for all to console_backend using(true) with check(true);
create policy console_forecast_backend on public.console_forecast_assumptions for all to console_backend using(true) with check(true);
create policy console_digest_backend on public.console_digest_settings for all to console_backend using(true) with check(true);

create or replace function private.console_stage_two(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare ident jsonb:=private.console_identity(); uid uuid; staff public.staff_members; page_name text; access_mode text; result jsonb; current_month date:=date_trunc('month',now() at time zone 'UTC')::date; mrr numeric; paying integer; ai_cost numeric; finance public.console_finance_inputs; assumptions public.console_forecast_assumptions; digest public.console_digest_settings; primary_id uuid; fallback_id uuid; n numeric; i integer; forecasts jsonb;
begin
 uid:=nullif(ident->>'user_id','')::uuid;
 if uid is null or not coalesce((ident->>'confirmed')::boolean,false) then return jsonb_build_object('ok',false,'code','sign_in'); end if;
 if ident->>'aal' is distinct from 'aal2' then return jsonb_build_object('ok',false,'code','mfa_required'); end if;
 if nullif(ident->>'session_id','') is null or not coalesce((ident->>'valid')::boolean,false) then return jsonb_build_object('ok',false,'code','session_expired'); end if;
 select * into staff from public.staff_members where user_id=uid and active;
 if not found then insert into public.staff_activity_log(staff_user_id,action,outcome) values(uid,'stage_two','denied'); return jsonb_build_object('ok',false,'code','access_denied'); end if;
 if not exists(select 1 from public.staff_console_sessions where session_id=(ident->>'session_id')::uuid and user_id=uid and not revoked and last_activity_at>now()-interval '30 minutes') then return jsonb_build_object('ok',false,'code','session_expired'); end if;
 if jsonb_typeof(coalesce(p_payload,'{}'::jsonb)) is distinct from 'object' then return jsonb_build_object('ok',false,'code','invalid_input'); end if;

 if p_action='load' then
  page_name:=p_payload->>'page';
  select access into access_mode from public.staff_permissions where role=staff.role and page=page_name;
  if access_mode is null then insert into public.staff_activity_log(staff_user_id,action,outcome) values(uid,'stage_two','denied'); return jsonb_build_object('ok',false,'code','access_denied'); end if;
  if page_name='health' then
   select jsonb_build_object(
    'active_companies',(select count(*) from public.companies c where exists(select 1 from public.profiles p join auth.users u on u.id=p.id where p.company_id=c.id and p.active and u.last_sign_in_at>=now()-interval '7 days')),
    'healthy',(select count(*) from public.companies c where (select count(*) from public.profiles p join auth.users u on u.id=p.id where p.company_id=c.id and p.active and u.last_sign_in_at>=now()-interval '7 days')>=2 and (exists(select 1 from public.decisions d where d.company_id=c.id and d.deleted_at is null and d.created_at>=now()-interval '14 days') or exists(select 1 from public.actions a where a.company_id=c.id and a.deleted_at is null and a.context_added_at>=now()-interval '14 days'))),
    'slipping',(select count(*) from public.companies c where (select count(*) from public.profiles p join auth.users u on u.id=p.id where p.company_id=c.id and p.active and u.last_sign_in_at>=now()-interval '7 days')=1 or (not exists(select 1 from public.decisions d where d.company_id=c.id and d.deleted_at is null and d.created_at>=now()-interval '14 days') and not exists(select 1 from public.actions a where a.company_id=c.id and a.deleted_at is null and a.context_added_at>=now()-interval '14 days'))),
    'quiet',(select count(*) from public.companies c where not exists(select 1 from public.profiles p join auth.users u on u.id=p.id where p.company_id=c.id and p.active and u.last_sign_in_at>=now()-interval '14 days')),
    'companies',(select coalesce(jsonb_agg(to_jsonb(x) order by x.name),'[]'::jsonb) from (select c.id,c.name,(select count(*) from public.profiles p join auth.users u on u.id=p.id where p.company_id=c.id and p.active and u.last_sign_in_at>=now()-interval '7 days') active_people,(select count(*) from public.profiles p where p.company_id=c.id and p.active) seats_used,(select count(*) from public.work_handovers h where h.company_id=c.id and h.created_at>=now()-interval '30 days') cover_moments,(select count(*) from public.decisions d where d.company_id=c.id and d.deleted_at is null and d.created_at>=now()-interval '30 days') decisions_30d,(select case when count(*)=0 then 0 else round(100.0*count(distinct p.id) filter(where exists(select 1 from public.role_items ri where ri.owner_id=p.id and ri.company_id=c.id and ri.deleted_at is null))/(count(distinct p.id)) end from public.profiles p where p.company_id=c.id and p.active) roles_filled,(select case when count(*)=0 then null else round(100.0*count(*) filter(where a.status='done' and a.completed_at is not null and a.due_at is not null and a.completed_at<=a.due_at)/count(*) end from public.actions a where a.company_id=c.id and a.deleted_at is null and a.created_at>=now()-interval '30 days') tasks_on_time,case when (select count(*) from public.profiles p join auth.users u on u.id=p.id where p.company_id=c.id and p.active and u.last_sign_in_at>=now()-interval '7 days')=0 then 'Quiet' when (select count(*) from public.profiles p join auth.users u on u.id=p.id where p.company_id=c.id and p.active and u.last_sign_in_at>=now()-interval '7 days')=1 then 'Slipping' else 'Healthy' end health from public.companies c order by c.name limit 500)x),
    'retention',(select coalesce(jsonb_agg(to_jsonb(x) order by x.month desc),'[]'::jsonb) from (select to_char(date_trunc('month',c.created_at at time zone 'UTC'),'YYYY-MM') month,count(*) total,count(*) filter(where exists(select 1 from public.profiles p join auth.users u on u.id=p.id where p.company_id=c.id and p.active and u.last_sign_in_at>=c.created_at+interval '28 days')) w4,count(*) filter(where exists(select 1 from public.profiles p join auth.users u on u.id=p.id where p.company_id=c.id and p.active and u.last_sign_in_at>=c.created_at+interval '56 days')) w8,count(*) filter(where exists(select 1 from public.profiles p join auth.users u on u.id=p.id where p.company_id=c.id and p.active and u.last_sign_in_at>=c.created_at+interval '84 days')) w12 from public.companies c group by 1 order by 1 desc limit 12)x)
   ) into result;
  elsif page_name in ('money','investor') then
   if staff.role not in ('owner','finance') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
   mrr := (select coalesce(sum(amount_minor::numeric/(case when billing_interval='year' then 1200 else 100 end)),0) from public.console_billing_subscriptions where status='active');
   paying := (select count(*) from public.console_billing_subscriptions where status='active');
   finance := (select f from public.console_finance_inputs f where month=current_month);
   ai_cost := (select coalesce(sum(cost),0) from public.ai_usage where created_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC' and status='succeeded');
   assumptions := (select a from public.console_forecast_assumptions a where id=true);
   select coalesce(jsonb_agg(jsonb_build_object('month',to_char((current_month+(i||' months')::interval),'YYYY-MM'),'cautious',round((mrr+((i*coalesce(assumptions.new_paying_companies,0)*coalesce(assumptions.average_monthly_price,0))-(mrr*i*coalesce(assumptions.monthly_churn,0)/100)),2),'expected',round((mrr+((i*coalesce(assumptions.new_paying_companies,0)*coalesce(assumptions.average_monthly_price,0))+(mrr*i*coalesce(assumptions.upgrade_share,0)/100)-(mrr*i*coalesce(assumptions.monthly_churn,0)/100)),2),'ambitious',round((mrr+((i*(coalesce(assumptions.new_paying_companies,0)+1)*coalesce(assumptions.average_monthly_price,0))+(mrr*i*coalesce(assumptions.upgrade_share,0)/100)-(mrr*i*greatest(coalesce(assumptions.monthly_churn,0)-2,0)/100)),2))) order by i),'[]'::jsonb) into forecasts from generate_series(1,12)i;
   result:=jsonb_build_object('mrr',case when exists(select 1 from public.console_billing_subscriptions where stripe_updated_at is not null) then mrr else null end,'arr',case when exists(select 1 from public.console_billing_subscriptions where stripe_updated_at is not null) then mrr*12 else null end,'paying_companies',case when exists(select 1 from public.console_billing_subscriptions where stripe_updated_at is not null) then paying else null end,'average_revenue',case when paying>0 and exists(select 1 from public.console_billing_subscriptions where stripe_updated_at is not null) then mrr/paying else null end,'finance_inputs',case when finance.month is null then jsonb_build_object('cash_balance',0,'other_monthly_costs',0,'marketing_spend',0) else to_jsonb(finance) end,'assumptions',to_jsonb(assumptions),'form',jsonb_build_object('cash_balance',coalesce(finance.cash_balance,0),'other_monthly_costs',coalesce(finance.other_monthly_costs,0),'marketing_spend',coalesce(finance.marketing_spend,0),'new_paying_companies',coalesce(assumptions.new_paying_companies,1),'monthly_churn',coalesce(assumptions.monthly_churn,5),'average_monthly_price',coalesce(assumptions.average_monthly_price,99),'upgrade_share',coalesce(assumptions.upgrade_share,0)),'forecast',case when exists(select 1 from public.console_billing_subscriptions where stripe_updated_at is not null) then forecasts else '[]'::jsonb end,'runway_months',case when coalesce(finance.other_monthly_costs,0)+coalesce(ai_cost,0)>0 then round(coalesce(finance.cash_balance,0)/(coalesce(finance.other_monthly_costs,0)+coalesce(ai_cost,0)),1) else null end,'draft',null,'history','[]'::jsonb);
  elsif page_name='ai_costs' then
   if staff.role not in ('owner','finance','engineering') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
   select coalesce(sum(cost),0) into ai_cost from public.ai_usage where created_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC' and status='succeeded';
   select jsonb_build_object('month_cost',ai_cost,'month_calls',(select count(*) from public.ai_usage where created_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC'),'failed_calls',(select count(*) from public.ai_usage where created_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC' and status in ('failed','error')),'fallback_rate',null,'usage',(select coalesce(jsonb_agg(to_jsonb(x) order by x.cost desc),'[]'::jsonb) from (select u.task,coalesce(m.model_name,u.model_id::text) model,count(*) calls,sum(u.input_tokens) input_tokens,sum(u.output_tokens) output_tokens,case when bool_or(u.cost_is_estimate) then null else sum(u.cost) end cost,null::numeric revenue_share,count(*) filter(where u.status in ('failed','error')) failures from public.ai_usage u left join public.ai_models m on m.id=u.model_id where u.created_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC' group by u.task,m.model_name,u.model_id limit 100)x)) into result;
  elsif page_name='ai_settings' then
   if staff.role not in ('owner','engineering') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
   select jsonb_build_object('primary_model',(select model_name from public.ai_models where enabled order by provider,model_name limit 1),'fallback_model',(select model_name from public.ai_models where enabled order by provider,model_name offset 1 limit 1),'daily_request_limit',(select daily_request_limit from public.ai_limits order by plan limit 1),'monthly_request_limit',(select monthly_request_limit from public.ai_limits order by plan limit 1),'daily_cost_limit',(select daily_cost_limit from public.ai_limits order by plan limit 1),'monthly_cost_limit',(select monthly_cost_limit from public.ai_limits order by plan limit 1),'enabled',(select coalesce(bool_and(enabled),false) from public.ai_limits)) into result;
  elsif page_name='digest' then
   if staff.role<>'owner' then return jsonb_build_object('ok',false,'code','access_denied'); end if;
   select jsonb_build_object('form',jsonb_build_object('email',recipient_email,'send_time',to_char(send_time,'HH24:MI'),'enabled',enabled)) into result from public.console_digest_settings where id=true;
  else return jsonb_build_object('ok',false,'code','not_available');
  end if;
 elsif p_action='finance_inputs' then
  if staff.role not in ('owner','finance') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  insert into public.console_finance_inputs(month,cash_balance,other_monthly_costs,marketing_spend,updated_by) values(current_month,coalesce(nullif(p_payload->>'cash_balance','')::numeric,0),coalesce(nullif(p_payload->>'other_monthly_costs','')::numeric,0),coalesce(nullif(p_payload->>'marketing_spend','')::numeric,0),uid) on conflict(month) do update set cash_balance=excluded.cash_balance,other_monthly_costs=excluded.other_monthly_costs,marketing_spend=excluded.marketing_spend,updated_by=uid,updated_at=now();
  result:=jsonb_build_object('saved',true);
 elsif p_action='forecast_assumptions' then
  if staff.role not in ('owner','finance') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  update public.console_forecast_assumptions set new_paying_companies=coalesce(nullif(p_payload->>'new_paying_companies','')::numeric,0),monthly_churn=coalesce(nullif(p_payload->>'monthly_churn','')::numeric,0),average_monthly_price=coalesce(nullif(p_payload->>'average_monthly_price','')::numeric,0),upgrade_share=coalesce(nullif(p_payload->>'upgrade_share','')::numeric,0),updated_by=uid,updated_at=now() where id=true;
  result:=jsonb_build_object('saved',true);
 elsif p_action='digest_settings' then
  if staff.role<>'owner' then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  update public.console_digest_settings set recipient_email=lower(btrim(coalesce(p_payload->>'email',''))),send_time=coalesce(nullif(p_payload->>'send_time','')::time,'08:00'),enabled=false,updated_by=uid,updated_at=now() where id=true;
  result:=jsonb_build_object('saved',true,'delivery_enabled',false);
 elsif p_action='ai_settings' then
  if staff.role not in ('owner','engineering') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  begin primary_id:=(select id from public.ai_models where model_name=p_payload->>'primary_model' and enabled limit 1);exception when others then primary_id:=null;end;
  begin fallback_id:=(select id from public.ai_models where model_name=p_payload->>'fallback_model' and enabled and model_name is distinct from p_payload->>'primary_model' limit 1);exception when others then fallback_id:=null;end;
  if primary_id is null then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  update public.ai_task_routes set primary_model_id=primary_id,fallback_model_id=fallback_id,enabled=coalesce((p_payload->>'enabled')::boolean,true) where true;
  update public.ai_limits set daily_request_limit=greatest(0,coalesce(nullif(p_payload->>'daily_request_limit','')::integer,daily_request_limit)),monthly_request_limit=greatest(0,coalesce(nullif(p_payload->>'monthly_request_limit','')::integer,monthly_request_limit)),daily_cost_limit=greatest(0,coalesce(nullif(p_payload->>'daily_cost_limit','')::numeric,daily_cost_limit)),monthly_cost_limit=greatest(0,coalesce(nullif(p_payload->>'monthly_cost_limit','')::numeric,monthly_cost_limit)),enabled=coalesce((p_payload->>'enabled')::boolean,true);
  insert into public.staff_activity_log(staff_user_id,action,outcome) values(uid,'ai_settings_changed','allowed');
  result:=jsonb_build_object('saved',true);
 else return jsonb_build_object('ok',false,'code','invalid_input');
 end if;
 update public.staff_console_sessions set last_activity_at=now() where session_id=(ident->>'session_id')::uuid and user_id=uid and not revoked;
 insert into public.staff_activity_log(staff_user_id,action,outcome) values(uid,left(coalesce(p_action,'stage_two'),80),'allowed');
 return jsonb_build_object('ok',true,'data',result);
exception when invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('ok',false,'code','invalid_input');
end $$;
revoke all on function private.console_stage_two(text,jsonb) from public,anon,authenticated,service_role;
grant create on schema private to console_backend;
alter function private.console_stage_two(text,jsonb) owner to postgres;
revoke create on schema private from console_backend;
create or replace function public.console_stage_two(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$select private.console_stage_two(p_action,p_payload)$$;
revoke all on function public.console_stage_two(text,jsonb) from public,anon,service_role;
grant execute on function public.console_stage_two(text,jsonb) to authenticated;
