// @ts-check
/* The rudiment player used by every lesson and by practice sessions. Notation, the
   expanded strip, the pad animation, the beat display and the sound all come from the
   same transport run: the animation frame reads the run's scheduled events and the
   audible-time clock, and never keeps time of its own. */

import { esc, Scope, ICONS, announce, reducedMotion, stickLabel } from './dom.js';
import { TempoControl, Mixer, segHTML, bindSeg, setSeg, nextId } from './controls.js';
import { ClickControls, TrainerControls, defaultBeats, DEFAULT_TRAINER } from './practicecontrols.js';
import { PadView } from './pad.js';
import { stripHTML, strokeCounts, describeStroke, shorthandNote } from './strip.js';
import { renderNotation } from '../music/notation.js';
import { rudimentTrack, explodedTrack } from '../engine/tracks.js';
import { Plan, programLength } from '../engine/plan.js';
import { BEAT_SYMBOL, BEAT_NAME, beatsLabel } from '../music/ticks.js';
import { transport, audio, ready, setController, clearController, store } from '../app.js';

/** @typedef {import('../data/library.js').Rudiment} Rudiment */
/** @typedef {import('../engine/plan.js').ClickSettings} ClickSettings */
/** @typedef {import('./practicecontrols.js').TrainerState} TrainerState */
/** @typedef {import('../engine/transport.js').TimedEvent} TimedEvent */

/**
 * @typedef {object} PlayerOptions
 * @property {string} [owner]
 * @property {{bpm?:number, lead?:'R'|'L', countIn?:0|1|2, mode?:'both'|'demo'|'click'}} [settings]
 * @property {boolean} [persist]               save tempo/lead/count-in/mode for this rudiment
 * @property {number} [passes]                 stop after this many phrase repeats (session goals)
 * @property {boolean} [compactOptions]
 * @property {(status:string, info?:any) => void} [onStatus]
 * @property {(passesDone:number) => void} [onPass]
 */

let PLAYER_N = 0;

export class Player {
  /** @param {HTMLElement} host @param {Rudiment} r @param {PlayerOptions} [o] */
  constructor(host, r, o = {}) {
    this.host = host;
    this.r = r;
    this.o = o;
    this.owner = o.owner || `player-${++PLAYER_N}`;
    this.scope = new Scope();
    const saved = o.settings || {};
    this.lead = saved.lead || store.data.prefs.lead || 'R';
    this.bpm = saved.bpm || r.bpm;
    this.countIn = saved.countIn ?? 1;
    this.mode = saved.mode || 'both';
    this.loop = true;
    this.timing = 'normal';
    this.status = 'stopped';
    /** @type {number|null} */ this.resumeAt = null;
    this.stepIdx = -1;
    this.segFrom = 0;
    this.segTo = r.phrase.groups.length - 1;
    /** @type {ClickSettings} */
    this.click = { on: true, sub: 1, beats: defaultBeats(r.meterInfo), subs: [], ladder: false };
    /** @type {TrainerState} */
    this.trainer = { ...DEFAULT_TRAINER, start: Math.max(30, this.bpm), target: Math.min(300, this.bpm + 20), every: 2, unit: 'cycles' };
    this.passesDone = 0;
    this.lastPass = -1;
    /** @type {{u:number,bpm:number}|null} */ this.pendingTempo = null;
    this.raf = 0;
    this.userScrolledAt = 0;
    /** @type {Element[]} */ this.lit = [];
    this.render();
    this.scope.add(transport.on(e => this.onTransport(e)));
  }

  /* ---------- derived musical data ---------- */
  get compiled() { return this.r.compiled(this.lead); }
  get track() { return this.timing === 'exploded' ? explodedTrack(this.compiled) : rudimentTrack(this.compiled); }
  get hasGrace() { return this.compiled.strokes.some(s => s.level === 'grace'); }
  get meter() { return this.r.meterInfo; }
  region(/** @type {any} */ tr = this.track) {
    const g = tr.groups;
    return { start: g[this.segFrom].start, end: g[this.segTo].end };
  }

  /* ---------- markup ---------- */
  render() {
    const r = this.r, m = this.meter, id = nextId('pl');
    this.id = id;
    const groups = r.phrase.groups;
    const groupOpts = groups.map((g, i) => `<option value="${i}">Group ${i + 1}</option>`).join('');
    this.host.innerHTML = `<div class="tool player" data-player="${esc(r.id)}">
      <div class="p-bar">
        <div class="p-main">
          <button type="button" class="btn" data-act="play" aria-describedby="${id}-state">${ICONS.play}<span>Play</span></button>
          <button type="button" class="tbtn sq" data-act="stop" aria-label="Stop and return to the start">${ICONS.stop}</button>
        </div>
        <div data-slot="tempo"></div>
      </div>
      <div class="p-setup">
        ${segHTML('Starting lead', [['R', 'Right'], ['L', 'Left']], this.lead, `${id}-lead`)}
        ${segHTML('Sound', [['both', 'Demo + click'], ['demo', 'Demo only'], ['click', 'Click only']], this.mode, `${id}-mode`)}
      </div>
      <p class="mode-note" id="${id}-modenote"></p>
      <div class="p-status">
        <span class="state" id="${id}-state">Ready</span>
        <span class="p-count" id="${id}-count" aria-hidden="true">·</span>
        <span class="beats" id="${id}-beats" aria-hidden="true">${Array.from({ length: m.beatsPerBar }, (_, i) => `<i class="${i === 0 ? 'one' : ''}"></i>`).join('')}</span>
        <span id="${id}-pos">Bar 1 · beat 1</span>
        <span id="${id}-pass">Pass 1</span>
        <span>${esc(meterText(r))}</span>
      </div>
      <div class="p-view">
        <div class="nota" id="${id}-nota" tabindex="0" role="region" aria-label="Notation for ${esc(r.name)}. Scroll sideways if it does not fit."></div>
        <div class="strip-wrap">
          <span class="lab">What you play: every stroke, in order</span>
          <div class="strip" id="${id}-strip" role="list" aria-label="Every physical stroke"></div>
          <p class="p-explain" id="${id}-explain"></p>
          <p class="p-explain" id="${id}-leadnote"></p>
        </div>
        <div class="p-side">
          <div id="${id}-pad"></div>
          <div class="tech"><span id="${id}-hand">Hands ready</span><b id="${id}-tech"></b></div>
          <p class="note">A schematic guide to which hand plays and how high, timed to the sound. It does not show grip or wrist technique.</p>
        </div>
      </div>
      <div class="p-step">
        <div class="row">
          <button type="button" class="tbtn" data-act="prev">${ICONS.prev}Previous stroke</button>
          <button type="button" class="tbtn" data-act="next">Next stroke${ICONS.next}</button>
          <span class="lab">Step through, one stroke at a time (pauses playback)</span>
        </div>
        <p id="${id}-step" aria-live="polite">Press Next stroke to hear and see each stroke on its own, grace notes included.</p>
      </div>
      <details class="p-more"${this.o.compactOptions ? '' : ' open'}>
        <summary>Practice options</summary>
        <div class="p-opts">
          <div class="controls">
            <label class="check"><input type="checkbox" id="${id}-loop" checked> Loop</label>
            ${segHTML('Count-in', [['0', 'Off'], ['1', '1 bar'], ['2', '2 bars']], String(this.countIn), `${id}-ci`)}
            ${this.hasGrace ? segHTML('Timing', [['normal', 'Real timing'], ['exploded', 'Exploded (teaching)']], 'normal', `${id}-timing`) : ''}
          </div>
          <div class="controls">
            <div class="field"><label class="lab" for="${id}-from">Loop from</label><select id="${id}-from">${groupOpts}</select></div>
            <div class="field"><label class="lab" for="${id}-to">to</label><select id="${id}-to">${groupOpts}</select></div>
            <button type="button" class="tbtn" data-act="whole">Whole phrase</button>
            <span class="seg-dur" id="${id}-segdur" aria-live="polite"></span>
          </div>
          <details><summary>Click pattern</summary><div id="${id}-click"></div></details>
          <details><summary>Tempo trainer and gap click</summary><div id="${id}-trainer"></div><p class="note" id="${id}-trnote"></p></details>
          <details><summary>Volume and sounds</summary><div id="${id}-mix"></div></details>
        </div>
      </details>
      <p class="dim">Keys: <span class="kbd">Space</span> play or pause · <span class="kbd">Esc</span> stop · <span class="kbd">←</span> <span class="kbd">→</span> step · <span class="kbd">−</span> <span class="kbd">+</span> tempo (hold Shift for 5) · <span class="kbd">L</span> lead</p>
    </div>`;
    const q = (/** @type {string} */ s) => /** @type {any} */ (this.host.querySelector(s));
    this.el = {
      play: q('[data-act="play"]'), state: q(`#${id}-state`), count: q(`#${id}-count`), beats: q(`#${id}-beats`), pos: q(`#${id}-pos`), pass: q(`#${id}-pass`),
      nota: q(`#${id}-nota`), strip: q(`#${id}-strip`), explain: q(`#${id}-explain`), leadnote: q(`#${id}-leadnote`), step: q(`#${id}-step`),
      hand: q(`#${id}-hand`), tech: q(`#${id}-tech`), segdur: q(`#${id}-segdur`), from: q(`#${id}-from`), to: q(`#${id}-to`), modenote: q(`#${id}-modenote`),
      loop: q(`#${id}-loop`), trnote: q(`#${id}-trnote`),
    };
    this.tempo = new TempoControl(q('[data-slot="tempo"]'), { value: this.bpm, beatUnit: this.meter.beatUnit, onChange: v => this.setBpm(v) });
    this.pad = new PadView(q(`#${id}-pad`));
    this.pad.onTech = (name, hand, level) => {
      this.el.hand.textContent = `${hand === 'R' ? 'Right' : 'Left'} hand${level === 'accent' ? ', accent' : level === 'grace' ? ', grace note' : ''}`;
      this.el.tech.textContent = name;
    };
    this.clickCtl = new ClickControls(q(`#${id}-click`), { meter: this.meter, settings: this.click, onChange: s => { this.click = s; this.refreshRun(); } });
    this.trainerCtl = new TrainerControls(q(`#${id}-trainer`), { state: this.trainer, cycles: true, demo: true, onChange: s => { this.trainer = s; this.syncTrainer(); } });
    this.mixer = new Mixer(q(`#${id}-mix`));
    this.scope.add(() => { this.tempo.destroy(); this.clickCtl.destroy(); this.trainerCtl.destroy(); this.mixer.destroy(); });

    this.scope.on(this.el.play, 'click', () => this.toggle());
    this.scope.on(q('[data-act="stop"]'), 'click', () => this.stop());
    this.scope.on(q('[data-act="prev"]'), 'click', () => this.step(-1));
    this.scope.on(q('[data-act="next"]'), 'click', () => this.step(1));
    this.scope.on(q('[data-act="whole"]'), 'click', () => { this.setSegment(0, this.r.phrase.groups.length - 1); });
    this.scope.add(bindSeg(this.host, `${id}-lead`, v => this.setLead(/** @type {'R'|'L'} */ (v))));
    this.scope.add(bindSeg(this.host, `${id}-mode`, v => this.setMode(/** @type {any} */ (v))));
    this.scope.add(bindSeg(this.host, `${id}-ci`, v => { this.countIn = /** @type {0|1|2} */ (+v); this.persist(); }));
    if (this.hasGrace) this.scope.add(bindSeg(this.host, `${id}-timing`, v => this.setTiming(/** @type {any} */ (v))));
    this.scope.on(this.el.loop, 'change', () => this.setLoop(this.el.loop.checked));
    this.scope.on(this.el.from, 'change', () => this.setSegment(+this.el.from.value, Math.max(+this.el.from.value, +this.el.to.value)));
    this.scope.on(this.el.to, 'change', () => this.setSegment(Math.min(+this.el.from.value, +this.el.to.value), +this.el.to.value));
    this.scope.on(this.el.nota, 'wheel', () => { this.userScrolledAt = performance.now(); }, { passive: true });
    this.scope.on(this.el.nota, 'touchstart', () => { this.userScrolledAt = performance.now(); }, { passive: true });
    this.scope.on(window, 'resize', () => this.fitNotation());
    this.el.to.value = String(this.segTo);
    this.renderMusic();
    this.setMode(this.mode, true);
    this.syncButtons();
    this.syncTrainer();
  }

  /** Notation, strip and the explanatory notes for the current lead. */
  renderMusic() {
    const c = this.compiled;
    this.counts = strokeCounts(c, this.meter);
    const n = renderNotation(c.written, { barTicks: this.meter.barTicks, rollCount: !!this.r.rollCount, label: `${this.r.name}, ${this.lead === 'R' ? 'right' : 'left'} lead. Sticking: ${stickLabel(c.strokes)}.` });
    this.notationWidth = n.width;
    this.el.nota.innerHTML = n.svg;
    this.fitNotation();
    this.el.strip.innerHTML = stripHTML(c, this.counts);
    this.el.explain.textContent = shorthandNote(c);
    this.el.leadnote.textContent = leadNote(this.r, c);
    this.lit = [];
    this.markSegment();
    this.updateSegDur();
  }

  fitNotation() {
    const svg = /** @type {SVGSVGElement|null} */ (this.el.nota.querySelector('svg'));
    if (!svg) return;
    const avail = this.el.nota.clientWidth - 8;
    const w = this.notationWidth || 300;
    // Never shrink below natural size (legibility); enlarge a little on wide screens.
    const scale = Math.max(1, Math.min(1.7, avail / w));
    svg.style.width = `${Math.round(w * scale)}px`;
  }

  /* ---------- state changes ---------- */
  persist() {
    if (this.o.persist === false) return;
    store.saveSettings(this.r.id, { bpm: this.bpm, lead: this.lead, countIn: /** @type {0|1|2} */ (this.countIn), mode: this.mode });
  }

  setBpm(/** @type {number} */ v) {
    this.bpm = v;
    this.persist();
    if (this.trainer.kind === 'off') this.trainerCtl.s.start = v;
    if (this.status === 'playing' && transport.owner === this.owner) {
      const u = transport.setTempo(v);
      if (u != null) { this.pendingTempo = { u, bpm: v }; this.tempo.pending(`→ ${v} BPM from the next beat`); }
    }
    this.updateSegDur();
  }

  setLead(/** @type {'R'|'L'} */ lead) {
    if (lead === this.lead) return;
    this.lead = lead;
    store.update(d => { d.prefs.lead = lead; });
    this.persist();
    this.stepIdx = -1;
    this.renderMusic();
    if (this.status === 'playing') { this.restart(false); announce(`${lead === 'R' ? 'Right' : 'Left'} lead. Restarting from the start of the loop.`); }
    else { this.resumeAt = null; if (this.status === 'paused') this.setStatus('stopped'); }
  }

  setMode(/** @type {'both'|'demo'|'click'} */ m, quiet = false) {
    this.mode = m;
    setSeg(this.host, `${this.id}-mode`, m);
    if (transport.owner === this.owner || !transport.playing) audio.setRunMode(m !== 'click', m !== 'demo');
    this.el.modenote.textContent = m === 'click' ? 'Click only: the guide keeps running silently so you can play the strokes yourself.' : m === 'demo' ? 'Demo only: no metronome click (the count-in still sounds).' : '';
    if (!quiet) this.persist();
  }

  setTiming(/** @type {'normal'|'exploded'} */ t) {
    this.timing = t;
    this.el.modenote.textContent = t === 'exploded' ? 'Exploded teaching view: each grace note gets its own slot and the click is off. This is NOT the real rhythm; switch back to Real timing to practise.' : '';
    this.updateSegDur();
    if (this.status === 'playing') this.restart(false); else this.resumeAt = null;
  }

  setLoop(/** @type {boolean} */ on) {
    this.loop = on;
    if (this.status === 'playing' && transport.owner === this.owner && transport.run) {
      // Let the pass that is playing finish instead of cutting it off.
      // The pass holding the last note already sent to audio is allowed to finish.
      const run = transport.run;
      const heard = Math.max(0, transport.positionAt(transport.visualNow()) || 0, Number.isFinite(run.committedU) ? run.committedU : 0);
      const cur = run.plan.cycleAt(heard);
      transport.refresh(this.plan(transport.run.plan.startAt, transport.run.plan.countIn / this.meter.barTicks, on ? undefined : cur + 1));
    }
  }

  setSegment(/** @type {number} */ from, /** @type {number} */ to) {
    this.segFrom = from; this.segTo = to;
    this.el.from.value = String(from); this.el.to.value = String(to);
    this.markSegment();
    this.updateSegDur();
    this.stepIdx = -1;
    if (this.status === 'playing') this.restart(false); else this.resumeAt = null;
  }

  markSegment() {
    const whole = this.segFrom === 0 && this.segTo === this.r.phrase.groups.length - 1;
    const inSeg = (/** @type {number} */ g) => !whole && g >= this.segFrom && g <= this.segTo;
    for (const ev of this.compiled.written.events) this.el.nota.querySelector(`[data-ev="${ev.id}"]`)?.classList.toggle('sel', inSeg(ev.group));
    for (const s of this.compiled.strokes) this.el.strip.querySelector(`[data-s="${s.id}"]`)?.classList.toggle('sel', inSeg(s.group));
  }

  updateSegDur() {
    const tr = this.track, g = this.region(tr), ticks = g.end - g.start;
    const sec = ticks * 60 / (this.bpm * this.meter.beatTicks);
    const whole = this.segFrom === 0 && this.segTo === this.r.phrase.groups.length - 1;
    const what = whole ? 'Whole phrase' : this.segFrom === this.segTo ? `Group ${this.segFrom + 1}` : `Groups ${this.segFrom + 1}–${this.segTo + 1}`;
    const beats = this.timing === 'exploded' ? `${beatsLabel(ticks, this.meter.beatTicks)} in the exploded view` : beatsLabel(ticks, this.meter.beatTicks);
    this.el.segdur.textContent = `${what}: ${beats}, ${sec.toFixed(2)} s at ${this.bpm} BPM`;
  }

  syncTrainer() {
    const on = this.trainer.kind !== 'off';
    const errs = this.trainerCtl.errors();
    this.el.trnote.textContent = Object.keys(errs).length ? 'Fix the highlighted fields to use the trainer.' : this.status === 'playing' ? 'Trainer changes apply the next time you press Play.' : '';
    if (!on && this.status !== 'playing') this.tempo.disable(false);
  }

  /** Click pattern changed: heard from the next beat, without restarting. */
  refreshRun() {
    const run = transport.run;
    if (this.status !== 'playing' || transport.owner !== this.owner || !run) return;
    transport.refresh(this.plan(run.plan.startAt, run.plan.countIn / this.meter.barTicks, run.plan.passes));
  }

  /* ---------- playback ---------- */
  /**
   * @param {number} [startAt] @param {number} [countIn] @param {number} [passes]
   */
  plan(startAt, countIn = this.countIn, passes) {
    const tr = this.track, g = this.region(tr);
    const program = this.trainerCtl.activeProgram();
    const gap = this.trainerCtl.activeGap();
    return new Plan({
      meter: this.meter, track: tr, loopStart: g.start, loopEnd: g.end, startAt: startAt ?? g.start,
      loop: this.loop, passes: passes ?? (this.loop ? this.o.passes : 1), countInBars: countIn,
      click: { ...this.click, on: this.timing !== 'exploded' && this.click.on },
      gap: this.timing === 'exploded' ? null : gap,
      program: this.timing === 'exploded' ? null : program,
    });
  }

  async toggle() { if (this.status === 'playing') this.pause('user'); else await this.play(); }

  async play() {
    if (this.status === 'playing' && transport.owner === this.owner) return;
    if (!this.trainerCtl.valid()) { this.trainerCtl.showErrors(); this.setStatus('stopped', { msg: 'Fix the trainer settings first (see Practice options).' }); return; }
    const how = await ready();
    this.visualOnly = how !== 'sound';
    audio.setRunMode(this.mode !== 'click', this.mode !== 'demo');
    const resume = this.resumeAt;
    const g = this.region();
    const startAt = resume != null && resume >= g.start && resume < g.end ? resume : g.start;
    const program = this.timing === 'exploded' ? null : this.trainerCtl.activeProgram();
    const bpm = program ? program.start : this.bpm;
    this.passesDone = 0; this.lastPass = -1;
    transport.start(this.plan(startAt), bpm, this.owner);
    setController({ owner: this.owner, pause: reason => this.pause(reason) });
    this.stepIdx = -1;
    this.resumeAt = null;
    if (program) { this.tempo.set(program.start); this.tempo.disable(true, `Trainer running: ${program.kind === 'oco' ? 'open–close–open' : 'ramp'} from ${program.start} BPM.`); }
    this.setStatus('playing', { resumed: resume != null && startAt !== g.start });
    this.loopFrame();
  }

  /** Restart the current loop from its start, keeping tempo (lead/segment/timing changes). */
  restart(/** @type {boolean} */ withCountIn) {
    const tr = this.track, g = this.region(tr);
    audio.setRunMode(this.mode !== 'click', this.mode !== 'demo');
    transport.start(this.plan(g.start, withCountIn ? this.countIn : 0), this.trainerCtl.activeProgram()?.start ?? this.bpm, this.owner);
    setController({ owner: this.owner, pause: reason => this.pause(reason) });
    this.passesDone = 0; this.lastPass = -1;
    this.clearHighlights();
    this.loopFrame();
  }

  pause(reason = 'user') {
    if (transport.owner !== this.owner) { this.setStatus('stopped'); return; }
    const res = transport.pause();
    this.resumeAt = res ? res.resumeAt : null;
    cancelAnimationFrame(this.raf);
    this.tempo.disable(false);
    this.tempo.pending('');
    this.tempo.set(this.bpm);
    const gi = this.track.groups.findIndex(tg => tg.start === this.resumeAt);
    const where = gi >= 0 ? `group ${gi + 1}` : 'the start';
    const why = reason === 'hidden' ? 'Paused because the page was hidden. ' : reason === 'audio' ? 'Paused because audio was interrupted. ' : 'Paused. ';
    this.setStatus('paused', { msg: `${why}Press Play to continue from the start of ${where}.` });
  }

  stop() {
    if (transport.owner === this.owner) transport.stop('user');
    cancelAnimationFrame(this.raf);
    this.resumeAt = null;
    this.stepIdx = -1;
    this.tempo.disable(false);
    this.tempo.pending('');
    this.tempo.set(this.bpm);
    this.clearHighlights();
    this.pad.rest();
    this.setStatus('stopped');
  }

  /** Transport notifications: another tool took over, or this run finished by itself. */
  onTransport(/** @type {{type:string, reason?:string, owner?:string}} */ e) {
    if (e.type !== 'stop' || e.owner !== this.owner) return;
    if (e.reason === 'pause' || e.reason === 'user') return;
    cancelAnimationFrame(this.raf);
    clearController(this.owner);
    this.tempo.disable(false);
    this.tempo.pending('');
    this.tempo.set(this.bpm);
    this.clearHighlights();
    this.pad.rest();
    if (e.reason === 'finished') { this.resumeAt = null; this.setStatus('finished'); }
    else if (e.reason === 'replaced') this.setStatus('stopped', { msg: 'Stopped because another player started.' });
    else if (e.reason !== 'hidden' && e.reason !== 'audio') this.setStatus('stopped');
  }

  setStatus(/** @type {string} */ s, /** @type {any} */ info = {}) {
    this.status = s === 'finished' ? 'stopped' : s;
    const names = { playing: 'Playing', paused: 'Paused', stopped: 'Ready', finished: 'Finished' };
    this.el.state.textContent = /** @type {any} */ (names)[s] || s;
    this.syncButtons();
    let msg = info.msg || '';
    if (s === 'playing') {
      const prog = this.trainerCtl.activeProgram();
      msg = `Playing ${this.r.name}, ${this.lead === 'R' ? 'right' : 'left'} lead, ${prog ? `trainer from ${prog.start}` : this.bpm} BPM${this.visualOnly ? ' (visual guide only: sound is unavailable)' : ''}${info.resumed ? ', resuming' : ''}.`;
    } else if (s === 'stopped' && !msg) msg = 'Stopped. Play starts from the beginning.';
    else if (s === 'finished') msg = this.trainer.kind === 'oco' ? 'Open–close–open finished.' : 'Finished.';
    if (msg) { announce(msg); if (s !== 'playing') this.el.step.textContent = msg; }
    if (this.o.onStatus) this.o.onStatus(s, info);
    this.syncTrainer();
  }

  syncButtons() {
    const playing = this.status === 'playing';
    this.el.play.innerHTML = `${playing ? ICONS.pause : ICONS.play}<span>${playing ? 'Pause' : this.status === 'paused' ? 'Resume' : 'Play'}</span>`;
    this.el.play.setAttribute('aria-pressed', String(playing));
    this.trainerCtl.host.querySelectorAll('input,select,button').forEach(x => { /** @type {HTMLInputElement} */ (x).disabled = playing; });
  }

  /* ---------- step mode ---------- */
  async step(/** @type {number} */ d) {
    if (this.status === 'playing') this.pause('user');
    const c = this.compiled, g = this.region(rudimentTrack(c));
    const list = c.strokes.filter(s => s.tick >= g.start && s.tick < g.end);
    if (!list.length) return;
    const cur = list.findIndex(s => s.index === this.stepIdx);
    const k = cur < 0 ? (d > 0 ? 0 : list.length - 1) : (cur + d + list.length) % list.length;
    const s = list[k];
    this.stepIdx = s.index;
    await ready();
    audio.setRunMode(true, true);
    if (this.mode !== 'click') audio.audition({ hand: s.hand, level: s.level, technique: s.technique, dur: s.dur }, 60 / (this.bpm * this.meter.beatTicks));
    this.clearHighlights();
    this.highlight(s);
    this.pad.pose({ attack: 0, hand: s.hand, level: s.level, technique: s.technique, run: s.run, runPos: s.runPos, graceKind: s.graceKind || undefined, sub: s.sub, key: `step${s.id}` });
    this.el.step.textContent = describeStroke(c, s.index, this.counts || {});
    const gIdx = this.r.phrase.groups.findIndex(gr => s.tick >= gr.start && s.tick < gr.end);
    this.resumeAt = this.timing === 'normal' && gIdx >= 0 ? this.r.phrase.groups[gIdx].start : null;
    if (this.status !== 'paused') { this.status = 'paused'; this.el.state.textContent = 'Stepping'; this.syncButtons(); }
  }

  /* ---------- visuals ---------- */
  clearHighlights() { for (const e of this.lit) e.classList.remove('on'); this.lit = []; this.el.beats.querySelectorAll('i').forEach((/** @type {Element} */ i) => i.classList.remove('on')); }

  highlight(/** @type {import('../music/compile.js').PhysicalStroke} */ s) {
    for (const e of this.lit) e.classList.remove('on');
    this.lit = [];
    const add = (/** @type {Element|null} */ e) => { if (e) { e.classList.add('on'); this.lit.push(e); } };
    add(this.el.strip.querySelector(`[data-s="${s.id}"]`));
    if (s.level === 'grace') add(this.el.nota.querySelector(`[data-glyph="${s.glyphId}"]`));
    else add(this.el.nota.querySelector(`[data-ev="${s.sourceId}"]`));
    const glyph = this.lit[this.lit.length - 1];
    if (glyph && performance.now() - this.userScrolledAt > 3000) {
      const box = this.el.nota, gr = glyph.getBoundingClientRect(), br = box.getBoundingClientRect();
      if (gr.left < br.left + 20 || gr.right > br.right - 20) box.scrollTo({ left: box.scrollLeft + (gr.left - br.left) - br.width / 3, behavior: reducedMotion() ? 'auto' : 'smooth' });
    }
    this.el.count.textContent = s.level === 'grace' ? '·' : (this.counts?.[s.id] || '·');
  }

  loopFrame() {
    cancelAnimationFrame(this.raf);
    const tick = () => {
      if (transport.owner !== this.owner || !transport.run) return;
      this.frame();
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  frame() {
    const run = /** @type {NonNullable<typeof transport.run>} */ (transport.run);
    const vt = transport.visualNow();
    /** @type {TimedEvent|null} */ let cur = null;
    /** @type {TimedEvent|null} */ let tempoEv = null;
    let lastCycle = -1;
    /** @type {import('./pad.js').VisStroke[]} */
    const vis = [];
    for (const e of run.planned) {
      if (e.type === 'note' && e.ev && (e.ev.hand === 'R' || e.ev.hand === 'L')) {
        if (e.attack <= vt && (!cur || e.attack >= cur.attack)) cur = e;
        const st = e.ev.stroke;
        vis.push({ attack: e.attack, hand: e.ev.hand, level: e.ev.level, technique: e.ev.technique, run: st?.run, runPos: st?.runPos, graceKind: st?.graceKind || undefined, sub: st?.sub, buzzSec: e.ev.technique === 'buzz' ? (e.ev.dur || 240) * e.spt * 0.92 : 0, key: `${e.run}:${e.u}:${st ? st.index : 0}` });
      } else if (e.type === 'cycle' && e.t <= vt && e.cycle != null && e.cycle >= 0) lastCycle = Math.max(lastCycle, e.cycle);
      else if (e.type === 'tempo' && e.t <= vt) tempoEv = e;
    }
    vis.sort((a, b) => a.attack - b.attack);
    this.pad.frame(vt, vis);
    if (cur && cur.ev && cur.ev.stroke && cur.attack > vt - 1.5) {
      const key = `${cur.run}:${cur.u}:${cur.ev.stroke.index}`;
      if (key !== this.litKey) { this.litKey = key; this.highlight(cur.ev.stroke); }
    }
    // Position, beat and pass come from the same clock and tempo map.
    const u = transport.positionAt(vt);
    if (u != null) {
      const plan = run.plan, m = this.meter;
      const A = plan.A(Math.floor(u));
      const inBar = ((A % m.barTicks) + m.barTicks) % m.barTicks;
      const beat = Math.floor(inBar / m.beatTicks);
      const bar = plan.barIndex(Math.floor(u));
      const posTxt = u < 0 ? `Count-in · beat ${beat + 1}` : `Bar ${bar + 1} · beat ${beat + 1}`;
      if (posTxt !== this.posTxt) {
        this.posTxt = posTxt;
        this.el.pos.textContent = posTxt;
        this.el.beats.querySelectorAll('i').forEach((/** @type {Element} */ i, k) => i.classList.toggle('on', k === beat));
        if (u < 0) this.el.count.textContent = String(beat + 1);
      }
      if (u >= 0 && plan.silentAt(Math.floor(u)) !== this.silentShown) { this.silentShown = plan.silentAt(Math.floor(u)); this.el.state.textContent = this.silentShown ? 'Silent bar' : 'Playing'; }
    }
    if (lastCycle >= 0 && lastCycle !== this.lastPass) {
      this.lastPass = lastCycle;
      this.passesDone = lastCycle;
      this.el.pass.textContent = `Pass ${lastCycle + 1}${Number.isFinite(run.plan.passes) ? ` of ${run.plan.passes}` : ''}`;
      if (this.o.onPass) this.o.onPass(lastCycle);
    }
    if (tempoEv && tempoEv !== this.tempoShown) {
      this.tempoShown = tempoEv;
      this.tempo.set(tempoEv.bpm);
      const msg = `${tempoEv.bpm} BPM, step ${(tempoEv.step || 0) + 1}${Number.isFinite(tempoEv.total) && tempoEv.total ? ` of ${tempoEv.total}` : ''}`;
      this.tempo.disable(true, `Trainer: ${msg}`);
      announce(`Tempo ${msg}`);
    }
    if (this.pendingTempo && u != null && u >= this.pendingTempo.u) { this.pendingTempo = null; this.tempo.pending(''); }
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    if (transport.owner === this.owner) transport.stop('leave');
    clearController(this.owner);
    this.scope.dispose();
  }
}

/** "Counted in 2/4 · ♩ = 1 beat" style label. */
export function meterText(/** @type {Rudiment} */ r) {
  const m = r.meterInfo;
  return `Counted in ${m.id} · BPM counts the ${BEAT_NAME[m.beatUnit]} (${BEAT_SYMBOL[m.beatUnit]}) · phrase ${beatsLabel(r.phrase.length, m.beatTicks)}`;
}

/** Explain whether the phrase alternates leads or repeats with the same lead. */
export function leadNote(/** @type {Rudiment} */ r, /** @type {import('../music/compile.js').CompiledPhrase} */ c) {
  const firstHands = r.phrase.groups.map(g => c.strokes.find(s => s.group === g.index && s.level !== 'grace')?.hand);
  const alternates = firstHands.length > 1 && firstHands.some(h => h !== firstHands[0]);
  const lead = c.lead === 'R' ? 'right' : 'left';
  if (r.pasRows === 2) return `PAS prints a right-lead and a left-lead sticking for this rudiment. Every group here starts with the ${lead} hand; switch Starting lead to practise the other.`;
  if (alternates) return `The phrase alternates by itself: group 1 starts with the ${lead} hand and group 2 with the other. Starting lead chooses which hand begins the whole phrase.`;
  return `Every group starts with the ${lead} hand. Starting lead swaps every hand in the phrase, grace notes included.`;
}
