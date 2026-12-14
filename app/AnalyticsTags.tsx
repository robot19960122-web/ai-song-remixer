"use client";

import { useEffect } from "react";
import { siteConfig } from "../lib/site-config";

import { flushRemixMetrics } from "../lib/remix-metrics";

type Clarity = ((...args: unknown[]) => void) & { q?: IArguments[] };
type AnalyticsWindow = Window & {
  dataLayer?: (IArguments | { "gtm.start": number; event: "gtm.js" })[];
  gtag?: (...args: unknown[]) => void;
  clarity?: Clarity;
};

export default function AnalyticsTags() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production" || location.pathname === "/account") return;
    const tags = siteConfig.analyticsTags;
    if (!tags) return;
    const analytics = window as AnalyticsWindow;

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
        analytics.gtag = function () { dataLayer.push(arguments); };
        analytics.gtag("js", new Date());
        analytics.gtag("config", ga4);
        flushRemixMetrics(analytics.gtag);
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
  }, []);

  return null;
}
