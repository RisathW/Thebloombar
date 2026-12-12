// Build step (Vercel runs "npm run build"):
//  1. Copies the price list out of index.html (the "Edit these to update the site" block)
//     into server/catalog.generated.mjs, so the server prices orders from the same numbers
//     the page shows, and the recipes into admin/menu.generated.js for the dashboard.
//  2. Copies the public files (pages + assets) into public/, the folder the host serves,
//     and writes the shop's text into the home page for search engines (scripts/seo.mjs).
// "node scripts/build-catalog.mjs --check" only checks that the price file is up to date.
import { readFileSync, writeFileSync, existsSync, rmSync, mkdirSync, cpSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { prerender } from './seo.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const START = '/* ===== Edit these to update the site ===== */';
const END = '/* ===== helpers ===== */';
const CATALOG_FILE = root + 'server/catalog.generated.mjs', MENU_FILE = root + 'admin/menu.generated.js';
const PUBLIC_FILES = ['index.html', 'thank-you.html', 'privacy.html', 'refunds.html', 'terms.html', '404.html', 'robots.txt', 'sitemap.xml', 'favicon.ico', 'assets', 'admin', '_headers'];

// The block is plain constants from our own index.html (never user input); run it to read the values.
function readBlock(html) {
  const a = html.indexOf(START), b = html.indexOf(END, a);
  if (a < 0 || b < 0) throw new Error('Could not find the price list block in index.html');
  const block = html.slice(a + START.length, b);
  return new Function(`${block}\nreturn {ROSE, WRAPFEE, AREAS, FLOWERS, GROUPS, PRODUCTS, STEMS, TOUCHES, MAX_STEMS};`)();
}
export function parseCatalog(html) {
  const c = readBlock(html);
  return {
    products: c.PRODUCTS.map(p => ({ id: p.id, name: p.name, price: p.price, notice: p.notice || 0 })),
    stems: c.STEMS.map(([id, name, , , price]) => ({ id, name, price })),
    touches: c.TOUCHES.map(([id, name, , price]) => ({ id, name, price })),
    wrapFee: c.WRAPFEE,
    areas: c.AREAS.map(([name, fee, district]) => ({ name, fee, district })),
    maxStems: c.MAX_STEMS
  };
}

export const catalogSource = html =>
  '// Generated from index.html by scripts/build-catalog.mjs ("npm run build"). Do not edit by hand.\nexport default ' +
  JSON.stringify(parseCatalog(html), null, 2) + ';\n';

export const menuSource = html => {
  const { FLOWERS, GROUPS, PRODUCTS } = readBlock(html);
  return '// Generated from index.html by scripts/build-catalog.mjs ("npm run build"). Do not edit by hand.\n' +
    `export const FLOWERS = ${JSON.stringify(FLOWERS, null, 1)};\nexport const GROUPS = ${JSON.stringify(GROUPS, null, 1)};\n` +
    `export const PRODUCTS = [\n${PRODUCTS.map(p => JSON.stringify({ id: p.id, name: p.name, group: p.group, r: p.r, note: p.note || '', notice: p.notice || 0 })).join(',\n')}\n];\n`;
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const html = readFileSync(root + 'index.html', 'utf8');
  const made = [[CATALOG_FILE, catalogSource(html)], [MENU_FILE, menuSource(html)]];
  if (process.argv.includes('--check')) {
    for (const [file, src] of made) {
      const current = existsSync(file) ? readFileSync(file, 'utf8') : '';
      if (current.replace(/\r\n/g, '\n') !== src) { console.error(`${file.slice(root.length)} is out of date: run "npm run build" and commit it.`); process.exit(1); }
    }
    console.log('Price list and recipe files are up to date.');
  } else {
    for (const [file, src] of made) writeFileSync(file, src);
    rmSync(root + 'public', { recursive: true, force: true });
    mkdirSync(root + 'public');
    for (const f of PUBLIC_FILES) cpSync(root + f, root + 'public/' + f, { recursive: true });
    writeFileSync(root + 'public/index.html', prerender(readFileSync(root + 'index.html', 'utf8')));
    const c = parseCatalog(readFileSync(root + 'index.html', 'utf8'));
    console.log(`Price list: ${c.products.length} bouquets, ${c.stems.length} stems, ${c.areas.length} areas. Site copied to public/.`);
  }
}
