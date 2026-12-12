// Checks what Google and link previews see. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { prerender } from '../scripts/seo.mjs';
import { parseCatalog } from '../scripts/build-catalog.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = f => readFileSync(root + f, 'utf8');
const SITE = 'https://thebloombar.lk';
const PAGES = { '/': 'index.html', '/privacy': 'privacy.html', '/refunds': 'refunds.html', '/terms': 'terms.html' };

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
  assert.equal(titles.size, 4);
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

test('the built page has the heading, every bouquet with its price, and the questions', () => {
  const html = read('index.html'), body = prerender(html).split('<script>')[0];
  assert.equal(body.match(/<h1>/g).length, 1);
  for (const p of parseCatalog(html).products) { assert.ok(body.includes(`<h3>${p.name}</h3>`), p.name); assert.ok(body.includes('LKR ' + p.price.toLocaleString('en-US')), p.name); }
  assert.ok(body.includes('Where do you deliver?'));
});
