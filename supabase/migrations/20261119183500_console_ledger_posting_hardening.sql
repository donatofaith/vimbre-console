-- Harden posting and malformed draft handling after validating deployed routines.
CREATE OR REPLACE FUNCTION public.console_ledger_actions(p_action text, p_payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 gate jsonb;
 staff_role text;
 staff_id uuid:=auth.uid();
 journal_id uuid;
 target private.console_gl_journals%rowtype;
 amount_debit bigint;
 amount_credit bigint;
 entry jsonb;
 line_account uuid;
 dr bigint;
 cr bigint;
 lines jsonb;
 rec jsonb;
 ledger jsonb;
 accounts jsonb;
 balance jsonb;
 changed integer;
 booked date;
 memo_value text;
begin
 gate:=private.console_request('self','',0);
 if coalesce((gate->>'ok')::boolean,false) is not true then return gate; end if;
 select role into staff_role from public.staff_members where user_id=staff_id and active;
 if staff_role not in('owner','finance') then
  return jsonb_build_object('ok',false,'code','access_denied');
 end if;
 if p_action='list' then
  select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name,'kind',a.kind,'active',a.active) order by a.code),'[]'::jsonb)
  into accounts from private.console_gl_accounts a;
  select coalesce(jsonb_agg(jsonb_build_object(
   'id',j.id,'booked_on',j.booked_on,'memo',j.memo,'status',j.status,
   'created_at',j.created_at,'posted_at',j.posted_at,'reverses_id',j.reverses_id,
   'lines',(select coalesce(jsonb_agg(jsonb_build_object(
     'account_id',l.account_id,'account_code',a.code,'account_name',a.name,
     'debit_minor',l.debit_minor,'credit_minor',l.credit_minor,
     'description',l.description
   ) order by l.id),'[]'::jsonb) from private.console_gl_lines l
   join private.console_gl_accounts a on a.id=l.account_id where l.journal_id=j.id)
  ) order by j.created_at desc),'[]'::jsonb) into ledger
  from (select * from private.console_gl_journals order by created_at desc limit 100) j;
  select coalesce(jsonb_agg(jsonb_build_object('account_id',a.id,'code',a.code,'name',a.name,
    'kind',a.kind,'debit_minor',coalesce(x.debits,0),'credit_minor',coalesce(x.credits,0))
    order by a.code),'[]'::jsonb) into balance
  from private.console_gl_accounts a left join (
    select l.account_id,sum(l.debit_minor) debits,sum(l.credit_minor) credits
    from private.console_gl_lines l join private.console_gl_journals j on j.id=l.journal_id
    where j.status='posted'
    group by l.account_id
  ) x on x.account_id=a.id;
  return jsonb_build_object('ok',true,'data',jsonb_build_object(
   'accounts',accounts,'journals',ledger,'trial_balance',balance,'currency','GBP',
   'limited_to',100,'manual_only',true));
 elsif p_action='draft' then
  booked:=nullif(p_payload->>'booked_on','')::date;
  memo_value:=btrim(coalesce(p_payload->>'memo',''));
  lines:=p_payload->'lines';
  if jsonb_typeof(lines) is distinct from 'array' then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  if booked is null or booked < date '2000-01-01' or booked > current_date+31
    or length(memo_value) not between 3 and 280
    or jsonb_array_length(lines) not between 2 and 20 then
    return jsonb_build_object('ok',false,'code','invalid_input');
  end if;
  amount_debit:=0;amount_credit:=0;
  -- Validate completely before inserting a draft.
  for entry in select value from jsonb_array_elements(lines) loop
    if jsonb_typeof(entry) is distinct from 'object'
       or coalesce(entry->>'account_id','') !~ '^[0-9a-fA-F-]{36}$'
       or coalesce(entry->>'debit_minor','') !~ '^[0-9]{1,14}$'
       or coalesce(entry->>'credit_minor','') !~ '^[0-9]{1,14}$'
       or length(coalesce(entry->>'description',''))>180 then
      return jsonb_build_object('ok',false,'code','invalid_input');
    end if;
    line_account:=(entry->>'account_id')::uuid;
    dr:=(entry->>'debit_minor')::bigint;
    cr:=(entry->>'credit_minor')::bigint;
    if (dr>0 and cr>0) or (dr=0 and cr=0) then
      return jsonb_build_object('ok',false,'code','invalid_input');
    end if;
    if not exists(select 1 from private.console_gl_accounts where id=line_account and active) then
      return jsonb_build_object('ok',false,'code','invalid_input');
    end if;
    amount_debit:=amount_debit+dr;
    amount_credit:=amount_credit+cr;
  end loop;
  if amount_debit<>amount_credit or amount_debit=0 then
   return jsonb_build_object('ok',false,'code','unbalanced');
  end if;
  insert into private.console_gl_journals(booked_on,memo,created_by)
  values(booked,memo_value,staff_id) returning id into journal_id;
  for entry in select value from jsonb_array_elements(lines) loop
   insert into private.console_gl_lines(journal_id,account_id,debit_minor,credit_minor,description)
   values(journal_id,(entry->>'account_id')::uuid,(entry->>'debit_minor')::bigint,
     (entry->>'credit_minor')::bigint,coalesce(entry->>'description',''));
  end loop;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id,changes)
  values(staff_id,'ledger_draft','allowed','journal',journal_id,jsonb_build_object('amount_minor',amount_debit));
  return jsonb_build_object('ok',true,'data',jsonb_build_object('id',journal_id,'status','draft'));
 elsif p_action='post' then
  if coalesce(p_payload->>'id','') !~ '^[0-9a-fA-F-]{36}$' then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  journal_id:=(p_payload->>'id')::uuid;
  select * into target from private.console_gl_journals where id=journal_id for update;
  if not found then return jsonb_build_object('ok',false,'code','not_found');end if;
  if target.status<>'draft' then return jsonb_build_object('ok',false,'code','conflict');end if;
  select count(*),sum(l.debit_minor),sum(l.credit_minor)
   into changed,amount_debit,amount_credit
  from private.console_gl_lines l where l.journal_id=target.id;
  if changed<2 or amount_debit is distinct from amount_credit or amount_debit is null or amount_debit<=0
   or exists(select 1 from private.console_gl_lines l join private.console_gl_accounts a on a.id=l.account_id where l.journal_id=target.id and not a.active) then
   return jsonb_build_object('ok',false,'code','unbalanced');
  end if;
  update private.console_gl_journals set status='posted',posted_at=now(),posted_by=staff_id where id=journal_id;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)
  values(staff_id,'ledger_post','allowed','journal',journal_id);
  return jsonb_build_object('ok',true,'data',jsonb_build_object('id',journal_id,'status','posted'));
 elsif p_action='reverse' then
  if coalesce(p_payload->>'id','') !~ '^[0-9a-fA-F-]{36}$' then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  journal_id:=(p_payload->>'id')::uuid;
  select * into target from private.console_gl_journals where id=journal_id for update;
  if not found then return jsonb_build_object('ok',false,'code','not_found');end if;
  if target.status<>'posted' or target.reverses_id is not null or exists(select 1 from private.console_gl_journals where reverses_id=journal_id) then
   return jsonb_build_object('ok',false,'code','conflict');
  end if;
  insert into private.console_gl_journals(booked_on,memo,created_by,reverses_id)
  values(current_date,'Reversal: '||left(target.memo,260),staff_id,journal_id)
  returning id into line_account;
  insert into private.console_gl_lines(journal_id,account_id,debit_minor,credit_minor,description)
  select line_account,l.account_id,l.credit_minor,l.debit_minor,'Reversal of '||left(l.description,155)
  from private.console_gl_lines l where l.journal_id=target.id;
  update private.console_gl_journals set status='posted',posted_by=staff_id,posted_at=now() where id=line_account;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id,changes)
  values(staff_id,'ledger_reverse','allowed','journal',line_account,jsonb_build_object('reverses_id',journal_id));
  return jsonb_build_object('ok',true,'data',jsonb_build_object('id',line_account,'status','posted','reverses_id',journal_id));
 end if;
 return jsonb_build_object('ok',false,'code','invalid_input');
exception
 when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
   or numeric_value_out_of_range or check_violation or not_null_violation then
  return jsonb_build_object('ok',false,'code','invalid_input');
 when unique_violation then return jsonb_build_object('ok',false,'code','conflict');
end;
$function$
;