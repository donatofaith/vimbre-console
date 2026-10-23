-- Stage One workflow tables. Additive only; customer content is never queried.
create table public.console_support_tickets (
 id uuid primary key default gen_random_uuid(),
 ticket_number bigint generated always as identity unique,
 company_id uuid,
 company_name text not null default 'Not available',
 customer_user_id uuid,
 customer_name text not null default 'Not available',
 customer_email text not null default '',
 subject text not null check(length(subject) between 1 and 200),
 category text not null default 'other' check(category in ('billing','how_to','bug','feature_idea','other')),
 priority text not null default 'normal' check(priority in ('low','normal','high','urgent')),
 status text not null default 'new' check(status in ('new','open','waiting_customer','resolved')),
 assigned_staff uuid references public.staff_members(user_id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 first_reply_at timestamptz
);
create table public.console_ticket_messages (
 id uuid primary key default gen_random_uuid(),
 ticket_id uuid not null references public.console_support_tickets(id) on delete cascade,
 sender_kind text not null check(sender_kind in ('customer','staff')),
 sender_staff uuid references public.staff_members(user_id) on delete set null,
 body text not null check(length(body) between 1 and 10000),
 created_at timestamptz not null default now()
);
create table public.console_ticket_notes (
 id uuid primary key default gen_random_uuid(),
 ticket_id uuid not null references public.console_support_tickets(id) on delete cascade,
 staff_user_id uuid not null references public.staff_members(user_id),
 body text not null check(length(body) between 1 and 5000),
 created_at timestamptz not null default now()
);
create table public.console_broadcasts (
 id uuid primary key default gen_random_uuid(),
 title text not null check(length(title) between 1 and 120),
 body text not null check(length(body) between 1 and 5000),
 message_type text not null default 'product_update' check(message_type in ('announcement','product_update','maintenance','billing','personal_note')),
 audience text not null default 'draft' check(audience in ('draft','everyone','admins','plan','company','person')),
 status text not null default 'draft' check(status in ('draft','scheduled','sent')),
 created_by uuid not null references public.staff_members(user_id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 scheduled_at timestamptz,
 sent_at timestamptz
);
create table public.console_billing_subscriptions (
 id text primary key,
 customer_id text,
 company_id uuid,
 company_name text not null default 'Not available',
 plan_name text not null default 'Not available',
 amount_minor bigint not null default 0 check(amount_minor >= 0),
 currency text not null default 'gbp',
 billing_interval text not null default 'month' check(billing_interval in ('month','year')),
 status text not null default 'unknown' check(status in ('trialing','active','past_due','canceled','incomplete','unpaid','unknown')),
 current_period_end timestamptz,
 trial_end timestamptz,
 cancel_at_period_end boolean not null default false,
 failed_payment_count integer not null default 0 check(failed_payment_count >= 0),
 cancellation_reason text,
 stripe_updated_at timestamptz,
 updated_at timestamptz not null default now()
);
create table public.console_billing_invoices (
 id text primary key,
 subscription_id text references public.console_billing_subscriptions(id) on delete set null,
 company_name text not null default 'Not available',
 amount_due_minor bigint not null default 0 check(amount_due_minor >= 0),
 amount_paid_minor bigint not null default 0 check(amount_paid_minor >= 0),
 currency text not null default 'gbp',
 status text not null default 'unknown',
 due_at timestamptz,
 paid_at timestamptz,
 hosted_invoice_url text,
 stripe_updated_at timestamptz
);
create index console_support_ticket_inbox on public.console_support_tickets(status,priority,created_at);
create index console_ticket_messages_ticket on public.console_ticket_messages(ticket_id,created_at);
create index console_billing_updated on public.console_billing_subscriptions(updated_at desc);
alter table public.console_support_tickets enable row level security;
alter table public.console_ticket_messages enable row level security;
alter table public.console_ticket_notes enable row level security;
alter table public.console_broadcasts enable row level security;
alter table public.console_billing_subscriptions enable row level security;
alter table public.console_billing_invoices enable row level security;
revoke all on public.console_support_tickets,public.console_ticket_messages,public.console_ticket_notes,public.console_broadcasts,public.console_billing_subscriptions,public.console_billing_invoices from public,anon,authenticated,service_role;
grant select,insert,update on public.console_support_tickets,public.console_ticket_messages,public.console_ticket_notes,public.console_broadcasts to console_backend;
grant select on public.console_billing_subscriptions,public.console_billing_invoices to console_backend;
create policy console_support_backend on public.console_support_tickets for all to console_backend using(true) with check(true);
create policy console_ticket_messages_backend on public.console_ticket_messages for all to console_backend using(true) with check(true);
create policy console_ticket_notes_backend on public.console_ticket_notes for all to console_backend using(true) with check(true);
create policy console_broadcasts_backend on public.console_broadcasts for all to console_backend using(true) with check(true);
create policy console_billing_subscriptions_backend on public.console_billing_subscriptions for select to console_backend using(true);
create policy console_billing_invoices_backend on public.console_billing_invoices for select to console_backend using(true);
grant usage,select on sequence public.console_support_tickets_ticket_number_seq to console_backend;

create or replace function private.console_stage_one(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 ident jsonb:=private.console_identity(); uid uuid; staff public.staff_members; target uuid; ticket public.console_support_tickets; result jsonb; role_access text; body_text text;
begin
 uid:=nullif(ident->>'user_id','')::uuid;
 if uid is null or not coalesce((ident->>'confirmed')::boolean,false) then return jsonb_build_object('ok',false,'code','sign_in'); end if;
 if ident->>'aal' is distinct from 'aal2' then return jsonb_build_object('ok',false,'code','mfa_required'); end if;
 if nullif(ident->>'session_id','') is null or not coalesce((ident->>'valid')::boolean,false) then return jsonb_build_object('ok',false,'code','session_expired'); end if;
 select * into staff from public.staff_members where user_id=uid and active;
 if not found then
  insert into public.staff_activity_log(staff_user_id,action,outcome) values(uid,'stage_one','denied');
  return jsonb_build_object('ok',false,'code','access_denied');
 end if;
 if not exists(select 1 from public.staff_console_sessions where session_id=(ident->>'session_id')::uuid and user_id=uid and not revoked and last_activity_at>now()-interval '30 minutes') then return jsonb_build_object('ok',false,'code','session_expired'); end if;
 if jsonb_typeof(p_payload) is distinct from 'object' then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
 if p_action='support_list' then
  if staff.role not in ('owner','support','customer_success','engineering') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into result from (select id,ticket_number,company_name,customer_name,customer_email,subject,category,priority,status,assigned_staff,created_at,updated_at,first_reply_at from public.console_support_tickets where (staff.role<>'engineering' or category='bug') order by case priority when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end,created_at limit 200) x;
 elsif p_action='support_detail' then
  if staff.role not in ('owner','support','customer_success','engineering') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  begin target:=(p_payload->>'ticket_id')::uuid; exception when others then target:=null; end;
  if target is null then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  select * into ticket from public.console_support_tickets where id=target and (staff.role<>'engineering' or category='bug');
  if not found then return jsonb_build_object('ok',false,'code','not_found'); end if;
  select jsonb_build_object('ticket',to_jsonb(ticket),'messages',coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at) from public.console_ticket_messages m where m.ticket_id=target),'[]'::jsonb),'notes',case when staff.role in ('owner','support') then coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at) from public.console_ticket_notes n where n.ticket_id=target),'[]'::jsonb) else '[]'::jsonb end) into result;
 elsif p_action='support_update' then
  if staff.role not in ('owner','support') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  begin target:=(p_payload->>'ticket_id')::uuid; exception when others then target:=null; end;
  if target is null then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  if p_payload ? 'status' and p_payload->>'status' not in ('new','open','waiting_customer','resolved') then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  if p_payload ? 'priority' and p_payload->>'priority' not in ('low','normal','high','urgent') then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  update public.console_support_tickets set status=coalesce(p_payload->>'status',status),priority=coalesce(p_payload->>'priority',priority),assigned_staff=case when p_payload ? 'assign_to_me' and (p_payload->>'assign_to_me')::boolean then uid else assigned_staff end,updated_at=now() where id=target returning * into ticket;
  if not found then return jsonb_build_object('ok',false,'code','not_found'); end if;
  insert into public.staff_activity_log(staff_user_id,action,outcome) values(uid,'support_update','allowed');
  result:=to_jsonb(ticket);
 elsif p_action='support_reply' then
  if staff.role not in ('owner','support') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  begin target:=(p_payload->>'ticket_id')::uuid; exception when others then target:=null; end;
  body_text:=btrim(coalesce(p_payload->>'body',''));
  if target is null or length(body_text) not between 1 and 10000 then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  select * into ticket from public.console_support_tickets where id=target for update;
  if not found then return jsonb_build_object('ok',false,'code','not_found'); end if;
  insert into public.console_ticket_messages(ticket_id,sender_kind,sender_staff,body) values(target,'staff',uid,body_text);
  update public.console_support_tickets set status='open',assigned_staff=coalesce(assigned_staff,uid),first_reply_at=coalesce(first_reply_at,now()),updated_at=now() where id=target returning * into ticket;
  insert into public.staff_activity_log(staff_user_id,action,outcome) values(uid,'support_reply','allowed');
  result:=to_jsonb(ticket);
 elsif p_action='support_note' then
  if staff.role not in ('owner','support') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  begin target:=(p_payload->>'ticket_id')::uuid; exception when others then target:=null; end;
  body_text:=btrim(coalesce(p_payload->>'body',''));
  if target is null or length(body_text) not between 1 and 5000 then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  if not exists(select 1 from public.console_support_tickets where id=target) then return jsonb_build_object('ok',false,'code','not_found'); end if;
  insert into public.console_ticket_notes(ticket_id,staff_user_id,body) values(target,uid,body_text);
  insert into public.staff_activity_log(staff_user_id,action,outcome) values(uid,'support_note','allowed');
  result:=jsonb_build_object('saved',true);
 elsif p_action='messages_list' then
  if staff.role not in ('owner','growth','customer_success','support') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into result from (select id,title,body,message_type,audience,status,created_at,updated_at,scheduled_at,sent_at from public.console_broadcasts where (staff.role='owner' or status='draft') order by created_at desc limit 200) x;
 elsif p_action='messages_save' then
  if staff.role not in ('owner','growth','customer_success') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  body_text:=btrim(coalesce(p_payload->>'body',''));
  if length(btrim(coalesce(p_payload->>'title',''))) not between 1 and 120 or length(body_text) not between 1 and 5000 then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  if staff.role<>'owner' and coalesce(p_payload->>'status','draft')<>'draft' then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  insert into public.console_broadcasts(title,body,message_type,audience,status,created_by) values(btrim(p_payload->>'title'),body_text,coalesce(p_payload->>'message_type','product_update'),coalesce(p_payload->>'audience','draft'),'draft',uid) returning to_jsonb(console_broadcasts.*) into result;
  insert into public.staff_activity_log(staff_user_id,action,outcome) values(uid,'message_draft_save','allowed');
 elsif p_action='billing_list' then
  if staff.role not in ('owner','finance','support','customer_success') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  if staff.role in ('support','customer_success') then\n   select jsonb_build_object('subscriptions',coalesce((select jsonb_agg(to_jsonb(s) order by s.updated_at desc) from (select id,company_name,plan_name,status,current_period_end,trial_end from public.console_billing_subscriptions order by updated_at desc limit 500) s),'[]'::jsonb),'invoices','[]'::jsonb) into result;\n  else\n   select jsonb_build_object('subscriptions',coalesce((select jsonb_agg(to_jsonb(s) order by s.updated_at desc) from (select id,company_name,plan_name,amount_minor,currency,billing_interval,status,current_period_end,trial_end,cancel_at_period_end,failed_payment_count,cancellation_reason,updated_at from public.console_billing_subscriptions order by updated_at desc limit 500) s),'[]'::jsonb),'invoices',coalesce((select jsonb_agg(to_jsonb(i) order by i.stripe_updated_at desc nulls last) from (select id,subscription_id,company_name,amount_due_minor,amount_paid_minor,currency,status,due_at,paid_at,hosted_invoice_url from public.console_billing_invoices order by stripe_updated_at desc nulls last limit 500) i),'[]'::jsonb)) into result;\n  end if;
 else return jsonb_build_object('ok',false,'code','not_available');
 end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome) values(uid,left(p_action,80),'allowed');
 return jsonb_build_object('ok',true,'data',result);
end $$;
revoke all on function private.console_stage_one(text,jsonb) from public,anon,authenticated,service_role;
grant create on schema private to console_backend;
alter function private.console_stage_one(text,jsonb) owner to console_backend;
revoke create on schema private from console_backend;
create or replace function public.console_stage_one(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$ select private.console_stage_one(p_action,p_payload) $$;
revoke all on function public.console_stage_one(text,jsonb) from public,anon,service_role;
grant execute on function public.console_stage_one(text,jsonb) to authenticated;
