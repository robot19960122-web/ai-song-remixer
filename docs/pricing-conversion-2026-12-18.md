# Conversion, editing continuity and pricing — 2026-12-18

## Evidence and decision

GA4, production hostname only, Asia/Shanghai, December 11–17: 72 recorded users and 90 sessions; history may contain unmarked QA/self visits. Event users are coverage, not a sequenced or causal funnel.

| Feature | Events | Users | Interpretation |
| --- | ---: | ---: | --- |
| Audio import | 37 | 29 | Core tool intent exists; includes samples |
| First remix preview | 31 | 26 | Most import coverage reaches listening |
| Apply preset | 120 | 24 | Most frequent measured editing interaction |
| Compare versions | 22 | 18 | Stronger observed usage than clip/loop |
| Export start / success | 16 / 16 | 10 / 10 | No reported export failures; not proof of universal success |
| Select clip | 7 | 6 | Useful secondary workflow |
| Play clip once | 4 | 2 | Low observed use |
| Enable loop | 3 | 2 | Low observed use |
| Independent pricing page | 6 views | 3 | Homepage card exposure was not measured |

Individual presets, paid-feature demand and full/clip export distribution were not recoverable reliably from the old first-party aggregate events. No demand percentages were invented. Production Stripe had no paid subscriptions at catalog preparation; previous expired Checkout sessions could include test use. These samples do not establish optimal pricing or predict conversion uplift.

Competitor checks on December 18, primary sources:

- [Fadr](https://fadr.com/) offers Basic free and Plus $10/month or $100/year. Its paid offering includes broader stem tools and WAV exports. Our opportunity is a simpler local single-recording workflow, rather than claiming feature parity with stem generation/separation.
- [AudioMass](https://audiomass.co/) is a free browser audio editor. Basic effects alone have strong free alternatives; paid positioning needs specific workflow convenience.
- [Moises](https://moises.ai/) emphasizes musician practice, stem separation and free/paid tiers. Public pricing is behind login; no unverified competitor subscription amount was used. [Official introductory help](https://help.moises.ai/hc/en-us/articles/8472791352860-Welcome-to-Moises-Here-are-some-pointers-to-start-Web-Desktop) illustrates feature limits and upgraded controls.

## New offer matrix

All tiers retain free MP3 editing, five live modes, A/B comparison, clips, looping and fades. Guest MP3 editing stays available.

| Offer | Price | Versions | WAV allowance | Account-saved presets | Batch ZIP |
| --- | --- | ---: | --- | ---: | --- |
| Free | $0 | 2 | None | None | No |
| Single export | $4.99 once | Free controls | One WAV credit, full song or clip, no renewal | None | No |
| Plus | $5 first month for first-time subscribers, then $9.99/month; $99.90/year upfront | 6 named | 50/month | 20 | No |
| Studio | $14.99/month or $149.90/year upfront | 8 named | 150/month | 50 | Yes |

Annual subscriptions replenish WAV monthly, without rollover; intro applies only to monthly Plus. One-time credits remain until consumed and are separate from monthly allowance. Single does not grant subscription versions/presets/ZIP. A refunded/disputed payment can revoke unused credits or hold the account under the existing risk policy. WAV cannot recover quality lost in a source MP3.

The user specified single $4.99 and Plus $5/$9.99. Annual Plus is ten monthly renewals ($99.90), saving $19.98 against twelve $9.99 renewals. Studio's established prices remain. Larger subscription allowances support the measured comparison/reuse workflow; their demand remains an experiment.

Audio decoding/effects/encoding remain browser-local; no per-audio external inference/upload service was added. Service-side costs are existing static delivery/auth/D1 plus bounded payment and credit queries. Actual hosting invoices and merchant transaction fees were not supplied for this change: net margins are not asserted, and browser processing is not called zero total cost.

## Implementation

- Modes become full-width rows. Nightcore's detailed verification example is expandable, avoiding an oversized first card while retaining its instructions. Four desktop how-to cards collapse to two/one columns on narrower screens.
- Tool exposes contextual WAV/preset/version/batch upgrade links and a post-MP3 WAV option. Pricing card visibility is measured with IntersectionObserver, not treated as a page-view proxy. Single sits below subscription cards as a distinct one-time option.
- Native remix events now use the privacy-aware collector for first-party and GA reporting. `remix_source`, format/scope/preset/variant are allowlisted; GA forwarding renames task input source so it does not masquerade as acquisition source. QA flags and DNT/GPC behavior remain. Old data is not retroactively reclassified.
- New plan_view, upgrade_click and paid_feature_attempt signals; trusted login_start/success/error and server checkout_created/payment_success. Public event submissions cannot forge payment/login outcomes. Checkout creation is not described as opening Stripe's page or completing payment. Provider-side accounting events are distinct from anonymous browser analytics.
- OAuth retains the selected plan and resumes native checkout from pricing, removing the second Continue-to-Stripe page after login. Return/cancel remains retryable; no return URL grants single-export credits.
- Stripe test/live catalogs use distinct fixed-USD prices and a once-only $4.99 discount from $9.99 to $5. Adaptive currency presentation is disabled on newly created sessions. Existing prices/subscriptions are not repriced; an explicit legacy-price map permits old verified invoices to reconcile.
- Migration 0010 adds one-time purchase receipts and credit references. Verified signed provider notifications plus a Stripe session re-read check mode, customer ownership, currency, subtotal, price, quantity and payment status. Unique session/payment-intent keys prevent duplicate grants. SQL reservation/commit checks prevent over-consumption, cross-user use, stale reservations and revoked credits. Failed preparation releases the reservation. Monthly and one-time quotas remain distinct.
- Local draft: IndexedDB holds one recording and settings under a tab reference in sessionStorage, never a server upload. Draft metadata saves after changes. Internal navigation and checkout explicitly await the audio/draft write; a delayed-IndexedDB browser test covers immediate navigation after upload. Audio, independent settings, clip/fades/loop, active version and playhead restore paused. Restore window is seven days after last save; clearing browser data/removing the draft removes it. Saving recordings above 100 MiB or denied storage reports a limitation rather than claiming persistence. Privacy text documents this local storage.

## Validation and boundaries

13 Node tests passed, covering Google JWT/PKCE fixture callbacks and purchase restoration, signed Stripe receipts, credit ownership/concurrency/retry/expiry/revocation, monthly entitlements and collector protections. TypeScript and production-mode static build passed during development; final integrated-main build/live verification is recorded in release evidence.

Chromium desktop 1440×1000 and mobile 390×844 inspected. Actual WAV upload -> Warm/137% tempo/playhead -> Pricing -> Home preserved the file and values. Browser snapshots and detailed draft state are local QA artifacts. Candidate initial UI checks use stubbed read-only auth/config responses; sandbox payment checks below use real endpoints.

Real Stripe sandbox Checkout succeeded for $4.99; its signed notification granted one credit. Actual preview API reserve/release, reserve/commit/retry and overdraw rejection passed. Real sandbox Plus Checkout paid $5; Stripe confirms renewal unit amount $9.99/month and API grants Plus with 50 WAV, six versions and 20-preset limit. Test authentication uses a clearly named account/session fixture in the isolated preview D1, not a claimed human Google sign-in. Synthetic production purchases are prohibited by the existing QA guard; no live card was charged.

Human Google/FedCM authorization across supported browsers is not proven by signed fixture tests. Existing One Tap availability is not expanded by this release. Studio and yearly prices are provider-validated, with entitlement regressions, but not every plan/interval has a new browser payment in this run. GSC indexing, analytics vendor receipt and conversion uplift require later observations. No global GA settings, outbound mail, DNS or unrelated account migration was performed.
