// Local test server: serves the site and the /api routes, with orders kept in memory.
// Usage: node scripts/dev-server.mjs   (reads .env if present, port 8888)
// PayHere cannot reach localhost, so notify_url only works on the deployed site or through a tunnel.
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCatalog } from './build-catalog.mjs';
import { memoryStore, redisStore } from '../server/store.mjs';
import { createOrder, payhereNotify, orderStatus, listOrders } from '../server/handlers.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
if (existsSync(root + '.env')) for (const line of readFileSync(root + '.env', 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
}
// Uses your Upstash database if .env has KV_REST_API_URL, otherwise keeps orders in memory.
const mem = memoryStore();
const store = () => (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) ? redisStore(process.env) : mem;
const ctx = () => ({ env: process.env, store, catalog: parseCatalog(readFileSync(root + 'index.html', 'utf8')) });
const PORT = Number(process.env.PORT) || 8888;
const TYPES = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.js': 'text/javascript', '.css': 'text/css' };
const ROUTES = { '/api/order': createOrder, '/api/payhere-notify': payhereNotify, '/api/order-status': orderStatus, '/api/orders': listOrders };

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const route = ROUTES[url.pathname];
  if (route) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks);
    const r = await route(new Request(url, { method: req.method, headers: req.headers, body }), ctx());
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
    console.log(req.method, url.pathname, r.status); return;
  }
  const file = normalize(join(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
  const blocked = /[\\/](server|api|scripts|tests|node_modules|public)[\\/]|[\\/]\.env/.test(file.slice(root.length - 1));
  if (!file.startsWith(normalize(root)) || blocked || !existsSync(file)) { res.writeHead(404); res.end('Not found'); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(readFileSync(file));
}).listen(PORT, () => console.log(`Bloom Bar test server: http://localhost:${PORT}  (PayHere ${process.env.PAYHERE_MERCHANT_ID ? 'merchant ' + process.env.PAYHERE_MERCHANT_ID : 'NOT set up: add .env'})`));
