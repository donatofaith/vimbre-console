# Console completion audit

Reviewed on 1 November 2026 against docs/build-brief.md (the client's Console brief) and the current Console/customer source. Historical checkpoint paragraphs are not treated as current completion evidence.

Latest increments: see console-billing-support-20261101.md and console-delivery-trial-checkpoint-20261101.md. Live billing projection, customer owned support closure and the live trial credential fix are now deployed. Email delivery diagnostics are implemented; live provider acceptance is still pending.

## This release

- Replace fixed-height Support rules with a layout that fills the available workspace. Lists and conversations scroll; reply actions stay in view.
- Keep the composer visible when Request details is expanded. Preserve reply/private-note separation, duplicate-send protection, drafts and server permissions.
- Give the customer Help page the full available width and height. New-request fields scroll independently above a pinned Send request footer.
- Match the main application's transparent white logo, sidebar surface, spacing and account area. Put an icon-only collapse control in the topbar and retain the separate full-screen phone menu.
- Avoid the global staff-profile CSS on messages from staff, which had affected sender labels and collapsed-sidebar behavior.

Local checks: both production builds; 299 customer tests and 23 Console tests. Browser inspection uses the actual Console app and Support components with in-memory API fixtures in a local preview, not GitHub Actions. The customer check mounts the actual Help page inside workspace markup using the real workspace CSS. It does not authenticate a live customer or test email delivery. Verified sizes: 1366×600, 1440×900, 1024×768, 768×1024, 390×740 and 320×568. Verified new request, customer reply, staff reply, details expansion, Send geometry, logo background and sidebar toggle. All test sends stay in memory. No paid AI call or real email is used.

Commits for this work carry [skip ci]. No GitHub test run is requested. Vercel still builds the reviewed source for publication.

## Remaining work, in order

| Priority | Brief reference | Current evidence | Work remaining |
| --- | --- | --- | --- |
| 1 | §4 Billing; §8 money | Main live Stripe webhook projects Console metadata; insert bug corrected; billing workspace updated; live trial helper verified locally. | Accept a genuine live subscription/invoice event and an explicitly selected real trial extension. Confirm restricted key subscription-write permission without using a real customer as a test. Add net discount reporting and server pagination. |
| 2 | §7 Support; §10 acceptance | Full workspace support, customer closure/reopen, automatic reply queue, and guarded provider delivery check are implemented. | Use Check email delivery on the reported missing notification; actual delivery remains unconfirmed. Complete one authorised real round trip. Add the ticket creating public form with abuse controls. First reply promise/near deadline indicators still need the agreed target. |
| 3 | §4 Companies; §5 usage | Released Companies list/details with current plan/status, seats, activity, open tickets, approved usage snapshots, linked support conversations and a company scoped message shortcut. See companies-workspace-20261102.md for database and browser evidence. | Accept the company message send after explicit recipient review. Started/health labels still require the agreed definitions; no new onboarding judgement is invented. |
| 4 | §4 Today | Latest signups and role-scoped tickets, direct detail links, same-point weekly signup comparison, recorded snapshot trends with honest gaps, refreshed monthly AI cost and responsive tiles are implemented and verified. See today-workspace-20261102.md. | Live financial figures remain dependent on genuine billing verification. No historical ticket trend is invented. |
| 5 | §4 System status; AI settings | System status and audited Owner/Engineering AI settings are implemented. Routes, shared plan allowances and spending caps have reviewed saves, stale-write checks and real reservation-consumer tests. See system-status-20261102.md and ai-settings-20261102.md. | Verify any intentional live configuration edits through staff acceptance. Model compatibility and price accuracy are separate provider checks. Earlier per-person trial allowance requirement remains a customer-gateway follow-up; existing workspace-wide semantics are clearly labelled. |
| 6 | §5 health; §8 Finance; §4 daily email | Reporting, thresholds, finance inputs and per-Owner digest preferences are implemented. | Confirm first-reply hours, onboarding steps and health thresholds; enter real finance/FX inputs; opt in the intended Owner and verify one 08:00 Europe/London digest. Three months of missing financial history cannot be manufactured. Stripe/GBP and the 3-day trial are already decided and should not be asked again. |
| 7 | §11 custom roles | Templates/UI are prepared; production assignment access is revoked. | Review the full permission migration before activation. Earlier automatic approval review rejected changes spanning account, Support, messaging, reporting, session and scheduled-send guards. Do not activate it by splitting or bypassing that rejected migration. |
| 8 | §7 email into tickets; Stage 3 | An inbound function and Email Worker are implemented. Existing support@ forwarding is preserved. | Configure the separate receiving subdomain, Worker route and matching secrets; verify sender authentication, duplicate rejection and reply threading before switching incoming mail. See support-email-setup.md. |
| 9 | §6 announcements; §9 investor update | Broadcast scheduling, investor drafts, CSV/print exports and expiring shares exist. | Accept the role-specific live workflows and revoke/expiry behavior. Keep announcements in-app until promotional-email consent is explicitly decided. Verify a company-targeted message from Companies once its action is added. |
| 10 | §10 Done when | Earlier isolated database and role tests are recorded. Current local UI checks are listed above. | Complete final staff MFA/role denial, content-exclusion, audit, delivery, financial hand-calculation and phone acceptance against the released configuration. Repair the broader customer browser fixtures separately: they currently contain old headings/controls and cookie-banner assumptions. Do not treat their failures as proof of an Actions-quota problem or as passing tests. |

## Existing features that should not be rebuilt

Staff invitations and trusted acceptance, MFA, password recovery, staff suspension/removal and factor reset; account notes and guarded suspension; Support replies/private notes/saved replies/tags; broadcasts and scheduling; Money/Forecast/Health/AI reports; monthly finance inputs; investor manual/AI drafts, exports and expiring shares. These are present in source and have earlier test records. Real-provider activation and user acceptance are separate from having code.

## Reference inspection

Starlink's public Help Center has a clear Contact Support entry. Its official guidance routes signed-in users through Account → Messages → New Ticket and recommends replying to an existing open ticket. The signed-in ticket screen was not accessible without a Starlink account, so this release does not claim a pixel-exact copy or reuse Starlink's branding. References: https://starlink.com/support and the official Contact Starlink Customer Support/Additional FAQs articles.
