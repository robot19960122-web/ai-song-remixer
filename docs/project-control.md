# Creator release · 2026-12-28

Owner scope covers the original/fast/slow workflow, six operational English tools, local reusable settings, Studio batches, an introductory premium clip and USD 4.99 / 6.99 nonrenewing purchases. No card entry or real payment. Main at integration was d27dbfc9, Worker 6e4f42bc (ddd08e3f). Main also carries the prior checkout measurement work. Deploy after both 0011 and 0012 have been checked and applied to the existing production database.

## Product rules

- Classic MP3 remains free. One premium trial clip per browser storage, capped at 20 seconds of audio before MP3 padding. The local marker can be cleared. This is a sampling incentive, not a server identity check.
- Single Song gives one export credit. Creator Pack gives three across songs. One premium MP3 or one WAV consumes one credit. Full or selected range. No automatic renewal. Active subscriptions include premium MP3. WAV uses subscription allowance before paid credits. Template history stays in this browser. No model receives source audio.
- The Stripe catalog is server-defined. New one-time orders use inline USD prices. Webhook validation checks local attempt, amount, line, account and payment status. Existing single WAV credits remain usable. Do not roll back to a pre-pack handler while a new paid checkout is outstanding. Disable new sales and reconcile any pending receipts before a billing rollback. Preserve additive schema and purchase records.

## Review

- Each public tool has a different initial edit, the shared full editor, three playable examples, steps, use cases, benefits, pricing, ten questions, contextual links, CTA, canonical and schema. See lib/creator-guides.ts and scripts/audit-seo.py. The sitemap and both llms endpoints derive from the route list. No fabricated music generation or stem extraction.
- Candidate build, 13 authored pages and 45 resources checked, including private robots. 33 tests passed. Chrome local Worker exercised six MP3 outputs, free trial consumption, credit reserve/commit and six purchase choices. Local Google Identity Services fixture verified prompt plus session handling on the home, pricing, about, account and six tool pages. Mocked provider checks do not demonstrate real login, checkout, payment or fulfillment. See docs/qa/creator-workflow-2026-12-28.md for output analysis.
- Release closeout is recorded separately against the pushed SHA. Recheck the production Worker and redirect paths, all public pages, hosted checkout and return behavior, sitemap and IndexNow receipt. Search visibility, sales, repeat use and renewal require follow-up measurement.
