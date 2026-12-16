// Local test server: serves the site, the admin panel and the /api routes.
// Usage: node scripts/dev-server.mjs   (reads .env if present, port 8888)
// PayHere cannot reach localhost, so notify_url only works on the deployed site or through a tunnel.
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCatalog, withPhotos } from './build-catalog.mjs';
import { fillHeaders, headersFor } from './headers.mjs';
import { fillAreas } from './seo.mjs';
import { memoryStore, firestoreStore } from '../server/store.mjs';
import { createOrder, payhereNotify, orderStatus, firebaseConfig, menu } from '../server/handlers.mjs';
import { MOCK_CONFIG, MOCK_MODULES } from './admin-mock.mjs';
import { demoOrders } from './demo-orders.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
if (existsSync(root + '.env')) for (const line of readFileSync(root + '.env', 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
}
// Uses your Firestore if .env has FIREBASE_SERVICE_ACCOUNT, otherwise keeps orders in memory.
const mem = memoryStore();
// Demo mode always uses memory, so made-up orders never reach your real Firebase.
const MOCK = process.env.ADMIN_MOCK === '1' || process.argv.includes('--demo');
const store = () => !MOCK && process.env.FIREBASE_SERVICE_ACCOUNT ? firestoreStore(process.env) : mem;
const ctx = () => ({ env: process.env, store, catalog: parseCatalog(readFileSync(root + 'index.html', 'utf8')) });
const PORT = Number(process.env.PORT) || 8888;
const TYPES = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
if (MOCK) {
  process.env.FIREBASE_WEB_CONFIG = JSON.stringify(MOCK_CONFIG);
  for (const o of demoOrders(parseCatalog(readFileSync(root + 'index.html', 'utf8')))) await mem.create(o);
}
const ROUTES = { '/api/order': createOrder, '/api/payhere-notify': payhereNotify, '/api/order-status': orderStatus, '/api/firebase-config': firebaseConfig, '/api/menu': menu };

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (MOCK && url.pathname.startsWith('/__mock/')) { // admin panel try-out only
    const name = url.pathname.slice(8);
    if (MOCK_MODULES[name]) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(MOCK_MODULES[name]); return; }
    if (name === 'orders') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify((await mem.all()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)))); return; }
    if (name === 'menu') {
      if (req.method === 'POST') { const chunks = []; for await (const c of req) chunks.push(c); const d = JSON.parse(Buffer.concat(chunks)), now = await mem.getMenu(); const ok = d.rev === (now ? now.rev + 1 : 1); if (ok) await mem.setMenu(d); res.writeHead(ok ? 200 : 403); res.end(); return; }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(await mem.getMenu())); return;
    }
    if (name.startsWith('orders/')) { const chunks = []; for await (const c of req) chunks.push(c); await mem.update(name.slice(7), JSON.parse(Buffer.concat(chunks))); res.end('ok'); return; }
  }
  const route = ROUTES[url.pathname];
  if (route) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks);
    const r = await route(new Request(url, { method: req.method, headers: req.headers, body }), ctx());
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
    console.log(req.method, url.pathname, r.status); return;
  }
  let file = normalize(join(root, url.pathname === '/' ? 'index.html' : url.pathname.endsWith('/') ? decodeURIComponent(url.pathname) + 'index.html' : decodeURIComponent(url.pathname)));
  if (!existsSync(file) && !extname(file) && existsSync(file + '.html')) file += '.html'; // /privacy -> privacy.html, as Cloudflare does
  const blocked = /[\\/](server|api|scripts|tests|node_modules|public)[\\/]|[\\/]\./.test(file.slice(root.length - 1));
  if (!file.startsWith(normalize(root)) || blocked || !existsSync(file)) { res.writeHead(404); res.end('Not found'); return; }
  if (statSync(file).isDirectory()) { // /admin -> /admin/, as Cloudflare does
    if (url.pathname.endsWith('/') || !existsSync(join(file, 'index.html'))) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(302, { location: '/' + url.pathname.replace(/^\/+/, '') + '/' }); res.end(); return;
  }
  let out = readFileSync(file);
  if (file === normalize(root + 'index.html')) out = withPhotos(String(out));
  if (file === normalize(root + 'delivery.html')) out = fillAreas(String(out), readFileSync(root + 'index.html', 'utf8'));
  if (MOCK && file.endsWith(normalize('admin/index.html'))) out = String(out).replaceAll('https://www.gstatic.com/firebasejs/${V}/', '/__mock/');
  // The same security headers as on Cloudflare, so a blocked script shows up here first.
  const page = file.endsWith('.html') ? [String(out)] : [];
  const extra = headersFor(fillHeaders(readFileSync(root + '_headers', 'utf8'), { site: page, admin: page }), url.pathname);
  res.writeHead(200, { ...extra, 'content-type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(out);
}).listen(PORT, () => console.log(`Bloom Bar test server: http://localhost:${PORT}  (PayHere ${process.env.PAYHERE_MERCHANT_ID ? 'merchant ' + process.env.PAYHERE_MERCHANT_ID : 'NOT set up: add .env'})`));
