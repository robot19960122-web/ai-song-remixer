// CSP script-src (CSP_SCRIPT_SRC wrangler var):
//   unset / anything else -> no script-src of either kind (the default). The
//                            enforced header still carries base-uri,
//                            object-src, frame-src, frame-ancestors and
//                            form-action on every response.
//   "enforce"             -> script-src joins the enforced header, by an
//                            explicit per-site decision.
// The default used to be Content-Security-Policy-Report-Only with no report
// endpoint: it enforced nothing, reported nowhere, and every browser logged a
// console error about it on every page, which the QA tester reported as the
// site's defect (Mashup Creator run_0a7bd2d5-2e9-infra-qa, 2026-11-14).
// Enforcing by default is not safe yet: the sites' ad and analytics tags load
// scripts the allowlist cannot foresee, and a blocked script is a broken tool
// or lost revenue that nothing on the page reports.
// The enforce allowlist comes from dist/__shipsite/csp.json (written by the
// postbuild generate-csp-manifest.mjs): per-route sha256 hashes for inline
// scripts plus the sanctioned external script hosts, with 'wasm-unsafe-eval'
// and blob: for the in-browser tools (WebAssembly decoders, blob-URL workers
// and audio worklets). A missing manifest or an unmapped route fails open: no
// script-src is sent for that response, with a console note so the gap is
// observable.
const cspManifestCache = new WeakMap();

function loadCspManifest(env, requestUrl) {
  let cached = cspManifestCache.get(env.ASSETS);
  if (!cached) {
    cached = env.ASSETS.fetch(new URL("/__shipsite/csp.json", requestUrl))
      .then(async (response) => {
        if (!response.ok) throw new Error(`status_${response.status}`);
        const manifest = await response.json();
        if (!manifest || typeof manifest !== "object" || typeof manifest.routes !== "object" || manifest.routes === null) {
          throw new Error("malformed_manifest");
        }
        return manifest;
      })
      .catch((error) => {
        console.warn(`csp-manifest-unavailable: withholding script-src (fail-open): ${error?.message ?? error}`);
        return null;
      });
    cspManifestCache.set(env.ASSETS, cached);
  }
  return cached;
}

// Request pathname -> manifest route key. Must stay behavior-identical to
// routeKeyForDistPath in scripts/generate-csp-manifest.mjs.
export function cspRouteKey(pathname) {
  let path = pathname;
  if (path.endsWith("/index.html")) path = path.slice(0, -"/index.html".length);
  else if (path.endsWith(".html")) path = path.slice(0, -".html".length);
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path === "" ? "/" : path;
}

// huggingface.co answers a model download whose Referer is a *.workers.dev
// page with a 404 and no CORS header, while the same request with no Referer,
// or with a custom-domain or pages.dev Referer, gets its CDN redirect and
// Access-Control-Allow-Origin (measured 2026-11-17). Under
// strict-origin-when-cross-origin every preview's on-device model failed to
// load and the tool fell back silently (Mashup Creator HTDemucs). A page on
// workers.dev (previews, dev Workers, a site with no domain yet) therefore
// sends no Referer off its own origin; a site on its own domain keeps the
// default policy, so ad networks, partners' referral reports and API keys
// restricted by referrer still see where the visitor came from. Must stay
// behavior-identical to referrerPolicyFor in worker.backend.mjs.
export function referrerPolicyFor(requestUrl) {
  let host = "";
  try { host = new URL(requestUrl).hostname.toLowerCase(); } catch { /* unparsable: strictest */ return "same-origin"; }
  return host === "workers.dev" || host.endsWith(".workers.dev") ? "same-origin" : "strict-origin-when-cross-origin";
}

// Search hygiene the asset layer leaves out (claude-seo audit of Beat Maker,
// 2026-11-18). Must stay behavior-identical to the same functions in
// worker.backend.mjs.
// - A visitor or crawler on plain http is sent to https once, permanently.
//   HSTS only works after a first https visit, and http answered 200, so
//   every page also existed at a second, insecure URL. Local hosts
//   (wrangler dev, the local stack) keep http.
const legacyProductionHost = "shipsite-site-prj-70a3e1b3-976-ai-song-remixer.robot19960122.workers.dev";

export function httpsRedirectFor(requestUrl, productionOrigin) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  const host = url.hostname.toLowerCase();
  if (productionOrigin) {
    const canonical = new URL(productionOrigin);
    if (host === `www.${canonical.hostname}` || (host === legacyProductionHost && host !== canonical.hostname)) {
      url.protocol = canonical.protocol;
      url.host = canonical.host;
      return url.toString();
    }
  }
  if (url.protocol !== "http:") return null;
  if (host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  url.protocol = "https:";
  return url.toString();
}

// - A page or crawler request is moved with 301. Any other method (a
//   webhook or form POST sent to http) gets 308, because a 301 lets the
//   client resend it as a GET without its body.
export function httpsRedirectStatus(method) {
  return method === "GET" || method === "HEAD" ? 301 : 308;
}

// Treat HTML asset aliases as permanent without changing the request method.
export function permanentRedirectStatus(status) {
  return status === 307 ? 308 : status;
}

// - Next's hashed build output (/_next/static/), and the platform files
//   emit-static-assets.mjs names by their hash (/__shipsite/static/), never
//   change under their name, yet they were served max-age=0, so every page
//   view re-checked every script and stylesheet. Hashed files are cached for
//   a year, on a 304 too, since a revalidation answer replaces the cached
//   headers.
export function cacheControlFor(pathname, status) {
  return (status === 200 || status === 304) && (pathname.startsWith("/_next/static/") || pathname.startsWith("/__shipsite/static/")) ? "public, max-age=31536000, immutable" : null;
}

async function receiveContact(request, env) {
  const reply = (status, ok = false) => Response.json({ ok }, { status, headers: { 'Cache-Control': 'no-store' } });
  if (request.method !== 'POST') return reply(405);
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return reply(403);
  if (!request.headers.get('Content-Type')?.split(';')[0].trim().match(/^application\/json$/i)) return reply(415);
  const reader = request.body?.getReader();
  if (!reader) return reply(400);
  const decoder = new TextDecoder();
  let bytes = 0, text = '';
  let input;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 32768) { await reader.cancel(); return reply(413); }
      text += decoder.decode(value, { stream: true });
    }
    input = JSON.parse(text + decoder.decode());
  } catch { return reply(400); }
  const email = typeof input?.email === 'string' ? input.email.trim() : '';
  const message = typeof input?.message === 'string' ? input.message.trim() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !message || message.length > 5000) return reply(400);
  const visit = env.SHIPSITE_ENVIRONMENT === 'preview' && request.headers.get('x-shipsite-qa-visit');
  const key = visit ? `visit:${visit}` : `ip:${request.headers.get('CF-Connecting-IP') ?? 'local'}`;
  const window = Math.floor(Date.now() / 900000);
  const visitor = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${window}:${key}`))), byte => byte.toString(16).padStart(2, '0')).join('');
  try {
    const [, limit] = await env.DB.batch([
      env.DB.prepare('DELETE FROM contact_limits WHERE window < ?').bind(window),
      env.DB.prepare('INSERT INTO contact_limits (visitor, window, count) VALUES (?, ?, 1) ON CONFLICT(visitor) DO UPDATE SET count = count + 1 WHERE count < 5').bind(visitor, window),
    ]);
    if (!limit.meta.changes) return reply(429);
    const id = `msg_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`;
    await env.DB.prepare('INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)')
      .bind(id, '/contact', JSON.stringify({ name: '', email, message }), new Date().toISOString()).run();
    return reply(201, true);
  } catch { return reply(503); }
}

import { receiveSiteEvent, recentRemixResults, siteMeasurementBootstrap, siteRequestIsProbe } from './backend/site-events.mjs';

let measurementScriptHash;
function getMeasurementScriptHash() {
  return measurementScriptHash ??= crypto.subtle.digest('SHA-256', new TextEncoder().encode(siteMeasurementBootstrap))
    .then(hash => `'sha256-${btoa(String.fromCharCode(...new Uint8Array(hash)))}'`);
}
import { handleRemixHistory } from './backend/remix-history.mjs';
import { handleBilling, isBillingPath } from './backend/stripe-billing.mjs';
import { handleGoogleAuth, isGoogleAuthPath } from './backend/google-auth.mjs';

export default {
  async fetch(request, env) {
    const productionOrigin = env.SHIPSITE_ENVIRONMENT === "production" ? env.NEXT_PUBLIC_SITE_URL : undefined;
    const url = new URL(request.url);
    const destination = new URL(httpsRedirectFor(request.url, productionOrigin) ?? url);
    if (/^\/(pricing|about|contact|terms|privacy|account|nightcore-maker|slowed-reverb|sped-up-song-maker|audio-speed-changer|bass-booster|song-clip-maker)\/+$/u.test(destination.pathname)) {
      destination.pathname = destination.pathname.replace(/\/+$/, '');
    }
    if (url.href !== destination.href) return new Response(null, {
      status: httpsRedirectStatus(request.method), headers: { Location: destination.href, "Cache-Control": "public, max-age=3600" },
    });
    if (isGoogleAuthPath(url.pathname)) return handleGoogleAuth(request, env, url);
    if (url.pathname === '/api/remix/recent-results') return recentRemixResults(request, env);
    if (url.pathname === '/api/_site/events') return receiveSiteEvent(request, env);
    if (url.pathname === '/api/remixes') return handleRemixHistory(request, env, url);
    if (isBillingPath(url.pathname)) return handleBilling(request, env, url);
    if (url.pathname === '/api/_site/contact') return receiveContact(request, env);
    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    const cacheControl = cacheControlFor(new URL(request.url).pathname, response.status);
    if (cacheControl) headers.set("Cache-Control", cacheControl);
    // The assets layer answers a miss (404) with no Content-Type header at
    // all. Paired with the nosniff header this worker always sets, firefox
    // reports any such script/style miss as `blocked due to MIME type ("")
    // mismatch` — which reads like a serving bug and buried a propagation
    // 404 behind a MIME mystery (run_2873ca24-9c0-infra, 2026-08-12). A body
    // without a declared type is served as plain text, so the block message
    // names an honest type and the 404 stays diagnosable as a 404.
    if (!headers.has("Content-Type")) headers.set("Content-Type", "text/plain; charset=utf-8");
    const preview = env.SHIPSITE_ENVIRONMENT === "preview";
    headers.set("Content-Security-Policy", `base-uri 'self'; object-src 'none'; frame-src 'self' https://www.youtube-nocookie.com https://accounts.google.com/gsi/; frame-ancestors ${preview ? "https://shipsite.ai https://www.shipsite.ai" : "'none'"}; form-action 'self' https://accounts.google.com https://connect.stripe.com https://billing.stripe.com`);
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    headers.set("X-Content-Type-Options", "nosniff");
    if (!preview) {
      headers.set("X-Frame-Options", "DENY");
      headers.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
    }
    else headers.delete("X-Frame-Options");
    headers.set("Referrer-Policy", referrerPolicyFor(request.url));
    headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
    if (url.pathname === '/account') {
      headers.set("X-Robots-Tag", "noindex, nofollow");
      headers.set("Cache-Control", "no-store");
    }
    if (env.CF_VERSION_METADATA?.id) headers.set("X-Shipsite-Worker-Version", env.CF_VERSION_METADATA.id);
    const injectMeasurement = request.method === 'GET' && response.status === 200 && response.body !== null
      && (headers.get('Content-Type') ?? '').toLowerCase().includes('text/html');
    const enforceScriptSrc = String(env.CSP_SCRIPT_SRC ?? "").toLowerCase() === "enforce";
    if (enforceScriptSrc && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      // Unknown paths serve the exported 404 page, so its hashes are the
      // right ones for every 404 response regardless of the requested path.
      const routeKey = response.status === 404 ? "/404" : cspRouteKey(new URL(request.url).pathname);
      const hashes = manifest?.routes?.[routeKey];
      if (Array.isArray(hashes)) {
        const hosts = Array.isArray(manifest.hosts) ? manifest.hosts : [];
        const measurementHash = injectMeasurement ? [await getMeasurementScriptHash()] : [];
        const scriptSrc = ["script-src 'self' 'wasm-unsafe-eval' blob:", ...hosts, ...hashes.map((hash) => `'${hash}'`), ...measurementHash].join(" ");
        headers.set("Content-Security-Policy", `${headers.get("Content-Security-Policy")}; ${scriptSrc}; worker-src 'self' blob:`);
      } else if (manifest) {
        console.warn(`csp-route-unmapped:${routeKey} — withholding script-src (fail-open)`);
      }
    }
    const status = permanentRedirectStatus(response.status);
    if (injectMeasurement) {
      const probe = siteRequestIsProbe(request, env);
      // This HTML contains request-specific measurement context. Never reuse a
      // production HTML response for a marked QA navigation (or vice versa).
      headers.set('Cache-Control', 'no-store');
      headers.delete('ETag');
      headers.delete('Last-Modified');
      return new HTMLRewriter().on('head', {
        element(head) {
          head.prepend(`<script data-probe="${probe ? '1' : '0'}">${siteMeasurementBootstrap}</script>`, { html: true });
        },
      }).transform(new Response(response.body, { status, statusText: response.statusText, headers }));
    }
    return new Response(response.body, { status, statusText: status === response.status ? response.statusText : "Permanent Redirect", headers });
  },
};
