# Vimbre Console project notes

Client authority: docs/build-brief.md, supplied 22 October 2026. User authorizes building in donatofaith/vimbre-console and carrying all previous Vimbre copy/design corrections into the new app. The repository initially contained no code. AGENTS.md records direct staff copy, minimal supplied branding, phone-first labelled tables, collapse, permissions and privacy requirements.

Initial delivery is the secure access and account-view foundation. It implements sign in, authenticator enrollment/verification, independent staff membership, six role/page grants, live Auth/session/MFA checks in SQL, 30 minute idle revocation, per-identity API rate limits, immutable audit history, permitted navigation, Today counts, Companies and People metadata. Read docs/architecture.md for the exact least-privilege runtime design and honest scope.

No Owner or staff account is guessed/seeded. No real email is sent and no customer content is loaded. Auth bootstrap fixtures, factors and sessions exist only inside rolled-back SQL tests. Stripe, support and broadcast delivery are subsequent Stage 1 work. Do not claim those pages or metrics are completed. Do not use the customer's company role as Console membership. A dedicated invitation registration path is still required before inviting new staff.

Supabase hosted migration version 20261022060908. The metadata helpers are private and explicitly project allowed fields; console_backend cannot read customer content. Existing Vimbre customer tables and permissions are not altered. Future customer product changes continue in the separate vimbre repository.

## 23 October 2026: Console recovery and domain setup

Owner requests continued Console work, password setup/recovery and confirmation of the separate admin address. Hosted inspection confirms the explicitly named account is already verified, has a password and holds active Console Owner membership; it has no verified authenticator yet. No account, password or role was changed by this inspection, and personal identifiers are not committed.

Added Forgot password, PKCE reset callback, recovery-only session binding/reload, prior-factor verification, explicit new password review, failed-edit retention, 60 second cooldown and signout. The shared Vimbre password remains one Auth identity; membership is separate. Recovery never bypasses Console staff/MFA/session checks. The client address example is admin.vimbre.com, its own repository/project, not a /admin page on the customer app. See docs/access-and-domain.md. Domain DNS did not resolve; Vercel team API access returned 403. Exact domain assignment/DNS and Supabase redirect allowlisting remain operator setup. Existing customer URL/SMTP/global Auth settings are untouched. No real email or password change is part of testing.
