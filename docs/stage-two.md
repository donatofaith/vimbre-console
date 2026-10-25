# Stage 2 reporting

Stage 2 adds Money, Forecast, Company health, AI costs, Needs attention and an optional daily Owner email. Stripe configuration remains pending and is not treated as zero revenue. No customer work text or AI prompts are returned by any reporting endpoint.

## Daily snapshots and scope

The private collector stores approved company metadata and counts once per UTC date. It is idempotent and cannot be called directly by authenticated customers. Private SECURITY DEFINER projections are guarded by the existing active staff, live session, MFA, idle and rate-limit checks. console_backend receives no new content-table grants. Public RPC wrappers are invokers with explicit EXECUTE grants. Reports contain no tasks, decisions, reasons, source documents, contact details, handover bodies, fingerprints, prompts or AI output.

Financial values use daily company totals. Prior month comparisons require a real prior month-end snapshot. Missing history is unavailable, never reconstructed from current values. Upgrades, downgrades, new/lost billing, churn and retained billing are net movements between the two snapshots. Annual GBP subscriptions count as annual price divided by twelve. Other currencies are excluded and counted separately. Trial conversion uses newly recorded verified subscription lifecycle changes, and requires collection to cover the month. The first partial month remains unavailable.

Finance and Owner can enter monthly cash, total cash spending, other direct costs, marketing spending and a dated USD-to-GBP conversion rate. Unknown amounts remain null. Margin compares monthly billing with recorded month-to-date AI and entered direct costs; it is not an audited profit statement. Runway requires spending for the three previous complete months. Changes use version checks and append-only staff audit entries. No raw customer content or credentials are accepted in finance fields.

Forecast supports Cautious, Expected and Ambitious scenarios, each with explicit new companies, churn, average new bill and upgrade share. An explicit extra bill per upgrade is required so no plan price is invented. Each of twelve projected months retains the previous revenue after churn, adds new-company revenue and upgrades among retained companies. Assumptions are entered by hand while three complete billing months are absent. Current billing is the recorded baseline; dashed lines and tables are labelled Projection, not a promise. Advanced customer-acquisition and lifetime-value figures are not displayed without adequate paying history.

## Health and AI

Health uses recorded activity counts, latest sign-in metadata, decision/context counts, responsibility completion, timed-task completion and Capture draft acceptance. Cover counts currently cover recorded role views by another person, explicitly excluding handover views because that event is not recorded. Capture acceptance is labelled as Capture, not all AI drafts. Cohorts show both observed and eligible companies at 4, 8 and 12 weeks. Missing observations do not become zero retention. Company search is paginated.

Health labels and the proposed five onboarding milestones remain unconfirmed until the Owner chooses them in Reporting settings. The milestone window is fourteen days from company creation. The first reply target is also unset until the Owner supplies elapsed hours. Attention rules cover quiet paying companies, low setup before trial expiry, nearly full seats from the approved Stripe price map, payment failure, first reply timing, daily AI spending jumps and sustained AI errors. Roles receive only flags within their page permissions; Engineering sees bug-ticket timing only. Financial flags and Support text are never returned to Growth.

AI usage is recorded in USD by the existing gateway. Reports keep USD separate from GBP. Cost per provider model is aggregated from recorded attempts, so fallback cost is not incorrectly attributed entirely to the final model. Pending reservations are excluded from spend; estimated calls are counted explicitly. Company/task billing ratios require a dated exchange rate and verified GBP billing. No AI request is triggered by opening a report.

## Daily email

Each Owner explicitly opts in for their own verified account address. No existing Owner is selected automatically. The job checks 08:00 Europe/London, including daylight saving, and a unique Owner/London-date key prevents duplicates. The worker rechecks current Owner membership, preference, confirmation and ban status, then claims a short lease. Ambiguous outcomes are marked failed rather than resent blindly. It uses the existing private dispatch token and Brevo server secrets. There is no promotional email or customer broadcast in this flow. The preference is refused if its scheduler is not active. The Owner sees their own last delivery status.

## Validation

Automated fixtures verify billing/retention/churn against hand calculations, explicit FX margin, three-month runway, immutable same-day snapshots, optimistic conflicts, fallback model cost attribution, role permissions, MFA, prompt exclusion, digest opt-in, unique daily queueing and exact delivery leases. Browser fixtures cover reports, finance input, health confirmation, daily-email consent, Finance-only settings, Support denial and phone/tablet/desktop widths. Fixture data is never included in runtime reports; tests do not send email.

Hosted verification on 25 October 2026 passed the reporting collector, Owner reports, Today, Finance and Support denials, Growth field privacy and restricted grants using synthetic data rolled back in one transaction. The digest worker returned 401 for unsigned requests and 204 for an authorised empty queue. No email was sent. The reporting schedule is active; no existing Owner was opted in. Security advisors report the existing leaked password protection warning and expected private RLS tables without client policies. GitHub run 40221737178 passed all checks and browser fixtures. Visual review found chart height inherited from the icon rule; the chart now sets its own height and browser checks require a readable chart at each tested width.
