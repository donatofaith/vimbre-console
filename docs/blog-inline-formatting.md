# Blog paragraph formatting

The Console editor inserts **bold**, *italic*, ++underline++, and [link text](https://example.com) syntax into existing paragraph strings. The preview renders these marks safely. Existing plain paragraphs need no migration.

The public blog renderer in donatofaith/vimbre PR #86 uses the same syntax in its React page and server HTML. Publish that renderer to the site's production branch before merging Console PR #18 to main, so formatted paragraphs never appear as raw marks. Both renderers reject credential-bearing links and escape other text. No existing article content is rewritten.

The Console review deployment's exact origin is allowed in the hosted console-api function version 29. This was a narrow live configuration change for the preview and should be removed when the review address is no longer needed. Repository source still requires reconciliation with the hosted function's historical exact-origin entries; do not replace the hosted function from an older source snapshot.

## Rich-text font sizing

The structured `@vimbre-rich-v1:` document format also supports selected-text font sizes from 12px to 32px. The Console editor serializes these as bounded `span` nodes; the public site's server-rendered and React article views must apply the same allowlisted size. Existing paragraphs and documents without a size remain unchanged. Do not accept arbitrary CSS or style strings from stored article data.
