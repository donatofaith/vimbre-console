# Companies workspace, 2 November 2026

## Delivered

Companies now shows current plan, account status, active seats used and plan limit, latest recorded activity, open support count and join date. Search and server pagination preserve the existing 25 row page plus one lookahead contract. The 26 IDs come from the existing guarded company list, not a second unscoped browser query.

Current plans use the same private.billing_effective_plan helper as customer entitlements, including Free, paid access codes, live Stripe and Enterprise contracts. Seat caps match the customer guard (Free 3; Starter 10; Growth 50; Business 250; trial cap from its verified price). An unknown Enterprise cap stays unset. Signup alone is not labelled as an active trial or paying account. Growth receives neither plan nor cap keys from the server, and only Open/Suspended status.

Company details preserve existing scoped account data, notes, invitation and suspension controls. Added workspace contact, current plan/seats, recent activity, open tickets, recorded usage and linked support conversations. Usage comes from existing approved aggregate snapshots and includes its snapshot date and measurement windows. Missing snapshots are shown as unavailable, not fabricated zeroes. Owner/Customer Success/Growth can view these aggregate metrics; Finance/Support/Engineering do not receive the usage object. Ticket summaries are returned only to roles with Support permission; Engineering gets bug tickets only. No task, decision, role, document, contact or prompt content table is queried by this new API.

Message this company is available to Owner and Customer Success. It opens the existing composer with the company audience already selected and a readable company name. New message and post-send resets preserve the appropriate audience. There is no send on navigation: existing save, recipient review, confirmation and role checks stay in force. Linked tickets open the existing conversation through a validated URL ID and its existing server access checks.

## Server boundary

New public.console_company_workspace is SECURITY INVOKER and delegates to a guarded private implementation. Lists call the unchanged private.console_request companies page gate. Details call the unchanged private.console_account_actions company gate. These enforce verified membership, MFA, live/idle session, page permissions, rate limits and audit records before any additional data is returned. The internal metadata projection is not executable by authenticated/anon/service_role/console_backend. No customer content SELECT grant, table policy, staff role/session rule or custom role activation changed. The earlier rejected custom role migration remains inactive.

## Validation

77 Console unit tests pass, including scoped audience reset cases. Production build and lint pass. The new isolated PostgreSQL suite uses real existing access guards with synthetic metadata and verifies search, pagination, plan/cap mapping, open tickets, usage, Owner/Growth/Finance/Support/Engineering scopes, MFA, idle expiry, inactive staff, anonymous/helper denial and no content grants. It is included in test:sql. For the temporary dependency installation in this environment, run with VIMBRE_PGLITE_MODULE pointing to its PGlite module; a normal repository install uses the already declared pinned dependency.

Hosted transaction rollback tests also passed against the installed schema and actual effective plan helper. Separate Customer Success draft/preview checks returned exactly the intended company recipient count, rejected Everyone and queued no recipients. All synthetic Auth users, factors, sessions, companies, drafts, snapshots and tickets rolled back. No real staff was provisioned and no real message, email, Stripe mutation or paid model request was made. Security advisory categories/counts are unchanged.

Browser checks mount the actual Console App with intercepted local fixtures. Verified company search/empty results, details, linked ticket selection, named company audience and New message reset. List/details fit 1366×600, 1440×900, 1024×768, 768×1024, 390×740 and 320×568 without document overflow; company buttons remain 44px. Screenshot data is synthetic. Commits carry [skip ci]; no GitHub Actions run is requested.

## Remaining

Usage history remains dependent on real scheduled snapshots. Started/health labels still need the agreed definitions; no new onboarding judgement is invented. Actual company message sending still requires the operator's explicit review and confirmation. Next PRD increment is Today: recent signups and support requests with role scoped content and honest snapshot comparisons. Live email delivery and a genuine paid subscription round trip remain external acceptance items.
