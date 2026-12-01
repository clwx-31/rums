// @ts-check
/* A Plan describes one playback run as a pure function of musical position.
   Run position u is in ticks: u = 0 is the first played tick, the count-in is negative.
   Clicks, bars and tempo-program boundaries are aligned to A = startAt + u, so a phrase
   resumed mid-way keeps its original beat grid and a looped phrase keeps metrical time
   (rests included) on every pass. Nothing here reads a clock. */

/** @typedef {import('../music/ticks.js').Meter} Meter */
/** @typedef {import('../music/compile.js').PhysicalStroke} PhysicalStroke */

/**
 * @typedef {object} TrackEvent
 * @property {number} tick        position in the track
 * @property {'R'|'L'|'F'|null} hand
 * @property {'grace'|'tap'|'accent'} level
 * @property {string} [voice]      kit voice override ("sn", "hh", "k", ...); default is the practice sound
 * @property {number} [graceRank]  >0: ornament played this many grace spacings before `tick`
 * @property {'stroke'|'roll'|'buzz'|'grace'} [technique]
 * @property {number} [dur]        ticks the stroke may ring (buzz length)
 * @property {PhysicalStroke} [stroke]
 * @property {number} [col]        visual column (simple tools)
 * @property {number} [vel]        loudness multiplier 0..1 for kit voices (default 1)
 * @property {number} [gapTicks]   filled in by the plan: ticks back to the previous main stroke in the loop
 */

/**
 * @typedef {object} Track
 * @property {number} length          ticks
 * @property {TrackEvent[]} events     sorted by tick
 * @property {{start:number,end:number}[]} [groups]
 */

/**
 * @typedef {object} ClickSettings
 * @property {boolean} on
 * @property {number} sub                  clicks per beat (1 = beats only)
 * @property {('accent'|'normal'|'mute')[]} beats   one state per beat in the bar
 * @property {('accent'|'normal'|'mute')[]} subs    one state per subdivision slot; slot 0 is the beat itself
 * @property {boolean} [ladder]            bar n clicks [1,2,4,8][n % 4] per beat
 */

/**
 * @typedef {object} TempoProgram
 * @property {'ramp'|'oco'} kind     ramp: start toward target and hold; oco: start up to peak and back, then end
 * @property {number} start
 * @property {number} target         ramp target, or oco peak
 * @property {number} step           BPM per change (> 0)
 * @property {number} every          units per change (>= 1)
 * @property {'bars'|'cycles'} unit
 */

/**
 * @typedef {object} PlanSpec
 * @property {Meter} meter
 * @property {Track|null} track          null = metronome only
 * @property {number} [loopStart]
 * @property {number} [loopEnd]
 * @property {number} [startAt]
 * @property {boolean} [loop]           false = one pass
 * @property {number} [passes]          end after this many passes (default: forever when looping)
 * @property {number} [countInBars]
 * @property {ClickSettings} click
 * @property {boolean} [demo]            play track events (false = click only; visuals still run)
 * @property {{audible:number, silent:number, muteDemo:boolean}|null} [gap]
 * @property {TempoProgram|null} [program]
 */

/**
 * @typedef {object} PlanEvent
 * @property {number} u
 * @property {'click'|'note'|'cycle'|'end'|'tempo'} type
 * @property {'accent'|'normal'|'sub'} [clickLevel]
 * @property {boolean} [countIn]
 * @property {number} [bar]          bar index from the start of playback (count-in bars are negative)
 * @property {number} [beat]         beat in bar, 0-based
 * @property {number} [slot]         subdivision slot within the beat
 * @property {TrackEvent} [ev]
 * @property {number} [pos]          track tick of a note
 * @property {number} [cycle]
 * @property {boolean} [silent]      gap-click bar: no sound, visuals continue
 */

const LADDER = [1, 2, 4, 8];

export class Plan {
  /** @param {PlanSpec} spec */
  constructor(spec) {
    this.spec = spec;
    this.meter = spec.meter;
    const tr = spec.track;
    this.track = tr;
    this.passes = tr ? Math.max(1, spec.passes ?? (spec.loop === false ? 1 : Infinity)) : Infinity;
    this.loop = this.passes > 1;
    this.loopStart = tr ? (spec.loopStart ?? 0) : 0;
    this.loopEnd = tr ? (spec.loopEnd ?? tr.length) : Infinity;
    this.segLen = this.loopEnd - this.loopStart;
    if (tr && !(this.segLen > 0)) throw new Error('Empty loop region');
    this.startAt = tr ? (spec.startAt ?? this.loopStart) : 0;
    if (tr && (this.startAt < this.loopStart || this.startAt >= this.loopEnd)) this.startAt = this.loopStart;
    this.offset0 = this.startAt - this.loopStart;
    this.countIn = Math.max(0, spec.countInBars || 0) * this.meter.barTicks;
    this.bar0 = Math.floor(this.startAt / this.meter.barTicks) * this.meter.barTicks;
    /** events in the loop region, with the gap to the previous main stroke for grace spacing */
    this.segEvents = tr ? withGaps(tr.events.filter(e => e.tick >= this.loopStart && e.tick < this.loopEnd), this.loopStart, this.segLen, this.loop) : [];
    this.endU = tr && Number.isFinite(this.passes) ? this.passes * this.segLen - this.offset0 : Infinity;
  }

  /** First u of the run (count-in start). */
  get firstU() { return -this.countIn; }

  /** Aligned position for a run position. */
  A(/** @type {number} */ u) { return this.startAt + u; }

  /** Bar index relative to the first bar of playback (negative during count-in). */
  barIndex(/** @type {number} */ u) { return Math.floor((this.A(u) - this.bar0) / this.meter.barTicks); }

  /** Gap-click silence for the bar containing u (never during count-in). */
  silentAt(/** @type {number} */ u) {
    const g = this.spec.gap;
    if (!g || u < 0) return false;
    const b = this.barIndex(u);
    return b >= 0 && (b % (g.audible + g.silent)) >= g.audible;
  }

  /** Loop pass containing run position u (u >= 0). */
  cycleAt(/** @type {number} */ u) { return this.track ? Math.floor((this.offset0 + u) / this.segLen) : this.barIndex(u); }

  /** Track tick for run position u (u >= 0). */
  posAt(/** @type {number} */ u) {
    if (!this.track) return u;
    const w = this.offset0 + u;
    return this.loopStart + (((w % this.segLen) + this.segLen) % this.segLen);
  }

  /**
   * All events with u in [u0, u1), in time order.
   * @param {number} u0 @param {number} u1
   * @returns {PlanEvent[]}
   */
  events(u0, u1) {
    u1 = Math.min(u1, this.endU + 1);
    /** @type {PlanEvent[]} */
    const out = [];
    const m = this.meter, c = this.spec.click;
    // Clicks: a grid at the finest subdivision that can occur in this window.
    const lo = Math.max(u0, this.firstU);
    if (lo < u1) {
      const maxSub = c.ladder ? 8 : Math.max(1, c.sub);
      const step = m.beatTicks / maxSub;
      if (Number.isInteger(step)) {
        let A = Math.ceil(this.A(lo) / step) * step;
        for (; A - this.startAt < u1; A += step) {
          const u = A - this.startAt;
          if (u >= this.endU) break;
          const inBar = ((A % m.barTicks) + m.barTicks) % m.barTicks;
          const beat = Math.floor(inBar / m.beatTicks), within = inBar - beat * m.beatTicks;
          const countIn = u < 0;
          const bar = this.barIndex(u);
          const sub = c.ladder ? LADDER[((bar % 4) + 4) % 4] : Math.max(1, c.sub);
          const subStep = m.beatTicks / sub;
          if (within % subStep !== 0) continue;
          const slot = within / subStep;
          if (countIn) {
            if (slot === 0) out.push({ u, type: 'click', clickLevel: beat === 0 ? 'accent' : 'normal', countIn: true, bar, beat, slot });
            continue;
          }
          if (!c.on) continue;
          if (slot === 0) {
            const st = c.beats[beat] || 'normal';
            if (st === 'mute') continue;
            out.push({ u, type: 'click', clickLevel: st === 'accent' ? 'accent' : 'normal', bar, beat, slot, silent: this.silentAt(u) });
          } else {
            const st = c.ladder ? 'normal' : (c.subs[slot] || 'normal');
            if (st === 'mute') continue;
            out.push({ u, type: 'click', clickLevel: st === 'accent' ? 'normal' : 'sub', bar, beat, slot, silent: this.silentAt(u) });
          }
        }
      }
    }
    // Track notes and pass markers.
    if (this.track) {
      const s = Math.max(u0, 0);
      if (s < u1) {
        const kFirst = Math.floor((this.offset0 + s) / this.segLen);
        const kLast = Math.floor((this.offset0 + u1 - 1) / this.segLen);
        for (let k = kFirst; k <= kLast; k++) {
          if (k >= this.passes) break;
          const passU = k * this.segLen - this.offset0; // u of this pass's loopStart
          if (passU >= s && passU < u1 && passU >= 0) out.push({ u: passU, type: 'cycle', cycle: k });
          if (k === 0 && s === 0 && this.offset0 > 0 && u0 <= 0) out.push({ u: 0, type: 'cycle', cycle: 0 });
          for (const ev of this.segEvents) {
            const u = passU + (ev.tick - this.loopStart);
            if (u < s || u >= u1 || u < 0) continue;
            out.push({ u, type: 'note', ev, pos: ev.tick, cycle: k, silent: this.silentAt(u) && !!this.spec.gap?.muteDemo });
          }
        }
      }
      if (this.endU >= u0 && this.endU < u1) out.push({ u: this.endU, type: 'end' });
    } else {
      // Metronome only: bar markers act as cycles.
      const bt = m.barTicks;
      let A = Math.ceil(this.A(Math.max(u0, 0)) / bt) * bt;
      for (; A - this.startAt < u1; A += bt) out.push({ u: A - this.startAt, type: 'cycle', cycle: this.barIndex(A - this.startAt) });
    }
    const ORDER = { tempo: 0, cycle: 0, click: 1, note: 2, end: 3 };
    out.sort((a, b) => a.u - b.u || ORDER[a.type] - ORDER[b.type] || ((b.ev?.graceRank || 0) - (a.ev?.graceRank || 0)));
    return out;
  }

  /** u values where the tempo program changes tempo, with the new BPM (null = end of program). */
  programChanges(/** @type {number} */ u0, /** @type {number} */ u1) {
    const p = this.spec.program;
    /** @type {{u:number, bpm:number|null, step:number}[]} */
    const out = [];
    if (!p) return out;
    const unitLen = p.unit === 'cycles' && this.track ? this.segLen : this.meter.barTicks;
    const first = p.unit === 'cycles' && this.track ? -this.offset0 : this.bar0 - this.startAt;
    const span = unitLen * p.every;
    let n = Math.max(1, Math.ceil((u0 - first) / span));
    for (let u = first + n * span; u < u1; n++, u = first + n * span) {
      if (u <= 0) continue;
      out.push({ u, bpm: programBpm(p, n), step: n });
    }
    return out;
  }

  /** Next beat boundary strictly after u, where a manual tempo change may take effect. */
  nextBeatAfter(/** @type {number} */ u) {
    const bt = this.meter.beatTicks;
    return (Math.floor(this.A(u) / bt) + 1) * bt - this.startAt;
  }

  /** Start of the written group containing track tick p (for resume). */
  groupStart(/** @type {number} */ p) {
    const gs = this.track?.groups || [];
    const g = gs.find(x => p >= x.start && p < x.end);
    const s = g ? g.start : p;
    return Math.max(this.loopStart, Math.min(s, this.loopEnd - 1));
  }
}

/**
 * Tempo for program step n (n = 0 is the starting tempo); null when an open-close-open run is over.
 * @param {TempoProgram} p @param {number} n
 */
export function programBpm(p, n) {
  if (p.kind === 'ramp') {
    const dir = p.target >= p.start ? 1 : -1;
    const v = p.start + dir * n * p.step;
    return dir > 0 ? Math.min(v, p.target) : Math.max(v, p.target);
  }
  const ups = Math.max(0, Math.ceil((p.target - p.start) / p.step));
  if (n <= ups) return Math.min(p.start + n * p.step, p.target);
  const down = n - ups;
  if (down > ups) return null;
  return Math.max(p.target - down * p.step, p.start);
}

/** Number of distinct tempo steps in a program (Infinity for a ramp that holds). */
export function programLength(/** @type {TempoProgram} */ p) {
  if (p.kind === 'ramp') return Infinity;
  return 2 * Math.max(0, Math.ceil((p.target - p.start) / p.step)) + 1;
}

/**
 * Validate a tempo program; returns field -> message for each problem.
 * @param {TempoProgram} p
 */
export function validateProgram(p) {
  /** @type {Record<string,string>} */
  const e = {};
  const ok = (/** @type {number} */ v) => Number.isFinite(v) && v >= 30 && v <= 300;
  if (!ok(p.start)) e.start = 'Use a tempo from 30 to 300 BPM.';
  if (!ok(p.target)) e.target = 'Use a tempo from 30 to 300 BPM.';
  if (!(Number.isFinite(p.step) && p.step >= 1 && p.step <= 50)) e.step = 'Use a step from 1 to 50 BPM.';
  if (!(Number.isInteger(p.every) && p.every >= 1 && p.every <= 64)) e.every = 'Use a whole number from 1 to 64.';
  if (p.kind === 'oco' && !e.start && !e.target && p.target <= p.start) e.target = 'The upper tempo must be faster than the starting tempo.';
  if (p.kind === 'ramp' && !e.start && !e.target && p.target === p.start) e.target = 'The target must differ from the starting tempo.';
  return e;
}

/**
 * Attach gapTicks (distance back to the previous main stroke, wrapping around the loop).
 * @param {TrackEvent[]} evs @param {number} start @param {number} len @param {boolean} loop
 */
function withGaps(evs, start, len, loop) {
  const mains = evs.filter(e => !((e.graceRank || 0) > 0));
  return evs.map(e => {
    if (!((e.graceRank || 0) > 0)) return e;
    const before = mains.filter(m => m.tick < e.tick);
    let gap;
    if (before.length) gap = e.tick - before[before.length - 1].tick;
    else if (loop && mains.length) gap = e.tick - start + (start + len - mains[mains.length - 1].tick);
    else gap = Infinity;
    return { ...e, gapTicks: gap };
  });
}
