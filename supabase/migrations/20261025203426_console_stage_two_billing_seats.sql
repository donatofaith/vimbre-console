create or replace function private.console_billing_sync(p_payload jsonb)returns void language plpgsql security definer set search_path=''as $$
declare s jsonb:=p_payload->'subscription';i jsonb:=p_payload->'invoice';company public.companies;stamp bigint:=(p_payload->>'event_created')::bigint;
begin
 if auth.jwt()->>'role'is distinct from 'service_role'then raise insufficient_privilege;end if;
 if coalesce(p_payload->>'event_id','')!~'^evt_[a-zA-Z0-9]+$'or coalesce(s->>'id','')!~'^sub_[a-zA-Z0-9]+$'or stamp<0 then raise exception 'Invalid billing event';end if;
 perform pg_advisory_xact_lock(hashtextextended(s->>'id',0));
 if exists(select 1 from private.console_billing_events where event_id=p_payload->>'event_id')then return;end if;
 select * into company from public.companies where id=(s->>'company_id')::uuid;if not found then raise exception 'Company mapping required';end if;
 insert into public.console_billing_subscriptions(id,customer_id,company_id,company_name,plan_name,amount_minor,currency,billing_interval,status,current_period_end,trial_end,cancel_at_period_end,cancellation_reason,stripe_updated_at,stripe_event_created,live,seat_limit)
 values(s->>'id',s->>'customer_id',company.id,company.name,s->>'plan_name',(s->>'amount_minor')::bigint,s->>'currency',s->>'billing_interval',s->>'status',(s->>'current_period_end')::timestamptz,(s->>'trial_end')::timestamptz,(s->>'cancel_at_period_end')::boolean,s->>'cancellation_reason',now(),stamp,(p_payload->>'live')::boolean,(s->>'seat_limit')::integer)
 on conflict(id)do update set customer_id=excluded.customer_id,company_id=excluded.company_id,company_name=excluded.company_name,plan_name=excluded.plan_name,amount_minor=excluded.amount_minor,currency=excluded.currency,billing_interval=excluded.billing_interval,status=excluded.status,current_period_end=excluded.current_period_end,trial_end=excluded.trial_end,cancel_at_period_end=excluded.cancel_at_period_end,cancellation_reason=excluded.cancellation_reason,stripe_updated_at=now(),updated_at=now(),stripe_event_created=excluded.stripe_event_created,live=excluded.live,seat_limit=excluded.seat_limit where console_billing_subscriptions.stripe_event_created<=excluded.stripe_event_created;
 if i is not null and i<>'null'::jsonb then
  insert into public.console_billing_invoices(id,subscription_id,company_name,amount_due_minor,amount_paid_minor,currency,status,due_at,paid_at,hosted_invoice_url,stripe_updated_at,stripe_event_created)
  values(i->>'id',s->>'id',company.name,(i->>'amount_due_minor')::bigint,(i->>'amount_paid_minor')::bigint,i->>'currency',i->>'status',(i->>'due_at')::timestamptz,(i->>'paid_at')::timestamptz,case when i->>'hosted_invoice_url'like 'https://invoice.stripe.com/%'then i->>'hosted_invoice_url'end,now(),stamp)
  on conflict(id)do update set status=excluded.status,amount_due_minor=excluded.amount_due_minor,amount_paid_minor=excluded.amount_paid_minor,due_at=excluded.due_at,paid_at=excluded.paid_at,hosted_invoice_url=excluded.hosted_invoice_url,stripe_updated_at=now(),stripe_event_created=stamp where console_billing_invoices.stripe_event_created<=stamp;
  if i->>'status'='open'and (i->>'attempt_count')::int>0 then update public.console_billing_subscriptions set failed_payment_count=greatest(failed_payment_count,(i->>'attempt_count')::int)where id=s->>'id'and stripe_event_created<=stamp;elsif i->>'status'='paid'then update public.console_billing_subscriptions set failed_payment_count=0 where id=s->>'id'and stripe_event_created<=stamp;end if;
 end if;
 insert into private.console_billing_events(event_id,event_created,live)values(p_payload->>'event_id',stamp,(p_payload->>'live')::boolean,(s->>'seat_limit')::integer);
end $$;
