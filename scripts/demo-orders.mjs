// Made-up orders for trying the dashboard on your own computer ("npm run admin:demo").
// Never deployed, and never written to Firebase.
import { colomboToday, addDays } from '../server/pricing.mjs';

export function demoOrders(catalog, now = new Date()) {
  let seed = 7;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)];
  const today = colomboToday(now), TIMES = ['Morning, 9 to 12', 'Afternoon, 12 to 4', 'Evening, 4 to 7'];
  const names = ['Demo Nimali', 'Demo Kasun', 'Demo Dilani', 'Demo Tharindu', 'Demo Sanduni', 'Demo Ruwan'], to = ['Amma', 'Ishara', 'Nadeesha', 'Seeya', 'Chamari', 'Dinuka'];
  const out = [];
  const add = (placed, deliver, x = {}) => {
    const { collect, ...rest } = x, p = pick(catalog.products);
    const area = collect ? catalog.areas.find(a => a.district === 'Collect') : pick(catalog.areas.filter(a => a.district !== 'Collect'));
    const q = rnd() > .85 ? 2 : 1, pay = x.pay || pick(['card', 'cod', 'bank']), n = String(out.length + 1).padStart(4, '0');
    const createdAt = new Date(Math.min(now - 6e4 * (out.length + 1), Date.parse(addDays(today, placed) + 'T04:30:00Z') + rnd() * 2e7)).toISOString();
    out.push({
      id: `BB-${addDays(today, placed).slice(2).replace(/-/g, '')}-DEMO${n}`, createdAt, status: pay === 'card' ? 'paid' : 'unpaid', stage: 'confirmed',
      lines: [{ name: p.name, q, unit: p.price, total: p.price * q }], sub: p.price * q, fee: area.fee, total: p.price * q + area.fee,
      area: area.name, district: area.district, date: addDays(today, deliver), time: pick(TIMES),
      pay, payLabel: { card: 'Card payment', cod: 'Cash on delivery', bank: 'Bank transfer' }[pay],
      from: pick(names), to: pick(to), phone: '0700000000', email: 'demo@example.com',
      addr: collect ? '' : `${1 + Math.floor(rnd() * 90)} Demo Road`, card: 'A made-up message, to show how the words for the card look.', ...rest
    });
  };
  for (let d = 95; d > 1; d--) for (let i = Math.floor(rnd() * 2.4); i > 0; i--) add(-d, 1 - d, { stage: rnd() > .93 ? 'cancelled' : 'delivered' });
  add(-2, 0, { stage: 'delivered', time: TIMES[0] });
  add(-1, 0, { time: TIMES[2] });
  add(-1, 0, { stage: 'out_for_delivery', time: TIMES[2] });
  add(-1, 0, { time: TIMES[2], collect: true });
  add(0, 1, { stage: 'new', pay: 'cod' });
  add(0, 1);
  add(0, 1, { lines: [{ name: 'Your bouquet: 5 red roses, 2 sunflowers, baby’s breath, cream paper', q: 1, unit: 3200, total: 3200 }], sub: 3200, fee: 300, total: 3500 });
  add(-2, 3);
  add(0, 5, { stage: 'new', pay: 'bank' });
  add(-1, 2, { addr: '' });
  add(0, 4, { pay: 'card', status: 'awaiting_payment', stage: 'new' });
  add(0, 2, { pay: 'card', status: 'amount_mismatch', stage: 'new' });
  add(-3, -1);
  return out;
}
