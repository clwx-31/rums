import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIBRARY, LIBRARY_ERRORS, BY_ID, FAMILIES, START_HERE, search } from '../../site/js/data/library.js';
import { stickingText, mainStrokes, compile } from '../../site/js/music/compile.js';
import { rollSlashes, mirrorPhrase } from '../../site/js/music/pattern.js';
import { PAS, NAMES, q } from '../fixtures/pas.mjs';

test('library has no validation errors', () => {
  assert.deepEqual(LIBRARY_ERRORS, []);
});

test('exactly 40 distinct entries numbered 1-40 with PAS names and family counts 15/4/11/10', () => {
  assert.equal(LIBRARY.length, 40);
  assert.deepEqual(LIBRARY.map(r => r.n), Array.from({ length: 40 }, (_, i) => i + 1));
  assert.equal(new Set(LIBRARY.map(r => r.id)).size, 40);
  const order = [...NAMES.rolls, ...NAMES.diddles, ...NAMES.flams, ...NAMES.drags];
  assert.deepEqual(LIBRARY.map(r => r.name), order);
  const counts = Object.fromEntries(FAMILIES.map(f => [f.id, LIBRARY.filter(r => r.family === f.id).length]));
  assert.deepEqual(counts, { rolls: 15, diddles: 4, flams: 11, drags: 10 });
  for (const [fam, names] of Object.entries(NAMES)) for (const n of names) assert.equal(LIBRARY.find(r => r.name === n).family, fam, n);
});

test('every entry has its own pattern (no shared generic phrase)', () => {
  const sigs = LIBRARY.map(r => r.pattern);
  assert.equal(new Set(sigs).size, 40);
  // Identical letters can hide different rhythms (Single Stroke Four vs Multiple Bounce Roll),
  // so the musical identity is sticking + timing + technique.
  const sig = r => r.compiled('R').strokes.map(s => `${s.hand}${s.level[0]}${s.technique[0]}@${s.tick}`).join(' ') + '|' + r.phrase.length;
  assert.equal(new Set(LIBRARY.map(sig)).size, 40);
  assert.equal(stickingText(BY_ID.get('single-stroke-four').compiled('R').strokes), stickingText(BY_ID.get('multiple-bounce-roll').compiled('R').strokes));
});

for (const r of LIBRARY) {
  const fx = PAS[r.n];
  test(`#${r.n} ${r.name} matches the independent PAS transcription`, () => {
    const c = r.compiled('R');
    assert.equal(stickingText(c.strokes, { sep: ' ' }), fx.sticking, 'sticking, accents and grace order');
    assert.equal(r.phrase.length, q(String(fx.length)), 'phrase length');
    assert.equal(r.meter, fx.meter, 'meter');
    assert.deepEqual(mainStrokes(c.strokes).map(s => s.tick), fx.onsets.map(q), 'main-stroke onsets');
    // Grace notes come immediately before their main note, from the other hand, sharing its tick.
    c.strokes.forEach((s, i) => {
      if (s.level !== 'grace') return;
      const main = c.strokes.slice(i + 1).find(x => x.level !== 'grace');
      assert.ok(main && main.sourceId === s.sourceId && main.tick === s.tick && main.hand !== s.hand, `grace ${s.id}`);
    });
    if (fx.buzz) assert.ok(mainStrokes(c.strokes).every(s => s.technique === 'buzz'), 'buzz strokes');
    const w = fx.written || {};
    const ev = r.phrase.events;
    if (w.ties != null) assert.equal(ev.filter(e => e.tie).length, w.ties, 'ties');
    if (w.rests != null) assert.equal(ev.filter(e => e.rest).length, w.rests, 'rests');
    if (w.tuplets != null) assert.equal(r.phrase.tuplets.length, w.tuplets, 'tuplets');
    if (w.notes != null) assert.equal(ev.length, w.notes, 'written notes');
    if (w.slashes) assert.deepEqual(ev.filter(e => e.technique === 'roll').map(rollSlashes), w.slashes, 'roll slashes');
    if (w.buzzNotes != null) assert.equal(ev.filter(e => e.technique === 'buzz').length, w.buzzNotes, 'buzz notes');
    if (w.rollCounts) {
      assert.ok(r.rollCount, 'stroke count printed');
      const perGroup = r.phrase.groups.map(g => c.strokes.filter(s => s.group === g.index).length);
      assert.deepEqual(perGroup, w.rollCounts, 'physical strokes per numbered roll');
    }
  });
}

test('numbered rolls have the stroke count their name says (six and ten included)', () => {
  const want = { 'five-stroke-roll': 5, 'six-stroke-roll': 6, 'seven-stroke-roll': 7, 'nine-stroke-roll': 9, 'ten-stroke-roll': 10, 'eleven-stroke-roll': 11, 'thirteen-stroke-roll': 13, 'fifteen-stroke-roll': 15, 'seventeen-stroke-roll': 17 };
  for (const [id, n] of Object.entries(want)) {
    const r = BY_ID.get(id), c = r.compiled('R');
    for (const g of r.phrase.groups) {
      const st = c.strokes.filter(s => s.group === g.index);
      assert.equal(st.length, n, id);
      // Ends on single strokes: the release is never the first half of a double.
      const last = st[st.length - 1];
      assert.equal(last.level, 'accent', `${id} ends on an accent`);
      assert.equal(last.technique, 'stroke', `${id} release is a single`);
    }
  }
  // Ten stroke ends with two accented singles on different hands.
  const ten = BY_ID.get('ten-stroke-roll').compiled('R').strokes.filter(s => s.group === 0);
  assert.deepEqual(ten.slice(-2).map(s => s.hand + s.level), ['Raccent', 'Laccent']);
  // Six stroke: accented singles at both ends.
  const six = BY_ID.get('six-stroke-roll').compiled('R').strokes.filter(s => s.group === 0);
  assert.deepEqual([six[0].level, six[5].level, six[0].technique, six[5].technique], ['accent', 'accent', 'stroke', 'stroke']);
});

test('multiple bounce roll is a buzz, not a double-stroke roll', () => {
  const r = BY_ID.get('multiple-bounce-roll');
  const st = r.compiled('R').strokes;
  assert.ok(st.every(s => s.technique === 'buzz'));
  // Alternating hands, one buzz stroke per hand motion (no doubles).
  for (let i = 1; i < st.length; i++) assert.notEqual(st[i].hand, st[i - 1].hand);
  assert.equal(r.phrase.events.length, 1);
  assert.equal(r.phrase.events[0].value, 2);
});

test('left lead swaps every hand, grace hands included, and is reversible', () => {
  const flip = s => s.replace(/[RLrl]/g, c => ({ R: 'L', L: 'R', r: 'l', l: 'r' })[c]);
  for (const r of LIBRARY) {
    const R = r.compiled('R').strokes, L = r.compiled('L').strokes;
    assert.equal(stickingText(L), flip(stickingText(R)), r.name);
    assert.deepEqual(L.map(s => [s.tick, s.level, s.technique, s.graceRank]), R.map(s => [s.tick, s.level, s.technique, s.graceRank]), `${r.name}: rhythm and accents unchanged`);
    assert.deepEqual(compile(mirrorPhrase(mirrorPhrase(r.phrase)), 'R').strokes, R, `${r.name}: mirroring twice restores the phrase`);
  }
});

test('rests consume time and grace notes do not', () => {
  const ten = BY_ID.get('ten-stroke-roll');
  const rest = ten.phrase.events.find(e => e.rest);
  assert.equal(rest.dur, 480);
  assert.equal(ten.phrase.length, 4 * 960);
  for (const r of LIBRARY) {
    const total = r.phrase.events.reduce((s, e) => s + e.dur, 0);
    assert.equal(total, r.phrase.length, `${r.name}: written durations sum to the phrase`);
    const graces = r.compiled('R').strokes.filter(s => s.level === 'grace');
    for (const g of graces) assert.ok(r.phrase.events.find(e => e.id === g.sourceId && e.onset === g.tick), `${r.name}: grace maps to its main note`);
  }
});

test('physical strokes map back to written notes', () => {
  for (const r of LIBRARY) {
    const c = r.compiled('R');
    for (const s of c.strokes) {
      const ev = c.written.events.find(e => e.id === s.sourceId);
      assert.ok(ev && !ev.rest, `${r.name} ${s.id}`);
      assert.ok(s.tick >= ev.onset && s.tick < ev.onset + ev.dur, `${r.name} ${s.id} inside its note`);
    }
    for (const ev of c.written.events) if (!ev.rest) assert.ok(c.strokes.some(s => s.sourceId === ev.id), `${r.name} ${ev.id} has a stroke`);
  }
});

test('compound-meter rudiments are the ones PAS groups in sixes or threes', () => {
  const compound = LIBRARY.filter(r => r.meterInfo.compound).map(r => r.n);
  assert.deepEqual(compound, [17, 19, 21, 26, 30, 33, 36, 39]);
  for (const n of compound) assert.equal(LIBRARY[n - 1].meterInfo.beatTicks, 1440);
});

test('teaching content is specific to each rudiment', () => {
  for (const k of ['summary', 'skill', 'hands', 'notes', 'verify', 'count']) assert.equal(new Set(LIBRARY.map(r => r[k])).size, 40, k);
  assert.equal(new Set(LIBRARY.map(r => r.mistakes.join())).size, 40);
  assert.equal(new Set(LIBRARY.map(r => r.drill.join())).size, 40);
  assert.equal(new Set(LIBRARY.map(r => r.order)).size, 40);
  const sh = START_HERE.map(s => s.ref);
  assert.deepEqual(sh.slice(0, 6), ['basics:stroke', 'single-stroke-roll', 'double-stroke-open-roll', 'single-paradiddle', 'flam', 'drag']);
});

test('search finds names, numbers and aliases', () => {
  const top = q => search(LIBRARY, q).map(r => r.id);
  assert.equal(top('7 Stroke Roll')[0], 'seven-stroke-roll');
  assert.equal(top('seven stroke roll')[0], 'seven-stroke-roll');
  assert.equal(top('Flammed Mill')[0], 'single-flammed-mill');
  assert.deepEqual(top('Ratamacue').sort(), ['double-ratamacue', 'single-ratamacue', 'triple-ratamacue']);
  assert.equal(top('buzz roll')[0], 'multiple-bounce-roll');
  assert.equal(top('press roll')[0], 'multiple-bounce-roll');
  assert.equal(top('French roll')[0], 'triple-stroke-roll');
  assert.equal(top('long roll')[0], 'double-stroke-open-roll');
  assert.equal(top('Lesson 25')[0], 'lesson-25');
  assert.equal(top('lesson twenty-five')[0], 'lesson-25');
  assert.equal(top('17')[0], 'double-paradiddle', 'official number first');
  assert.ok(top('17').includes('seventeen-stroke-roll'), 'number in a name second');
  assert.equal(top('#34')[0], 'lesson-25');
  assert.equal(top('drag paradiddle #2')[0], 'drag-paradiddle-2');
  assert.equal(top('ruff')[0], 'drag');
  assert.equal(top('zzz').length, 0);
});
