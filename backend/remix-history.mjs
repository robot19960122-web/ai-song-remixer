import {readGoogleSession} from './google-auth.mjs';

const reply = (body, status = 200) => Response.json(body, {
  status, headers: {'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow'},
});

export async function handleRemixHistory(request, env, url) {
  const write = request.method === 'POST';
  if (!write && request.method !== 'GET') return reply({error: 'method_not_allowed'}, 405);
  if (write && request.headers.get('Origin') !== url.origin) return reply({error: 'invalid_origin'}, 403);
  try {
    const user = await readGoogleSession(request, env);
    if (!user) return reply({error: 'sign_in_required'}, 401);
    const now = Math.floor(Date.now() / 1000);
    const db = env.DB;
    if (write) {
      const id = request.headers.get('X-Remix-Operation');
      const state = request.headers.get('X-Remix-State');
      if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(id ?? '')
          || !['prepared', 'failed'].includes(state)) return reply({error: 'invalid_activity'}, 400);

      await db.batch([
        db.prepare('INSERT OR IGNORE INTO remix_history (google_sub, operation_id, state, created_at) VALUES (?, ?, ?, ?)')
          .bind(user.google_sub, id, state, now),
        db.prepare(`DELETE FROM remix_history WHERE google_sub = ? AND operation_id IN (
          SELECT operation_id FROM remix_history WHERE google_sub = ? ORDER BY created_at DESC, operation_id DESC LIMIT -1 OFFSET 100)`)
          .bind(user.google_sub, user.google_sub),
      ]);
      return reply({ok: true});
    }

    const [remixes, exports] = await db.batch([
      db.prepare(`SELECT operation_id AS id, state, created_at AS at, 'remix' AS kind FROM remix_history
        WHERE google_sub = ? ORDER BY created_at DESC, operation_id DESC LIMIT 40`).bind(user.google_sub),
      db.prepare(`SELECT export_id AS id, CASE WHEN state = 'committed' THEN 'exported'
        WHEN state = 'released' THEN 'released' WHEN expires_at <= ? THEN 'expired' ELSE 'pending' END AS state,
        expires_at - 300 AS at, format AS kind FROM remix_wav_exports
        WHERE google_sub = ? ORDER BY expires_at DESC, export_id DESC LIMIT 40`).bind(now, user.google_sub),
    ]);
    const entries = [...remixes.results, ...exports.results].sort((a, b) => b.at - a.at).slice(0, 40);
    return reply({entries});
  } catch {
    return reply({error: 'activity_unavailable'}, 503);
  }
}
