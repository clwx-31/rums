// Data, notation and timing checks for the rudiments section. Run: node tests/check.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const C = require('../site/rudiments-core.js');
const D = require('../site/rudiments-data.js');

let fails = 0, checks = 0;
function ok(cond, msg) { checks++; if (!cond) { fails++; console.error('FAIL', msg); } }

// Syntax of every browser script, including the inline one in index.html.
for (const f of ['site/rudiments-core.js', 'site/rudiments-data.js', 'site/rudiments-ui.js']) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); ok(true); }
  catch (e) { ok(false, `syntax ${f}: ${e.stderr}`); }
}
const html = readFileSync('site/index.html', 'utf8');
const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
ok(inline.length === 1, 'one inline script');
try { new Function(inline[0]); ok(true); } catch (e) { ok(false, 'inline script: ' + e.message); }

// The 40 names, in PAS order, as the request lists them.
const NAMES = {
  roll: ['Single Stroke Roll','Single Stroke Four','Single Stroke Seven','Multiple Bounce Roll','Triple Stroke Roll','Double Stroke Open Roll','Five Stroke Roll','Six Stroke Roll','Seven Stroke Roll','Nine Stroke Roll','Ten Stroke Roll','Eleven Stroke Roll','Thirteen Stroke Roll','Fifteen Stroke Roll','Seventeen Stroke Roll'],
  diddle: ['Single Paradiddle','Double Paradiddle','Triple Paradiddle','Single Paradiddle-Diddle'],
  flam: ['Flam','Flam Accent','Flam Tap','Flamacue','Flam Paradiddle','Single Flammed Mill','Flam Paradiddle-Diddle','Pataflafla','Swiss Army Triplet','Inverted Flam Tap','Flam Drag'],
  drag: ['Drag','Single Drag Tap','Double Drag Tap','Lesson 25','Single Dragadiddle','Drag Paradiddle #1','Drag Paradiddle #2','Single Ratamacue','Double Ratamacue','Triple Ratamacue'],
};
const order = [].concat(NAMES.roll, NAMES.diddle, NAMES.flam, NAMES.drag);
ok(D.list.length === 40, '40 rudiments');
D.list.forEach((r, i) => {
  ok(r.n === i + 1, `${r.name} numbered ${i + 1}`);
  ok(r.name === order[i], `name #${i + 1}: ${r.name} vs ${order[i]}`);
  ok(NAMES[r.fam] && NAMES[r.fam].includes(r.name), `${r.name} family ${r.fam}`);
});
ok(new Set(D.list.map(r => r.id)).size === 40, 'unique ids');
ok(D.list.every(r => /^[a-z0-9-]+$/.test(r.id)), 'ids are hash-safe');

// Independent transcription of the PAS sheet, right-hand lead:
// lowercase = grace note, > = accent, roll notes written out stroke by stroke.
const PAS = {
  1: ['RLRLRLRL', 1], 2: ['RLRLRLRL', 2], 3: ['RLRLRLR', 2], 4: ['RLRLRLRL', 2], 5: ['RRRLLLRRRLLL', 2],
  6: ['RRLLRRLL', 2], 7: ['RRLLR>LLRRL>', 2], 8: ['R>LLRRL>R>LLRRL>', 2], 9: ['RRLLRRL>RRLLRRL>', 2],
  10: ['RRLLRRLLR>LLRRLLRRL>', 4], 11: ['RRLLRRLLR>L>RRLLRRLLR>L>', 4], 12: ['RRLLRRLLRRL>RRLLRRLLRRL>', 4],
  13: ['RRLLRRLLRRLLR>LLRRLLRRLLRRL>', 4], 14: ['RRLLRRLLRRLLRRL>RRLLRRLLRRLLRRL>', 4],
  15: ['RRLLRRLLRRLLRRLLR>LLRRLLRRLLRRLLRRL>', 6],
  16: ['R>LRRL>RLL', 2], 17: ['R>LRLRRL>RLRLL', 3], 18: ['R>LRLRLRRL>RLRLRLL', 4], 19: ['R>LRRLLR>LRRLL', 3],
  20: ['lRrL', 2], 21: ['lR>LRrL>RL', 3], 22: ['lR>RrL>LlR>RrL>L', 2], 23: ['lRL>RLlR', 2], 24: ['lR>LRRrL>RLL', 2],
  25: ['lR>RLRrL>LRL', 2], 26: ['lR>LRRLLrL>RLLRR', 3], 27: ['lR>LRrL>lR>LRrL>', 2], 28: ['lR>RLlR>RL', 1],
  29: ['lR>LrL>RlR>LrL>R', 2], 30: ['lR>LLRrL>RRL', 3],
  31: ['llRrrL', 2], 32: ['llRL>rrLR>', 2], 33: ['llRllRL>rrLrrLR>', 3], 34: ['llRLR>llRLR>', 2],
  35: ['R>RLRRL>LRLL', 2], 36: ['R>llRLRRL>rrLRLL', 3], 37: ['R>llRllRLRRL>rrLrrLRLL', 4],
  38: ['llRLRL>rrLRLR>', 2], 39: ['llRllRLRL>rrLrrLRLR>', 3], 40: ['llRllRllRLRL>rrLrrLrrLRLR>', 4],
};
const flip = s => s.replace(/[RLrl]/g, c => ({ R: 'L', L: 'R', r: 'l', l: 'r' })[c]);
const ROLLCOUNT = { 7: 5, 8: 6, 9: 7, 10: 9, 11: 10, 12: 11, 13: 13, 14: 15, 15: 17 };

for (const r of D.list) {
  let p;
  try { p = C.parse(r.p); } catch (e) { ok(false, `${r.name}: ${e.message}`); continue; }
  const st = C.strokes(p);
  const [want, len] = PAS[r.n];
  ok(C.sticking(st, true) === want, `${r.name} sticking ${C.sticking(st, true)} != ${want}`);
  ok(Math.abs(p.len - len) < 1e-6, `${r.name} length ${p.len} != ${len}`);
  ok(C.sticking(C.strokes(C.mirror(p)), true) === flip(want), `${r.name} left lead mirrors`);
  const unit = r.m === 'c' ? 1.5 : 1;
  ok(Math.abs(p.len / unit - Math.round(p.len / unit)) < 1e-6, `${r.name} length fits the click`);
  ok(p.spans.every(([a, b]) => b > a) && Math.abs(p.spans.at(-1)[1] - p.len) < 1e-9, `${r.name} part spans`);
  if (ROLLCOUNT[r.n]) {
    for (const b of p.beams) {
      const n = b.reduce((s, i) => s + (p.notes[i].rest ? 0 : p.notes[i].roll ? Math.round(p.notes[i].dur / (4 / p.notes[i].roll)) : 1), 0);
      ok(n === ROLLCOUNT[r.n], `${r.name} beam stroke count ${n}`);
    }
  }
  // Strokes are in time order, graces come before their main note.
  for (let i = 1; i < st.length; i++) ok(st[i].b >= st[i - 1].b - 1e-9, `${r.name} stroke order`);
  // Notation renders cleanly at phone and desktop widths.
  for (const w of [300, 680]) {
    const n = C.notation(p, { width: w, rc: r.rc });
    ok(!/NaN|undefined/.test(n.svg), `${r.name} notation has no NaN at ${w}`);
    ok((n.svg.match(/class="nt"/g) || []).length === p.notes.length, `${r.name} one note group per note`);
    ok(n.width <= Math.max(w, 300) + 40 || n.lines === p.beams.length, `${r.name} fits ${w}px (${n.width})`);
  }
  // Counting labels exist for every non-grace stroke.
  const lab = C.countLabels(st, r.m === 'c', p.len);
  ok(lab.every((l, i) => st[i].lvl === 'grace' ? l === '' : l.length > 0), `${r.name} count labels`);
  // Teaching content.
  for (const k of ['sum', 'hands', 'goal', 'mistake', 'why']) ok(typeof r[k] === 'string' && r[k].length > 20, `${r.name} has ${k}`);
  ok(r.drill && r.drill.bpm >= 30 && r.drill.steps.length >= 2, `${r.name} drill`);
  ok(r.mu && r.mu.t && r.mu.d && ['fill', 'groove'].includes(r.mu.k), `${r.name} music`);
  ok(D.list.some(x => x.id === r.next) && r.next !== r.id, `${r.name} next lesson`);
  if (r.tr) ok(r.tr[0] <= r.tr[1] && r.tr[1] < p.parts.length, `${r.name} tricky part in range`);
  // Music phrases build for kit and pad.
  for (const kit of [true, false]) {
    const ph = C.phrase(r, p, kit);
    ok(ph.events.length > 0 && ph.events.every(e => e.b >= 0 && e.b < ph.len + 1e-9), `${r.name} phrase ${kit ? 'kit' : 'pad'}`);
    ok(kit || ph.events.every(e => e.v === 'pad'), `${r.name} pad phrase uses only the pad`);
    const fillNotes = ph.events.filter(e => e.v !== 'k' && (r.mu.k === 'groove' || e.b >= ph.bar)).length;
    ok(fillNotes >= st.filter(s => s.b < ph.bar - 1e-9).length, `${r.name} phrase contains the rudiment`);
  }
}
for (const k of ['sum', 'hands', 'goal', 'mistake']) {
  ok(new Set(D.list.map(r => r[k])).size === 40, `every ${k} is distinct`);
}
ok(new Set(D.list.map(r => r.drill.steps.join())).size === 40, 'every drill is distinct');
ok(D.startHere.map(s => s.id).join() === 'single-stroke-roll,double-stroke-open-roll,single-paradiddle,flam,drag', 'Start Here order');

// Search recognises aliases and number words.
const top = q => C.search(D.list, q).map(r => r.id);
ok(top('7 Stroke Roll')[0] === 'seven-stroke-roll', '7 Stroke Roll');
ok(top('seven stroke roll')[0] === 'seven-stroke-roll', 'seven stroke roll');
ok(top('Flammed Mill')[0] === 'single-flammed-mill', 'Flammed Mill');
ok(['single-ratamacue', 'double-ratamacue', 'triple-ratamacue'].every(id => top('Ratamacue').includes(id)) && top('Ratamacue').length === 3, 'Ratamacue');
ok(top('buzz roll')[0] === 'multiple-bounce-roll', 'buzz roll');
ok(top('Lesson 25')[0] === 'lesson-25', 'Lesson 25');
ok(top('lesson twenty-five')[0] === 'lesson-25', 'lesson twenty-five');
ok(top('17')[0] === 'seventeen-stroke-roll', '17');
ok(top('drag paradiddle #2')[0] === 'drag-paradiddle-2', 'drag paradiddle #2');
ok(top('paradiddle').length >= 8, 'paradiddle finds the family');
ok(top('zzz').length === 0, 'no false matches');

// Scheduler: loops, tempo changes and count-in never drift or reorder.
function simulate(r, opts) {
  const p = C.parse(r.p), st = C.strokes(p), unit = r.m === 'c' ? 1.5 : 1;
  const events = st.map(s => ({ b: s.b, g: s.g, s })).concat(
    Array.from({ length: Math.round(p.len / unit) }, (_, k) => ({ b: k * unit, click: true, g: 3 })))
    .sort((a, b) => a.b - b.b || b.g - a.g);
  const track = { len: p.len, unit, events, countIn: 4, loop: true, passes: opts.passes };
  const sch = new C.Scheduler({ track, spb: 60 / r.bpm, t0: 0.25, look: 0.3, program: opts.program });
  const fired = [];
  let now = 0, alive = true, k = 0;
  while (alive && now < 200) {
    if (opts.changes && opts.changes[k] && now >= opts.changes[k][0]) { sch.setSpb(60 / opts.changes[k][1], now); k++; }
    alive = sch.pump(now, (e, t, spb) => fired.push({ e, t, spb, now, epoch: k }));
    now += 0.025;
  }
  return { fired, p, st };
}
for (const r of D.list) {
  const { fired, st } = simulate(r, { passes: 3, changes: [[1.3, r.bpm + 17], [2.9, r.bpm - 9], [4.1, 140]] });
  ok(fired.at(-1).e.kind === 'end', `${r.name} ends after 3 passes`);
  ok(fired.filter(f => f.e.kind === 'ev' && !f.e.ev.click).length === st.length * 3, `${r.name} plays every stroke 3 times`);
  ok(fired.filter(f => f.e.kind === 'count').length === 4, `${r.name} count-in of 4`);
  for (let i = 1; i < fired.length; i++) {
    const a = fired[i - 1], b = fired[i], d = b.e.abs - a.e.abs;
    if (a.epoch === b.epoch) {
      ok(Math.abs(b.t - (a.t + d * a.spb)) < 1e-9 || Math.abs(b.t - (a.t + d * b.spb)) < 1e-9, `${r.name} exact spacing at event ${i}`);
    } else {
      const lo = d * Math.min(a.spb, b.spb), hi = d * Math.max(a.spb, b.spb);
      ok(b.t - a.t >= lo - 1e-9 && b.t - a.t <= hi + 1e-9, `${r.name} spacing across a tempo change at event ${i}`);
    }
    ok(b.t >= a.t - 1e-9, `${r.name} times increase`);
    ok(b.t - 0.15 > b.now, `${r.name} event ${i} scheduled early enough for grace notes`);
  }
}
// Ramp program: tempo changes only at pass boundaries, then stops.
{
  const r = D.list[0], tempos = [40, 50, 60, 50, 40];
  const { fired } = simulate(r, { program: p => p < tempos.length ? 60 / tempos[p] : null });
  const passes = fired.filter(f => f.e.kind === 'pass');
  ok(passes.length === tempos.length, 'ramp plays one pass per tempo');
  passes.forEach((f, i) => {
    const evs = fired.filter(x => x.e.kind === 'ev' && x.e.pass === i);
    ok(evs.every(x => Math.abs(x.spb - 60 / tempos[i]) < 1e-12), `ramp pass ${i} at ${tempos[i]} bpm`);
  });
  ok(fired.at(-1).e.kind === 'end', 'ramp ends');
}
// Offset (resume) starts mid-pattern with no count-in.
{
  const r = D.list[15], p = C.parse(r.p), st = C.strokes(p);
  const track = { len: p.len, unit: 1, events: st.map(s => ({ b: s.b, g: s.g })), countIn: 0, loop: false, offset: 1 };
  const seq = new C.Seq(track); const out = []; let e;
  while ((e = seq.next())) out.push(e);
  ok(out.filter(x => x.kind === 'ev').length === st.filter(s => s.b >= 1).length, 'resume plays from the offset');
  ok(out[1].abs === 0 && out.at(-1).abs === 1, 'resume timeline starts at 0 and ends after the remainder');
}

console.log(`${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
