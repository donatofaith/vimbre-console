# Console credential audit — 2 November 2026

No private credential or real `.env` file was identified in current Console source or the 95 retrievable commits reachable from its 13 branches and 8 pull request refs. No tag refs were advertised. All commit parents and listed ref tips were covered; 481 file patches have complete addition/deletion counts. Matches were synthetic test fixtures. This does not cover inaccessible/deleted history, forks/clones, deployment values, provider dashboards, production logs, or independently certify deployed assets.

## Fixes

| Files | Previous gap | Change |
| --- | --- | --- |
| `vite.config.ts`, `scripts/public-env.ts`, `scripts/public-env.test.ts` | No configuration check before bundling; no explicit backend import boundary | Reject unknown `VITE_` variables, privileged/invalid Supabase keys, credential-bearing URLs and invalid Console labels before transformation. Production builds reject backend/worker/script imports and `.server` JS/TS modules. Errors do not echo values. |
| `src/api.ts`, `src/env.ts`, `src/env.test.ts` | Any provided key was accepted by the SDK | Validate public configuration before client construction; invalid configuration uses the existing unconfigured state. |
| `.gitignore`, `.env.example` | Environment files were ignored, but other common credential files were not | Ignore private keys, worker environment files, credential JSON/directories and deployment/password state. Preserve a blank public example. |
| `.github/workflows/checks.yml` | Test environment used an arbitrary fake key | Use a synthetic publishable-format fixture compatible with validation. |

Only `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_CONSOLE_ENV` may enter browser environment configuration. Provider, database administration, signing, email and inbound credentials stay in server environments. The Console frontend uses public Supabase configuration plus the signed-in staff session. Provider work runs in server workers; the read API retains caller-scoped authorization.

103 unit tests, TypeScript/production build and lint passed. Three actual invalid-config builds failed without printing supplied canaries. A backend-worker import probe was rejected and restored. Seven server-environment canaries were absent from successful bundle output; the manifest had no application server entry modules. Nineteen credential-path ignore checks passed. No real email, provider request, rotation, history rewrite or production deployment was performed.

No compromised key was found, so no rotation or destructive cleanup is warranted from this audit. If a separate leak is discovered, revoke/rotate it first, update dependent server environments and verify operation; only then coordinate a reviewed `git-filter-repo` cleanup and collaborator/PR-cache cleanup. Never store replacement secrets in browser variables.

The [full Vimbre audit](https://github.com/donatofaith/vimbre/blob/draft/credential-audit-20261102/docs/credential-audit-20261102.md) includes cross-repository scope, the provider-path inventory and cleanup guidance.
