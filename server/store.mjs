// Order storage. In production: Upstash Redis over its REST API (plain fetch, so the same code
// runs on Vercel and on Cloudflare). For tests and the local server: an in-memory store.
import { randomBytes } from 'node:crypto';

// e.g. BB-261212-7KQ2M9XA (date in Colombo time + 8 random characters)
const ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export function newOrderId(now = new Date()) {
  const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: '2-digit', month: '2-digit', day: '2-digit' }).format(now).replace(/-/g, '');
  const r = [...randomBytes(8)].map(b => ABC[b % ABC.length]).join('');
  return `BB-${d}-${r}`;
}

// Vercel's Upstash integration sets KV_REST_API_URL / KV_REST_API_TOKEN;
// an Upstash database made directly gives UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN.
export function redisStore(env) {
  const url = (env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const token = (env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url || !token) throw new Error('Order storage is not set up: connect an Upstash Redis database (KV_REST_API_URL and KV_REST_API_TOKEN).');
  const cmd = async (...args) => {
    const r = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(args) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.error) throw new Error(`Order storage error: ${d.error || r.status}`);
    return d.result;
  };
  return {
    async get(id) { const v = await cmd('GET', 'order:' + id); return v ? JSON.parse(v) : null; },
    async put(order) {
      await cmd('SET', 'order:' + order.id, JSON.stringify(order));
      await cmd('ZADD', 'orders', String(Date.parse(order.createdAt)), order.id);
    },
    async list(limit = 200) {
      const ids = await cmd('ZRANGE', 'orders', '0', String(limit - 1), 'REV');
      if (!ids || !ids.length) return [];
      const vals = await cmd('MGET', ...ids.map(id => 'order:' + id));
      return vals.filter(Boolean).map(v => JSON.parse(v));
    }
  };
}

export function memoryStore() {
  const m = new Map();
  return {
    async get(id) { return m.has(id) ? JSON.parse(m.get(id)) : null; },
    async put(order) { m.set(order.id, JSON.stringify(order)); },
    async list(limit = 200) {
      return [...m.values()].map(v => JSON.parse(v)).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, limit);
    }
  };
}
