# Stage 1 account and staff completion

Staff invitations are Owner-only, expire after 48 hours and carry a random 256-bit token in the URL fragment. The database stores its SHA256 digest. The trusted Auth branch requires server-controlled app metadata plus a matching invitation, confirmed email, active inviting Owner and unexpired unused token. It creates staff membership atomically with Auth creation and never creates a customer company/profile. Existing verified accounts accept using their own identity and the invited email. Editable user metadata cannot grant staff access. MFA remains mandatory before all Console reads. Removed memberships require another explicit invitation before they can return.

The dedicated console-staff-access worker uses Auth admin credentials only for invited registration, specified authenticator resets and permitted account-help emails. It never uses those credentials for customer work reads. Resets suspend access before removing factors; a failed reset leaves the target suspended. The Owner must confirm identity before clicking Reset authenticator. No real staff account is created or reset during automated verification.

Company suspension snapshots active customer profiles and disables them. A trigger prevents activation while suspended; reopening restores only the snapshot. Existing content grants and policies are not broadened. Company notes are staff-created, stored privately and visible only to Owner and Customer Success. Account metadata follows the page permissions; Growth has no People, notes or billing details. Reset links and invitation resends are available only to Owner and Support, with a one-minute per-target cooldown and hourly operator cap. External sends occur only when an operator chooses the action for a specified recipient.

## Stripe dependency

The signed webhook is console-stripe-webhook. It retrieves current subscriptions/invoices from Stripe rather than trusting stale event snapshots. Raw-body HMAC verification includes a five-minute timestamp tolerance. The database deduplicates event IDs and prevents older events overwriting newer subscription or invoice state. Only approved billing fields cross into the Console. No card data or raw event payload is saved. The production endpoint accepts live Stripe events only; test accounts must be exercised in an isolated environment and never mixed into paying-company metrics.

Configure Supabase Edge Function secrets STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET and STRIPE_PRICE_MAP. The map format is {"price_FROM_STRIPE":{"name":"Approved plan name","seats":50}}. Every subscription must have Stripe metadata company_id set to its actual Vimbre company UUID. Use Stripe snapshot events customer.subscription.created/updated/deleted, invoice.paid/payment_failed/updated/finalized/voided with API version 2025-09-30.clover. Endpoint: https://ijyjrooarwoafkykvzjp.supabase.co/functions/v1/console-stripe-webhook. It returns 503 until configured; never add keys to GitHub or chat.

The initial supported price shape is one fixed licensed monthly/yearly line, interval count one and no discounts. Complex/usage/tiered/discounted subscriptions are rejected for explicit policy review, not assigned invented revenue. Product prices must be confirmed by the founder before configuration. Existing Stripe subscriptions require event resend/backfill after mapping; the empty list is not proof there are no paying customers. Plan/card/refund changes open the correct Stripe customer for Owner/Finance. Owner/Customer Success can extend a current Stripe trial, by at most 90 days from today; it is saved through Stripe and reflected only after its verified webhook arrives. The Console never changes plans or charges during verification.

## Delivery status

Support email and recurring in-app delivery were explicitly approved and activated. The user subsequently configured the email secrets, tested a request/reply and confirmed inbox delivery worked. That is the current delivery state; older pause notes describe the earlier checkpoint.

## Remaining external decisions

Stripe account/provider confirmation and credentials, approved price IDs/seat limits and commercial trial duration. Support first-response target is still unset; the interface shows waiting time instead of claiming an SLA. Company-health definitions and daily digest remain Stage 2.

## Verification checkpoint

GitHub Actions 40218331451 passes all 11 unit tests, both isolated PostgreSQL suites, lint, Edge/application types, production build and all four browser suites. Hosted staff-account-controls.sql passed inside a rolled-back transaction with synthetic Auth/company/staff identities only. No actual user was invited, removed, suspended or reset. Unsigned staff-worker requests return 401; Stripe is unconfigured and returns 503. Security advisors show expected private-table RLS INFOs and the preexisting leaked-password-protection warning. Desktop account and mobile staff screenshots were inspected; staff name/email grouping was subsequently improved for phones.
