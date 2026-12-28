import { absoluteSiteUrl, siteConfig } from "../../lib/site-config";
import {checkoutChoices,checkoutSummary,showSingleExport} from "../../lib/remix-plans.mjs";
import { loadPageContent } from "../../lib/content-loader";

export const dynamic = "force-static";

// llms.txt (https://llmstxt.org): an optional compact Markdown map of indexable pages. Same source of truth and same route
// filter as sitemap.ts — the route contract plus the frozen copy — so what an
// answer engine reads is exactly what the site already says about itself, on
// the same origin the sitemap advertises. Deliberately primary-language only:
// locale pages are translations of these same pages, and hreflang (not this
// map) is how engines pick the language variant.
function inline(text: string): string {
  return text.replace(/\s+/g, " ").trim().replace(/\]\((\/[^)]+)\)/g, (_, path: string) => `](${absoluteSiteUrl(path)})`);
}

export async function GET(): Promise<Response> {
  const routes = siteConfig.routes.filter((route) => route.index !== false);
  const indexedPages = await Promise.all(routes.map(async (route) => ({
    route,
    content: await loadPageContent(route.contentKey, route),
  })));
  const pages = indexedPages.map(({route, content}) => {
    const title = inline(content.title || route.title || content.h1);
    // Mirrors the meta-description precedence in PageRenderer, so the answer
    // engine sees the same one-liner a search snippet would.
    const description = inline(content.description || route.description || content.heroText || content.h1).slice(0, 300);
    return `- [${title}](${absoluteSiteUrl(route.path)})${description ? `: ${description}` : ""}`;
  });
  const home = indexedPages.find(({route}) => route.path === "/");
  const remixModes = home?.content.sections.find(section => section.id === "remix-modes");
  const zh = (siteConfig.language || "").toLowerCase().startsWith("zh");
  const body = [
    `# ${inline(siteConfig.brandName)}`,
    "Workflow: import MP3 or WAV, press Play, adjust live effects, then export a full song or clip. Nightcore raises speed and pitch; Slowed + Reverb slows playback and adds space. All modes can be adjusted and previewed free. Punch, Warm and Clear MP3 exports are free; Try one premium MP3 clip of up to 20 seconds per browser with local storage. Full Nightcore and Slowed + Reverb MP3 exports use a purchased credit or an active subscription. WAV uses a monthly allowance or a purchased credit. Plus is the recommended subscription and adds reusable settings and more independent versions; Studio adds ZIP exports of multiple versions and MP3 processing across files. The editor applies effects to existing recordings. It does not generate new songs or separate stems.",
    "",
    `> ${inline(siteConfig.description)}`,
    "",
    zh ? "## 页面" : "## Pages",
    "",
    ...pages,
    "",
    ...(remixModes?.items?.length ? [
      `## ${inline(remixModes.title)}`,
      "",
      ...remixModes.items.map(item =>
        `- [${inline(item.title)}](${absoluteSiteUrl(`/#${item.id ?? remixModes.id}`)}): ${inline(item.body)}`),
      "",
    ] : []),
    "## Plans and billing",
    "",
    ...Object.keys(checkoutChoices).filter(choice=>choice!=='single'||showSingleExport).map(choice => `- ${choice}: ${checkoutSummary(choice,choice==='plus_month')}`),
    "",
    "## Product scope and free access",
    "",
    ...((home?.content.sections ?? []).filter(section => ["remix-definition", "free-remixing"].includes(section.id))
      .map(section => `${inline(section.title)}: ${inline(section.body)}`)),
    "",
    zh ? "## 可选" : "## Optional",
    "",
    `- [${zh ? "可索引页面正文" : "Full text of indexable pages"}](${absoluteSiteUrl("/llms-full.txt")})`,
    "",
  ].join("\n");
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
