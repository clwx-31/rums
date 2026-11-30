// @ts-check
/* Builds the validated rudiment library: parses every pattern, checks the schema and
   musical invariants, and exposes compiled phrases per lead. */

import { RUDIMENTS, FAMILIES, START_HERE, LEVELS, levelOf } from './rudiments.js';
import { parsePattern } from '../music/pattern.js';
import { compile } from '../music/compile.js';
import { meter } from '../music/ticks.js';

/** @typedef {import('./rudiments.js').RudimentSource} RudimentSource */
/** @typedef {import('../music/pattern.js').WrittenPhrase} WrittenPhrase */
/** @typedef {import('../music/compile.js').CompiledPhrase} CompiledPhrase */
/** @typedef {import('../music/ticks.js').Meter} Meter */

/**
 * @typedef {RudimentSource & {
 *   meterInfo: Meter,
 *   phrase: WrittenPhrase,
 *   familyName: string,
 *   levelName: string,
 *   compiled: (lead: 'R'|'L') => CompiledPhrase,
 * }} Rudiment
 */

export const BASICS_LESSONS = /** @type {Record<string,string>} */ ({
  setup: 'Set up', grip: 'Grip', stroke: 'The stroke', sticking: 'Counting and sticking',
  test: 'Even hands test', kit: 'The kit', beat: 'Your first beat', routine: 'Daily routine',
});

const KIT_STYLES = ['around', 'accents', 'snare', 'split-hh', 'split-ride', 'split-ft'];

/**
 * Validate one source entry. Returns a list of problems (empty when valid).
 * @param {RudimentSource} r
 * @param {Set<string>} ids
 */
export function validateRudiment(r, ids) {
  /** @type {string[]} */
  const err = [];
  const need = (/** @type {boolean} */ c, /** @type {string} */ m) => { if (!c) err.push(`#${r.n} ${r.name}: ${m}`); };
  need(Number.isInteger(r.n) && r.n >= 1 && r.n <= 40, 'number 1-40');
  need(/^[a-z0-9-]+$/.test(r.id), 'URL-safe id');
  need(typeof r.name === 'string' && r.name.length > 2, 'name');
  need(FAMILIES.some(f => f.id === r.family), 'family');
  need(Array.isArray(r.aliases) && r.aliases.every(a => typeof a === 'string' && a.length > 1), 'aliases');
  need(Number.isInteger(r.level) && r.level >= 1 && r.level <= 5, 'level 1-5');
  need(Number.isInteger(r.order) && r.order >= 1 && r.order <= 40, 'order 1-40');
  need(Number.isInteger(r.bpm) && r.bpm >= 30 && r.bpm <= 300, 'bpm 30-300');
  need(r.pasRows === 1 || r.pasRows === 2, 'pasRows');
  for (const k of /** @type {const} */ (['summary', 'skill', 'hands', 'count', 'notes', 'verify'])) need(typeof r[k] === 'string' && r[k].length > 15, `text ${k}`);
  need(Array.isArray(r.mistakes) && r.mistakes.length >= 2 && r.mistakes.length <= 3, '2-3 mistakes');
  need(Array.isArray(r.drill) && r.drill.length >= 2, 'drill steps');
  need(!!r.kit && KIT_STYLES.includes(r.kit.style) && r.kit.title.length > 3 && r.kit.text.length > 10, 'kit example');
  need(Array.isArray(r.prereqs) && r.prereqs.every(p => p !== r.id && (ids.has(p) || (p.startsWith('basics:') && p.slice(7) in BASICS_LESSONS))), 'prerequisites resolve');
  /** @type {Meter|null} */
  let m = null;
  try { m = meter(r.meter); } catch (e) { need(false, `meter: ${/** @type {Error} */ (e).message}`); }
  /** @type {WrittenPhrase|null} */
  let p = null;
  try { p = parsePattern(r.pattern); } catch (e) { need(false, `pattern: ${/** @type {Error} */ (e).message}`); }
  if (p && m) {
    const mm = m, pp = p;
    need(pp.length % mm.beatTicks === 0, `phrase of ${pp.length} ticks is a whole number of ${mm.beatUnit} beats`);
    let pos = 0;
    for (const ev of pp.events) {
      need(Number.isInteger(ev.onset) && Number.isInteger(ev.dur) && ev.dur > 0, `${ev.id} integer timing`);
      need(ev.onset === pos, `${ev.id} starts where the previous note ends`);
      pos = ev.onset + ev.dur;
      if (ev.grace) need(ev.grace.hands.every(h => h !== ev.hand), `${ev.id} grace from the other hand`);
      if (ev.tie) need(ev.index + 1 < pp.events.length && !pp.events[ev.index + 1].rest, `${ev.id} tie has a target`);
    }
    need(pos === pp.length, 'events fill the phrase');
    need(pp.groups.length >= 1 && pp.groups[0].start === 0 && pp.groups[pp.groups.length - 1].end === pp.length, 'groups cover the phrase');
    const c = compile(pp, 'R');
    for (let i = 1; i < c.strokes.length; i++) need(c.strokes[i].tick >= c.strokes[i - 1].tick, 'strokes in time order');
    need(c.strokes.length > 0, 'has strokes');
  }
  return err;
}

/** @returns {{list: Rudiment[], errors: string[]}} */
function build() {
  const ids = new Set(RUDIMENTS.map(r => r.id));
  /** @type {string[]} */
  const errors = [];
  if (RUDIMENTS.length !== 40) errors.push(`expected 40 rudiments, found ${RUDIMENTS.length}`);
  if (ids.size !== RUDIMENTS.length) errors.push('duplicate ids');
  if (new Set(RUDIMENTS.map(r => r.n)).size !== RUDIMENTS.length) errors.push('duplicate numbers');
  if (new Set(RUDIMENTS.map(r => r.order)).size !== RUDIMENTS.length) errors.push('duplicate learning order');
  for (const f of FAMILIES) {
    const n = RUDIMENTS.filter(r => r.family === f.id).length;
    if (n !== f.count) errors.push(`${f.name}: ${n} entries, expected ${f.count}`);
  }
  /** @type {Rudiment[]} */
  const list = [];
  for (const r of RUDIMENTS) {
    const e = validateRudiment(r, ids);
    if (e.length) { errors.push(...e); continue; }
    const phrase = parsePattern(r.pattern);
    /** @type {Partial<Record<'R'|'L', CompiledPhrase>>} */
    const cache = {};
    list.push({
      ...r,
      meterInfo: meter(r.meter),
      phrase,
      familyName: /** @type {{name:string}} */ (FAMILIES.find(f => f.id === r.family)).name,
      levelName: levelOf(r.level).name,
      compiled: lead => (cache[lead] ||= compile(phrase, lead)),
    });
  }
  list.sort((a, b) => a.n - b.n);
  return { list, errors };
}

const built = build();
export const LIBRARY = built.list;
export const LIBRARY_ERRORS = built.errors;
/** @type {Map<string, Rudiment>} */
export const BY_ID = new Map(LIBRARY.map(r => [r.id, r]));
export { FAMILIES, START_HERE, LEVELS, levelOf };

/* ---------- search ---------- */
const NUM_WORDS = /** @type {[string, number][]} */ ([
  ['seventeen', 17], ['sixteen', 16], ['fifteen', 15], ['fourteen', 14], ['thirteen', 13], ['twelve', 12], ['eleven', 11],
  ['ten', 10], ['nine', 9], ['eight', 8], ['seven', 7], ['six', 6], ['five', 5], ['four', 4], ['three', 3], ['two', 2], ['one', 1],
]);
/** Normalise for search: lower case, number words to digits, punctuation to spaces. */
export function norm(/** @type {string} */ s) {
  s = String(s).toLowerCase().replace(/[‐-―_\-]/g, ' ').replace(/\bno\.\s*/g, ' ').replace(/[^a-z0-9 ]+/g, ' ');
  s = s.replace(/\btwenty\s*(one|two|three|four|five|six|seven|eight|nine)\b/g, (_, a) => String(20 + /** @type {number} */ ((NUM_WORDS.find(w => w[0] === a) || ['', 0])[1])))
    .replace(/\btwenty\b/g, '20');
  for (const [w, n] of NUM_WORDS) s = s.replace(new RegExp(`\\b${w}\\b`, 'g'), String(n));
  return s.replace(/\s+/g, ' ').trim();
}
/**
 * Relevance of a rudiment for a query: -1 no match, 1 contains, 2 prefix, 3 exact, 4 official number.
 * @param {{n:number, name:string, aliases:string[]}} r
 * @param {string} q
 */
export function searchScore(r, q) {
  const nq = norm(q).replace(/^#\s*/, '');
  if (!nq) return 0;
  if (/^\d+$/.test(nq) && +nq === r.n) return 4;
  const names = [r.name, ...r.aliases].map(norm);
  const words = names.join(' ').split(' ');
  const joined = names.join('|').replace(/ /g, '');
  const ok = nq.split(' ').every(t => (/^\d+$/.test(t) ? words.includes(t) || +t === r.n : joined.includes(t)));
  if (!ok) return -1;
  if (names.includes(nq)) return 3;
  if (names.some(n => n.startsWith(nq))) return 2;
  return 1;
}
/**
 * @template {{n:number, name:string, aliases:string[]}} T
 * @param {T[]} list @param {string} q @returns {T[]}
 */
export function search(list, q) {
  return list.map(r => ({ r, s: searchScore(r, q) })).filter(x => x.s >= 0).sort((a, b) => b.s - a.s || a.r.n - b.r.n).map(x => x.r);
}
