// @ts-check
/* Authoring shorthand for a written rudiment phrase, parsed into the typed model below.
   The shorthand only exists to keep the 40 entries readable; everything downstream
   (sound, animation, notation, sticking, tests) uses the parsed and validated model.

   note   = [f|d] (R|L|-) [value] [.] [mods]
            f = flam: one grace note, d = drag: two grace notes; both from the other hand
            value = 2 4 8 16 32, sticky until changed;  "-" = rest
   mods   = >   accent
            _   tie into the next note (notation only)
            z   multiple-bounce (buzz) stroke
            ~32 measured roll: fill the note with alternating doubles at that rate
   3[ ] 6[ ]  tuplet: 3 or 6 notes in the time of 2 or 4
   |  group (figure) boundary; also ends the beam
   /  beam break inside a group
   ,  secondary-beam break; the main beam continues */

import { noteTicks, VALUE_BEAMS } from './ticks.js';

/** @typedef {'R'|'L'} Hand */

/**
 * @typedef {object} GraceGroup
 * @property {'flam'|'drag'} kind
 * @property {Hand[]} hands   grace strokes in playing order (both from the hand opposite the main note)
 */

/**
 * @typedef {object} WrittenEvent
 * @property {string} id          stable within the phrase: "e0", "e1", ...
 * @property {number} index
 * @property {number} onset       ticks from the phrase start
 * @property {number} dur         ticks of metrical time the note occupies
 * @property {number} value       written note value (2, 4, 8, 16, 32)
 * @property {number} dots
 * @property {Hand|null} hand     null for rests
 * @property {boolean} rest
 * @property {boolean} accent
 * @property {boolean} tie        tied into the next note (written roll release)
 * @property {'stroke'|'roll'|'buzz'} technique
 * @property {number} rollValue   note value of the roll strokes (32), 0 if not a roll
 * @property {GraceGroup|null} grace
 * @property {number} group       figure group index
 * @property {number} beam        beam group index
 * @property {number} tuplet      tuplet index or -1
 * @property {boolean} subBreak   secondary beams break before this note
 */

/**
 * @typedef {object} Tuplet
 * @property {number} n      printed number (3 or 6)
 * @property {number} from   first event index
 * @property {number} to     last event index
 */

/**
 * @typedef {object} Group
 * @property {number} index
 * @property {number} start   ticks
 * @property {number} end     ticks
 * @property {number[]} events event indexes
 */

/**
 * @typedef {object} WrittenPhrase
 * @property {number} length          ticks
 * @property {WrittenEvent[]} events
 * @property {number[][]} beams       event indexes per beam group (in order)
 * @property {Group[]} groups
 * @property {Tuplet[]} tuplets
 * @property {string} source
 */

const TUPLET_RATIO = /** @type {Record<number,[number,number]>} */ ({ 3: [2, 3], 6: [4, 6] });
const OPP = /** @type {const} */ ({ R: 'L', L: 'R' });

/**
 * @param {string} src
 * @returns {WrittenPhrase}
 */
export function parsePattern(src) {
  const toks = src.replace(/\[/g, '[ ').replace(/\]/g, ' ]').replace(/([|/,])/g, ' $1 ').trim().split(/\s+/);
  /** @type {WrittenEvent[]} */
  const events = [];
  /** @type {number[][]} */
  const beams = [[]];
  /** @type {Group[]} */
  const groups = [];
  /** @type {Tuplet[]} */
  const tuplets = [];
  /** @type {{n:number, from:number, num:number, den:number}|null} */
  let tup = null;
  let value = 16, pos = 0, group = 0, pendingSub = false;
  const fail = (/** @type {string} */ msg) => { throw new Error(`${msg} in pattern "${src}"`); };
  const newBeam = () => { if (beams[beams.length - 1].length) beams.push([]); };

  for (const t of toks) {
    if (t === '|') { if (tup) fail('Group break inside a tuplet'); newBeam(); if (events.length && events[events.length - 1].group === group) group++; continue; }
    if (t === '/') { newBeam(); continue; }
    if (t === ',') { pendingSub = true; continue; }
    let m = /^([36])\[$/.exec(t);
    if (m) {
      if (tup) fail('Nested tuplet');
      const [num, den] = TUPLET_RATIO[+m[1]];
      tup = { n: +m[1], from: events.length, num, den };
      continue;
    }
    if (t === ']') {
      if (!tup) fail('Stray ]');
      const t2 = /** @type {NonNullable<typeof tup>} */ (tup);
      if (events.length - t2.from !== t2.n) fail(`Tuplet ${t2.n} holds ${events.length - t2.from} notes`);
      tuplets.push({ n: t2.n, from: t2.from, to: events.length - 1 });
      tup = null;
      continue;
    }
    m = /^([fd]?)([RL-])(2|4|8|16|32)?(\.?)((?:~32|~16|[z>_])*)$/.exec(t);
    if (!m) fail(`Bad token "${t}"`);
    const mm = /** @type {RegExpExecArray} */ (m);
    if (mm[3]) value = +mm[3];
    const dots = mm[4] ? 1 : 0;
    const mods = mm[5];
    const rest = mm[2] === '-';
    const roll = /~(\d+)/.exec(mods);
    const buzz = mods.includes('z');
    let dur = noteTicks(value, dots);
    if (tup) {
      if ((dur * tup.num) % tup.den) fail('Tuplet duration is not a whole number of ticks');
      dur = (dur * tup.num) / tup.den;
    }
    const hand = rest ? null : /** @type {Hand} */ (mm[2]);
    /** @type {GraceGroup|null} */
    let grace = null;
    if (mm[1]) {
      if (rest) fail('Grace note on a rest');
      const gh = OPP[/** @type {Hand} */ (hand)];
      grace = mm[1] === 'f' ? { kind: 'flam', hands: [gh] } : { kind: 'drag', hands: [gh, gh] };
    }
    if (rest && (mods.replace(/_/g, '') || mm[1])) fail('Decorated rest');
    if (roll && buzz) fail('A note cannot be both a measured roll and a buzz');
    const rollValue = roll ? +roll[1] : 0;
    if (rollValue && (rollValue <= value || dur % noteTicks(rollValue))) fail(`Roll rate ${rollValue} does not fill a ${value}${dots ? '.' : ''} note`);
    /** @type {WrittenEvent} */
    const ev = {
      id: `e${events.length}`, index: events.length, onset: pos, dur, value, dots, hand, rest,
      accent: mods.includes('>'), tie: mods.includes('_'),
      technique: roll ? 'roll' : buzz ? 'buzz' : 'stroke', rollValue, grace,
      group, beam: beams.length - 1, tuplet: tup ? tuplets.length : -1,
      subBreak: pendingSub,
    };
    pendingSub = false;
    events.push(ev);
    beams[beams.length - 1].push(ev.index);
    pos += dur;
  }
  if (tup) fail('Unclosed tuplet');
  if (!beams[beams.length - 1].length) beams.pop();
  if (!events.length) fail('Empty pattern');
  // Groups: contiguous runs of events sharing a group index.
  for (const ev of events) {
    let g = groups[groups.length - 1];
    if (!g || g.index !== ev.group) { g = { index: ev.group, start: ev.onset, end: ev.onset, events: [] }; groups.push(g); }
    g.events.push(ev.index);
    g.end = ev.onset + ev.dur;
  }
  groups.forEach((g, i) => { g.index = i; for (const k of g.events) events[k].group = i; });
  return { length: pos, events, beams, groups, tuplets, source: src };
}

/** Number of slashes printed through a roll note's stem. */
export function rollSlashes(/** @type {WrittenEvent} */ ev) {
  return ev.rollValue ? VALUE_BEAMS[ev.rollValue] - VALUE_BEAMS[ev.value] : 0;
}

/**
 * Swap every hand, grace hands included. Rhythm, accents and IDs are unchanged.
 * @param {WrittenPhrase} p
 * @returns {WrittenPhrase}
 */
export function mirrorPhrase(p) {
  return {
    ...p,
    events: p.events.map(ev => ({
      ...ev,
      hand: ev.hand ? OPP[ev.hand] : null,
      grace: ev.grace ? { kind: ev.grace.kind, hands: ev.grace.hands.map(h => OPP[h]) } : null,
    })),
  };
}

export { OPP };
