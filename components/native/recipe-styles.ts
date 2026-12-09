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
.site-brand img { filter: brightness(2) }
.home-stage { padding-block: clamp(28px, 5vw, 70px) clamp(35px, 6vw, 76px) }
.home-stage > .lead { margin: 12px 0 clamp(18px, 2.8vw, 34px) }
.home-stage ~ .ss-section { border-top: 1px solid var(--line); padding-block: var(--space-section) }
.home-stage ~ .ss-section:nth-of-type(even) { background: #131a24 }
.ss-section .ss-flow { max-width: 78ch }
.ss-section:has(.ss-cards) .ss-flow { max-width: none }
details { padding-block: 10px; border-bottom: 1px solid var(--line) }
.pricing-card { display: flex; flex-direction: column; align-items: flex-start; padding: clamp(16px, 2.5vw, 28px); border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface) }
.pricing-card[data-recommended] { border-color: var(--accent); background: var(--secondary) }
.billing-toggle { display: flex; gap: 8px }
.billing-toggle button[aria-pressed=true] { background: var(--accent); color: var(--on-accent) }
.remix-tool {
  width: 100%; border: 1px solid #465166; border-radius: var(--radius); padding: clamp(13px, 2.4vw, 30px);
  background: var(--surface); box-shadow: 0 12px 40px #080c1590; scroll-margin-top: 84px;
}
.remix-icon { display: inline-block; flex: none; width: 1.15em; height: 1.15em; fill: currentColor }
.remix-tool :is(button, .remix-download) { display: inline-flex; align-items: center; justify-content: center; gap: 9px; font-weight: 650 }
.remix-drop {
  display: grid; justify-items: center; align-content: center; gap: 9px; min-height: clamp(215px, 27vw, 345px);
  border: 1px dashed #7085ac; border-radius: 8px; background: #151d29; padding: 22px; text-align: center;
}
.remix-drop h2 { font-size: clamp(28px, 3.5vw, 48px) }
.remix-drop p { margin: 0 0 8px; color: var(--text-muted) }
.remix-drop button { padding-inline: 24px }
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
`;
