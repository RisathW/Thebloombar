// Writes the main heading, bouquet list and questions into the built home page as plain HTML.
// The page draws them with JavaScript; search engines and link previews that do not run
// JavaScript would otherwise see an empty shop. The browser replaces this text as soon as it loads.
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lkr = n => 'LKR ' + Math.round(n).toLocaleString('en-US');

const between = (html, start, end) => {
  const a = html.indexOf(start), b = html.indexOf(end, a);
  if (a < 0 || b < 0) throw new Error(`Could not find "${start}" in index.html`);
  return html.slice(a, b + end.length);
};
// These are constants from our own index.html, never user input.
const readConst = (html, name) => new Function(`${between(html, `const ${name} = [`, '\n];')}\nreturn ${name};`)();

const fill = (html, empty, content) => {
  if (html.split(empty).length !== 2) throw new Error(`Expected exactly one ${empty} in index.html`);
  return html.replace(empty, () => empty.replace('></div>', () => `>${content}</div>`));
};

export function prerender(html) {
  const [hero] = readConst(html, 'SLIDES');
  const products = readConst(html, 'PRODUCTS');
  const faq = readConst(html, 'FAQ'); // answers are HTML already, as on the page
  let out = fill(html, '<div class="words stack" id="sWords" aria-live="off"></div>',
    `<div class="sl on"><p class="label">${esc(hero.label)}</p><h1>${esc(hero.title)}</h1><p class="lede">${esc(hero.lede)}</p></div>`);
  out = fill(out, '<div class="grid" id="grid"></div>', products.map(p =>
    `<article class="card"><h3>${esc(p.name)}</h3><p>${esc(p.d)}</p><div class="row"><span class="price">${p.from ? 'from ' : ''}${lkr(p.price)}</span></div></article>`).join(''));
  return fill(out, '<div id="faq"></div>', faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join(''));
}
