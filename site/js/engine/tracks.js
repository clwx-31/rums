// @ts-check
/* Tracks: the playable form of a compiled phrase. */

/** @typedef {import('../music/compile.js').CompiledPhrase} CompiledPhrase */
/** @typedef {import('./plan.js').Track} Track */
/** @typedef {import('./plan.js').TrackEvent} TrackEvent */

/** Space given to each grace note in the exploded teaching view (a 16th note). */
export const EXPLODE_TICKS = 240;

/**
 * Real-time track: grace notes share their main note's tick and are played a few
 * milliseconds early by the transport.
 * @param {CompiledPhrase} c
 * @returns {Track}
 */
export function rudimentTrack(c) {
  return {
    length: c.written.length,
    events: c.strokes.map(s => ({
      tick: s.tick, hand: s.hand, level: s.level, graceRank: s.graceRank, technique: s.technique, dur: s.dur, stroke: s,
    })),
    groups: c.written.groups.map(g => ({ start: g.start, end: g.end })),
  };
}

/**
 * Exploded teaching track: every grace note gets its own 16th-note slot before the main
 * note, so the order is easy to hear and see. NOT the real rhythm: the phrase is longer
 * and the click is switched off while it plays.
 * @param {CompiledPhrase} c
 * @returns {Track & {exploded: true, map: (tick:number) => number}}
 */
export function explodedTrack(c) {
  // Shift every written onset by the grace space inserted before it.
  const inserts = c.written.events.map(ev => (ev.grace ? ev.grace.hands.length * EXPLODE_TICKS : 0));
  const shiftAt = (/** @type {number} */ tick) => {
    let add = 0;
    for (let i = 0; i < c.written.events.length; i++) if (c.written.events[i].onset <= tick) add += inserts[i];
    return tick + add;
  };
  /** @type {TrackEvent[]} */
  const events = c.strokes.map(s => {
    const main = shiftAt(s.tick);
    return {
      tick: s.level === 'grace' ? main - s.graceRank * EXPLODE_TICKS : main,
      hand: s.hand, level: s.level, graceRank: 0, technique: s.technique, dur: s.dur, stroke: s,
    };
  }).sort((a, b) => a.tick - b.tick);
  const length = c.written.length + inserts.reduce((a, b) => a + b, 0);
  const groups = c.written.groups.map(g => {
    const firstEv = c.written.events[g.events[0]];
    const startShift = shiftAt(g.start) - (firstEv.grace ? firstEv.grace.hands.length * EXPLODE_TICKS : 0);
    return { start: startShift, end: 0 };
  });
  groups.forEach((g, i) => { g.end = i + 1 < groups.length ? groups[i + 1].start : length; });
  return { length, events, groups, exploded: true, map: shiftAt };
}
