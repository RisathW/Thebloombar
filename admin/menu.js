// The bouquet menu that Ramudi edits in the dashboard. It is saved in Firebase as one document,
// menu/current. Until the first save there, the menu written in index.html is used.
// The dashboard, the shop's /api/menu and the server that prices orders all check it with this file.
// No page or Firebase code in here, so tests/menu.test.mjs can check it.
import { FLOWERS, GROUPS, FEELINGS, PRODUCTS } from './menu.generated.js';
import { MAKING } from './stock.js';

export const PAPERS = [['cream', 'Cream'], ['blush', 'Blush'], ['kraft', 'Kraft'], ['sage', 'Sage'], ['ink', 'Dark']];
export const FEELS = FEELINGS.filter(f => f[0] !== 'all');
export const MAX = { name: 60, d: 120, note: 120, inside: 160, how: 200 };
const isGreenery = k => !!FLOWERS[k][4];

const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const whole = v => v === '' || v === null || v === undefined ? NaN : Number(v);
// Firebase does not keep the order of a recipe, so it is always put back: flowers before greenery,
// then as in index.html, then the flower there is most of.
const KINDS = Object.keys(FLOWERS);
const ordered = (id, r) => {
  const first = Object.keys((BUILT_IN.find(p => p.id === id) || { r: {} }).r);
  const at = (list, k) => list.includes(k) ? list.indexOf(k) : list.length;
  const green = k => Object.hasOwn(FLOWERS, k) && isGreenery(k) ? 1 : 0;
  return Object.entries(r).sort(([a, n], [b, m]) => green(a) - green(b) || at(first, a) - at(first, b) || m - n || at(KINDS, a) - at(KINDS, b));
};
// Keeps only the fields a bouquet has, in the right form.
export const tidy = p => {
  p = p && typeof p === 'object' ? p : {};
  return {
    id: text(p.id, 60), name: text(p.name, MAX.name), group: text(p.group, 20),
    feel: FEELS.map(f => f[0]).filter(f => Array.isArray(p.feel) && p.feel.includes(f)),
    price: whole(p.price), from: p.from === true, notice: whole(p.notice ?? 0) || 0,
    d: text(p.d, MAX.d), note: text(p.note, MAX.note), inside: text(p.inside, MAX.inside), how: text(p.how, MAX.how),
    r: Object.fromEntries(ordered(p.id, p.r && typeof p.r === 'object' ? p.r : {}).map(([k, n]) => [k, whole(n)])),
    w: text(p.w, 10), hidden: p.hidden === true
  };
};

// What is wrong with a bouquet, as [field, words for the person editing]. Empty means it can be sold.
export function problems(p, others = []) {
  const out = [], add = (f, t) => out.push([f, t]), kinds = Object.entries(p.r);
  if (!p.name) add('name', 'Give the bouquet a name.');
  else if (/^your bouquet/i.test(p.name)) add('name', 'That name is used for custom bouquets. Choose another.');
  else if (others.some(x => x.id !== p.id && x.name.toLowerCase() === p.name.toLowerCase())) add('name', 'Another bouquet already has this name.');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.id) || p.id.startsWith('b-')) add('name', 'Use some letters or numbers in the name.');
  if (!p.d) add('d', 'Add a short line for customers.');
  if (!Number.isInteger(p.price) || p.price < 100 || p.price > 500000) add('price', 'Use a whole number from 100 to 500,000.');
  if (!Number.isInteger(p.notice) || p.notice < 0 || p.notice > 30) add('notice', 'Use a whole number from 0 to 30.');
  if (!GROUPS.some(g => g[0] === p.group)) add('group', 'Choose a group.');
  if (!PAPERS.some(w => w[0] === p.w)) add('w', 'Choose a paper colour.');
  if (kinds.some(([k, n]) => !Object.hasOwn(FLOWERS, k) || !Number.isInteger(n) || n < 1 || n > 200)) add('r', 'Choose each flower and a number from 1 to 200.');
  else if (!kinds.some(([k]) => !isGreenery(k))) add('r', 'Add at least one flower.');
  return out;
}

// The saved menu, or null when nothing has been saved yet. Anything broken is left out, never sold.
export function savedMenu(doc) {
  if (!doc || !Array.isArray(doc.products)) return null;
  const seen = new Set();
  return doc.products.map(tidy).filter(p => !problems(p).length && !seen.has(p.id) && seen.add(p.id));
}
// What customers may see: no hidden bouquets and no notes for the maker.
export const forShop = list => list.filter(p => !p.hidden).map(({ how, hidden, ...p }) => p);
// What the server needs to price an order.
export const forPricing = list => list.filter(p => !p.hidden).map(p => ({ id: p.id, name: p.name, price: p.price, notice: p.notice }));
// The menu written in index.html, with the wrapping notes.
export const startMenu = () => BUILT_IN.map(p => tidy({ ...p, how: (MAKING[p.id] || [''])[0] }));
const BUILT_IN = PRODUCTS.map(p => ({ ...p }));

// "Amma's Garden" -> amma-s-garden. The id never changes after that, so photos and old orders still match.
export function newId(name, list) {
  let id = name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '');
  if (!id) return '';
  if (id.startsWith('b-')) id = 'bouquet-' + id; // "b-" marks custom bouquets in the basket
  let n = 2, out = id; while (list.some(p => p.id === out)) out = `${id}-${n++}`;
  return out;
}
// Moves a bouquet up or down inside its own group.
export function move(list, id, by) {
  const out = [...list], i = out.findIndex(p => p.id === id); if (i < 0) return out;
  for (let j = i + by; j >= 0 && j < out.length; j += by) if (out[j].group === out[i].group) { [out[i], out[j]] = [out[j], out[i]]; break; }
  return out;
}
