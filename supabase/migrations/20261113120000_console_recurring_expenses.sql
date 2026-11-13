-- Recurring company costs are separate from customer Stripe subscriptions.
-- Future entries are never treated as paid until a staff member records payment.
create table private.console_recurring_expenses (
 id uuid primary key default gen_random_uuid(),
 source_expense_id uuid not null unique references private.console_expenses(id),
 description text not null,
 vendor text,
 category text not null,
 amount_minor bigint not null check(amount_minor>0),
 currency text not null check(currency in ('GBP','USD','NGN')),
 anchor_day integer not null check(anchor_day between 1 and 31),
 next_due_on date not null,
 active boolean not null default true,
 created_by uuid not null references public.staff_members(user_id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table private.console_recurring_expense_payments (
 recurring_id uuid not null references private.console_recurring_expenses(id),
 scheduled_for date not null,
 expense_id uuid not null unique references private.console_expenses(id),
 primary key (recurring_id,scheduled_for)
);
create index console_recurring_expenses_due on private.console_recurring_expenses(active,next_due_on);
alter table private.console_recurring_expenses enable row level security;
alter table private.console_recurring_expense_payments enable row level security;
revoke all on private.console_recurring_expenses,private.console_recurring_expense_payments from public,anon,authenticated,service_role,console_backend;

create or replace function private.console_recurring_expense_actions(p_action text,p_payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare gate jsonb; actor public.staff_members; src private.console_expenses; rec private.console_recurring_expenses;
 rid uuid; source_id uuid; target_month date; new_expense_id uuid; next_month date; next_day integer; result jsonb;
begin
 gate:=private.console_request('self','',0);
 if not coalesce((gate->>'ok')::boolean,false) then return gate;end if;
 select * into actor from public.staff_members where user_id=auth.uid() and active;
 if not found or actor.role not in ('owner','finance') then return jsonb_build_object('ok',false,'code','access_denied');end if;
 if p_action='list' then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.active desc,x.next_due_on,x.description),'[]'::jsonb)
  into result from (
   select r.id,r.source_expense_id,r.description,r.vendor,r.category,r.amount_minor,r.currency,
     r.next_due_on,r.anchor_day,r.active,r.created_at,
     (select count(*) from private.console_recurring_expense_payments pay where pay.recurring_id=r.id) as recorded_renewals
   from private.console_recurring_expenses r order by r.active desc,r.next_due_on limit 300
  ) x;
  return jsonb_build_object('ok',true,'data',result);
 elsif p_action='create_from_expense' then
  begin source_id:=(p_payload->>'expense_id')::uuid; exception when others then return jsonb_build_object('ok',false,'code','invalid_input');end;
  select * into src from private.console_expenses where id=source_id;
  if not found or src.status<>'paid' then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  if exists(select 1 from private.console_recurring_expenses where source_expense_id=source_id) then return jsonb_build_object('ok',false,'code','conflict');end if;
  next_month:=date_trunc('month',src.incurred_on+interval '1 month')::date;
  next_day:=least(extract(day from src.incurred_on)::integer,
     extract(day from (date_trunc('month',next_month+interval '1 month')::date-1))::integer);
  insert into private.console_recurring_expenses
   (source_expense_id,description,vendor,category,amount_minor,currency,anchor_day,next_due_on,created_by)
  values(src.id,src.description,src.vendor,src.category,src.amount_minor,src.currency,
   extract(day from src.incurred_on)::integer,next_month+(next_day-1),actor.user_id)
  returning * into rec;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)
   values(actor.user_id,'recurring_create','allowed','recurring_expense',rec.id);
  return jsonb_build_object('ok',true,'data',to_jsonb(rec));
 end if;
 begin rid:=(p_payload->>'id')::uuid; exception when others then return jsonb_build_object('ok',false,'code','invalid_input');end;
 select * into rec from private.console_recurring_expenses where id=rid for update;
 if not found then return jsonb_build_object('ok',false,'code','not_found');end if;
 if p_action in ('pause','resume') then
  update private.console_recurring_expenses set active=p_action='resume',updated_at=now() where id=rid returning * into rec;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)
   values(actor.user_id,'recurring_'||p_action,'allowed','recurring_expense',rid);
  return jsonb_build_object('ok',true,'data',to_jsonb(rec));
 elsif p_action='record_payment' then
  if not rec.active then return jsonb_build_object('ok',false,'code','conflict');end if;
  if rec.next_due_on>(now() at time zone 'UTC')::date+14 then return jsonb_build_object('ok',false,'code','not_due');end if;
  target_month:=rec.next_due_on;
  if exists(select 1 from private.console_recurring_expense_payments where recurring_id=rid and scheduled_for=target_month)
   then return jsonb_build_object('ok',false,'code','conflict');end if;
  insert into private.console_expenses(description,vendor,category,notes,amount_minor,currency,incurred_on,due_on,
    status,paid_on,payment_reference,created_by,updated_by)
  values(rec.description,rec.vendor,rec.category,'Recorded renewal of monthly recurring cost',rec.amount_minor,
    rec.currency,(now() at time zone 'UTC')::date,target_month,'paid',(now() at time zone 'UTC')::date,
    nullif(left(coalesce(p_payload->>'payment_reference',''),160),''),actor.user_id,actor.user_id)
  returning id into new_expense_id;
  insert into private.console_recurring_expense_payments(recurring_id,scheduled_for,expense_id)
  values(rid,target_month,new_expense_id);
  next_month:=date_trunc('month',rec.next_due_on+interval '1 month')::date;
  next_day:=least(rec.anchor_day,extract(day from (date_trunc('month',next_month+interval '1 month')::date-1))::integer);
  update private.console_recurring_expenses set next_due_on=next_month+(next_day-1),updated_at=now()
   where id=rid returning * into rec;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)
   values(actor.user_id,'recurring_record_payment','allowed','recurring_expense',rid);
  return jsonb_build_object('ok',true,'data',jsonb_build_object('expense_id',new_expense_id,'next_due_on',rec.next_due_on));
 end if;
 return jsonb_build_object('ok',false,'code','invalid_input');
end $$;
revoke all on function private.console_recurring_expense_actions(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.console_recurring_expense_actions(text,jsonb) to authenticated;
create or replace function public.console_recurring_expense_actions(p_action text,p_payload jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as
$$ select private.console_recurring_expense_actions(p_action,p_payload) $$;
revoke all on function public.console_recurring_expense_actions(text,jsonb) from public,anon,service_role;
grant execute on function public.console_recurring_expense_actions(text,jsonb) to authenticated;
