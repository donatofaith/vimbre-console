# Security hardening — initial release gate (2026-12-01)

Scope: Console main 1a31786dc715ad5834030eaf7a31a9d330b0fe45; product development be52d14c9e4d766eb86d00505f5fac8940f42f7e. Do not merge unrelated Analytics feature PRs as part of this release.

## Findings
- Finance receipts: the existing RLS predicate checks active staff role and AAL2 only. It does not validate Auth session existence, verified MFA factor, Console revocation, inactivity or removed staff. The proposed replacement preserves allowed Owner/Finance access and checks all of these without extending sessions.
- Three private tables lack RLS. Production catalog confirms no direct SELECT/INSERT/UPDATE/DELETE grants to anon/authenticated/service_role. Referencing routines are postgres-owned SECURITY DEFINER functions; enable RLS without FORCE, preserving owner access. This is defense in depth, not evidence of public exposure.
- Existing signed URLs are bearer capabilities valid until expiry; revocation does not retract previously issued URLs. Review receipt URL expiry and authenticated download routing before claiming immediate revocation.
- Supabase advisor lists 18 findings for privileged RPC grants, representing 16 distinct functions (two also intentionally callable by anon). Do not revoke valid public website and tokenized handover RPCs indiscriminately.
- Native leaked-password protection disabled. Free browser HIBP screening is already implemented; staff invitation has independent server-side screening. Direct managed Auth password changes cannot be guaranteed screened on the current plan. Do not claim otherwise.
- Validated uploads currently check structure/type/size but do not run antivirus. Scanner deployment, coverage of every writer (including service-role ingestion), and quarantine lifecycle remain release gates.

## Tests
Run npm run test:security:sql in the isolated PGlite database; then npm run check and browser tests. No production fixtures or customer data. Do not deploy until the wider agreed penetration/regression matrix passes. This proposal alone is not a complete security audit.

## Rollout
After isolated tests and review, convert the proposal into a tracked migration using Supabase CLI; confirm project schema/roles match the tested contract. Verify direct storage policies and active/expired/revoked sessions using dedicated test accounts. Preserve backups and existing records. The SQL is idempotent and requires no new table or paid service. No production DDL is authorized before release gates pass.
