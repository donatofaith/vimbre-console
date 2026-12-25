# Vimbre Console project notes

Client authority: docs/build-brief.md, supplied 22 October 2026. User authorizes building in donatofaith/vimbre-console and carrying all previous Vimbre copy/design corrections into the new app. The repository initially contained no code. AGENTS.md records direct staff copy, minimal supplied branding, phone-first labelled tables, collapse, permissions and privacy requirements.

Initial delivery is the secure access and account-view foundation. It implements sign in, authenticator enrollment/verification, independent staff membership, six role/page grants, live Auth/session/MFA checks in SQL, two hour idle revocation, per-identity API rate limits, immutable audit history, permitted navigation, Today counts, Companies and People metadata. Read docs/architecture.md for the exact least-privilege runtime design and honest scope.

No Owner or staff account is guessed/seeded. No real email is sent and no customer content is loaded. Auth bootstrap fixtures, factors and sessions exist only inside rolled-back SQL tests. Stripe, support and broadcast delivery are subsequent Stage 1 work. Do not claim those pages or metrics are completed. Do not use the customer's company role as Console membership. A dedicated invitation registration path is still required before inviting new staff.

Supabase hosted migration version 20261022060908. The metadata helpers are private and explicitly project allowed fields; console_backend cannot read customer content. Existing Vimbre customer tables and permissions are not altered. Future customer product changes continue in the separate vimbre repository.


## 25 October 2026: Stage 1 delivery checkpoint

Source 3a3587b1a0fea7871935edd25c604f96940211d9 passes Actions 40185624177: lint, 10 unit tests, isolated PostgreSQL checks, application/Edge type checks, production build and all three Console browser suites. Reviewed desktop and 360px Support screenshots. Fixtures exercise recovery and mandatory MFA, stable reply labels and retry IDs, saved replies/tags, message preview/recipient confirmation, repeated clicks and phone/tablet layouts.

Isolated PostgreSQL tests deliver to 1,000 synthetic recipients exactly once with personalisation, delayed schedules, Growth denial and MFA, plus idempotent Support replies/outbox and role-filtered Today tiles. Hosted rollback fixtures pass for one isolated synthetic company, notifications, Support retries, Finance denial and MFA. No real staff was provisioned, no real email sent and no customer broadcast delivered. Current hosted counts show no queued Support emails or scheduled broadcasts.

Installed migrations: console_stage_one_delivery_storage, console_customer_notification_inbox, console_broadcast_delivery_batches, console_message_actions, console_support_actions_additive, console_today_role_metrics, console_delivery_pause_guard and console_today_tile_permissions. The original console_stage_one RPC is intact. Delivery is paused server-side until the approved scheduler exists. Supabase advisor results contain expected private-table RLS INFOs and the preexisting leaked-password-protection warning; no customer content grants were added.

Automatic review blocked an external Brevo delivery worker/tick and the recurring broadcast scheduler. Do not deploy that worker or install the scheduler without explicit approval. The concrete proposal and activation steps are in docs/stage-one-delivery-review.md. A prior large rollback DDL request and replacing the original Support RPC were rejected; those approaches were abandoned in favor of local validation, smaller migrations and a new additive endpoint.

Stage 1 is not complete: trusted staff invitations/registration and authenticator reset, company/person detail/account actions, and configured Stripe webhook/plan sync still remain. No pending founder billing/trial/response-time decision is assumed. Customer bell UI is separately reviewed in donatofaith/vimbre, draft/console-customer-notifications. Verify the production SHA and live assets before claiming this checkpoint is published.

Additional hosted rollback checks verify paused send refusal, recipient-private Support notice reading and read receipts. Added a confirming-sender field to broadcasts so Owner-approved Growth drafts check the confirming Owner rather than the Growth author. This is covered in isolated SQL tests; delivery remains paused and no scheduler or email worker has been enabled.


## Staff and account controls checkpoint

See docs/stage-one-remaining-work.md for current behavior and Stripe setup requirements. Support delivery and scheduled in-app messages were explicitly approved, activated, and subsequently tested successfully by the user. Earlier pause entries above are historical. New database migrations add trusted 48-hour staff invitations, an atomic staff-only Auth registration branch, guarded account detail/private notes/suspension APIs, and a signed Stripe metadata projection. Existing customer signup behavior is preserved outside the trusted invitation branch. Full automated and hosted rollback checks pass. Stripe provider/price mapping and credentials are still external dependencies; do not claim live billing is connected.

25 December 2026: founder approved the calmer Console design. Deep blue frame, solid work area, daily pages first in the menu, grouped Finance, Website and Operations, quick page bar on phones and a user and company search that runs on Enter only. Today merges the reporting alerts with tickets needing a reply. People is now labelled Users, with Table and Cards layouts and a details panel.

## 25 December 2026: Users totals and archiving from Today

`console_people_workspace` is installed on the shared Supabase project with founder approval, as migration `console_people_workspace` (repository file `20261225090000_console_people_workspace.sql`). It is read only, starts with `private.console_request('people', ...)` and returns approved account metadata, totals, filters, sorting and 25 row paging. The Users page depends on it and has no page based fallback. The overview card shows the eight people who signed in most recently and each one opens their details. Its totals always describe everyone, whatever the list is filtered to.

Only a customer can close a support ticket (`private.support_customer_closure_guard`), so Today offers Archive for Owner and Support through the existing `console_support_triage` action, with Undo. Nothing is sent to the customer. Today reads the triage list, hides archived and spam tickets, and shows an archived ticket again if it changes after it was archived.

Companies, Billing and Support follow the People page pattern (branch `feat/console-blue-glass-preview`). The word is "People" everywhere staff read it, never "Users". `SidePanel.tsx` and `ViewSwitch.tsx` are shared by the list pages. Company status counts show only when every company is on one page, because the server returns 25 rows and no totals. Support and customer success receive subscriptions without prices and no invoices, so Billing hides money figures for them. Archive now sits in the Support conversation heading.

Company finances, Accounting, Money, Messages, Pages, Blog, Careers, Analytics and Marketing use the same layout. Main page tabs are underlined; tabs inside a tab use `.sub-tabs`. Entry forms stay closed until staff choose Add. Website lists share `ContentList.tsx` (list, pager, confirm dialog). Missing figures read "Not yet", never a dash or an invented zero.
