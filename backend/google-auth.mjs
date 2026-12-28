const billingTier = tier => ['single','creator','portal','plus','studio','plus-annual','studio-annual'].includes(tier) ? tier : 'home';
import { getRemixAccess } from './remix-entitlements.mjs';
import { siteRequestIsProbe, validCheckoutAttempt, writeSiteEvent } from './site-events.mjs';
import { createRemoteJWKSet, jwtVerify } from 'jose';

// Google's OpenID discovery document publishes these endpoints and RS256.
const authorizationEndpoint = 'https://accounts.google.com/o/oauth2/v2/auth';
const tokenEndpoint = 'https://oauth2.googleapis.com/token';
const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const startPath = '/api/auth/google/start';
const callbackPath = '/api/auth/google/callback';
const transactionCookie = '__Host-google_oauth';
const challengePath = '/api/auth/google/challenge';
const credentialPath = '/api/auth/google/credential';
const configPath = '/api/auth/config';
const mePath = '/api/auth/me';
const logoutPath = '/api/auth/logout';
const fedcmCookie = '__Host-google_fedcm';
const sessionCookie = '__Host-site_session';
const sessionLifetime = 30 * 24 * 60 * 60;

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

const randomToken = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
const digest = async (value) => base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
const cookie = (name, value, age) => `${name}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;

function headersForAuth() {
  return new Headers({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow', 'Strict-Transport-Security': 'max-age=31536000', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' });
}

function readCookie(request, name) {
  return request.headers.get('Cookie')?.split(/;\s*/).find(value => value.startsWith(name + '='))?.slice(name.length + 1);
}

async function verifyIdentity(token, nonce, clientId) {
  const { payload } = await jwtVerify(token, googleKeys, {
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience: clientId,
    algorithms: ['RS256'],
    requiredClaims: ['sub', 'iat', 'exp', 'nonce'],
    maxTokenAge: '10 minutes',
    clockTolerance: 5,
  });
  const reject = code => { throw Object.assign(new Error('Invalid Google identity'), {code}); };
  if (payload.nonce !== nonce) reject('nonce_mismatch');
  if (typeof payload.sub !== 'string' || !payload.sub) reject('subject_missing');
  const emailVerified = payload.email_verified === true || payload.email_verified === 'true';
  if (!emailVerified) reject('email_unverified');
  if (typeof payload.email !== 'string' || !payload.email) reject('email_missing');
  if (((Array.isArray(payload.aud) && payload.aud.length > 1) || payload.azp !== undefined) && payload.azp !== clientId) {
    reject('presenter_mismatch');
  }
  return payload;
}

function identityFailureReason(error) {
  const reasons = {
    ERR_JWKS_TIMEOUT: 'google_keys_timeout',
    ERR_JWKS_NO_MATCHING_KEY: 'google_key_unavailable',
    ERR_JWS_SIGNATURE_VERIFICATION_FAILED: 'signature_invalid',
    ERR_JWT_EXPIRED: 'token_expired',
    nonce_mismatch: 'nonce_mismatch', subject_missing: 'subject_missing',
    email_unverified: 'email_unverified', email_missing: 'email_missing',
    presenter_mismatch: 'presenter_mismatch',
  };
  if (error?.code === 'ERR_JWT_CLAIM_VALIDATION_FAILED') {
    return {aud:'audience_mismatch',iss:'issuer_mismatch',iat:'token_too_old',nonce:'nonce_missing'}[error.claim] || 'claim_invalid';
  }
  return reasons[error?.code] || 'identity_check_unavailable';
}

async function createSession(env, identity, headers, nonce) {
  const token = randomToken();
  const now = Math.floor(Date.now() / 1000);
  const statements = [
    env.DB.prepare('DELETE FROM google_sessions WHERE expires_at <= ?').bind(now),
    env.DB.prepare('INSERT INTO google_users (google_sub, email, name, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(google_sub) DO UPDATE SET email = excluded.email, name = excluded.name')
      .bind(identity.sub, identity.email, typeof identity.name === 'string' ? identity.name : '', new Date().toISOString()),
    env.DB.prepare('INSERT INTO google_sessions (token_hash, google_sub, expires_at) VALUES (?, ?, ?)')
      .bind(await digest(token), identity.sub, now + sessionLifetime),
  ];
  if (nonce) {
    statements.unshift(
      env.DB.prepare('DELETE FROM google_used_nonces WHERE expires_at <= ?').bind(now),
      env.DB.prepare('INSERT INTO google_used_nonces (nonce_hash, expires_at) VALUES (?, ?)').bind(await digest(nonce), now + 660),
    );
  }
  await env.DB.batch(statements);
  headers.append('Set-Cookie', cookie(sessionCookie, token, sessionLifetime));
}

async function readCredential(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 16384) { await reader.cancel(); return null; }
    body += decoder.decode(value, { stream: true });
  }
  const credential = JSON.parse(body + decoder.decode())?.credential;
  return typeof credential === 'string' ? credential : null;
}

export async function readGoogleSession(request, env) {
  const token = readCookie(request, sessionCookie);
  if (!env.DB || !token || !/^[\w-]{43}$/.test(token)) return null;
  return env.DB.prepare('SELECT u.google_sub, u.email, u.name FROM google_sessions s JOIN google_users u ON u.google_sub = s.google_sub WHERE s.token_hash = ? AND s.expires_at > ?')
    .bind(await digest(token), Math.floor(Date.now() / 1000)).first();
}

export function isGoogleAuthPath(path) {
  return [startPath, callbackPath, challengePath, credentialPath, configPath, mePath, logoutPath].includes(path);
}

export async function handleGoogleAuth(request, env, url) {
  const headers = headersForAuth();
  const reply = (data, status = 200) => Response.json(data, { status, headers });
  const measure=async(name,reason,journey)=>{if(request.headers.get('DNT')==='1'||request.headers.get('Sec-GPC')==='1')return;try{if(env.DB)await writeSiteEvent(env.DB,name,'/',{...(reason?{reason}:{}),...(validCheckoutAttempt(journey)?{journey}:{}),...((siteRequestIsProbe(request,env)||/\.1(?:;|$)/.test(request.headers.get('Cookie')||''))?{probe:1}:{})});}catch{}};
  const fail = async (status, error, reason) => {await measure('login_error',error);return reply({ error, ...(reason ? {reason} : {}) }, status);};
  const path = url.pathname;
  const isPost = [challengePath, credentialPath, logoutPath].includes(path);
  const method = isPost ? 'POST' : 'GET';
  if (request.method !== method) {
    headers.set('Allow', method);
    await measure('auth_request_rejected','method_not_allowed');
    return reply({error:'method_not_allowed'},405);
  }
  if (isPost && request.headers.get('Origin') !== url.origin) return fail(403, 'invalid_origin');

  const configured = Boolean(env.GOOGLE_CLIENT_ID && env.DB);
  if (path === configPath) return reply({ sign_in_ready: configured });
  if (path === mePath) {
    try {
      const account = await readGoogleSession(request, env);
      if (!account) return reply({ signedIn: false });
      const plan = env.BILLING_CONFIG ? (await getRemixAccess(env.DB, account.google_sub)).plan : 'free';
      return reply({ signedIn: true, user: { email: account.email, name: account.name }, plan, subscription: plan !== 'free' });
    } catch { return fail(503, 'account_unavailable'); }
  }
  if (path === logoutPath) {
    const token = readCookie(request, sessionCookie);
    try {
      if (token && /^[\w-]{43}$/.test(token)) {
        if (!env.DB) return fail(503, 'account_unavailable');
        await env.DB.prepare('DELETE FROM google_sessions WHERE token_hash = ?').bind(await digest(token)).run();
      }
    } catch { return fail(503, 'account_unavailable'); }
    headers.append('Set-Cookie', cookie(sessionCookie, '', 0));
    return reply({ signedIn: false });
  }
  if (!configured) return fail(503, 'google_sign_in_not_configured');

  if (path === challengePath) {
    const nonce = randomToken();
    headers.append('Set-Cookie', cookie(fedcmCookie, nonce, 600));
    return reply({ clientId: env.GOOGLE_CLIENT_ID, nonce });
  }
  if (path === credentialPath) {
    const nonce = readCookie(request, fedcmCookie);
    if (!nonce || !/^[\w-]{43}$/.test(nonce)) return fail(400, 'invalid_google_challenge');
    if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') return fail(415, 'unsupported_content_type');
    let identity;
    try {
      const credential = await readCredential(request);
      if (!credential) return fail(400, 'missing_google_credential');
      identity = await verifyIdentity(credential, nonce, env.GOOGLE_CLIENT_ID);
    } catch (error) { return fail(400, 'google_identity_verification_failed', identityFailureReason(error)); }
    try {
      await createSession(env, identity, headers, nonce);
    } catch { return fail(409, 'google_session_unavailable'); }
    await measure('login_success');
    headers.append('Set-Cookie', cookie(fedcmCookie, '', 0));
    return reply({ signedIn: true });
  }

  if (!env.GOOGLE_CLIENT_SECRET) return fail(503, 'google_redirect_not_configured');
  const redirectUri = new URL(callbackPath, url.origin).href;
  if (url.pathname === startPath) {
    await measure('login_start');
    const state = randomToken();
    const nonce = randomToken();
    const verifier = randomToken();
    const google = new URL(authorizationEndpoint);
    google.search = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: await digest(verifier),
      code_challenge_method: 'S256',
    }).toString();
    headers.set('Location', google.href);
    const billing = billingTier(url.searchParams.get('billing'));
    const attempt = url.searchParams.get('checkout_attempt');
    const journey = billing !== 'home' && billing !== 'portal' && validCheckoutAttempt(attempt) ? attempt : '-';
    headers.append('Set-Cookie', cookie(transactionCookie, `${state}.${nonce}.${verifier}.${billing}.${journey}.${Number(siteRequestIsProbe(request,env))}`, 600));
    return new Response(null, { status: 302, headers });
  }

  const transaction = request.headers.get('Cookie')?.split(/;\s*/).find((part) => part.startsWith(`${transactionCookie}=`))?.slice(transactionCookie.length + 1);
  const match = transaction?.match(/^([\w-]{43})\.([\w-]{43})\.([\w-]{43})(?:\.(home|portal|single|creator|plus|studio|plus-annual|studio-annual)(?:\.([-a-f0-9]{1,36})\.([01]))?)?$/);
  if (!match || url.searchParams.getAll('state').length !== 1 || url.searchParams.get('state') !== match[1]) {
    await measure('login_error','invalid_oauth_state');
    if (await readGoogleSession(request,env)) {
      headers.set('Location','/pricing?auth=recovered');
      return new Response(null,{status:303,headers});
    }
    headers.set('Content-Type','text/html; charset=utf-8');
    const retry=billingTier(match?.[4]);
    const target='/api/auth/google/start'+(retry==='home'?'':'?billing='+retry);
    return new Response(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Continue signing in | AI Song Remixer</title><body style="margin:0;background:#0f141b;color:#eef3ff;font:18px/1.6 system-ui"><main style="max-width:560px;margin:12vh auto;padding:24px"><h1>Let’s try signing in again</h1><p>This sign-in link has expired or was already used. Your local remix draft stays on this device.</p><p><a style="display:inline-block;padding:12px 20px;background:#b2cbff;color:#101827;border-radius:10px" href="${target}">Continue with Google</a></p><p><a style="color:#b2cbff" href="/pricing">Review plans</a> · <a style="color:#b2cbff" href="/">Back to your remix</a></p></main></body></html>`,{status:400,headers});
  }
  const [, , nonce, verifier, billing, attempt, probe] = match;
  headers.append('Set-Cookie', cookie(transactionCookie, '', 0));
  const code = url.searchParams.get('code');
  if (url.searchParams.has('error') || url.searchParams.getAll('code').length !== 1 || !code) return fail(400, 'google_sign_in_cancelled');

  let idToken;
  try {
    const response = await fetch(tokenEndpoint, {
      method: 'POST',
      // Workers on our compatibility date reject redirect: 'error' before
      // sending. Manual mode returns 3xx for the status check below.
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }),
    });
    if (!response.ok) return fail(response.status >= 500 ? 502 : 400, 'google_code_exchange_failed');
    idToken = (await response.json())?.id_token;
    if (typeof idToken !== 'string' || !idToken) return fail(502, 'google_token_response_invalid');
  } catch {
    return fail(502, 'google_code_exchange_unavailable');
  }
  let identity;
  try {
    identity = await verifyIdentity(idToken, nonce, env.GOOGLE_CLIENT_ID);
  } catch (error) {
    return fail(400, 'google_identity_verification_failed', identityFailureReason(error));
  }
  try {
    await createSession(env, identity, headers);
    await measure('login_success',undefined,attempt);
  } catch { return fail(503, 'google_session_unavailable'); }
  const destination = new URL(billing === 'portal' ? '/api/pay/portal' : billingTier(billing) === 'home' ? '/' : `/pricing?resume_checkout=${billing}`,url.origin);
  if (destination.searchParams.has('resume_checkout') && validCheckoutAttempt(attempt)) destination.searchParams.set('checkout_attempt',attempt);
  if (probe === '1' || siteRequestIsProbe(request,env)) destination.searchParams.set('shipsite_qa','1');
  headers.set('Location', destination.pathname+destination.search);
  return new Response(null, { status: 303, headers });
}
