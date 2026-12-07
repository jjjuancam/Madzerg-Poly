// Descarga las posiciones de Polymarket de cada wallet y las guarda en data/<wallet>.json
import { writeFile, mkdir } from 'node:fs/promises';
const API = 'https://data-api.polymarket.com', G = 'https://gamma-api.polymarket.com';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(u) {
  for (let t = 0; t < 3; t++) {
    try {
      const r = await fetch(u, { headers: { 'user-agent': 'mis-bets/1.0', accept: 'application/json' } });
      if (r.ok) return await r.json();
      console.log(u, 'HTTP', r.status);
    } catch (e) { console.log(u, e.message); }
    await sleep(1500 * (t + 1));
  }
  throw new Error('No se pudo leer ' + u);
}
async function pages(base, limit, max) {
  const out = [];
  for (let off = 0; off < max; off += limit) {
    let d;
    try { d = await get(`${base}&limit=${limit}&offset=${off}`); } catch (e) { if (out.length) break; throw e; }
    if (!Array.isArray(d) || !d.length) break;
    out.push(...d);
    if (d.length < limit) break;
  }
  return out;
}
await mkdir('data', { recursive: true });
for (const w of (process.env.WALLETS || '').split(/[\s,]+/).filter(Boolean)) {
  const a = w.toLowerCase();
  const positions = await pages(`${API}/positions?user=${a}&sizeThreshold=0`, 500, 5000);
  const closed = await pages(`${API}/closed-positions?user=${a}&sortBy=TIMESTAMP&sortDirection=DESC`, 50, 10000);
  let profile = null;
  try { const p = await get(`${G}/public-profile?address=${a}`); profile = { name: p.name || null, pseudonym: p.pseudonym || null, profileImage: p.profileImage || null }; } catch (e) {}
  await writeFile(`data/${a}.json`, JSON.stringify({ address: a, updated: Date.now(), profile, positions, closed }));
  console.log(a, 'abiertas/resueltas:', positions.length, 'cerradas:', closed.length);
}
