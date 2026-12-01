// @ts-check
/* The expanded "what you play" strip (one box per physical stroke) and the plain-language
   descriptions used by step mode. */

import { esc } from './dom.js';
import { countLabels } from '../music/counting.js';
import { rollSlashes } from '../music/pattern.js';

/** @typedef {import('../music/compile.js').CompiledPhrase} CompiledPhrase */
/** @typedef {import('../music/compile.js').PhysicalStroke} PhysicalStroke */
/** @typedef {import('../music/ticks.js').Meter} Meter */

const HAND = { R: 'right hand', L: 'left hand' };

/** Count label per stroke id (grace notes have none). */
export function strokeCounts(/** @type {CompiledPhrase} */ c, /** @type {Meter} */ m) {
  const mains = c.strokes.filter(s => s.level !== 'grace');
  const rests = c.written.events.filter(e => e.rest);
  const labels = countLabels([...mains.map(s => s.tick), ...rests.map(e => e.onset)], m);
  /** @type {Record<string,string>} */
  const out = {};
  mains.forEach((s, i) => { out[s.id] = labels[i]; });
  rests.forEach((e, i) => { out[`rest-${e.id}`] = labels[mains.length + i]; });
  return out;
}

/**
 * @param {CompiledPhrase} c @param {Record<string,string>} counts
 * @returns {string}
 */
export function stripHTML(c, counts) {
  let h = '';
  let lastGroup = -1;
  for (const ev of c.written.events) {
    if (ev.rest) {
      if (ev.group !== lastGroup && lastGroup >= 0) h += '<span class="gsep" aria-hidden="true"></span>';
      lastGroup = ev.group;
      h += `<span class="sk rest" role="listitem" aria-label="Rest"><i class="c">${esc(counts[`rest-${ev.id}`] || '')}</i><i class="m"></i><b style="opacity:.5">–</b><i class="h" style="opacity:0"></i></span>`;
      continue;
    }
    const st = c.strokes.filter(s => s.sourceId === ev.id);
    if (ev.group !== lastGroup && lastGroup >= 0) h += '<span class="gsep" aria-hidden="true"></span>';
    lastGroup = ev.group;
    const cells = st.map(s => cellHTML(s, counts[s.id] || ''));
    const graces = st.filter(s => s.level === 'grace').length;
    if (st.length > 1) h += `<span class="grp${graces ? ' ornament' : ''}" role="group" aria-label="${esc(groupLabel(ev, st))}">${cells.join('')}</span>`;
    else h += cells.join('');
  }
  return h;
}

function cellHTML(/** @type {PhysicalStroke} */ s, /** @type {string} */ count) {
  const lv = s.level === 'grace' ? 'grace' : s.level === 'accent' ? 'acc' : 'tap';
  const mark = s.technique === 'buzz' ? 'z' : s.level === 'accent' ? '&gt;' : '';
  return `<span class="sk ${lv} h${s.hand}" data-s="${s.id}" role="listitem" aria-label="${esc(shortLabel(s, count))}"><i class="c">${esc(count)}</i><i class="m">${mark}</i><b>${s.hand}</b><i class="h"></i></span>`;
}

function groupLabel(/** @type {any} */ ev, /** @type {PhysicalStroke[]} */ st) {
  if (ev.grace) return `${ev.grace.kind === 'drag' ? 'Drag' : 'Flam'}: ${st.length - 1 > 1 ? 'two grace notes' : 'one grace note'} then the main note`;
  if (ev.technique === 'roll') return `One written roll note played as ${st.length} strokes in doubles`;
  if (ev.technique === 'buzz') return `One written buzz note played as ${st.length} buzz strokes`;
  return 'Strokes of one note';
}

function shortLabel(/** @type {PhysicalStroke} */ s, /** @type {string} */ count) {
  const parts = [HAND[s.hand]];
  if (s.level === 'grace') parts.push(`${s.graceKind} grace note`);
  else if (s.technique === 'buzz') parts.push(s.level === 'accent' ? 'accented buzz' : 'buzz');
  else parts.push(s.level === 'accent' ? 'accent' : 'tap');
  if (s.technique === 'roll') parts.push(s.sub % 2 ? 'second stroke of a double' : 'first stroke of a double');
  if (count) parts.push(`count ${count}`);
  return parts.join(', ');
}

/**
 * Step-mode explanation: who plays, how loud, and how it relates to its neighbours.
 * @param {CompiledPhrase} c @param {number} i index into c.strokes @param {Record<string,string>} counts
 */
export function describeStroke(c, i, counts) {
  const s = c.strokes[i], n = c.strokes.length;
  const main = c.strokes.slice(i + 1).find(x => x.level !== 'grace' && x.sourceId === s.sourceId);
  let t = `Stroke ${i + 1} of ${n}: ${HAND[s.hand]}. `;
  if (s.level === 'grace') {
    const mainDesc = main ? `${main.level === 'accent' ? 'accented ' : ''}${main.hand === 'R' ? 'right' : 'left'}-hand main note` : 'main note';
    if (s.graceKind === 'flam') t += `Quiet ${s.hand === 'R' ? 'right' : 'left'}-hand flam grace note, from about an inch (2–3 cm) up. It lands a split second before the ${mainDesc} and has no count of its own.`;
    else t += `${s.graceRank === 2 ? 'First' : 'Second'} of two quiet ${s.hand === 'R' ? 'right' : 'left'}-hand drag grace notes, a quick low bounce before the ${mainDesc}.`;
  } else if (s.technique === 'buzz') {
    t += `${s.level === 'accent' ? 'Accented buzz' : 'Buzz'} stroke: press the stick into the pad so it bounces several times, and let it run until the other hand takes over.`;
  } else if (s.technique === 'roll') {
    t += s.sub % 2 === 0
      ? `${s.level === 'accent' ? 'Accented first' : 'First'} stroke of a double, thrown from the wrist (stroke ${s.sub + 1} of ${s.subCount} in this roll note).`
      : `Second stroke of the double: the rebound plus a small finger push, as loud as the first (stroke ${s.sub + 1} of ${s.subCount}).`;
  } else {
    const prevMain = c.strokes.slice(0, i).reverse().find(x => x.level !== 'grace');
    const hasGrace = c.strokes.some(x => x.sourceId === s.sourceId && x.level === 'grace');
    if (hasGrace) t += `${s.level === 'accent' ? 'Accented main' : 'Main'} note of the ${c.strokes.find(x => x.sourceId === s.sourceId && x.level === 'grace')?.graceKind}, played from ${s.level === 'accent' ? 'high' : 'a normal height'}. `;
    else t += s.level === 'accent' ? 'Accent: a loud stroke from high. ' : 'Tap: a quiet stroke from low. ';
    if (s.run === 2) t += s.runPos === 0 ? 'First stroke of a double (the next stroke is the same hand).' : 'Second stroke of a double: let the stick rebound.';
    else if (s.run === 3) t += `Stroke ${s.runPos + 1} of a triple with the same hand.`;
    else if (prevMain && prevMain.hand !== s.hand) t += 'Single stroke: the hands alternate here.';
  }
  const cnt = counts[s.id];
  if (cnt) t += ` Count “${cnt}”.`;
  return t.replace(/\s+/g, ' ').trim();
}

/** "What the shorthand means" note under the strip, specific to the phrase. */
export function shorthandNote(/** @type {CompiledPhrase} */ c) {
  const ev = c.written.events.filter(e => !e.rest);
  const parts = [];
  const rolls = ev.filter(e => e.technique === 'roll');
  if (rolls.length) {
    const r0 = rolls[0], n0 = c.strokes.filter(s => s.sourceId === r0.id).length;
    parts.push(`Slashes are shorthand: a note with ${rollSlashes(r0)} slash${rollSlashes(r0) === 1 ? '' : 'es'} is filled with ${r0.rollValue === 32 ? '32nd' : '16th'}-note doubles, so the first slashed note alone is ${n0} strokes. The strip spells out every stroke: ${c.written.events.length} written notes become ${c.strokes.length} strokes.`);
  }
  if (ev.some(e => e.technique === 'buzz')) parts.push('The “z” note is written as one sustained buzz; Rums plays it as alternating buzz strokes on a 16th-note pulse (one box per hand stroke). The number of bounces in each buzz varies.');
  if (ev.some(e => e.grace)) parts.push('Small letters are grace notes: quiet strokes from the other hand just before a main note. They take no time of their own.');
  if (!parts.length) parts.push('One box per stroke. The bar under each letter shows stick height: tall for accents, short for taps.');
  return parts.join(' ');
}
