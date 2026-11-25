# GA4 analytics rollout

The Console uses its existing console-api Edge Function. Every analytics request checks the authenticated user's active MFA-backed session with console_request('self') and permits only Owner and Growth. No database migration is needed. The role allowlist is deliberately independent of custom permissions. Cache: five minutes, per isolate, max 32 reports / two concurrent loads. No raw Google responses are returned.

## Configure
1. Enable Google Analytics Data API in Google Cloud.
2. Create a dedicated service account and grant Viewer on the existing GA4 property.
3. In the **Supabase project serving console-api**, open Edge Functions → Secrets. Set GA4_PROPERTY_ID (numeric property ID, not G- measurement ID), GA4_CLIENT_EMAIL, GA4_PRIVATE_KEY (PEM). Never add these to Vite, GitHub or frontend environment variables. No Cloud project IAM role is needed solely for property Viewer access.
4. Review the draft PR and CI, deploy console-api and Console together through the existing release process, then authenticate as Owner and Growth and request real data. Check a blocked role and expired/revoked/MFA-incomplete session. Check missing and invalid credentials in staging only.
5. Compare exact dates and public website filters against GA4. Verify click events with consent accepted and rejected using DebugView/network inspection. No past clicks are backfilled. Confirm mobile at 390px, tablet at 820px, desktop at 1440px. Review the explicit public path allowlist when new CMS pages go live.

Active visitors = GA4 activeUsers, average engagement = userEngagementDuration / activeUsers. Returning visitors use GA4's newVsReturning dimension and are not calculated by subtraction. Geography is city/country only and suppresses groups under five active visitors. Page views approximate reads. Dash means unavailable/no reported row. Comparisons use the preceding equal-length interval (UTC date presets exclude today; GA4 reports in property timezone). Private workspace paths, query strings, user IDs and raw upstream errors are excluded. Top lists are limited, not exhaustive.

Upstream requests run in groups of at most four per report load (eight per warm isolate). This reduces pressure on Google's concurrent request quota, but quota limits still apply across isolates.
