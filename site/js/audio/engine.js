// @ts-check
/* Audio output: one AudioContext created on the first user gesture, a small mixer
   (master, demonstration and metronome buses into a limiter), and the transport sink
   that turns timed events into sound. Each run gets its own gain stage so stop can
   silence everything already queued, including notes scheduled in the future. */

import { createVoices, LEVEL_GAIN, CLICK_GAIN, buzzBounces } from './voices.js';

/** @typedef {import('../engine/transport.js').TimedEvent} TimedEvent */

/**
 * @typedef {object} MixSettings
 * @property {number} master  0..1
 * @property {number} demo    0..1
 * @property {number} click   0..1
 * @property {boolean} masterMute
 * @property {boolean} demoMute
 * @property {boolean} clickMute
 * @property {'beep'|'wood'|'tick'} clickSound
 * @property {'pad'|'snare'} demoSound
 */

export const DEFAULT_MIX = /** @type {MixSettings} */ ({ master: 0.7, demo: 0.8, click: 0.7, masterMute: false, demoMute: false, clickMute: false, clickSound: 'wood', demoSound: 'pad' });

const PAN = { L: -0.35, R: 0.35, F: 0 };

export class AudioEngine {
  constructor() {
    /** @type {AudioContext|null} */
    this.ctx = null;
    /** @type {ReturnType<typeof createVoices>|null} */
    this.voices = null;
    this.mix = { ...DEFAULT_MIX };
    /** 'idle' before the first gesture, then 'running', 'blocked', 'interrupted' or 'unavailable' */
    this.status = typeof window !== 'undefined' && (window.AudioContext || /** @type {any} */ (window).webkitAudioContext) ? 'idle' : 'unavailable';
    /** @type {Map<number, {demo:GainNode, click:GainNode, count:GainNode, panL:StereoPannerNode|GainNode, panR:StereoPannerNode|GainNode, panC:GainNode, nodes:Set<AudioScheduledSourceNode>, demoOn:boolean, clickOn:boolean}>} */
    this.runs = new Map();
    /** @type {Set<(s:string) => void>} */
    this.listeners = new Set();
    this.counts = { sources: 0, live: 0 };
    this.fallbackStart = typeof performance !== 'undefined' ? performance.now() : 0;
  }

  onStatus(/** @type {(s:string) => void} */ fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  setStatus(/** @type {string} */ s) { if (s !== this.status) { this.status = s; for (const fn of this.listeners) fn(s); } }

  /**
   * Create or resume the context. Call from a user gesture (click / key press).
   * Resolves to true when sound can play; false leaves the app in visual-only mode.
   */
  async unlock() {
    if (this.status === 'unavailable') return false;
    try {
      if (!this.ctx) {
        const C = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
        this.ctx = new C({ latencyHint: 'interactive' });
        this.build();
        this.ctx.addEventListener('statechange', () => this.syncState());
      }
      if (this.ctx.state !== 'running') {
        await Promise.race([this.ctx.resume(), new Promise(r => setTimeout(r, 600))]);
      }
    } catch (e) {
      console.warn('Audio unavailable', e);
      this.ctx = null;
      this.setStatus('unavailable');
      return false;
    }
    this.syncState();
    return this.status === 'running';
  }

  syncState() {
    const c = this.ctx;
    if (!c) return;
    const st = /** @type {string} */ (c.state);
    this.setStatus(st === 'running' ? 'running' : st === 'interrupted' ? 'interrupted' : 'blocked');
  }

  build() {
    const c = /** @type {AudioContext} */ (this.ctx);
    this.voices = createVoices(c);
    this.limiter = c.createDynamicsCompressor();
    this.limiter.threshold.value = -8;
    this.limiter.knee.value = 4;
    this.limiter.ratio.value = 16;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.12;
    this.master = c.createGain();
    this.demoBus = c.createGain();
    this.clickBus = c.createGain();
    this.demoBus.connect(this.master);
    this.clickBus.connect(this.master);
    this.master.connect(this.limiter);
    this.limiter.connect(c.destination);
    this.applyMix();
  }

  /** @param {Partial<MixSettings>} m */
  setMix(m) { Object.assign(this.mix, m); this.applyMix(); }

  applyMix() {
    if (!this.ctx || !this.master || !this.demoBus || !this.clickBus) return;
    const t = this.ctx.currentTime, m = this.mix;
    // Perceived loudness: square the slider so the low end is usable.
    const g = (/** @type {number} */ v, /** @type {boolean} */ mute) => (mute ? 0 : Math.max(0, Math.min(1, v)) ** 2);
    this.master.gain.setTargetAtTime(g(m.master, m.masterMute), t, 0.01);
    this.demoBus.gain.setTargetAtTime(g(m.demo, m.demoMute) * 1.4, t, 0.01);
    this.clickBus.gain.setTargetAtTime(g(m.click, m.clickMute) * 1.2, t, 0.01);
  }

  /* ---------- clock ---------- */
  get clock() {
    return {
      // The audio clock only while audio runs; otherwise a performance clock drives the
      // visual guide alone. Runs are paused whenever the status changes, so one run
      // never mixes the two time bases.
      now: () => (this.ctx && this.status === 'running' ? this.ctx.currentTime : (performance.now() - this.fallbackStart) / 1000),
      visualNow: () => this.visualNow(),
    };
  }

  /** Context time of the sound now reaching the listener. The one place latency is compensated. */
  visualNow() {
    const c = this.ctx;
    if (!c || this.status !== 'running') return (performance.now() - this.fallbackStart) / 1000;
    if (c.getOutputTimestamp) {
      const ts = c.getOutputTimestamp();
      if (ts.contextTime && ts.performanceTime) {
        const v = ts.contextTime + (performance.now() - ts.performanceTime) / 1000;
        if (v > 0 && v <= c.currentTime + 0.05) return v;
      }
    }
    return Math.max(0, c.currentTime - (c.outputLatency || c.baseLatency || 0));
  }

  /* ---------- transport sink ---------- */
  get sink() {
    return {
      begin: (/** @type {number} */ id) => this.begin(id),
      schedule: (/** @type {number} */ id, /** @type {TimedEvent} */ e) => this.schedule(id, e),
      cancel: (/** @type {number} */ id) => this.cancel(id),
    };
  }

  /** Mode gains for the current run: Demo + Click, Demo only, Click only. */
  setRunMode(/** @type {boolean} */ demoOn, /** @type {boolean} */ clickOn) {
    this.runMode = { demoOn, clickOn };
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const r of this.runs.values()) {
      r.demoOn = demoOn; r.clickOn = clickOn;
      r.demo.gain.setTargetAtTime(demoOn ? 1 : 0, t, 0.005);
      r.click.gain.setTargetAtTime(clickOn ? 1 : 0, t, 0.005);
    }
  }

  begin(/** @type {number} */ id) {
    const c = this.ctx;
    if (!c || !this.demoBus || !this.clickBus) return;
    const mode = this.runMode || { demoOn: true, clickOn: true };
    const demo = c.createGain(), click = c.createGain(), count = c.createGain(), panC = c.createGain();
    demo.gain.value = mode.demoOn ? 1 : 0;
    click.gain.value = mode.clickOn ? 1 : 0;
    const mkPan = (/** @type {number} */ p) => { if (c.createStereoPanner) { const n = c.createStereoPanner(); n.pan.value = p; return n; } return c.createGain(); };
    const panL = mkPan(PAN.L), panR = mkPan(PAN.R);
    panL.connect(demo); panR.connect(demo); panC.connect(demo);
    demo.connect(this.demoBus);
    click.connect(this.clickBus);
    count.connect(this.clickBus);
    this.runs.set(id, { demo, click, count, panL, panR, panC, nodes: new Set(), demoOn: mode.demoOn, clickOn: mode.clickOn });
  }

  /** @param {number} id @param {TimedEvent} e */
  schedule(id, e) {
    const c = this.ctx, r = this.runs.get(id), v = this.voices;
    if (!c || !r || !v || e.silent) return;
    if (e.type === 'click') {
      const lvl = /** @type {'accent'|'normal'|'sub'} */ (e.clickLevel || 'normal');
      this.play(r, v.clicks[this.mix.clickSound][lvl], e.t, CLICK_GAIN[lvl], e.countIn ? r.count : r.click);
      return;
    }
    if (e.type !== 'note' || !e.ev) return;
    const ev = e.ev;
    const out = ev.hand === 'L' ? r.panL : ev.hand === 'R' ? r.panR : r.panC;
    const lvl = ev.level || 'tap';
    if (ev.voice) {
      const k = ev.voice === 'sn' ? v.snare[lvl][0] : v.kit[ev.voice];
      const vel = typeof ev.vel === 'number' ? Math.max(0, Math.min(1, ev.vel)) : 1;
      if (k) this.play(r, k, e.attack, (ev.voice === 'sn' ? LEVEL_GAIN[lvl] : (lvl === 'grace' ? 0.25 : lvl === 'tap' ? 0.6 : 1)) * vel, out);
      return;
    }
    const set = this.mix.demoSound === 'snare' ? v.snare : v.pad;
    const idx = ((ev.stroke ? ev.stroke.index : 0) + (e.cycle || 0)) % 3;
    if (ev.technique === 'buzz') {
      const avail = (ev.dur || 240) * e.spt;
      const base = LEVEL_GAIN[lvl === 'accent' ? 'accent' : 'tap'] * 0.75;
      buzzBounces(avail).forEach((b, k) => this.play(r, set[k === 0 ? (lvl === 'accent' ? 'accent' : 'tap') : 'grace'][(idx + k) % 3], e.attack + b.at, base * b.gain * (k === 0 ? 1 : 1.8), out));
      return;
    }
    this.play(r, set[lvl][idx], e.attack, LEVEL_GAIN[lvl] * (ev.technique === 'roll' && ev.stroke && ev.stroke.sub % 2 ? 0.92 : 1), out);
  }

  /**
   * @param {NonNullable<ReturnType<AudioEngine['runs']['get']>>} r
   * @param {AudioBuffer} buf @param {number} t @param {number} gain @param {AudioNode} dest
   */
  play(r, buf, t, gain, dest) {
    const c = /** @type {AudioContext} */ (this.ctx);
    const src = c.createBufferSource();
    src.buffer = buf;
    const g = c.createGain();
    g.gain.value = gain;
    src.connect(g); g.connect(dest);
    src.start(Math.max(t, c.currentTime));
    r.nodes.add(src);
    this.counts.sources++; this.counts.live++;
    src.onended = () => { r.nodes.delete(src); this.counts.live--; try { g.disconnect(); } catch (_) { /* already gone */ } };
  }

  /** Silence a run: fade its gain stage, stop every queued source, disconnect. */
  cancel(/** @type {number} */ id) {
    const c = this.ctx, r = this.runs.get(id);
    if (!r) return;
    this.runs.delete(id);
    if (!c) return;
    const t = c.currentTime;
    for (const g of [r.demo, r.click, r.count]) {
      try { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.012); } catch (_) { /* closed */ }
    }
    for (const n of r.nodes) { try { n.stop(t + 0.015); } catch (_) { /* already stopped */ } }
    setTimeout(() => { for (const g of [r.demo, r.click, r.count, r.panL, r.panR, r.panC]) { try { g.disconnect(); } catch (_) { /* gone */ } } }, 120);
  }

  /** Play one stroke right now (step mode, kit map, tap pads). */
  audition(/** @type {{hand?:'R'|'L'|'F'|null, level?:'grace'|'tap'|'accent', voice?:string, technique?:string, dur?:number}} */ ev, spt = 60 / (60 * 960)) {
    const c = this.ctx;
    if (!c || this.status !== 'running') return;
    const id = -1;
    if (!this.runs.has(id)) this.begin(id);
    const r = this.runs.get(id);
    if (r) { r.demo.gain.value = 1; r.click.gain.value = 1; }
    /** @type {any} */
    const e = { type: 'note', t: c.currentTime + 0.01, attack: c.currentTime + 0.01, spt, ev: { level: 'tap', ...ev }, cycle: 0 };
    this.schedule(id, e);
  }

  /** A single click (tap tempo feedback, timers). */
  auditionClick(/** @type {'accent'|'normal'|'sub'} */ lvl = 'normal') {
    const c = this.ctx;
    if (!c || this.status !== 'running') return;
    if (!this.runs.has(-1)) this.begin(-1);
    const r = this.runs.get(-1);
    if (r && this.voices) this.play(r, this.voices.clicks[this.mix.clickSound][lvl], c.currentTime + 0.005, CLICK_GAIN[lvl], r.count);
  }

  chime() {
    const c = this.ctx;
    if (!c || !this.voices || this.status !== 'running') return;
    if (!this.runs.has(-1)) this.begin(-1);
    const r = this.runs.get(-1);
    if (r) [0, 0.22, 0.44].forEach(o => this.play(r, /** @type {any} */ (this.voices).kit.chime, c.currentTime + 0.01 + o, 0.5, r.count));
  }
}

export const audio = new AudioEngine();
