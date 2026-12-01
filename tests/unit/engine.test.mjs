import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Plan, programBpm, programLength, validateProgram } from '../../site/js/engine/plan.js';
import { Transport, TempoMap, graceSpacing, GRACE, MAX_GRACE_LEAD } from '../../site/js/engine/transport.js';
import { rudimentTrack, explodedTrack } from '../../site/js/engine/tracks.js';
import { meter } from '../../site/js/music/ticks.js';
import { BY_ID, LIBRARY } from '../../site/js/data/library.js';

/** Fake clock + sink. Wake-ups are jittered to mimic a real timer. */
function rig(opts = {}) {
  const clock = { t: 10, now() { return this.t; } };
  const scheduled = [], cancelled = [], begun = [];
  let timers = 0, live = 0;
  const sink = {
    begin: id => begun.push(id),
    schedule: (id, e) => scheduled.push({ ...e, at: clock.t }),
    cancel: id => cancelled.push({ id, at: clock.t }),
  };
  const tr = new Transport({
    clock, sink, lookahead: opts.lookahead ?? 0.12,
    setTimer: () => { timers++; live++; return timers; }, clearTimer: () => { live--; },
  });
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  function advance(seconds, step = 0.025) {
    const end = clock.t + seconds;
    while (clock.t < end) { clock.t += step * (0.6 + 0.8 * rand()); tr.pump(); }
  }
  return { clock, tr, scheduled, cancelled, begun, advance, timers: () => ({ timers, live }) };
}
const click = (o = {}) => ({ on: true, sub: 1, beats: ['accent', 'normal', 'normal', 'normal', 'normal', 'normal'], subs: [], ...o });
const notesOf = s => s.filter(e => e.type === 'note');
const clicksOf = s => s.filter(e => e.type === 'click' && !e.countIn);

test('60 BPM quarter beats are 1 s apart, 120 BPM 0.5 s', () => {
  for (const [bpm, gap] of [[60, 1], [120, 0.5]]) {
    const { tr, scheduled, advance } = rig();
    tr.start(new Plan({ meter: meter('4/4'), track: null, click: click() }), bpm);
    advance(5);
    const c = clicksOf(scheduled);
    assert.ok(c.length >= 4);
    for (let i = 1; i < c.length; i++) assert.ok(Math.abs(c[i].t - c[i - 1].t - gap) < 1e-9, `${bpm}: ${c[i].t - c[i - 1].t}`);
    // Beat one accented, others normal.
    assert.equal(c[0].clickLevel, 'accent');
    assert.deepEqual(c.slice(1, 4).map(x => x.clickLevel), ['normal', 'normal', 'normal']);
  }
});

test('subdivision clicks land on independently computed timestamps', () => {
  const { tr, scheduled, advance } = rig();
  tr.start(new Plan({ meter: meter('2/4'), track: null, click: click({ sub: 4 }) }), 90);
  advance(3);
  const c = clicksOf(scheduled);
  const t0 = c[0].t;
  c.forEach((e, i) => assert.ok(Math.abs(e.t - (t0 + i * (60 / 90) / 4)) < 1e-9, `16th ${i}`));
  assert.deepEqual(c.slice(0, 5).map(x => x.clickLevel), ['accent', 'sub', 'sub', 'sub', 'normal']);
  const { tr: t3, scheduled: s3, advance: a3 } = rig();
  t3.start(new Plan({ meter: meter('4/4'), track: null, click: click({ sub: 3 }) }), 60);
  a3(2.5);
  const c3 = clicksOf(s3);
  c3.forEach((e, i) => assert.ok(Math.abs(e.t - (c3[0].t + i / 3)) < 1e-9, `triplet ${i}`));
});

test('compound meter: dotted-quarter BPM, not quarter BPM', () => {
  const m = meter('6/8');
  assert.equal(m.beatUnit, 'dotted-quarter');
  assert.equal(m.beatsPerBar, 2);
  const { tr, scheduled, advance } = rig();
  tr.start(new Plan({ meter: m, track: null, click: click({ sub: 3 }) }), 60);
  advance(4);
  const c = clicksOf(scheduled);
  // ♩. = 60: each dotted quarter lasts 1 s, each eighth 1/3 s; a bar is 2 s.
  c.forEach((e, i) => assert.ok(Math.abs(e.t - (c[0].t + i / 3)) < 1e-9));
  const beats = c.filter(x => x.slot === 0);
  assert.ok(Math.abs(beats[1].t - beats[0].t - 1) < 1e-9);
  assert.equal(beats[0].clickLevel, 'accent');
  // The same 6/8 counted in eighths at ♪ = 180 gives identical eighth-note times.
  const m8 = meter('6/8', 'eighth');
  assert.equal(m8.beatTicks, 480);
  const { tr: t2, scheduled: s2, advance: a2 } = rig();
  t2.start(new Plan({ meter: m8, track: null, click: click({ beats: ['accent', 'normal', 'normal', 'accent', 'normal', 'normal'] }) }), 180);
  a2(4);
  const c2 = clicksOf(s2);
  c2.forEach((e, i) => assert.ok(Math.abs(e.t - (c2[0].t + i / 3)) < 1e-9));
  assert.deepEqual(c2.slice(0, 6).map(x => x.clickLevel), ['accent', 'normal', 'normal', 'accent', 'normal', 'normal']);
});

test('every rudiment: exact times across the tempo range and many loops, no drift, no missing graces', () => {
  for (const r of LIBRARY) {
    const c = r.compiled('R');
    const track = rudimentTrack(c);
    for (const bpm of [30, r.bpm, 300]) {
      const { tr, scheduled, advance } = rig();
      const plan = new Plan({ meter: r.meterInfo, track, click: click(), countInBars: 1 });
      tr.start(plan, bpm);
      const spt = 60 / (bpm * r.meterInfo.beatTicks);
      const cycleSec = track.length * spt;
      const loops = Math.max(3, Math.min(60, Math.ceil(12 / cycleSec)));
      advance(r.meterInfo.barTicks * spt + loops * cycleSec);
      const notes = notesOf(scheduled);
      const t0 = notes.find(e => e.u === 0).t;
      const perCycle = track.events.length;
      const fullCycles = Math.floor(notes.length / perCycle) - 1;
      assert.ok(fullCycles >= 2, `${r.name} @${bpm}: ${fullCycles} cycles`);
      for (const e of notes) {
        // Main-note time is an exact function of musical position: no accumulated drift.
        assert.ok(Math.abs(e.t - (t0 + e.u * spt)) < 1e-6, `${r.name} @${bpm} u=${e.u}`);
        assert.ok(e.attack <= e.t && e.t - e.attack <= MAX_GRACE_LEAD + 1e-12, `${r.name} grace lead`);
        assert.ok(e.attack >= e.at - 1e-9, `${r.name} @${bpm}: note scheduled in the past (u=${e.u})`);
      }
      // Each pass has the same notes (graces included) at the same offsets.
      for (let k = 0; k < fullCycles; k++) {
        const pass = notes.filter(e => e.cycle === k);
        assert.equal(pass.length, perCycle, `${r.name} @${bpm} pass ${k} complete`);
        assert.equal(pass.filter(e => e.ev.level === 'grace').length, c.strokes.filter(s => s.level === 'grace').length);
        if (k > 0) {
          const prev = notes.filter(e => e.cycle === 0);
          pass.forEach((e, i) => assert.ok(Math.abs((e.attack - e.t) - (prev[i].attack - prev[i].t)) < 1e-9, `${r.name} grace placement repeats`));
        }
      }
      // Attack order never reverses (graces stay after the previous stroke).
      const sorted = [...notes].sort((a, b) => a.u - b.u || (b.ev.graceRank || 0) - (a.ev.graceRank || 0));
      for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i].attack > sorted[i - 1].attack - 1e-12, `${r.name} @${bpm} order at ${i}`);
      // No doubled clicks.
      const cu = clicksOf(scheduled).map(e => e.u);
      assert.equal(new Set(cu).size, cu.length, `${r.name} doubled click`);
    }
  }
});

test('grace spacing is a bounded ornament, not a measured rhythm', () => {
  assert.equal(graceSpacing('flam', 1, 1), GRACE.flam);
  assert.equal(graceSpacing('drag', 1, 2), GRACE.drag);
  // Close neighbours shrink the spacing so order never reverses.
  assert.ok(graceSpacing('flam', 0.04, 1) <= 0.4 * 0.04 + 1e-12);
  assert.ok(2 * graceSpacing('drag', 0.05, 2) < 0.05);
  // Spacing does not grow with slow tempos.
  const r = BY_ID.get('flam'), track = rudimentTrack(r.compiled('R'));
  for (const bpm of [30, 60, 120]) {
    const { tr, scheduled, advance } = rig();
    tr.start(new Plan({ meter: r.meterInfo, track, click: click() }), bpm);
    advance(5);
    const g = notesOf(scheduled).find(e => e.ev.level === 'grace');
    assert.ok(Math.abs((g.t - g.attack) - GRACE.flam) < 1e-9, `flam lead at ${bpm}`);
  }
});

test('grace notes before the first beat get pre-roll and are never late', () => {
  for (const id of ['flam', 'drag', 'triple-ratamacue', 'single-ratamacue']) {
    const r = BY_ID.get(id);
    for (const countInBars of [0, 1, 2]) {
      const { tr, scheduled, advance, clock } = rig();
      const start = clock.t;
      tr.start(new Plan({ meter: r.meterInfo, track: rudimentTrack(r.compiled('L')), click: click(), countInBars }), 300);
      advance(2);
      const first = notesOf(scheduled)[0];
      assert.equal(first.ev.level, 'grace');
      assert.ok(first.attack > start, `${id}: grace in the future`);
      assert.ok(first.attack >= first.at, `${id}: grace committed before its attack`);
      // Count-in length is metrical: N bars at the starting tempo.
      const ci = scheduled.filter(e => e.countIn);
      assert.equal(ci.length, countInBars * r.meterInfo.beatsPerBar);
      if (ci.length) assert.ok(Math.abs(notesOf(scheduled).find(e => e.ev.level !== 'grace').t - ci[0].t - countInBars * r.meterInfo.barTicks * 60 / (300 * r.meterInfo.beatTicks)) < 1e-9);
    }
  }
});

test('rests consume time: the loop length follows metrical time, not the number of strokes', () => {
  const r = BY_ID.get('ten-stroke-roll'), track = rudimentTrack(r.compiled('R'));
  const { tr, scheduled, advance } = rig();
  tr.start(new Plan({ meter: r.meterInfo, track, click: click() }), 60);
  advance(10);
  const firsts = notesOf(scheduled).filter(e => e.ev.stroke.index === 0);
  assert.ok(Math.abs(firsts[1].t - firsts[0].t - 4) < 1e-9, 'four beats per pass at 60 BPM');
});

test('a phrase that crosses bar lines keeps bar accents on metrical bars', () => {
  const r = BY_ID.get('seventeen-stroke-roll'); // six beats in 3/4
  const { tr, scheduled, advance } = rig();
  tr.start(new Plan({ meter: r.meterInfo, track: rudimentTrack(r.compiled('R')), click: click() }), 120);
  advance(8);
  const acc = clicksOf(scheduled).filter(e => e.clickLevel === 'accent').map(e => e.u);
  for (let i = 1; i < acc.length; i++) assert.equal(acc[i] - acc[i - 1], 2880);
});

test('stop cancels queued notes and leaves nothing scheduled afterwards', () => {
  const r = BY_ID.get('flam-tap');
  const { tr, scheduled, cancelled, advance, timers } = rig();
  tr.start(new Plan({ meter: r.meterInfo, track: rudimentTrack(r.compiled('R')), click: click() }), 100);
  advance(1.0);
  const before = scheduled.length;
  const queuedFuture = scheduled.filter(e => e.attack > tr.clock.now()).length;
  assert.ok(queuedFuture > 0, 'some notes were queued ahead');
  tr.stop();
  assert.equal(cancelled.length, 1, 'sink cancel called for the run');
  advance(2);
  assert.equal(scheduled.length, before, 'no notes scheduled after stop');
  assert.equal(timers().live, 0, 'timer cleared');
  assert.equal(tr.playing, false);
});

test('rapid play/stop never leaves duplicate schedulers', () => {
  const r = BY_ID.get('single-paradiddle');
  const { tr, advance, timers, cancelled } = rig();
  for (let i = 0; i < 25; i++) {
    tr.start(new Plan({ meter: r.meterInfo, track: rudimentTrack(r.compiled('R')), click: click() }), 80);
    advance(0.03);
    if (i % 3) tr.stop();
  }
  assert.ok(timers().live <= 1, `live timers ${timers().live}`);
  tr.stop();
  assert.equal(timers().live, 0);
  assert.equal(cancelled.length, 25);
});

test('pause resumes from the start of the group that was playing', () => {
  const r = BY_ID.get('five-stroke-roll');
  const { tr, advance } = rig();
  const plan = new Plan({ meter: r.meterInfo, track: rudimentTrack(r.compiled('R')), click: click() });
  tr.start(plan, 60);
  advance(0.2 + 1.4); // into the second group (second beat)
  const res = tr.pause();
  assert.equal(res.resumeAt, 960, 'start of group 2, not mid-roll');
  assert.equal(tr.playing, false);
  // Resuming starts exactly at that group with its first stroke on the downbeat of the plan.
  const { tr: t2, scheduled: s2, advance: a2 } = rig();
  t2.start(new Plan({ meter: r.meterInfo, track: rudimentTrack(r.compiled('R')), click: click(), startAt: res.resumeAt }), 60);
  a2(1);
  const n = notesOf(s2);
  assert.equal(n[0].pos, 960);
  assert.equal(n[0].ev.stroke.hand, 'L');
  assert.equal(n[0].u, 0);
  // Clicks keep the phrase's beat grid when resuming.
  const firstClick = clicksOf(s2)[0];
  assert.equal((firstClick.u + 960) % 960, 0);
});

test('manual tempo change starts on the next beat after committed notes; no overlap', () => {
  const r = BY_ID.get('single-stroke-roll');
  const { tr, scheduled, advance } = rig();
  tr.start(new Plan({ meter: r.meterInfo, track: rudimentTrack(r.compiled('R')), click: click() }), 60);
  advance(1.37);
  const committedBefore = Math.max(...scheduled.map(e => e.u));
  const at = tr.setTempo(150);
  assert.ok(at > committedBefore && at % 960 === 0, 'boundary is a beat after committed events');
  advance(3);
  const notes = notesOf(scheduled);
  assert.equal(new Set(notes.map(e => e.u)).size, notes.length, 'each position scheduled once');
  for (const e of notes) {
    const expectSpt = e.u < at ? 60 / (60 * 960) : 60 / (150 * 960);
    assert.ok(Math.abs(e.spt - expectSpt) < 1e-15, `tempo at u=${e.u}`);
  }
  for (let i = 1; i < notes.length; i++) assert.ok(notes[i].t > notes[i - 1].t, 'monotonic');
  // Many slider moves in a row: only the last applies, still one event per position.
  for (const b of [70, 90, 110, 95]) { tr.setTempo(b); advance(0.05); }
  advance(2);
  const all = notesOf(scheduled);
  assert.equal(new Set(all.map(e => e.u)).size, all.length);
});

test('tempo ramp changes only at unit boundaries and holds at the target', () => {
  const r = BY_ID.get('single-paradiddle'); // 2 beats = one 2/4 bar
  const program = { kind: 'ramp', start: 60, target: 72, step: 4, every: 2, unit: 'bars' };
  const { tr, scheduled, advance } = rig();
  tr.start(new Plan({ meter: r.meterInfo, track: rudimentTrack(r.compiled('R')), click: click(), program, countInBars: 1 }), 999);
  advance(20);
  const notes = notesOf(scheduled);
  for (const e of notes) {
    const bar = Math.floor(e.u / 1920);
    const want = Math.min(60 + 4 * Math.floor(bar / 2), 72);
    assert.equal(e.bpm, want, `bar ${bar}`);
  }
  assert.ok(notes.some(e => e.bpm === 72));
  assert.equal(tr.setTempo(100), null, 'manual tempo is locked while a trainer runs');
  const ci = scheduled.filter(e => e.countIn);
  assert.ok(ci.every(e => e.bpm === 60), 'count-in at the starting tempo');
});

test('ramp by phrase cycles uses whole cycles', () => {
  const r = BY_ID.get('triple-ratamacue'); // 4 beats in 4/4
  const program = { kind: 'ramp', start: 50, target: 80, step: 10, every: 1, unit: 'cycles' };
  const { tr, scheduled, advance } = rig();
  tr.start(new Plan({ meter: r.meterInfo, track: rudimentTrack(r.compiled('R')), click: click(), program }), 50);
  advance(20);
  for (const e of notesOf(scheduled)) assert.equal(e.bpm, Math.min(50 + 10 * e.cycle, 80), `cycle ${e.cycle}`);
});

test('open-close-open climbs to the peak, returns, and ends on a boundary', () => {
  const p = { kind: 'oco', start: 60, target: 80, step: 10, every: 1, unit: 'cycles' };
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(n => programBpm(p, n)), [60, 70, 80, 70, 60, null]);
  assert.equal(programLength(p), 5);
  const odd = { kind: 'oco', start: 60, target: 75, step: 10, every: 1, unit: 'bars' };
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(n => programBpm(odd, n)), [60, 70, 75, 65, 60, null]);
  const r = BY_ID.get('five-stroke-roll');
  const { tr, scheduled, advance } = rig();
  tr.start(new Plan({ meter: r.meterInfo, track: rudimentTrack(r.compiled('R')), click: click(), program: p }), 60);
  advance(30);
  const notes = notesOf(scheduled);
  assert.deepEqual([...new Set(notes.map(e => e.cycle))], [0, 1, 2, 3, 4]);
  for (const e of notes) assert.equal(e.bpm, programBpm(p, e.cycle));
  assert.equal(tr.playing, false, 'finished by itself');
  assert.deepEqual(validateProgram({ kind: 'oco', start: 80, target: 60, step: 5, every: 1, unit: 'bars' }), { target: 'The upper tempo must be faster than the starting tempo.' });
  assert.ok(validateProgram({ kind: 'ramp', start: 20, target: 400, step: 0, every: 0, unit: 'bars' }).start);
});

test('gap click: silent bars keep the clock and the phrase phase', () => {
  const r = BY_ID.get('single-paradiddle');
  const plan = new Plan({ meter: r.meterInfo, track: rudimentTrack(r.compiled('R')), click: click(), gap: { audible: 2, silent: 1, muteDemo: true } });
  const { tr, scheduled, advance } = rig();
  tr.start(plan, 120);
  advance(8);
  const clicks = clicksOf(scheduled);
  for (const e of clicks) assert.equal(!!e.silent, Math.floor(e.u / 1920) % 3 === 2, `bar ${Math.floor(e.u / 1920)}`);
  // Times are unaffected by silence: still exactly one beat apart.
  for (let i = 1; i < clicks.length; i++) assert.ok(Math.abs(clicks[i].t - clicks[i - 1].t - 0.5) < 1e-9);
  const notes = notesOf(scheduled);
  assert.ok(notes.some(e => e.silent) && notes.some(e => !e.silent));
  assert.ok(notes.every(e => Math.abs(e.t - (notes[0].t + e.u * (60 / (120 * 960)))) < 1e-9));
});

test('segment loops keep groups intact and report their duration', () => {
  const r = BY_ID.get('drag-paradiddle-2');
  const c = r.compiled('R'), track = rudimentTrack(c);
  const g = r.phrase.groups[1];
  const plan = new Plan({ meter: r.meterInfo, track, click: click(), loopStart: g.start, loopEnd: g.end });
  const { tr, scheduled, advance } = rig();
  tr.start(plan, 90);
  advance(6);
  const notes = notesOf(scheduled);
  assert.ok(notes.every(e => e.pos >= g.start && e.pos < g.end));
  const pass0 = notes.filter(e => e.cycle === 0).map(e => e.ev.stroke.id);
  assert.deepEqual(pass0, c.strokes.filter(s => s.group === 1).map(s => s.id), 'grace notes of the first note included');
  const firsts = notes.filter(e => e.ev.stroke.id === pass0[0]);
  assert.ok(Math.abs(firsts[1].t - firsts[0].t - (g.end - g.start) * 60 / (90 * 960)) < 1e-9);
});

test('non-looping playback ends after one pass', () => {
  const r = BY_ID.get('flamacue');
  const { tr, scheduled, advance } = rig();
  tr.start(new Plan({ meter: r.meterInfo, track: rudimentTrack(r.compiled('R')), click: click(), loop: false }), 120);
  advance(4);
  assert.equal(notesOf(scheduled).length, r.compiled('R').strokes.length);
  assert.equal(tr.playing, false);
});

test('planned queue stays bounded during long runs', () => {
  const r = BY_ID.get('double-stroke-open-roll');
  const { tr, advance } = rig();
  tr.start(new Plan({ meter: r.meterInfo, track: rudimentTrack(r.compiled('R')), click: click({ sub: 4 }) }), 300);
  advance(120, 0.03);
  assert.ok(tr.stats.maxPlanned < 600, `max planned ${tr.stats.maxPlanned}`);
  assert.ok(tr.run.planned.length < 600);
});

test('exploded teaching track spreads grace notes into their own slots', () => {
  const r = BY_ID.get('drag');
  const ex = explodedTrack(r.compiled('R'));
  assert.equal(ex.exploded, true);
  assert.equal(ex.length, r.phrase.length + 4 * 240);
  assert.deepEqual(ex.events.map(e => [e.hand, e.level, e.tick]), [
    ['L', 'grace', 0], ['L', 'grace', 240], ['R', 'tap', 480],
    ['R', 'grace', 1440], ['R', 'grace', 1680], ['L', 'tap', 1920],
  ]);
  assert.ok(ex.events.every(e => e.graceRank === 0));
  assert.deepEqual(ex.groups, [{ start: 0, end: 1440 }, { start: 1440, end: 2880 }]);
});

test('tempo map conversion is exact and invertible', () => {
  const m = new TempoMap(-1920, 5, 60, 960);
  assert.equal(m.timeAt(0), 7);
  m.setFrom(960, 120);
  assert.equal(m.timeAt(960), 8);
  assert.equal(m.timeAt(1920), 8.5);
  assert.ok(Math.abs(m.uAt(8.25) - 1440) < 1e-9);
});

test('a run can end after a set number of passes (repetition goals)', () => {
  const r = BY_ID.get('flam-tap');
  const { tr, scheduled, advance } = rig();
  tr.start(new Plan({ meter: r.meterInfo, track: rudimentTrack(r.compiled('R')), click: click(), passes: 3, countInBars: 1 }), 120);
  advance(8);
  const notes = notesOf(scheduled);
  assert.equal(notes.length, 3 * r.compiled('R').strokes.length);
  assert.equal(tr.playing, false);
  // Swapping in a plan that ends sooner lets the current pass finish (loop switched off mid-run).
  const { tr: t2, scheduled: s2, advance: a2 } = rig();
  const mk = passes => new Plan({ meter: r.meterInfo, track: rudimentTrack(r.compiled('R')), click: click(), passes });
  t2.start(mk(Infinity), 120);
  a2(1.3); // inside pass 1 (each pass is 1 s at 120 BPM)
  t2.refresh(mk(2));
  a2(4);
  const n2 = notesOf(s2);
  assert.equal(Math.max(...n2.map(e => e.cycle)), 1);
  assert.equal(n2.length, 2 * r.compiled('R').strokes.length);
  assert.equal(t2.playing, false);
});

test('click ladder and muted beats', () => {
  const { tr, scheduled, advance } = rig();
  tr.start(new Plan({ meter: meter('4/4'), track: null, click: click({ ladder: true, beats: ['accent', 'mute', 'normal', 'normal'] }) }), 60);
  advance(17);
  const c = clicksOf(scheduled);
  const perBar = [0, 1, 2, 3].map(b => c.filter(e => e.bar === b).length);
  // Bar 1 quarters (beat 2 muted), bar 2 eighths, bar 3 sixteenths, bar 4 32nds.
  assert.deepEqual(perBar, [3, 7, 15, 31]);
  assert.ok(!c.some(e => e.beat === 1 && e.slot === 0));
});

test('a refreshed plan whose end has already passed still ends cleanly', () => {
  const r = BY_ID.get('flam-tap');
  const { tr, scheduled, advance } = rig();
  const mk = passes => new Plan({ meter: r.meterInfo, track: rudimentTrack(r.compiled('R')), click: click(), passes });
  tr.start(mk(Infinity), 120);
  advance(3.3); // in pass 3
  tr.refresh(mk(1));
  advance(3);
  assert.equal(tr.playing, false, 'run ended instead of continuing silently');
  const notes = notesOf(scheduled);
  assert.ok(Math.max(...notes.map(e => e.cycle)) <= 3);
});
