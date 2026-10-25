# Console architecture and delivery

## Product rules

The client supplied the Console Build Brief on 22 October 2026. The original page matrix is preserved in build-brief.md, including empty cells and scoped access. Copy speaks to staff doing their work: Sign in, Verify, Search companies, View companies, Previous, Next. No build commentary, generic filler or fake figures in the interface. No sample data is shipped in runtime pages. Test screenshots use intercepted fixtures only.

Use Vimbre's supplied SVGs and self-hosted approved fonts. The sidebar is navy, content light, cards white. Logos are minimal. Desktop collapse persists; mobile navigation is separate. Tables become labelled records on phones. No unlabeled stacked values. Headings use -0.01em, body 0 tracking. No gratuitous animation.

## Security boundary

The Console is a separate repository and Vercel project. It uses Vimbre's existing Supabase Auth only for identity. Explicit staff_members entries supply authorization. An existing verified account may be designated by the operator as staff, but nothing in customer registration or editable metadata grants that access. Company creator/Super admin and Console Owner are different roles. No real person is provisioned by this migration.

The browser sends its signed-in JWT to console-api. The function validates it with getUser and forwards the caller token to a single RPC. There is no service key in the browser or Edge Function. Both the Edge Function and a direct PostgREST call meet the same database guard.

public.console_request is SECURITY INVOKER. Its private implementation runs as console_backend, a NOLOGIN, NOINHERIT, NOBYPASSRLS role. It has no SELECT grants on customer content tables. RLS on staff tables permits this runtime role only. No customer policies grant config or staff access. Supabase's managed Auth schema does not permit the project operator to delegate schema USAGE to this role; a private owner-run helper therefore checks confirmed/non-banned Auth identity, live session, verified factor and session age and returns flags only. Another private owner-run helper explicitly projects company metadata, people metadata and signup counts. Neither helper is callable by customers. Customer content tables never appear in the helpers.

The main guard verifies active staff, aal2, a live Auth session and a currently verified factor. Missing-factor/stale-factor and removed Auth sessions fail closed. A Console session can be created only from a fresh Auth session. It expires after 30 minutes without activity and stays revoked, even if the client edits its clock, refreshes a JWT or tries the RPC directly. Self checks do not renew idle time. The frontend sends a throttled touch only after actual input/pointer/keyboard activity. Auth token refresh is not staff activity.

Authenticated Console API requests are limited to 120 per identity per minute by an atomic database counter, including rejected requests. Supabase Auth's own sign-in/MFA protections remain in place; review the project Auth rate-limit/CAPTCHA configuration before staff rollout. No global Auth setting was changed for customer users. Future sensitive write actions require narrower per-action limits.

Audit entries record staff ID, whitelisted page/action, outcome and timestamp. No customer text, query text, token, QR secret or password is logged. Denials return a value after the insert so logging is not rolled back by an exception. The Console role has INSERT/SELECT only on history, and a trigger blocks UPDATE/DELETE. Initial Console session creation records sign in. Heartbeats are not business actions. A database owner can administer the database outside the product; the Console itself exposes no audit editing API.

The full page matrix is seeded for future endpoint enforcement, but only Today, Companies, People and Activity log are implemented and navigable in this delivery. Authorized future pages return not_available, never dummy data. Unauthorized pages return access_denied and are logged. Future scoped operations must enforce their narrower mode (ticket_person, one_company, drafts, finance_inputs and bug_only); a page grant is not blanket write permission.

## Supabase delivery

Hosted project: Vimbre, ijyjrooarwoafkykvzjp. Migration: 20261022060908_console_foundation.sql. Only new tables, roles and functions are added. Customer tables, RLS, gateways, mail templates, budgets and Auth configuration are unchanged. console-api has verify_jwt=true and its own getUser check. Allowed origins are admin.vimbre.com and local Vite; one exact CONSOLE_ALLOWED_ORIGIN secret may allow a designated review deployment. Never allow arbitrary preview origins or '*'.

Provisioning the first Owner requires a named, verified Auth account. After the founder identifies it, the operator may execute a reviewed INSERT selecting that exact Auth ID/email into staff_members, recording the initial full name and owner role. Do not publish email/ID values in source. Do not guess the account or promote all workspace administrators. No public staff signup is offered.

Existing customer signup triggers expect company/full-name metadata. Future staff invitations need a trusted staff-invitation registration path so they do not create customer workspaces; do not simply call the customer signup flow. Invitations must expire after 48 hours, be bound to the verified recipient and grant no role through user-editable metadata. No staff invitations, recovery emails or MFA resets are claimed in this first delivery. These belong to the next Stage 1 increment after Owner identity is supplied.

## Hosting

Import donatofaith/vimbre-console into its own Vercel project. Build command npm run build, output dist, Node 24. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to the intended environments. VITE_CONSOLE_ENV is preview until the live deployment is accepted, then production. Both Supabase values are public client configuration; do not set VITE_SERVICE_ROLE_KEY or provider secrets. Configure admin.vimbre.com for this project without changing the customer domain. Deployment protection remains on at the team's default. Sign-in is also protected by staff membership and MFA. Pages carry noindex and no-store headers.

## Known dependencies and next work

This is the access and account-view foundation, not the complete Console. Support, broadcasts, billing, staff-management actions and every later-stage report remain unimplemented. No revenue/trial end/support timing/health values are invented. Trial AI allowances are not evidence of a paid subscription or a timed commercial free trial.

Founder decisions: initial Owner and first staff; Stripe/GBP confirmation and credentials via secrets; commercial trial duration; first-response support target; onboarding/health definitions; approved marketing consent. Promotional announcements stay in app until consent exists. A real staff MFA/session smoke check follows explicit Owner provisioning. No real staff account or email is created for tests.

