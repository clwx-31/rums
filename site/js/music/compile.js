// @ts-check
/* Written phrase -> physical strokes. One PhysicalStroke per stick motion the player
   actually makes: grace notes, both strokes of every measured double, each hand
   stroke of a buzz roll, and every plain note. Sound, animation, the expanded
   sticking strip, step mode and highlighting all read this list. */

import { OPP, mirrorPhrase, rollSlashes } from './pattern.js';
import { noteTicks } from './ticks.js';

/** @typedef {import('./pattern.js').Hand} Hand */
/** @typedef {import('./pattern.js').WrittenEvent} WrittenEvent */
/** @typedef {import('./pattern.js').WrittenPhrase} WrittenPhrase */

/**
 * @typedef {object} PhysicalStroke
 * @property {string} id            "s0", "s1", ... in playing order
 * @property {number} index
 * @property {string} sourceId      written event the stroke belongs to
 * @property {string} glyphId       notation glyph to highlight (grace notes have their own)
 * @property {Hand} hand
 * @property {number} tick          metrical position; a grace note shares its main note's tick
 * @property {'grace'|'tap'|'accent'} level
 * @property {'stroke'|'roll'|'buzz'|'grace'} technique
 * @property {'flam'|'drag'|null} graceKind
 * @property {number} graceRank     graces: 1 = nearest the main note, 2 = the one before; 0 otherwise
 * @property {number} sub           index of this stroke within its written note (rolls, buzz)
 * @property {number} subCount      strokes the written note expands to
 * @property {number} dur           ticks until the next stroke of the same written note (or the note's end)
 * @property {number} group         figure group index
 * @property {number} run           length of the same-hand run this stroke belongs to (main strokes only)
 * @property {number} runPos        position in that run, 0-based
 */

/**
 * @typedef {object} CompiledPhrase
 * @property {WrittenPhrase} written   lead-adjusted written phrase
 * @property {PhysicalStroke[]} strokes
 * @property {'R'|'L'} lead
 */

/** Hand pulse for an unmeasured buzz roll: Rums plays alternating buzz strokes on 16th notes. */
export const BUZZ_PULSE = noteTicks(16);

/**
 * @param {WrittenPhrase} phrase   phrase written for right lead
 * @param {'R'|'L'} [lead]
 * @returns {CompiledPhrase}
 */
export function compile(phrase, lead = 'R') {
  const written = lead === 'L' ? mirrorPhrase(phrase) : phrase;
  /** @type {PhysicalStroke[]} */
  const out = [];
  const push = (/** @type {Omit<PhysicalStroke,'id'|'index'|'run'|'runPos'>} */ s) => {
    out.push({ ...s, id: `s${out.length}`, index: out.length, run: 0, runPos: 0 });
  };
  for (const ev of written.events) {
    if (ev.rest || !ev.hand) continue;
    const main = ev.hand;
    if (ev.grace) {
      const n = ev.grace.hands.length;
      ev.grace.hands.forEach((h, k) => push({
        sourceId: ev.id, glyphId: `${ev.id}g${k}`, hand: h, tick: ev.onset, level: 'grace', technique: 'grace',
        graceKind: ev.grace ? ev.grace.kind : null, graceRank: n - k, sub: 0, subCount: 1, dur: 0, group: ev.group,
      }));
    }
    if (ev.technique === 'roll') {
      const step = noteTicks(ev.rollValue), count = ev.dur / step;
      for (let k = 0; k < count; k++) {
        push({
          sourceId: ev.id, glyphId: ev.id, hand: Math.floor(k / 2) % 2 ? OPP[main] : main, tick: ev.onset + k * step,
          level: k === 0 && ev.accent ? 'accent' : 'tap', technique: 'roll', graceKind: null, graceRank: 0,
          sub: k, subCount: count, dur: step, group: ev.group,
        });
      }
    } else if (ev.technique === 'buzz') {
      const count = Math.max(1, Math.round(ev.dur / BUZZ_PULSE));
      for (let k = 0; k < count; k++) {
        push({
          sourceId: ev.id, glyphId: ev.id, hand: k % 2 ? OPP[main] : main, tick: ev.onset + k * BUZZ_PULSE,
          level: k === 0 && ev.accent ? 'accent' : 'tap', technique: 'buzz', graceKind: null, graceRank: 0,
          sub: k, subCount: count, dur: BUZZ_PULSE, group: ev.group,
        });
      }
    } else {
      push({
        sourceId: ev.id, glyphId: ev.id, hand: main, tick: ev.onset, level: ev.accent ? 'accent' : 'tap',
        technique: 'stroke', graceKind: null, graceRank: 0, sub: 0, subCount: 1, dur: ev.dur, group: ev.group,
      });
    }
  }
  // Same-hand runs of main strokes (doubles, triples) for teaching text and animation.
  // A grace note from the other hand in between breaks the run: R (ll)R is two singles.
  for (let i = 0; i < out.length;) {
    if (out[i].level === 'grace') { i++; continue; }
    let j = i;
    while (j + 1 < out.length && out[j + 1].level !== 'grace' && out[j + 1].hand === out[i].hand) j++;
    for (let k = i; k <= j; k++) { out[k].run = j - i + 1; out[k].runPos = k - i; }
    i = j + 1;
  }
  return { written, strokes: out, lead };
}

/** Main (non-grace) strokes only. */
export const mainStrokes = (/** @type {PhysicalStroke[]} */ st) => st.filter(s => s.level !== 'grace');

/**
 * Sticking string, e.g. "lR> L R" — lower-case for grace notes, ">" after accents.
 * @param {PhysicalStroke[]} strokes
 * @param {{accents?:boolean, sep?:string}} [o]
 */
export function stickingText(strokes, o = {}) {
  const acc = o.accents !== false, sep = o.sep ?? '';
  const parts = [];
  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i];
    let txt = s.level === 'grace' ? s.hand.toLowerCase() : s.hand;
    if (acc && s.level === 'accent') txt += '>';
    // Glue grace notes to their main note so "llR" stays one unit when spaced.
    if (sep && i > 0 && strokes[i - 1].level === 'grace') parts[parts.length - 1] += txt;
    else parts.push(txt);
  }
  return parts.join(sep);
}

/**
 * Physical strokes each written note expands to, for the "shorthand vs. what you play" note.
 * @param {CompiledPhrase} c
 * @param {WrittenEvent} ev
 */
export function strokesOf(c, ev) { return c.strokes.filter(s => s.sourceId === ev.id); }

export { rollSlashes };
