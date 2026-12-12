// The Menu screen: edit, add, hide, sort and delete bouquets. The whole menu is one Firebase document.
import { FLOWERS, GROUPS, PRODUCTS } from '/admin/menu.generated.js';
import * as M from '/admin/menu.js';
import * as F from '/admin/stock.js';

const UPLOAD = 'https://github.com/RisathW/Thebloombar/upload/main/assets/bouquets';
const BIG = 600; // KB; a prepared photo is far smaller

export function menuScreen({ $, esc, lkr, count, draw, toast, save, changed }) {
  let saved = null, rev = 0, blocked = '', photos = {}, edit = null, photoUrl = '';
  const use = list => PRODUCTS.splice(0, PRODUCTS.length, ...list);
  use(M.startMenu());
  const loadPhotos = async () => { try { const r = await fetch('/assets/bouquets/photos.json', { cache: 'no-store' }); if (r.ok) { photos = await r.json(); changed(); } } catch {} };

  // Saves one change on top of the newest menu, and offers to undo it.
  const write = async (list, text) => {
    if (!navigator.onLine) { toast('You are offline, so that was not saved.'); return false; }
    const before = [...PRODUCTS], mine = rev + 1;
    try { await save({ products: list, rev: rev + 1 }); }
    catch (e) {
      console.error(e);
      toast(e.code === 'permission-denied' ? 'Not saved. Someone else may have just changed the menu. Look at it again, then retry.' : 'That did not save. Check your internet and try again.');
      return false;
    }
    if (text) toast(text, async () => {
      if (rev !== mine) return toast('The menu has changed since then, so that cannot be undone here.');
      if (await write(before)) toast('Changed back');
    });
    return true;
  };

  /* ---------- the list ---------- */
  const dots = p => `<span class="dots">${Object.keys(p.r).filter(k => !FLOWERS[k][4]).slice(0, 4).map(k => `<i style="background:${FLOWERS[k][2]}"></i>`).join('')}</span>`;
  const thumb = p => `<span class="thumb">${photos[p.id] ? `<img src="/assets/bouquets/${encodeURIComponent(photos[p.id][0])}" alt="" loading="lazy">` : dots(p)}</span>`;
  const arrow = (p, by, off) => `<button class="arrow" type="button" data-move="${by}" data-pid="${esc(p.id)}" data-k="m${by}-${esc(p.id)}" aria-label="Move ${esc(p.name)} ${by < 0 ? 'up' : 'down'}"${off || blocked ? ' disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${by < 0 ? 'M6 14l6-6 6 6' : 'M6 10l6 6 6-6'}"/></svg></button>`;
  const view = () => {
    const hidden = PRODUCTS.filter(p => p.hidden).length;
    return `<div class="vhead"><div><h1>Menu</h1><p>${count(PRODUCTS.length - hidden, 'bouquet')} in the shop${hidden ? `, ${hidden} hidden` : ''}</p></div><button class="btn" type="button" data-edit="" data-k="add"${blocked ? ' disabled' : ''}>Add a bouquet</button></div>
      ${blocked ? `<p class="msg">${esc(blocked)}</p>` : ''}
      ${GROUPS.map(([g, name]) => { const l = PRODUCTS.filter(p => p.group === g); return `<section class="panel mt"><div class="phead"><h2>${esc(name)}</h2></div>${l.map((p, i) => `<div class="mrow${p.hidden ? ' off' : ''}">
        <button class="plain" type="button" data-edit="${esc(p.id)}" data-k="e-${esc(p.id)}"${blocked ? ' disabled' : ''}>${thumb(p)}<span><b>${esc(p.name)}</b><small>${esc(F.recipeText(p))}</small>${p.hidden ? '<small class="flag">Hidden from the shop</small>' : ''}${p.notice ? `<small class="flag">Needs ${count(p.notice, 'day')} notice</small>` : ''}</span></button>
        <strong>${p.from ? '<small>from</small> ' : ''}${lkr(p.price)}</strong><span class="arrows">${arrow(p, -1, !i)}${arrow(p, 1, i === l.length - 1)}</span></div>`).join('') || '<p class="empty">No bouquets in this group.</p>'}</section>`; }).join('')}
      <p class="soft small mt">Changes show in the shop within a minute. Orders already placed keep their old price.</p>`;
  };

  /* ---------- editing one bouquet ---------- */
  const dlg = $('#editor'), el = n => dlg.querySelector(`[name="${n}"]`);
  const err = f => `<small class="err" id="err-${f}" data-err="${f}" role="alert"></small>`;
  const field = (f, label, hint, input) => `<div class="field"><label for="ed-${f}">${label}</label>${hint ? `<small id="hint-${f}">${hint}</small>` : ''}${input}${err(f)}</div>`;
  const input = (f, v, extra = '') => `<input id="ed-${f}" name="${f}" value="${esc(v)}" aria-describedby="hint-${f} err-${f}" autocomplete="off" ${extra}>`;
  const area = (f, v) => `<textarea id="ed-${f}" name="${f}" rows="2" maxlength="${M.MAX[f]}" aria-describedby="hint-${f} err-${f}">${esc(v)}</textarea>`;
  const options = (list, v) => list.map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(l)}</option>`).join('');
  const flowerRow = (k = '', n = 1) => `<div class="frow"><select aria-label="Flower"><option value="">Choose a flower</option>${F.SECTIONS.map(([t, has]) => `<optgroup label="${t}">${options(Object.keys(F.STOCK).filter(has).map(x => [x, `${F.STOCK[x][0]}, ${F.STOCK[x][1].toLowerCase()}`]), k)}</optgroup>`).join('')}</select><input type="number" min="1" max="200" step="1" inputmode="numeric" value="${n}" aria-label="How many"><button class="x" type="button" data-unrow aria-label="Remove this flower">×</button></div>`;
  const photoBox = p => {
    const has = photos[p.id];
    return `<div class="field"><span class="lab">Photo</span>${edit.isNew ? '<small>Save the bouquet first, then open it again to add its photo.</small>' : `
      ${has ? `<img class="shot" src="/assets/bouquets/${encodeURIComponent(has[0])}" alt="The photo in the shop now">${has[1] > BIG ? `<p class="msg small">This photo is ${has[1] > 1000 ? (has[1] / 1024).toFixed(1) + ' MB' : has[1] + ' KB'}, which is slow on phones. Prepare it again below.</p>` : ''}` : '<small>No photo yet, so the shop shows the drawing.</small>'}
      <label class="btn line file">Choose a photo<input class="sr" type="file" accept="image/*" id="edPhoto"></label><div id="edShot"></div>`}</div>`;
  };
  const form = p => `<form novalidate><div class="dhead"><div><h2 id="edTitle">${edit.isNew ? 'New bouquet' : esc(p.name)}</h2><p class="soft small">${edit.isNew ? 'It goes into the shop when you save.' : 'Nothing changes in the shop until you save.'}</p></div><button class="x" type="button" data-shut aria-label="Close">×</button></div>
    <div class="dbody">
      ${field('name', 'Name', '', input('name', p.name, `maxlength="${M.MAX.name}"`))}
      <div class="pair">${field('price', 'Price in LKR', '', input('price', p.price || '', 'type="number" min="100" step="1" inputmode="numeric"'))}${field('notice', 'Days of notice', '', input('notice', p.notice, 'type="number" min="0" max="30" step="1" inputmode="numeric"'))}</div>
      <p class="small soft" id="edBig" role="status"></p>
      <label class="tick"><input type="checkbox" name="from"${p.from ? ' checked' : ''}><span>Show “from” before the price</span></label>
      ${field('group', 'Group', '', `<select id="ed-group" name="group">${options(GROUPS, p.group)}</select>`)}
      ${field('d', 'Short line', 'The feeling, in a few words', area('d', p.d))}
      <fieldset class="field"><legend>Recipe</legend><small>Customers see this as what’s inside. It also counts the flowers to order.</small><div id="edRows">${Object.entries(p.r).map(([k, n]) => flowerRow(k, n)).join('') || flowerRow()}</div>${err('r')}<button class="btn line" type="button" data-addrow>Add a flower</button></fieldset>
      ${field('how', 'How to wrap it', 'Only shown in the dashboard', area('how', p.how))}
      ${field('w', 'Paper colour in the drawing', '', `<select id="ed-w" name="w">${options(M.PAPERS, p.w)}</select>`)}
      ${field('note', 'Note for customers', 'Optional, such as “Perfect for convocation day.”', area('note', p.note))}
      ${field('inside', 'Your own words for what’s inside', 'Optional. Leave empty to use the recipe.', area('inside', p.inside))}
      <fieldset class="field"><legend>Shown when customers choose</legend><div class="ticks">${M.FEELS.map(([k, l]) => `<label class="tick"><input type="checkbox" name="feel" value="${k}"${p.feel.includes(k) ? ' checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div></fieldset>
      ${photoBox(p)}
      <label class="tick"><input type="checkbox" name="live"${p.hidden ? '' : ' checked'}><span>Show in the shop</span></label>
      ${!edit.isNew && p.hidden ? '<div><button class="btn line" type="button" data-delete>Delete this bouquet</button></div>' : ''}
    </div>
    <div class="dfoot" id="edFoot"></div></form>`;
  const foot = ask => { $('#edFoot').innerHTML = ask ? '<p>You have changes that are not saved.</p><button class="btn line" type="button" data-discard>Discard changes</button><button class="btn" type="button" data-keep>Keep editing</button>' : '<button class="btn line" type="button" data-shut>Cancel</button><button class="btn" type="submit">Save</button>'; };
  const read = () => {
    const rows = [...dlg.querySelectorAll('.frow')].map(r => [r.children[0].value, r.children[1].value]), r = {}; let bad = false;
    for (const [k, n] of rows) { if (!k) continue; if (n === '') bad = true; r[k] = (r[k] || 0) + Number(n); } // the same flower twice is added up
    const name = el('name').value, p = M.tidy({ id: edit.isNew ? M.newId(name.trim(), PRODUCTS) : edit.id, name, group: el('group').value, price: el('price').value, notice: el('notice').value, d: el('d').value, how: el('how').value,
      note: el('note').value, inside: el('inside').value, w: el('w').value, r, from: el('from').checked, hidden: !el('live').checked, feel: [...dlg.querySelectorAll('[name=feel]:checked')].map(x => x.value) });
    if (bad) p.r = { ...p.r, '': NaN };
    if (el('notice').validity.badInput) p.notice = NaN;
    return p;
  };
  const state = () => JSON.stringify(read());
  const open = id => {
    const p = id ? PRODUCTS.find(x => x.id === id) : M.tidy({ group: GROUPS[0][0], w: 'cream', price: 0, r: {} }); if (!p) return;
    edit = { id: p.id, isNew: !id, price: id ? p.price : 0 };
    dlg.innerHTML = form(p); foot(); edit.start = state();
    dlg.showModal(); dlg.querySelector('.dbody').scrollTop = 0;
  };
  const shut = () => { if (edit && state() !== edit.start) { foot(true); dlg.querySelector('[data-keep]').focus(); } else dlg.close(); };
  const submit = async () => {
    const p = read(), bad = M.problems(p, PRODUCTS);
    for (const s of dlg.querySelectorAll('[data-err]')) { const x = bad.find(b => b[0] === s.dataset.err); s.textContent = x ? x[1] : ''; el(s.dataset.err)?.setAttribute('aria-invalid', !!x); }
    if (bad.length) { (bad[0][0] === 'r' ? dlg.querySelector('.frow select') : el(bad[0][0])).focus(); return; }
    const i = PRODUCTS.findIndex(x => x.id === p.id), list = [...PRODUCTS], old = list[i];
    if (!edit.isNew && i < 0) { toast('Someone deleted this bouquet while you were editing.'); return; }
    if (i < 0) list.push(p); else list[i] = p;
    const b = dlg.querySelector('[type=submit]'); b.disabled = true; b.textContent = 'Saving…';
    const ok = await write(list, `${p.name} saved${old && old.price !== p.price ? `: ${lkr(old.price)} is now ${lkr(p.price)}` : ''}`);
    if (ok) dlg.close(); else if (dlg.open) foot();
  };

  // Crops to the shop's 4:5 shape, makes it small, and gives it the bouquet's file name.
  const prepare = async file => {
    const box = $('#edShot'), id = edit.id; box.innerHTML = '<p class="soft small">Preparing…</p>';
    try {
      const img = await createImageBitmap(file), W = 800, H = 1000, k = Math.max(W / img.width, H / img.height), c = document.createElement('canvas');
      c.width = W; c.height = H;
      c.getContext('2d').drawImage(img, (W - img.width * k) / 2, (H - img.height * k) / 2, img.width * k, img.height * k);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .82));
      if (!edit || edit.id !== id) return;
      URL.revokeObjectURL(photoUrl); photoUrl = URL.createObjectURL(blob);
      const old = photos[id] && photos[id][0] !== `${id}.jpg` ? photos[id][0] : '';
      box.innerHTML = `<img class="shot" src="${photoUrl}" alt="The prepared photo"><ol class="how"><li><a class="btn line" href="${photoUrl}" download="${id}.jpg">Download ${id}.jpg</a></li>
        <li><a class="btn line" href="${UPLOAD}" target="_blank" rel="noopener">Open the photo folder on GitHub</a></li><li>Drag the file in, then press Commit changes. It shows in the shop after a minute or two.</li>${old ? `<li>Delete the old photo, ${esc(old)}, from the same folder.</li>` : ''}</ol>`;
    } catch (e) { console.error(e); box.innerHTML = '<p class="msg small">This photo could not be opened. Save it as a JPG, then choose it again.</p>'; }
  };

  dlg.addEventListener('submit', e => { e.preventDefault(); submit(); });
  dlg.addEventListener('cancel', e => { e.preventDefault(); shut(); }); // the Escape key
  dlg.addEventListener('close', () => { edit = null; dlg.innerHTML = ''; URL.revokeObjectURL(photoUrl); photoUrl = ''; changed(); });
  dlg.addEventListener('change', e => { if (e.target.id === 'edPhoto' && e.target.files[0]) prepare(e.target.files[0]); });
  dlg.addEventListener('input', e => {
    if (e.target.name !== 'price' || !edit.price) return;
    const n = Number(e.target.value); $('#edBig').textContent = n && (n < edit.price / 2 || n > edit.price * 2) ? `That is a big change from ${lkr(edit.price)}. Check the zeros.` : '';
  });
  dlg.addEventListener('click', async e => {
    if (e.target === dlg) return shut();
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if ('shut' in d) shut();
    else if ('discard' in d) dlg.close();
    else if ('keep' in d) { foot(); el('name').focus(); }
    else if ('addrow' in d) { $('#edRows').insertAdjacentHTML('beforeend', flowerRow()); $('#edRows').lastElementChild.children[0].focus(); }
    else if ('unrow' in d) { const r = b.closest('.frow'); if ($('#edRows').children.length > 1) r.remove(); else r.outerHTML = flowerRow(); dlg.querySelector('[data-addrow]').focus(); }
    else if ('delete' in d) { const p = PRODUCTS.find(x => x.id === edit.id); if (PRODUCTS.length < 2) return toast('Keep at least one bouquet on the menu.'); if (p && await write(PRODUCTS.filter(x => x !== p), `${p.name} deleted`)) dlg.close(); }
  });
  $('[data-view=menu]').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if ('edit' in b.dataset) open(b.dataset.edit);
    else if (b.dataset.move) write(M.move(PRODUCTS, b.dataset.pid, +b.dataset.move));
  });

  return {
    view,
    start: () => { loadPhotos(); },
    stop: () => { if (dlg.open) dlg.close(); saved = null; rev = 0; blocked = ''; use(M.startMenu()); },
    // Called with the saved menu each time it changes in Firebase.
    receive: doc => { saved = M.savedMenu(doc); rev = doc ? Number(doc.rev) || 0 : 0; blocked = ''; use(saved || M.startMenu()); changed(); },
    refuse: e => { console.error(e); blocked = e.code === 'permission-denied' ? 'The menu cannot be edited yet. Publish the newest rules from firestore.rules in Firebase first.' : 'The menu did not load. Check your internet and refresh the page.'; changed(); }
  };
}
