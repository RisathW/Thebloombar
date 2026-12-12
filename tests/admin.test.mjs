// Checks the admin dashboard's lists and numbers. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../admin/orders.js';

const NOW = new Date('2026-12-12T07:30:00Z'); // 1 PM in Colombo
const o = x => ({ id: 'BB-1', createdAt: '2026-12-12T03:00:00Z', date: '2026-12-13', time: 'Evening, 4 to 7', pay: 'cod', status: 'unpaid', stage: 'confirmed', total: 1000,
  addr: '1 Beach Road', phone: '0771234567', area: 'Matara town', district: 'Matara district', lines: [{ name: 'Classic Six', q: 1, total: 1000 }], ...x });
const why = x => A.attention([o(x)], NOW)[0]?.why;

test('uses the Colombo day, not the computer’s', () => {
  assert.equal(A.colomboDate(new Date('2026-12-12T19:00:00Z')), '2026-12-13');
  assert.equal(A.colomboHour(new Date('2026-12-12T18:30:00Z')), 0);
  assert.equal(A.addDays('2026-12-31', 1), '2027-01-01');
});

test('an unpaid card order is never in the to-do, delivery or sales lists', () => {
  for (const status of ['awaiting_payment', 'pending', 'failed', 'cancelled', 'amount_mismatch', 'chargedback']) {
    const x = o({ pay: 'card', status });
    assert.equal(A.isOpen(x), false); assert.equal(A.isSale(x), false); assert.equal(A.nextStep(x), null);
    assert.deepEqual(A.onDate([x], x.date), []);
  }
});

test('cash orders count as sales only after the shop confirms them; paid card orders at once', () => {
  assert.equal(A.isSale(o({ stage: 'new' })), false);
  assert.equal(A.isSale(o({})), true);
  assert.equal(A.isSale(o({ stage: 'new', pay: 'card', status: 'paid' })), true);
  assert.equal(A.isSale(o({ stage: 'cancelled', pay: 'card', status: 'paid' })), false);
});

test('next step follows the order, with the right words for collection', () => {
  assert.deepEqual(['new', 'confirmed', 'out_for_delivery'].map(stage => A.nextStep(o({ stage }))[0]), ['confirmed', 'out_for_delivery', 'delivered']);
  assert.equal(A.nextStep(o({ district: 'Collect' }))[1], 'Ready to collect');
  assert.equal(A.nextStep(o({ stage: 'delivered' })), null);
  assert.equal(A.nextStep(o({ stage: undefined }))[0], 'confirmed');
});

test('needs attention: the right reason, and nothing for a healthy order', () => {
  assert.equal(why({}), undefined);
  assert.match(why({ date: '2026-12-11' }), /day has passed/);
  assert.match(why({ date: '2026-12-12', time: 'Morning, 9 to 12' }), /morning delivery time/);
  assert.equal(why({ date: '2026-12-12', time: 'Afternoon, 12 to 4' }), undefined);
  assert.match(why({ stage: 'new' }), /tomorrow and not confirmed/);
  assert.equal(why({ stage: 'new', date: '2026-12-20' }), undefined);
  assert.match(why({ addr: '' }), /No delivery address/);
  assert.equal(why({ addr: '', district: 'Collect' }), undefined);
  assert.match(why({ pay: 'card', status: 'amount_mismatch' }), /wrong amount/);
  assert.match(why({ pay: 'card', status: 'paid', stage: 'cancelled', stageAt: '2026-12-11T00:00:00Z' }), /refund/);
  assert.equal(why({ pay: 'card', status: 'awaiting_payment', date: '2026-12-01' }), undefined);
  const list = A.attention([o({ addr: '' }), o({ pay: 'card', status: 'amount_mismatch' }), o({ date: '2026-12-11' })], NOW);
  assert.deepEqual(list.map(x => x.rank), [0, 1, 3]);
});

test('what to make adds up the same bouquet across orders', () => {
  assert.deepEqual(A.toMake([o({}), o({ lines: [{ name: 'Classic Six', q: 2 }, { name: 'For Amma', q: 1 }] })]), [{ name: 'Classic Six', q: 3 }, { name: 'For Amma', q: 1 }]);
});

test('search finds names, numbers in any style, and order numbers', () => {
  const x = o({ id: 'BB-261212-ABCD2345', from: 'Nimal' });
  for (const q of ['nimal', 'abcd', '077 123 4567', '+94771234567', 'classic', '']) assert.ok(A.matches(x, q), q);
  for (const q of ['kamal', '0719999999']) assert.ok(!A.matches(x, q), q);
});

test('sales: totals, comparison and bars all agree', () => {
  const list = [o({ total: 1000 }), o({ total: 3000, createdAt: '2026-12-06T05:00:00Z' }), o({ total: 2000, createdAt: '2026-12-05T05:00:00Z' }), o({ total: 9000, stage: 'cancelled' })];
  const s = A.sales(list, 7, NOW);
  assert.equal(s.total, 4000); assert.equal(s.count, 2); assert.equal(s.avg, 2000); assert.equal(s.prevTotal, 2000); assert.equal(s.change, 1);
  for (const days of [7, 30, 90]) {
    const r = A.sales(list, days, NOW);
    assert.equal(r.bars.reduce((n, b) => n + b.total, 0), r.total);
    assert.equal(r.bars[0].start, r.from); assert.equal(r.bars.at(-1).end, '2026-12-12');
    assert.equal(r.districts.reduce((n, b) => n + b.value, 0), r.total);
  }
  assert.equal(A.sales([], 30, NOW).change, null);
});

test('chart tops are round numbers', () => { assert.deepEqual([0, 950, 1001, 23000, 64000].map(A.niceTop), [1000, 1000, 2000, 30000, 80000]); });
