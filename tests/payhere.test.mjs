import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseCatalog } from '../scripts/build-catalog.mjs';
import { priceOrder, OrderError, colomboToday } from '../server/pricing.mjs';
import { checkoutHash, amountStr } from '../server/payhere.mjs';
import { memoryStore, redisStore } from '../server/store.mjs';
import { createOrder, payhereNotify, orderStatus, listOrders } from '../server/handlers.mjs';

const catalog = parseCatalog(readFileSync(new URL('../index.html', import.meta.url), 'utf8'));
const built = (await import('../server/catalog.generated.mjs')).default;
const MD5 = s => createHash('md5').update(s).digest('hex').toUpperCase();
const MID = '1211149', SECRET = 'test-secret-not-real', SITE = 'https://thebloombar.vercel.app';
const today = colomboToday();
const base = { area: 0, date: today, time: 'Morning, 9 to 12', from: 'Nimali Perera', to: 'Amma', phone: '0771234567', email: 'n@example.com', addr: '12 Beach Rd, Matara', card: 'Love you', pay: 'card' };

let ctx;
beforeEach(() => {
  const store = memoryStore();
  ctx = { env: { PAYHERE_MODE: 'sandbox', PAYHERE_MERCHANT_ID: MID, PAYHERE_MERCHANT_SECRET: SECRET, SITE_URL: SITE, ADMIN_KEY: 'admin-test-key' }, store: () => store, catalog };
});

const post = (path, body, type = 'application/json') => new Request(SITE + path, { method: 'POST', headers: { 'content-type': type }, body });
const notifyBody = (orderId, amount, status = '2', secret = SECRET) => new URLSearchParams({
  merchant_id: MID, order_id: orderId, payment_id: '320025071278', payhere_amount: amount, payhere_currency: 'LKR',
  status_code: status, method: 'VISA', status_message: 'Successfully completed the payment.', card_no: '************1292',
  md5sig: MD5(MID + orderId + amount + 'LKR' + status + MD5(secret))
}).toString();

test('reads the price list from index.html, and the server copy matches it', () => {
  assert.deepEqual(built, catalog);
  assert.ok(catalog.products.length > 0);
  assert.ok(catalog.areas.some(a => a.district === 'Collect'));
  assert.equal(catalog.stems.find(s => s.id === 'red').price, 300);
});

test('prices a bouquet and delivery from the server price list, ignoring any price sent', () => {
  const p = catalog.products[0];
  const o = priceOrder(catalog, { ...base, items: [{ kind: 'product', id: p.id, q: 2, price: 1 }] });
  assert.equal(o.sub, p.price * 2);
  assert.equal(o.total, p.price * 2 + catalog.areas[0].fee);
});

test('prices a make-your-own bouquet the same way the page does', () => {
  // The builder's default: 6 red, 3 white, 3 blush, baby's breath, cream paper.
  const o = priceOrder(catalog, { ...base, items: [{ kind: 'mix', stems: { red: 6, white: 3, blush: 3 }, touches: ['g'], wrap: 'cream', q: 1 }] });
  const want = 12 * 300 + catalog.wrapFee.cream + catalog.touches.find(t => t.id === 'g').price;
  assert.equal(o.lines[0].unit, want);
  // A single stem has no paper or touches.
  const one = priceOrder(catalog, { ...base, items: [{ kind: 'mix', stems: { red: 1 }, touches: ['g'], wrap: 'cream', q: 1 }] });
  assert.equal(one.lines[0].unit, 300);
});

test('rejects bad orders', () => {
  const bad = [
    { ...base, items: [] },
    { ...base, items: [{ kind: 'product', id: 'nope', q: 1 }] },
    { ...base, items: [{ kind: 'product', id: catalog.products[0].id, q: 0 }] },
    { ...base, items: [{ kind: 'product', id: catalog.products[0].id, q: 1.5 }] },
    { ...base, items: [{ kind: 'mix', stems: { red: 999 }, wrap: 'cream', q: 1 }] },
    { ...base, items: [{ kind: 'mix', stems: { fake: 2 }, wrap: 'cream', q: 1 }] },
    { ...base, area: 999, items: [{ kind: 'product', id: catalog.products[0].id, q: 1 }] },
    { ...base, date: '2020-01-01', items: [{ kind: 'product', id: catalog.products[0].id, q: 1 }] },
    { ...base, email: 'nope', items: [{ kind: 'product', id: catalog.products[0].id, q: 1 }] }
  ];
  for (const b of bad) assert.throws(() => priceOrder(catalog, b), OrderError);
});

test('checkout hash follows the PayHere formula', () => {
  assert.equal(amountStr(4200), '4200.00');
  assert.equal(amountStr(1234.5), '1234.50');
  assert.equal(checkoutHash({ merchantId: MID, orderId: 'BB-1', amount: 4200, currency: 'LKR', secret: SECRET }),
    MD5(MID + 'BB-1' + '4200.00' + 'LKR' + MD5(SECRET)));
});

test('full card flow: order, PayHere notify, status', async () => {
  const p = catalog.products[0];
  const res = await createOrder(post('/api/order', JSON.stringify({ ...base, items: [{ kind: 'product', id: p.id, q: 1 }] })), ctx);
  assert.equal(res.status, 200);
  const d = await res.json();
  const f = d.checkout.fields;
  assert.equal(d.checkout.url, 'https://sandbox.payhere.lk/pay/checkout');
  assert.match(d.id, /^BB-\d{6}-[A-Z0-9]{8}$/);
  assert.equal(f.amount, amountStr(p.price + catalog.areas[0].fee));
  assert.equal(f.hash, MD5(MID + d.id + f.amount + 'LKR' + MD5(SECRET)));
  assert.equal(f.notify_url, SITE + '/api/payhere-notify');
  assert.equal(f.first_name, 'Nimali'); assert.equal(f.last_name, 'Perera');
  assert.ok(!JSON.stringify(d).includes(SECRET), 'secret must never be sent to the browser');

  const st = async () => (await (await orderStatus(new Request(SITE + '/api/order-status?id=' + d.id), ctx)).json()).status;
  assert.equal(await st(), 'awaiting_payment');

  // A forged notification is refused.
  const forged = await payhereNotify(post('/api/payhere-notify', notifyBody(d.id, f.amount, '2', 'wrong-secret'), 'application/x-www-form-urlencoded'), ctx);
  assert.equal(forged.status, 400);
  assert.equal(await st(), 'awaiting_payment');

  // A real one marks it paid.
  const ok = await payhereNotify(post('/api/payhere-notify', notifyBody(d.id, f.amount), 'application/x-www-form-urlencoded'), ctx);
  assert.equal(ok.status, 200);
  assert.equal(await st(), 'paid');

  // A late "failed" call does not undo a paid order.
  await payhereNotify(post('/api/payhere-notify', notifyBody(d.id, f.amount, '-2'), 'application/x-www-form-urlencoded'), ctx);
  assert.equal(await st(), 'paid');

  // Admin list needs the key.
  assert.equal((await listOrders(new Request(SITE + '/api/orders'), ctx)).status, 404);
  const list = await (await listOrders(new Request(SITE + '/api/orders', { headers: { authorization: 'Bearer admin-test-key' } }), ctx)).json();
  assert.equal(list[0].id, d.id); assert.equal(list[0].payment.paymentId, '320025071278');
});

test('a signed notify with the wrong amount is not marked paid', async () => {
  const p = catalog.products[0];
  const d = await (await createOrder(post('/api/order', JSON.stringify({ ...base, items: [{ kind: 'product', id: p.id, q: 1 }] })), ctx)).json();
  await payhereNotify(post('/api/payhere-notify', notifyBody(d.id, '1.00'), 'application/x-www-form-urlencoded'), ctx);
  const s = await (await orderStatus(new Request(SITE + '/api/order-status?id=' + d.id), ctx)).json();
  assert.equal(s.status, 'amount_mismatch');
});

test('card orders are refused when PayHere is not set up', async () => {
  delete ctx.env.PAYHERE_MERCHANT_SECRET;
  const res = await createOrder(post('/api/order', JSON.stringify({ ...base, items: [{ kind: 'product', id: catalog.products[0].id, q: 1 }] })), ctx);
  assert.equal(res.status, 503);
});

test('Upstash Redis store saves, reads and lists orders through the REST API', async () => {
  // A tiny fake Upstash: checks the token and answers the commands the store sends.
  const kv = new Map(), z = new Map(), seen = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    assert.equal(url, 'https://fake.upstash.io');
    assert.equal(init.headers.authorization, 'Bearer tok');
    const [cmd, ...a] = JSON.parse(init.body); seen.push(cmd);
    const out = r => new Response(JSON.stringify({ result: r }));
    if (cmd === 'SET') { kv.set(a[0], a[1]); return out('OK'); }
    if (cmd === 'GET') return out(kv.get(a[0]) ?? null);
    if (cmd === 'ZADD') { z.set(a[2], Number(a[1])); return out(1); }
    if (cmd === 'ZRANGE') { assert.equal(a[3], 'REV'); return out([...z].sort((x, y) => y[1] - x[1]).map(x => x[0])); }
    if (cmd === 'MGET') return out(a.map(k => kv.get(k) ?? null));
    return new Response(JSON.stringify({ error: 'unknown command' }), { status: 400 });
  };
  try {
    assert.throws(() => redisStore({}), /not set up/);
    const env = { ...ctx.env, KV_REST_API_URL: 'https://fake.upstash.io/', KV_REST_API_TOKEN: 'tok' };
    const rctx = { env, store: () => redisStore(env), catalog };
    const d = await (await createOrder(post('/api/order', JSON.stringify({ ...base, items: [{ kind: 'product', id: catalog.products[0].id, q: 1 }] })), rctx)).json();
    const ok = await payhereNotify(post('/api/payhere-notify', notifyBody(d.id, d.checkout.fields.amount), 'application/x-www-form-urlencoded'), rctx);
    assert.equal(ok.status, 200);
    const s = await (await orderStatus(new Request(SITE + '/api/order-status?id=' + d.id), rctx)).json();
    assert.equal(s.status, 'paid');
    const list = await (await listOrders(new Request(SITE + '/api/orders?key=admin-test-key'), rctx)).json();
    assert.equal(list.length, 1); assert.equal(list[0].id, d.id);
    assert.deepEqual([...new Set(seen)].sort(), ['GET', 'MGET', 'SET', 'ZADD', 'ZRANGE']);
  } finally { globalThis.fetch = realFetch; }
});

test('a storage failure gives a friendly error, not a crash', async () => {
  const broken = { ...ctx, store: () => { throw new Error('Order storage is not set up'); } };
  const res = await createOrder(post('/api/order', JSON.stringify({ ...base, items: [{ kind: 'product', id: catalog.products[0].id, q: 1 }] })), broken);
  assert.equal(res.status, 500);
  assert.match((await res.json()).error, /WhatsApp/);
});
