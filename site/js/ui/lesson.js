// @ts-check
/* One lesson per rudiment: the player at the top, teaching notes below. */

import { esc, Scope, ICONS, setMeta, announce, toast, isTypingTarget, isActivationTarget, fmtTime } from './dom.js';
import { Player, meterText } from './player.js';
import { KitDemo } from './kit.js';
import { legendHTML } from './legend.js';
import { countingSummary } from '../music/counting.js';
import { LIBRARY, BY_ID, BASICS_LESSONS } from '../data/library.js';
import { store, transport } from '../app.js';
import { STATUS_NAMES } from '../store.js';
import { BEAT_SYMBOL } from '../music/ticks.js';

/** @typedef {import('../data/library.js').Rudiment} Rudiment */

const PAS_URL = 'https://pas.org/rudiments/';
const PAS_PDF = 'https://pas.org/wp-content/uploads/2024/04/pas-rudiments.pdf';

export function prereqLink(/** @type {string} */ ref) {
  if (ref.startsWith('basics:')) { const k = ref.slice(7); return `<a href="#/basics/${k}">First Sticks: ${esc(BASICS_LESSONS[k])}</a>`; }
  const r = BY_ID.get(ref);
  return r ? `<a href="#/rudiments/${r.id}">#${r.n} ${esc(r.name)}</a>` : '';
}

/** @param {HTMLElement} root @param {Rudiment} r */
export function mountLesson(root, r) {
  const scope = new Scope();
  setMeta(r.name, `${r.name} (PAS #${r.n}): ${r.summary} Interactive notation, slow playback, step mode and metronome.`);
  store.update(d => { d.prefs.lastLesson = r.id; });
  const prev = LIBRARY[r.n - 2], next = LIBRARY[r.n];
  const byOrder = [...LIBRARY].sort((a, b) => a.order - b.order);
  const nextLearn = byOrder[byOrder.findIndex(x => x.id === r.id) + 1];
  const c = r.compiled('R');
  const mains = c.strokes.filter(s => s.level !== 'grace');
  const cs = countingSummary(mains.map(s => s.tick), r.meterInfo, r.phrase.length);
  const fav = store.isFavorite(r.id);
  const st = store.statusOf(r.id);
  root.innerHTML = `<div class="wrap">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="#/">Rums</a><span aria-hidden="true">/</span><a href="#/rudiments">Rudiments</a><span aria-hidden="true">/</span><a href="#/rudiments?family=${r.family}">${esc(r.familyName)}</a></nav>
    <header class="lhead">
      <span class="eyebrow">PAS #${r.n} · ${esc(r.familyName)} · <span title="Rums teaching guidance, not a PAS rating">${esc(r.levelName)} (${r.level}/5)</span></span>
      <div class="row" style="justify-content:space-between;align-items:flex-start;flex-wrap:nowrap">
        <h1 tabindex="-1">${esc(r.name)}</h1>
        <button type="button" class="favbtn" id="ls-fav" aria-pressed="${fav}" aria-label="${fav ? 'Remove from' : 'Add to'} favorites">${fav ? ICONS.starOn : ICONS.star}</button>
      </div>
      ${r.aliases.length ? `<p class="aka">Also called ${r.aliases.map(esc).join(', ')}</p>` : ''}
      <p class="lede">${esc(r.summary)}</p>
    </header>
    <div id="ls-player"></div>
    <nav class="pn" aria-label="Previous and next rudiment">
      ${prev ? `<a class="tbtn" href="#/rudiments/${prev.id}">${ICONS.prev}#${prev.n} ${esc(prev.name)}</a>` : '<span></span>'}
      ${next ? `<a class="tbtn" href="#/rudiments/${next.id}">#${next.n} ${esc(next.name)}${ICONS.next}</a>` : '<a class="tbtn" href="#/rudiments">All rudiments</a>'}
    </nav>
    <div class="lesson-grid two">
      <div class="stack" style="gap:2rem">
        <section class="section" aria-labelledby="ls-what"><h2 id="ls-what">What it builds</h2>
          <p>${esc(r.skill)}</p>
          ${r.prereqs.length ? `<p><b>Learn first:</b> ${r.prereqs.map(prereqLink).join(', ')}.</p>` : ''}
        </section>
        <section class="section" aria-labelledby="ls-count"><h2 id="ls-count">How to count it</h2>
          <p>${esc(meterText(r))}. ${esc(cs.how)}</p>
          <p>${esc(r.count)}</p>
          <p class="note">Count for right lead: <span class="mono">${esc(cs.sequence)}</span></p>
        </section>
        <section class="section" aria-labelledby="ls-hands"><h2 id="ls-hands">How the hands move</h2><p>${esc(r.hands)}</p></section>
        <section class="section" aria-labelledby="ls-mist"><h2 id="ls-mist">Watch out for</h2><ul class="mistakes">${r.mistakes.map(m => `<li>${esc(m)}</li>`).join('')}</ul></section>
        <section class="section" aria-labelledby="ls-drill"><h2 id="ls-drill">Slow practice drill</h2>
          <div class="box"><ol>${r.drill.map(d => `<li>${esc(d)}</li>`).join('')}</ol>
          <div class="row"><button type="button" class="btn dark" id="ls-setup">Set up the drill at ${r.bpm} BPM</button><span class="note">Sets the player to ${r.bpm} BPM (${BEAT_SYMBOL[r.meterInfo.beatUnit]}), a one-bar count-in and the whole phrase, then starts it.</span></div></div>
        </section>
        <section class="section" aria-labelledby="ls-kit"><h2 id="ls-kit">On the kit: ${esc(r.kit.title)}</h2><p>${esc(r.kit.text)}</p><div id="ls-kitdemo"></div>
          <p class="note">On a pad, play the drum changes as accents and imagine the drums.</p></section>
        <details class="box"><summary>More technique notes and sources</summary>
          <p>${esc(r.notes)}</p>
          <p class="note"><b>Checked against PAS:</b> ${esc(r.verify)} Source: <a href="${PAS_URL}" rel="noopener">PAS International Drum Rudiments</a> (<a href="${PAS_PDF}" rel="noopener">official PDF</a>). The notation here is drawn by Rums from that check, not copied from the chart.</p>
        </details>
      </div>
      <div class="stack" style="gap:2rem">
        <section class="section" aria-labelledby="ls-legend"><h2 id="ls-legend">Reading the notation</h2>${legendHTML(r.phrase)}<p class="note"><a href="#/help#legend">Full legend</a></p></section>
        <section class="section" aria-labelledby="ls-mine"><h2 id="ls-mine">Your practice</h2>
          <div class="box">
            <div class="field"><label class="lab" for="ls-status">Status (your own judgement)</label>
              <select id="ls-status">${Object.entries(STATUS_NAMES).map(([k, v]) => `<option value="${k}"${k === st ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
            <div class="field"><label class="lab" for="ls-cbpm">Comfortable tempo, ${BEAT_SYMBOL[r.meterInfo.beatUnit]} BPM (self-reported)</label>
              <div class="row"><input type="number" id="ls-cbpm" min="30" max="300" step="1" value="${store.data.comfortBpm[r.id] ?? ''}" aria-describedby="ls-cbpm-e"><button type="button" class="tbtn" id="ls-cbpm-use">Use current tempo</button></div>
              <span class="err" id="ls-cbpm-e"></span></div>
            <div class="field"><label class="lab" for="ls-notes">Notes</label><textarea id="ls-notes" placeholder="What felt hard, what helped, tempo goals…">${esc(store.data.notes[r.id] || '')}</textarea><span class="note" id="ls-notes-s"></span></div>
            <p class="note" id="ls-time"></p>
            <div class="row"><a class="tbtn" href="#/practice?add=${r.id}">Add to a practice session</a></div>
            <p class="note">Saved in this browser only. Time counts only while the player runs with this page visible, and it does not measure whether you played correctly.</p>
          </div>
        </section>
        <section class="section" aria-labelledby="ls-next"><h2 id="ls-next">Up next</h2>
          <div class="stack">${nextLearn ? `<a class="tile" href="#/rudiments/${nextLearn.id}"><span class="eyebrow">Suggested next</span><b>${esc(nextLearn.name)}</b><span>${esc(nextLearn.skill)}</span></a>` : ''}
          <a class="tile" href="#/rudiments"><span class="eyebrow">Library</span><b>All 40 rudiments</b><span>Search, filter and pick any rudiment.</span></a></div>
        </section>
      </div>
    </div>
  </div>`;
  const $ = (/** @type {string} */ s) => /** @type {any} */ (root.querySelector(s));
  const saved = store.settingsOf(r.id);
  // Active practice time: counted only while this lesson's player is running and the page is visible.
  let activeSince = 0;
  const flushTime = () => {
    if (!activeSince) return;
    const sec = (performance.now() - activeSince) / 1000;
    activeSince = 0;
    if (sec > 0.5) store.logTime(r.id, sec);
    showTime();
  };
  const player = new Player($('#ls-player'), r, {
    owner: `lesson-${r.id}`, settings: saved, persist: true,
    onStatus: s => { if (s === 'playing') { if (!activeSince && !document.hidden) activeSince = performance.now(); } else flushTime(); },
  });
  scope.add(() => { flushTime(); player.destroy(); });
  scope.on(document, 'visibilitychange', () => { if (document.hidden) flushTime(); });
  const kit = new KitDemo($('#ls-kitdemo'), r, () => player.lead);
  scope.add(() => kit.destroy());

  function showTime() {
    const l = store.data.log[r.id];
    $('#ls-time').textContent = l && l.seconds >= 1 ? `Player time on this rudiment: ${fmtTime(l.seconds)}${l.last ? `, last on ${l.last}` : ''}.` : 'No player time recorded yet.';
  }
  showTime();
  scope.on($('#ls-fav'), 'click', () => {
    store.toggleFavorite(r.id);
    const on = store.isFavorite(r.id);
    $('#ls-fav').setAttribute('aria-pressed', String(on));
    $('#ls-fav').innerHTML = on ? ICONS.starOn : ICONS.star;
    $('#ls-fav').setAttribute('aria-label', `${on ? 'Remove from' : 'Add to'} favorites`);
    announce(on ? 'Added to favorites' : 'Removed from favorites');
  });
  scope.on($('#ls-status'), 'change', () => { store.setStatus(r.id, $('#ls-status').value); announce(`Status: ${STATUS_NAMES[/** @type {keyof typeof STATUS_NAMES} */ ($('#ls-status').value)]}`); });
  const saveCbpm = (/** @type {string} */ raw) => {
    const v = Number(raw);
    if (raw.trim() === '') { store.update(d => { delete d.comfortBpm[r.id]; }); $('#ls-cbpm-e').textContent = ''; return; }
    if (!Number.isInteger(v) || v < 30 || v > 300) { $('#ls-cbpm-e').textContent = 'Enter a whole number from 30 to 300.'; $('#ls-cbpm').setAttribute('aria-invalid', 'true'); return; }
    $('#ls-cbpm-e').textContent = ''; $('#ls-cbpm').removeAttribute('aria-invalid');
    store.update(d => { d.comfortBpm[r.id] = v; });
  };
  scope.on($('#ls-cbpm'), 'change', () => saveCbpm($('#ls-cbpm').value));
  scope.on($('#ls-cbpm-use'), 'click', () => { $('#ls-cbpm').value = String(player.bpm); saveCbpm(String(player.bpm)); toast(`Comfortable tempo saved: ${player.bpm} BPM`); });
  let noteTimer = 0;
  scope.on($('#ls-notes'), 'input', () => {
    clearTimeout(noteTimer);
    $('#ls-notes-s').textContent = 'Saving…';
    noteTimer = window.setTimeout(() => { store.update(d => { const t = $('#ls-notes').value; if (t.trim()) d.notes[r.id] = t.slice(0, 4000); else delete d.notes[r.id]; }); $('#ls-notes-s').textContent = 'Saved in this browser.'; }, 400);
  });
  scope.on($('#ls-setup'), 'click', () => {
    player.stop();
    player.tempo.set(r.bpm); player.setBpm(r.bpm);
    player.countIn = 1; player.loop = true; player.el.loop.checked = true;
    player.host.querySelectorAll('[id$="-ci"] button').forEach((/** @type {HTMLElement} */ b) => b.setAttribute('aria-pressed', String(b.dataset.v === '1')));
    player.setSegment(0, r.phrase.groups.length - 1);
    player.host.scrollIntoView({ block: 'start' });
    player.play();
  });
  // Keyboard shortcuts. Never steal keys from form fields, buttons, links or sliders.
  scope.on(document, 'keydown', (/** @type {KeyboardEvent} */ e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    if (isTypingTarget(e.target)) return;
    const k = e.key;
    if ((k === ' ' || k === 'Enter') && isActivationTarget(e.target)) return;
    if (k === ' ') { e.preventDefault(); player.toggle(); }
    else if (k === 'Escape') { if (transport.owner === player.owner || player.status !== 'stopped') { e.preventDefault(); player.stop(); } }
    else if (k === 'ArrowRight' || k === 'ArrowLeft') { if (isActivationTarget(e.target) && /** @type {HTMLElement} */ (e.target).closest('.seg')) return; e.preventDefault(); player.step(k === 'ArrowRight' ? 1 : -1); }
    else if (k === '+' || k === '=' || k === '-' || k === '_') {
      e.preventDefault();
      const d = (k === '+' || k === '=' ? 1 : -1) * (e.shiftKey ? 5 : 1);
      const v = Math.max(30, Math.min(300, player.bpm + d));
      player.tempo.set(v); player.setBpm(v);
    } else if (k === 'l' || k === 'L') { e.preventDefault(); const nl = player.lead === 'R' ? 'L' : 'R'; player.host.querySelectorAll('[id$="-lead"] button').forEach((/** @type {HTMLElement} */ b) => b.setAttribute('aria-pressed', String(b.dataset.v === nl))); player.setLead(nl); }
  });
  return () => scope.dispose();
}
