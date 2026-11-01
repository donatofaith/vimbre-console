# Support delivery and trial extension, 1 November 2026

## Delivered

Support conversation info now offers Check email delivery for Owner and Support. The new console-support-delivery Edge Function verifies the signed in user, then calls the existing caller-token console_support_actions/support_detail RPC. The RPC still enforces staff membership, MFA, session expiry, rate limits and ticket access. Only Owner and Support receive its delivery capability. The function uses no Supabase service key and adds no database grants.

The server reads Brevo's metadata-only email list for the recipient from the guarded ticket. It matches the exact support request subject and creation date, then retrieves events for those matched message IDs. At most 100 recent email records are inspected and the three most recent unique matching notifications are shown. Events are also filtered to the matching recipient and message ID. Raw email content, provider reasons, contact data, message IDs and tracking signals are not returned. Requests are GET only, timeout bounded and never retried automatically. Provider errors fail closed. Missing log access is reported as unavailable, not delivered. No notification is resent and no contact is unblocked.

The UI distinguishes provider acceptance, recipient server acceptance, delay, block and bounce. Recipient server acceptance is not claimed to prove inbox placement. Logs are limited to recent messages within 30 days and provider retention/access; no matching record is not proof that no email was sent. An original notification sent before the ticket recipient address changed might require manual provider investigation.

Trial extension now uses STRIPE_LIVE_SECRET_KEY, the same separate live configuration as the customer app, accepting live restricted or secret keys and never falling back to the sandbox key. Existing Owner/Customer Success account authorization runs before Stripe access. The handler checks company metadata, Vimbre application metadata, live mode, approved plan/quantity, current trial status and date before updating. Expired trials, shorter or unchanged end dates and dates more than 90 days ahead are refused. Requests use an explicit Stripe API version, stable idempotency key and proration_behavior=none. Success requires Stripe to return the requested live trial end. Existing confirmation UI, account audit and webhook sync remain in place.

## Verification

71 Console unit tests passed, including 19 trial checks and 29 delivery-report/HTTP/entrypoint checks. Edge type check, lint and production build passed. Real Console App and components were inspected with local intercepted fixtures at 1366×600, 1440×900, 1024×768, 768×1024, 390×740 and 320×568. Details remain independently scrollable and Send stays visible. A blocked notification in the preview is sample data, not a finding about a real email.

console-support-delivery deployed with platform JWT verification enabled plus its own user and RPC checks. Existing console-staff-access keeps its previously deployed authentication mode because trusted invitation acceptance handles its own token flow. The staff update changes only the trial branch and imports its tested helper. No database functions, roles, sessions or policies changed. No paid AI, email send, live trial mutation, customer plan change or Stripe transaction was performed for testing. Commits skip GitHub Actions.

## Still pending

The original missing email still needs a live Check email delivery result or Brevo dashboard investigation. Provider API log access and retention are not proven by local fixtures. No staff session or private provider credential was taken over to run the live check.

A real existing Stripe trial extension needs operator acceptance with the intended company and date; it was not applied to a real customer for testing. The configured restricted key must permit subscription updates. Webhook delivery/financial acceptance, net discount reporting, pagination and the remaining PRD tasks are still separate work.

Next Console increment: Companies list/details with plan/status, seats, last activity and linked support tickets, while keeping customer work content outside staff views.

## Primary references

https://developers.brevo.com/reference/get-transac-emails-list
https://developers.brevo.com/reference/get-email-event-report
https://supabase.com/docs/guides/functions/auth
https://docs.stripe.com/api/subscriptions/update
