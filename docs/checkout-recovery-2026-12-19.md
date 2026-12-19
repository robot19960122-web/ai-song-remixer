# Checkout recovery and measurement — 2026-12-19

Prices and entitlement rules remain unchanged. The editor now explains one-off WAV, Plus reusable settings/versions, and Studio ZIP export at the action, including the actual monthly WAV allowance and the WAV quality limitation.

Consumed/expired OAuth callbacks remain unable to exchange a code or authenticate an identity. An already authenticated visitor returns to pricing with a recovery message. A signed-out visitor gets an accessible noindex recovery page, a new Google sign-in action, plan review and editor links. Retry uses only allowlisted billing choices. Returning here never automatically purchases a plan. Local remix draft behavior is unchanged.

The native purchase hook explicitly initializes the existing measurement-permission function; it continues to honor the site's aggregate/consent mode and DNT/GPC. Checkout attempts remain ephemeral purchase references, not cross-visit person identifiers. Server login success and Checkout creation include that reference when it is available. Browser `checkout_redirect` is deduplicated by attempt and sent with a bounded wait before navigation. It means navigation attempted, not a loaded Stripe page. Server-only `checkout_return` records an authenticated, ownership-verified Stripe return and its provider status, not assumed payment success. Public submissions cannot forge return/payment/login events. Existing verified Stripe payment/webhook accounting remains authoritative.

The Stripe interaction reporting table must be refreshed beyond a Checkout's creation time before classifying page initialization or confirmation. No page-load assertion is synthesized from our redirect event. Historical anonymous journeys remain unclassified; no backfill or customer email outreach occurred.

Validation: Node tests cover expired callback recovery, already-signed-in callback replay, existing PKCE/JWT checks, deduplicated redirect reports and forged-return rejection, plus billing/entitlement regressions. TypeScript and production static build are required before release. Desktop/mobile editor and three-plan guest/authenticated UI paths are verified with isolated fixtures; real human Google login and a new card payment are not claimed. The release receipt is saved separately after production verification.

SEO/GEO consistency: prices, quotas, public plan FAQs and llms remain accurate; new UI benefit descriptions use the shared plan contract. Recovery is noindex and excluded from the sitemap. IndexNow applies only to the changed public home page, subject to verified site key availability.

Production verification found the compiled stringified bootstrap referenced Wrangler/esbuild `__name`, absent from the document context. A bootstrap-local identity helper now makes the emitted function self-contained; live event receipts are required before closing this defect.
