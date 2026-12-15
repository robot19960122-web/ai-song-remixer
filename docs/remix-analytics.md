# Remix analytics

## Anonymous visits

`site_visit` records the existing entrance rule used by the measurement kit: the document starts without a referrer on the same hostname and is not a reload, subject to the site's measurement policy. This includes direct entries and external referrals. An internal link, an in-app navigation or another component mount is not another visit. `page_view` is a different event: it measures pages shown, including pages within a visit. An anonymous visitor would need a cross-visit identifier; this metric is not a visitor count, and does not create such an identifier. Lost referrers can make an internal arrival look direct, as with the existing rule.

The Worker stamps the browser context before app scripts run. A visit uses one random event ID for the document's send and its retry. D1 enforces uniqueness using the existing primary key. The new fact contains no referrer, query string, session ID or order ID. It is written only to the first-party collector; GA4 and other vendor page views are not substitutes for it. Existing `page_view` records and historical totals are not rewritten or backfilled.

The repository's D1 report is `shipsite_daily_visits`: sum `visits` over the relevant UTC dates with `traffic = 'real'`. Query `traffic = 'qa'` separately in the relevant D1 binding. The time basis is server receipt. Any conversion query over `shipsite_events` must exclude rows with `json_extract(props, '$.probe') IS NOT NULL` and use production data only. Never add GA4 sessions, `page_view` counts, or legacy entrance counts to this new series for the same time window.

For manual live QA, start in a clean browser context at `/?shipsite_qa=1`, or send `x-shipsite-qa-visit` on document requests. Keep the marker in the same tab; if tab storage is unavailable, mark every document request before continuing. Preview and `navigator.webdriver` are also classified before tag initialization. Do not run unmarked live QA or exercise real checkout to test this report. Browser tagging here covers the site's event collector and AnalyticsTags; it is not evidence that payment-provider or server-side conversion reports are isolated.

The Shipsite conversion dashboard and vendor property settings are not in this repository. With read access, verify the dashboard's visit input, production binding, probe exclusion on both denominator and numerator, UTC window and cutover date; compare a marked synthetic visit in the QA slice against an unchanged real slice. Until those checks are available, visibility in the live dashboard is unverified.


## Checkout measurement

Report `checkout_click`, `checkout_login_required` and `checkout_error` separately from `shipsite_events`. These are first-party facts, not vendor events. Use `json_extract(props, '$.probe') IS NULL` and the production binding for real traffic; show QA separately. Do not add the legacy `cta_click` series to checkout clicks. The checkout click measures a purchase control press, not a successful request. Pricing manages its own click and JSON outcome, including browser transport errors. Checkout links (including the paywall) continue through a Worker confirmation and may then require Google sign-in. The confirmation form, OAuth return and automatic continuation are not purchase clicks. Do not count a direct endpoint request with no measured CTA as a purchase click.

The collector deduplicates by random checkout attempt, event name and real/QA slice. Retrying the same in-page plan or submitting the same confirmation again may produce at most one row for each outcome. The identifier is neither a login session nor a Stripe ID; no payment URL, query string, account data or Stripe identifier goes into event props. Logging a failed attempt does not imply it cannot subsequently succeed. These are stage observations, not mutually exclusive outcomes. Marked production QA is stopped before checkout creation; use deterministic fixtures for success and callback checks rather than live payment. Normal vendor tags, prices, refund terms and entitlements are unchanged.

**Payment page opened: unverified, not zero.** The hosted Stripe checkout in this repository has no correlated page-load signal. Do not emit or infer `checkout_page_opened` from clicks, session creation, returned URLs, redirects, returns, or callbacks used for billing state. The live conversion dashboard is outside the repository: show this stage as unknown/unavailable there until an appropriate signal exists.

## Stripe callback and entitlement evidence

- **Endpoint registration — unverified.** Repository code routes POST `/api/pay/webhook`; it does not establish that Stripe's live account has registered `https://ai-song-remixer.com/api/pay/webhook`. With read-only Stripe access, verify the enabled endpoint, account/mode and event selection against the repository branches, and inspect existing delivery history. Neither a configured secret name nor a fixture receipt proves live registration.
- **Signature and handling — repository evidence.** The handler verifies the bounded raw body with the endpoint signing secret and checks mode and the account when supplied. Paid invoice and paid checkout callbacks can sync a subscription; subscription lifecycle and failed invoice callbacks sync subscription state. Expired or asynchronously failed checkout clears its slot; refund, dispute and early fraud warnings can put the billing account on hold. The Stripe event ID receipt is written after handling and suppresses a subsequent delivery of the same ID. A receipt alone does not show that any entitlement changed: no-op and ignored events can also be acknowledged. Concurrent application is not an exactly-once guarantee; subscription updates use a revision guard.
- **Production entitlement delivery — unverified.** The code matches the subscription and billable customer to the account, checks the configured price and qualifying paid invoice period, then updates the billing-account row. `/api/pay/access` derives access from eligibility, paid-through time, risk hold and quota. To verify real delivery, correlate an existing Stripe delivery and invoice to the matching production billing row and a redacted access or entitlement-use record. No Stripe dashboard history, production D1 rows or access receipts were supplied. Local signed callbacks and synthetic access checks are not production delivery evidence. Do not generate a new charge to fill this gap.

The production editor sends these events to the existing Google Analytics 4 property. One import means one successfully decoded sample or file. The first preview, first choice and preview-to-export events fire once per import.

| Metric | Calculation |
| --- | --- |
| Import to first preview | Average event value in milliseconds for remix_first_preview. Timing starts at selection and ends when a remix starts playing. |
| Import to first export | Average event value in milliseconds for remix_version_chosen. The first initiated download after successful processing serves as the proxy for choosing a version. |
| Preview to export conversion | Count of remix_preview_to_export divided by remix_first_preview for the same window. The former fires on the first successful export after a preview. Its event value is the elapsed time in milliseconds. |
| Preset use | Count of remix_preset_applied by remix_preset, including saved presets. |
| Clip and comparison adoption | Divide each of remix_clip_selected, remix_loop_enabled and remix_compare_switch by remix_import. The comparison event fires on the first switch between A and B. |
| Export reliability | Compare remix_export_started, remix_export_success and remix_export_failed by format and scope. A closed tab can leave a start without an outcome. |
| Single-pass clip auditions | Count of remix_clip_play_once. Fires on each press of Play clip once. |
| Extra version use | Count remix_version_added by slot, from C through H. |
| Studio batch exports | Compare remix_batch_export_started, remix_batch_export_success and remix_batch_export_failed by format and scope. Event value is the number of selected versions. |

Register event-scoped custom dimensions in GA4 for remix_source, remix_variant, remix_preset, export_format and export_scope to break down results. Use Event name, Event count and Event value for the basic measures. A user can create multiple imports. These ratios measure imports and can be approximate when an edit crosses the reporting window. Keep QA activity out of conversion reports.

A download is counted when the browser is instructed to save a processed file. The event does not confirm that the file was kept or that the user was satisfied. Audio, filenames, account data and precise clip positions are excluded from these events.
