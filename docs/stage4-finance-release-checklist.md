# Stage 4 — Console Finance verification and release checklist

## Scope
- Project: Vimbre Console, working branch `work/stage4-finance-verification-20261120`.
- Release includes Console MFA preview fixes, Company Health, Money/Finance changes, secure access codes, manual ledger, bank reconciliation, statements, and webhook reporting.
- This is a **consolidated work branch**: Vercel must skip intermediate `work/` commits.

## Verified so far
- Console billing webhook regression tests previously passed **18 tests**, including discounts, unpaid and paid invoices, cancellation, signature rejection, and cross-subscription protections.
- MFA and role restrictions were checked at database/API level; a complete real-user MFA and finance access workflow is not fully certified.
- The private accounting schema is present and access checks deny anonymous requests.
- Manual ledger and reconciliation data have no invented journal or bank activity.
- No verified live paid Stripe subscriptions or paid invoices were present at last audit; complimentary Business access must remain separate from paying subscriptions.

## Mandatory remaining checks
1. **End-to-end role access:** Use approved test staff Owner, Finance and non-finance roles to verify MFA, session expiry, report read permissions and denied sensitive actions.
2. **Stripe provider integration:** Verify real signed sandbox webhook processing, idempotency, paid/failed invoices, refunds or voids as supported, lifecycle transitions and projection reliability. The standalone Console webhook is **not** the current Stripe live destination; the Vimbre billing function is.
3. **Financial integrity:** Ledger posts must balance, remain immutable and reverse safely. Reconciliation must reject mismatched amounts and duplicate ledger matches. Reports must distinguish Stripe-paid revenue, recorded operating costs and manual journal entries.
4. **Finance UI:** Validate compact mobile Money/Company Health layouts, plan status for complimentary Business access, correctly grouped currencies, CSV export and cross-section navigation.
5. **Database safety:** Validate privileges, RLS, migration ordering and schema drift in a non-production environment; no test write or fake income in production.
6. **Release:** Run `npm run check` and focused webhook tests in CI. Treat browser and SQL failures as release blockers until explained or fixed.

## Release process
- Work, code review, and CI on the `work/` branch without preview builds.
- Only after Stage 4 is complete, create a deployable release branch and request one consolidated preview.
- Verify real sign-in → MFA → financial UI on that preview. Review privileges and rollback plan.
- Merge only with explicit production authorization and professional commit descriptions.
