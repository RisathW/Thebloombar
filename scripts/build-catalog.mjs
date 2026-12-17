// Build step (Vercel runs "npm run build"):
//  1. Copies the price list out of index.html (the "Edit these to update the site" block)
//     into server/catalog.generated.mjs, so the server prices orders from the same numbers
//     the page shows, and the recipes into admin/menu.generated.js for the dashboard.
//  2. Copies the public files (pages + assets) into public/, the folder the host serves,
//     and writes the shop's text into the home page for search engines (scripts/seo.mjs)
//     and a summary for AI assistants, llms.txt (scripts/llms.mjs).
// "node scripts/build-catalog.mjs --check" only checks that the price file is up to date.
import { readFileSync, writeFileSync, existsSync, rmSync, mkdirSync, cpSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fillHeaders, securityTxt } from './headers.mjs';
import { prerender, fillAreas } from './seo.mjs';
import { llmsTxt } from './llms.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const START = '/* ===== Edit these to update the site ===== */';
const END = '/* ===== helpers ===== */';
const CATALOG_FILE = root + 'server/catalog.generated.mjs', MENU_FILE = root + 'admin/menu.generated.js';
const PUBLIC_FILES = ['index.html', 'delivery.html', 'thank-you.html', 'privacy.html', 'refunds.html', 'terms.html', '404.html', 'robots.txt', 'sitemap.xml', 'favicon.ico', 'assets', 'admin', '_headers'];

// The block is plain constants from our own index.html (never user input); run it to read the values.
export function readBlock(html) {
  const a = html.indexOf(START), b = html.indexOf(END, a);
  if (a < 0 || b < 0) throw new Error('Could not find the price list block in index.html');
  const block = html.slice(a + START.length, b);
  return new Function(`${block}\nreturn {ROSE, WRAPFEE, AREAS, FEELINGS, FLOWERS, GROUPS, PRODUCTS, STEMS, TOUCHES, MAX_STEMS, CONTACT, SERVICES, WRAPS, FAQ};`)();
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
  const { FLOWERS, GROUPS, FEELINGS, PRODUCTS } = readBlock(html);
  return '// Generated from index.html by scripts/build-catalog.mjs ("npm run build"). Do not edit by hand.\n' +
    `export const FLOWERS = ${JSON.stringify(FLOWERS, null, 1)};\nexport const GROUPS = ${JSON.stringify(GROUPS, null, 1)};\nexport const FEELINGS = ${JSON.stringify(FEELINGS)};\n` +
    `export const PRODUCTS = [\n${PRODUCTS.map(p => JSON.stringify(p)).join(',\n')}\n];\n`;
};

// Photos in assets/bouquets, found by file name: { 'classic-six': 'classic-six.jpg' }.
// "Classic Six.JPG" counts as classic-six too.
export function photos() {
  const dir = root + 'assets/bouquets/';
  return Object.fromEntries((existsSync(dir) ? readdirSync(dir) : []).filter(f => /\.(jpe?g|png|webp|avif)$/i.test(f)).sort().map(f =>
    [f.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''), f]));
}
// Puts the photo list into the page ("const PHOTOS = {};" in index.html stays empty).
export function withPhotos(html, list = photos()) {
  const empty = 'const PHOTOS = {};';
  if (html.split(empty).length !== 2) throw new Error(`Expected exactly one "${empty}" in index.html`);
  return html.replace(empty, () => `const PHOTOS = ${JSON.stringify(Object.fromEntries(Object.entries(list).map(([id, f]) => [id, encodeURIComponent(f)]))).replace(/</g, '\\u003c')};`);
}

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
    writeFileSync(root + 'public/index.html', withPhotos(prerender(html)));
    writeFileSync(root + 'public/delivery.html', fillAreas(readFileSync(root + 'delivery.html', 'utf8'), html));
    writeFileSync(root + 'public/llms.txt', llmsTxt(html, readBlock(html)));
    const page = f => readFileSync(root + 'public/' + f, 'utf8');
    writeFileSync(root + 'public/_headers', fillHeaders(page('_headers'), { site: PUBLIC_FILES.filter(f => f.endsWith('.html')).map(page), admin: [page('admin/index.html')] }));
    mkdirSync(root + 'public/.well-known');
    writeFileSync(root + 'public/.well-known/security.txt', securityTxt());
    const c = parseCatalog(readFileSync(root + 'index.html', 'utf8'));
    console.log(`Price list: ${c.products.length} bouquets, ${c.stems.length} stems, ${c.areas.length} areas. Site copied to public/.`);
  }
}
