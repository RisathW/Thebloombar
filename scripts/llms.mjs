// Writes llms.txt: a plain summary of the shop for AI assistants (ChatGPT, Claude, Perplexity...), see llmstxt.org.
// Everything comes from index.html, so it says the same as the pages. "npm run build" puts it in public/.
// Bouquet prices are left out: they can change in the dashboard without a new build.
const SITE = 'https://thebloombar.lk';
const lkr = n => 'LKR ' + n.toLocaleString('en-US');
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
// Answers are HTML on the page: keep the words, and turn links into Markdown links.
const plain = s => String(s)
  .replace(/<a href="([^"]+)"[^>]*>(.*?)<\/a>/g, (_, url, text) => `[${text}](${new URL(url, SITE).href})`)
  .replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');

export function llmsTxt(html, { CONTACT, AREAS, FLOWERS, GROUPS, PRODUCTS, STEMS, TOUCHES, SERVICES, WRAPS, FAQ, MAX_STEMS }) {
  const inside = p => p.inside ? p.inside[0].toLowerCase() + p.inside.slice(1) : list(Object.entries(p.r).map(([k, n]) => FLOWERS[k][4] || `${n} ${FLOWERS[k][n === 1 ? 0 : 1]}`));
  const days = n => n ? ` Order at least ${n} ${n === 1 ? 'day' : 'days'} ahead.` : '';
  const areas = AREAS.filter(a => a[2] !== 'Collect');
  const districts = [...new Set(areas.map(a => a[2]))];
  const times = [...html.match(/<select id="oTime">(.*?)<\/select>/)[1].matchAll(/<option>(.*?)<\/option>/g)].map(m => m[1]);
  const opening = html.includes('Our shop in Matara is opening soon');

  return `# The Bloom Bar

> The Bloom Bar is an online florist in Matara, Sri Lanka, run by Ramudi and Visith. It sells hand-wrapped fresh flower bouquets and delivers them across the Matara, Galle and Colombo districts. It also makes wedding and event flowers.

- Website: ${SITE}/
- WhatsApp and phone: ${CONTACT.phone} (+${CONTACT.whatsapp}), https://wa.me/${CONTACT.whatsapp}
- Email: ${CONTACT.email}
- Instagram: https://www.instagram.com/${CONTACT.instagram}/
- Currency: Sri Lankan rupees (LKR)
${opening ? '- The walk-in shop in Matara is opening soon. Until then, please order online.\n' : ''}
## Pages

- [Shop](${SITE}/): all bouquets with current prices, make your own bouquet, wedding enquiries and ordering
- [Delivery areas and fees](${SITE}/delivery): every area, its delivery fee and the delivery times
- [Refunds and cancellations](${SITE}/refunds): when an order can be cancelled, replaced or refunded
- [Terms and conditions](${SITE}/terms): the terms for ordering
- [Privacy policy](${SITE}/privacy): how customer information is used

## How to order

1. Choose a bouquet on ${SITE}/ or make your own.
2. Add the delivery date, time, area, address and the words for the card.
3. Choose how to pay and send the order. The Bloom Bar confirms the details on WhatsApp.

## Bouquets

Prices are on the [shop page](${SITE}/#bouquets), which always has the current list.

${GROUPS.map(([id, name, about]) => `### ${name}\n\n${about}\n\n${PRODUCTS.filter(p => p.group === id).map(p => `- **${p.name}**: ${p.d}. Contains: ${inside(p)}.${days(p.notice)}`).join('\n')}`).join('\n\n')}

## Make your own bouquet

Choose up to ${MAX_STEMS} stems on the [shop page](${SITE}/#make).

- Flowers: ${list(STEMS.map(s => s[1].toLowerCase()))}
- Finishing touches: ${list(TOUCHES.map(t => t[1].toLowerCase()))}
- Wrapping paper: ${list(WRAPS.map(w => w[0].toLowerCase()))}

## Weddings and events

Every wedding and event gets a personal quote. Ask through the form on the [shop page](${SITE}/#weddings) or on WhatsApp.

- Services: ${list(SERVICES.map(s => s.toLowerCase()))}

## Delivery

Delivery times: ${list(times.map(t => t.replace(',', '').toLowerCase()))}.

${districts.map(d => `### ${d[0].toUpperCase() + d.slice(1)}\n\n${areas.filter(a => a[2] === d).map(([name, fee]) => `- ${name}: ${lkr(fee)}`).join('\n')}`).join('\n\n')}

## Questions and answers

${FAQ.map(([q, a]) => `### ${plain(q)}\n\n${plain(a)}`).join('\n\n')}
`;
}
