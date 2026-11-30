// @ts-check
/* Spoken count for any metrical position, matching the phrase's real subdivision.
   Simple meters: 1 e & a (16ths), "ta" between them for 32nds, "la li" for 16th-note
   triplets, "trip let" for eighth-note triplets.
   Compound meters (dotted-quarter beat): 1 & a for the three eighths, "ta" for 16ths. */

/** @typedef {import('./ticks.js').Meter} Meter */

/**
 * @param {number} tick  position from the phrase (or bar) start
 * @param {Meter} m
 * @param {number[]} beatGrid  ticks-within-beat used by notes in this beat (for choosing the syllable set)
 */
export function countAt(tick, m, beatGrid = []) {
  const bt = m.beatTicks;
  const beat = Math.floor(tick / bt);
  const f = tick - beat * bt;
  const num = String((beat % m.beatsPerBar) + 1);
  if (f === 0) return num;
  if (m.beatUnit === 'dotted-quarter') {
    // Three eighths per beat (480 ticks each).
    const e = Math.floor(f / 480), r = f - e * 480;
    const base = ['', '&', 'a'][e];
    if (r === 0) return base;
    if (r === 240) return 'ta';
    if (r === 160) return 'la';
    if (r === 320) return 'li';
    return '·';
  }
  if (m.beatUnit === 'eighth') {
    if (f === 240) return '&';
    return '·';
  }
  const scale = bt / 960; // half-note beats count like two quarters
  const q = f / scale;
  const usesTriplet = beatGrid.some(x => (x / scale) % 160 === 0 && (x / scale) % 240 !== 0);
  const usesEighthTrip = beatGrid.some(x => (x / scale) % 320 === 0 && (x / scale) % 480 !== 0) && !beatGrid.some(x => (x / scale) % 320 !== 0);
  if (usesEighthTrip) return q === 320 ? 'trip' : q === 640 ? 'let' : '·';
  if (q === 480) return '&';
  if (usesTriplet) {
    const SEXT = /** @type {Record<number,string>} */ ({ 160: 'la', 320: 'li', 640: 'la', 800: 'li' });
    return SEXT[q] || '·';
  }
  if (q === 240) return 'e';
  if (q === 720) return 'a';
  if (q % 120 === 0) return 'ta';
  return '·';
}

/**
 * Count labels for a list of (main) ticks within one phrase.
 * @param {number[]} ticks
 * @param {Meter} m
 * @returns {string[]}
 */
export function countLabels(ticks, m) {
  /** @type {Map<number, number[]>} */
  const grid = new Map();
  for (const t of ticks) {
    const b = Math.floor(t / m.beatTicks);
    const arr = grid.get(b) || [];
    arr.push(t - b * m.beatTicks);
    grid.set(b, arr);
  }
  return ticks.map(t => countAt(t, m, grid.get(Math.floor(t / m.beatTicks)) || []));
}

/**
 * Plain-language counting instruction for a phrase.
 * @param {number[]} ticks main-stroke ticks
 * @param {Meter} m
 * @param {number} length phrase length in ticks
 */
export function countingSummary(ticks, m, length) {
  const labels = countLabels(ticks, m);
  const beats = length / m.beatTicks;
  const unit = m.beatUnit === 'dotted-quarter' ? 'dotted quarter' : m.beatUnit;
  const seq = labels.join(' ');
  const has = (/** @type {string} */ x) => labels.includes(x);
  let how;
  if (m.beatUnit === 'dotted-quarter') how = has('ta') ? 'Each beat holds three eighth notes (“1 & a”), and “ta” marks the 16th notes between them.' : 'Each beat holds three eighth notes: “1 & a, 2 & a”.';
  else if (has('ta')) how = 'These are 32nd notes: keep saying “1 e & a” and fit two strokes on every syllable (the extra one is “ta”).';
  else if (has('la') || has('li')) how = 'Six notes per beat (16th-note triplets) are counted “1 la li & la li”.';
  else if (has('trip')) how = 'Three notes per beat (eighth-note triplets) are counted “1 trip let”.';
  else if (has('e') || has('a')) how = 'Four 16th notes per beat are counted “1 e & a”.';
  else if (has('&')) how = 'Two eighth notes per beat are counted “1 &”.';
  else how = 'One note per beat: count the beat numbers.';
  return { labels, sequence: seq, beats, unit, how };
}
