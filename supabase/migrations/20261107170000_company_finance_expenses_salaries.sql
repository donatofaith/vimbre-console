create table private.console_finance_fx_rates(
 month date primary key check(extract(day from month)=1),
 usd_to_gbp numeric check(usd_to_gbp>0 and usd_to_gbp<100),
 ngn_to_gbp numeric check(ngn_to_gbp>0 and ngn_to_gbp<100000000),
 fx_date date,
 updated_by uuid not null references public.staff_members(user_id),
 updated_at timestamptz not null default now(),
 version integer not null default 1,
 check((usd_to_gbp is null and ngn_to_gbp is null) or fx_date is not null)
);
alter table private.console_finance_fx_rates enable row level security;
revoke all on private.console_finance_fx_rates from public,anon,authenticated,service_role,console_backend;

create table private.console_expenses(
 id uuid primary key default gen_random_uuid(),
 description text not null check(length(trim(description)) between 2 and 160),
 vendor text check(vendor is null or length(vendor)<=160),
 category text not null check(category in('hosting','software','infrastructure','marketing','operations','professional_services','travel','equipment','other')),
 notes text check(notes is null or length(notes)<=2000),
 amount_minor bigint not null check(amount_minor>0),
 currency text not null check(currency in('GBP','USD','NGN')),
 incurred_on date not null,
 due_on date,
 status text not null default 'unpaid' check(status in('paid','unpaid')),
 paid_on date,
 payment_reference text check(payment_reference is null or length(payment_reference)<=160),
 receipt_path text check(receipt_path is null or receipt_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,160}$'),
 created_by uuid not null references public.staff_members(user_id),
 updated_by uuid not null references public.staff_members(user_id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check((status='paid')=(paid_on is not null))
);
create index console_expenses_month on private.console_expenses(incurred_on,status);

create table private.console_salary_profiles(
 id uuid primary key default gen_random_uuid(),
 staff_user_id uuid not null references public.staff_members(user_id),
 staff_name text not null,
 monthly_amount_minor bigint not null check(monthly_amount_minor>0),
 currency text not null check(currency in('GBP','USD','NGN')),
 effective_from date not null check(extract(day from effective_from)=1),
 ends_on date,
 created_by uuid not null references public.staff_members(user_id),
 created_at timestamptz not null default now(),
 check(ends_on is null or ends_on>=effective_from)
);
create index console_salary_profiles_staff on private.console_salary_profiles(staff_user_id,effective_from desc);
create unique index console_salary_profiles_one_current on private.console_salary_profiles(staff_user_id) where ends_on is null;

create table private.console_salary_payments(
 id uuid primary key default gen_random_uuid(),
 salary_profile_id uuid not null references private.console_salary_profiles(id),
 pay_month date not null check(extract(day from pay_month)=1),
 amount_minor bigint not null check(amount_minor>0),
 currency text not null check(currency in('GBP','USD','NGN')),
 due_on date not null,
 status text not null default 'due' check(status in('due','paid')),
 paid_on date,
 payment_reference text check(payment_reference is null or length(payment_reference)<=160),
 receipt_path text check(receipt_path is null or receipt_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,160}$'),
 created_by uuid not null references public.staff_members(user_id),
 updated_by uuid not null references public.staff_members(user_id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(salary_profile_id,pay_month),
 check((status='paid')=(paid_on is not null))
);
create index console_salary_payments_month on private.console_salary_payments(pay_month,status);

alter table private.console_expenses enable row level security;
alter table private.console_salary_profiles enable row level security;
alter table private.console_salary_payments enable row level security;
revoke all on private.console_expenses,private.console_salary_profiles,private.console_salary_payments from public,anon,authenticated,service_role,console_backend;

create or replace function private.console_finance_allowed() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.staff_members s where s.user_id=auth.uid() and s.active and s.role in('owner','finance'))
$$;
revoke all on function private.console_finance_allowed() from public,anon,service_role;
grant execute on function private.console_finance_allowed() to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('finance-receipts','finance-receipts',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;

create policy finance_receipts_upload on storage.objects for insert to authenticated
 with check(bucket_id='finance-receipts' and private.console_finance_allowed() and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy finance_receipts_read on storage.objects for select to authenticated
 using(bucket_id='finance-receipts' and private.console_finance_allowed());
create policy finance_receipts_delete on storage.objects for delete to authenticated
 using(bucket_id='finance-receipts' and private.console_finance_allowed() and (storage.foldername(name))[1]=(select auth.uid())::text);

create or replace function private.console_finance_actions(p_action text,p_payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
 guard jsonb; s public.staff_members; result jsonb; v_month date;
 v_id uuid; v_staff uuid; v_effective date; v_old private.console_salary_profiles;
 v_expense private.console_expenses; v_payment private.console_salary_payments;
 v_ai_usd numeric:=0; v_ai_calls integer:=0; v_ai_estimated integer:=0;
 v_internal_usd numeric:=0; v_internal_calls integer:=0; v_usd_rate numeric; v_ngn_rate numeric;
begin
 guard:=private.console_request('self','',0);
 if not coalesce((guard->>'ok')::boolean,false) then return guard; end if;
 select * into s from public.staff_members where user_id=auth.uid() and active;
 if s.user_id is null or s.role not in('owner','finance') then
  insert into public.staff_activity_log(staff_user_id,action,outcome) values(auth.uid(),'finance_'||coalesce(p_action,'unknown'),'denied');
  return jsonb_build_object('ok',false,'code','access_denied');
 end if;
 if p_action not in('list','save_fx','save_expense','mark_expense_paid','save_salary','mark_salary_paid') then
  return jsonb_build_object('ok',false,'code','invalid_input');
 end if;
 v_month:=coalesce(nullif(p_payload->>'month','')::date,date_trunc('month',now())::date);
 v_month:=date_trunc('month',v_month)::date;
 if p_action='save_fx' then
  if (nullif(p_payload->>'usd_to_gbp','') is not null and ((p_payload->>'usd_to_gbp')::numeric<=0 or (p_payload->>'usd_to_gbp')::numeric>=100)) or (nullif(p_payload->>'ngn_to_gbp','') is not null and ((p_payload->>'ngn_to_gbp')::numeric<=0 or (p_payload->>'ngn_to_gbp')::numeric>=100000000)) then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  if (nullif(p_payload->>'usd_to_gbp','') is not null or nullif(p_payload->>'ngn_to_gbp','') is not null) and nullif(p_payload->>'fx_date','') is null then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  insert into private.console_finance_fx_rates(month,usd_to_gbp,ngn_to_gbp,fx_date,updated_by)
  values(v_month,nullif(p_payload->>'usd_to_gbp','')::numeric,nullif(p_payload->>'ngn_to_gbp','')::numeric,nullif(p_payload->>'fx_date','')::date,s.user_id)
  on conflict(month) do update set usd_to_gbp=excluded.usd_to_gbp,ngn_to_gbp=excluded.ngn_to_gbp,fx_date=excluded.fx_date,updated_by=s.user_id,updated_at=now(),version=private.console_finance_fx_rates.version+1;
  result:=jsonb_build_object('saved',true,'month',v_month);
 elsif p_action='list' then
  insert into private.console_salary_payments(salary_profile_id,pay_month,amount_minor,currency,due_on,created_by,updated_by)
  select sp.id,v_month,sp.monthly_amount_minor,sp.currency,(v_month+interval '1 month - 1 day')::date,s.user_id,s.user_id
  from private.console_salary_profiles sp join public.staff_members sm on sm.user_id=sp.staff_user_id and sm.active
  where sp.effective_from<=((v_month+interval '1 month - 1 day')::date) and (sp.ends_on is null or sp.ends_on>=v_month)
  on conflict(salary_profile_id,pay_month) do nothing;

  select usd_to_gbp,ngn_to_gbp into v_usd_rate,v_ngn_rate from private.console_finance_fx_rates where month=v_month;
  if v_usd_rate is null then select usd_to_gbp into v_usd_rate from private.console_finance_inputs where month=v_month; end if;
  select coalesce(sum(cost),0),count(*),count(*) filter(where cost_is_estimate)
   into v_ai_usd,v_ai_calls,v_ai_estimated
   from public.ai_usage where created_at>=v_month::timestamptz and created_at<(v_month+interval '1 month')::timestamptz and status<>'pending';
  select coalesce(sum(cost_usd),0),count(*)
   into v_internal_usd,v_internal_calls
   from private.console_investor_ai where created_at>=v_month::timestamptz and created_at<(v_month+interval '1 month')::timestamptz and status<>'pending';

  select jsonb_build_object(
   'month',v_month,
   'staff',coalesce((select jsonb_agg(jsonb_build_object('user_id',sm.user_id,'full_name',sm.full_name) order by sm.full_name) from public.staff_members sm where sm.active), '[]'::jsonb),
   'expenses',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'description',e.description,'vendor',e.vendor,'category',e.category,'notes',e.notes,'amount_minor',e.amount_minor,'currency',e.currency,'incurred_on',e.incurred_on,'due_on',e.due_on,'status',e.status,'paid_on',e.paid_on,'payment_reference',e.payment_reference,'receipt_path',e.receipt_path,'created_at',e.created_at,'updated_at',e.updated_at,'gbp_minor',case when e.currency='GBP' then e.amount_minor when e.currency='USD' and v_usd_rate is not null then round(e.amount_minor*v_usd_rate) when e.currency='NGN' and v_ngn_rate is not null then round(e.amount_minor*v_ngn_rate) end) order by e.incurred_on desc,e.created_at desc) from private.console_expenses e where e.incurred_on>=v_month and e.incurred_on<(v_month+interval '1 month')::date), '[]'::jsonb),
   'salary_profiles',coalesce((select jsonb_agg(jsonb_build_object('id',sp.id,'staff_user_id',sp.staff_user_id,'staff_name',sp.staff_name,'monthly_amount_minor',sp.monthly_amount_minor,'currency',sp.currency,'effective_from',sp.effective_from,'ends_on',sp.ends_on) order by sp.effective_from desc) from (select * from private.console_salary_profiles order by effective_from desc limit 200) sp), '[]'::jsonb),
   'salary_payments',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'salary_profile_id',p.salary_profile_id,'pay_month',p.pay_month,'amount_minor',p.amount_minor,'currency',p.currency,'due_on',p.due_on,'status',p.status,'paid_on',p.paid_on,'payment_reference',p.payment_reference,'receipt_path',p.receipt_path,'staff_name',sp.staff_name,'staff_user_id',sp.staff_user_id) order by sp.staff_name) from private.console_salary_payments p join private.console_salary_profiles sp on sp.id=p.salary_profile_id where p.pay_month=v_month), '[]'::jsonb),
   'ai',jsonb_build_object('customer_usd',v_ai_usd,'customer_calls',v_ai_calls,'estimated_calls',v_ai_estimated,'internal_usd',v_internal_usd,'internal_calls',v_internal_calls,'total_usd',v_ai_usd+v_internal_usd,'gbp_minor',case when v_usd_rate is not null then round((v_ai_usd+v_internal_usd)*100*v_usd_rate) end,'usd_to_gbp',v_usd_rate,'ngn_to_gbp',v_ngn_rate,'fx_date',coalesce((select fx_date from private.console_finance_fx_rates where month=v_month),(select fx_date from private.console_finance_inputs where month=v_month)))
  ) into result;
 elsif p_action='save_expense' then
  v_id:=nullif(p_payload->>'id','')::uuid;
  if coalesce(length(trim(p_payload->>'description')),0) not between 2 and 160 or coalesce((p_payload->>'amount_minor')::bigint,0)<=0 or coalesce(p_payload->>'currency','') not in('GBP','USD','NGN') or coalesce(p_payload->>'category','') not in('hosting','software','infrastructure','marketing','operations','professional_services','travel','equipment','other') then
   return jsonb_build_object('ok',false,'code','invalid_input');
  end if;
  if nullif(p_payload->>'receipt_path','') is not null and (p_payload->>'receipt_path') !~ ('^'||auth.uid()::text||'/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,160}
  if v_id is null then
   insert into private.console_expenses(description,vendor,category,notes,amount_minor,currency,incurred_on,due_on,status,paid_on,payment_reference,receipt_path,created_by,updated_by)
   values(trim(p_payload->>'description'),nullif(trim(p_payload->>'vendor'),''),p_payload->>'category',nullif(trim(p_payload->>'notes'),''),(p_payload->>'amount_minor')::bigint,p_payload->>'currency',(p_payload->>'incurred_on')::date,nullif(p_payload->>'due_on','')::date,coalesce(p_payload->>'status','unpaid'),case when p_payload->>'status'='paid' then coalesce(nullif(p_payload->>'paid_on','')::date,(p_payload->>'incurred_on')::date) end,nullif(p_payload->>'payment_reference',''),nullif(p_payload->>'receipt_path',''),s.user_id,s.user_id)
   returning * into v_expense;
  else
   update private.console_expenses set description=trim(p_payload->>'description'),vendor=nullif(trim(p_payload->>'vendor'),''),category=p_payload->>'category',notes=nullif(trim(p_payload->>'notes'),''),amount_minor=(p_payload->>'amount_minor')::bigint,currency=p_payload->>'currency',incurred_on=(p_payload->>'incurred_on')::date,due_on=nullif(p_payload->>'due_on','')::date,status=coalesce(p_payload->>'status','unpaid'),paid_on=case when p_payload->>'status'='paid' then coalesce(nullif(p_payload->>'paid_on','')::date,(p_payload->>'incurred_on')::date) end,payment_reference=nullif(p_payload->>'payment_reference',''),receipt_path=coalesce(nullif(p_payload->>'receipt_path',''),receipt_path),updated_by=s.user_id,updated_at=now() where id=v_id returning * into v_expense;
   if v_expense.id is null then return jsonb_build_object('ok',false,'code','not_found'); end if;
  end if;
  result:=jsonb_build_object('id',v_expense.id,'description',v_expense.description,'amount_minor',v_expense.amount_minor,'currency',v_expense.currency,'status',v_expense.status);
 elsif p_action='mark_expense_paid' then
  v_id:=(p_payload->>'id')::uuid;
  update private.console_expenses set status='paid',paid_on=coalesce(nullif(p_payload->>'paid_on','')::date,(now() at time zone 'UTC')::date),payment_reference=nullif(p_payload->>'payment_reference',''),updated_by=s.user_id,updated_at=now() where id=v_id returning * into v_expense;
  if v_expense.id is null then return jsonb_build_object('ok',false,'code','not_found'); end if;
  result:=jsonb_build_object('id',v_expense.id,'status',v_expense.status,'paid_on',v_expense.paid_on);
 elsif p_action='save_salary' then
  v_staff:=(p_payload->>'staff_user_id')::uuid;v_effective:=(p_payload->>'effective_from')::date;
  if extract(day from v_effective)<>1 or coalesce((p_payload->>'monthly_amount_minor')::bigint,0)<=0 or coalesce(p_payload->>'currency','') not in('GBP','USD','NGN') or not exists(select 1 from public.staff_members sm where sm.user_id=v_staff and sm.active) then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  select * into v_old from private.console_salary_profiles where id=nullif(p_payload->>'id','')::uuid and ends_on is null;
  if v_old.id is not null then
   if v_effective<=v_old.effective_from or v_effective<=date_trunc('month',now())::date then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
   update private.console_salary_profiles set ends_on=v_effective-1 where id=v_old.id;
   delete from private.console_salary_payments where salary_profile_id=v_old.id and pay_month>=v_effective and status='due';
  else
   if v_effective<=date_trunc('month',now())::date then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
   if exists(select 1 from private.console_salary_profiles where staff_user_id=v_staff and ends_on is null) then return jsonb_build_object('ok',false,'code','conflict'); end if;
  end if;
  insert into private.console_salary_profiles(staff_user_id,staff_name,monthly_amount_minor,currency,effective_from,created_by)
  select sm.user_id,sm.full_name,(p_payload->>'monthly_amount_minor')::bigint,p_payload->>'currency',v_effective,s.user_id from public.staff_members sm where sm.user_id=v_staff and sm.active
  returning * into v_old;
  result:=jsonb_build_object('id',v_old.id,'staff_user_id',v_old.staff_user_id,'staff_name',v_old.staff_name,'monthly_amount_minor',v_old.monthly_amount_minor,'currency',v_old.currency,'effective_from',v_old.effective_from);
 elsif p_action='mark_salary_paid' then
  if nullif(p_payload->>'receipt_path','') is not null and (p_payload->>'receipt_path') !~ ('^'||auth.uid()::text||'/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,160}
  update private.console_salary_payments set status='paid',paid_on=coalesce(nullif(p_payload->>'paid_on','')::date,(now() at time zone 'UTC')::date),payment_reference=nullif(p_payload->>'payment_reference',''),receipt_path=coalesce(nullif(p_payload->>'receipt_path',''),receipt_path),updated_by=s.user_id,updated_at=now() where id=v_id returning * into v_payment;
  if v_payment.id is null then return jsonb_build_object('ok',false,'code','not_found'); end if;
  result:=jsonb_build_object('id',v_payment.id,'status',v_payment.status,'paid_on',v_payment.paid_on);
 end if;
 if p_action<>'list' then
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id,changes)
  values(s.user_id,'finance_'||p_action,'allowed',case when p_action like '%expense%' then 'expense' when p_action like '%salary%' then 'salary' else 'finance' end,case when p_action like '%expense%' then v_expense.id when p_action='mark_salary_paid' then v_payment.id when p_action='save_salary' then v_old.id else null end,jsonb_build_object('month',v_month,'result',result));
 end if;
 return jsonb_build_object('ok',true,'data',result);
exception when unique_violation then return jsonb_build_object('ok',false,'code','conflict'); when check_violation or not_null_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then return jsonb_build_object('ok',false,'code','invalid_input');
end $$;
revoke all on function private.console_finance_actions(text,jsonb) from public,anon,service_role;
grant execute on function private.console_finance_actions(text,jsonb) to authenticated;
create or replace function public.console_finance_actions(p_action text,p_payload jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$ select private.console_finance_actions(p_action,p_payload) $$;
revoke all on function public.console_finance_actions(text,jsonb) from public,anon,service_role;
grant execute on function public.console_finance_actions(text,jsonb) to authenticated;
) and not exists(select 1 from private.console_expenses e where e.id=v_id and e.receipt_path=p_payload->>'receipt_path') then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  if v_id is null then
   insert into private.console_expenses(description,vendor,category,notes,amount_minor,currency,incurred_on,due_on,status,paid_on,payment_reference,receipt_path,created_by,updated_by)
   values(trim(p_payload->>'description'),nullif(trim(p_payload->>'vendor'),''),p_payload->>'category',nullif(trim(p_payload->>'notes'),''),(p_payload->>'amount_minor')::bigint,p_payload->>'currency',(p_payload->>'incurred_on')::date,nullif(p_payload->>'due_on','')::date,coalesce(p_payload->>'status','unpaid'),case when p_payload->>'status'='paid' then coalesce(nullif(p_payload->>'paid_on','')::date,(p_payload->>'incurred_on')::date) end,nullif(p_payload->>'payment_reference',''),nullif(p_payload->>'receipt_path',''),s.user_id,s.user_id)
   returning * into v_expense;
  else
   update private.console_expenses set description=trim(p_payload->>'description'),vendor=nullif(trim(p_payload->>'vendor'),''),category=p_payload->>'category',notes=nullif(trim(p_payload->>'notes'),''),amount_minor=(p_payload->>'amount_minor')::bigint,currency=p_payload->>'currency',incurred_on=(p_payload->>'incurred_on')::date,due_on=nullif(p_payload->>'due_on','')::date,status=coalesce(p_payload->>'status','unpaid'),paid_on=case when p_payload->>'status'='paid' then coalesce(nullif(p_payload->>'paid_on','')::date,(p_payload->>'incurred_on')::date) end,payment_reference=nullif(p_payload->>'payment_reference',''),receipt_path=coalesce(nullif(p_payload->>'receipt_path',''),receipt_path),updated_by=s.user_id,updated_at=now() where id=v_id returning * into v_expense;
   if v_expense.id is null then return jsonb_build_object('ok',false,'code','not_found'); end if;
  end if;
  result:=jsonb_build_object('id',v_expense.id,'description',v_expense.description,'amount_minor',v_expense.amount_minor,'currency',v_expense.currency,'status',v_expense.status);
 elsif p_action='mark_expense_paid' then
  v_id:=(p_payload->>'id')::uuid;
  update private.console_expenses set status='paid',paid_on=coalesce(nullif(p_payload->>'paid_on','')::date,(now() at time zone 'UTC')::date),payment_reference=nullif(p_payload->>'payment_reference',''),updated_by=s.user_id,updated_at=now() where id=v_id returning * into v_expense;
  if v_expense.id is null then return jsonb_build_object('ok',false,'code','not_found'); end if;
  result:=jsonb_build_object('id',v_expense.id,'status',v_expense.status,'paid_on',v_expense.paid_on);
 elsif p_action='save_salary' then
  v_staff:=(p_payload->>'staff_user_id')::uuid;v_effective:=(p_payload->>'effective_from')::date;
  if extract(day from v_effective)<>1 or coalesce((p_payload->>'monthly_amount_minor')::bigint,0)<=0 or coalesce(p_payload->>'currency','') not in('GBP','USD','NGN') or not exists(select 1 from public.staff_members sm where sm.user_id=v_staff and sm.active) then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  select * into v_old from private.console_salary_profiles where id=nullif(p_payload->>'id','')::uuid and ends_on is null;
  if v_old.id is not null then
   if v_effective<=v_old.effective_from or v_effective<=date_trunc('month',now())::date then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
   update private.console_salary_profiles set ends_on=v_effective-1 where id=v_old.id;
   delete from private.console_salary_payments where salary_profile_id=v_old.id and pay_month>=v_effective and status='due';
  else
   if v_effective<=date_trunc('month',now())::date then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
   if exists(select 1 from private.console_salary_profiles where staff_user_id=v_staff and ends_on is null) then return jsonb_build_object('ok',false,'code','conflict'); end if;
  end if;
  insert into private.console_salary_profiles(staff_user_id,staff_name,monthly_amount_minor,currency,effective_from,created_by)
  select sm.user_id,sm.full_name,(p_payload->>'monthly_amount_minor')::bigint,p_payload->>'currency',v_effective,s.user_id from public.staff_members sm where sm.user_id=v_staff and sm.active
  returning * into v_old;
  result:=jsonb_build_object('id',v_old.id,'staff_user_id',v_old.staff_user_id,'staff_name',v_old.staff_name,'monthly_amount_minor',v_old.monthly_amount_minor,'currency',v_old.currency,'effective_from',v_old.effective_from);
 elsif p_action='mark_salary_paid' then
  v_id:=(p_payload->>'id')::uuid;
  update private.console_salary_payments set status='paid',paid_on=coalesce(nullif(p_payload->>'paid_on','')::date,(now() at time zone 'UTC')::date),payment_reference=nullif(p_payload->>'payment_reference',''),receipt_path=coalesce(nullif(p_payload->>'receipt_path',''),receipt_path),updated_by=s.user_id,updated_at=now() where id=v_id returning * into v_payment;
  if v_payment.id is null then return jsonb_build_object('ok',false,'code','not_found'); end if;
  result:=jsonb_build_object('id',v_payment.id,'status',v_payment.status,'paid_on',v_payment.paid_on);
 end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id,changes)
 values(s.user_id,'finance_'||p_action,'allowed',case when p_action like '%expense%' then 'expense' when p_action like '%salary%' then 'salary' else 'finance' end,case when p_action like '%expense%' then v_expense.id when p_action like '%salary%' then coalesce(v_payment.salary_profile_id,v_old.id) else null end,jsonb_build_object('month',v_month,'result',result));
 return jsonb_build_object('ok',true,'data',result);
exception when unique_violation then return jsonb_build_object('ok',false,'code','conflict'); when check_violation or not_null_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then return jsonb_build_object('ok',false,'code','invalid_input');
end $$;
revoke all on function private.console_finance_actions(text,jsonb) from public,anon,service_role;
grant execute on function private.console_finance_actions(text,jsonb) to authenticated;
create or replace function public.console_finance_actions(p_action text,p_payload jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$ select private.console_finance_actions(p_action,p_payload) $$;
revoke all on function public.console_finance_actions(text,jsonb) from public,anon,service_role;
grant execute on function public.console_finance_actions(text,jsonb) to authenticated;
) then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  v_id:=(p_payload->>'id')::uuid;
  update private.console_salary_payments set status='paid',paid_on=coalesce(nullif(p_payload->>'paid_on','')::date,(now() at time zone 'UTC')::date),payment_reference=nullif(p_payload->>'payment_reference',''),receipt_path=coalesce(nullif(p_payload->>'receipt_path',''),receipt_path),updated_by=s.user_id,updated_at=now() where id=v_id returning * into v_payment;
  if v_payment.id is null then return jsonb_build_object('ok',false,'code','not_found'); end if;
  result:=jsonb_build_object('id',v_payment.id,'status',v_payment.status,'paid_on',v_payment.paid_on);
 end if;
 if p_action<>'list' then
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id,changes)
  values(s.user_id,'finance_'||p_action,'allowed',case when p_action like '%expense%' then 'expense' when p_action like '%salary%' then 'salary' else 'finance' end,case when p_action like '%expense%' then v_expense.id when p_action='mark_salary_paid' then v_payment.id when p_action='save_salary' then v_old.id else null end,jsonb_build_object('month',v_month,'result',result));
 end if;
 return jsonb_build_object('ok',true,'data',result);
exception when unique_violation then return jsonb_build_object('ok',false,'code','conflict'); when check_violation or not_null_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then return jsonb_build_object('ok',false,'code','invalid_input');
end $$;
revoke all on function private.console_finance_actions(text,jsonb) from public,anon,service_role;
grant execute on function private.console_finance_actions(text,jsonb) to authenticated;
create or replace function public.console_finance_actions(p_action text,p_payload jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$ select private.console_finance_actions(p_action,p_payload) $$;
revoke all on function public.console_finance_actions(text,jsonb) from public,anon,service_role;
grant execute on function public.console_finance_actions(text,jsonb) to authenticated;
) and not exists(select 1 from private.console_expenses e where e.id=v_id and e.receipt_path=p_payload->>'receipt_path') then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  if v_id is null then
   insert into private.console_expenses(description,vendor,category,notes,amount_minor,currency,incurred_on,due_on,status,paid_on,payment_reference,receipt_path,created_by,updated_by)
   values(trim(p_payload->>'description'),nullif(trim(p_payload->>'vendor'),''),p_payload->>'category',nullif(trim(p_payload->>'notes'),''),(p_payload->>'amount_minor')::bigint,p_payload->>'currency',(p_payload->>'incurred_on')::date,nullif(p_payload->>'due_on','')::date,coalesce(p_payload->>'status','unpaid'),case when p_payload->>'status'='paid' then coalesce(nullif(p_payload->>'paid_on','')::date,(p_payload->>'incurred_on')::date) end,nullif(p_payload->>'payment_reference',''),nullif(p_payload->>'receipt_path',''),s.user_id,s.user_id)
   returning * into v_expense;
  else
   update private.console_expenses set description=trim(p_payload->>'description'),vendor=nullif(trim(p_payload->>'vendor'),''),category=p_payload->>'category',notes=nullif(trim(p_payload->>'notes'),''),amount_minor=(p_payload->>'amount_minor')::bigint,currency=p_payload->>'currency',incurred_on=(p_payload->>'incurred_on')::date,due_on=nullif(p_payload->>'due_on','')::date,status=coalesce(p_payload->>'status','unpaid'),paid_on=case when p_payload->>'status'='paid' then coalesce(nullif(p_payload->>'paid_on','')::date,(p_payload->>'incurred_on')::date) end,payment_reference=nullif(p_payload->>'payment_reference',''),receipt_path=coalesce(nullif(p_payload->>'receipt_path',''),receipt_path),updated_by=s.user_id,updated_at=now() where id=v_id returning * into v_expense;
   if v_expense.id is null then return jsonb_build_object('ok',false,'code','not_found'); end if;
  end if;
  result:=jsonb_build_object('id',v_expense.id,'description',v_expense.description,'amount_minor',v_expense.amount_minor,'currency',v_expense.currency,'status',v_expense.status);
 elsif p_action='mark_expense_paid' then
  v_id:=(p_payload->>'id')::uuid;
  update private.console_expenses set status='paid',paid_on=coalesce(nullif(p_payload->>'paid_on','')::date,(now() at time zone 'UTC')::date),payment_reference=nullif(p_payload->>'payment_reference',''),updated_by=s.user_id,updated_at=now() where id=v_id returning * into v_expense;
  if v_expense.id is null then return jsonb_build_object('ok',false,'code','not_found'); end if;
  result:=jsonb_build_object('id',v_expense.id,'status',v_expense.status,'paid_on',v_expense.paid_on);
 elsif p_action='save_salary' then
  v_staff:=(p_payload->>'staff_user_id')::uuid;v_effective:=(p_payload->>'effective_from')::date;
  if extract(day from v_effective)<>1 or coalesce((p_payload->>'monthly_amount_minor')::bigint,0)<=0 or coalesce(p_payload->>'currency','') not in('GBP','USD','NGN') or not exists(select 1 from public.staff_members sm where sm.user_id=v_staff and sm.active) then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  select * into v_old from private.console_salary_profiles where id=nullif(p_payload->>'id','')::uuid and ends_on is null;
  if v_old.id is not null then
   if v_effective<=v_old.effective_from or v_effective<=date_trunc('month',now())::date then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
   update private.console_salary_profiles set ends_on=v_effective-1 where id=v_old.id;
   delete from private.console_salary_payments where salary_profile_id=v_old.id and pay_month>=v_effective and status='due';
  else
   if v_effective<=date_trunc('month',now())::date then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
   if exists(select 1 from private.console_salary_profiles where staff_user_id=v_staff and ends_on is null) then return jsonb_build_object('ok',false,'code','conflict'); end if;
  end if;
  insert into private.console_salary_profiles(staff_user_id,staff_name,monthly_amount_minor,currency,effective_from,created_by)
  select sm.user_id,sm.full_name,(p_payload->>'monthly_amount_minor')::bigint,p_payload->>'currency',v_effective,s.user_id from public.staff_members sm where sm.user_id=v_staff and sm.active
  returning * into v_old;
  result:=jsonb_build_object('id',v_old.id,'staff_user_id',v_old.staff_user_id,'staff_name',v_old.staff_name,'monthly_amount_minor',v_old.monthly_amount_minor,'currency',v_old.currency,'effective_from',v_old.effective_from);
 elsif p_action='mark_salary_paid' then
  v_id:=(p_payload->>'id')::uuid;
  update private.console_salary_payments set status='paid',paid_on=coalesce(nullif(p_payload->>'paid_on','')::date,(now() at time zone 'UTC')::date),payment_reference=nullif(p_payload->>'payment_reference',''),receipt_path=coalesce(nullif(p_payload->>'receipt_path',''),receipt_path),updated_by=s.user_id,updated_at=now() where id=v_id returning * into v_payment;
  if v_payment.id is null then return jsonb_build_object('ok',false,'code','not_found'); end if;
  result:=jsonb_build_object('id',v_payment.id,'status',v_payment.status,'paid_on',v_payment.paid_on);
 end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id,changes)
 values(s.user_id,'finance_'||p_action,'allowed',case when p_action like '%expense%' then 'expense' when p_action like '%salary%' then 'salary' else 'finance' end,case when p_action like '%expense%' then v_expense.id when p_action like '%salary%' then coalesce(v_payment.salary_profile_id,v_old.id) else null end,jsonb_build_object('month',v_month,'result',result));
 return jsonb_build_object('ok',true,'data',result);
exception when unique_violation then return jsonb_build_object('ok',false,'code','conflict'); when check_violation or not_null_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then return jsonb_build_object('ok',false,'code','invalid_input');
end $$;
revoke all on function private.console_finance_actions(text,jsonb) from public,anon,service_role;
grant execute on function private.console_finance_actions(text,jsonb) to authenticated;
create or replace function public.console_finance_actions(p_action text,p_payload jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$ select private.console_finance_actions(p_action,p_payload) $$;
revoke all on function public.console_finance_actions(text,jsonb) from public,anon,service_role;
grant execute on function public.console_finance_actions(text,jsonb) to authenticated;
