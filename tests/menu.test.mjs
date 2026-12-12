// Checks the editable menu: what may be saved, what customers see and what they are charged. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as M from '../admin/menu.js';
import { createOrder, menu } from '../server/handlers.mjs';
import { memoryStore } from '../server/store.mjs';
import { withPhotos } from '../scripts/build-catalog.mjs';
import { attention } from '../admin/orders.js';
import { colomboToday, addDays } from '../server/pricing.mjs';
import catalog from '../server/catalog.generated.mjs';

const start = M.startMenu();
const fields = p => M.problems(M.tidy(p), start).map(x => x[0]);
const good = { ...start[0], id: 'new-one', name: 'New One' };
const base = { area: 0, date: addDays(colomboToday(), 5), time: 'Morning, 9 to 12', from: 'Test Person', to: 'Friend', phone: '0771234567', email: 'test@example.com', addr: '1 Test Road', card: '', pay: 'cod' };
const setup = list => { const mem = memoryStore(); return mem.setMenu({ products: list, rev: 1 }).then(() => ({ mem, ctx: { env: { PAYHERE_MODE: 'sandbox', PAYHERE_MERCHANT_ID: '1', PAYHERE_MERCHANT_SECRET: 'x', SITE_URL: 'https://example.com' }, store: () => mem, catalog } })); };
const order = (ctx, extra) => createOrder(new Request('https://example.com/api/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...base, ...extra }) }), ctx);

test('the starting menu is the one in index.html and passes its own checks', () => {
  assert.equal(start.length, catalog.products.length);
  for (const p of start) { assert.deepEqual(M.problems(p, start), [], p.name); assert.equal(p.price, catalog.products.find(x => x.id === p.id).price); }
});

test('recipes keep their order, even though Firebase mixes it up', () => {
  const mixed = start.map(p => ({ ...p, r: Object.fromEntries(Object.entries(p.r).reverse()) }));
  assert.equal(JSON.stringify(M.savedMenu({ products: mixed })), JSON.stringify(start));
  assert.deepEqual(Object.keys(M.tidy({ id: 'x', r: { euc: 9, 'rose-red': 2, tulip: 5 } }).r), ['tulip', 'rose-red', 'euc']);
});

test('mistakes are caught before they are saved', () => {
  assert.deepEqual(fields(good), []);
  assert.deepEqual(fields({ ...good, name: '' }), ['name']);
  assert.deepEqual(fields({ ...good, name: start[1].name.toUpperCase() }), ['name']);
  assert.deepEqual(fields({ ...good, name: 'Your bouquet: 5 roses' }), ['name']);
  for (const price of ['', 0, -5, 99, 10.5, 'abc', 5e6, null]) assert.deepEqual(fields({ ...good, price }), ['price'], String(price));
  for (const r of [{}, { euc: 2 }, { nope: 1 }, { 'rose-red': 0 }, { 'rose-red': 1.5 }, { 'rose-red': '' }, { constructor: 1 }]) assert.deepEqual(fields({ ...good, r }), ['r'], JSON.stringify(r));
  assert.deepEqual(fields({ ...good, notice: 31 }), ['notice']);
  assert.deepEqual(fields({ ...good, group: 'x' }), ['group']);
});

test('new bouquets get a clean id that is never reused', () => {
  assert.equal(M.newId('Amma’s Garden!', []), 'ammas-garden');
  assert.equal(M.newId(start[0].name, start), start[0].id + '-2');
  assert.ok(!M.newId('B Happy', []).startsWith('b-'));
  assert.equal(M.newId('අම්මා', []), '');
});

test('moving a bouquet stays inside its group', () => {
  const group = start[0].group, ids = l => l.filter(p => p.group === group).map(p => p.id), a = ids(start);
  assert.deepEqual(ids(M.move(start, a[0], 1)).slice(0, 2), [a[1], a[0]]);
  assert.deepEqual(M.move(start, a[0], -1), start);
  assert.deepEqual(M.move(start, a.at(-1), 1), start);
});

test('customers never see hidden bouquets or wrapping notes, and broken ones are dropped', async () => {
  const list = start.map((p, i) => i === 0 ? { ...p, hidden: true } : i === 1 ? { ...p, price: -1 } : p);
  const { ctx } = await setup(list);
  const { products } = await (await menu(new Request('https://example.com/api/menu'), ctx)).json();
  assert.equal(products.length, start.length - 2);
  assert.ok(products.every(p => !('how' in p) && !('hidden' in p)));
  const none = await (await menu(new Request('https://example.com/api/menu'), { ...ctx, store: () => memoryStore() })).json();
  assert.equal(none.products, null);
});

test('orders use the saved prices, not the old ones', async () => {
  const p = start[0], { mem, ctx } = await setup([{ ...p, price: 4321 }, { ...start[1], hidden: true }]);
  const items = [{ kind: 'product', id: p.id, q: 2 }], total = 4321 * 2 + catalog.areas[0].fee;
  const d = await (await order(ctx, { items, shown: total })).json();
  assert.equal(d.total, total);
  const saved = await mem.get(d.id);
  assert.equal(saved.lines[0].id, p.id); assert.equal(saved.shown, undefined);
  assert.equal((await order(ctx, { items: [{ kind: 'product', id: start[1].id, q: 1 }] })).status, 400, 'a hidden bouquet cannot be ordered');
});

test('a price that changed while ordering is never charged to a card without asking', async () => {
  const p = start[0], { mem, ctx } = await setup([{ ...p, price: 4321 }]);
  const items = [{ kind: 'product', id: p.id, q: 1 }], shown = 1000;
  const card = await order(ctx, { items, pay: 'card', shown });
  assert.equal(card.status, 409); assert.equal((await card.json()).changed, true); assert.equal((await mem.all()).length, 0);
  const d = await (await order(ctx, { items, shown })).json(), saved = await mem.get(d.id);
  assert.equal(saved.total, 4321 + catalog.areas[0].fee); assert.equal(saved.shown, shown);
  assert.ok(attention([saved], new Date()).some(a => JSON.stringify(a).includes('price changed')));
});

test('photos are added to the built page, and only there', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(withPhotos(html, { 'for-amma': 'For Amma.JPG' }).includes('const PHOTOS = {"for-amma":"For%20Amma.JPG"};'));
  assert.throws(() => withPhotos('no photos here', {}));
});
