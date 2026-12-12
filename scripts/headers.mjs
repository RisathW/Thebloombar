// Fills in and reads _headers, the security headers Cloudflare sends with each page.
import { createHash } from 'node:crypto';

// The fingerprint of every script written inside a page (browsers count line ends as \n).
export const fingerprints = html => [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
  .filter(([, attrs]) => !/\bsrc=|application\/ld\+json/.test(attrs))
  .map(([, , code]) => `'sha256-${createHash('sha256').update(code.replace(/\r\n?/g, '\n')).digest('base64')}'`);

// site and admin: the HTML of the pages, exactly as they are served.
export function fillHeaders(text, { site, admin }) {
  const out = text.replace(/\r\n/g, '\n')
    .replaceAll('{{site scripts}}', () => [...new Set(site.flatMap(fingerprints))].join(' '))
    .replaceAll('{{admin scripts}}', () => [...new Set(admin.flatMap(fingerprints))].join(' '));
  for (const line of out.split('\n')) if (line.length > 2000) throw new Error('Cloudflare allows 2,000 characters per line in _headers: ' + line.slice(0, 60));
  return out;
}

// What Cloudflare sends for a path. Rules for one host (https://...) are left out. For the local server and tests.
export function headersFor(text, path) {
  const out = {}; let on = false;
  for (const line of text.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (!/^\s/.test(line)) { on = line.startsWith('/') && new RegExp('^' + line.trim().split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$').test(path); continue; }
    if (!on) continue;
    const s = line.trim();
    if (s.startsWith('! ')) { delete out[s.slice(2).toLowerCase()]; continue; }
    const i = s.indexOf(':'), k = s.slice(0, i).toLowerCase(), v = s.slice(i + 1).trim();
    out[k] = out[k] ? `${out[k]}, ${v}` : v;
  }
  return out;
}

// /.well-known/security.txt: where to report a security problem. It must name a date within a year.
export const securityTxt = (now = new Date()) =>
  `Contact: mailto:bloombar.lk@gmail.com\nExpires: ${new Date(+now + 364 * 864e5).toISOString().slice(0, 10)}T00:00:00Z\nPreferred-Languages: en, si\n`;
