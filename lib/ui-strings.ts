// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.
//
// The site's to write and extend: the starter ships it empty.

/** Every string the site's code uses, in the primary language. */
const primary = {
  chooseFile: 'Choose file',
  changeFile: 'Change file',
  trySample: 'Try a sample',
  listeningVersion: 'Listening version',
  adjustRemix: 'Adjust remix',
  dropSong: 'Drop an MP3 or WAV here',
  addSong: 'Add a song',
  readingSong: 'Reading audio…',
  renderingSong: 'Rendering remix…',
  encodingSong: 'Encoding MP3…',
  unsupportedSong: 'Choose an MP3 or WAV recording.',
  unreadableSong: 'This recording could not be read. Try another MP3 or WAV.',
  failedRemix: 'The MP3 could not be exported. Your source is still available; try again.',
  original: 'Original',
  remix: 'Remix',
  playOriginal: 'Play original',
  pauseOriginal: 'Pause original',
  playRemix: 'Play remix',
  pauseRemix: 'Pause remix',
  seekOriginal: 'Seek original',
  seekRemix: 'Seek remix',
  originalLength: 'Original length: {seconds} s',
  remixLength: 'Remix length: {seconds} s',
  downloadMp3: 'Download MP3',
  downloadStarted: 'MP3 download started.',
  freeExportNote: 'Punch, Warm & Clear MP3 exports · Free · No sign-in',
  paidTools: 'Compare credits and plans',
  paidToolsNote: 'Plus includes premium-mode MP3 exports, monthly WAV exports and reusable settings.',
  comparePaidPlans: 'Compare plans',
  exportHint: 'Local processing · Free classic MP3s · Premium exports use credits or a plan',
  preset: 'Preset',
  punch: 'Punch',
  warm: 'Warm',
  clear: 'Clear',
  tempo: 'Tempo',
  dynamics: 'Dynamics',
  volume: 'Volume',
  liveHint: 'Press Play, then change any setting to hear it as you edit.',

  playbackFailed: 'Playback could not start. Try playing again.',
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {
};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}

export const supportUi = {
  email: 'Reply email', message: 'Message', send: 'Send message', sending: 'Sending…',
  sent: 'Your message was saved for the site owner.', failed: 'Could not send your message. Please try again.',
  back: 'Open AI Song Remixer', monthly: 'Monthly', yearly: 'Yearly', billingPeriod: 'Billing period',
  comingSoon: 'Coming soon', skip: 'Skip to content', menu: 'Menu',
} as const;

export const chromeUi = { skip: 'Skip to content', menu: 'Menu', primary: 'Main navigation' };
