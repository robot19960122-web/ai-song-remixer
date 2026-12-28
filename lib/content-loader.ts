// Build-time content loader — the SERVER-ONLY half of the content data plane.
//
// `next build` with output: "export" renders every page in Node, so reading
// the frozen copy documents off disk is legal here and only here. It lives in
// its own module so ./content can stay client-safe: a "use client" component
// that imports a type or `resolveHref` from ./content must not drag "fs" into
// the browser bundle with it.
//
// Import this module from Server Components only (app/**/page.tsx,
// app/llms.txt/route.ts). Authored route components never call it — the page
// they render inside receives the parsed `content` as a prop.
import { promises as fs } from "fs";
import path from "path";
import type { Route } from "./site-config";
import { normalizeRoutePath } from "./site-config";
import { contentFromRoute, sanitizePageContent, type PageContent } from "./content";

export async function loadPageContent(key: string, route?: Route): Promise<PageContent> {
  if (route?.routeArchetype === 'tool') {
    const {guides}=await import('./creator-guides');
    const page=guides.find(g=>g.slug===key);
    if(!page || page.keyword!==route.navLabel)throw new Error('Missing or mismatched guide: '+key);
    const url='https://ai-song-remixer.com'+route.canonical;
    return {
      title:page.title,description:page.description,h1:page.keyword,heroText:page.intro,ctas:[],
      sections:[...page.sections.map(s=>({...s,body:''})),{id:'plans',title:page.keyword+' export options',body:page.plansIntro},{id:'create',title:'Try the '+page.keyword,body:page.closing}],
      faq:page.faq,
      schema:{'@context':'https://schema.org','@type':'WebApplication','@id':url+'#editor',
        name:page.keyword,description:page.description,url,applicationCategory:'MultimediaApplication',
        operatingSystem:'Web browser',publisher:{'@id':'https://ai-song-remixer.com/#organization'},
        offers:{'@type':'Offer',price:'0',priceCurrency:'USD',name:'Free editing and previews',url}}
    };
  }
  const candidates = [key, normalizeRoutePath(route?.path ?? "/").slice(1) || "home"];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const raw = await fs.readFile(path.join(process.cwd(), "content", `${candidate}.json`), "utf-8");
      const parsed = JSON.parse(raw) as PageContent;
      if (parsed && typeof parsed.h1 === "string") return sanitizePageContent(parsed);
    } catch {
      continue;
    }
  }
  return contentFromRoute(route);
}
