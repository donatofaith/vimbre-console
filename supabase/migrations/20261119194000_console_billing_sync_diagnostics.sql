-- Diagnostic read-only overview for staff: distinguish the absence of Stripe billing
-- transactions from a missing/failed Console projection.
-- Never exposes customer IDs, webhook payloads, coupon values, or Stripe credentials.
create or replace function public.console_billing_sync_status()
returns jsonb
language plpgsql security definer set search_path to ''
as $function$
declare
  gate jsonb;
  staff_role text;
  app_event_count bigint;
  app_last_event timestamptz;
  console_event_count bigint;
  console_last_event timestamptz;
  live_subscription_count bigint;
  live_active_count bigint;
  live_trialing_count bigint;
  console_invoice_count bigint;
  console_paid_invoice_count bigint;
  console_last_subscription timestamptz;
  console_last_invoice timestamptz;
  live_account_count bigint;
  live_checkout_subscription_count bigint;
begin
  gate:=private.console_request('self','',0);
  if not coalesce((gate->>'ok')::boolean,false) then return gate;end if;
  select role into staff_role from public.staff_members
    where user_id=auth.uid() and active;
  if staff_role not in ('owner','finance') then
    return jsonb_build_object('ok',false,'code','access_denied');
  end if;
  select count(*),max(received_at) into app_event_count,app_last_event
    from private.billing_live_events;
  select count(*),max(received_at) into console_event_count,console_last_event
    from private.console_billing_events where live=true;
  select count(*),count(*) filter(where status='active'),
      count(*) filter(where status='trialing'),max(stripe_updated_at)
    into live_subscription_count,live_active_count,live_trialing_count,console_last_subscription
    from public.console_billing_subscriptions where live=true;
  select count(*),count(*) filter(where status='paid'),max(stripe_updated_at)
    into console_invoice_count,console_paid_invoice_count,console_last_invoice
    from public.console_billing_invoices;
  select count(*),count(*) filter(where subscription_id is not null)
    into live_account_count,live_checkout_subscription_count
    from private.billing_live_accounts;

  return jsonb_build_object('ok',true,'data',jsonb_build_object(
    'source','database_observations_only',
    'observed_at',now(),
    'vimbre_live_event_count',app_event_count,
    'vimbre_last_event_at',app_last_event,
    'console_live_event_count',console_event_count,
    'console_last_live_event_at',console_last_event,
    'console_live_subscription_count',live_subscription_count,
    'console_active_subscription_count',live_active_count,
    'console_trialing_subscription_count',live_trialing_count,
    'console_last_subscription_at',console_last_subscription,
    'console_invoice_count',console_invoice_count,
    'console_paid_invoice_count',console_paid_invoice_count,
    'console_last_invoice_at',console_last_invoice,
    'vimbre_billing_account_count',live_account_count,
    'vimbre_accounts_with_subscription_count',live_checkout_subscription_count,
    'provider_reachability_checked',false,
    'provider_webhook_endpoint_checked',false
  ));
end $function$;
revoke all on function public.console_billing_sync_status() from public,anon;
grant execute on function public.console_billing_sync_status() to authenticated;
