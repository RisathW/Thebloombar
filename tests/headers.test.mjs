// Checks the security headers. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fillHeaders, headersFor, fingerprints, securityTxt } from '../scripts/headers.mjs';
import { withPhotos } from '../scripts/build-catalog.mjs';
import { prerender } from '../scripts/seo.mjs';
import { CHECKOUT_URL } from '../server/payhere.mjs';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const site = ['404.html', 'privacy.html', 'refunds.html', 'terms.html', 'thank-you.html'].map(read).concat(withPhotos(prerender(read('index.html')))), admin = read('admin/index.html');
const text = fillHeaders(read('_headers'), { site, admin: [admin] });
const csp = path => headersFor(text, path)['content-security-policy'];

test('every page gets one full set of security headers', () => {
  for (const path of ['/', '/privacy', '/thank-you', '/nope', '/admin/', '/admin/orders.js']) {
    const h = headersFor(text, path);
    assert.equal(h['x-frame-options'], 'DENY', path);
    assert.match(h['strict-transport-security'], /max-age=31536000/); assert.ok(h['permissions-policy']);
    assert.equal(h['content-security-policy'].match(/default-src/g).length, 1, path + ' must have one policy, not two joined together');
  }
  assert.ok(!text.includes('{{'));
});

test('our own scripts may run, other inline scripts may not', () => {
  for (const html of site) for (const f of fingerprints(html)) assert.ok(csp('/').includes(f));
  assert.equal(fingerprints(admin).length, 1); assert.ok(csp('/admin/').includes(fingerprints(admin)[0]));
  assert.ok(!/script-src[^;]*unsafe/.test(text));
  assert.deepEqual(fingerprints('<script>\r\na\r\n</script>'), fingerprints('<script>\na\n</script>'));
  for (const html of [...site, admin]) assert.ok(!/\son[a-z]+="/.test(html.replace(/<script[\s\S]*?<\/script>/g, '')), 'onclick="" in a page would be blocked');
});

test('PayHere and Google sign-in are allowed', () => {
  for (const url of Object.values(CHECKOUT_URL)) assert.ok(new URL(url).hostname.endsWith('.payhere.lk'));
  assert.match(csp('/'), /form-action 'self' https:\/\/\*\.payhere\.lk/);
  for (const host of ['https://www.gstatic.com/firebasejs/', 'https://apis.google.com', 'https://*.googleapis.com', 'https://*.firebaseapp.com']) assert.ok(csp('/admin/').includes(host), host);
});

test('security.txt names a contact and a date within a year', () => {
  const t = securityTxt(new Date('2026-12-13T00:00:00Z'));
  assert.match(t, /^Contact: mailto:/); assert.match(t, /Expires: 2027-12-12T00:00:00Z/);
});
