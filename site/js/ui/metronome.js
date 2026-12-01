// @ts-check
/* Metronome for free practice. Same transport and controls as the lesson player; its own
   meter never touches a rudiment's verified meter. A compact form is embedded in the
   First Sticks daily routine. */

import { esc, Scope, ICONS, setMeta, announce, fmtTime, isTypingTarget, isActivationTarget } from './dom.js';
import { TempoControl, Mixer, segHTML, bindSeg, setSeg, nextId } from './controls.js';
import { ClickControls, TrainerControls, defaultBeats, DEFAULT_TRAINER } from './practicecontrols.js';
import { meter as mkMeter, BEAT_SYMBOL, BEAT_NAME } from '../music/ticks.js';
import { Plan, programLength } from '../engine/plan.js';
import { transport, audio, ready, setController, clearController, store } from '../app.js';

const METERS = ['2/4', '3/4', '4/4', '5/4', '6/8', '9/8', '12/8'];

/** Tap tempo: averages recent taps, resets after a 2 s gap, ignores outliers and out-of-range results. */
export class TapTempo {
  constructor() { /** @type {number[]} */ this.taps = []; }
  /** @returns {{bpm:number|null, n:number, msg:string}} */
  tap(/** @type {number} */ ms) {
    if (this.taps.length && ms - this.taps[this.taps.length - 1] > 2000) this.taps = [];
    this.taps.push(ms);
    if (this.taps.length > 8) this.taps.shift();
    const n = this.taps.length;
    if (n < 3) return { bpm: null, n, msg: n === 1 ? 'Keep tapping on the beat…' : 'One more tap…' };
    const iv = this.taps.slice(1).map((t, i) => t - this.taps[i]);
    const med = [...iv].sort((a, b) => a - b)[Math.floor(iv.length / 2)];
    const good = iv.filter(x => Math.abs(x - med) <= med * 0.4);
    const avg = good.reduce((a, b) => a + b, 0) / good.length;
    const bpm = Math.round(60000 / avg);
    if (bpm < 30 || bpm > 300) return { bpm: null, n, msg: `Taps suggest ${bpm} BPM, outside 30–300, so the tempo was not changed.` };
    return { bpm, n, msg: `${n} taps → ${bpm} BPM${good.length < iv.length ? ' (an uneven tap was ignored)' : ''}` };
  }
}

export class MetronomeUI {
  /** @param {HTMLElement} host @param {{compact?:boolean, owner?:string}} [o] */
  constructor(host, o = {}) {
    this.host = host; this.o = o;
    this.owner = o.owner || 'metronome';
    this.scope = new Scope();
    const saved = store.data.metronome || {};
    this.bpm = Number.isInteger(saved.bpm) && saved.bpm >= 30 && saved.bpm <= 300 ? saved.bpm : 80;
    this.meterId = METERS.includes(saved.meter) ? saved.meter : '4/4';
    this.beatMode = saved.beatMode === 'eighth' ? 'eighth' : 'auto';
    this.countIn = [0, 1, 2].includes(saved.countIn) ? saved.countIn : 0;
    this.meter = mkMeter(this.meterId, this.beatMode === 'eighth' ? 'eighth' : 'auto');
    this.click = { on: true, sub: 1, beats: defaultBeats(this.meter), subs: [], ladder: false };
    if (saved.click && Array.isArray(saved.click.beats) && saved.click.beats.length === this.meter.beatsPerBar) this.click = { ...this.click, ...saved.click };
    this.trainer = { ...DEFAULT_TRAINER, start: this.bpm, target: Math.min(300, this.bpm + 30), ...(saved.trainer || {}), unit: 'bars' };
    this.active = 0; this.activeSince = 0;
    this.countdown = 0; this.countdownLeft = 0;
    this.tapper = new TapTempo();
    this.render();
    this.scope.add(transport.on(e => { if (e.type === 'stop' && e.owner === this.owner) this.stopped(e.reason || ''); }));
    this.scope.on(document, 'visibilitychange', () => { if (document.hidden) this.accrue(); });
    this.timer = window.setInterval(() => this.tickTimers(), 250);
    this.scope.add(() => clearInterval(this.timer));
  }

  save() {
    store.update(d => { d.metronome = { bpm: this.bpm, meter: this.meterId, beatMode: this.beatMode, countIn: this.countIn, click: this.click, trainer: this.trainer }; });
  }

  render() {
    const id = nextId('met'), c = this.o.compact;
    this.id = id;
    this.host.innerHTML = `<div class="tool">
      <div class="metro-top">
        <div><span class="bpm-big" id="${id}-big" aria-hidden="true">${this.bpm}</span><span class="unit" id="${id}-bu"></span></div>
        <div class="p-main"><button type="button" class="btn" id="${id}-play">${ICONS.play}<span>Start</span></button>
        ${c ? '' : `<button type="button" class="tbtn" id="${id}-tap" aria-describedby="${id}-tapmsg">Tap tempo</button>`}</div>
        <div id="${id}-tempo"></div>
      </div>
      ${c ? '' : `<p class="readout" id="${id}-tapmsg" aria-live="polite"></p>`}
      <div class="controls">
        ${segHTML('Meter', METERS.map(m => [m, m]), this.meterId, `${id}-meter`)}
        <div id="${id}-beatunit"></div>
        ${segHTML('Count-in', [['0', 'Off'], ['1', '1 bar'], ['2', '2 bars']], String(this.countIn), `${id}-ci`)}
      </div>
      <p class="explain" id="${id}-mexp"></p>
      <div class="p-status"><span class="state" id="${id}-state">Ready</span><span class="p-count" id="${id}-beatnum" aria-hidden="true">1</span><span id="${id}-pos">Bar 1</span>
        ${c ? '' : `<span id="${id}-elapsed">Active practice 0:00</span><span id="${id}-cd"></span>`}</div>
      <div id="${id}-click"></div>
      ${c ? '' : `<details><summary>Tempo trainer and gap click</summary><div id="${id}-trainer"></div></details>
      <details><summary>Countdown timer</summary><div class="controls">
        <div class="field"><label class="lab" for="${id}-cdmin">Minutes of active practice</label><input type="number" id="${id}-cdmin" min="1" max="120" step="1" value="5" aria-describedby="${id}-cderr"><span class="err" id="${id}-cderr"></span></div>
        <button type="button" class="tbtn" id="${id}-cdset">Set countdown</button><button type="button" class="tbtn" id="${id}-cdclear">Clear</button></div>
        <p class="note">The countdown only runs while the metronome plays and this page is visible. At zero it chimes and stops the click.</p></details>`}
      <details><summary>Volume and click sound</summary><div id="${id}-mix"></div></details>
    </div>`;
    const q = (/** @type {string} */ s) => /** @type {any} */ (this.host.querySelector(s));
    this.el = { play: q(`#${id}-play`), big: q(`#${id}-big`), bu: q(`#${id}-bu`), state: q(`#${id}-state`), beatnum: q(`#${id}-beatnum`), pos: q(`#${id}-pos`), elapsed: q(`#${id}-elapsed`), cd: q(`#${id}-cd`), mexp: q(`#${id}-mexp`), tapmsg: q(`#${id}-tapmsg`), beatunit: q(`#${id}-beatunit`) };
    this.tempo = new TempoControl(q(`#${id}-tempo`), { value: this.bpm, beatUnit: this.meter.beatUnit, onChange: v => this.setBpm(v) });
    this.clickCtl = new ClickControls(q(`#${id}-click`), { meter: this.meter, settings: this.click, allowLadder: true, onChange: s => { this.click = s; this.save(); this.refresh(); } });
    this.mixer = new Mixer(q(`#${id}-mix`), { demo: false });
    if (!c) this.trainerCtl = new TrainerControls(q(`#${id}-trainer`), { state: this.trainer, cycles: false, onChange: s => { this.trainer = s; this.save(); } });
    this.scope.add(() => { this.tempo.destroy(); this.clickCtl.destroy(); this.mixer.destroy(); this.trainerCtl?.destroy(); });
    this.scope.on(this.el.play, 'click', () => this.toggle());
    this.scope.add(bindSeg(this.host, `${id}-meter`, v => this.setMeter(v, this.beatMode)));
    this.scope.add(bindSeg(this.host, `${id}-ci`, v => { this.countIn = +v; this.save(); }));
    if (!c) {
      this.scope.on(q(`#${id}-tap`), 'click', () => this.tap());
      this.scope.on(q(`#${id}-cdset`), 'click', () => {
        const v = Number(q(`#${id}-cdmin`).value);
        if (!Number.isInteger(v) || v < 1 || v > 120) { q(`#${id}-cderr`).textContent = 'Use 1 to 120 minutes.'; return; }
        q(`#${id}-cderr`).textContent = '';
        this.countdown = v * 60; this.countdownLeft = v * 60; this.tickTimers(); announce(`Countdown set to ${v} minutes of active practice`);
      });
      this.scope.on(q(`#${id}-cdclear`), 'click', () => { this.countdown = 0; this.countdownLeft = 0; this.tickTimers(); });
    }
    this.renderBeatUnit();
    this.explainMeter();
  }

  renderBeatUnit() {
    const m = this.meter, id = this.id;
    if (this.meterId.endsWith('/8') && mkMeter(this.meterId).compound) {
      this.el.beatunit.innerHTML = segHTML('Count the beat as', [['auto', `${BEAT_SYMBOL['dotted-quarter']} dotted quarters`], ['eighth', `${BEAT_SYMBOL.eighth} eighth notes`]], this.beatMode, `${id}-bm`);
      this.scope.add(bindSeg(this.el.beatunit, `${id}-bm`, v => this.setMeter(this.meterId, v)));
    } else this.el.beatunit.innerHTML = '';
    this.el.bu.textContent = ` BPM (${BEAT_SYMBOL[m.beatUnit]})`;
    this.tempo.setUnit(m.beatUnit);
  }

  explainMeter() {
    const m = this.meter, base = mkMeter(this.meterId);
    let t = `${m.id}: ${m.beatsPerBar} beat${m.beatsPerBar === 1 ? '' : 's'} per bar; the BPM counts the ${BEAT_NAME[m.beatUnit]}.`;
    if (base.compound) {
      const eighths = base.num;
      t = m.beatUnit === 'dotted-quarter'
        ? `${m.id} is counted in ${base.beatsPerBar}: each beat is a dotted quarter (♩.) holding three eighth notes (♪). ♩. = ${this.bpm} means ♪ = ${this.bpm * 3}.`
        : `${m.id} counted in eighth notes: ${eighths} clicks per bar, with accents marking each group of three. ♪ = ${this.bpm} is the same as ♩. = ${Math.round((this.bpm / 3) * 10) / 10}.`;
    }
    this.el.mexp.textContent = t;
  }

  setMeter(/** @type {string} */ id, /** @type {string} */ beatMode) {
    const playing = transport.owner === this.owner;
    // Convert the tempo so the music speed stays the same when switching how 6/8 is counted.
    if (id === this.meterId && beatMode !== this.beatMode) {
      const nb = beatMode === 'eighth' ? this.bpm * 3 : Math.round(this.bpm / 3);
      if (nb >= 30 && nb <= 300) { this.bpm = nb; this.tempo.set(nb); this.el.big.textContent = String(nb); }
      else announce(`Kept ${this.bpm} BPM: the equivalent tempo would be outside 30–300.`);
    }
    this.meterId = id; this.beatMode = beatMode;
    this.meter = mkMeter(id, beatMode === 'eighth' ? 'eighth' : 'auto');
    setSeg(this.host, `${this.id}-meter`, id);
    this.clickCtl.setMeter(this.meter);
    this.click = this.clickCtl.settings();
    this.renderBeatUnit();
    this.explainMeter();
    this.save();
    if (playing) this.start(true);
  }

  setBpm(/** @type {number} */ v) {
    this.bpm = v;
    this.el.big.textContent = String(v);
    this.explainMeter();
    if (this.trainer.kind === 'off' && this.trainerCtl) this.trainerCtl.s.start = v;
    this.save();
    if (transport.owner === this.owner) { const u = transport.setTempo(v); if (u != null) this.tempo.pending(`→ ${v} BPM from the next beat`); this.pendingU = u; }
  }

  tap() {
    ready();
    audio.auditionClick('normal');
    const r = this.tapper.tap(performance.now());
    if (this.el.tapmsg) this.el.tapmsg.textContent = r.msg;
    if (r.bpm != null) { this.tempo.set(r.bpm); this.setBpm(r.bpm); }
  }

  plan(countIn = this.countIn) {
    return new Plan({ meter: this.meter, track: null, countInBars: countIn, click: this.click, gap: this.trainerCtl?.activeGap() || null, program: this.trainerCtl?.activeProgram() || null });
  }

  async toggle() { if (transport.owner === this.owner) { transport.stop('user'); this.stopped('user'); } else await this.start(false); }

  async start(/** @type {boolean} */ quick) {
    if (this.trainerCtl && !this.trainerCtl.valid()) { this.trainerCtl.showErrors(); announce('Fix the trainer settings first.'); return; }
    await ready();
    audio.setRunMode(true, true);
    const program = this.trainerCtl?.activeProgram();
    transport.start(this.plan(quick ? 0 : this.countIn), program ? program.start : this.bpm, this.owner);
    setController({ owner: this.owner, pause: reason => { transport.stop(reason); this.stopped(reason); } });
    this.el.play.innerHTML = `${ICONS.stop}<span>Stop</span>`;
    this.el.state.textContent = 'Playing';
    if (program) { this.tempo.set(program.start); this.el.big.textContent = String(program.start); this.tempo.disable(true, `Trainer: ${program.kind === 'oco' ? 'open–close–open' : 'ramp'} running`); }
    this.trainerCtl?.host.querySelectorAll('input,select,button').forEach(x => { /** @type {HTMLInputElement} */ (x).disabled = true; });
    if (!quick) announce(`Metronome started, ${program ? program.start : this.bpm} BPM, ${this.meter.id}`);
    this.activeSince = document.hidden ? 0 : performance.now();
    this.loop();
  }

  refresh() { if (transport.owner === this.owner) transport.refresh(this.plan(transport.run ? transport.run.plan.countIn / this.meter.barTicks : 0)); }

  stopped(/** @type {string} */ reason) {
    this.accrue();
    cancelAnimationFrame(this.raf);
    clearController(this.owner);
    this.el.play.innerHTML = `${ICONS.play}<span>Start</span>`;
    this.el.state.textContent = reason === 'finished' ? 'Finished' : reason === 'hidden' ? 'Paused (page hidden)' : reason === 'audio' ? 'Stopped (audio interrupted)' : 'Ready';
    this.tempo.disable(false); this.tempo.pending('');
    this.tempo.set(this.bpm); this.el.big.textContent = String(this.bpm);
    this.trainerCtl?.host.querySelectorAll('input,select,button').forEach(x => { /** @type {HTMLInputElement} */ (x).disabled = false; });
    this.clickCtl.light(-1);
    if (reason === 'finished') announce('Open–close–open finished.');
    else if (reason === 'hidden') announce('Metronome stopped because the page was hidden. Press Start to continue.');
  }

  accrue() {
    if (this.activeSince) { const s = (performance.now() - this.activeSince) / 1000; this.active += s; if (this.countdown) this.countdownLeft = Math.max(0, this.countdownLeft - s); this.activeSince = 0; }
    if (transport.owner === this.owner && !document.hidden) this.activeSince = performance.now();
  }

  tickTimers() {
    if (transport.owner === this.owner) this.accrue();
    if (this.el.elapsed) this.el.elapsed.textContent = `Active practice ${fmtTime(this.active)}`;
    if (this.el.cd) this.el.cd.textContent = this.countdown ? `Countdown ${fmtTime(this.countdownLeft)}` : '';
    if (this.countdown && this.countdownLeft <= 0 && transport.owner === this.owner) {
      transport.stop('user'); this.stopped('user'); audio.chime(); this.countdown = 0;
      this.el.state.textContent = 'Time is up'; announce('Countdown finished.');
    }
  }

  loop() {
    cancelAnimationFrame(this.raf);
    const step = () => {
      const run = transport.run;
      if (transport.owner !== this.owner || !run) return;
      const vt = transport.visualNow();
      const u = transport.positionAt(vt);
      if (u != null) {
        const A = run.plan.A(Math.floor(u)), m = this.meter;
        const inBar = ((A % m.barTicks) + m.barTicks) % m.barTicks;
        const beat = Math.floor(inBar / m.beatTicks), bar = run.plan.barIndex(Math.floor(u));
        if (beat !== this.shownBeat || bar !== this.shownBar) {
          this.shownBeat = beat; this.shownBar = bar;
          this.clickCtl.light(beat);
          this.el.beatnum.textContent = String(beat + 1);
          this.el.pos.textContent = u < 0 ? 'Count-in' : `Bar ${bar + 1}${run.plan.silentAt(Math.floor(u)) ? ' · silent bar (keep going)' : ''}`;
        }
      }
      for (const e of run.planned) {
        if (e.type === 'tempo' && e.t <= vt && e !== this.tempoShown) {
          this.tempoShown = e;
          this.tempo.set(e.bpm); this.el.big.textContent = String(e.bpm);
          const total = e.total && Number.isFinite(e.total) ? ` of ${e.total}` : '';
          this.tempo.disable(true, `Trainer step ${(e.step || 0) + 1}${total}: ${e.bpm} BPM`);
        }
      }
      if (this.pendingU != null && u != null && u >= this.pendingU) { this.pendingU = null; this.tempo.pending(''); }
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  destroy() { if (transport.owner === this.owner) transport.stop('leave'); this.accrue(); cancelAnimationFrame(this.raf); this.scope.dispose(); }
}

/** @param {HTMLElement} root */
export function mountMetronome(root) {
  setMeta('Metronome', 'A practice metronome: 30–300 BPM, tap tempo, 2/4 to 12/8 with clear dotted-quarter counting, subdivisions, accent patterns, tempo ramps, open–close–open and gap-click training.');
  root.innerHTML = `<div class="wrap narrow">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="#/">Rums</a><span aria-hidden="true">/</span><span>Metronome</span></nav>
    <header class="lhead"><h1 tabindex="-1">Metronome</h1>
    <p class="lede">For free practice. Each rudiment lesson has its own click that follows that rudiment’s meter; changing the meter here never changes a lesson.</p></header>
    <div id="mt"></div>
    <section class="section"><h2>Tips</h2><ul>
      <li>Use a subdivision click while you learn where notes fall, then switch back to beats only.</li>
      <li>Accent pattern: tap a beat number to make it accented, normal or silent. Silent beats keep their place; only the sound is removed.</li>
      <li>The gap click leaves some bars silent while the beat keeps counting underneath. If you are still with the click when it returns, your time held.</li>
      <li>Keys: <span class="kbd">Space</span> start/stop · <span class="kbd">T</span> tap tempo · <span class="kbd">−</span> <span class="kbd">+</span> tempo (Shift for 5).</li>
    </ul></section>
  </div>`;
  const ui = new MetronomeUI(/** @type {HTMLElement} */ (root.querySelector('#mt')));
  const scope = new Scope();
  scope.on(document, 'keydown', (/** @type {KeyboardEvent} */ e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
    if ((e.key === ' ' || e.key === 'Enter') && isActivationTarget(e.target)) return;
    if (e.key === ' ') { e.preventDefault(); ui.toggle(); }
    else if (e.key === 'Escape' && transport.owner === ui.owner) { e.preventDefault(); ui.toggle(); }
    else if (e.key === 't' || e.key === 'T') { e.preventDefault(); ui.tap(); }
    else if (['+', '=', '-', '_'].includes(e.key)) {
      e.preventDefault();
      const v = Math.max(30, Math.min(300, ui.bpm + ((e.key === '+' || e.key === '=') ? 1 : -1) * (e.shiftKey ? 5 : 1)));
      ui.tempo.set(v); ui.setBpm(v);
    }
  });
  return () => { scope.dispose(); ui.destroy(); };
}

export { esc, programLength };
