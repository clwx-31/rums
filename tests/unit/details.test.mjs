import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TapTempo } from '../../site/js/engine/taptempo.js';
import { countLabels, countingSummary } from '../../site/js/music/counting.js';
import { renderNotation } from '../../site/js/music/notation.js';
import { meter } from '../../site/js/music/ticks.js';
import { LIBRARY, BY_ID } from '../../site/js/data/library.js';
import { mainStrokes } from '../../site/js/music/compile.js';

test('tap tempo averages, resets after a gap and rejects extremes', () => {
  const t = new TapTempo();
  assert.equal(t.tap(0).bpm, null);
  assert.equal(t.tap(500).bpm, null);
  assert.equal(t.tap(1000).bpm, 120);
  assert.equal(t.tap(1500).bpm, 120);
  // One sloppy tap is ignored rather than dragging the average.
  assert.equal(t.tap(2300).bpm, 120);
  // A long pause starts over.
  assert.equal(t.tap(9000).bpm, null);
  assert.equal(t.tap(9100).bpm, null);
  const r = t.tap(9200);
  assert.equal(r.bpm, null, 'taps implying 600 BPM are not applied');
  assert.match(r.msg, /outside 30–300/);
});

test('count syllables match the real subdivision', () => {
  const c = id => { const r = BY_ID.get(id); return countLabels(mainStrokes(r.compiled('R').strokes).map(s => s.tick), r.meterInfo).join(' '); };
  assert.equal(c('single-stroke-roll'), '1 ta e ta & ta a ta');
  assert.equal(c('single-paradiddle'), '1 e & a 2 e & a');
  assert.equal(c('single-stroke-four'), '1 la li & 2 la li &');
  assert.equal(c('single-stroke-seven'), '1 la li & la li 2');
  assert.equal(c('flam-accent'), '1 & a 2 & a');
  assert.equal(c('double-paradiddle'), '1 ta & ta a ta 2 ta & ta a ta');
  assert.equal(c('five-stroke-roll'), '1 ta e ta & 2 ta e ta &');
  assert.equal(c('double-ratamacue'), '1 & la li a 2 & la li a');
  assert.equal(c('flam'), '1 2');
  assert.match(countingSummary([0, 160, 320, 480], meter('2/4'), 960).how, /1 la li & la li/);
  assert.match(countingSummary([0, 480, 960], meter('6/8'), 1440).how, /dotted|three eighth/);
});

test('notation renders every note, grace and marking without NaN', () => {
  for (const r of LIBRARY) {
    const c = r.compiled('R');
    const n = renderNotation(c.written, { barTicks: r.meterInfo.barTicks, rollCount: !!r.rollCount });
    assert.ok(!/NaN|undefined/.test(n.svg), r.name);
    assert.equal((n.svg.match(/data-ev="/g) || []).length, c.written.events.length, `${r.name} note glyphs`);
    assert.equal((n.svg.match(/data-glyph="/g) || []).length, c.strokes.filter(s => s.level === 'grace').length, `${r.name} grace glyphs`);
    assert.equal((n.svg.match(/class="ac"/g) || []).length, c.written.events.filter(e => e.accent).length, `${r.name} accents`);
    assert.equal((n.svg.match(/class="tn"/g) || []).length, c.written.tuplets.length, `${r.name} tuplet numbers`);
    assert.equal((n.svg.match(/class="zz"/g) || []).length, c.written.events.filter(e => e.technique === 'buzz').length, `${r.name} buzz marks`);
    if (r.rollCount) assert.equal((n.svg.match(/class="rcn"/g) || []).length, r.phrase.groups.length, `${r.name} stroke counts`);
    // Repeat signs at both ends.
    assert.equal((n.svg.match(/class="bar thick"/g) || []).length, 2, `${r.name} repeat signs`);
  }
  const six = BY_ID.get('six-stroke-roll');
  assert.match(renderNotation(six.phrase, { barTicks: 1920, rollCount: true }).svg, />6<\/text>/);
});

test('docs/content-verification.md is up to date with the data', async () => {
  const { verificationDoc } = await import('../../scripts/verification-doc.mjs');
  const { readFileSync } = await import('node:fs');
  const onDisk = readFileSync(new URL('../../docs/content-verification.md', import.meta.url), 'utf8');
  assert.equal(onDisk, verificationDoc(), 'run npm run docs');
});

test('Everlong intro: structure checked against the transcriptions', async () => {
  const { BY_PIECE, pieceTrack } = await import('../../site/js/data/pieces.js');
  const p = BY_PIECE.get('everlong-intro');
  assert.equal(p.recordBpm, 158);
  assert.equal(p.meter, '4/4');
  const { track, sectionBars } = pieceTrack(p);
  assert.deepEqual(sectionBars, [{ start: 0, end: 7 }, { start: 7, end: 11 }, { start: 11, end: 13 }, { start: 13, end: 14 }, { start: 14, end: 15 }]);
  assert.equal(track.length, 15 * 3840);
  const at = (bar, slot) => bar * 3840 + slot * 240;
  const ev = v => track.events.filter(e => e.voice === v);
  // Bars 1-7: nothing at all.
  assert.ok(track.events.every(e => e.tick >= at(7, 0)));
  // Hi-hat 16ths in bars 8-13 (16 per bar) and bar 14 up to "4 e" (14 notes).
  assert.equal(ev('hh').length, 6 * 16 + 14);
  assert.ok(!ev('hh').some(e => e.tick === at(13, 14) || e.tick === at(13, 15)), 'hi-hat stops for the pickup');
  // Accents on beats 2 and 4 in bars 8-11 only, all on the right hand.
  const acc = ev('hh').filter(e => e.level === 'accent');
  assert.deepEqual(acc.map(e => e.tick), [7, 8, 9, 10].flatMap(b => [at(b, 4), at(b, 12)]));
  assert.ok(acc.every(e => e.hand === 'R'));
  // Alternating hands on the hi-hat.
  assert.ok(ev('hh').every(e => e.hand === ((e.tick / 240) % 2 === 0 ? 'R' : 'L')));
  // Gets louder through bars 8-11.
  const v8 = ev('hh').find(e => e.tick === at(7, 0)).vel, v11 = ev('hh').find(e => e.tick === at(10, 15)).vel;
  assert.ok(v8 < 0.4 && v11 === 1);
  // Kick on 2 and 4 in bars 12-14, then with the crash on the landing.
  assert.deepEqual(ev('k').map(e => e.tick), [11, 12, 13].flatMap(b => [at(b, 4), at(b, 12)]).concat([at(14, 0)]));
  // Snare pickup: "4 &" right, "4 a" left.
  assert.deepEqual(ev('sn').map(e => [e.tick, e.hand]), [[at(13, 14), 'R'], [at(13, 15), 'L']]);
  assert.deepEqual(ev('cr').map(e => [e.tick, e.hand]), [[at(14, 0), 'R']]);
});
