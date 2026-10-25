# Vimbre Console

Internal staff application for Vimbre. React, TypeScript, Vite and Supabase, hosted separately from the customer app.

## Current delivery

Staff sign in, authenticator setup/verification, mandatory server MFA checks, live-session validation, 30 minute idle expiry, six fixed roles, restricted navigation, collapsible sidebar, independent mobile menu, Today signup counts, Companies, People, searchable paginated lists and append-only activity history. No customer record content is read or returned.

The original brief is in [docs/build-brief.md](docs/build-brief.md). Read [docs/architecture.md](docs/architecture.md) before making changes. AGENTS.md contains the client's copy and design rules.

## Local use

Use Node 24. Run `npm ci`, copy `.env.example` to `.env.local`, set the Supabase project URL and publishable key, then run `npm run dev`. The client calls the deployed `console-api` Edge Function. A service key is never needed in the browser or the Console Edge Function.

## Verification

- `npm run check`: lint, unit checks, Edge Function TypeScript and frontend production build.
- `npm run test:browser`: intercepted Auth/API fixtures; no real staff, emails or customer records. Run in GitHub Actions.
- `supabase/tests/foundation.sql`: rollback-only live policy/session/role/audit tests. No paid API calls or email.

## First Owner

No real staff membership is seeded. The operator must explicitly identify the initial Owner's verified Auth account. Customer workspace HR Admin/Super admin is not a Console role. Never infer staff access from email domain, metadata or a customer role. See docs/architecture.md for controlled bootstrap and deployment.

## Next delivery

Finish Stage 1 staff invitations/management, support tickets and customer Help forms, in-app broadcasts and provider-backed billing. Then Stage 2 company health, finances, AI controls and daily email. Then Stage 3 investor reporting and sharing. Pending founder decisions are recorded in docs/architecture.md.


## 25 October Stage 1 checkpoint

Password recovery, guarded message drafts/preview/confirmation, Support saved replies/tags and idempotent replies, customer bell delivery, role-filtered Today counts and currency-separated Billing totals are built and verified in the Stage 1 review branch. Sending remains paused pending explicit approval of the external mail worker and scheduled broadcast delivery. See [the delivery review](docs/stage-one-delivery-review.md) for exact installed/pending capabilities and remaining Stage 1 work. Do not treat this checkpoint as completion of staff invitations, account actions or Stripe sync.
