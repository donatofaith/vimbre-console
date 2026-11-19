-- Manually recorded bank statement lines matched to posted cash-ledger lines.
-- GBP only. Does not connect to a bank or mark any Stripe payment as settled.
create table if not exists private.console_bank_profiles(
 id uuid primary key default gen_random_uuid(),
 label text not null check(length(btrim(label)) between 3 and 100),
 currency text not null default 'GBP' check(currency='GBP'),
 ledger_account_id uuid not null unique references private.console_gl_accounts(id) on delete restrict,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create table if not exists private.console_bank_statement_lines(
 id uuid primary key default gen_random_uuid(),
 profile_id uuid not null references private.console_bank_profiles(id) on delete restrict,
 posted_on date not null,
 description text not null check(length(btrim(description)) between 2 and 200),
 external_id text check(external_id is null or length(external_id) between 2 and 100),
 amount_minor bigint not null check(amount_minor<>0 and amount_minor between -1000000000000 and 1000000000000),
 matched_ledger_line_id bigint unique references private.console_gl_lines(id) on delete restrict,
 matched_at timestamptz,
 matched_by uuid references auth.users(id),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 constraint bank_match_consistent check(
  (matched_ledger_line_id is null and matched_at is null and matched_by is null) or
  (matched_ledger_line_id is not null and matched_at is not null and matched_by is not null)
 )
);
create unique index if not exists console_bank_statement_external_unique
 on private.console_bank_statement_lines(profile_id,external_id) where external_id is not null;
create index if not exists console_bank_statement_profile_date
 on private.console_bank_statement_lines(profile_id,posted_on desc);
alter table private.console_bank_profiles enable row level security;
alter table private.console_bank_statement_lines enable row level security;
revoke all on private.console_bank_profiles,private.console_bank_statement_lines from public,anon,authenticated;

create or replace function public.console_bank_reconcile(
 p_action text,p_payload jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path to '' as $func$
declare
 guard jsonb;
 staff_role text;
 staff_id uuid:=auth.uid();
 profile private.console_bank_profiles%rowtype;
 statement private.console_bank_statement_lines%rowtype;
 ledger_account uuid;
 matched_line_id bigint;
 ledger_amount bigint;
 ledger_date date;
 ledger_status text;
 profile_id uuid;
 statement_id uuid;
 stamp date;
 label_value text;
 description_value text;
 external_value text;
 amount_value bigint;
 items jsonb;
 candidates jsonb;
 profiles jsonb;
begin
 guard:=private.console_request('self','',0);
 if not coalesce((guard->>'ok')::boolean,false) then return guard;end if;
 select role into staff_role from public.staff_members where user_id=staff_id and active;
 if staff_role not in('owner','finance') then
  return jsonb_build_object('ok',false,'code','access_denied');
 end if;
 if p_action='list' then
  select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'label',b.label,'currency',b.currency,'ledger_account_id',b.ledger_account_id) order by b.created_at),'[]'::jsonb)
  into profiles from private.console_bank_profiles b;
  select coalesce(jsonb_agg(to_jsonb(t) order by t.posted_on desc,t.id),'[]'::jsonb) into items
  from (
   select s.id,s.profile_id,s.posted_on,s.description,s.external_id,s.amount_minor,
     s.matched_ledger_line_id,s.matched_at,j.memo as ledger_memo
   from private.console_bank_statement_lines s
   left join private.console_gl_lines l on l.id=s.matched_ledger_line_id
   left join private.console_gl_journals j on j.id=l.journal_id
   order by s.posted_on desc,s.created_at desc limit 250
  ) t;
  select coalesce(jsonb_agg(to_jsonb(t) order by t.booked_on desc,t.id),'[]'::jsonb) into candidates
  from (
    select l.id,l.account_id,l.debit_minor-l.credit_minor as amount_minor,j.booked_on,j.memo
    from private.console_gl_lines l
    join private.console_gl_journals j on j.id=l.journal_id
    join private.console_gl_accounts a on a.id=l.account_id
    where j.status='posted' and a.code='1000'
      and not exists(select 1 from private.console_bank_statement_lines s where s.matched_ledger_line_id=l.id)
    order by j.booked_on desc,l.id desc limit 250
  ) t;
  return jsonb_build_object('ok',true,'data',jsonb_build_object(
   'profiles',profiles,'statements',items,'candidates',candidates,
   'currency','GBP','manual_only',true,'max_items',250
  ));
 elsif p_action='create_profile' then
  label_value:=btrim(coalesce(p_payload->>'label',''));
  if length(label_value) not between 3 and 100 then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  select id into ledger_account from private.console_gl_accounts where code='1000' and kind='asset' and active;
  if ledger_account is null then return jsonb_build_object('ok',false,'code','account_unavailable');end if;
  insert into private.console_bank_profiles(label,ledger_account_id,created_by)
   values(label_value,ledger_account,staff_id) returning id into profile_id;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)
   values(staff_id,'bank_profile_create','allowed','bank_profile',profile_id);
  return jsonb_build_object('ok',true,'data',jsonb_build_object('id',profile_id));
 elsif p_action='add_line' then
  if coalesce(p_payload->>'profile_id','') !~ '^[0-9a-fA-F-]{36}$'
     or coalesce(p_payload->>'posted_on','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     or coalesce(p_payload->>'amount_minor','') !~ '^-?[0-9]{1,13}$'
     then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  profile_id:=(p_payload->>'profile_id')::uuid;
  select * into profile from private.console_bank_profiles where id=profile_id;
  if not found then return jsonb_build_object('ok',false,'code','not_found');end if;
  stamp:=(p_payload->>'posted_on')::date;
  description_value:=btrim(coalesce(p_payload->>'description',''));
  external_value:=nullif(btrim(coalesce(p_payload->>'external_id','')),'');
  amount_value:=(p_payload->>'amount_minor')::bigint;
  if stamp < date '2000-01-01' or stamp>current_date
     or length(description_value) not between 2 and 200
     or length(coalesce(external_value,''))>100 or (external_value is not null and length(external_value)<2)
     or amount_value=0 or abs(amount_value)>1000000000000
   then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  insert into private.console_bank_statement_lines
   (profile_id,posted_on,description,external_id,amount_minor,created_by)
  values(profile_id,stamp,description_value,external_value,amount_value,staff_id)
   returning id into statement_id;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)
   values(staff_id,'bank_statement_record','allowed','bank_statement',statement_id);
  return jsonb_build_object('ok',true,'data',jsonb_build_object('id',statement_id));
 elsif p_action in ('match','unmatch') then
  if coalesce(p_payload->>'statement_id','') !~ '^[0-9a-fA-F-]{36}$'
   then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  statement_id:=(p_payload->>'statement_id')::uuid;
  select * into statement from private.console_bank_statement_lines where id=statement_id for update;
  if not found then return jsonb_build_object('ok',false,'code','not_found');end if;
  if p_action='unmatch' then
   if statement.matched_ledger_line_id is null then return jsonb_build_object('ok',false,'code','not_matched');end if;
   update private.console_bank_statement_lines
    set matched_ledger_line_id=null,matched_at=null,matched_by=null
    where id=statement.id;
   insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id,changes)
    values(staff_id,'bank_statement_unmatch','allowed','bank_statement',statement.id,
      jsonb_build_object('ledger_line_id',statement.matched_ledger_line_id));
   return jsonb_build_object('ok',true,'data',jsonb_build_object('matched',false));
  end if;
  if statement.matched_ledger_line_id is not null then return jsonb_build_object('ok',false,'code','already_matched');end if;
  if coalesce(p_payload->>'ledger_line_id','') !~ '^[0-9]{1,18}$'
   then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  matched_line_id:=(p_payload->>'ledger_line_id')::bigint;
  select l.debit_minor-l.credit_minor,j.booked_on,j.status into ledger_amount,ledger_date,ledger_status
  from private.console_gl_lines l
  join private.console_gl_journals j on j.id=l.journal_id
  join private.console_bank_profiles b on b.ledger_account_id=l.account_id
  where l.id=matched_line_id and b.id=statement.profile_id
    and not exists(select 1 from private.console_bank_statement_lines existing where existing.matched_ledger_line_id=l.id);
  if not found or ledger_status<>'posted' then
   return jsonb_build_object('ok',false,'code','ledger_line_unavailable');end if;
  if ledger_amount<>statement.amount_minor then return jsonb_build_object('ok',false,'code','amount_mismatch');end if;
  if abs(ledger_date-statement.posted_on)>90 then return jsonb_build_object('ok',false,'code','date_mismatch');end if;
  update private.console_bank_statement_lines
   set matched_ledger_line_id=matched_line_id,matched_at=now(),matched_by=staff_id
   where id=statement.id;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id,changes)
   values(staff_id,'bank_statement_match','allowed','bank_statement',statement.id,
     jsonb_build_object('ledger_line_id',matched_line_id));
  return jsonb_build_object('ok',true,'data',jsonb_build_object('matched',true));
 end if;
 return jsonb_build_object('ok',false,'code','invalid_input');
exception
 when unique_violation then return jsonb_build_object('ok',false,'code','duplicate_record');
 when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
   or numeric_value_out_of_range or check_violation or not_null_violation
  then return jsonb_build_object('ok',false,'code','invalid_input');
end $func$;
revoke all on function public.console_bank_reconcile(text,jsonb) from public,anon;
grant execute on function public.console_bank_reconcile(text,jsonb) to authenticated;
