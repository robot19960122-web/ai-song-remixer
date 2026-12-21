# Premium mode export gate

Owner-approved rule: Nightcore and Slowed + Reverb are freely adjustable/previewable; exporting the current selected version as MP3 requires active Plus or Studio. Punch/Warm/Clear MP3 remains free. Merely having tried a premium mode does not gate a later classic-mode export. No account or payment is required for preview.

The MP3 action checks fresh server-returned access before preparing a premium-mode MP3. Failed access checks show a retry error, rather than guessing success or treating transport failure as lack of payment. The export policy is shared with the primary WAV action. WAV uses existing reserve/commit/release behavior and any valid allowance, including prior one-time credits. Active subscribers with no remaining WAV see an allowance explanation and subscription management, not a second subscription purchase.

The native accessible dialog explains the requested mode/format, lists Plus first with visible introductory eligibility and renewal price, offers Studio, and uses the existing draft-flush/Google/Stripe checkout flow. Native modal focus containment, Escape, backdrop and Continue editing preserve the current edit. The former one-time offer remains hidden. No Stripe price or amount is changed.

Primary MP3 and WAV actions share the download area; the old secondary WAV button is removed. Client-local audio processing remains in the browser. Account/credit checks remain server-authenticated; this UI gate is not represented as DRM for client-side processing.

Updated home, pricing, about, UI strings, plan features, FAQ/JSON-LD and llms to distinguish free preview/classic MP3 from premium-mode MP3 and WAV exports. Subscription MP3 exports do not consume WAV allowance. Existing checkout session summaries use the shared contract. No new card charge or real human Google sign-in is claimed.

Validation: 19 Node tests pass, including classic/premium/current-mode selection, subscription access and retained one-time WAV allowance; TypeScript and static SEO audit. Controlled Chromium scenarios cover free preview, Nightcore paywall and dismissal, switching back to classic, WAV paywall plus Google intent, signed-in Slowed+Reverb to Studio Checkout, paid premium MP3/WAV, legacy WAV credit and exhausted subscription quota. Provider endpoints and authentication are fixtures for these local flows. Desktop/mobile dialog layouts are visually inspected. Exact pushed main, live UI/robots and IndexNow receipt are verified after release.
