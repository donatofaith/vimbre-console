# Support email activation

Current behavior: replies are emailed through the already approved Brevo worker and link to the customer conversation. Mail to support@vimbre.com still follows the existing Cloudflare forwarding rule. The new inbound endpoint is deployed but cannot accept requests without its secret/domain. No DNS or email route has been changed.

Prepare a separate receiving subdomain supportmail.vimbre.com in Cloudflare Email Routing. Do not replace the main domain MX records or break the existing personal-inbox forwarding. Add the subdomain's mail records using Cloudflare's guided setup.

Deploy email-worker with its pinned postal-mime dependency. Generate one random 32-byte hexadecimal secret locally and put the same value in the Worker's VIMBRE_SUPPORT_INBOUND_SECRET and the Supabase project's secret of that name. Set INBOUND_DOMAIN in the Worker and VIMBRE_SUPPORT_REPLY_DOMAIN in Supabase to supportmail.vimbre.com. Do not put secrets in source, screenshots, browser environment variables or chat.

Route support@supportmail.vimbre.com and reply+* at that subdomain to the Worker. Cloudflare rule support for wildcard local parts must be checked in the account; use the subdomain catch-all to the Worker if needed. Do not enable this on the whole vimbre.com domain. The intake accepts only the fixed support address or valid sender-bound reply address.

First inspect a controlled test message's receiver-added Authentication-Results to confirm the authserv-id is mx.cloudflare.net and the first result supplies dmarc=pass with header.from matching the parsed sender domain. The Worker deliberately fails closed otherwise. Never relax this to trust arbitrary sender-provided Authentication-Results headers. Verify the leading receiver header behavior in the real account before activation. Plain text, no attachments, up to 10000 characters and 256 KB raw message limit.

Use one active verified test customer. Send a new request to the subdomain support address, confirm it appears exactly once, reply from Console, reply to the token address and confirm the same ticket reopens. Replay the signed intake fixture, try a different sender with a copied token, expire its signature and confirm all refusals. Only then optionally forward the existing support@ address into this route while preserving a reviewed copy to the personal inbox. Do not claim this setup is live before that end-to-end test passes.
