// @ts-check
/* Daily practice: a queue of rudiments with per-item tempo and a time or repetition goal,
   run through the normal lesson player. Active time counts only while the player is
   playing and the page is visible. Plus progress data, export and import. */

import { esc, Scope, ICONS, setMeta, announce, toast, fmtTime } from './dom.js';
import { Player } from './player.js';
import { LIBRARY, BY_ID } from '../data/library.js';
import { store, transport } from '../app.js';
import { STATUS_NAMES } from '../store.js';
import { BEAT_SYMBOL } from '../music/ticks.js';

/** @typedef {import('../store.js').QueueItem} QueueItem */

export const BEGINNER_TEMPLATE = /** @type {QueueItem[]} */ ([
  { id: 'single-stroke-roll', bpm: 40, goal: 'minutes', amount: 3, lead: 'R' },
  { id: 'double-stroke-open-roll', bpm: 40, goal: 'minutes', amount: 3, lead: 'R' },
  { id: 'single-paradiddle', bpm: 50, goal: 'minutes', amount: 3, lead: 'R' },
  { id: 'flam', bpm: 60, goal: 'minutes', amount: 2, lead: 'R' },
  { id: 'drag', bpm: 60, goal: 'minutes', amount: 2, lead: 'R' },
  { id: 'five-stroke-roll', bpm: 50, goal: 'reps', amount: 16, lead: 'L' },
]);

/** Validate one queue item; returns field -> message. */
export function itemErrors(/** @type {QueueItem} */ q) {
  /** @type {Record<string,string>} */
  const e = {};
  if (!BY_ID.has(q.id)) e.id = 'Choose a rudiment.';
  if (!(Number.isInteger(q.bpm) && q.bpm >= 30 && q.bpm <= 300)) e.bpm = '30–300 BPM.';
  if (q.goal === 'minutes' && !(q.amount >= 0.5 && q.amount <= 60 && Math.round(q.amount * 2) === q.amount * 2)) e.amount = '0.5–60 minutes, in half minutes.';
  if (q.goal === 'reps' && !(Number.isInteger(q.amount) && q.amount >= 1 && q.amount <= 500)) e.amount = '1–500 repeats.';
  return e;
}

const optList = LIBRARY.map(r => `<option value="${r.id}">#${r.n} ${esc(r.name)}</option>`).join('');

/** @param {HTMLElement} root @param {Record<string,string>} query */
export function mountPractice(root, query) {
  const scope = new Scope();
  setMeta('Practice session', 'Queue rudiments with a tempo and a time or repetition goal, run them back to back with a count-in, and keep self-reported progress in this browser.');
  if (query.add && BY_ID.has(query.add)) {
    const r = /** @type {any} */ (BY_ID.get(query.add));
    store.update(d => { if (d.queue.length < 50) d.queue.push({ id: r.id, bpm: store.data.settings[r.id]?.bpm || r.bpm, goal: 'minutes', amount: 2, lead: d.prefs.lead }); });
    toast(`${r.name} added to the session`);
    history.replaceState(null, '', '#/practice');
  }
  /** @type {QueueItem[]} */
  let q = store.data.queue.map(x => ({ ...x }));
  /** @type {null|{i:number, items:QueueItem[], active:number[], since:number, player:Player|null, done:boolean, passes:number[]}} */
  let run = null;

  root.innerHTML = `<div class="wrap">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="#/">Rums</a><span aria-hidden="true">/</span><span>Practice</span></nav>
    <header class="lhead"><h1 tabindex="-1">Practice session</h1>
      <p class="lede">Line up rudiments, give each a tempo and a goal, and run them back to back. Each one starts with a one-bar count-in.</p></header>
    <section class="section" id="pr-plan" aria-labelledby="pr-plan-h"><h2 id="pr-plan-h">Session plan</h2>
      <ol class="queue" id="pr-queue"></ol>
      <div class="row">
        <div class="field"><label class="lab" for="pr-add">Add a rudiment</label><select id="pr-add">${optList}</select></div>
        <button type="button" class="tbtn" id="pr-addbtn">Add</button>
        <button type="button" class="tbtn" id="pr-template">Load beginner session</button>
        <button type="button" class="tbtn" id="pr-clear">Clear</button>
      </div>
      <p class="note" id="pr-total"></p>
      <div class="row"><button type="button" class="btn" id="pr-start">${ICONS.play}<span>Start session</span></button><span class="err" id="pr-err" aria-live="polite"></span></div>
    </section>
    <section class="section" id="pr-run" aria-labelledby="pr-run-h" hidden><h2 id="pr-run-h">Now playing</h2>
      <div class="tool">
        <div class="session-bar">
          <div><span class="lab">Item <span id="pr-pos"></span></span><div class="big" id="pr-name"></div></div>
          <div><span class="lab">Remaining</span><div class="big" id="pr-left"></div></div>
          <div><span class="lab">Session active time</span><div class="big" id="pr-act">0:00</div></div>
          <div class="progressbar" aria-hidden="true"><span id="pr-bar"></span></div>
        </div>
        <p class="readout" id="pr-next"></p>
        <div class="row"><button type="button" class="btn" id="pr-pause">${ICONS.pause}<span>Pause</span></button>
          <button type="button" class="tbtn" id="pr-skip">Skip to next${ICONS.next}</button>
          <button type="button" class="tbtn" id="pr-stop">${ICONS.stop}End session</button></div>
        <p class="note">Only time with the player running and this page visible counts. Paused, hidden or stopped time does not.</p>
      </div>
      <div id="pr-player"></div>
    </section>
    <section class="section" id="pr-sum" aria-labelledby="pr-sum-h" hidden><h2 id="pr-sum-h" tabindex="-1">Session summary</h2><div id="pr-sumbody"></div></section>
    <section class="section" aria-labelledby="pr-data-h"><h2 id="pr-data-h">Your progress</h2>
      <p>Everything here is self-reported or simple player time, stored only in this browser. It does not follow you to another device or browser, and clearing site data removes it. Rums is not listening to your playing, so it never scores accuracy.</p>
      <div class="stat-grid" id="pr-stats"></div>
      <div class="tblwrap"><table class="log" id="pr-log"></table></div>
      <div class="row">
        <button type="button" class="tbtn" id="pr-export">Export practice data (JSON)</button>
        <label class="tbtn" for="pr-import" style="cursor:pointer">Import from a file</label><input type="file" id="pr-import" accept="application/json,.json" class="sr">
        <button type="button" class="tbtn" id="pr-reset">Erase all saved data</button>
      </div>
      <p class="readout" id="pr-datamsg" aria-live="polite"></p>
      ${store.problems.length ? `<p class="err">Note: ${esc(store.problems.join('; '))}.</p>` : ''}
      ${store.available ? '' : '<p class="err">This browser is not letting Rums save data (private mode or blocked storage). Progress will be lost when you close the page.</p>'}
    </section>
  </div>`;
  const $ = (/** @type {string} */ s) => /** @type {any} */ (root.querySelector(s));

  function saveQueue() { store.update(d => { d.queue = q.filter(x => !Object.keys(itemErrors(x)).length).map(x => ({ ...x })); }); }

  function drawQueue() {
    $('#pr-queue').innerHTML = q.length ? q.map((x, i) => {
      const r = BY_ID.get(x.id), e = itemErrors(x), u = r ? BEAT_SYMBOL[r.meterInfo.beatUnit] : '♩';
      return `<li class="qitem" data-i="${i}"><span class="qn">${i + 1}</span><div class="qfields">
        <div class="field"><label class="lab" for="q${i}-id">Rudiment</label><select id="q${i}-id" data-f="id">${optList.replace(`value="${x.id}"`, `value="${x.id}" selected`)}</select></div>
        <div class="field"><label class="lab" for="q${i}-bpm">${u} BPM</label><input type="number" id="q${i}-bpm" data-f="bpm" min="30" max="300" value="${x.bpm}" aria-invalid="${!!e.bpm}" aria-describedby="q${i}-e"></div>
        <div class="field"><label class="lab" for="q${i}-goal">Goal</label><select id="q${i}-goal" data-f="goal"><option value="minutes"${x.goal === 'minutes' ? ' selected' : ''}>Minutes</option><option value="reps"${x.goal === 'reps' ? ' selected' : ''}>Phrase repeats</option></select></div>
        <div class="field"><label class="lab" for="q${i}-amt">${x.goal === 'minutes' ? 'Minutes' : 'Repeats'}</label><input type="number" id="q${i}-amt" data-f="amount" min="${x.goal === 'minutes' ? 0.5 : 1}" max="${x.goal === 'minutes' ? 60 : 500}" step="${x.goal === 'minutes' ? 0.5 : 1}" value="${x.amount}" aria-invalid="${!!e.amount}" aria-describedby="q${i}-e"></div>
        <div class="field"><label class="lab" for="q${i}-lead">Lead</label><select id="q${i}-lead" data-f="lead"><option value="R"${x.lead === 'R' ? ' selected' : ''}>Right</option><option value="L"${x.lead === 'L' ? ' selected' : ''}>Left</option></select></div>
        <span class="err" id="q${i}-e">${esc(Object.values(e).join(' '))}</span></div>
        <div class="qact"><button type="button" class="tbtn sq" data-mv="-1" aria-label="Move item ${i + 1} up"${i === 0 ? ' disabled' : ''}>↑</button><button type="button" class="tbtn sq" data-mv="1" aria-label="Move item ${i + 1} down"${i === q.length - 1 ? ' disabled' : ''}>↓</button><button type="button" class="tbtn" data-rm aria-label="Remove item ${i + 1}">Remove</button></div></li>`;
    }).join('') : '<li class="empty"><b>Your session is empty.</b><p>Add rudiments below, or load the beginner session and edit it.</p></li>';
    const mins = q.filter(x => x.goal === 'minutes').reduce((s, x) => s + x.amount, 0), reps = q.filter(x => x.goal === 'reps').length;
    $('#pr-total').textContent = q.length ? `${q.length} item${q.length === 1 ? '' : 's'}: ${mins} minute${mins === 1 ? '' : 's'} of timed practice${reps ? ` plus ${reps} repetition goal${reps === 1 ? '' : 's'}` : ''}.` : '';
    $('#pr-start').disabled = !q.length;
  }

  scope.on($('#pr-queue'), 'change', e => {
    const t = /** @type {HTMLInputElement} */ (e.target), li = t.closest('[data-i]');
    if (!li || !t.dataset.f) return;
    const i = +(/** @type {HTMLElement} */ (li).dataset.i || 0), f = t.dataset.f;
    /** @type {any} */ (q[i])[f] = f === 'bpm' || f === 'amount' ? (t.value.trim() === '' ? NaN : Number(t.value)) : t.value;
    if (f === 'goal') q[i].amount = q[i].goal === 'minutes' ? 2 : 8;
    if (f === 'id') { const r = BY_ID.get(q[i].id); if (r) q[i].bpm = store.data.settings[r.id]?.bpm || r.bpm; }
    saveQueue(); drawQueue();
    /** @type {HTMLElement|null} */ (root.querySelector(`#q${i}-${f === 'amount' ? 'amt' : f}`))?.focus();
  });
  scope.on($('#pr-queue'), 'click', e => {
    const b = /** @type {HTMLElement} */ (e.target).closest('button'), li = b?.closest('[data-i]');
    if (!b || !li) return;
    const i = +(/** @type {HTMLElement} */ (li).dataset.i || 0);
    if (b.hasAttribute('data-rm')) { q.splice(i, 1); announce(`Item ${i + 1} removed`); }
    else if (b.dataset.mv) { const j = i + +b.dataset.mv; if (j < 0 || j >= q.length) return; [q[i], q[j]] = [q[j], q[i]]; announce(`Moved to position ${j + 1}`); }
    saveQueue(); drawQueue();
  });
  scope.on($('#pr-addbtn'), 'click', () => {
    if (q.length >= 50) { $('#pr-err').textContent = 'A session holds up to 50 items.'; return; }
    const r = /** @type {any} */ (BY_ID.get($('#pr-add').value));
    q.push({ id: r.id, bpm: store.data.settings[r.id]?.bpm || r.bpm, goal: 'minutes', amount: 2, lead: store.data.prefs.lead });
    saveQueue(); drawQueue(); announce(`${r.name} added`);
  });
  scope.on($('#pr-template'), 'click', () => { q = BEGINNER_TEMPLATE.map(x => ({ ...x })); saveQueue(); drawQueue(); announce('Beginner session loaded. Edit any item.'); });
  scope.on($('#pr-clear'), 'click', () => { q = []; saveQueue(); drawQueue(); announce('Session cleared'); });

  /* ---------- running a session ---------- */
  function activeNow() {
    if (!run) return 0;
    const extra = run.since ? (performance.now() - run.since) / 1000 : 0;
    return run.active[run.i] + extra;
  }
  function accrue() {
    if (!run || !run.since) return;
    run.active[run.i] += (performance.now() - run.since) / 1000;
    run.since = 0;
  }
  function onStatus(/** @type {string} */ s) {
    if (!run) return;
    if (s === 'playing') { if (!run.since && !document.hidden) run.since = performance.now(); }
    else accrue();
    if (s === 'finished') advance('goal');
    $('#pr-pause').innerHTML = s === 'playing' ? `${ICONS.pause}<span>Pause</span>` : `${ICONS.play}<span>Resume</span>`;
  }
  function loadItem(/** @type {number} */ i) {
    if (!run) return;
    run.player?.destroy();
    run.i = i;
    const it = run.items[i], r = /** @type {any} */ (BY_ID.get(it.id));
    run.player = new Player($('#pr-player'), r, {
      owner: 'session', persist: false, compactOptions: true,
      settings: { bpm: it.bpm, lead: it.lead, countIn: 1, mode: store.settingsOf(r.id).mode || 'both' },
      passes: it.goal === 'reps' ? it.amount : undefined,
      onStatus, onPass: n => { if (run) run.passes[run.i] = n; },
    });
    $('#pr-pos').textContent = `${i + 1} of ${run.items.length}`;
    $('#pr-name').textContent = r.name;
    const nx = run.items[i + 1];
    $('#pr-next').textContent = nx ? `Next: ${BY_ID.get(nx.id)?.name} at ${nx.bpm} BPM` : 'Last item of the session.';
    run.player.play();
    announce(`Now: ${r.name}, ${it.goal === 'minutes' ? `${it.amount} minutes` : `${it.amount} repeats`} at ${it.bpm} BPM`);
  }
  function advance(/** @type {string} */ why) {
    if (!run) return;
    accrue();
    const it = run.items[run.i];
    store.logTime(it.id, run.active[run.i]);
    run.logged = run.logged || []; run.logged[run.i] = true;
    if (run.i + 1 < run.items.length) loadItem(run.i + 1);
    else finish(why === 'goal' ? 'complete' : 'ended');
  }
  function finish(/** @type {string} */ how) {
    if (!run) return;
    accrue();
    run.items.forEach((it, i) => { if (!run?.logged?.[i] && run && run.active[i] > 0) store.logTime(it.id, run.active[i]); });
    const items = run.items, act = run.active;
    run.player?.destroy();
    run = null;
    if (transport.owner === 'session') transport.stop('leave');
    $('#pr-run').hidden = true;
    $('#pr-plan').hidden = false;
    $('#pr-sum').hidden = false;
    const total = act.reduce((a, b) => a + b, 0);
    $('#pr-sumbody').innerHTML = `<p>${how === 'complete' ? 'Session complete.' : 'Session ended early.'} Active player time: <b>${fmtTime(total)}</b>.</p>
      <div class="tblwrap"><table class="log"><thead><tr><th>Rudiment</th><th>Goal</th><th>Active time</th></tr></thead><tbody>
      ${items.map((it, i) => `<tr><td><a href="#/rudiments/${it.id}">${esc(BY_ID.get(it.id)?.name)}</a></td><td>${it.goal === 'minutes' ? `${it.amount} min` : `${it.amount} repeats`} at ${it.bpm} BPM</td><td>${fmtTime(act[i])}</td></tr>`).join('')}
      </tbody></table></div><p class="note">How it went is up to you: set a status or a comfortable tempo on each lesson page.</p>`;
    $('#pr-sum-h').focus();
    announce(how === 'complete' ? 'Session complete' : 'Session ended');
    drawData();
  }
  scope.on($('#pr-start'), 'click', () => {
    const bad = q.findIndex(x => Object.keys(itemErrors(x)).length);
    if (bad >= 0) { $('#pr-err').textContent = `Fix item ${bad + 1} first.`; return; }
    $('#pr-err').textContent = '';
    run = { i: 0, items: q.map(x => ({ ...x })), active: q.map(() => 0), passes: q.map(() => 0), since: 0, player: null, done: false };
    $('#pr-plan').hidden = true; $('#pr-sum').hidden = true; $('#pr-run').hidden = false;
    loadItem(0);
  });
  scope.on($('#pr-pause'), 'click', () => { if (!run?.player) return; if (run.player.status === 'playing') run.player.pause('user'); else run.player.play(); });
  scope.on($('#pr-skip'), 'click', () => advance('skip'));
  scope.on($('#pr-stop'), 'click', () => finish('ended'));
  scope.on(document, 'visibilitychange', () => { if (document.hidden) accrue(); });
  const timer = window.setInterval(() => {
    if (!run) return;
    const it = run.items[run.i], a = activeNow();
    $('#pr-act').textContent = fmtTime(run.active.reduce((s, x, i) => s + (i === run?.i ? a : x), 0));
    if (it.goal === 'minutes') {
      const left = it.amount * 60 - a;
      $('#pr-left').textContent = fmtTime(Math.max(0, left));
      $('#pr-bar').style.width = `${Math.min(100, (a / (it.amount * 60)) * 100)}%`;
      if (left <= 0 && run.player && run.player.status === 'playing') advance('goal');
    } else {
      const done = run.passes[run.i];
      $('#pr-left').textContent = `${Math.max(0, it.amount - done)} repeats`;
      $('#pr-bar').style.width = `${Math.min(100, (done / it.amount) * 100)}%`;
    }
  }, 200);
  scope.add(() => { clearInterval(timer); if (run) finish('ended'); });

  /* ---------- data ---------- */
  function drawData() {
    const d = store.data;
    const total = Object.values(d.log).reduce((s, x) => s + x.seconds, 0);
    const counts = { learning: 0, comfortable: 0, solid: 0 };
    for (const v of Object.values(d.status)) counts[v]++;
    $('#pr-stats').innerHTML = [['Favorites', d.favorites.length], ['Learning', counts.learning], ['Comfortable', counts.comfortable], ['Solid', counts.solid], ['Player time', fmtTime(total)]]
      .map(([k, v]) => `<div class="stat"><span>${k}</span><b>${v}</b></div>`).join('');
    const ids = LIBRARY.filter(r => d.log[r.id] || d.status[r.id] || d.comfortBpm[r.id] || d.notes[r.id]);
    $('#pr-log').innerHTML = ids.length ? `<thead><tr><th>Rudiment</th><th>Status</th><th>Comfortable tempo</th><th>Player time</th><th>Last</th></tr></thead><tbody>${ids.map(r => `<tr><td><a href="#/rudiments/${r.id}">#${r.n} ${esc(r.name)}</a>${d.notes[r.id] ? ' <span class="note">(notes)</span>' : ''}</td><td>${STATUS_NAMES[store.statusOf(r.id)]}</td><td>${d.comfortBpm[r.id] ? `${d.comfortBpm[r.id]} BPM` : '–'}</td><td>${d.log[r.id] ? fmtTime(d.log[r.id].seconds) : '–'}</td><td>${d.log[r.id]?.last || '–'}</td></tr>`).join('')}</tbody>` : '<tbody><tr><td>Nothing recorded yet. Status, notes and comfortable tempo are set on each lesson page.</td></tr></tbody>';
  }
  scope.on($('#pr-export'), 'click', () => {
    const blob = new Blob([store.exportJSON()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `rums-practice-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    $('#pr-datamsg').textContent = 'Exported. Keep the file to move your progress to another browser.';
  });
  scope.on($('#pr-import'), 'change', async () => {
    const f = $('#pr-import').files[0];
    if (!f) return;
    try {
      if (f.size > 2_000_000) throw new Error('That file is too large to be a Rums export.');
      const rep = store.importJSON(await f.text());
      q = store.data.queue.map(x => ({ ...x }));
      drawQueue(); drawData();
      $('#pr-datamsg').textContent = `Imported: ${rep.counts.favorites} favorites, ${rep.counts.statuses} statuses, ${rep.counts.notes} notes, ${rep.counts.queue} session items.${rep.dropped.length ? ` Skipped unreadable sections: ${rep.dropped.join(', ')}.` : ''}`;
    } catch (e) { $('#pr-datamsg').textContent = `Not imported: ${/** @type {Error} */ (e).message} Your saved data is unchanged.`; }
    $('#pr-import').value = '';
  });
  let armed = 0;
  scope.on($('#pr-reset'), 'click', () => {
    if (!armed) { armed = window.setTimeout(() => { armed = 0; $('#pr-reset').textContent = 'Erase all saved data'; }, 5000); $('#pr-reset').textContent = 'Press again to erase everything'; return; }
    clearTimeout(armed); armed = 0;
    store.reset(); q = []; drawQueue(); drawData();
    $('#pr-reset').textContent = 'Erase all saved data';
    $('#pr-datamsg').textContent = 'All saved data erased.';
  });
  drawQueue(); drawData();
  return () => scope.dispose();
}
