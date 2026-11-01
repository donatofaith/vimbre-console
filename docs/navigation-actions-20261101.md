# Console navigation and actions, 1 November 2026

The owner requested the customer workspace sidebar in Console and consistent action colours across both applications. Console now uses the workspace glass gradient, 232px navigation, compact active indicator, aligned content/header and scrollable full-height navigation. Its own staff links, roles and permission checks are retained.

Through 1024px, Menu opens full-screen navigation independently of the desktop collapse preference. The background is inert, page scrolling is locked, Tab stays in the menu, Escape closes it and focus returns to Menu. Selecting a page closes it. Resizing to desktop also closes the overlay. All navigation targets remain at least 44px.

Delete and Remove access use red. Suspend and Withdraw invitation use amber. Reopen and Save use blue. Existing confirmations and server actions are preserved. Colour is additional to the visible action label.

Local verification: production build, 23 unit tests, changed-file lint and Edge type checks passed. Browser checks were extended for full-screen menu geometry, focus trapping, Escape, focus return and the 1024px breakpoint. Local browser execution is unavailable because Chromium is absent; managed preview also failed because its runner could not resolve Vite. Browser checks must run in the existing GitHub workflow before claiming responsive acceptance.

## Remaining activation dependencies

- Stripe Console projection still needs its own verified endpoint configuration, price mapping and event backfill. Customer billing already being live does not prove the separate Console projection is current. Do not overwrite customer webhook secrets to configure Console.
- Incoming support email still needs the authenticated route described in support-email-setup.md. In-app Support replies are already implemented and historically confirmed by the owner.
- Custom roles remain inactive. The earlier production migration was rejected by automatic review; this visual release does not retry or alter those permission guards.

The existing staff, account, Support, messaging, Stage 2 reports and Stage 3 investor pages are present in source. Their presence alone does not establish real-provider acceptance. This release changes no schema, credentials, schedules, customer content access or provider configuration.
