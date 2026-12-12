// Build step (Vercel runs "npm run build"):
//  1. Copies the price list out of index.html (the "Edit these to update the site" block)
//     into server/catalog.generated.mjs, so the server prices orders from the same numbers
//     the page shows.
//  2. Copies the public files (pages + assets) into public/, the folder the host serves,
//     and writes the shop's text into the home page for search engines (scripts/seo.mjs).
// "node scripts/build-catalog.mjs --check" only checks that the price file is up to date.
import { readFileSync, writeFileSync, existsSync, rmSync, mkdirSync, cpSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { prerender } from './seo.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const START = '/* ===== Edit these to update the site ===== */';
const END = '/* ===== helpers ===== */';
const CATALOG_FILE = root + 'server/catalog.generated.mjs';
const PUBLIC_FILES = ['index.html', 'thank-you.html', 'privacy.html', 'refunds.html', 'terms.html', '404.html', 'robots.txt', 'sitemap.xml', 'favicon.ico', 'assets', 'admin', '_headers'];

export function parseCatalog(html) {
  const a = html.indexOf(START), b = html.indexOf(END, a);
  if (a < 0 || b < 0) throw new Error('Could not find the price list block in index.html');
  const block = html.slice(a + START.length, b);
  // The block is plain constants from our own index.html (never user input); run it to read the values.
  const read = new Function(`${block}\nreturn {ROSE, WRAPFEE, AREAS, PRODUCTS, STEMS, TOUCHES, MAX_STEMS};`);
  const c = read();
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

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const src = catalogSource(readFileSync(root + 'index.html', 'utf8'));
  if (process.argv.includes('--check')) {
    const current = existsSync(CATALOG_FILE) ? readFileSync(CATALOG_FILE, 'utf8') : '';
    if (current.replace(/\r\n/g, '\n') !== src) { console.error('server/catalog.generated.mjs is out of date: run "npm run build" and commit it.'); process.exit(1); }
    console.log('Price list file is up to date.');
  } else {
    writeFileSync(CATALOG_FILE, src);
    rmSync(root + 'public', { recursive: true, force: true });
    mkdirSync(root + 'public');
    for (const f of PUBLIC_FILES) cpSync(root + f, root + 'public/' + f, { recursive: true });
    writeFileSync(root + 'public/index.html', prerender(readFileSync(root + 'index.html', 'utf8')));
    const c = parseCatalog(readFileSync(root + 'index.html', 'utf8'));
    console.log(`Price list: ${c.products.length} bouquets, ${c.stems.length} stems, ${c.areas.length} areas. Site copied to public/.`);
  }
}
