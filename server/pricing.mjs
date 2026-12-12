// Prices every order on the server from the price list. The amount the browser shows
// is never trusted.

export class OrderError extends Error {}

const TIMES = ['Morning, 9 to 12', 'Afternoon, 12 to 4', 'Evening, 4 to 7'];
const PAYS = { card: 'Card payment', cod: 'Cash on delivery', bank: 'Bank transfer' };
const MAX_QTY = 20;
const MAX_LINES = 30;

const text = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
const qty = v => { const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > MAX_QTY) throw new OrderError('Please check the quantities in your order.'); return n; };

// Today's date in Colombo as YYYY-MM-DD.
export const colomboToday = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

// '2026-12-12' + 3 days -> '2026-12-15'
export const addDays = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

function priceMix(cat, it) {
  const stems = it.stems && typeof it.stems === 'object' ? it.stems : {};
  let n = 0, sum = 0; const parts = [];
  for (const st of cat.stems) {
    const k = stems[st.id];
    if (k === undefined || k === 0) continue;
    if (!Number.isInteger(k) || k < 0) throw new OrderError('Please check the flowers in your bouquet.');
    n += k; sum += k * st.price; parts.push(`${k} ${st.name.toLowerCase()}${k > 1 ? 's' : ''}`);
  }
  for (const id of Object.keys(stems)) if (!cat.stems.some(s => s.id === id)) throw new OrderError('Please check the flowers in your bouquet.');
  if (n < 1 || n > cat.maxStems) throw new OrderError('Please check the flowers in your bouquet.');
  if (n > 1) {
    const touches = [...new Set(Array.isArray(it.touches) ? it.touches : [])];
    for (const id of touches) {
      const t = cat.touches.find(x => x.id === id);
      if (!t) throw new OrderError('Please check the finishing touches in your bouquet.');
      sum += t.price; parts.push(t.name.toLowerCase());
    }
    const fee = cat.wrapFee[it.wrap];
    if (fee === undefined) throw new OrderError('Please choose a paper for your bouquet.');
    sum += fee; parts.push(`${it.wrap} paper`);
  }
  return { name: 'Your bouquet: ' + parts.join(', '), unit: sum };
}

// body: { items:[{kind:'product', id, q} | {kind:'mix', stems:{id:n}, touches:[id], wrap, q}],
//         area, date, time, from, to, phone, email, addr, card, pay }
export function priceOrder(cat, body, now = new Date()) {
  if (!body || typeof body !== 'object') throw new OrderError('Your order could not be read.');
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) throw new OrderError('Your order is empty.');
  if (items.length > MAX_LINES) throw new OrderError('Your order has too many lines.');

  const lines = items.map(it => {
    const q = qty(it && it.q);
    if (it.kind === 'product') {
      const p = cat.products.find(x => x.id === it.id);
      if (!p) throw new OrderError('One of the bouquets in your order is no longer available.');
      return { id: p.id, name: p.name, q, unit: p.price, total: p.price * q };
    }
    if (it.kind === 'mix') { const m = priceMix(cat, it); return { ...m, q, total: m.unit * q }; }
    throw new OrderError('Your order could not be read.');
  });

  const ai = Number(body.area);
  const area = Number.isInteger(ai) ? cat.areas[ai] : undefined;
  if (!area) throw new OrderError('Please choose a delivery area.');
  const collect = area.district === 'Collect';

  const date = text(body.date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new OrderError('Please choose a delivery date.');
  if (date < colomboToday(now)) throw new OrderError('Please choose a date from today onwards.');
  // Some bouquets need days of notice (pre-orders); the earliest date follows the longest one.
  const notice = Math.max(0, ...items.map(it => it.kind === 'product' ? (cat.products.find(x => x.id === it.id).notice || 0) : 0));
  if (notice && date < addDays(colomboToday(now), notice)) {
    const p = cat.products.find(x => x.notice === notice && items.some(it => it.id === x.id));
    throw new OrderError(`${p.name} needs ${notice} day${notice > 1 ? 's' : ''}' notice. Please choose ${addDays(colomboToday(now), notice)} or later.`);
  }
  const time = TIMES.includes(body.time) ? body.time : null;
  if (!time) throw new OrderError('Please choose a delivery time.');

  const pay = PAYS[body.pay] ? body.pay : null;
  if (!pay) throw new OrderError('Please choose how you would like to pay.');

  const c = {
    from: text(body.from, 80), to: text(body.to, 80), phone: text(body.phone, 20),
    email: text(body.email, 120), addr: text(body.addr, 400), card: text(body.card, 200)
  };
  if (pay === 'card') {
    if (!c.from) throw new OrderError('Please add your name.');
    if (!/^\+?[0-9 ()-]{9,20}$/.test(c.phone)) throw new OrderError('Please add a phone number we can reach you on.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) throw new OrderError('Please add your email for the payment receipt.');
    if (!c.to) throw new OrderError('Please tell us who the flowers are for.');
    if (!collect && !c.addr) throw new OrderError('Please add the delivery address.');
  }

  const sub = lines.reduce((s, l) => s + l.total, 0);
  return { lines, sub, fee: area.fee, total: sub + area.fee, area: area.name, district: area.district, date, time, pay, payLabel: PAYS[pay], ...c };
}
