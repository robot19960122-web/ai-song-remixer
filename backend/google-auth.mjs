import { createRemoteJWKSet, jwtVerify } from 'jose';

// Google's OpenID discovery document publishes these endpoints and RS256.
const authorizationEndpoint = 'https://accounts.google.com/o/oauth2/v2/auth';
const tokenEndpoint = 'https://oauth2.googleapis.com/token';
const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const startPath = '/api/auth/google/start';
const callbackPath = '/api/auth/google/callback';
const transactionCookie = '__Host-google_oauth';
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

export function isGoogleAuthPath(path) {
  return path === startPath || path === callbackPath;
}

export async function handleGoogleAuth(request, env, url) {
  const headers = headersForAuth();
  const fail = (status, error) => Response.json({ error }, { status, headers });
  if (request.method !== 'GET') {
    headers.set('Allow', 'GET');
    return fail(405, 'method_not_allowed');
  }
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.DB) return fail(503, 'google_sign_in_not_configured');
  const redirectUri = new URL(callbackPath, url.origin).href;
  if (url.pathname === startPath) {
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
    headers.append('Set-Cookie', cookie(transactionCookie, `${state}.${nonce}.${verifier}`, 600));
    return new Response(null, { status: 302, headers });
  }

  const transaction = request.headers.get('Cookie')?.split(/;\s*/).find((part) => part.startsWith(`${transactionCookie}=`))?.slice(transactionCookie.length + 1);
  const match = transaction?.match(/^([\w-]{43})\.([\w-]{43})\.([\w-]{43})$/);
  if (!match || url.searchParams.getAll('state').length !== 1 || url.searchParams.get('state') !== match[1]) {
    return fail(400, 'invalid_oauth_state');
  }
  const [, , nonce, verifier] = match;
  headers.append('Set-Cookie', cookie(transactionCookie, '', 0));
  const code = url.searchParams.get('code');
  if (url.searchParams.has('error') || url.searchParams.getAll('code').length !== 1 || !code) return fail(400, 'google_sign_in_cancelled');

  let identity;
  try {
    const response = await fetch(tokenEndpoint, {
      method: 'POST',
      redirect: 'error',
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
    const { id_token: idToken } = await response.json();
    const { payload } = await jwtVerify(idToken, googleKeys, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: env.GOOGLE_CLIENT_ID,
      algorithms: ['RS256'],
      requiredClaims: ['sub', 'iat', 'exp', 'nonce'],
      maxTokenAge: '10 minutes',
      clockTolerance: 5,
    });
    if (payload.nonce !== nonce || !payload.sub || payload.email_verified !== true ||
        typeof payload.email !== 'string' || !payload.email ||
        ((Array.isArray(payload.aud) && payload.aud.length > 1) || payload.azp !== undefined) && payload.azp !== env.GOOGLE_CLIENT_ID) {
      return fail(400, 'invalid_google_identity');
    }
    identity = payload;
  } catch {
    return fail(400, 'google_identity_verification_failed');
  }

  const token = randomToken();
  const now = Math.floor(Date.now() / 1000);
  try {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM google_sessions WHERE expires_at <= ?').bind(now),
      env.DB.prepare('INSERT INTO google_users (google_sub, email, name, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(google_sub) DO UPDATE SET email = excluded.email, name = excluded.name')
        .bind(identity.sub, identity.email, typeof identity.name === 'string' ? identity.name : '', new Date().toISOString()),
      env.DB.prepare('INSERT INTO google_sessions (token_hash, google_sub, expires_at) VALUES (?, ?, ?)')
        .bind(await digest(token), identity.sub, now + sessionLifetime),
    ]);
  } catch {
    return fail(503, 'google_session_unavailable');
  }
  headers.append('Set-Cookie', cookie(sessionCookie, token, sessionLifetime));
  headers.set('Location', '/');
  return new Response(null, { status: 303, headers });
}
