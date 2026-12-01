// @ts-check
/* The one transport. It turns a Plan into timestamped events using a single clock
   (the AudioContext clock in the browser, a fake clock in tests):

   - A timer only wakes the scheduler; every attack time comes from the tempo map,
     tick -> seconds, anchored at tempo changes, so rounding never accumulates.
   - Events are planned ~1 s ahead (for the animation) and committed to audio
     ~0.12 s ahead. Visuals read `planned`; they never run a clock of their own.
   - Manual tempo changes start on the next beat after everything already committed;
     uncommitted plans after that boundary are dropped and rebuilt, so two tempos
     never overlap. Program (trainer) changes land on bar or phrase boundaries.
   - Grace notes are scheduled with their main note, a bounded number of
     milliseconds earlier, so they never consume metrical time and are never late. */

import { programLength } from './plan.js';

/** @typedef {import('./plan.js').Plan} Plan */
/** @typedef {import('./plan.js').PlanEvent} PlanEvent */

/**
 * @typedef {PlanEvent & {t:number, attack:number, spt:number, bpm:number, committed:boolean, run:number, step?:number, total?:number}} TimedEvent
 */

/**
 * @typedef {object} Sink
 * @property {(run:number) => void} begin
 * @property {(run:number, ev:TimedEvent) => void} schedule
 * @property {(run:number) => void} cancel
 */

/**
 * @typedef {object} Clock
 * @property {() => number} now           seconds on the scheduling clock
 * @property {() => number} [visualNow]   clock time of the sound currently leaving the speakers
 */

/** Ornament spacing. Flams ~30 ms, drags ~36 ms per grace, never more than 40% of the gap to the previous stroke. */
export const GRACE = { flam: 0.030, drag: 0.036, maxShare: 0.4 };
/** Largest possible lead of a grace note before its main note (seconds). */
export const MAX_GRACE_LEAD = 2 * GRACE.drag;

export class TempoMap {
  /** @param {number} u0 @param {number} t0 @param {number} bpm @param {number} beatTicks */
  constructor(u0, t0, bpm, beatTicks) {
    this.beatTicks = beatTicks;
    /** @type {{u:number,t:number,spt:number,bpm:number}[]} */
    this.segs = [{ u: u0, t: t0, spt: 60 / (bpm * beatTicks), bpm }];
  }
  seg(/** @type {number} */ u) {
    let s = this.segs[0];
    for (const x of this.segs) { if (x.u <= u) s = x; else break; }
    return s;
  }
  timeAt(/** @type {number} */ u) { const s = this.seg(u); return s.t + (u - s.u) * s.spt; }
  uAt(/** @type {number} */ t) {
    let s = this.segs[0];
    for (const x of this.segs) { if (x.t <= t) s = x; else break; }
    return s.u + (t - s.t) / s.spt;
  }
  /** New tempo from u onward; later segments are discarded. */
  setFrom(/** @type {number} */ u, /** @type {number} */ bpm) {
    const t = this.timeAt(u);
    this.segs = this.segs.filter(x => x.u < u);
    this.segs.push({ u, t, spt: 60 / (bpm * this.beatTicks), bpm });
  }
  bpmAt(/** @type {number} */ u) { return this.seg(u).bpm; }
}

let RUN_ID = 0;

export class Transport {
  /**
   * @param {{clock: Clock, sink: Sink, lookahead?: number, planAhead?: number, interval?: number,
   *   setTimer?: (fn:() => void, ms:number) => any, clearTimer?: (h:any) => void}} o
   */
  constructor(o) {
    this.clock = o.clock;
    this.sink = o.sink;
    this.lookahead = o.lookahead ?? 0.12;
    this.planAhead = o.planAhead ?? 1.0;
    this.interval = o.interval ?? 25;
    this.setTimer = o.setTimer || ((fn, ms) => setInterval(fn, ms));
    this.clearTimer = o.clearTimer || (h => clearInterval(h));
    /** @type {null|{id:number, plan:Plan, map:TempoMap, cursor:number, committedU:number, planned:TimedEvent[], ended:boolean, endT:number, owner:string, programDone:boolean, pending:{u:number,bpm:number}|null}} */
    this.run = null;
    /** @type {any} */
    this.timer = null;
    /** @type {Set<(e:{type:string, [k:string]:any}) => void>} */
    this.listeners = new Set();
    this.stats = { scheduled: 0, late: 0, maxPlanned: 0, runs: 0 };
  }

  on(/** @type {(e:any) => void} */ fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(/** @type {{type:string,[k:string]:any}} */ e) { for (const fn of this.listeners) { try { fn(e); } catch (err) { console.error(err); } } }

  get playing() { return !!this.run; }
  get owner() { return this.run ? this.run.owner : null; }

  /**
   * Start a run. Any previous run is stopped first (its future notes are cancelled).
   * @param {Plan} plan @param {number} bpm @param {string} owner who started it (for UI routing)
   */
  start(plan, bpm, owner = 'app') {
    this.stop('replaced');
    const now = this.clock.now();
    // Pre-roll: the earliest grace note of the first beat must still be in the future.
    const t0 = now + 0.06 + MAX_GRACE_LEAD;
    const firstU = plan.firstU;
    const startBpm = plan.spec.program ? plan.spec.program.start : bpm;
    const map = new TempoMap(firstU, t0, startBpm, plan.meter.beatTicks);
    this.run = { id: ++RUN_ID, plan, map, cursor: firstU, committedU: -Infinity, planned: [], ended: false, endT: Infinity, owner, programDone: false, pending: null };
    this.stats.runs++;
    this.sink.begin(this.run.id);
    this.pump();
    this.timer = this.setTimer(() => this.pump(), this.interval);
    this.emit({ type: 'start', owner, bpm: startBpm });
    return this.run.id;
  }

  /** Stop now. Already-scheduled future audio is cancelled; visual queues are cleared. */
  stop(reason = 'stop') {
    const r = this.run;
    if (this.timer != null) { this.clearTimer(this.timer); this.timer = null; }
    if (!r) return;
    this.run = null;
    this.sink.cancel(r.id);
    r.planned.length = 0;
    this.emit({ type: 'stop', reason, owner: r.owner });
  }

  /**
   * Pause: stop sound and report a resume point at the start of the written group
   * that was playing, so grace and roll groups are never entered half way.
   */
  pause() {
    const r = this.run;
    if (!r) return null;
    const vt = this.visualNow();
    const played = r.planned.filter(e => e.type === 'note' && e.attack <= vt);
    const last = played[played.length - 1];
    const resumeAt = last && last.pos != null ? r.plan.groupStart(last.pos) : r.plan.startAt;
    const cycle = last ? last.cycle || 0 : 0;
    const owner = r.owner;
    this.stop('pause');
    return { resumeAt, cycle, owner };
  }

  /**
   * Manual tempo change. Takes effect on the next beat after everything already committed.
   * @returns {number|null} run position where the new tempo starts
   */
  setTempo(/** @type {number} */ bpm) {
    const r = this.run;
    if (!r || r.plan.spec.program) return null;
    const u = this.boundary(r);
    r.map.setFrom(u, bpm);
    this.rebuildFrom(r, u);
    r.pending = { u, bpm };
    this.pump();
    return u;
  }

  /**
   * Swap in a plan with the same geometry (e.g. an edited beat grid). The change is heard
   * from the next beat after everything already committed; earlier notes are untouched.
   * @param {Plan} [plan]
   */
  refresh(plan) {
    const r = this.run;
    if (!r) return null;
    const u = this.boundary(r);
    if (plan) r.plan = plan;
    this.rebuildFrom(r, u);
    this.pump();
    return u;
  }

  /** Next safe boundary: the first beat after the last committed event. */
  boundary(/** @type {NonNullable<Transport['run']>} */ r) {
    return r.plan.nextBeatAfter(Math.max(r.committedU, r.plan.firstU - 1));
  }

  /** Drop uncommitted plans from u on and regenerate from there. */
  rebuildFrom(/** @type {NonNullable<Transport['run']>} */ r, /** @type {number} */ u) {
    r.planned = r.planned.filter(e => e.u < u || e.committed);
    if (r.cursor > u) r.cursor = u;
    r.ended = r.planned.some(e => e.type === 'end');
    if (!r.ended) r.endT = Infinity;
  }

  /** Clock time of the sound currently audible (output latency applied once, here). */
  visualNow() {
    return this.clock.visualNow ? this.clock.visualNow() : this.clock.now();
  }

  /** Musical position (run ticks) at a clock time, using the run's tempo map. */
  positionAt(/** @type {number} */ t) { return this.run ? this.run.map.uAt(t) : null; }

  /** One scheduling pass. Safe to call any time; the timer calls it every `interval` ms. */
  pump() {
    const r = this.run;
    if (!r) return;
    const now = this.clock.now();
    const plan = r.plan;
    // 1. Plan ahead.
    const W = plan.meter.beatTicks;
    let guard = 0;
    while (!r.ended && r.map.timeAt(r.cursor) <= now + this.planAhead && guard++ < 1000) {
      const u0 = r.cursor, u1 = u0 + W;
      // A refreshed plan may end before the point already reached: finish at this boundary.
      if (plan.endU < u0) { this.addPlanned(r, { u: u0, type: 'end' }); r.ended = true; break; }
      // Tempo-program boundaries inside this window come first.
      let stopAt = Infinity;
      for (const ch of plan.programChanges(u0, u1)) {
        if (ch.bpm == null) { stopAt = ch.u; break; }
        r.map.setFrom(ch.u, ch.bpm);
        this.addPlanned(r, { u: ch.u, type: 'tempo', bpm: ch.bpm, step: ch.step, total: plan.spec.program ? programLength(plan.spec.program) : 0 });
      }
      const evs = plan.events(u0, Math.min(u1, stopAt + 1));
      for (const e of evs) {
        if (e.u >= stopAt && e.type !== 'end') continue;
        this.addPlanned(r, e);
        if (e.type === 'end') { r.ended = true; break; }
      }
      if (stopAt < Infinity && !r.ended) { this.addPlanned(r, { u: stopAt, type: 'end' }); r.ended = true; }
      r.cursor = Math.min(u1, stopAt);
    }
    // 2. Commit what is due to the audio sink, in attack order.
    const due = r.planned.filter(e => !e.committed && e.attack <= now + this.lookahead).sort((a, b) => a.attack - b.attack);
    for (const e of due) {
      e.committed = true;
      if (e.u > r.committedU) r.committedU = e.u;
      if (e.attack < now) this.stats.late++;
      if (e.type === 'click' || e.type === 'note') { this.sink.schedule(r.id, e); this.stats.scheduled++; }
      if (e.type === 'end') r.endT = e.t;
    }
    // 3. Forget events long past (visuals only need the recent past).
    const keepFrom = now - 4;
    if (r.planned.length && r.planned[0].t < keepFrom) r.planned = r.planned.filter(e => e.t >= keepFrom || !e.committed);
    if (r.planned.length > this.stats.maxPlanned) this.stats.maxPlanned = r.planned.length;
    // 4. Finish a non-looping run once its end has sounded.
    if (r.endT < Infinity && this.visualNow() >= r.endT + 0.05) this.stop('finished');
  }

  /**
   * @param {NonNullable<Transport['run']>} r
   * @param {PlanEvent & {step?:number,total?:number,bpm?:number}} e
   */
  addPlanned(r, e) {
    const t = r.map.timeAt(e.u);
    const seg = r.map.seg(e.u);
    let attack = t;
    const rank = e.ev?.graceRank || 0;
    if (e.type === 'note' && rank > 0 && e.ev) {
      attack = t - rank * graceSpacing(e.ev.stroke?.graceKind || 'flam', (e.ev.gapTicks ?? Infinity) * seg.spt, e.ev.stroke ? countGraces(e.ev) : rank);
    }
    /** @type {TimedEvent} */
    const te = { ...e, t, attack, spt: seg.spt, bpm: e.type === 'tempo' && e.bpm ? e.bpm : seg.bpm, committed: false, run: r.id };
    // Keep sorted by u (generation is in order, so this is almost always an append).
    const arr = r.planned;
    let i = arr.length;
    while (i > 0 && arr[i - 1].u > te.u) i--;
    arr.splice(i, 0, te);
  }

}

/** Grace strokes in the ornament this grace belongs to (1 for a flam, 2 for a drag). */
function countGraces(/** @type {import('./plan.js').TrackEvent} */ ev) {
  return ev.stroke && ev.stroke.graceKind === 'drag' ? 2 : 1;
}

/**
 * Seconds between grace notes (and from the last grace to the main note).
 * Fixed ornament spacing, shrunk only when the previous stroke is close, so grace
 * notes never become a measured rhythm and never cross the previous stroke.
 * @param {'flam'|'drag'} kind @param {number} gapSec @param {number} n graces in the ornament
 */
export function graceSpacing(kind, gapSec, n) {
  const nominal = kind === 'drag' ? GRACE.drag : GRACE.flam;
  const limit = Number.isFinite(gapSec) ? (GRACE.maxShare * gapSec) / n : Infinity;
  return Math.min(nominal, limit);
}
