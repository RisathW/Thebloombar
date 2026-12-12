// The admin panel's thinking: what needs doing, in what order, and the sales numbers.
// No page or Firebase code in here, so tests/admin.test.mjs can check it.

export const STAGES = [['new', 'New'], ['confirmed', 'Confirmed'], ['out_for_delivery', 'Out for delivery'], ['delivered', 'Delivered'], ['cancelled', 'Cancelled']];
export const SLOTS = [['Morning, 9 to 12', 'Morning', '9 to 12', 12], ['Afternoon, 12 to 4', 'Afternoon', '12 to 4', 16], ['Evening, 4 to 7', 'Evening', '4 to 7', 19]];

/* ---------- dates (always Colombo time) ---------- */
export const colomboDate = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export const colomboHour = d => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', hour: '2-digit', hour12: false }).format(d)) % 24;
export const addDays = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

/* ---------- one order ---------- */
export const stageOf = o => STAGES.some(s => s[0] === o.stage) ? o.stage : 'new';
export const collecting = o => o.district === 'Collect';
export const stageName = (k, o) => k === 'out_for_delivery' && o && collecting(o) ? 'Ready to collect' : k === 'delivered' && o && collecting(o) ? 'Collected' : (STAGES.find(s => s[0] === k) || STAGES[0])[1];
// A card order is only real once PayHere says it is paid.
export const payable = o => o.pay !== 'card' || o.status === 'paid';
// Still needs making or delivering.
export const isOpen = o => payable(o) && !['delivered', 'cancelled'].includes(stageOf(o));
// Counts as a sale: card orders when paid; cash and bank orders once the shop confirms them,
// because the website saves those before the customer has actually sent the WhatsApp message.
export const isSale = o => payable(o) && stageOf(o) !== 'cancelled' && (o.pay === 'card' || stageOf(o) !== 'new');
export const nextStep = o => {
  if (!isOpen(o)) return null;
  const s = stageOf(o);
  if (s === 'new') return ['confirmed', 'Confirm'];
  if (s === 'confirmed') return collecting(o) ? ['out_for_delivery', 'Ready to collect'] : ['out_for_delivery', 'Send out'];
  return ['delivered', collecting(o) ? 'Collected' : 'Delivered'];
};
export const slotIndex = o => { const i = SLOTS.findIndex(s => s[0] === o.time); return i < 0 ? SLOTS.length : i; };
export const byDelivery = (a, b) => String(a.date).localeCompare(String(b.date)) || slotIndex(a) - slotIndex(b) || String(a.createdAt).localeCompare(String(b.createdAt));
export const onDate = (orders, ymd) => orders.filter(o => o.date === ymd && payable(o) && stageOf(o) !== 'cancelled').sort(byDelivery);

/* ---------- needs attention: one reason per order, most urgent first ---------- */
export function attention(orders, now) {
  const today = colomboDate(now), hour = colomboHour(now), out = [];
  const add = (rank, o, why) => out.push({ rank, o, why });
  for (const o of orders) {
    const s = stageOf(o), done = ['delivered', 'cancelled'].includes(s);
    if (o.pay === 'card' && o.status === 'amount_mismatch' && !done) { add(0, o, 'Paid the wrong amount. Check PayHere before making it.'); continue; }
    if (o.pay === 'card' && o.status === 'chargedback') { if (s !== 'cancelled') add(0, o, 'The card payment was taken back. Check PayHere.'); continue; }
    if (o.pay === 'card' && o.status === 'pending' && !done) { add(4, o, 'PayHere is still checking this payment. Wait before making it.'); continue; }
    if (o.pay === 'card' && o.status === 'paid' && s === 'cancelled' && o.stageAt && now - new Date(o.stageAt) < 7 * 864e5) { add(5, o, 'Cancelled after paying by card. Check the refund in PayHere.'); continue; }
    if (!isOpen(o)) continue;
    if (o.date < today) { add(1, o, 'The delivery day has passed.'); continue; }
    const slot = SLOTS[slotIndex(o)];
    if (o.date === today && slot && hour >= slot[3]) { add(1, o, `The ${slot[1].toLowerCase()} delivery time has passed.`); continue; }
    if (s === 'new' && o.shown !== undefined) { add(2, o, `The price changed while they were ordering. They saw LKR ${Number(o.shown).toLocaleString('en-US')} and it is now LKR ${Number(o.total).toLocaleString('en-US')}.`); continue; }
    if (s === 'new' && o.date <= addDays(today, 1)) { add(2, o, `Due ${o.date === today ? 'today' : 'tomorrow'} and not confirmed yet.`); continue; }
    if (!collecting(o) && !o.addr) { add(3, o, 'No delivery address.'); continue; }
    if (!o.phone && !o.email) add(3, o, 'No phone number or email.');
  }
  return out.sort((a, b) => a.rank - b.rank || byDelivery(a.o, b.o));
}

/* ---------- what to make ---------- */
export const isMix = name => String(name).startsWith('Your bouquet: ');
export function toMake(orders) {
  const m = new Map();
  for (const o of orders) for (const l of o.lines || []) {
    const x = m.get(l.name) || { name: l.name, q: 0, ...(l.id && { id: l.id }) };
    x.q += Number(l.q) || 0; m.set(l.name, x);
  }
  return [...m.values()].sort((a, b) => b.q - a.q || a.name.localeCompare(b.name));
}

/* ---------- search ---------- */
export function matches(o, q) {
  q = q.trim().toLowerCase(); if (!q) return true;
  const digits = q.replace(/\D/g, '');
  const hay = [o.id, o.from, o.to, o.email, o.area, o.addr, ...(o.lines || []).map(l => l.name)].join(' ').toLowerCase();
  if (hay.includes(q)) return true;
  // 077 123 4567, 0771234567 and +94771234567 all find the same customer.
  const local = s => String(s || '').replace(/\D/g, '').replace(/^94/, '0');
  return digits.length >= 4 && /^[\d\s()+-]+$/.test(q) && local(o.phone).includes(local(digits));
}

/* ---------- sales ---------- */
const sum = list => list.reduce((s, o) => s + (Number(o.total) || 0), 0);
const rank = (list, key, val) => {
  const m = new Map();
  for (const x of list) m.set(key(x), (m.get(key(x)) || 0) + val(x));
  return [...m].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
};
export function sales(orders, days, now) {
  const today = colomboDate(now), from = addDays(today, 1 - days), prevFrom = addDays(from, -days);
  const day = o => colomboDate(new Date(o.createdAt));
  const real = orders.filter(o => o.createdAt && isSale(o));
  const cur = real.filter(o => day(o) >= from && day(o) <= today), prev = real.filter(o => day(o) >= prevFrom && day(o) < from);
  const step = days > 31 ? 7 : 1, bars = [];
  // Bars end today, so the last one is always the newest; long ranges use whole weeks.
  for (let end = today; end >= from; end = addDays(end, -step)) {
    const start = addDays(end, 1 - step) < from ? from : addDays(end, 1 - step);
    const list = cur.filter(o => day(o) >= start && day(o) <= end);
    bars.unshift({ start, end, total: sum(list), count: list.length });
  }
  const total = sum(cur), prevTotal = sum(prev), lines = cur.flatMap(o => o.lines || []);
  return {
    from, today, total, count: cur.length, avg: cur.length ? total / cur.length : 0, prevTotal, prevCount: prev.length,
    change: prevTotal ? (total - prevTotal) / prevTotal : null, weekly: step === 7, bars,
    bouquets: rank(lines, l => isMix(l.name) ? 'Build your own' : l.name, l => Number(l.q) || 0),
    districts: rank(cur, o => collecting(o) ? 'Collected from us' : o.district || 'Other', o => Number(o.total) || 0),
    payments: rank(cur, o => o.payLabel || o.pay || 'Other', o => Number(o.total) || 0)
  };
}
// A round top for the chart axis that also halves cleanly.
export function niceTop(max) {
  if (!(max > 0)) return 1000;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 3, 4, 5, 6, 8, 10].map(k => k * p).find(v => v >= max);
}
