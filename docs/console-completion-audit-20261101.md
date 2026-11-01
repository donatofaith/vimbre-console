# Console completion audit

Reviewed on 1 November 2026 against docs/build-brief.md (the client's Console brief) and the current Console/customer source. Historical checkpoint paragraphs are not treated as current completion evidence.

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
| 1 | §4 Billing; §8 money | Billing screens and a signed metadata-sync function exist. The last live inspection found no Console billing events/subscriptions, which does not prove there are no paying customers. | Confirm the correct live Stripe account/price mapping, isolate Console endpoint secrets from customer sandbox/live endpoints, sync existing subscriptions and verify a signed update in Console. Console code still refers to legacy STRIPE_SECRET_KEY/STRIPE_WEBHOOK_SECRET; the customer live handler uses separate STRIPE_LIVE_* secrets. Do not overwrite shared secrets to make the Console work. Verify trial extension uses the intended live account. |
| 2 | §7 Support; §10 acceptance | In-app tickets and staff/customer replies exist. The owner previously confirmed outgoing email delivery. This release fixes the visible composer. | Run one controlled real ticket round trip after the UI review: customer request → Console → email/in-app reply → customer answer in the same ticket → resolve/reopen. Set the first-reply promise and add a clear near-deadline/overdue indicator on tickets. The public Contact section currently supplies email links, not the brief’s ticket-creating website form; add that form with abuse controls and connect it to the same queue. Do not assume an SLA. |
| 3 | §4 Companies; §5 usage | The list currently returns company name, people and join date. Details include account metadata, staff notes, invitations, suspension and billing if present. | Add the required plan/status, seats used/limit, last activity and open-ticket columns. Add aggregate setup/usage counts, linked tickets and a company-message action to details. Preserve the customer-content boundary. |
| 4 | §4 Today | Aggregate tiles and Needs attention exist. | Add the brief's latest-signup/latest-ticket lists and recorded comparisons/trends. Use verified snapshots; show unavailable history honestly. |
| 5 | §4 System status; AI settings | AI cost reports exist. No dedicated System status or Engineering model/limit editor is present in the navigation/source. | Build failed-reminder/email/job and AI-error views with role-scoped access. Add audited model/limit settings for the permitted roles. No model call should occur merely by opening a page. |
| 6 | §5 health; §8 Finance; §4 daily email | Reporting, thresholds, finance inputs and per-Owner digest preferences are implemented. | Confirm first-reply hours, onboarding steps and health thresholds; enter real finance/FX inputs; opt in the intended Owner and verify one 08:00 Europe/London digest. Three months of missing financial history cannot be manufactured. Stripe/GBP and the 3-day trial are already decided and should not be asked again. |
| 7 | §11 custom roles | Templates/UI are prepared; production assignment access is revoked. | Review the full permission migration before activation. Earlier automatic approval review rejected changes spanning account, Support, messaging, reporting, session and scheduled-send guards. Do not activate it by splitting or bypassing that rejected migration. |
| 8 | §7 email into tickets; Stage 3 | An inbound function and Email Worker are implemented. Existing support@ forwarding is preserved. | Configure the separate receiving subdomain, Worker route and matching secrets; verify sender authentication, duplicate rejection and reply threading before switching incoming mail. See support-email-setup.md. |
| 9 | §6 announcements; §9 investor update | Broadcast scheduling, investor drafts, CSV/print exports and expiring shares exist. | Accept the role-specific live workflows and revoke/expiry behavior. Keep announcements in-app until promotional-email consent is explicitly decided. Verify a company-targeted message from Companies once its action is added. |
| 10 | §10 Done when | Earlier isolated database and role tests are recorded. Current local UI checks are listed above. | Complete final staff MFA/role denial, content-exclusion, audit, delivery, financial hand-calculation and phone acceptance against the released configuration. Repair the broader customer browser fixtures separately: they currently contain old headings/controls and cookie-banner assumptions. Do not treat their failures as proof of an Actions-quota problem or as passing tests. |

## Existing features that should not be rebuilt

Staff invitations and trusted acceptance, MFA, password recovery, staff suspension/removal and factor reset; account notes and guarded suspension; Support replies/private notes/saved replies/tags; broadcasts and scheduling; Money/Forecast/Health/AI reports; monthly finance inputs; investor manual/AI drafts, exports and expiring shares. These are present in source and have earlier test records. Real-provider activation and user acceptance are separate from having code.

## Reference inspection

Starlink's public Help Center has a clear Contact Support entry. Its official guidance routes signed-in users through Account → Messages → New Ticket and recommends replying to an existing open ticket. The signed-in ticket screen was not accessible without a Starlink account, so this release does not claim a pixel-exact copy or reuse Starlink's branding. References: https://starlink.com/support and the official Contact Starlink Customer Support/Additional FAQs articles.
