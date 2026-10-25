# Stage 1 delivery checkpoint — 25 October 2026

Historical delivery checkpoint. Support email and the in-app scheduler are now active; the user confirmed real Support delivery. Current staff/account work and Stripe configuration requirements are in [stage-one-remaining-work.md](stage-one-remaining-work.md).

This increment combines password recovery from the earlier review branch with the current Console, adds guarded message drafting and delivery, Support saved replies/tags/idempotent replies, customer bell notifications, Today role projections and honest billing currency totals. It does not claim all Stage 1 work is finished.

## Validated behavior

Local PostgreSQL runs in PGlite with only synthetic identities. A broadcast to 1,000 recipients produces exactly one personalised notification per person over batches; repeated send confirmation does not duplicate it. Future scheduled messages wait, Growth cannot send, MFA is mandatory, Support retries create one reply plus one email job, and Finance cannot read tickets. Hosted tests use newly generated fixture identities inside a rolled-back transaction only. No actual email or customer broadcast has been sent.

The original console_stage_one RPC is preserved. New console_support_actions uses the shared staff/MFA/live-session guard, then delegates existing read actions and supplies new reply/tag/saved-reply actions. console_backend still cannot SELECT customer tasks, decisions, captures or role records. Support messages are the only customer-authored text the Console can read, as permitted by the brief. Customer notices are recipient-bound and expose no staff notes.

## Installed, and pending activation

Installed: delivery storage, customer inbox, broadcast recipient snapshots/batching, message actions, additive Support actions and Today metrics. Google/Microsoft Capture setup is unrelated and unchanged.

Message delivery is paused in the server and UI until the broadcast scheduler is approved. A pending proposal for console-support-mail uses existing BREVO_TRANSACTIONAL_KEY and VIMBRE_REMINDER_SENDER, with support@vimbre.com as Reply-To. It sends a service notification containing a link to the request, never the ticket body. Each reply gets one queue row and a delivery lease. Ambiguous provider outcomes require review rather than automatic resend.

Automatic review rejected two activation steps: a service-role email worker plus its delivery tick (external email capability), and the recurring broadcast job (automatic delivery to potentially many users). Neither activation was applied. The email Edge Function was not deployed. Approve those exact capabilities before enabling them; do not work around the rejection.

Earlier review rejected a large rollback-wrapped production DDL check and replacement of the original Support RPC. Those approaches were discarded. Isolated SQL checks and small controlled migrations were used instead; the original RPC remains intact.

## Activation steps after explicit approval

1. Apply only the pending mail-service/tick definitions from the third proposal (already installed portions must not be reapplied).
2. Deploy console-support-mail with its existing environment variables, own token/hash check and gateway JWT disabled only for the preexisting private dispatch token. Test unsigned rejection with no provider send.
3. Schedule the private delivery tick once per minute. Its broadcast phase handles only messages explicitly confirmed by permitted staff; its email phase handles only replies created by permitted Support staff. No promotional email exists.
4. The server readiness check looks for the approved active broadcast job. Ensure the job name remains vimbre-console-broadcasts, and its command calls the delivery tick when both capabilities are enabled.
5. Test real service delivery only to a named authorised test recipient. Provider acceptance is not proof that an email reached an inbox.

## Remaining Stage 1 scope

- Trusted new-staff invitation/registration path (48-hour expiry), removal and authenticator reset; no real person or first Owner is guessed.
- Company/People detail views, staff notes and narrowly scoped account-help actions, including invitations/password reset.
- Stripe provider confirmation, credentials, verified webhook handling and plan mapping. No payment-provider setup is assumed, and no revenue is fabricated.
- Founder decisions: commercial trial duration and first-response target. Show waiting time until a target is set.
- Company health/AI finance aggregation and daily digest remain Stage 2 according to the brief.

Review branch: draft/stage-one-completion. Customer notification UI is reviewed separately in donatofaith/vimbre branch draft/console-customer-notifications. Merge/publish only after browser checks and deployment verification; this document alone is not a completion claim.


Activation checkpoint: User explicitly approved Support reply emails and scheduled in-app messages. Deployed console-support-mail v1 and installed console_approved_delivery_worker and console_approved_broadcast_schedule migrations. The every-minute vimbre-console-broadcasts job is active. Unsigned mail requests return 401; authenticated empty-queue check returns 503 because BREVO_TRANSACTIONAL_KEY or VIMBRE_REMINDER_SENDER is absent. Email delivery remains blocked on server configuration. No customer email was sent. Full local check passes.
