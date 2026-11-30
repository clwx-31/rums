// @ts-check
/* Integer musical time. Every position and duration in Rums is a whole number of
   ticks; 960 per quarter note divides evenly by 2, 3, 4, 6, 8, 16 and 32. */

export const PPQ = 960;

/** Ticks for an undotted note value (2 = half, 4 = quarter, ... 32 = thirty-second). */
export const VALUE_TICKS = /** @type {Record<number, number>} */ ({ 1: 3840, 2: 1920, 4: 960, 8: 480, 16: 240, 32: 120, 64: 60 });

/** Number of beams or flags a note value carries (quarter and longer have none). */
export const VALUE_BEAMS = /** @type {Record<number, number>} */ ({ 1: 0, 2: 0, 4: 0, 8: 1, 16: 2, 32: 3, 64: 4 });

/**
 * @param {number} value note value (2, 4, 8, 16, 32)
 * @param {number} [dots]
 */
export function noteTicks(value, dots = 0) {
  const base = VALUE_TICKS[value];
  if (!base) throw new Error(`Unsupported note value ${value}`);
  let t = base, add = base;
  for (let i = 0; i < dots; i++) { add /= 2; t += add; }
  return t;
}

/**
 * @typedef {object} Meter
 * @property {string} id          e.g. "6/8"
 * @property {number} num
 * @property {number} den
 * @property {boolean} compound   true for 6/8, 9/8, 12/8
 * @property {'quarter'|'dotted-quarter'|'eighth'|'half'} beatUnit
 * @property {number} beatTicks   ticks per counted beat (the unit the BPM measures)
 * @property {number} barTicks
 * @property {number} beatsPerBar
 */

/**
 * Parse a time signature. Compound meters count dotted quarters unless an eighth-note
 * beat is requested explicitly.
 * @param {string} sig
 * @param {'auto'|'eighth'} [beat]
 * @returns {Meter}
 */
export function meter(sig, beat = 'auto') {
  const m = /^(\d+)\/(\d+)$/.exec(sig);
  if (!m) throw new Error(`Bad meter ${sig}`);
  const num = +m[1], den = +m[2];
  if (![2, 4, 8].includes(den) || num < 1 || num > 16) throw new Error(`Unsupported meter ${sig}`);
  const barTicks = num * VALUE_TICKS[den];
  const compound = den === 8 && num % 3 === 0 && num > 3;
  /** @type {Meter['beatUnit']} */
  let beatUnit;
  let beatTicks;
  if (den === 8 && (beat === 'eighth' || !compound)) { beatUnit = 'eighth'; beatTicks = 480; }
  else if (compound) { beatUnit = 'dotted-quarter'; beatTicks = 1440; }
  else if (den === 2) { beatUnit = 'half'; beatTicks = 1920; }
  else { beatUnit = 'quarter'; beatTicks = 960; }
  return { id: sig, num, den, compound, beatUnit, beatTicks, barTicks, beatsPerBar: barTicks / beatTicks };
}

/** Glyph names a beat unit, for "♩ = 60" style labels. */
export const BEAT_SYMBOL = { 'quarter': '♩', 'dotted-quarter': '♩.', 'eighth': '♪', 'half': '𝅗𝅥' };
export const BEAT_NAME = { 'quarter': 'quarter note', 'dotted-quarter': 'dotted quarter note', 'eighth': 'eighth note', 'half': 'half note' };

/** Seconds per tick at a BPM measured in `beatTicks` units. */
export function secondsPerTick(bpm, beatTicks) {
  return 60 / (bpm * beatTicks);
}

/**
 * Human description of a tick duration in beats, e.g. "1½ beats".
 * @param {number} ticks
 * @param {number} beatTicks
 */
export function beatsLabel(ticks, beatTicks) {
  const whole = Math.floor(ticks / beatTicks), rest = ticks - whole * beatTicks;
  const FR = /** @type {Record<string,string>} */ ({ '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾', '1/6': '⅙', '5/6': '⅚', '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞' });
  let frac = '';
  if (rest) {
    const g = gcd(rest, beatTicks);
    const key = `${rest / g}/${beatTicks / g}`;
    frac = FR[key] || `+${key}`;
  }
  const n = whole + rest / beatTicks;
  const txt = (whole ? String(whole) : (frac ? '' : '0')) + frac;
  return `${txt} ${n === 1 ? 'beat' : 'beats'}`;
}

/** @param {number} a @param {number} b */
export function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a; }
