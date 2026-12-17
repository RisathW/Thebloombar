// Checks what Google and link previews see. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { prerender, fillAreas } from '../scripts/seo.mjs';
import { parseCatalog, readBlock } from '../scripts/build-catalog.mjs';
import { llmsTxt } from '../scripts/llms.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = f => readFileSync(root + f, 'utf8');
const SITE = 'https://thebloombar.lk';
const PAGES = { '/': 'index.html', '/delivery': 'delivery.html', '/privacy': 'privacy.html', '/refunds': 'refunds.html', '/terms': 'terms.html' };

test('the sitemap lists every public page, and each page names the same address', () => {
  const locs = [...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
  assert.deepEqual(locs, Object.keys(PAGES).map(p => SITE + p));
  assert.ok(read('robots.txt').includes(`Sitemap: ${SITE}/sitemap.xml`));
  const titles = new Set();
  for (const [path, file] of Object.entries(PAGES)) {
    const html = read(file);
    assert.ok(html.includes(`<link rel="canonical" href="${SITE}${path}">`), file);
    assert.ok(html.includes(`<meta property="og:url" content="${SITE}${path}">`), file);
    assert.match(html, /<meta name="description" content="[^"]{40,160}">/, file);
    assert.ok(!/name="robots"/.test(html), file + ' can be indexed');
    titles.add(html.match(/<title>(.*?)<\/title>/)[1]);
    for (const [, f] of html.matchAll(/(?:content="https:\/\/thebloombar\.lk|href=")(\/(?:assets\/|favicon)[^"]+)"/g)) assert.ok(existsSync(root + f.slice(1)), f);
  }
  assert.equal(titles.size, Object.keys(PAGES).length);
});

test('private and one-off pages stay out of Google', () => {
  for (const f of ['admin/index.html', 'thank-you.html', '404.html']) assert.match(read(f), /name="robots" content="noindex"/, f);
});

test('the business details for Google match the contact details on the page', () => {
  const html = read('index.html');
  const shop = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'].find(x => x['@type'] === 'Florist');
  const contact = k => html.match(new RegExp(`\\n  ${k}: '([^']*)'`))[1];
  assert.equal(shop.telephone, '+' + contact('whatsapp'));
  assert.equal(shop.email, contact('email'));
  assert.ok(shop.sameAs[0].includes(contact('instagram')));
});

test('the built page has the heading, every bouquet and the questions', () => {
  const html = read('index.html'), body = prerender(html).split('<script>')[0];
  assert.equal(body.match(/<h1>/g).length, 1);
  for (const p of parseCatalog(html).products) { assert.ok(body.includes(`<h3>${p.name}</h3>`), p.name); }
  assert.ok(body.includes('Where do you deliver?'));
});

test('the delivery page lists every area and fee from the order form', () => {
  const html = read('index.html'), page = fillAreas(read('delivery.html'), html);
  const areas = parseCatalog(html).areas.filter(a => a.district !== 'Collect');
  assert.ok(areas.length > 5);
  for (const a of areas) assert.match(page, new RegExp(`<td>${a.name.replace(/[()]/g, '\\$&')}</td><td>LKR ${a.fee.toLocaleString('en-US')}</td>`), a.name);
  for (const d of new Set(areas.map(a => a.district))) assert.ok(page.includes(`<h2>${d[0].toUpperCase() + d.slice(1)}</h2>`), d);
  assert.ok(!page.includes('Collect from us'));
});

test('links between our pages use the clean addresses, so Google sees no redirects', () => {
  for (const f of [...Object.values(PAGES), '404.html', 'thank-you.html']) {
    assert.doesNotMatch(read(f), /href="\/?(privacy|refunds|terms|delivery)\.html/, f);
    if (f !== 'index.html') assert.ok(!read(f).includes('href="privacy.html"'), f);
  }
  for (const f of Object.values(PAGES)) assert.ok(read(f).includes('href="/delivery"'), f + ' links to the delivery page');
});

test('llms.txt covers the whole shop, says what the pages say, and leaves bouquet prices out', () => {
  const html = read('index.html'), block = readBlock(html), txt = llmsTxt(html, block);
  assert.match(txt, /^# The Bloom Bar\n\n> /);
  for (const path of Object.keys(PAGES)) assert.ok(txt.includes(`](${SITE}${path})`), path);
  for (const p of block.PRODUCTS) assert.ok(txt.includes(`- **${p.name}**: ${p.d}. Contains: `), p.name);
  for (const [name, fee, district] of block.AREAS) if (district !== 'Collect') assert.ok(txt.includes(`- ${name}: LKR ${fee.toLocaleString('en-US')}\n`), name);
  for (const [q] of block.FAQ) assert.ok(txt.includes(`### ${q}\n`), q);
  assert.ok(txt.includes(block.CONTACT.phone) && txt.includes(block.CONTACT.email));
  assert.doesNotMatch(txt, /undefined|NaN|\[object|&amp;|<\/?[a-z]/);
  assert.doesNotMatch(txt.split('## Bouquets')[1].split('## Make your own')[0], /LKR/);
});
