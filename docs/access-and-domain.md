# Console access and custom domain

## Identity and password

The Console uses the existing Vimbre Supabase Auth identity. A workspace account and a Console staff member remain different authorization records, even when they share an email/password. Setting or resetting a password never inserts staff membership or changes a staff role. No staff signup is exposed.

Login now links to Forgot password. The request sends through Supabase Auth and the existing branded recovery template. Responses do not disclose whether the email exists. The form has a 60 second resend cooldown; Supabase rate limits remain authoritative.

Recovery uses PKCE and the exact requesting origin's /reset-password URL. The callback requires a PASSWORD_RECOVERY event from a successful code exchange. Unrelated sign-in codes, missing/expired links and arbitrary signed-in sessions cannot display the recovery form. Codes/error parameters are removed from the address. A 15 minute sessionStorage marker stores only a SHA256 fingerprint of the authenticated token, permitting reload without storing another token. This marker is a UI-flow guard, never Console authorization. Server staff/MFA/session checks remain mandatory on every Console request.

Previously enrolled authenticator factors must be verified before resetting the password. Recovery does not remove factors, enroll a replacement or grant access. New staff without a verified factor set up the authenticator during their first normal Console sign in. Password updates use Supabase Auth, require matching passwords of at least 12 characters in this form, and are followed by global signout. No plaintext password, code, token or authenticator secret is logged or committed.

## One-time Supabase setup

In the Vimbre project, Authentication > URL Configuration > Redirect URLs, add the exact URL:

https://admin.vimbre.com/reset-password

Also add /reset-password on the exact currently approved Console Vercel hostname if that hostname will be used during testing. Do not add a wildcard for all Vercel deployments. Local testing may add http://localhost:5173/reset-password and http://127.0.0.1:5173/reset-password. Preserve the existing customer Site URL and redirect URLs. Do not replace the customer Site URL with the Console domain.

These settings are required for the email link to return to Console. The connector in this session cannot update Auth redirect settings, so configuration must be verified by the operator. Open the reset link in the browser that requested it, because PKCE binds it to that browser. The existing customer recovery at https://vimbre.com/forgot can reset the same account password while Console redirect/domain setup is pending.

## Connect the address

The client brief requires its own app/address and gives admin.vimbre.com as the example. Existing Console CORS already allows this exact origin. Keep the vimbre-console repository and Vercel project separate; do not merge it into the customer repository and do not attach the subdomain to the customer Vercel project.

1. In Vercel, open the vimbre-console project, Settings > Domains, and add admin.vimbre.com to Production.
2. Vercel displays the required DNS record. In the Cloudflare zone for vimbre.com, add only that record (typically a CNAME with name admin). Use the actual target supplied by Vercel, not a guessed universal target. Keep DNS only during verification.
3. Preserve all existing apex/www, MX, TXT and capture records. No nameserver transfer or domain purchase is needed.
4. Confirm Vercel shows a valid domain and HTTPS certificate, then add the exact Supabase recovery redirect above. A configured DNS record alone does not prove the app/Auth callback works.
5. Keep Vercel deployment protection where configured. App protection is separate: active staff membership, password, verified MFA, fresh server session and a 30 minute idle timeout. A visitor who knows the URL has no staff access.

Current inspection: the admin hostname did not resolve and the Vercel team API returned 403 for this connection. No DNS, domain assignment, Auth URL, SMTP or global customer setting has been changed by this delivery. The GitHub-connected Console code can still deploy independently.

## Verification

Run npm run check and npm run test:browser. Browser fixtures cover sign in, MFA, role denial, idle/session expiry, reset request/cooldown, proper recovery event, MFA before reset, reload binding, arbitrary-session rejection, expired links, matching fields, failed-save retention, responsive forms and signout. All email/password writes are intercepted. Run supabase/tests/foundation.sql as a rollback transaction to verify independent staff, six roles, no customer-content projection, MFA, expiry and append-only auditing.

Live acceptance remains operator driven: request one email, open it in the same browser, choose a private password, sign in, enroll/verify an authenticator, and confirm access. Never send the developer a password or code. The initial Owner was verified in the hosted database as active; personal identity values are deliberately not copied into source.

