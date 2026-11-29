// Visitor map API for jyuyangma.github.io
//
//   POST /hit     count this visit, then return the map data
//   GET  /points  return the map data without counting
//
// Each visit is stored only as Cloudflare's approximate city location and a
// running count. IP addresses and user agents are never stored.

const ALLOWED_ORIGINS = new Set([
  'https://jyuyangma.github.io',
  'http://localhost:8000',
  'http://127.0.0.1:8000',
]);

// Skip obvious crawlers, monitors and scripts.
const BOT_UA = /bot|crawl|spider|slurp|preview|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python|go-http/i;

let schemaReady = false;

async function ensureSchema(db) {
  if (schemaReady) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS places (
         key       TEXT PRIMARY KEY,
         lat       REAL NOT NULL,
         lon       REAL NOT NULL,
         country   TEXT,
         visits    INTEGER NOT NULL DEFAULT 0,
         last_seen INTEGER NOT NULL
       )`
    )
    .run();
  schemaReady = true;
}

const round2 = (v) => Math.round(v * 100) / 100;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const cors = ALLOWED_ORIGINS.has(origin)
      ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
      : { Vary: 'Origin' };

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Max-Age': '86400' },
      });
    }

    if (url.pathname === '/' && request.method === 'GET') {
      return new Response('Visitor map API for jyuyangma.github.io.\nMap data: /points\n', {
        headers: { ...cors, 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    const isHit = url.pathname === '/hit' && request.method === 'POST';
    const isPoints = url.pathname === '/points' && request.method === 'GET';
    if (!isHit && !isPoints) return new Response('Not found', { status: 404, headers: cors });
    if (isHit && !ALLOWED_ORIGINS.has(origin)) return new Response('Forbidden', { status: 403, headers: cors });

    await ensureSchema(env.DB);

    // Cloudflare's IP-based estimate of where this request comes from.
    const cf = request.cf || {};
    const lat = Number.parseFloat(cf.latitude);
    const lon = Number.parseFloat(cf.longitude);
    const located = Number.isFinite(lat) && Number.isFinite(lon);
    const key = located
      ? [cf.country, cf.region, cf.city].filter(Boolean).join('|') || `${round2(lat)},${round2(lon)}`
      : null;

    if (isHit && located && !BOT_UA.test(request.headers.get('User-Agent') || '')) {
      await env.DB.prepare(
        `INSERT INTO places (key, lat, lon, country, visits, last_seen)
         VALUES (?1, ?2, ?3, ?4, 1, ?5)
         ON CONFLICT(key) DO UPDATE SET visits = visits + 1, last_seen = excluded.last_seen`
      )
        .bind(key, round2(lat), round2(lon), cf.country || null, Date.now())
        .run();
    }

    // Place the viewer's ring on the stored point for their city, so it lines up with that dot.
    let you = null;
    if (located) {
      const stored = await env.DB.prepare('SELECT lat, lon FROM places WHERE key = ?1').bind(key).first();
      you = stored || { lat: round2(lat), lon: round2(lon) };
    }

    const { results } = await env.DB.prepare(
      'SELECT key, lat, lon, country, visits FROM places ORDER BY visits DESC LIMIT 3000'
    ).all();

    // The key is "country|region|city"; its last part names the place on the map's captions.
    const places = results.map((r) => {
      const parts = r.key.split('|');
      return { lat: r.lat, lon: r.lon, visits: r.visits, city: parts.length > 1 ? parts[parts.length - 1] : null, country: r.country };
    });

    return Response.json({ you, places }, { headers: { ...cors, 'Cache-Control': 'no-store' } });
  },
};
