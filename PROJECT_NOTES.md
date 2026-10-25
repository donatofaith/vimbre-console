# Vimbre Console project notes

Client authority: docs/build-brief.md, supplied 22 October 2026. User authorizes building in donatofaith/vimbre-console and carrying all previous Vimbre copy/design corrections into the new app. The repository initially contained no code. AGENTS.md records direct staff copy, minimal supplied branding, phone-first labelled tables, collapse, permissions and privacy requirements.

Initial delivery is the secure access and account-view foundation. It implements sign in, authenticator enrollment/verification, independent staff membership, six role/page grants, live Auth/session/MFA checks in SQL, 30 minute idle revocation, per-identity API rate limits, immutable audit history, permitted navigation, Today counts, Companies and People metadata. Read docs/architecture.md for the exact least-privilege runtime design and honest scope.

No Owner or staff account is guessed/seeded. No real email is sent and no customer content is loaded. Auth bootstrap fixtures, factors and sessions exist only inside rolled-back SQL tests. Stripe, support and broadcast delivery are subsequent Stage 1 work. Do not claim those pages or metrics are completed. Do not use the customer's company role as Console membership. A dedicated invitation registration path is still required before inviting new staff.

Supabase hosted migration version 20261022060908. The metadata helpers are private and explicitly project allowed fields; console_backend cannot read customer content. Existing Vimbre customer tables and permissions are not altered. Future customer product changes continue in the separate vimbre repository.

