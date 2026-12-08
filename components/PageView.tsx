"use client";

import { useEffect } from "react";

type SiteEvent = { name: string; path: string; at: string };

export function PageView({ path }: { path: string }) {
  useEffect(() => {
    const { shipsiteProjectId: projectId, shipsiteEnvironment: environment } = document.body.dataset;
    if (!projectId || (environment !== "preview" && environment !== "production")) return;

    const siteWindow = window as Window & { __shipsiteEvents?: SiteEvent[] };
    const events = (siteWindow.__shipsiteEvents ??= []);
    const name = "page_view";
    if (events.some(event => event.name === name)) return;

    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const entrance = navigation?.type !== "reload"
      && (!document.referrer || new URL(document.referrer).hostname !== location.hostname);
    const body = new Blob([JSON.stringify({ name, path, props: entrance ? { entrance: true } : {}, projectId, environment })], { type: "application/json" });

    events.push({ name, path, at: new Date().toISOString() });
    if (!navigator.sendBeacon?.("/api/_site/events", body)) {
      fetch("/api/_site/events", { method: "POST", body, keepalive: true })
        .then(response => response.body?.cancel()).catch(() => {});
    }
  }, [path]);

  return null;
}
