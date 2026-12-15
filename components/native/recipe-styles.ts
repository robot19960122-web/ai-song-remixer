export const recipeStyles = `
.site-footer{padding-block:32px}.site-footer-groups{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(140px,100%),1fr));gap:20px}.site-header,.site-footer{background:var(--surface);color:var(--text)}.site-header-row,.site-brand,.site-nav{display:flex;align-items:center}.site-header-row{min-height:64px;gap:24px}.site-brand{gap:8px;font-weight:700;text-decoration:none}.site-nav{margin-inline-start:auto;gap:20px}.site-header a,.site-footer a{color:inherit}.site-nav a,.site-footer a,.site-menu summary,.site-menu nav>a{display:flex;align-items:center;min-height:40px}.site-nav [aria-current],.site-menu [aria-current]{font-weight:700;text-decoration-thickness:2px}.site-menu{display:none;position:relative;margin-inline-start:auto}.site-menu summary{cursor:pointer}.site-menu nav{position:absolute;inset-inline-end:0;top:100%;width:min(18rem,80vw);padding:16px;z-index:25;background:var(--surface);border-radius:12px;box-shadow:0 8px 24px #080b13b0}.site-skip:not(:focus){position:absolute;clip-path:inset(50%)}.site-skip:focus{position:fixed;top:8px;left:8px;z-index:30;background:var(--surface);padding:12px}:focus-visible{outline:2px solid var(--accent);outline-offset:3px}@media(max-width:760px){.site-nav,.site-account{display:none}.site-menu{display:block}.site-header-row{gap:8px}}

:root {
  color-scheme: dark;
  --background: #10141b;
  --surface: #1a202a;
  --surface-alt: #151b25;
  --palette-raised: #20304a;
  --text: #edf3ff;
  --text-muted: #b3bfd1;
  --line: #414d62;
  --accent: #b1cbff;
  --on-accent: #111d32;
  --secondary: #222d3e;
  --radius: 12px;
  --font: Geist, system-ui, sans-serif;
  --mono: "IBM Plex Mono", monospace;
  --container: 1304px;
  --gutter: clamp(14px, 4vw, 32px);
  --space-section: clamp(36px, 6vw, 76px);
  --space-group: clamp(16px, 3vw, 26px);
  --space-related: 12px;
}
* { box-sizing: border-box }
body { margin: 0; background: var(--background); color: var(--text); font: 16px/1.6 var(--font); overflow-wrap: anywhere }
a { color: var(--accent); text-underline-offset: .18em }
h1, h2, h3 { margin: 0; line-height: 1.08; letter-spacing: -.04em; text-wrap: balance }
h1 { font-size: clamp(42px, 6.5vw, 92px); font-weight: 700; letter-spacing: -.055em }
h2 { font-size: clamp(26px, 3.2vw, 44px) }
h3 { font-size: clamp(19px, 2vw, 25px) }
p { text-wrap: pretty }
.lead { color: var(--text-muted); font-size: clamp(16px, 1.65vw, 21px); max-width: 68ch }
button, textarea, select, input:not([type=range]), .site-button {
  font: inherit; min-height: 44px; border: 1px solid var(--line); border-radius: 7px;
  padding: 8px 13px; background: var(--surface); color: var(--text);
}
button, summary { cursor: pointer }
button:disabled { cursor: default; opacity: .58 }
button:not(:disabled):hover, .site-button:hover { border-color: var(--accent) }
button[data-primary], .site-button, .remix-download {
  color: var(--on-accent); background: var(--accent); border: 1px solid var(--accent);
  font-weight: 700; text-decoration: none; border-radius: 7px;
}
.site-button { display: inline-flex; align-items: center }
.site-header, .site-footer { border-block-end: 1px solid var(--line); background: var(--background) }
.site-header { position: sticky; top: 0; z-index: 4 }
.site-footer { border-block-start: 1px solid var(--line) }

.home-stage { padding-block: clamp(28px, 5vw, 70px) clamp(35px, 6vw, 76px) }
.home-stage > .lead { margin: 12px 0 clamp(18px, 2.8vw, 34px) }
.home-stage ~ .ss-section { border-top: 1px solid var(--line); padding-block: var(--space-section) }
.home-stage ~ .ss-section:nth-of-type(even) { background: #131a24 }
.ss-section .ss-flow { max-width: 78ch }
.ss-section:has(:is(.ss-cards, .pricing-grid)) .ss-flow { max-width: none }
details { padding-block: 10px; border-bottom: 1px solid var(--line) }
.pricing-stage {
  padding-block: clamp(22px, 2.8vw, 34px) clamp(40px, 6vw, 72px);
  background: radial-gradient(ellipse at 50% 8%, #25365490, transparent 66%);
}
.pricing-intro { display: grid; gap: 8px; margin-block-end: clamp(14px, 2.2vw, 22px) }
.pricing-intro h1 { font-size: clamp(33px, 4.3vw, 62px) }
.pricing-intro .lead { margin: 0 }
.pricing-page #plans, .pricing-page #comparison, .home-stage ~ #plans { scroll-margin-top: 84px }
.pricing-plans { display: grid; gap: 16px; max-width: 100% }
.pricing-controls { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px 16px }
.pricing-controls > span, .pricing-plan-label { font: 500 .75rem/1.4 var(--mono); color: var(--text-muted) }
.billing-toggle { display: inline-flex; padding: 3px; gap: 2px; border: 1px solid var(--line); border-radius: 10px; background: var(--background) }
.billing-toggle button { min-width: 84px; min-height: 44px; padding: 5px 12px; border: 1px solid transparent; background: transparent; font-size: .9rem; font-weight: 600 }
.billing-toggle button[aria-pressed=true] { background: var(--secondary); border-color: #6986b5; color: var(--text) }
.pricing-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: clamp(12px, 1.8vw, 24px) }
.pricing-card {
  --plan-ink: #c4d1e8;
  --plan-glow: #60779830;
  position: relative; min-width: 0; display: flex; flex-direction: column;
  padding: clamp(16px, 2.3vw, 29px); border: 1px solid var(--line); border-radius: 14px;
  background: linear-gradient(145deg, var(--plan-glow), transparent 56%), var(--surface-alt);
}
.pricing-card[data-tier=plus] {
  --plan-ink: var(--accent); --plan-glow: #507bd557;
  border-color: #7f9fe1; box-shadow: inset 0 2px 0 #a6c0ff, 0 14px 32px #080d1970;
}
.pricing-card[data-tier=studio] { --plan-ink: #f5af9b; --plan-glow: #bb6b502c }
.pricing-card-top { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 5px 10px; margin-bottom: 10px }
.pricing-plan-icon { display: grid; place-items: center; width: 36px; height: 36px; border: 1px solid var(--line); border-radius: 8px; background: #101720b3; color: var(--plan-ink); font-size: 20px }
.pricing-plan-label { border: 1px solid var(--line); border-radius: 6px; padding: 3px 7px; color: var(--plan-ink); background: #101720b3 }
.pricing-card :is(h2, h3) { font-size: clamp(22px, 2.3vw, 31px) }
.pricing-summary { margin: 4px 0 0; color: var(--text-muted); font-size: .93rem; flex: 1 }
.pricing-quote { margin-block: 11px 13px }
.pricing-amount, .pricing-billing-note { margin: 0 }
.pricing-amount { color: var(--text-muted); font-size: .84rem; font-variant-numeric: tabular-nums }
.pricing-amount strong { color: var(--text); font-size: clamp(36px, 4vw, 55px); letter-spacing: -.06em; line-height: 1.13 }
.pricing-billing-note { margin-top: 3px; font-size: .82rem; color: var(--text-muted) }
.pricing-billing-note span { color: var(--plan-ink) }
.pricing-features { margin: 0 0 14px; padding: 12px 0 0; border-top: 1px solid var(--line); list-style: none; font-size: .91rem; display: grid; gap: 4px }
.pricing-features > li { display: flex; align-items: baseline; gap: 9px }
.pricing-features > li::before { content: ""; flex: 0 0 9px; height: 5px; border: solid var(--plan-ink); border-width: 0 0 2px 2px; transform: translateY(-2px) rotate(-45deg) }
.pricing-action :is(button, .site-button) { width: 100%; display: flex; justify-content: center; text-align: center; font-weight: 650 }
.pricing-action .site-button { background: var(--surface); border-color: var(--line); color: var(--text) }
.pricing-action .site-button:hover { border-color: var(--accent) }
.pricing-card[data-tier=plus] .pricing-action button { color: var(--on-accent); background: var(--accent); border-color: var(--accent) }
.pricing-card[data-tier=studio] .pricing-action button:hover:not(:disabled) { border-color: var(--plan-ink) }
.pricing-feedback { margin: 0; color: var(--accent); font-size: .88rem }
.pricing-feedback:empty { display: none }
.pricing-compare-link { justify-self: start; font-weight: 600 }
@media (max-width: 719px) {
  .pricing-grid { grid-template-columns: minmax(0, 1fr) }
  .pricing-card-top { margin-bottom: 7px }
  .pricing-card .pricing-quote { margin-block: 7px 9px }
  .pricing-card .pricing-features { padding-top: 8px; margin-bottom: 12px }
}
.remix-tool {
  width: 100%; border: 1px solid #465166; border-radius: var(--radius); padding: clamp(13px, 2.4vw, 30px);
  background: var(--surface); box-shadow: 0 12px 40px #080c1590; scroll-margin-top: 84px;
}
.remix-icon { display: inline-block; flex: none; width: 1.15em; height: 1.15em; fill: currentColor }
.remix-tool :is(button, .remix-download) { display: inline-flex; align-items: center; justify-content: center; gap: 9px; font-weight: 650 }
.remix-tool .remix-drop {
  display: grid; width: 100%; justify-items: center; align-content: center; gap: 9px;
  min-height: clamp(215px, 27vw, 345px); border: 1px dashed #7085ac; border-radius: 8px;
  background: #151d29; color: var(--text); padding: 22px; text-align: center; font-weight: 400;
}
.remix-drop-title { font-size: clamp(28px, 3.5vw, 48px); font-weight: 700; line-height: 1.08; letter-spacing: -.04em }
.remix-drop-hint { margin-bottom: 8px; color: var(--text-muted) }
.remix-drop-cta {
  display: inline-flex; align-items: center; justify-content: center; gap: 9px;
  min-height: 44px; padding: 8px 24px; border: 1px solid var(--accent); border-radius: 7px;
  background: var(--accent); color: var(--on-accent); font-weight: 650;
}
.remix-emblem { display: grid; place-items: center; width: 58px; height: 58px; border: 1px solid #435b85; border-radius: 10px; background: #23344f; color: var(--accent); font-size: 29px }
.remix-foot, .remix-file, .remix-deck-head, .remix-transport { display: flex; align-items: center; justify-content: space-between; gap: 12px }
.remix-foot { flex-wrap: wrap; padding-top: 12px }
.remix-foot p { display: flex; align-items: center; gap: 9px; color: var(--text-muted); font-size: .9rem; margin: 0 }
.remix-tool .remix-quiet { background: transparent; border-color: transparent; color: var(--accent); padding-inline: 9px }
.remix-tool .remix-quiet:hover { text-decoration: underline }
.remix-file { margin-bottom: 16px; flex-wrap: wrap }
.remix-file .remix-emblem { width: 44px; height: 44px; font-size: 22px; flex: none }
.remix-file > div { flex: 1; min-width: min(100%, 125px) }
.remix-file h2 { font-size: clamp(17px, 2.2vw, 25px) }
.remix-file p, .remix-clock { margin: 4px 0 0; color: var(--text-muted); font: 500 .82rem/1.4 var(--mono) }
.remix-deck { background: #111721; border: 1px solid #3d4b63; border-radius: 8px; padding: clamp(12px, 1.8vw, 24px) }
.remix-segments, .remix-presets { display: flex; flex-wrap: wrap; align-items: center; gap: 7px }
.remix-segments button[aria-pressed=true], .remix-tool .remix-play { background: var(--accent); border-color: var(--accent); color: var(--on-accent) }
.remix-waveform { display: block; width: 100%; height: clamp(70px, 10vw, 132px); margin-block: 9px; fill: #e18770 }
.remix-waveform .played { fill: var(--accent) }
.remix-tool .remix-play { width: 46px; min-height: 46px; border-radius: 50%; padding: 0; flex: none }
.remix-tool input[type=range] { width: 100%; min-width: 0; min-height: 34px; padding: 0; accent-color: var(--accent); cursor: pointer }
.remix-tool form, .remix-tool fieldset { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; min-width: 0 }
.remix-tool form { margin-top: 16px }
.remix-tool fieldset { border: 0; padding: 0; margin: 0 }
.remix-tool legend, .remix-adjust summary { font-weight: 700; font-size: .94rem; padding: 0; margin-bottom: 7px }
.remix-tool legend .remix-icon { margin-inline-end: 6px; vertical-align: middle }
.remix-presets label {
  display: inline-flex; align-items: center; gap: 7px; position: relative; padding: 8px 13px;
  background: var(--surface); border: 1px solid var(--line); min-height: 44px; border-radius: 6px; font-weight: 650; cursor: pointer;
}
.remix-presets { align-items: stretch }
.remix-preset-description { display: block; color: var(--text-muted); font-size: .78rem; line-height: 1.3; font-weight: 400 }
.remix-presets label:has(:disabled) { cursor: default; opacity: .58 }
.remix-presets label:has(:checked) { border-color: var(--accent); background: var(--palette-raised); color: var(--accent) }
.remix-presets label:has(:focus-visible) { outline: 2px solid var(--accent); outline-offset: 3px }
.remix-tool .remix-presets input { position: absolute; opacity: 0; width: 1px; height: 1px; min-height: 0; padding: 0 }
.remix-adjust { border-top: 1px solid var(--line) }
.remix-adjust summary { min-height: 32px }
.remix-adjust label { display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 10px; margin-top: 8px }
.remix-adjust output { font-family: var(--mono) }
.remix-adjust input { grid-column: 1 / -1 }
.remix-download { min-height: 46px; padding: 8px 13px }
.remix-progress p { margin-bottom: 4px }
.remix-progress progress { width: 100%; accent-color: var(--accent) }
.remix-error { border: 1px solid #e18770; border-radius: 8px; padding: 9px 13px }
.is-dragging :is(.remix-drop,.remix-deck) { outline: 3px solid var(--accent); outline-offset: 3px }
@media (max-width: 540px) {
  .site-header-row { min-height: 54px }
  .home-stage { padding-top: 24px }
  .remix-foot, .remix-file { gap: 5px 8px }
  .remix-foot p, .remix-file .remix-quiet { font-size: .82rem }
  .remix-file .remix-emblem { width: 36px; height: 36px }
  .remix-deck-head { gap: 6px }
  .remix-segments button { padding-inline: 10px }
}
.google-sign-in { width:min(410px,calc(100% - 32px)); margin:auto; padding:20px; border:1px solid var(--line); border-radius:12px; background:var(--surface); color:var(--text) }
.google-sign-in::backdrop { background:#060a12b8 }
.google-sign-in-head { display:flex; justify-content:space-between; align-items:center; gap:12px }
.google-sign-in-head h2 { font-size:1.35rem }
.google-sign-in-button { width:100%; margin-block:12px }
.google-sign-in [role=status]:empty { display:none }
@media(max-width:540px){
  .site-login[data-shipsite-account="signed-in"] > button { max-width: min(27vw,124px)!important }
}
@media(max-width:380px){ .site-login > button { padding-inline:8px!important } }

.home-jump-links { display: flex; flex-wrap: wrap; gap: 6px 22px; margin-top: 12px }
.home-jump-links a { min-height: 44px; display: inline-flex; align-items: center; gap: 7px; font-weight: 600 }
.home-jump-links a span { color: var(--text-muted) }
.home-stage ~ .home-editorial, .home-stage ~ .home-closing { scroll-margin-top: 64px }
.home-editorial .ss-flow { max-width: none }
.home-feature-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: clamp(12px, 1.7vw, 24px) }
.home-feature-grid > :is(article, li) {
  display: flex; flex-direction: column; align-items: flex-start; gap: 9px; padding: clamp(17px, 2vw, 27px);
  border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface);
}
.home-feature-grid p { margin: 0; color: var(--text-muted) }
.home-feature-icon { display: grid; place-items: center; width: 39px; height: 39px; border: 1px solid #51678e; border-radius: 9px; background: #222e42; color: var(--accent); font-size: 20px }
.home-steps { list-style: none; margin: 0; padding: 0; counter-reset: remix-step }
.home-steps > li { counter-increment: remix-step }
.home-steps > li::before {
  content: counter(remix-step, decimal-leading-zero); font: 500 1rem/1.4 var(--mono); display: grid;
  place-items: center; width: 39px; height: 39px; border-radius: 50%; background: #222e42; color: var(--accent);
}
.example-section .home-feature-grid > article:first-child .home-feature-icon { color: #ffbb9e; background: #332934; border-color: #795854 }
.example-section .home-feature-grid > article:nth-child(2) .home-feature-icon { color: #ffd296; background: #302a24; border-color: #6d5b47 }
.home-feature-grid .example-settings { font: 500 .78rem/1.5 var(--mono); margin-top: auto; padding-top: 5px }
.example-section button { display: inline-flex; align-items: center; justify-content: center; gap: 8px }
.example-transport {
  display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; padding: 12px; margin-top: 12px;
  border: 1px solid var(--line); border-radius: var(--radius); background: #121821;
}
.example-transport audio { width: min(340px, 100%); height: 42px }
.example-transport span { font-size: .9rem; color: var(--text-muted) }
.home-faq { max-width: 880px }
.home-faq details, .pricing-page #faq details { padding: 14px 0; }
.home-faq details p, .pricing-page #faq details p { margin: 7px 0 0; color: var(--text-muted) }
.home-stage ~ .home-closing { background: linear-gradient(115deg, #233753, #151b25 60%) }
.site-footer { padding-block: clamp(30px, 5vw, 62px) 0 }
.site-footer-groups { grid-template-columns: minmax(13rem, 1.6fr) repeat(3, minmax(0, 1fr)); gap: 24px }
.site-footer-brand > .site-brand { width: fit-content; color: var(--text); min-height: 40px }
.site-footer-brand p { margin: 8px 0 2px; color: var(--text-muted) }
.site-footer-brand small { color: var(--text-muted); font-family: var(--mono) }
.site-footer nav strong { display: block; padding-block: 8px }
.site-footer nav a { text-decoration: none; color: var(--text-muted); min-height: 36px }
.site-footer nav a:hover { color: var(--accent); text-decoration: underline }
.site-footer-bottom { border-top: 1px solid var(--line); margin-top: 25px; padding-block: 15px; display: flex; justify-content: space-between; gap: 8px 16px; flex-wrap: wrap; color: var(--text-muted) }
.contact-section h1, .account-page h1 { font-size: clamp(37px, 5vw, 66px) }
.contact-section .ss-body[data-aside] { align-items: start }
.support-form, .account-panel { display: grid; gap: 15px; min-width: 0; padding: clamp(17px, 2.4vw, 30px); border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface) }
.support-form h2, .account-panel h2 { font-size: clamp(23px, 2.5vw, 32px) }
.support-form p, .account-panel p { margin: 0; color: var(--text-muted) }
.support-form h2 + p { margin-top: 7px }
.support-form label { display: grid; gap: 6px; font-weight: 600 }
.support-form label input, .support-form label textarea { width: 100%; background: var(--background); resize: vertical }
.support-form button { justify-self: start }
.support-form [role=status]:empty { display: none }
.account-page { padding-block: clamp(27px, 5vw, 64px) }
.account-page-intro { margin-block-end: 20px }
.account-page-intro .lead { margin: 9px 0 0 }
.account-overview { display: grid; grid-template-columns: minmax(0, .9fr) minmax(0, 1.1fr); gap: 16px }
.account-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px }
.account-panel dl { margin: 0; display: grid; gap: 8px }
.account-panel dl div { display: grid; grid-template-columns: 8rem minmax(0, 1fr); gap: 6px 12px }
.account-panel :is(dt, time, small) { color: var(--text-muted) }
.account-panel dd { margin: 0; overflow-wrap: anywhere }
.account-history { margin-top: 16px }
.account-history-list { list-style: none; padding: 0; margin: 0 }
.account-history-list li { display: flex; flex-wrap: wrap; gap: 8px 20px; justify-content: space-between; align-items: center; padding-block: 10px; border-top: 1px solid var(--line) }
.account-history-list li > div { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 12px }
.account-empty { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px }
.activity-state { color: var(--accent); border: 1px solid var(--line); border-radius: 5px; padding: 3px 7px; font-size: .85rem }
.activity-state[data-status=failed], .activity-state[data-status=expired] { color: #ffb8a3 }
@media (max-width: 719px) {
  .home-feature-grid, .account-overview { grid-template-columns: minmax(0, 1fr) }
  .site-footer-groups { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px }
  .site-footer-brand { grid-column: 1/-1 }
}
@media (max-width: 420px) {
  .support-form button, .account-actions > *, .account-actions form button, .home-closing .site-button { width: 100%; justify-content: center }
  .account-panel dl div { grid-template-columns: minmax(0, 1fr); gap: 0 }
}

.remix-live-hint { margin: 8px 0 14px; color: var(--text-muted); font-size: .9rem }
.home-guide-copy { max-width: 78ch; display: grid; gap: 12px; color: var(--text-muted) }
.home-guide-copy p { margin: 0 }
@media (max-width: 540px) {
  .remix-download { width: 100%; justify-content: center }
}

.contact-section .ss-flow, .contact-section .ss-head { max-width: 700px }
.support-email {
  display: flex; gap: 15px; align-items: flex-start; padding: clamp(18px, 3vw, 30px);
  border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface);
}
.support-email h2 { font-size: clamp(22px, 2.6vw, 33px) }
.support-email p { margin: 6px 0 13px; color: var(--text-muted) }
.site-footer-bottom > a { min-height: 30px; color: var(--accent) }
@media (max-width: 420px) {
  .support-email { flex-direction: column }
  .support-email .site-button { width: 100%; justify-content: center }
}

.remix-foot-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 11px }
.remix-export-actions { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 14px 20px; margin-top: clamp(18px, 2vw, 25px) }
.remix-free-export { min-width: 0; padding-top: 2px }
.remix-free-export p, .remix-upgrade p { margin: 5px 0 0; color: var(--text-muted); font-size: .83rem }
.remix-free-export .remix-export-status { color: var(--accent) }
.remix-upgrade {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px 11px; max-width: 100%;
  padding: 9px 12px; border: 1px solid #465e86; border-radius: 9px; background: #1a273c;
}
.remix-upgrade-icon {
  display: inline-grid; flex: 0 0 35px; width: 35px; height: 35px; place-items: center;
  border: 1px solid #4c648e; border-radius: 7px; background: #111d30; color: var(--accent); font-size: 1.1rem;
}
.remix-upgrade strong { font-size: .94rem }
.remix-upgrade p { margin-top: 0 }
.remix-plan-link {
  display: inline-flex; min-height: 44px; align-items: center; justify-content: center; gap: 6px;
  padding: 6px 10px; border: 1px solid transparent; border-radius: 6px; font-size: .85rem; font-weight: 650;
}
.remix-upgrade .remix-plan-link { margin-inline-start: 4px; border-color: #55719f; background: #213452; text-decoration: none }
.remix-plan-link span { font-size: 1em; flex: none }
.site-menu summary { min-height: 44px }
.remix-adjust > summary { min-height: 44px; display: list-item; align-content: center }

:where(button, summary, .site-button, .remix-plan-link, .remix-presets label, .site-nav a, .site-menu nav a, [data-shipsite-account] a) {
  touch-action: manipulation;
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease, box-shadow 140ms ease, filter 140ms ease, translate 110ms ease;
}
:where(button[aria-pressed=true], button[aria-expanded=true], button[data-playing], .remix-presets label:has(:checked)) {
  box-shadow: inset 0 0 0 1px #7295d4;
}
.example-section button[aria-pressed=true] { background: var(--secondary); border-color: #7295d4; color: var(--accent) }
:where(details[open] > summary, .site-nav a[aria-current=page], .site-menu a[aria-current=page]) { color: var(--accent) }
@media (hover: hover) and (pointer: fine) {
  :where(button, summary, .site-button, .remix-plan-link, .remix-presets label, .site-nav a, .site-menu nav a, [data-shipsite-account] a):not(:disabled):hover {
    filter: brightness(1.14);
  }
  .remix-plan-link:hover, .remix-presets label:hover { border-color: var(--accent) }
  :where(summary, .site-nav a, .site-menu nav a, [data-shipsite-account] a):hover { text-decoration: underline }
}
:where(button, summary, .site-button, .remix-plan-link, .remix-presets label, .site-nav a, .site-menu nav a, [data-shipsite-account] a):not(:disabled):active {
  filter: brightness(.88); translate: 0 1px;
}
@media (prefers-reduced-motion: reduce) {
  :where(button, summary, .site-button, .remix-plan-link, .remix-presets label, .site-nav a, .site-menu nav a, [data-shipsite-account] a) { transition: none }
  :where(button, summary, .site-button, .remix-plan-link, .remix-presets label, .site-nav a, .site-menu nav a, [data-shipsite-account] a):not(:disabled):active { translate: none }
}
@media (max-width: 540px) {
  .remix-foot-actions { column-gap: 4px }
  .remix-export-actions > * { width: 100% }
  .remix-upgrade > div { flex: 1; min-width: 9rem }
  .remix-upgrade .remix-plan-link { margin-inline-start: 0; width: 100% }
}

.home-lead-mobile { display: none }
@media (max-width: 540px) {
  .home-lead-desktop { display: none }
  .home-lead-mobile { display: inline }
  .home-stage { padding-block-start: 13px }
  .home-stage h1 { font-size: clamp(30px, 8.3vw, 42px) }
  .home-stage > .lead { margin: 6px 0 12px; font-size: .9rem; line-height: 1.4 }
  .remix-file { flex-wrap: nowrap; margin-bottom: 7px }
  .remix-file > div { min-width: 0 }
  .remix-file h2 { overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
  .remix-file .remix-quiet { flex: none; padding-inline: 6px }
  .remix-deck { display: grid; grid-template-columns: 46px minmax(0, 1fr); grid-template-rows: auto 21px 27px; gap: 0 8px; padding: 8px; margin-bottom: 7px }
  .remix-deck-head { grid-column: 1 / -1; margin-bottom: 5px }
  .remix-deck > [role=alert] { grid-column: 1 / -1 }
  .remix-deck .remix-waveform { grid-area: 2 / 2; height: 21px; margin: 0 }
  .remix-deck .remix-transport { display: contents }
  .remix-deck .remix-play { grid-area: 2 / 1 / 4 / 2; align-self: center }
  .remix-deck .remix-transport input { grid-area: 3 / 2; min-height: 27px }
  .remix-live-hint { display: none }
  .remix-tool fieldset { gap: 5px }
  .remix-tool legend { margin-bottom: 4px }
  .remix-presets { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px }
  .remix-presets label { padding-inline: 5px; justify-content: center; gap: 4px; font-size: .85rem }
  .remix-adjust { margin: 0; padding-block: 0 4px }
  .remix-adjust > summary { margin-bottom: 0 }
  .remix-adjust[open] > summary { display: none }
  .remix-adjust label { grid-template-columns: 5.3rem minmax(0, 1fr) 2.6rem; align-items: center; gap: 6px; margin: 0; font-size: .83rem }
  .remix-adjust output { grid-area: 1 / 3; text-align: right }
  .remix-adjust input { grid-area: 1 / 2; min-height: 38px }
  .remix-export-actions { margin-top: 15px; gap: 7px }
  .remix-free-export { padding-top: 0 }
  .remix-free-note { display: none }
  .remix-upgrade { flex-wrap: nowrap; gap: 6px; padding: 2px 7px 2px 9px }
  .remix-upgrade-icon, .remix-upgrade p { display: none }
  .remix-upgrade > div { min-width: 0 }
  .remix-upgrade strong { display: block; font-size: .81rem; line-height: 1.25 }
  .remix-upgrade .remix-plan-link { width: auto; flex: none; padding-inline: 6px; font-size: .78rem }
}

@media (max-width: 360px) {
  .site-header-row .site-brand { gap: 6px; font-size: .81rem; white-space: nowrap }
  .site-header-row .site-menu summary { white-space: nowrap }
  .remix-deck-head .remix-segments { flex-wrap: nowrap }
  .remix-deck-head .remix-segments button { padding-inline: 7px }
  .remix-deck-head .remix-clock { font-size: .72rem; white-space: nowrap }
}
@media (max-width: 540px) and (max-height: 610px) {
  .home-stage { padding-block-start: 10px }
  .home-stage > .lead { margin-bottom: 9px }
  .remix-tool { padding-block: 9px }
  .remix-file { margin-bottom: 5px }
  .remix-deck { margin-bottom: 4px; padding-block: 7px }
  .remix-export-actions { margin-top: 12px }
}

.remix-waveform[data-selecting] { cursor: crosshair; touch-action: none }
.remix-waveform .remix-selection {
  fill: #516d9a55; stroke: var(--accent); stroke-width: 1px; vector-effect: non-scaling-stroke;
}
.remix-tool legend small { margin-inline-start: 9px; color: var(--text-muted); font-weight: 500 }
.remix-clip { border: 1px solid var(--line); border-radius: 8px; padding-inline: 12px }
.remix-clip summary { min-height: 44px; display: list-item; align-content: center; cursor: pointer; font-weight: 650 }
.remix-clip summary span { margin-inline-start: 6px; color: var(--accent); font: .8rem var(--mono) }
.remix-clip p { margin: 0 0 8px; color: var(--text-muted); font-size: .88rem }
.remix-clip-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 18px }
.remix-clip-fields label { display: grid; grid-template-columns: auto 1fr; gap: 0 6px; font-size: .85rem }
.remix-clip-fields input { grid-column: 1 / -1 }
.remix-clip-fields output { text-align: end; color: var(--text-muted); font-family: var(--mono) }
.remix-clip-actions, .remix-export-scope { display: flex; flex-wrap: wrap; gap: 6px }
.remix-clip-actions { padding-bottom: 10px }
.remix-export-scope { margin-bottom: 8px }
.remix-tool :is(.remix-clip-actions, .remix-export-scope) button[aria-pressed=true] {
  background: var(--accent); color: var(--on-accent); border-color: var(--accent);
}
.remix-segments button { white-space: nowrap }
.remix-segments button[data-version] { gap: .23em }
.remix-adjust-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 24px }
@media (max-width: 540px) {
  .remix-segments button[data-version] span { display: none }
  .remix-segments button[data-version] { min-width: 44px }
  .remix-presets { grid-template-columns: repeat(6, minmax(0, 1fr)) }
  .remix-presets label { grid-column: span 2; min-height: 44px; padding-block: 5px }
  .remix-presets label:nth-child(n+4) { grid-column: span 3 }
  .remix-presets label:nth-child(n+4) .remix-icon { display: none }
  .remix-clip summary { min-height: 39px; padding-block: 4px; font-size: .86rem }
  .remix-adjust:not([open]) summary { display: list-item }
  .remix-adjust-fields { column-gap: 14px }
  .remix-adjust[open] label { grid-template-columns: minmax(0, 1fr) auto; gap: 0 4px; padding-top: 2px }
  .remix-adjust[open] output { grid-area: 1 / 2 }
  .remix-adjust[open] input { grid-area: 2 / 1 / auto / -1; min-height: 31px }
  .remix-deck .remix-waveform[data-selecting] { height: 36px }
  .remix-deck:has(.remix-waveform[data-selecting]) { grid-template-rows: auto 36px 27px }
}

.remix-edit-panels { margin-top: 8px }
.remix-clip { padding-block: 0 }
@media (max-width: 540px) and (max-height: 610px) {
  .remix-edit-panels { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px }
  .remix-edit-panels:has(details[open]) { grid-template-columns: minmax(0, 1fr) }
  .remix-edit-panels .remix-adjust { border: 1px solid var(--line); border-radius: 8px; padding: 0 9px }
  .remix-edit-panels .remix-adjust[open] > summary { display: list-item }
  .remix-edit-panels details > summary { min-height: 42px; font-size: .84rem }
}

@media (max-width: 760px) {
  .site-header-row { position: relative }
  .site-menu { position: static }
  .site-menu nav { inset-block-start: 100%; width: min(18rem, 100%) }
  .site-login { flex: none; min-width: 0; margin-inline-start: 0!important }
  .site-login > button { max-width: 30vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
  .site-login > button:disabled { display: inline-block!important }
}

.remix-extra-versions { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--line) }
.remix-versions { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 8px }
.remix-versions-current { display: grid; min-width: 0; gap: 2px }
.remix-versions-current strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.remix-versions-current span, .remix-batch-footer > span { color: var(--text-muted); font-size: .84rem }
.remix-version-actions, .remix-tool .remix-rename { display: flex; flex-wrap: wrap; align-items: center; gap: 5px }
.remix-tool .remix-rename { margin: 0; min-width: 0; width: 100% }
.remix-rename input { flex: 1 1 9rem; min-width: 0 }
.remix-visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%) }
.remix-batch { border: 1px solid var(--line); border-radius: 8px; margin-top: 12px; padding: 0 12px }
.remix-batch summary { min-height: 44px; align-content: center; font-weight: 650 }
.remix-batch summary .remix-icon { vertical-align: middle; margin-inline: 4px }
.remix-batch fieldset { margin-bottom: 8px }
.remix-batch-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr)); gap: 6px }
.remix-batch-options label {
  display: grid; grid-template-columns: auto auto minmax(0, 1fr); align-items: center;
  gap: 7px; border: 1px solid var(--line); border-radius: 6px; padding-inline: 8px;
  min-height: 44px; cursor: pointer;
}
.remix-batch-options label:has(:checked) { border-color: var(--accent); background: var(--palette-raised) }
.remix-batch-options input { accent-color: var(--accent); margin: 0; width: 1rem; height: 1rem }
.remix-batch-options span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.remix-batch-footer { display: flex; flex-wrap: wrap; align-items: center; gap: 9px }
.remix-batch-footer select { min-height: 44px }
.remix-batch-footer button { margin-inline-start: auto }
.remix-batch > p:empty { display: none }
@media (max-width: 540px) {
  .remix-deck:has(.remix-extra-versions) { grid-template-rows: auto 21px 27px auto }
  .remix-extra-versions { grid-column: 1 / -1 }
  .remix-deck:has(.remix-extra-versions):has(.remix-waveform[data-selecting]) { grid-template-rows: auto 36px 27px auto }
  .remix-extra-versions { grid-row: 4; gap: 5px }
  .remix-batch-footer button { margin-inline-start: 0 }
}

.pricing-card .pricing-includes { color: var(--plan-ink); font-weight: 650; margin: 0 0 6px; font-size: .85rem }
.home-mode-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr)) }
.home-mode-grid article[id] { scroll-margin-top: 80px }
`;
