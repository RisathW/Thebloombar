// Writes the main heading, bouquet list and questions into the built home page as plain HTML.
// The page draws them with JavaScript; search engines and link previews that do not run
// JavaScript would otherwise see an empty shop. The browser replaces this text as soon as it loads.
// Prices are left out: they can change in the dashboard without a new build.
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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

// The delivery page lists the same areas and fees as the order form (AREAS in index.html), one table per district.
export function fillAreas(page, html) {
  const areas = readConst(html, 'AREAS').filter(([, , district]) => district !== 'Collect');
  const districts = [...new Set(areas.map(a => a[2]))];
  const lkr = n => 'LKR ' + n.toLocaleString('en-US');
  return fill(page, '<div id="areas"></div>', districts.map(d =>
    `<h2>${esc(d[0].toUpperCase() + d.slice(1))}</h2><table><thead><tr><th scope="col">Area</th><th scope="col">Delivery fee</th></tr></thead><tbody>` +
    areas.filter(a => a[2] === d).map(([name, fee]) => `<tr><td>${esc(name)}</td><td>${lkr(fee)}</td></tr>`).join('') + '</tbody></table>').join(''));
}

export function prerender(html) {
  const [hero] = readConst(html, 'SLIDES');
  const products = readConst(html, 'PRODUCTS');
  const faq = readConst(html, 'FAQ'); // answers are HTML already, as on the page
  let out = fill(html, '<div class="words stack" id="sWords" aria-live="off"></div>',
    `<div class="sl on"><p class="label">${esc(hero.label)}</p><h1>${esc(hero.title)}</h1><p class="lede">${esc(hero.lede)}</p></div>`);
  out = fill(out, '<div class="grid" id="grid"></div>', products.map(p =>
    `<article class="card"><h3>${esc(p.name)}</h3><p>${esc(p.d)}</p></article>`).join(''));
  return fill(out, '<div id="faq"></div>', faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join(''));
}
