import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, createVerify, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseCatalog } from '../scripts/build-catalog.mjs';
import { priceOrder, OrderError, colomboToday, addDays } from '../server/pricing.mjs';
import { md5, checkoutHash, amountStr, safeEqual } from '../server/payhere.mjs';
import { memoryStore, firestoreStore, toFields, fromFields } from '../server/store.mjs';
import { webConfig } from '../server/config.mjs';
import { createOrder, payhereNotify, orderStatus, firebaseConfig } from '../server/handlers.mjs';

const catalog = parseCatalog(readFileSync(new URL('../index.html', import.meta.url), 'utf8'));
const built = (await import('../server/catalog.generated.mjs')).default;
const MD5 = s => createHash('md5').update(s).digest('hex').toUpperCase();
const MID = '1211149', SECRET = 'test-secret-not-real', SITE = 'https://thebloombar.pages.dev';
const today = colomboToday();
const base = { area: 0, date: today, time: 'Morning, 9 to 12', from: 'Nimali Perera', to: 'Amma', phone: '0771234567', email: 'n@example.com', addr: '12 Beach Rd, Matara', card: 'Love you', pay: 'card' };

let ctx, mem;
beforeEach(() => {
  mem = memoryStore();
  ctx = { env: { PAYHERE_MODE: 'sandbox', PAYHERE_MERCHANT_ID: MID, PAYHERE_MERCHANT_SECRET: SECRET, SITE_URL: SITE }, store: () => mem, catalog };
});

const post = (path, body, type = 'application/json') => new Request(SITE + path, { method: 'POST', headers: { 'content-type': type }, body });
const FORM = 'application/x-www-form-urlencoded';
const notifyBody = (orderId, amount, status = '2', secret = SECRET) => new URLSearchParams({
  merchant_id: MID, order_id: orderId, payment_id: '320025071278', payhere_amount: amount, payhere_currency: 'LKR',
  status_code: status, method: 'VISA', status_message: 'Successfully completed the payment.', card_no: '************1292',
  md5sig: MD5(MID + orderId + amount + 'LKR' + status + MD5(secret))
}).toString();
const status = async (id, c = ctx) => (await (await orderStatus(new Request(SITE + '/api/order-status?id=' + id), c)).json()).status;
const order = (extra = {}, c = ctx) => createOrder(post('/api/order', JSON.stringify({ ...base, items: [{ kind: 'product', id: catalog.products[0].id, q: 1 }], ...extra })), c);

test('reads the price list from index.html, and the server copy matches it', () => {
  assert.deepEqual(built, catalog);
  assert.ok(catalog.products.length > 0);
  assert.ok(catalog.areas.some(a => a.district === 'Collect'));
  assert.equal(catalog.stems.find(s => s.id === 'red').price, 300);
});

test('our MD5 matches Node’s, including Sinhala/Tamil text and long input', () => {
  const samples = ['', 'a', 'abc', 'message digest', 'ආයුබෝවන් வணக்கம்', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'y'.repeat(1000)];
  for (let i = 0; i < 50; i++) samples.push(randomBytes(i * 7).toString('base64'));
  for (const s of samples) assert.equal(md5(s), MD5(s), JSON.stringify(s.slice(0, 20)));
});

test('constant-time compare', () => {
  assert.ok(safeEqual('abc', 'abc'));
  assert.ok(!safeEqual('abc', 'abd')); assert.ok(!safeEqual('abc', 'abcd')); assert.ok(!safeEqual('', ''));
});

test('prices a bouquet and delivery from the server price list, ignoring any price sent', () => {
  const p = catalog.products[0];
  const o = priceOrder(catalog, { ...base, items: [{ kind: 'product', id: p.id, q: 2, price: 1 }] });
  assert.equal(o.sub, p.price * 2);
  assert.equal(o.total, p.price * 2 + catalog.areas[0].fee);
});

test('prices a make-your-own bouquet the same way the page does', () => {
  const o = priceOrder(catalog, { ...base, items: [{ kind: 'mix', stems: { red: 6, white: 3, blush: 3 }, touches: ['g'], wrap: 'cream', q: 1 }] });
  assert.equal(o.lines[0].unit, 12 * 300 + catalog.wrapFee.cream + catalog.touches.find(t => t.id === 'g').price);
  const one = priceOrder(catalog, { ...base, items: [{ kind: 'mix', stems: { red: 1 }, touches: ['g'], wrap: 'cream', q: 1 }] });
  assert.equal(one.lines[0].unit, 300);
});

test('rejects bad orders', () => {
  const p = catalog.products[0].id;
  const bad = [
    { ...base, items: [] },
    { ...base, items: [{ kind: 'product', id: 'nope', q: 1 }] },
    { ...base, items: [{ kind: 'product', id: p, q: 0 }] },
    { ...base, items: [{ kind: 'product', id: p, q: 1.5 }] },
    { ...base, items: [{ kind: 'mix', stems: { red: 999 }, wrap: 'cream', q: 1 }] },
    { ...base, items: [{ kind: 'mix', stems: { fake: 2 }, wrap: 'cream', q: 1 }] },
    { ...base, area: 999, items: [{ kind: 'product', id: p, q: 1 }] },
    { ...base, date: '2020-01-01', items: [{ kind: 'product', id: p, q: 1 }] },
    { ...base, email: 'nope', items: [{ kind: 'product', id: p, q: 1 }] }
  ];
  for (const b of bad) assert.throws(() => priceOrder(catalog, b), OrderError);
});

test('checkout hash follows the PayHere formula', () => {
  assert.equal(amountStr(4200), '4200.00');
  assert.equal(amountStr(1234.5), '1234.50');
  assert.equal(checkoutHash({ merchantId: MID, orderId: 'BB-1', amount: 4200, currency: 'LKR', secret: SECRET }),
    MD5(MID + 'BB-1' + '4200.00' + 'LKR' + MD5(SECRET)));
});

test('full card flow: order, PayHere notify, status, and admin stage is kept', async () => {
  const p = catalog.products[0];
  const res = await order();
  assert.equal(res.status, 200);
  const d = await res.json(), f = d.checkout.fields;
  assert.equal(d.checkout.url, 'https://sandbox.payhere.lk/pay/checkout');
  assert.match(d.id, /^BB-\d{6}-[A-Z0-9]{8}$/);
  assert.equal(f.amount, amountStr(p.price + catalog.areas[0].fee));
  assert.equal(f.hash, MD5(MID + d.id + f.amount + 'LKR' + MD5(SECRET)));
  assert.equal(f.notify_url, SITE + '/api/payhere-notify');
  assert.equal(f.return_url, SITE + '/thank-you.html?order=' + d.id);
  assert.equal(f.first_name, 'Nimali'); assert.equal(f.last_name, 'Perera');
  assert.ok(!JSON.stringify(d).includes(SECRET), 'secret must never be sent to the browser');
  assert.equal((await mem.get(d.id)).stage, 'new');

  assert.equal(await status(d.id), 'awaiting_payment');
  // The shop moves it on in the admin panel before PayHere's call arrives.
  await mem.update(d.id, { stage: 'confirmed', stageBy: 'ramudi@example.com' });

  const forged = await payhereNotify(post('/api/payhere-notify', notifyBody(d.id, f.amount, '2', 'wrong-secret'), FORM), ctx);
  assert.equal(forged.status, 400);
  assert.equal(await status(d.id), 'awaiting_payment');

  const ok = await payhereNotify(post('/api/payhere-notify', notifyBody(d.id, f.amount), FORM), ctx);
  assert.equal(ok.status, 200);
  assert.equal(await status(d.id), 'paid');
  const saved = await mem.get(d.id);
  assert.equal(saved.stage, 'confirmed', 'payment update must not overwrite the admin stage');
  assert.equal(saved.payment.paymentId, '320025071278');

  await payhereNotify(post('/api/payhere-notify', notifyBody(d.id, f.amount, '-2'), FORM), ctx);
  assert.equal(await status(d.id), 'paid', 'a late failed call does not undo a paid order');
});

test('cash and bank orders are saved without PayHere', async () => {
  const d = await (await order({ pay: 'cod', from: '', email: '' })).json();
  assert.ok(!d.checkout);
  const o = await mem.get(d.id);
  assert.equal(o.status, 'unpaid'); assert.equal(o.payLabel, 'Cash on delivery'); assert.equal(o.stage, 'new');
});

test('a signed notify with the wrong amount is not marked paid', async () => {
  const d = await (await order()).json();
  await payhereNotify(post('/api/payhere-notify', notifyBody(d.id, '1.00'), FORM), ctx);
  assert.equal(await status(d.id), 'amount_mismatch');
});

test('card orders are refused when PayHere is not set up', async () => {
  delete ctx.env.PAYHERE_MERCHANT_SECRET;
  assert.equal((await order()).status, 503);
});

test('a storage failure gives a friendly error, not a crash', async () => {
  const res = await order({}, { ...ctx, store: () => { throw new Error('Order storage is not set up'); } });
  assert.equal(res.status, 500);
  assert.match((await res.json()).error, /WhatsApp/);
});

test('Firebase web config is read from the pasted firebaseConfig block', async () => {
  const pasted = `const firebaseConfig = {\n  apiKey: "AIzaFake",\n  authDomain: "bloombar.firebaseapp.com",\n  projectId: "bloombar",\n  storageBucket: "bloombar.firebasestorage.app",\n  messagingSenderId: "123",\n  appId: "1:123:web:abc"\n};`;
  assert.deepEqual(webConfig({ FIREBASE_WEB_CONFIG: pasted }), { apiKey: 'AIzaFake', authDomain: 'bloombar.firebaseapp.com', projectId: 'bloombar', storageBucket: 'bloombar.firebasestorage.app', messagingSenderId: '123', appId: '1:123:web:abc' });
  assert.equal(webConfig({ FIREBASE_WEB_CONFIG: '{"apiKey":"k","authDomain":"d","projectId":"p"}' }).projectId, 'p');
  assert.equal(webConfig({}), null);
  assert.equal((await firebaseConfig(new Request(SITE + '/api/firebase-config'), { env: {} })).status, 404);
});

test('Firestore values round-trip', () => {
  const o = { id: 'BB-1', total: 4500, ok: true, none: null, half: 1.5, lines: [{ name: 'Rose', q: 2 }], payment: { method: 'VISA' } };
  assert.deepEqual(fromFields(JSON.parse(JSON.stringify(toFields(o)))), o);
});

test('Firestore store signs in with the service account and saves, reads and updates orders', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const sa = { project_id: 'bloombar-test', client_email: 'site@bloombar-test.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
  const docs = new Map(); let tokenCalls = 0, savedMenu = null;
  const fakeFetch = async (url, init = {}) => {
    const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
    if (url === 'https://oauth2.googleapis.com/token') {
      tokenCalls++;
      const jwt = new URLSearchParams(init.body.toString()).get('assertion');
      const [h, c, s] = jwt.split('.');
      const ok = createVerify('RSA-SHA256').update(h + '.' + c).verify(publicKey, Buffer.from(s, 'base64url'));
      const claims = JSON.parse(Buffer.from(c, 'base64url'));
      assert.ok(ok, 'JWT signature must verify with the service account key');
      assert.equal(claims.iss, sa.client_email); assert.equal(claims.scope, 'https://www.googleapis.com/auth/datastore');
      return reply({ access_token: 'ya29.fake', expires_in: 3600 });
    }
    assert.equal(init.headers.authorization, 'Bearer ya29.fake');
    const u = new URL(url);
    if (decodeURIComponent(u.pathname) === '/v1/projects/bloombar-test/databases/(default)/documents/menu/current') return savedMenu ? reply({ fields: toFields(savedMenu) }) : reply({ error: { message: 'not found' } }, 404);
    const prefix = '/v1/projects/bloombar-test/databases/(default)/documents/orders/';
    assert.ok(decodeURIComponent(u.pathname).startsWith(prefix), u.pathname);
    const id = decodeURIComponent(u.pathname).slice(prefix.length);
    if (!init.method || init.method === 'GET') return docs.has(id) ? reply({ fields: docs.get(id) }) : reply({ error: { message: 'not found' } }, 404);
    const body = JSON.parse(init.body);
    if (u.searchParams.get('currentDocument.exists') === 'false') { if (docs.has(id)) return reply({ error: { message: 'exists' } }, 409); docs.set(id, body.fields); }
    else { const mask = u.searchParams.getAll('updateMask.fieldPaths'); assert.ok(mask.length); const cur = docs.get(id); for (const k of mask) cur[k] = body.fields[k]; }
    return reply({ name: id, fields: docs.get(id) });
  };
  const env = { ...ctx.env, FIREBASE_SERVICE_ACCOUNT: JSON.stringify(sa) };
  const fctx = { env, catalog, store: () => firestoreStore(env, fakeFetch) };

  const d = await (await order({}, fctx)).json();
  assert.ok(d.checkout, JSON.stringify(d));
  docs.get(d.id).stage = { stringValue: 'confirmed' }; // admin panel change
  assert.equal((await payhereNotify(post('/api/payhere-notify', notifyBody(d.id, d.checkout.fields.amount), FORM), fctx)).status, 200);
  assert.equal(await status(d.id, fctx), 'paid');
  const saved = fromFields(docs.get(d.id));
  assert.equal(saved.stage, 'confirmed'); assert.equal(saved.total, d.total); assert.equal(saved.lines[0].q, 1);
  assert.equal(tokenCalls, 1, 'the Google token is reused, not fetched for every call');

  savedMenu = { products: [{ id: 'a', price: 5 }], rev: 1 };
  assert.deepEqual(await fctx.store().getMenu(), savedMenu, 'reads the menu saved in the dashboard');

  assert.throws(() => firestoreStore({}), /FIREBASE_SERVICE_ACCOUNT/);
  assert.throws(() => firestoreStore({ FIREBASE_SERVICE_ACCOUNT: 'not json' }), /valid JSON/);
});

test('pre-order bouquets need their days of notice, on the server too', () => {
  const tulip = catalog.products.find(p => p.id === 'tulip-dream');
  assert.equal(tulip.notice, 3);
  const items = [{ kind: 'product', id: 'tulip-dream', q: 1 }, { kind: 'product', id: 'grand-success', q: 1 }];
  assert.throws(() => priceOrder(catalog, { ...base, items }), /Tulip Dream needs 3 days' notice/);
  assert.throws(() => priceOrder(catalog, { ...base, date: addDays(today, 2), items }), OrderError);
  assert.equal(priceOrder(catalog, { ...base, date: addDays(today, 3), items }).sub, 16000);
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
});

test('the draft menu from the brief is loaded (no sample bouquets)', () => {
  assert.equal(catalog.products.length, 21);
  const price = id => catalog.products.find(p => p.id === id).price;
  assert.equal(price('one-rose'), 750); assert.equal(price('forever-yours'), 6500); assert.equal(price('tiny-hooray'), 1500);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(!/Sample bouquets|prices are samples|fees are samples/.test(html), 'no "sample" wording left on the shop');
  for (const page of ['privacy.html', 'refunds.html', 'terms.html']) assert.ok(html.includes(`href="${page}"`), page + ' is linked');
});
