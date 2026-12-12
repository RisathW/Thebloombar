import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseCatalog } from '../scripts/build-catalog.mjs';
import { priceOrder, OrderError, colomboToday } from '../netlify/lib/pricing.mjs';
import { checkoutHash, amountStr } from '../netlify/lib/payhere.mjs';
import { useTestStore, memoryStore } from '../netlify/lib/store.mjs';
import { createOrder, payhereNotify, orderStatus, listOrders } from '../netlify/lib/handlers.mjs';

const catalog = parseCatalog(readFileSync(new URL('../index.html', import.meta.url), 'utf8'));
const MD5 = s => createHash('md5').update(s).digest('hex').toUpperCase();
const MID = '1211149', SECRET = 'test-secret-not-real', SITE = 'https://bloombar-test.netlify.app';
const today = colomboToday();
const base = { area: 0, date: today, time: 'Morning, 9 to 12', from: 'Nimali Perera', to: 'Amma', phone: '0771234567', email: 'n@example.com', addr: '12 Beach Rd, Matara', card: 'Love you', pay: 'card' };

beforeEach(() => {
  useTestStore(memoryStore());
  Object.assign(process.env, { PAYHERE_MODE: 'sandbox', PAYHERE_MERCHANT_ID: MID, PAYHERE_MERCHANT_SECRET: SECRET, SITE_URL: SITE, ADMIN_KEY: 'admin-test-key' });
});

const post = (path, body, type = 'application/json') => new Request(SITE + path, { method: 'POST', headers: { 'content-type': type }, body });
const notifyBody = (orderId, amount, status = '2', secret = SECRET) => new URLSearchParams({
  merchant_id: MID, order_id: orderId, payment_id: '320025071278', payhere_amount: amount, payhere_currency: 'LKR',
  status_code: status, method: 'VISA', status_message: 'Successfully completed the payment.', card_no: '************1292',
  md5sig: MD5(MID + orderId + amount + 'LKR' + status + MD5(secret))
}).toString();

test('reads the price list from index.html', () => {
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
  const res = await createOrder(post('/api/order', JSON.stringify({ ...base, items: [{ kind: 'product', id: p.id, q: 1 }] })), catalog);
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

  const st = async () => (await (await orderStatus(new Request(SITE + '/api/order-status?id=' + d.id))).json()).status;
  assert.equal(await st(), 'awaiting_payment');

  // A forged notification is refused.
  const forged = await payhereNotify(post('/api/payhere-notify', notifyBody(d.id, f.amount, '2', 'wrong-secret'), 'application/x-www-form-urlencoded'));
  assert.equal(forged.status, 400);
  assert.equal(await st(), 'awaiting_payment');

  // A real one marks it paid.
  const ok = await payhereNotify(post('/api/payhere-notify', notifyBody(d.id, f.amount), 'application/x-www-form-urlencoded'));
  assert.equal(ok.status, 200);
  assert.equal(await st(), 'paid');

  // A late "failed" call does not undo a paid order.
  await payhereNotify(post('/api/payhere-notify', notifyBody(d.id, f.amount, '-2'), 'application/x-www-form-urlencoded'));
  assert.equal(await st(), 'paid');

  // Admin list needs the key.
  assert.equal((await listOrders(new Request(SITE + '/api/orders'))).status, 404);
  const list = await (await listOrders(new Request(SITE + '/api/orders', { headers: { authorization: 'Bearer admin-test-key' } }))).json();
  assert.equal(list[0].id, d.id); assert.equal(list[0].payment.paymentId, '320025071278');
});

test('a signed notify with the wrong amount is not marked paid', async () => {
  const p = catalog.products[0];
  const d = await (await createOrder(post('/api/order', JSON.stringify({ ...base, items: [{ kind: 'product', id: p.id, q: 1 }] })), catalog)).json();
  await payhereNotify(post('/api/payhere-notify', notifyBody(d.id, '1.00'), 'application/x-www-form-urlencoded'));
  const s = await (await orderStatus(new Request(SITE + '/api/order-status?id=' + d.id))).json();
  assert.equal(s.status, 'amount_mismatch');
});

test('card orders are refused when PayHere is not set up', async () => {
  delete process.env.PAYHERE_MERCHANT_SECRET;
  const res = await createOrder(post('/api/order', JSON.stringify({ ...base, items: [{ kind: 'product', id: catalog.products[0].id, q: 1 }] })), catalog);
  assert.equal(res.status, 503);
});
