"use client";

import { useEffect } from "react";
import { siteConfig } from "../lib/site-config";

import { mayReport } from "../lib/shipsite-events";
import { reportSiteVisit } from "../backend/site-events.mjs";

type Clarity = ((...args: unknown[]) => void) & { q?: IArguments[] };
type AnalyticsWindow = Window & {
  __shipsiteVisitContext?: { probe: boolean };
  dataLayer?: (IArguments | { "gtm.start": number; event: "gtm.js" })[];
  gtag?: (...args: unknown[]) => void;
  clarity?: Clarity;
};

export default function AnalyticsTags() {
  useEffect(() => {
    const analytics = window as AnalyticsWindow;
    const reportEntrance = () => { void reportSiteVisit(analytics, mayReport); };
    const afterConsent = () => queueMicrotask(reportEntrance);
    reportEntrance();
    window.addEventListener("shipsite:analytics-consent", afterConsent);
    const cleanup = () => window.removeEventListener("shipsite:analytics-consent", afterConsent);

    // No vendor tags or queued remix replay on QA, preview, or an unclassified document.
    if (analytics.__shipsiteVisitContext?.probe !== false || process.env.NEXT_PUBLIC_BUILD_ENV !== "production" || location.pathname === "/account") return cleanup;
    const tags = siteConfig.analyticsTags;
    if (!tags) return cleanup;

    function load(id: string, src: string, bootstrap?: () => void, attributes?: Record<string, string>) {
      if (document.getElementById(id)) return;
      bootstrap?.();
      const script = document.createElement("script");
      script.id = id;
      script.src = src;
      script.async = true;
      for (const [name, value] of Object.entries(attributes ?? {})) {
        script.setAttribute(name, value);
      }
      document.head.appendChild(script);
    }

    const { ga4, clarity, gtm, cloudflare, plausible } = tags;
    load("analytics-ahrefs", "https://analytics.ahrefs.com/analytics.js", undefined, { "data-key": "QiiLdkRQwTqDXlq7q0y4YQ" });
    if (ga4) {
      load("analytics-ga4", `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4)}`, () => {
        const dataLayer = (analytics.dataLayer ||= []);
        analytics.gtag = function () {
          // Tool input provenance is not the traffic-acquisition source.
          if(arguments[0]==='event' && /^(remix_|task_)/.test(String(arguments[1])) && arguments[2] && typeof arguments[2]==='object') {
            const data={...arguments[2]};
            if(data.source==='file'||data.source==='sample'||data.source==='upload'||data.source==='example') {data.remix_source=data.source;delete data.source;}
            arguments[2]=data;
          }
          dataLayer.push(arguments);
        };
        analytics.gtag("js", new Date());
        analytics.gtag("config", ga4);
      });
    }
    if (clarity) {
      load("analytics-clarity", `https://www.clarity.ms/tag/${encodeURIComponent(clarity)}`, () => {
        const queue: Clarity = function () { (queue.q ||= []).push(arguments); };
        analytics.clarity ||= queue;
      });
    }
    if (gtm) {
      load("analytics-gtm", `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtm)}`, () => {
        (analytics.dataLayer ||= []).push({ "gtm.start": Date.now(), event: "gtm.js" });
      });
    }
    if (cloudflare) {
      load("analytics-cloudflare", "https://static.cloudflareinsights.com/beacon.min.js", undefined, {
        "data-cf-beacon": JSON.stringify({ token: cloudflare }),
      });
    }
    if (plausible?.src && plausible.domain) {
      load("analytics-plausible", plausible.src, undefined, { "data-domain": plausible.domain });
    }
    return cleanup;
  }, []);

  return null;
}
