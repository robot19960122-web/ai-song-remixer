# IndexNow

The public verification file is generated once and tracked alongside lib/indexnow-config.json. It is a domain verification token, not a payment or login secret. Production Worker serves it from static assets.

After deploying and verifying the exact pushed main revision:

    node scripts/submit-indexnow.mjs / /pricing /about
    node scripts/submit-indexnow.mjs --execute / /pricing /about

Default dry-run verifies the live key, source SHA, index/follow and self canonical for every selected URL. Only configured indexable routes are allowed; no private, preview, account or API URLs. Pass only the changed pages, not the entire site by default. Receipts are saved under docs/qa/indexnow, keyed by source revision; already received URL sets are skipped. Unknown/failed network outcomes remain in the receipt and need explicit review before retrying. HTTP200/202 is receipt, not indexing. This site-local entry point is used because this project has no existing shared registry release binding; it does not claim installation of the shared SQLite queue/CI scheduler.

Initial notification covers the three public pages whose indexability was restored: /, /pricing, /about. The release also preserves sandbox noindex.
