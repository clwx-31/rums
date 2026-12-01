// @ts-check
/* First Sticks: the original beginner course, now running on the shared transport and
   audio engine (one clock, one mixer, one thing playing at a time). */

import { Scope, setMeta, reducedMotion, announce } from './dom.js';
import { PadView } from './pad.js';
import { MetronomeUI } from './metronome.js';
import { meter as mkMeter } from '../music/ticks.js';
import { Plan } from '../engine/plan.js';
import { transport, audio, ready, setController, clearController } from '../app.js';

/** @typedef {import('../engine/plan.js').TrackEvent} TrackEvent */

const M44 = mkMeter('4/4');
const BEATS44 = /** @type {('accent'|'normal')[]} */ (['accent', 'normal', 'normal', 'normal']);
const PATS = /** @type {Record<string,string>} */ ({ singles: 'RL', doubles: 'RRLL', paradiddle: 'RLRRLRLL' });
const pat = (/** @type {string} */ name, /** @type {string} */ lead) => (lead === 'L' ? PATS[name].replace(/[RL]/g, c => (c === 'R' ? 'L' : 'R')) : PATS[name]);
function countLabel(/** @type {number} */ k, /** @type {number} */ sub) {
  const beat = Math.floor(k / sub) % 4 + 1, w = k % sub;
  if (w === 0) return String(beat);
  if (sub === 2) return '&';
  if (sub === 8) return w % 2 ? '·' : ['', 'e', '&', 'a'][w / 2];
  return ['', 'e', '&', 'a'][w];
}
function renderCells(/** @type {HTMLElement} */ el, /** @type {string[]} */ steps, /** @type {number} */ sub, acc = false) {
  el.style.setProperty('--cols', String(Math.min(steps.length, 16)));
  el.classList.toggle('n16', steps.length >= 16);
  el.innerHTML = steps.map((s, k) => `<div class="cell${k % sub === 0 ? ' beat' : ''}"><span class="cnt">${countLabel(k, sub)}</span>${[...s].map(h => `<span class="hand h${h}">${h}</span>`).join('')}<span class="acc">${acc && k % sub === 0 ? '&gt;' : ''}</span></div>`).join('');
}
const light = (/** @type {HTMLElement} */ el, /** @type {number} */ k) => { [...el.children].forEach((c, i) => c.classList.toggle('on', i === k)); };
const clickOn = (/** @type {Partial<import('../engine/plan.js').ClickSettings>} */ o = {}) => ({ on: true, sub: 1, beats: BEATS44, subs: [], ...o });

/**
 * Small helper: start a run owned by a First Sticks tool and drive its visuals.
 * @param {string} owner @param {Plan} plan @param {number} bpm
 * @param {(vt:number, run:NonNullable<typeof transport.run>) => void} onFrame
 */
function runTool(owner, plan, bpm, onFrame) {
  transport.start(plan, bpm, owner);
  setController({ owner, pause: reason => transport.stop(reason) });
  let raf = 0;
  const step = () => {
    if (transport.owner !== owner || !transport.run) { clearController(owner); return; }
    onFrame(transport.visualNow(), transport.run);
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => cancelAnimationFrame(raf);
}
/** Latest note column that has sounded. */
function currentCol(/** @type {number} */ vt, /** @type {NonNullable<typeof transport.run>} */ run) {
  let col = -1;
  for (const e of run.planned) if (e.type === 'note' && e.attack <= vt && e.ev && e.ev.col != null) col = e.ev.col;
  return col;
}

/** @param {HTMLElement} root @param {string} [section] */
export function mountBasics(root, section) {
  const scope = new Scope();
  setMeta('First Sticks beginner course', 'Eight short lessons for a brand-new drummer with a practice pad: set-up, grip, the four strokes, counting, an even-hands test, the kit, a first beat and a daily routine.');
  const tpl = /** @type {HTMLTemplateElement} */ (document.getElementById('tpl-basics'));
  root.innerHTML = '';
  root.appendChild(tpl.content.cloneNode(true));
  const $ = (/** @type {string} */ id) => /** @type {any} */ (root.querySelector(`#${id}`));
  const reduced = reducedMotion();
  const stopOwned = (/** @type {string} */ owner) => { if (transport.owner === owner) transport.stop('user'); };
  scope.add(() => { if (transport.owner && transport.owner.startsWith('fs-')) transport.stop('leave'); });
  const onStop = (/** @type {string} */ owner, /** @type {(reason:string) => void} */ fn) => scope.add(transport.on(e => { if (e.type === 'stop' && e.owner === owner) fn(e.reason || ''); }));
  const seg = (/** @type {HTMLElement} */ el, /** @type {(v:string) => void} */ fn) => scope.on(el, 'click', e => {
    const b = /** @type {HTMLElement} */ (e.target).closest('button[data-v]');
    if (!b || /** @type {HTMLButtonElement} */ (b).disabled) return;
    el.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    fn(/** @type {string} */ (b.dataset.v));
  });

  /* ---------- countdown to the kit ---------- */
  {
    const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let x = new Date(now.getFullYear(), 11, 25);
    if (today > x) x = new Date(now.getFullYear() + 1, 11, 25);
    const d = Math.round((+x - +today) / 864e5);
    $('countdown').textContent = d === 0 ? 'Kit day is today' : `${d} ${d === 1 ? 'day' : 'days'} until 25 December`;
  }

  /* ---------- fulcrum lab ---------- */
  {
    const pos = $('lab-pos'), ten = $('lab-ten'), stick = $('lab-stick'), pivot = $('lab-pivot'), res = $('lab-res');
    let raf = 0;
    const G = 1800, H = 40;
    const px = () => 40 + (+pos.value / 100) * 320;
    const rest = (/** @type {number} */ p, /** @type {number} */ T) => (0.25 + 0.55 * Math.exp(-Math.pow((p - 0.33) / 0.14, 2))) * (T < 10 ? 0.7 : T <= 30 ? 1 : 1 - ((T - 30) / 70) * 0.75);
    const setAngle = (/** @type {number} */ h) => { const arm = (1 - +pos.value / 100) * 320; stick.setAttribute('transform', `rotate(${(-Math.asin(Math.min(1, h / arm)) * 180 / Math.PI).toFixed(2)} ${px()} 110)`); };
    const update = () => {
      cancelAnimationFrame(raf);
      const p = +pos.value, T = +ten.value;
      $('lab-pos-o').textContent = p; $('lab-ten-o').textContent = T;
      pivot.setAttribute('transform', `translate(${px()} 0)`);
      setAngle(0);
      $('lab-fb-pos').textContent = p < 22 ? 'Too close to the butt end. The stick feels long and heavy and hardly bounces.' : p < 28 ? 'Close. Slide the pivot up a little.' : p <= 38 ? 'This is the balance point, about a third of the way up. The stick does the work.' : p <= 47 ? 'A little high. Slide back toward the butt end.' : 'Choked up too far. You lose reach and the tip has no weight behind it.';
      $('lab-fb-ten').textContent = T < 10 ? 'Too loose. The stick wobbles and can slip out. Keep thumb and index finger closed on it.' : T <= 37 ? 'Relaxed. Firm at the pivot, soft everywhere else.' : T <= 65 ? 'Getting tense. Your hand is soaking up the bounce.' : 'Death grip. No bounce, and this is how wrists and forearms get sore.';
    };
    const finish = (/** @type {number} */ n) => { res.textContent = `Rebounds: ${n}${n >= 6 ? '. That is the grip.' : '. Aim for 6 or more.'}`; };
    const drop = async () => {
      await ready();
      cancelAnimationFrame(raf);
      const e = rest(+pos.value / 100, +ten.value);
      let n = 0;
      if (reduced) { let vv = Math.sqrt(2 * G * H); while (vv * e >= 60) { n++; vv *= e; } finish(n); return; }
      let h = H, v = 0, last = performance.now();
      res.textContent = 'Rebounds: 0';
      setAngle(h);
      const stepF = (/** @type {number} */ now) => {
        const dt = Math.min(0.032, (now - last) / 1000); last = now;
        v -= G * dt; h += v * dt;
        let done = false;
        if (h <= 0) {
          h = 0; const rv = -v * e;
          audio.audition({ hand: 'R', level: rv > 400 ? 'tap' : 'grace' });
          if (rv >= 60) { n++; v = rv; res.textContent = `Rebounds: ${n}`; } else done = true;
        }
        setAngle(h);
        if (done) finish(n); else raf = requestAnimationFrame(stepF);
      };
      raf = requestAnimationFrame(stepF);
    };
    scope.on(pos, 'input', update); scope.on(ten, 'input', update); scope.on($('lab-drop'), 'click', drop);
    scope.add(() => cancelAnimationFrame(raf));
    update();
  }

  /* ---------- grip styles ---------- */
  {
    const T = /** @type {Record<string,string>} */ ({
      american: 'Palms turned about 45 degrees, halfway between flat and thumbs-up. Wrists and fingers both get to work. Start here: it is the most natural position and it works on every part of the kit.',
      german: 'Palms flat to the floor, elbows slightly out, all wrist. It gives the most power and is common in rock and marching playing.',
      french: 'Thumbs on top, palms facing each other, mostly fingers. It is fast and light, and you will meet it later on the ride cymbal and timpani.',
    });
    seg($('style-seg'), v => { $('style-txt').textContent = T[v]; });
    $('style-txt').textContent = T.american;
  }

  /* ---------- sticking trainer ---------- */
  {
    const owner = 'fs-trainer', st = { pat: 'singles', sub: 2, lead: 'L', acc: false };
    const cells = $('tr-cells'), btn = $('tr-play'), bpm = $('tr-bpm');
    const TIPS = /** @type {Record<string,string>} */ ({ singles: 'Single strokes: one note per hand. Match the stick heights.', doubles: 'Double strokes: two notes per hand. Make the second note as loud as the first.', paradiddle: 'Paradiddle: two singles, then a double. The lead hand swaps every beat or two.' });
    let stopFrame = () => {};
    const n = () => { const bar = 4 * st.sub, pl = PATS[st.pat].length; return bar % pl === 0 ? bar : bar * 2; };
    const render = () => { const p = pat(st.pat, st.lead); renderCells(cells, Array.from({ length: n() }, (_, k) => p[k % p.length]), st.sub, st.acc); $('tr-tip').textContent = TIPS[st.pat]; };
    const plan = () => {
      const p = pat(st.pat, st.lead), N = n(), step = 960 / st.sub;
      /** @type {TrackEvent[]} */
      const events = Array.from({ length: N }, (_, k) => ({ tick: k * step, hand: /** @type {'R'|'L'} */ (p[k % p.length]), level: st.acc && k % st.sub === 0 ? 'accent' : 'tap', col: k }));
      return new Plan({ meter: M44, track: { length: N * step, events }, click: clickOn() });
    };
    const play = async () => {
      await ready(); audio.setRunMode(true, true);
      stopFrame = runTool(owner, plan(), +bpm.value, (vt, run) => light(cells, currentCol(vt, run)));
      btn.textContent = 'Stop';
    };
    onStop(owner, () => { stopFrame(); btn.textContent = 'Play'; light(cells, -1); });
    const change = () => { const was = transport.owner === owner; render(); if (was) play(); };
    seg($('tr-pat'), v => { st.pat = v; change(); });
    seg($('tr-sub'), v => { st.sub = +v; change(); });
    seg($('tr-lead'), v => { st.lead = v; change(); });
    scope.on($('tr-acc'), 'change', (/** @type {any} */ e) => { st.acc = e.target.checked; change(); });
    scope.on(bpm, 'input', () => { $('tr-bpm-o').textContent = bpm.value; if (transport.owner === owner) transport.setTempo(+bpm.value); });
    scope.on(btn, 'click', () => { if (transport.owner === owner) stopOwned(owner); else play(); });
    render();
  }

  /* ---------- even hands test ---------- */
  {
    const owner = 'fs-test', st = { pat: 'singles', lead: 'L' }, NOTES = 32;
    const cells = $('g-cells'), btn = $('g-start'), bpm = $('g-bpm'), status = $('g-status'), strip = $('g-strip');
    /** @type {{t:number, hand:string, hit:any}[]} */
    let exp = [];
    let running = false, stopFrame = () => {}, stepSec = 0.5;
    const render = () => { const p = pat(st.pat, st.lead); renderCells(cells, Array.from({ length: 8 }, (_, k) => p[k % p.length]), 2); };
    const lock = (/** @type {boolean} */ on) => { root.querySelectorAll('#g-pat button,#g-lead button').forEach(b => { /** @type {HTMLButtonElement} */ (b).disabled = on; }); bpm.disabled = on; };
    const start = async () => {
      const how = await ready();
      if (how !== 'sound') { status.textContent = 'This test needs sound, and the browser is not playing audio. Check that the device is not muted, then press Start again.'; return; }
      audio.setRunMode(true, true);
      const p = pat(st.pat, st.lead);
      stepSec = 60 / +bpm.value / 2;
      exp = Array.from({ length: NOTES }, (_, k) => ({ t: NaN, hand: p[k % p.length], hit: null }));
      strip.querySelectorAll('i').forEach((/** @type {Element} */ d) => d.remove());
      ['g-sL', 'g-sR', 'g-sA'].forEach(id => { $(id).textContent = '–'; });
      $('g-verdict').textContent = 'Running. Tap each letter as it lights up.';
      // Silent guide notes mark the expected times; only the click sounds.
      /** @type {TrackEvent[]} */
      const events = Array.from({ length: NOTES }, (_, k) => ({ tick: k * 480, hand: null, level: 'tap', voice: 'none', col: k }));
      running = true; lock(true); btn.textContent = 'Stop';
      let lastBar = -2;
      stopFrame = runTool(owner, new Plan({ meter: M44, track: { length: NOTES * 480, events }, loop: false, countInBars: 1, click: clickOn() }), +bpm.value, (vt, run) => {
        for (const e of run.planned) if (e.type === 'note' && e.ev && e.ev.col != null && exp[e.ev.col]) exp[e.ev.col].t = e.t;
        const u = transport.positionAt(vt);
        if (u == null) return;
        if (u < 0) { const b = Math.floor((u + 3840) / 960) + 1; status.textContent = `Count-in: ${Math.min(4, Math.max(1, b))}`; }
        else {
          const k = Math.floor(u / 480);
          light(cells, k % 8);
          const bar = Math.floor(k / 8);
          if (bar !== lastBar && bar < 4) { lastBar = bar; status.textContent = `Bar ${bar + 1} of 4`; }
        }
      });
    };
    const tap = (/** @type {'L'|'R'} */ hand) => {
      const padEl = $(hand === 'L' ? 'g-padL' : 'g-padR');
      padEl.classList.add('hit'); setTimeout(() => padEl.classList.remove('hit'), 90);
      audio.audition({ hand, level: 'tap' });
      if (!running) return;
      const t = audio.visualNow();
      let best = null, bd = 1e9;
      for (const x of exp) { if (x.hit || !Number.isFinite(x.t)) continue; const d = Math.abs(t - x.t); if (d < bd) { bd = d; best = x; } }
      if (!best || bd > stepSec / 2) return;
      const dt = (t - best.t) * 1000;
      best.hit = { dt, hand, ok: hand === best.hand };
      const dot = document.createElement('i');
      dot.className = (hand === 'L' ? 'dl' : 'dr') + (best.hit.ok ? '' : ' wrong');
      dot.style.left = `${Math.max(2, Math.min(98, 50 + (dt / 120) * 50))}%`;
      strip.appendChild(dot);
    };
    const results = () => {
      /** @type {Record<string, number[]>} */
      const by = { L: [], R: [] };
      let ok = 0; const all = [];
      for (const x of exp) { if (!x.hit) continue; by[x.hit.hand].push(x.hit.dt); all.push(x.hit.dt); if (x.hit.ok) ok++; }
      const avgAbs = (/** @type {number[]} */ a) => (a.length ? a.reduce((s, v) => s + Math.abs(v), 0) / a.length : null);
      const avg = (/** @type {number[]} */ a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
      const l = avgAbs(by.L), r = avgAbs(by.R);
      $('g-sL').textContent = l == null ? '–' : `${Math.round(l)} ms`;
      $('g-sR').textContent = r == null ? '–' : `${Math.round(r)} ms`;
      $('g-sA').textContent = `${ok}/${NOTES}`;
      status.textContent = 'Done.';
      const v = $('g-verdict');
      if (all.length < 8) { v.textContent = 'Not enough taps to score. Press Start, wait for the four clicks, then tap F and J (or the two pads) with the letters.'; return; }
      const parts = [], overall = /** @type {number} */ (avgAbs(all)), bias = avg(all);
      if (l != null && r != null) { const diff = l - r; parts.push(diff > 8 ? `Your left hand is about ${Math.round(diff)} ms looser than your right. Run it again leading with the left.` : diff < -8 ? `Your right hand is about ${Math.round(-diff)} ms looser than your left.` : 'Your hands are even, within 8 ms of each other.'); }
      else parts.push('Only one hand registered. Use F for left and J for right.');
      parts.push(overall < 25 ? 'Timing is tight. Try 5 BPM faster or a harder pattern.' : overall < 45 ? 'Timing is close. Stay at this tempo until the average drops under 25 ms.' : 'Timing is loose. Stay at this tempo or slower and listen for your tap landing exactly on the click.');
      if (bias < -20) parts.push('You are rushing, landing ahead of the click.'); else if (bias > 20) parts.push('You are dragging, landing behind the click.');
      if (ok < all.length) parts.push(`${all.length - ok} notes were played with the wrong hand (hollow dots).`);
      if (NOTES - all.length > 0) parts.push(`${NOTES - all.length} notes were missed.`);
      v.textContent = parts.join(' ');
    };
    onStop(owner, reason => {
      stopFrame(); running = false; lock(false); btn.textContent = 'Start'; light(cells, -1);
      if (reason === 'finished') setTimeout(results, 150);
      else { status.textContent = 'Stopped.'; $('g-verdict').textContent = 'Run stopped before the end. Press Start to try again.'; }
    });
    seg($('g-pat'), v => { st.pat = v; render(); });
    seg($('g-lead'), v => { st.lead = v; render(); });
    scope.on(bpm, 'input', () => { $('g-bpm-o').textContent = bpm.value; });
    scope.on(btn, 'click', () => { if (transport.owner === owner) stopOwned(owner); else start(); });
    for (const [id, h] of /** @type {[string,'L'|'R'][]} */ ([['g-padL', 'L'], ['g-padR', 'R']])) scope.on($(id), 'pointerdown', (/** @type {Event} */ e) => { e.preventDefault(); ready(); tap(h); });
    scope.on(document, 'keydown', (/** @type {KeyboardEvent} */ e) => {
      if (!running || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'f') { e.preventDefault(); tap('L'); } else if (k === 'j') { e.preventDefault(); tap('R'); }
    });
    render();
  }

  /* ---------- kit map ---------- */
  {
    const K = /** @type {Record<string,[string,string,string,string]>} */ ({
      snare: ['Snare drum', 'Mostly left hand', 'The sharp crack on beats 2 and 4. Everything you practise on the pad transfers straight to this drum.', 'sn'],
      hihat: ['Hi-hat', 'Right hand, left foot on the pedal', 'Two cymbals on a pedal stand. Foot down gives a tight tick, foot up gives a wash. It keeps the steady eighth notes in most beats.', 'hh'],
      kick: ['Kick drum', 'Right foot', 'The low thump, played with a pedal. To begin with it lands on beats 1 and 3.', 'k'],
      tom1: ['High tom', 'Either hand', 'Mounted over the kick. Used in fills, usually moving from the highest drum to the lowest.', 't1'],
      tom2: ['Mid tom', 'Either hand', 'The second mounted tom, a step lower in pitch than the first.', 't2'],
      floor: ['Floor tom', 'Either hand', 'Stands on its own legs to your right. The lowest tom and the usual end of a fill.', 'ft'],
      crash: ['Crash cymbal', 'Either hand', 'A loud accent. Usually hit on beat 1 after a fill to mark a new section of the song.', 'cr'],
      ride: ['Ride cymbal', 'Right hand', 'Takes over the steady pattern from the hi-hat in louder or more open sections, such as a chorus.', 'rd'],
    });
    const parts = root.querySelectorAll('.kp');
    const show = async (/** @type {string} */ k, /** @type {boolean} */ sound) => {
      const d = K[k];
      $('k-name').textContent = d[0]; $('k-who').textContent = d[1]; $('k-txt').textContent = d[2];
      parts.forEach(p => p.classList.toggle('sel', /** @type {HTMLElement} */ (p).dataset.k === k));
      if (sound) { await ready(); audio.audition({ voice: d[3], hand: null, level: 'accent' }); }
    };
    parts.forEach(p => {
      scope.on(p, 'click', () => show(/** @type {string} */ (/** @type {HTMLElement} */ (p).dataset.k), true));
      scope.on(p, 'keydown', (/** @type {KeyboardEvent} */ e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(/** @type {string} */ (/** @type {HTMLElement} */ (p).dataset.k), true); } });
    });
    show('snare', false);
  }

  /* ---------- beat grid ---------- */
  {
    const owner = 'fs-grid';
    const ROWS = [['hh', 'Hi-hat', 'right hand', 'R'], ['sn', 'Snare', 'left hand', 'L'], ['kd', 'Kick', 'right foot', 'F']];
    const PRE = [
      { hh: [1, 1, 1, 1, 1, 1, 1, 1], sn: [0, 0, 1, 0, 0, 0, 1, 0], kd: [1, 0, 0, 0, 1, 0, 0, 0] },
      { hh: [1, 1, 1, 1, 1, 1, 1, 1], sn: [0, 0, 1, 0, 0, 0, 1, 0], kd: [1, 0, 0, 0, 1, 1, 0, 0] },
      { hh: [1, 1, 1, 1, 1, 1, 1, 1], sn: [0, 0, 1, 0, 0, 0, 1, 0], kd: [1, 0, 0, 1, 1, 0, 0, 0] },
    ];
    const CNT = ['1', '&', '2', '&', '3', '&', '4', '&'];
    const grid = $('sq-grid'), btn = $('sq-play'), bpm = $('sq-bpm');
    /** @type {Record<string, number[]>} */
    let g = {};
    let stopFrame = () => {};
    const render = () => {
      let h = '<span></span>';
      CNT.forEach((c, i) => { h += `<span class="hd${i % 2 === 0 ? ' b' : ''}" data-c="${i}">${c}</span>`; });
      for (const [k, name, limb] of ROWS) {
        h += `<span class="rl">${name}<small>${limb}</small></span>`;
        for (let s = 0; s < 8; s++) h += `<button type="button" class="sqb ${k}" data-r="${k}" data-s="${s}" aria-pressed="${!!g[k][s]}" aria-label="${name} on count ${CNT[s]}${s % 2 ? ` after ${CNT[s - 1]}` : ''}"></button>`;
      }
      grid.innerHTML = h;
    };
    const load = (/** @type {number} */ i) => { g = { hh: [...PRE[i].hh], sn: [...PRE[i].sn], kd: [...PRE[i].kd] }; render(); if (transport.owner === owner) transport.refresh(plan()); };
    const col = (/** @type {number} */ s) => {
      grid.querySelectorAll('.sqb').forEach((/** @type {HTMLElement} */ b) => b.classList.toggle('col', +(b.dataset.s || -1) === s));
      grid.querySelectorAll('.hd').forEach((/** @type {HTMLElement} */ b) => b.classList.toggle('on', +(b.dataset.c || -1) === s));
    };
    const plan = () => {
      /** @type {TrackEvent[]} */
      const events = [];
      for (let s = 0; s < 8; s++) for (const [k, , , hand] of ROWS) if (g[k][s]) events.push({ tick: s * 480, hand: /** @type {any} */ (hand), level: k === 'hh' && s % 2 ? 'tap' : 'accent', voice: k === 'kd' ? 'k' : k, col: s });
      if (!events.length) events.push({ tick: 0, hand: null, level: 'tap', voice: 'none', col: 0 });
      return new Plan({ meter: M44, track: { length: 3840, events }, click: { ...clickOn(), on: false } });
    };
    scope.on(grid, 'click', e => {
      const b = /** @type {HTMLElement} */ (e.target).closest('.sqb');
      if (!b) return;
      const r = /** @type {string} */ (b.dataset.r), s = +(b.dataset.s || 0);
      g[r][s] = g[r][s] ? 0 : 1;
      b.setAttribute('aria-pressed', String(!!g[r][s]));
      // Edits are heard from the next beat after what is already queued.
      if (transport.owner === owner) transport.refresh(plan());
    });
    seg($('sq-pre'), v => load(+v));
    scope.on(bpm, 'input', () => { $('sq-bpm-o').textContent = bpm.value; if (transport.owner === owner) transport.setTempo(+bpm.value); });
    onStop(owner, () => { stopFrame(); btn.textContent = 'Play'; col(-1); });
    scope.on(btn, 'click', async () => {
      if (transport.owner === owner) { stopOwned(owner); return; }
      await ready(); audio.setRunMode(true, true);
      stopFrame = runTool(owner, plan(), +bpm.value, (vt, run) => col(currentCol(vt, run)));
      btn.textContent = 'Stop';
    });
    load(0);
  }

  /* ---------- routine: shared metronome, demos and timers ---------- */
  {
    const metro = new MetronomeUI($('fs-metro'), { compact: true, owner: 'fs-metro' });
    scope.add(() => metro.destroy());
    const ITEMS = /** @type {[string,string,number][]} */ ([
      ['singles', 'Single strokes, left hand leading, 60 to 80 BPM', 3],
      ['left', 'Left hand only. Watch the rebound and match the right hand’s stick height', 3],
      ['doubles', 'Double strokes, left hand leading', 3],
      ['para', 'Paradiddles', 3],
      ['accent', 'Subdivision ladder: metronome on Ladder, one bar each of quarters, eighths, sixteenths and 32nds', 3],
      ['beat', 'First beat: right hand on knee, left hand on pad, right foot on floor', 5],
    ]);
    const KEY = 'first-sticks-routine', list = $('rt-list');
    const d = new Date(), today = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    /** @type {Record<string, boolean>} */
    let done = {};
    try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.d === today && s.done && typeof s.done === 'object') done = s.done; } catch (_) { /* unreadable: start fresh */ }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ d: today, done })); } catch (_) { /* storage blocked */ } };
    const prog = () => { const n = ITEMS.filter(i => done[i[0]]).length; $('rt-prog').textContent = n === ITEMS.length ? 'All 6 done today.' : `${n} of 6 done today.`; };
    const fmt = (/** @type {number} */ ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    /** @type {null|{btn:HTMLElement, id:number}} */
    let tm = null;
    const stopTimer = () => { if (!tm) return; clearInterval(tm.id); tm.btn.textContent = /** @type {string} */ (tm.btn.dataset.label); tm.btn.classList.remove('run'); tm = null; };
    scope.add(stopTimer);
    const startTimer = async (/** @type {HTMLElement} */ btn, /** @type {number} */ mins, /** @type {string} */ id) => {
      stopTimer(); await ready();
      const end = Date.now() + mins * 60000;
      btn.classList.add('run'); btn.textContent = `${fmt(mins * 60000)} stop`;
      tm = { btn, id: window.setInterval(() => {
        const r = end - Date.now();
        if (r <= 0) { stopTimer(); audio.chime(); done[id] = true; save(); prog(); const cb = /** @type {HTMLInputElement|null} */ (root.querySelector(`#rt-${id}`)); if (cb) cb.checked = true; }
        else btn.textContent = `${fmt(r)} stop`;
      }, 250) };
    };
    const rep = (/** @type {string} */ p, /** @type {number} */ n) => Array.from({ length: n }, (_, i) => p[i % p.length]);
    const SUBN = /** @type {Record<number,string>} */ ({ 1: 'Quarters', 2: 'Eighths', 4: 'Sixteenths', 8: '32nds' });
    const DEMOS = /** @type {Record<string,{bpm:number, kit?:boolean, tip:string, bars:{sub:number, steps:string[]}[]}>} */ ({
      singles: { bpm: 60, tip: 'One note per hand, left hand first. Both sticks should rise to the same height.', bars: [{ sub: 2, steps: rep('LR', 8) }] },
      left: { bpm: 60, tip: 'Left hand alone on every eighth note. Throw it down and let it rebound. Do not lift it back up yourself.', bars: [{ sub: 2, steps: rep('L', 8) }] },
      doubles: { bpm: 60, tip: 'Two notes per hand. Throw the first, let the second bounce, and make both equally loud.', bars: [{ sub: 2, steps: rep('LLRR', 8) }] },
      para: { bpm: 60, tip: 'Left right left left, then right left right right. The hand that starts each group of four swaps every time.', bars: [{ sub: 2, steps: rep('LRLLRLRR', 8) }] },
      accent: { bpm: 50, tip: 'One bar of each, then round again. The click stays the same. Lower the sticks as the notes get faster.', bars: [{ sub: 1, steps: rep('LR', 4) }, { sub: 2, steps: rep('LR', 8) }, { sub: 4, steps: rep('LR', 16) }, { sub: 8, steps: rep('LR', 32) }] },
      beat: { bpm: 70, kit: true, tip: 'R is your right hand on your knee (the hi-hat). L is your left hand on the pad (the snare). F is your right foot on the floor (the kick).', bars: [{ sub: 2, steps: ['RF', 'R', 'RL', 'R', 'RF', 'R', 'RL', 'R'] }] },
    });
    const buildDemo = (/** @type {HTMLElement} */ li, /** @type {string} */ id, /** @type {boolean} */ open) => {
      const d = DEMOS[id], owner = `fs-demo-${id}`;
      const box = /** @type {HTMLElement} */ (li.querySelector('.demo')), tog = /** @type {HTMLElement} */ (li.querySelector('.dbtn'));
      box.innerHTML = `<div class="padhost" style="max-width:360px"></div><p class="dim">${d.tip}</p><div class="cells"></div>
        <div class="controls"><div class="field"><label class="lab" for="dm-${id}-bpm">Tempo: <output>${d.bpm}</output> BPM</label><input type="range" id="dm-${id}-bpm" min="40" max="120" value="${d.bpm}"></div>
        <label class="check"><input type="checkbox" id="dm-${id}-snd" checked> Play the notes (untick for click only)</label></div>
        <div class="row"><button type="button" class="btn">Play demo</button><span class="readout"></span></div>`;
      const cells = /** @type {HTMLElement} */ (box.querySelector('.cells')), bpm = /** @type {HTMLInputElement} */ (box.querySelector('input[type=range]'));
      const snd = /** @type {HTMLInputElement} */ (box.querySelector('input[type=checkbox]')), btn = /** @type {HTMLElement} */ (box.querySelector('.btn')), info = /** @type {HTMLElement} */ (box.querySelector('.readout'));
      const pad = new PadView(/** @type {HTMLElement} */ (box.querySelector('.padhost')));
      let cur = -1, stopFrame = () => {};
      const show = (/** @type {number} */ bi) => { cur = bi; renderCells(cells, d.bars[bi].steps, d.bars[bi].sub); if (d.bars.length > 1) info.textContent = SUBN[d.bars[bi].sub]; };
      /** @type {{bi:number,k:number}[]} */
      const map = [];
      /** @type {TrackEvent[]} */
      const events = [];
      d.bars.forEach((bar, bi) => bar.steps.forEach((s, k) => {
        const tick = bi * 3840 + k * (960 / bar.sub), col = map.length;
        map.push({ bi, k });
        for (const c of s) events.push({ tick, hand: /** @type {any} */ (c), level: 'tap', voice: d.kit ? (c === 'R' ? 'hh' : c === 'L' ? 'sn' : 'k') : undefined, col, technique: 'stroke' });
      }));
      const play = async () => {
        await ready();
        audio.setRunMode(snd.checked, true);
        stopFrame = runTool(owner, new Plan({ meter: M44, track: { length: d.bars.length * 3840, events }, click: clickOn() }), +bpm.value, (vt, run) => {
          const c = currentCol(vt, run);
          if (c >= 0) { const m = map[c]; if (m.bi !== cur) show(m.bi); light(cells, m.k); }
          /** @type {import('./pad.js').VisStroke[]} */
          const vis = [];
          for (const e of run.planned) if (e.type === 'note' && e.ev && (e.ev.hand === 'R' || e.ev.hand === 'L')) vis.push({ attack: e.attack, hand: e.ev.hand, level: 'tap', key: `${e.run}:${e.u}:${e.ev.hand}` });
          pad.frame(vt, vis);
        });
        btn.textContent = 'Stop';
      };
      onStop(owner, () => { stopFrame(); btn.textContent = 'Play demo'; light(cells, -1); pad.rest(); if (cur !== 0) show(0); });
      scope.on(btn, 'click', () => { if (transport.owner === owner) stopOwned(owner); else play(); });
      scope.on(bpm, 'input', () => { /** @type {HTMLElement} */ (box.querySelector('output')).textContent = bpm.value; if (transport.owner === owner) transport.setTempo(+bpm.value); });
      scope.on(snd, 'change', () => { if (transport.owner === owner) audio.setRunMode(snd.checked, true); });
      const setOpen = (/** @type {boolean} */ on) => { box.hidden = !on; tog.setAttribute('aria-expanded', String(on)); tog.textContent = on ? 'Hide demo' : 'Show demo'; if (!on) stopOwned(owner); };
      scope.on(tog, 'click', () => setOpen(box.hidden));
      show(0); setOpen(open);
    };
    ITEMS.forEach((it, idx) => {
      const li = document.createElement('li');
      li.innerHTML = `<div class="rrow"><label><input type="checkbox" id="rt-${it[0]}"${done[it[0]] ? ' checked' : ''}><span>${it[1]}</span></label><button type="button" class="tbtn dbtn" aria-expanded="false">Show demo</button><button type="button" class="tbtn tmr" data-label="${it[2]} min timer" aria-label="Start a ${it[2]} minute timer">${it[2]} min timer</button></div><div class="tool demo" hidden></div>`;
      scope.on(/** @type {HTMLElement} */ (li.querySelector('input')), 'change', (/** @type {any} */ e) => { done[it[0]] = e.target.checked; save(); prog(); });
      const b = /** @type {HTMLElement} */ (li.querySelector('.tmr'));
      scope.on(b, 'click', () => { if (tm && tm.btn === b) stopTimer(); else startTimer(b, it[2], it[0]); });
      list.appendChild(li);
      buildDemo(li, it[0], idx === 0);
    });
    prog();
  }

  if (section) requestAnimationFrame(() => { const el = root.querySelector(`#${CSS.escape(section)}`); if (el) { el.scrollIntoView(); announce(`${el.querySelector('h2')?.textContent || ''}`); } });
  return () => scope.dispose();
}
