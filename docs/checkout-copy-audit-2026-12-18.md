# Editor checkout and plan-copy audit — 2026-12-18

## Changes

- The editor has three optional purchase actions: one Single WAV export, one combined Plus workspace action, and Studio batch ZIP. Each uses the same purchase hook as pricing cards, saves the local draft, and either starts Google sign-in with the selected offer or requests Stripe Checkout directly. Buttons expose pending/error states and reset after a browser-back restoration.
- Removed the public seven-day uploaded-file remix-preview count. This was preview activity, not unique users, downloads, or payments, and offered little useful context beside prices. Underlying measurement remains available.
- Shared plan-contract helpers generate Stripe product features and per-Checkout entitlement/billing text. Test and live Stripe product descriptions and marketing features were updated for all five current offers. New sessions show the exact billing interval, renewal and introductory terms. Reopening an outdated open session replaces it with current copy; repeated opening of the refreshed session reuses it.
- Updated home, about, pricing, metadata, visible FAQ/FAQ JSON-LD, llms.txt and generated llms-full.txt. Clarified the one-time credit versus monthly subscription allowances, versions, saved presets, annual upfront billing and monthly quota reset. No invented ratings or customer counts were added.

## Current contract

| Offer | Price (USD) | Entitlements |
| --- | --- | --- |
| Free | $0 | Two live versions, five modes, live effects/clip controls and free full-song/clip MP3 downloads without sign-in |
| Single | $4.99 once | One WAV export credit, retained until used; no subscription, extra versions, saved presets or ZIP |
| Plus monthly | $5 first month for first-time subscribers, then $9.99/month | Six named versions, 50 WAV exports/month, 20 saved presets and all free features |
| Plus yearly | $99.90 upfront/year | Same Plus features; WAV allowance resets monthly; no first-month offer |
| Studio monthly/yearly | $14.99/month or $149.90 upfront/year | Eight named versions, 150 WAV exports/month, 50 saved presets, batch MP3/WAV ZIP and all free features |

Subscription WAV allowances do not roll over. Saved presets are a capacity limit. A single credit is spent after subscription allowance, when available. WAV does not restore detail lost in an MP3 source.

## Evidence and limits

- Node tests: 15 passed, including one-time Checkout mode and current-copy replacement/reuse. TypeScript: passed.
- Six controlled browser scenarios passed: three guest actions preserve the chosen offer in Google-start; three authenticated fixtures request the matching Stripe offer directly. Local authentication and Checkout navigation are mocked in these UI scenarios; they are not evidence of a human Google login.
- Stripe API confirmed persisted entitlement descriptions for ten test/live offers. Five new test-only Checkout pages were created and their custom text verified by API. Actual Stripe-rendered pages for Single, Plus monthly and Studio yearly showed entitlement text. No new payments were submitted in this task.
- Desktop and mobile checks reported no horizontal overflow. Static SEO audit: seven routes, 32 resources, zero errors. Homepage: 3,135 words and 48 primary-phrase occurrences (1.53% by the project's phrase-occurrences/word-count convention).
- Local transient evidence is under `/tmp/remix-entries-20261218`; private test Checkout URLs are deliberately excluded from Git.
- Production source SHA, Worker version and live verification are recorded in the release follow-up evidence after deployment.
