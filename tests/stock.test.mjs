// Checks the recipes and the supplier order. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../admin/stock.js';
import { FLOWERS, GROUPS, PRODUCTS } from '../admin/menu.generated.js';

const o = x => ({ id: 'BB-1', date: '2026-12-15', pay: 'cod', status: 'unpaid', stage: 'confirmed', lines: [{ name: 'Classic Six', q: 2 }], ...x });
const none = F.booked([], '2026-12-13', '2026-12-19');
const row = (rows, id) => rows.find(r => r.id === id);

test('every bouquet has a group, wrapping notes and a recipe made from known flowers', () => {
  assert.deepEqual(Object.keys(F.STOCK).sort(), Object.keys(FLOWERS).sort());
  assert.deepEqual(Object.keys(F.MAKING).sort(), PRODUCTS.map(p => p.id).sort());
  for (const p of PRODUCTS) {
    assert.ok(GROUPS.some(g => g[0] === p.group), p.name); assert.ok(F.MAKING[p.id][0], p.name);
    for (const [k, n] of Object.entries(p.r)) assert.ok(FLOWERS[k] && Number.isInteger(n) && n > 0, p.name + ' ' + k);
  }
});

test('adds the extra, rounds up, orders fillers by the bunch and splits the deliveries', () => {
  const rows = F.supplierOrder({ 'classic-six': 4 }, {}, 15, 2); // 24 red roses, 12 sprigs, 8 eucalyptus
  assert.equal(row(rows, 'rose-red').total, 28); assert.equal(row(rows, 'rose-red').each, 14); assert.equal(row(rows, 'rose-red').orderAs, '28 stems');
  assert.equal(row(rows, 'gyp').total, 14); assert.equal(row(rows, 'gyp').orderAs, '2 bunches');
  assert.equal(row(rows, 'euc').total, 10); assert.equal(row(rows, 'euc').orderAs, '1 bunch');
  assert.equal(row(F.supplierOrder({ 'one-rose': 20 }, {}, 15, 1), 'rose-red').total, 23); // exactly 23, not 24
  assert.deepEqual(F.supplierOrder({}, {}, 15, 2), []);
});

test('counts only orders for that week that still have to be made', () => {
  const b = F.booked([o({}), o({ stage: 'new' }), o({ stage: 'cancelled' }), o({ stage: 'delivered' }), o({ stage: 'out_for_delivery' }), o({ pay: 'card', status: 'awaiting_payment' }),
    o({ date: '2026-12-12' }), o({ date: '2026-12-20' }), o({ date: '2026-12-13' }), o({ date: '2026-12-19' })], '2026-12-13', '2026-12-19');
  assert.deepEqual(b.products, { 'classic-six': 8 });
});

test('uses the number expected, or the orders if there are more', () => {
  const b = F.booked([o({})], '2026-12-13', '2026-12-19');
  assert.equal(F.planned({ 'classic-six': 5 }, b)['classic-six'], 5);
  assert.equal(F.planned({ 'classic-six': 1 }, b)['classic-six'], 2);
  assert.equal(F.planned({}, none)['classic-six'], 0);
});

test('counts custom bouquets flower by flower and reports what is not on the stock list', () => {
  const b = F.booked([o({ lines: [{ name: 'Your bouquet: 5 red roses, 1 yellow gerbera, 2 deep red roses, baby\'s breath, cream paper', q: 2 }, { name: 'Old bouquet', q: 1 }] })], '2026-12-13', '2026-12-19');
  assert.deepEqual(b.stems, { 'rose-red': 10, 'gerb-yellow': 2 });
  assert.equal(b.custom, 2); assert.deepEqual(b.unknown, { 'deep red roses': 4, 'Old bouquet': 1 });
  assert.equal(row(F.supplierOrder({}, b.stems, 0, 1), 'rose-red').total, 10);
});

test('the launch week message matches the plan', () => {
  const rows = F.supplierOrder(F.planned(F.LAUNCH, none), {}, 15, 2), msg = F.supplierMessage(rows, 2);
  assert.match(msg, /\*Roses\*\n• Rose \(red\): \d+ stems/); assert.match(msg, /2 deliveries to Matara, about 50% each/);
  assert.ok(!msg.includes('Tulip'));
  assert.ok(!F.supplierMessage(rows, 1).includes('deliveries'));
});
