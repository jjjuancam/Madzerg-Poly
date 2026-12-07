// Descarga las posiciones de Polymarket (Data API v2) de cada wallet y las guarda en data/<wallet>.json
import { writeFile, mkdir } from 'node:fs/promises';
const API = 'https://data-api.polymarket.com/v2', G = 'https://gamma-api.polymarket.com';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(u) {
  for (let t = 0; t < 4; t++) {
    try {
      const r = await fetch(u, { headers: { 'user-agent': 'mis-bets/1.0', accept: 'application/json' } });
      if (r.ok) return await r.json();
      console.log(u, 'HTTP', r.status, (await r.text()).slice(0, 200));
      if (r.status === 400) break;
      if (r.status === 429) await sleep((+r.headers.get('retry-after') || 3) * 1000);
    } catch (e) { console.log(u, e.message); }
    await sleep(1500 * (t + 1));
  }
  throw new Error('No se pudo leer ' + u);
}
async function all(status, user) {
  const out = [];
  let url = `${API}/positions?user=${user}&status=${status}&limit=1000` + (status === 'CLOSED' ? '&sort_by=TIMESTAMP' : '');
  for (let i = 0; i < 200; i++) {
    const d = await get(url);
    out.push(...(d.data || []));
    const nc = d.pagination && d.pagination.next_cursor;
    if (!nc) break;
    url = `${API}/positions?user=${user}&status=${status}&cursor=${encodeURIComponent(nc)}`;
  }
  console.log(user, status, out.length);
  return out;
}
const n = x => +x || 0;
const base = p => ({ title: p.title, outcome: p.outcome, icon: p.icon, slug: p.slug, eventSlug: p.event_slug, avgPrice: n(p.avg_price), endDate: p.end_date, conditionId: p.condition_id, asset: p.token_id });
await mkdir('data', { recursive: true });
for (const w of (process.env.WALLETS || '').split(/[\s,]+/).filter(Boolean)) {
  const a = w.toLowerCase();
  const open = await all('OPEN', a);
  const red = [...await all('REDEEMABLE', a), ...await all('REDEEMABLE_LOST', a).catch(() => [])];
  const closed = await all('CLOSED', a);
  const seen = new Set();
  const positions = [
    ...open.map(p => ({ ...base(p), size: n(p.current_size), curPrice: n(p.current_price), initialValue: n(p.avg_price) * n(p.current_size), currentValue: n(p.current_value), cashPnl: n(p.unrealized_pnl), redeemable: false })),
    ...red.filter(p => !seen.has(p.token_id) && seen.add(p.token_id)).map(p => ({ ...base(p), size: n(p.current_size), curPrice: n(p.current_price), initialValue: n(p.avg_price) * n(p.total_size), currentValue: n(p.current_value), cashPnl: n(p.total_pnl), redeemable: true, timestamp: p.last_event_at }))
  ];
  const cl = closed.map(p => ({ ...base(p), totalBought: n(p.total_size), realizedPnl: n(p.realized_pnl), timestamp: p.last_event_at }));
  const src = open[0] || closed[0] || red[0] || {};
  let profile = { name: src.name || null, profileImage: src.profile_image || null };
  if (!profile.name) { try { const p = await get(`${G}/public-profile?address=${a}`); profile = { name: p.name || p.pseudonym || null, profileImage: p.profileImage || null }; } catch (e) {} }
  await writeFile(`data/${a}.json`, JSON.stringify({ address: a, updated: Date.now(), profile, positions, closed: cl }));
  console.log(a, 'listo:', positions.length, 'abiertas/por cobrar,', cl.length, 'cerradas');
}
