// The flower order for the supplier, worked out from the bouquet recipes.
// PRODUCTS starts as the menu in index.html; the dashboard swaps in the saved menu (see menu.js).
// No page or Firebase code in here, so tests/stock.test.mjs can check it.
import { FLOWERS, PRODUCTS } from './menu.generated.js';
import { payable, stageOf, isMix } from './orders.js';

export const STOCK = { // id: [name, colour, unit, bunch size (0 = not sold in bunches), note]
  'rose-red': ['Rose', 'Red', 'stems', 0, 'Long stem, upcountry grown'],
  'rose-pink': ['Rose', 'Pink', 'stems', 0, ''],
  'rose-white': ['Rose', 'White', 'stems', 0, ''],
  'rose-yellow': ['Rose', 'Yellow', 'stems', 0, ''],
  'rose-peach': ['Rose', 'Peach', 'stems', 0, ''],
  'gerb-pink': ['Gerbera', 'Pink', 'stems', 0, ''],
  'gerb-orange': ['Gerbera', 'Orange', 'stems', 0, ''],
  'gerb-yellow': ['Gerbera', 'Yellow', 'stems', 0, ''],
  'carn-pink': ['Carnation', 'Soft pink', 'stems', 0, ''],
  'chrys-white': ['Spray chrysanthemum', 'White', 'stems', 0, 'Spray stems, several heads each'],
  'lily-white': ['Oriental lily', 'White', 'stems', 0, 'Buy in bud; opens in 2 to 3 days'],
  sunflower: ['Sunflower', 'Yellow', 'stems', 0, ''],
  orchid: ['Dendrobium orchid', 'Purple', 'sprays', 0, 'About 8 blooms per spray'],
  'anth-red': ['Anthurium', 'Red', 'stems', 0, ''],
  tulip: ['Tulip', 'Pink or mixed', 'stems', 0, 'Imported, pre-order only'],
  gyp: ['Baby’s breath', 'White', 'sprigs', 10, ''],
  euc: ['Eucalyptus', 'Silver green', 'stems', 10, ''],
  fern: ['Leather leaf fern', 'Green', 'leaves', 20, ''],
  monstera: ['Monstera leaf', 'Green', 'leaves', 0, ''],
};
export const MAKING = { // bouquet id: [how to wrap it, orders expected in launch week]
  'one-rose': ['Clear cone sleeve with a kraft inner sheet, brand sticker and thin ribbon', 25],
  'classic-six': ['Cream paper, rose ribbon', 4],
  'forever-yours': ['Cream paper in 2 layers, rose ribbon', 3],
  'keepsake-box': ['Round keepsake box with wet foam; trim roses short', 1],
  'blush-promise': ['Blush paper, rose ribbon', 2],
  'little-sorry': ['Blush paper, rose ribbon', 4],
  'for-amma': ['Blush paper, rose ribbon', 2],
  'pure-grace': ['Cream paper, rose ribbon; remove lily pollen', 1],
  'welcome-home': ['Kraft paper, rose ribbon', 1],
  'hello-little-one': ['Cream paper, rose ribbon', 1],
  'happy-heart': ['Kraft paper, rose ribbon', 2],
  'sunshine-hug': ['Kraft paper, rose ribbon', 2],
  'little-cheers': ['Kraft paper, rose ribbon', 2],
  'tiny-hooray': ['Clear cone sleeve with a kraft inner sheet, thin ribbon', 4],
  'proud-of-you': ['Cream paper, rose ribbon', 1],
  'graduation-glow': ['Cream paper, rose ribbon, add the graduation cap topper', 1],
  'grand-success': ['Tall stand with wet foam, big rose bow', 0],
  'orchid-garland': ['Thread the blooms on strong string, about 50 blooms, rose ribbon tassel at the ends', 2],
  'orchid-muse': ['Cream paper, rose ribbon', 1],
  'island-love': ['Cream paper, rose ribbon', 1],
  'tulip-dream': ['Cream paper, rose ribbon', 0],
};
export const LAUNCH = Object.fromEntries(Object.entries(MAKING).map(([id, m]) => [id, m[1]]));
export const SECTIONS = [['Roses', k => k.startsWith('rose-')], ['Other flowers', k => !k.startsWith('rose-') && !FLOWERS[k][4]], ['Fillers and greenery', k => !!FLOWERS[k][4]]];

export const amount = (k, n) => `${n} ${FLOWERS[k][n === 1 ? 0 : 1]}`;
// Orders keep the bouquet's id, so a renamed bouquet is still found. Older orders only have the name.
const find = l => PRODUCTS.find(p => p.id === l.id) || PRODUCTS.find(p => p.name === l.name);
export const recipeText = l => { const p = find(l); return p ? Object.entries(p.r).map(([k, n]) => amount(k, n)).join(', ') : ''; };

// What is already ordered for these days and still has to be made.
// Custom bouquets are counted flower by flower, from names like "5 red roses".
export function booked(orders, from, to) {
  const products = {}, stems = {}, unknown = {}; let custom = 0;
  const add = (o, k, n) => { o[k] = (o[k] || 0) + n; };
  for (const o of orders) {
    if (!payable(o) || !['new', 'confirmed'].includes(stageOf(o)) || !(o.date >= from && o.date <= to)) continue;
    for (const l of o.lines || []) {
      const q = Number(l.q) || 0, p = find(l);
      if (p) { add(products, p.id, q); continue; }
      if (!isMix(l.name)) { add(unknown, l.name, q); continue; }
      custom += q;
      for (const part of l.name.slice('Your bouquet: '.length).split(', ')) {
        const m = part.match(/^(\d+) (.+)$/); if (!m) continue; // paper and greenery have no number
        const k = Object.keys(FLOWERS).find(id => FLOWERS[id][0] === m[2] || FLOWERS[id][1] === m[2]);
        if (k) add(stems, k, m[1] * q); else add(unknown, m[2], m[1] * q);
      }
    }
  }
  return { products, stems, custom, unknown };
}

// For each bouquet: the number expected, or the number already ordered if that is higher.
export const planned = (expected, b) => Object.fromEntries(PRODUCTS.map(p => [p.id, Math.max(Number(expected[p.id]) || 0, b.products[p.id] || 0)]));

export function supplierOrder(plan, stems, buffer, drops) {
  const need = { ...stems };
  for (const p of PRODUCTS) for (const [k, n] of Object.entries(p.r)) if (plan[p.id]) need[k] = (need[k] || 0) + n * plan[p.id];
  return Object.keys(STOCK).filter(k => need[k]).map(k => {
    const total = Math.ceil(need[k] * (100 + buffer) / 100), [name, colour, unit, bunch, note] = STOCK[k];
    const bunches = bunch ? Math.ceil(total / bunch) : 0;
    return { id: k, name, colour, unit, note, total, each: Math.ceil(total / drops), orderAs: bunch ? `${bunches} ${bunches === 1 ? 'bunch' : 'bunches'}` : `${total} ${total === 1 ? ONE[unit] : unit}` };
  });
}
const ONE = { stems: 'stem', sprays: 'spray', sprigs: 'sprig', leaves: 'leaf' };

export function supplierMessage(rows, drops) {
  const out = ['Hello! Here is our flower order from The Bloom Bar 🌸', ''];
  for (const [title, has] of SECTIONS) {
    const list = rows.filter(r => has(r.id)); if (!list.length) continue;
    out.push(`*${title}*`, ...list.map(r => `• ${r.name} (${r.colour.toLowerCase()}): ${r.orderAs}`), '');
  }
  if (drops > 1) out.push(`Please split this into ${drops} deliveries to Matara, about ${Math.round(100 / drops)}% each, so everything stays fresh.`);
  out.push('Could you confirm availability and your price per stem or bunch? Thank you so much!');
  return out.join('\n');
}
