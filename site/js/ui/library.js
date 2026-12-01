// @ts-check
/* Searchable, filterable rudiment library. */

import { esc, Scope, ICONS, stickHTML, stickLabel, setMeta, announce } from './dom.js';
import { LIBRARY, FAMILIES, LEVELS, search } from '../data/library.js';
import { store } from '../app.js';
import { STATUS_NAMES } from '../store.js';

/** @typedef {import('../data/library.js').Rudiment} Rudiment */

/** Filter state survives moving between pages in this visit. */
const F = { q: '', family: 'all', level: 'all', status: 'all', fav: false, sort: 'official' };

/** Compact sticking preview: the first group when a phrase is long. */
export function previewStrokes(/** @type {Rudiment} */ r) {
  const st = r.compiled('R').strokes;
  if (st.length <= 14) return { strokes: st, more: '' };
  const g0 = st.filter(s => s.group === 0);
  return { strokes: g0, more: r.phrase.groups.length > 1 ? ` +${r.phrase.groups.length - 1} more group${r.phrase.groups.length > 2 ? 's' : ''}` : '' };
}

export function cardHTML(/** @type {Rudiment} */ r) {
  const fav = store.isFavorite(r.id), st = store.statusOf(r.id);
  const pv = previewStrokes(r);
  return `<li class="card" data-id="${r.id}">
    <div class="top"><span class="num">#${r.n}</span><span class="badge">${esc(r.familyName)}</span></div>
    <h3><a href="#/rudiments/${r.id}">${esc(r.name)}</a></h3>
    <div aria-label="Sticking: ${esc(stickLabel(pv.strokes))}${esc(pv.more)}">${stickHTML(pv.strokes)}${pv.more ? `<span class="note">${esc(pv.more)}</span>` : ''}</div>
    <p class="desc">${esc(r.summary)}</p>
    <div class="meta"><span class="badge lv${r.level}" title="Rums teaching guidance, not a PAS rating">${esc(r.levelName)} · ${r.level}/5</span>${st !== 'none' ? `<span class="badge st-${st}">${STATUS_NAMES[st]}</span>` : ''}${r.aliases.length ? `<span class="badge">aka ${esc(r.aliases[0])}</span>` : ''}</div>
    <button type="button" class="favbtn fav" data-fav="${r.id}" aria-pressed="${fav}" aria-label="${fav ? 'Remove' : 'Add'} ${esc(r.name)} ${fav ? 'from' : 'to'} favorites">${fav ? ICONS.starOn : ICONS.star}</button>
  </li>`;
}

/** @param {HTMLElement} root @param {Record<string,string>} query */
export function mountLibrary(root, query) {
  const scope = new Scope();
  if (query.family && FAMILIES.some(f => f.id === query.family)) F.family = query.family;
  if (query.fav === '1') F.fav = true;
  setMeta('All 40 rudiments', 'Search and filter the 40 PAS International Drum Rudiments by family, suggested level, favorites and practice status, then open any one to practise it.');
  const famChips = [['all', 'All', 40], ...FAMILIES.map(f => [f.id, f.name, f.count])];
  root.innerHTML = `<div class="wrap">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="#/">Rums</a><span aria-hidden="true">/</span><span>Rudiments</span></nav>
    <header class="lhead">
      <span class="eyebrow">The 40 PAS International Drum Rudiments</span>
      <h1 tabindex="-1">Rudiments</h1>
      <p class="lede">Every rudiment opens straight into a practice player: notation, an animated pad, slow playback and a metronome. All 40 are open from the start; new to this? Follow the <a href="#/start-here">Start Here path</a>.</p>
    </header>
    <section class="lib-tools" aria-label="Search and filters">
      <div class="searchbox"><label class="lab" for="lib-q">Search by name, number or nickname</label>
        <input type="search" id="lib-q" autocomplete="off" spellcheck="false" placeholder="Try “7 stroke roll”, “buzz roll”, “ratamacue” or “24”" value="${esc(F.q)}"></div>
      <div class="field"><span class="lab" id="lib-fam-l">Family</span><div class="chips" role="group" aria-labelledby="lib-fam-l">
        ${famChips.map(([id, name, n]) => `<button type="button" class="chip" data-fam="${id}" aria-pressed="${F.family === id}">${esc(String(name))}<span class="ct">${n}</span></button>`).join('')}</div></div>
      <div class="row">
        <div class="field"><label class="lab" for="lib-level">Suggested level</label><select id="lib-level"><option value="all">Any level</option>${LEVELS.map(l => `<option value="${l.id}">${l.name}</option>`).join('')}</select></div>
        <div class="field"><label class="lab" for="lib-status">Practice status</label><select id="lib-status"><option value="all">Any status</option>${Object.entries(STATUS_NAMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div class="field"><label class="lab" for="lib-sort">Sort</label><select id="lib-sort"><option value="official">Official PAS order</option><option value="name">Name A–Z</option><option value="order">Suggested learning order</option><option value="level">Easiest first</option></select></div>
        <label class="check"><input type="checkbox" id="lib-fav"${F.fav ? ' checked' : ''}> Favorites only</label>
        <button type="button" class="tbtn" id="lib-reset">Reset filters</button>
      </div>
      <p class="note">Levels are Rums teaching guidance, not official PAS ratings. Status is what you report on each lesson page.</p>
    </section>
    <p class="results-meta" id="lib-count" aria-live="polite"></p>
    <ul class="cards" id="lib-cards"></ul>
    <div class="empty" id="lib-empty" hidden><b>No rudiment matches those filters.</b><p id="lib-empty-why"></p><button type="button" class="btn dark" id="lib-empty-reset">Reset filters</button></div>
  </div>`;
  const $ = (/** @type {string} */ s) => /** @type {any} */ (root.querySelector(s));
  $('#lib-level').value = F.level; $('#lib-status').value = F.status; $('#lib-sort').value = F.sort;

  function results() {
    let list = F.q.trim() ? search(LIBRARY, F.q) : [...LIBRARY];
    list = list.filter(r => (F.family === 'all' || r.family === F.family)
      && (F.level === 'all' || LEVELS.find(l => l.id === F.level && r.level >= l.min && r.level <= l.max))
      && (F.status === 'all' || store.statusOf(r.id) === F.status)
      && (!F.fav || store.isFavorite(r.id)));
    if (!F.q.trim() || F.sort !== 'official') {
      const by = { official: (/** @type {Rudiment} */ a, /** @type {Rudiment} */ b) => a.n - b.n, name: (/** @type {Rudiment} */ a, /** @type {Rudiment} */ b) => a.name.localeCompare(b.name), order: (/** @type {Rudiment} */ a, /** @type {Rudiment} */ b) => a.order - b.order, level: (/** @type {Rudiment} */ a, /** @type {Rudiment} */ b) => a.level - b.level || a.order - b.order };
      list.sort(/** @type {any} */ (by)[F.sort]);
    }
    return list;
  }
  function draw() {
    const list = results();
    $('#lib-cards').innerHTML = list.map(cardHTML).join('');
    const filtered = F.q.trim() || F.family !== 'all' || F.level !== 'all' || F.status !== 'all' || F.fav;
    $('#lib-count').textContent = filtered ? `${list.length} of 40 rudiments` : 'All 40 rudiments';
    $('#lib-empty').hidden = list.length > 0;
    if (!list.length) {
      const why = [];
      if (F.q.trim()) why.push(`search “${F.q.trim()}”`);
      if (F.family !== 'all') why.push(FAMILIES.find(f => f.id === F.family)?.name);
      if (F.level !== 'all') why.push(LEVELS.find(l => l.id === F.level)?.name);
      if (F.status !== 'all') why.push(STATUS_NAMES[/** @type {keyof typeof STATUS_NAMES} */ (F.status)]);
      if (F.fav) why.push(store.data.favorites.length ? 'favorites' : 'favorites (you have none yet: use the star on any card)');
      $('#lib-empty-why').textContent = `Current filters: ${why.join(', ')}.`;
    }
  }
  function reset() {
    Object.assign(F, { q: '', family: 'all', level: 'all', status: 'all', fav: false, sort: 'official' });
    $('#lib-q').value = ''; $('#lib-level').value = 'all'; $('#lib-status').value = 'all'; $('#lib-sort').value = 'official'; $('#lib-fav').checked = false;
    root.querySelectorAll('[data-fam]').forEach(b => b.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (b).dataset.fam === 'all')));
    draw();
    announce('Filters reset. Showing all 40 rudiments.');
  }
  scope.on($('#lib-q'), 'input', () => { F.q = $('#lib-q').value; draw(); });
  scope.on($('#lib-q'), 'keydown', (/** @type {KeyboardEvent} */ e) => {
    if (e.key !== 'Enter') return;
    const first = results()[0];
    if (F.q.trim() && first) { e.preventDefault(); location.hash = `#/rudiments/${first.id}`; }
  });
  scope.on(root, 'click', e => {
    const t = /** @type {HTMLElement} */ (e.target);
    const fam = t.closest('[data-fam]');
    if (fam) { F.family = /** @type {string} */ (/** @type {HTMLElement} */ (fam).dataset.fam); root.querySelectorAll('[data-fam]').forEach(b => b.setAttribute('aria-pressed', String(b === fam))); draw(); return; }
    const fav = t.closest('[data-fav]');
    if (fav) {
      const id = /** @type {string} */ (/** @type {HTMLElement} */ (fav).dataset.fav);
      store.toggleFavorite(id);
      const on = store.isFavorite(id);
      fav.setAttribute('aria-pressed', String(on));
      fav.innerHTML = on ? ICONS.starOn : ICONS.star;
      const name = LIBRARY.find(r => r.id === id)?.name || '';
      fav.setAttribute('aria-label', `${on ? 'Remove' : 'Add'} ${name} ${on ? 'from' : 'to'} favorites`);
      announce(`${name} ${on ? 'added to' : 'removed from'} favorites`);
      if (F.fav && !on) draw();
    }
  });
  scope.on($('#lib-level'), 'change', () => { F.level = $('#lib-level').value; draw(); });
  scope.on($('#lib-status'), 'change', () => { F.status = $('#lib-status').value; draw(); });
  scope.on($('#lib-sort'), 'change', () => { F.sort = $('#lib-sort').value; draw(); });
  scope.on($('#lib-fav'), 'change', () => { F.fav = $('#lib-fav').checked; draw(); });
  scope.on($('#lib-reset'), 'click', reset);
  scope.on($('#lib-empty-reset'), 'click', () => { reset(); $('#lib-q').focus(); });
  draw();
  return () => scope.dispose();
}
