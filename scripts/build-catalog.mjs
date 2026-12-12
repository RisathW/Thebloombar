// Copies the price list out of index.html (the "Edit these to update the site" block)
// into netlify/lib/catalog.generated.mjs, so the server prices orders from the same
// numbers the page shows. Runs on every Netlify build and before the tests.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const START = '/* ===== Edit these to update the site ===== */';
const END = '/* ===== helpers ===== */';

export function parseCatalog(html) {
  const a = html.indexOf(START), b = html.indexOf(END, a);
  if (a < 0 || b < 0) throw new Error('Could not find the price list block in index.html');
  const block = html.slice(a + START.length, b);
  // The block is plain constants from our own index.html; run it to read the values.
  const read = new Function(`${block}\nreturn {ROSE, WRAPFEE, AREAS, PRODUCTS, STEMS, TOUCHES, MAX_STEMS};`);
  const c = read();
  return {
    products: c.PRODUCTS.map(p => ({ id: p.id, name: p.name, price: p.price })),
    stems: c.STEMS.map(([id, name, , , price]) => ({ id, name, price })),
    touches: c.TOUCHES.map(([id, name, , price]) => ({ id, name, price })),
    wrapFee: c.WRAPFEE,
    areas: c.AREAS.map(([name, fee, district]) => ({ name, fee, district })),
    maxStems: c.MAX_STEMS
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const catalog = parseCatalog(readFileSync(root + 'index.html', 'utf8'));
  writeFileSync(root + 'netlify/lib/catalog.generated.mjs',
    '// Generated from index.html by scripts/build-catalog.mjs. Do not edit.\nexport default ' + JSON.stringify(catalog, null, 2) + ';\n');
  console.log(`Price list: ${catalog.products.length} bouquets, ${catalog.stems.length} stems, ${catalog.areas.length} areas`);
}
