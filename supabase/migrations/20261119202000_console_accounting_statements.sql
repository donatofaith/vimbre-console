-- Read-only financial statement and reconciliation coverage RPC.
-- Figures use ONLY manually posted GBP general-ledger journals.
-- No Stripe charge, invoice or bank balance is inferred.
create or replace function public.console_accounting_statements(
 p_from date default date_trunc('month',current_date)::date,
 p_to date default current_date
) returns jsonb
language plpgsql security definer set search_path to ''
as $function$
declare
 gate jsonb;
 staff_role text;
 total_posted bigint;
 period_posted bigint;
 period_lines jsonb;
 balance_lines jsonb;
 reconciliation_lines jsonb;
 total_revenue bigint := 0;
 total_expenses bigint := 0;
 assets bigint := 0;
 liabilities bigint := 0;
 equity bigint := 0;
 cumulative_revenue bigint := 0;
 cumulative_expenses bigint := 0;
 net_period bigint := 0;
 cumulative_result bigint := 0;
 accounting_difference bigint := 0;
begin
 gate:=private.console_request('self','',0);
 if not coalesce((gate->>'ok')::boolean,false) then return gate;end if;
 select role into staff_role from public.staff_members where user_id=auth.uid() and active;
 if staff_role not in ('owner','finance') then return jsonb_build_object('ok',false,'code','access_denied');end if;
 if p_from is null or p_to is null or p_from > p_to or p_from < date '2000-01-01'
    or p_to > current_date then
  return jsonb_build_object('ok',false,'code','invalid_period');
 end if;

 select count(*) filter(where j.booked_on<=p_to),
        count(*) filter(where j.booked_on between p_from and p_to)
 into total_posted,period_posted
 from private.console_gl_journals j where j.status='posted';

 with account_totals as (
  select a.id,a.code,a.name,a.kind,
         coalesce(sum(l.debit_minor),0)::bigint as debits,
         coalesce(sum(l.credit_minor),0)::bigint as credits
  from private.console_gl_accounts a
  left join private.console_gl_lines l on l.account_id=a.id
  left join private.console_gl_journals j on j.id=l.journal_id
  where a.kind in ('revenue','expense')
  group by a.id,a.code,a.name,a.kind
 ),
 period_totals as (
  select a.code,a.name,a.kind,
         coalesce(sum(case when j.status='posted' and j.booked_on between p_from and p_to then l.debit_minor else 0 end),0)::bigint as debits,
         coalesce(sum(case when j.status='posted' and j.booked_on between p_from and p_to then l.credit_minor else 0 end),0)::bigint as credits
  from private.console_gl_accounts a
  left join private.console_gl_lines l on l.account_id=a.id
  left join private.console_gl_journals j on j.id=l.journal_id
  where a.kind in ('revenue','expense')
  group by a.code,a.name,a.kind
 )
 select
   coalesce(jsonb_agg(jsonb_build_object('code',t.code,'name',t.name,'kind',t.kind,
      'amount_minor',case when t.kind='revenue' then t.credits-t.debits else t.debits-t.credits end
   ) order by t.code),'[]'::jsonb),
   coalesce(sum(case when t.kind='revenue' then t.credits-t.debits else 0 end),0)::bigint,
   coalesce(sum(case when t.kind='expense' then t.debits-t.credits else 0 end),0)::bigint
 into period_lines,total_revenue,total_expenses
 from period_totals t;
 net_period:=total_revenue-total_expenses;

 with lifetime_totals as (
  select a.code,a.name,a.kind,
      coalesce(sum(case when j.status='posted' and j.booked_on<=p_to then l.debit_minor else 0 end),0)::bigint as debits,
      coalesce(sum(case when j.status='posted' and j.booked_on<=p_to then l.credit_minor else 0 end),0)::bigint as credits
  from private.console_gl_accounts a
  left join private.console_gl_lines l on l.account_id=a.id
  left join private.console_gl_journals j on j.id=l.journal_id
  group by a.code,a.name,a.kind
 )
 select
  coalesce(jsonb_agg(jsonb_build_object('code',t.code,'name',t.name,'kind',t.kind,
    'balance_minor',case when t.kind in ('asset','expense') then t.debits-t.credits else t.credits-t.debits end
   ) order by t.code),'[]'::jsonb),
  coalesce(sum(case when t.kind='asset' then t.debits-t.credits else 0 end),0)::bigint,
  coalesce(sum(case when t.kind='liability' then t.credits-t.debits else 0 end),0)::bigint,
  coalesce(sum(case when t.kind='equity' then t.credits-t.debits else 0 end),0)::bigint,
  coalesce(sum(case when t.kind='revenue' then t.credits-t.debits else 0 end),0)::bigint,
  coalesce(sum(case when t.kind='expense' then t.debits-t.credits else 0 end),0)::bigint
 into balance_lines,assets,liabilities,equity,cumulative_revenue,cumulative_expenses
 from lifetime_totals t;
 cumulative_result:=cumulative_revenue-cumulative_expenses;
 accounting_difference:=assets-liabilities-equity-cumulative_result;

 select coalesce(jsonb_agg(jsonb_build_object(
     'profile_id',b.id,'label',b.label,
     'statement_lines',st.total_lines,'matched_lines',st.matched_lines,
     'unmatched_lines',st.total_lines-st.matched_lines,
     'unmatched_statement_net_minor',st.unmatched_net,
     'unmatched_ledger_lines',cash.unmatched_lines,
     'unmatched_ledger_net_minor',cash.unmatched_net
   ) order by b.label),'[]'::jsonb)
 into reconciliation_lines
 from private.console_bank_profiles b
 cross join lateral(
  select count(*)::bigint as total_lines,
   count(*) filter(where s.matched_ledger_line_id is not null)::bigint as matched_lines,
   coalesce(sum(s.amount_minor) filter(where s.matched_ledger_line_id is null),0)::bigint as unmatched_net
  from private.console_bank_statement_lines s
  where s.profile_id=b.id and s.posted_on<=p_to
 ) st
 cross join lateral(
  select count(*)::bigint as unmatched_lines,
   coalesce(sum(l.debit_minor-l.credit_minor),0)::bigint as unmatched_net
  from private.console_gl_lines l join private.console_gl_journals j on j.id=l.journal_id
  where l.account_id=b.ledger_account_id and j.status='posted' and j.booked_on<=p_to
   and not exists(select 1 from private.console_bank_statement_lines s where s.matched_ledger_line_id=l.id)
 ) cash;

 return jsonb_build_object(
   'ok',true,
   'data',jsonb_build_object(
    'from',p_from,'to',p_to,'currency','GBP',
    'source','manual_posted_journals','automatic_stripe_included',false,
    'posted_journals_through_date',total_posted,'posted_journals_in_period',period_posted,
    'profit_and_loss',jsonb_build_object(
       'accounts',period_lines,'revenue_minor',total_revenue,
       'expenses_minor',total_expenses,'result_minor',net_period
    ),
    'balance_sheet',jsonb_build_object(
       'accounts',balance_lines,'assets_minor',assets,'liabilities_minor',liabilities,
       'equity_minor',equity,'unclosed_result_minor',cumulative_result,
       'difference_minor',accounting_difference,'balances',accounting_difference=0
    ),
    'reconciliation',reconciliation_lines
   )
 );
end $function$;
revoke all on function public.console_accounting_statements(date,date) from public,anon;
grant execute on function public.console_accounting_statements(date,date) to authenticated;
