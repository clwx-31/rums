// @ts-check
/* Fills, Grooves, and Pieces: kit parts from songs and standalone fills/grooves, played on the
   shared transport with a bar-by-bar grid that follows the scheduled position. */

import { esc, Scope, ICONS, setMeta, announce, isTypingTarget, isActivationTarget } from './dom.js';
import { TempoControl, Mixer, segHTML, bindSeg } from './controls.js';
import { TrainerControls, DEFAULT_TRAINER } from './practicecontrols.js';
import { PIECES, BY_PIECE, pieceTrack } from '../data/pieces.js';
import { meter as mkMeter } from '../music/ticks.js';
import { Plan } from '../engine/plan.js';
import { transport, audio, ready, setController, clearController } from '../app.js';

/** @typedef {import('../data/pieces.js').Piece} Piece */

const COUNTS = ['1', 'e', '&', 'a', '2', 'e', '&', 'a', '3', 'e', '&', 'a', '4', 'e', '&', 'a'];
const ROWS = /** @type {const} */ ([['cr', 'Crash'], ['hh', 'Hi-hat'], ['sn', 'Snare'], ['bd', 'Kick']]);

/** @param {HTMLElement} root */
export function mountPieces(root) {
  setMeta('Fills, Grooves, and Pieces', 'Drum-kit fills, grooves and song parts, each with a playable bar-by-bar guide and metronome.');
  root.innerHTML = `<div class="wrap">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="#/">Rums</a><span aria-hidden="true">/</span><span>Fills, Grooves, and Pieces</span></nav>
    <header class="lhead"><h1 tabindex="-1">Fills, Grooves, and Pieces</h1>
      <p class="lede">Drum-kit parts to put your rudiments to work, broken down bar by bar with a playable guide.</p></header>
    <ul class="cards">${PIECES.map(p => `<li class="card"><div class="top"><span class="badge">${p.kind === 'piece' ? 'Song part' : p.kind === 'fill' ? 'Fill' : 'Groove'}</span><span class="badge">${p.meter} · ${p.recordBpm} BPM</span></div>
      <h3><a href="#/pieces/${p.id}">${esc(p.title)}: ${esc(p.part.toLowerCase())}</a></h3><p class="note">${esc(p.artist)}</p><p class="desc">${esc(p.summary)}</p></li>`).join('')}</ul>
  </div>`;
  return () => {};
}

/** Grid for one bar pattern; rows only for instruments the section uses. */
function barGrid(/** @type {import('../data/pieces.js').PieceSection} */ s, /** @type {string} */ id) {
  if (!s.pattern) {
    return `<div class="pg-rest"><span class="pg-big" id="${id}-count">7</span><span>bars of guitar alone: count “1 2 3 4” each bar</span></div>`;
  }
  const pat = s.pattern, slots = s.beats ? s.beats * 4 : 16;
  const used = ROWS.filter(([k]) => (pat[k] || '').replace(/[.-]/g, ''));
  let h = `<div class="pg" role="table" aria-label="${esc(s.title)}: 16th-note grid"><div class="pg-row pg-count" role="row"><span class="pg-lab" role="rowheader">Count</span>`;
  for (let k = 0; k < 16; k++) h += `<span class="pg-c${k % 4 === 0 ? ' beat' : ''}${k >= slots ? ' off' : ''}" role="cell" data-k="${k}">${COUNTS[k]}</span>`;
  h += '</div>';
  for (const [k, name] of used) {
    h += `<div class="pg-row" role="row"><span class="pg-lab" role="rowheader">${name}</span>`;
    for (let i = 0; i < 16; i++) {
      const c = (pat[k] || '')[i];
      const hit = c && c !== '.' && c !== '-' && i < slots;
      const hand = k === 'bd' ? 'F' : (pat.sticking || '')[i];
      const label = hit ? `${name} on ${COUNTS[i]}${c === 'X' ? ', accented' : ''}, ${hand === 'F' ? 'right foot' : hand === 'R' ? 'right hand' : 'left hand'}` : '';
      h += `<span class="pg-c${i % 4 === 0 ? ' beat' : ''}${hit ? ` hit h${hand}${c === 'X' ? ' acc' : ''}` : ''}${i >= slots ? ' off' : ''}" role="cell" data-k="${i}"${label ? ` aria-label="${esc(label)}"` : ''}>${hit ? `${c === 'X' ? '<i>&gt;</i>' : ''}${hand}` : ''}</span>`;
    }
    h += '</div>';
  }
  return h + '</div>';
}

/** @param {HTMLElement} root @param {Piece} p */
export function mountPiece(root, p) {
  const scope = new Scope();
  const owner = `piece-${p.id}`;
  setMeta(`${p.title} ${p.part.toLowerCase()} (drums)`, `How to play the drums in the ${p.part.toLowerCase()} of ${p.title} by ${p.artist}: bar-by-bar guide, sticking, slow playback and a tempo trainer.`);
  const m = mkMeter(p.meter);
  const { track, sectionBars } = pieceTrack(p);
  const st = { bpm: p.startBpm, countIn: 1, mode: 'both', loop: false, from: 0, to: p.sections.length - 1 };
  /** @type {import('./practicecontrols.js').TrainerState} */
  let trainer = { ...DEFAULT_TRAINER, start: p.startBpm, target: p.recordBpm, step: 6, every: 4, unit: 'bars' };
  const secOpts = p.sections.map((s, i) => `<option value="${i}">${esc(s.bars)}: ${esc(s.title)}</option>`).join('');
  root.innerHTML = `<div class="wrap">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="#/">Rums</a><span aria-hidden="true">/</span><a href="#/pieces">Fills, Grooves, and Pieces</a><span aria-hidden="true">/</span><span>${esc(p.title)}</span></nav>
    <header class="lhead">
      <span class="eyebrow">${esc(p.artist)} · ${esc(p.part)} · ${p.meter} · ${p.recordBpm} BPM on the record</span>
      <h1 tabindex="-1">${esc(p.title)}: ${esc(p.part.toLowerCase())}</h1>
      <p class="lede">${esc(p.summary)}</p>
    </header>
    <div class="tool player" data-piece="${p.id}">
      <div class="p-bar">
        <div class="p-main"><button type="button" class="btn" id="pc-play">${ICONS.play}<span>Play</span></button>
          <button type="button" class="tbtn sq" id="pc-stop" aria-label="Stop">${ICONS.stop}</button></div>
        <div id="pc-tempo"></div>
      </div>
      <div class="p-setup">
        ${segHTML('Sound', [['both', 'Drums + click'], ['demo', 'Drums only'], ['click', 'Click only']], 'both', 'pc-mode')}
        ${segHTML('Count-in', [['0', 'Off'], ['1', '1 bar'], ['2', '2 bars']], '1', 'pc-ci')}
      </div>
      <p class="mode-note" id="pc-modenote"></p>
      <div class="p-status"><span class="state" id="pc-state">Ready</span><span class="p-count" id="pc-beat" aria-hidden="true">·</span><span id="pc-pos">Bar 1</span><span>4/4 · BPM counts the quarter note (♩)</span></div>
      <ol class="pg-sections" id="pc-secs">${p.sections.map((s, i) => `<li class="pg-sec" data-sec="${i}">
        <div class="pg-head"><b>${esc(s.bars)}</b><span>${esc(s.title)}</span>${s.repeat > 1 ? `<span class="pg-rep" id="pc-rep-${i}">×${s.repeat}</span>` : ''}</div>
        ${barGrid(s, `pc-g${i}`)}
        <p class="dim">${esc(s.text)}</p></li>`).join('')}</ol>
      <div class="controls">
        <div class="field"><label class="lab" for="pc-from">Play from</label><select id="pc-from">${secOpts}</select></div>
        <div class="field"><label class="lab" for="pc-to">to</label><select id="pc-to">${secOpts}</select></div>
        <label class="check"><input type="checkbox" id="pc-loop"> Loop</label>
      </div>
      <div class="row">
        <button type="button" class="tbtn" data-range="0-4">Whole intro</button>
        <button type="button" class="tbtn" data-range="1-1" data-loop="1">Loop the hi-hat bars</button>
        <button type="button" class="tbtn" data-range="2-4" data-loop="1">Loop kick, pickup and landing</button>
      </div>
      <p class="seg-dur" id="pc-dur" aria-live="polite"></p>
      <details><summary>Tempo trainer</summary><div class="row" style="margin-bottom:.6rem"><button type="button" class="tbtn" id="pc-ramp">Ramp ${p.startBpm} → ${p.recordBpm} BPM</button></div><div id="pc-trainer"></div></details>
      <details><summary>Volume and sounds</summary><div id="pc-mix"></div></details>
      <p class="dim">Rums plays the drum part only, with synthesized drums. Keys: <span class="kbd">Space</span> play or stop · <span class="kbd">Esc</span> stop.</p>
    </div>
    <div class="lesson-grid two">
      <div class="stack" style="gap:2rem">
        <section class="section"><h2>What you need</h2><p>${esc(p.kit)}</p></section>
        <section class="section"><h2>Hands and counting</h2><p>${esc(p.hands)}</p>
          <p>The song is in 4/4 at ${p.recordBpm} BPM. Count the 16th notes “1 e & a 2 e & a 3 e & a 4 e & a”: four hi-hat notes for every click. The letters in the grid show the hand (R, L) or the right foot (F); <b>&gt;</b> marks an accent.</p></section>
        <section class="section"><h2>Learn it in this order</h2><div class="box"><ol>${p.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div></section>
        <section class="section"><h2>Watch out for</h2><ul class="mistakes">${p.mistakes.map(s => `<li>${esc(s)}</li>`).join('')}</ul></section>
      </div>
      <div class="stack" style="gap:2rem">
        <section class="section"><h2>On a practice pad</h2><ul>${p.padTips.map(s => `<li>${esc(s)}</li>`).join('')}</ul></section>
        <section class="section"><h2>Rudiments that help</h2><ul>
          <li><a href="#/rudiments/single-stroke-roll">Single Stroke Roll</a>: the hi-hat part is singles, R L R L, with accents.</li>
          <li><a href="#/rudiments/single-paradiddle">Single Paradiddle</a>: practise accents on one hand while the other stays low.</li></ul></section>
        <section class="section"><h2>Sources</h2>
          <p class="note">This is Rums’ own description of the drum part, cross-checked against the sources below. It does not include the song’s recording, guitar part or lyrics. Listen to the recording to match the feel.</p>
          <ul>${p.sources.map(s => `<li><a href="${esc(s.url)}" rel="noopener">${esc(s.label)}</a>: ${esc(s.note)}</li>`).join('')}</ul></section>
      </div>
    </div>
  </div>`;
  const $ = (/** @type {string} */ s) => /** @type {any} */ (root.querySelector(s));
  const tempo = new TempoControl($('#pc-tempo'), { value: st.bpm, beatUnit: 'quarter', onChange: v => { st.bpm = v; updateDur(); if (transport.owner === owner) { const u = transport.setTempo(v); if (u != null) tempo.pending(`→ ${v} BPM from the next beat`); } } });
  const mixer = new Mixer($('#pc-mix'), { demo: true });
  let trainerCtl = new TrainerControls($('#pc-trainer'), { state: trainer, cycles: false, onChange: s => { trainer = s; } });
  scope.add(() => { tempo.destroy(); mixer.destroy(); trainerCtl.destroy(); });
  $('#pc-to').value = String(st.to);

  const region = () => ({ start: track.groups[st.from].start, end: track.groups[st.to].end });
  const updateDur = () => {
    const g = region(), bars = (g.end - g.start) / m.barTicks;
    $('#pc-dur').textContent = `${p.sections[st.from].bars}${st.to !== st.from ? ` to ${p.sections[st.to].bars}` : ''}: ${bars} bar${bars === 1 ? '' : 's'}, ${((g.end - g.start) * 60 / (st.bpm * 960)).toFixed(1)} s at ${st.bpm} BPM${st.loop ? ', looping' : ''}`;
  };
  const setRange = (/** @type {number} */ a, /** @type {number} */ b, /** @type {boolean|undefined} */ loop) => {
    st.from = Math.min(a, b); st.to = Math.max(a, b);
    $('#pc-from').value = String(st.from); $('#pc-to').value = String(st.to);
    if (loop != null) { st.loop = loop; $('#pc-loop').checked = loop; }
    updateDur();
    if (transport.owner === owner) start();
  };
  const plan = () => {
    const g = region();
    return new Plan({ meter: m, track, loopStart: g.start, loopEnd: g.end, loop: st.loop, countInBars: st.countIn,
      click: { on: true, sub: 1, beats: ['accent', 'normal', 'normal', 'normal'], subs: [] },
      gap: trainerCtl.activeGap(), program: trainerCtl.activeProgram() });
  };
  let raf = 0, litKey = '';
  const clear = () => { root.querySelectorAll('.pg-c.on, .pg-sec.on').forEach(e => e.classList.remove('on')); litKey = ''; };
  const stopped = (/** @type {string} */ why) => {
    cancelAnimationFrame(raf);
    clearController(owner);
    clear();
    $('#pc-play').innerHTML = `${ICONS.play}<span>Play</span>`;
    $('#pc-state').textContent = why === 'finished' ? 'Finished' : why === 'hidden' ? 'Stopped (page hidden)' : 'Ready';
    tempo.disable(false); tempo.pending(''); tempo.set(st.bpm);
    trainerCtl.host.querySelectorAll('input,select,button').forEach(x => { /** @type {HTMLInputElement} */ (x).disabled = false; });
    p.sections.forEach((s, i) => { const r = root.querySelector(`#pc-rep-${i}`); if (r) r.textContent = `×${s.repeat}`; });
    const rc = root.querySelector('#pc-g0-count'); if (rc) rc.textContent = '7';
  };
  scope.add(transport.on(e => { if (e.type === 'stop' && e.owner === owner) stopped(e.reason || ''); }));
  const frame = () => {
    const run = transport.run;
    if (transport.owner !== owner || !run) return;
    const vt = transport.visualNow();
    const u = transport.positionAt(vt);
    if (u != null) {
      if (u < 0) {
        const beat = Math.floor((u + run.plan.countIn) / 960) % 4;
        $('#pc-pos').textContent = 'Count-in'; $('#pc-beat').textContent = String(beat + 1);
      } else {
        const pos = run.plan.posAt(Math.floor(u));
        const bar = Math.floor(pos / m.barTicks), slot = Math.floor((pos % m.barTicks) / 240);
        const si = sectionBars.findIndex(b => bar >= b.start && bar < b.end);
        const key = `${bar}:${slot}`;
        if (key !== litKey && si >= 0) {
          litKey = key;
          root.querySelectorAll('.pg-c.on').forEach(e => e.classList.remove('on'));
          root.querySelectorAll('.pg-sec').forEach((e, i) => e.classList.toggle('on', i === si));
          root.querySelectorAll(`.pg-sec[data-sec="${si}"] .pg-c[data-k="${slot}"]`).forEach(e => e.classList.add('on'));
          const rep = bar - sectionBars[si].start + 1, sec = p.sections[si];
          const r = root.querySelector(`#pc-rep-${si}`); if (r) r.textContent = `${rep} of ${sec.repeat}`;
          if (!sec.pattern) { const c = root.querySelector(`#pc-g${si}-count`); if (c) c.textContent = String(rep); }
          $('#pc-pos').textContent = `Bar ${bar + 1} · beat ${Math.floor(slot / 4) + 1}`;
          $('#pc-beat').textContent = COUNTS[slot];
        }
      }
    }
    for (const e of run.planned) if (e.type === 'tempo' && e.t <= vt && e.bpm) { tempo.set(e.bpm); tempo.disable(true, `Trainer: ${e.bpm} BPM`); }
    raf = requestAnimationFrame(frame);
  };
  const start = async () => {
    if (!trainerCtl.valid()) { trainerCtl.showErrors(); announce('Fix the trainer settings first.'); return; }
    await ready();
    audio.setRunMode(st.mode !== 'click', st.mode !== 'demo');
    const prog = trainerCtl.activeProgram();
    transport.start(plan(), prog ? prog.start : st.bpm, owner);
    setController({ owner, pause: reason => transport.stop(reason) });
    $('#pc-play').innerHTML = `${ICONS.stop}<span>Stop</span>`;
    $('#pc-state').textContent = 'Playing';
    if (prog) { tempo.set(prog.start); tempo.disable(true, `Trainer: ${prog.start} BPM`); }
    trainerCtl.host.querySelectorAll('input,select,button').forEach(x => { /** @type {HTMLInputElement} */ (x).disabled = true; });
    announce(`Playing ${p.title} ${p.part.toLowerCase()} at ${prog ? prog.start : st.bpm} BPM`);
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  };
  const toggle = () => { if (transport.owner === owner) transport.stop('user'); else start(); };
  scope.on($('#pc-play'), 'click', toggle);
  scope.on($('#pc-stop'), 'click', () => { if (transport.owner === owner) transport.stop('user'); });
  scope.add(bindSeg(root, 'pc-mode', v => {
    st.mode = v;
    if (transport.owner === owner || !transport.playing) audio.setRunMode(v !== 'click', v !== 'demo');
    $('#pc-modenote').textContent = v === 'click' ? 'Click only: the grid keeps moving so you can play the part yourself.' : '';
  }));
  scope.add(bindSeg(root, 'pc-ci', v => { st.countIn = +v; }));
  scope.on($('#pc-from'), 'change', () => setRange(+$('#pc-from').value, Math.max(+$('#pc-from').value, +$('#pc-to').value)));
  scope.on($('#pc-to'), 'change', () => setRange(Math.min(+$('#pc-from').value, +$('#pc-to').value), +$('#pc-to').value));
  scope.on($('#pc-loop'), 'change', () => { st.loop = $('#pc-loop').checked; updateDur(); if (transport.owner === owner) start(); });
  root.querySelectorAll('[data-range]').forEach(b => scope.on(b, 'click', () => {
    const [a, c] = /** @type {string} */ (/** @type {HTMLElement} */ (b).dataset.range).split('-').map(Number);
    setRange(a, c, /** @type {HTMLElement} */ (b).dataset.loop === '1');
  }));
  scope.on($('#pc-ramp'), 'click', () => {
    trainer = { ...trainer, kind: 'ramp', start: p.startBpm, target: p.recordBpm, step: 6, every: 4, unit: 'bars' };
    trainerCtl.destroy();
    trainerCtl = new TrainerControls($('#pc-trainer'), { state: trainer, cycles: false, onChange: s => { trainer = s; } });
    announce(`Trainer set: ${p.startBpm} to ${p.recordBpm} BPM, up 6 every 4 bars. Press Play.`);
  });
  scope.on(document, 'keydown', (/** @type {KeyboardEvent} */ e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
    if ((e.key === ' ' || e.key === 'Enter') && isActivationTarget(e.target)) return;
    if (e.key === ' ') { e.preventDefault(); toggle(); }
    else if (e.key === 'Escape' && transport.owner === owner) { e.preventDefault(); transport.stop('user'); }
  });
  updateDur();
  return () => { cancelAnimationFrame(raf); if (transport.owner === owner) transport.stop('leave'); clearController(owner); scope.dispose(); };
}

export { BY_PIECE };
