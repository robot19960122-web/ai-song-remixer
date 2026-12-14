# SEO / GEO review — 2026-12-14

Scope: all seven authored routes, browser-rendered homepage/pricing/about, and public discovery/brand resources. Baseline production main: `8dd3e18e2ac8d35dc3cf33a70753ab68e9599fe8` (Worker `ffda7d99-4c60-494c-b3e4-6fa53444f0c3`). Rules reviewed: shared standards v1.6.0, SEO-001, IDENTITY-001 and RELEASE-001. No project adoption file existed in the release checkout. No account/payment schema migration is part of this change.

## Confirmed problems and changes

- Production HTML contained no JSON-LD, although PageRenderer computed a graph. Restore one safely serialized graph per page; preserve visible FAQ as the source of answers. Add stable page IDs, brand publisher, language and accurate content dates. Keep WebApplication for the tool, AboutPage/ContactPage for identity/support, WebPage for pricing/legal and breadcrumbs on interiors. No fabricated reviews/ratings, Product offers, physical shipping or legal identity.
- Apple touch icon and manifest PNGs were absent from tracked source, and the configured `/brand/share-card.png` was missing. Generate branded resources deterministically before every build; share card is 1200×630, Apple icon 180×180, manifest icons 192×192/512×512. Existing logo identity is preserved. Verify generated image bytes and actual page references.
- Refresh homepage/pricing/about titles and descriptions; explain the free guest workflow, mode effects, browser processing, remix/mashup/generation differences, and paid workflow choices. Preserve short mobile hero copy and full-width tool. About is now a substantive, indexable product explanation, linked from the homepage/footer and listed in sitemap/llms.
- Keep Contact, Privacy, Terms and Account noindex. They remain publicly linked where needed; Account HTML contains a guest skeleton, not private account data. Existing authenticated API authorization is unchanged.
- Correct two trailing-slash links in pricing cards. Retain existing canonical/redirect policy. Align legal route lastmod with existing December 11 content dates rather than inventing new legal revisions.
- Keep all five modes in llms.txt; add visible product-scope/free-access summaries. Make Markdown links in both discovery files absolute. Public pricing explanations may link to sign-in/account; private account content is excluded.
- Restore the previously owner-requested Ahrefs script through the existing production-only analytics loader, excluding Account; keep the Yandex verification meta tag. No analytics IDs or payment settings were changed.

## Page matrix

| Route | Search intent | Index policy | Schema |
| --- | --- | --- | --- |
| `/` | Free online song remix, Nightcore, Slowed + Reverb | index | WebApplication, WebPage, FAQPage, Organization, WebSite |
| `/pricing` | Free / Plus / Studio features and billing | index | WebPage, FAQPage, BreadcrumbList |
| `/about` | Product purpose, processing method and limitations | index | AboutPage, BreadcrumbList |
| `/contact` | Product/billing/privacy support | noindex | ContactPage, BreadcrumbList |
| `/privacy` | Audio, account, payment and analytics data policy | noindex | WebPage, BreadcrumbList |
| `/terms` | Audio permissions and service terms | noindex | WebPage, BreadcrumbList |
| `/account` | Private profile, plan and activity | noindex | WebPage, BreadcrumbList |

Full metadata and source-output checks: [machine-readable report](qa/seo-geo-2026-12-14.json). Run `python3 scripts/audit-seo.py dist --output /tmp/seo-local.json`; the same auditor accepts an HTTPS origin for release verification.

## Candidate validation

- Production-mode Next static build and postbuild CSP generation passed; TypeScript passed; all three existing auth/entitlement tests passed.
- All seven exported pages and 32 unique page/discovery/assets targets passed the audit: status, unique metadata, H1, canonical, index policy, OG/Twitter, JSON-LD parse/types, FAQ source/body parity, internal resources, sitemap membership and llms scope.
- Homepage main content has 2,755 words and 45 complete `AI Song Remixer` occurrences (1.63%, phrase occurrences / main-content words). This owner-requested measurement is not a ranking promise. The count includes rendered tool/pricing UI and excludes header/footer/scripts/styles.
- Chromium screenshots: homepage 390×844 and 1360×1000, pricing 390×844, about 1360×1000. One schema block each and no horizontal overflow. Third-party analytics requests blocked. Static-only preview cannot validate Worker login endpoints; no real login/payment or production data writes were attempted.

## Evidence boundaries and follow-up

Live release status must be recorded separately against the exact remote main SHA and Worker version. GSC/Bing property access, Rich Results Test UI, actual Googlebot/AI crawler passage through WAF, indexing/ranking and AI citations are not established by HTML checks. Do not claim that a WebApplication without genuine reviews qualifies for Google's app rich result, or that FAQ markup guarantees a rich result.

llms.txt is an optional navigation aid, not a requirement or ranking mechanism for Google generative search. Official guidance: [Google AI optimization](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide), [software application structured data](https://developers.google.com/search/docs/appearance/structured-data/software-app).

Shared registry lookup did not find this domain; no registry entry was created. Existing support@ai-song-remixer.com contact identity was preserved; mailbox delivery, LinkOpsKit synchronization and third-party analytics receipt were not reverified in this SEO change. Search notifications must be version-bound and report accepted receipts separately from indexing.
