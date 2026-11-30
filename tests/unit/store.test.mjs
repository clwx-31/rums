import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store, sanitize, SCHEMA } from '../../site/js/store.js';

const ids = new Set(['flam', 'drag', 'single-stroke-roll']);
function mem(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), m };
}

test('fresh store has defaults and saves', () => {
  const s = mem();
  const st = new Store(ids, s);
  assert.deepEqual(st.data.favorites, []);
  st.toggleFavorite('flam');
  assert.deepEqual(JSON.parse(s.m.get('rums:v1')).favorites, ['flam']);
  st.toggleFavorite('flam');
  assert.deepEqual(st.data.favorites, []);
});

test('migrates First Sticks progress once', () => {
  const s = mem({ 'first-sticks-rudiments': JSON.stringify({ done: { flam: '2026-11-15', bogus: '2026-01-01' }, lead: 'L' }) });
  const st = new Store(ids, s);
  assert.equal(st.data.status.flam, 'learning');
  assert.equal(st.data.log.flam.last, '2026-11-15');
  assert.equal(st.data.prefs.lead, 'L');
  assert.ok(!('bogus' in st.data.status));
  // A second load does not re-apply the migration over newer choices.
  st.setStatus('flam', 'solid');
  const again = new Store(ids, s);
  assert.equal(again.data.status.flam, 'solid');
});

test('corrupt saved data does not break the store', () => {
  const s = mem({ 'rums:v1': '{not json' });
  const st = new Store(ids, s);
  assert.ok(st.problems.length > 0);
  assert.deepEqual(st.data.favorites, []);
  const s2 = mem({ 'rums:v1': JSON.stringify({ schema: 1, favorites: 'oops', status: { flam: 'learning', drag: 'expert' }, comfortBpm: { flam: 9999, drag: 80 } }) });
  const st2 = new Store(ids, s2);
  assert.deepEqual(st2.data.favorites, []);
  assert.deepEqual(st2.data.status, { flam: 'learning' });
  assert.deepEqual(st2.data.comfortBpm, { drag: 80 });
  assert.ok(st2.problems.some(p => p.includes('favorites')));
});

test('storage that throws is tolerated', () => {
  const bad = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  const st = new Store(ids, bad);
  st.toggleFavorite('flam');
  assert.equal(st.available, false);
});

test('export / import round trip with validation', () => {
  const a = new Store(ids, mem());
  a.toggleFavorite('drag');
  a.setStatus('flam', 'comfortable');
  a.update(d => { d.notes.flam = 'keep grace low'; d.queue = [{ id: 'flam', bpm: 60, goal: 'minutes', amount: 2, lead: 'R' }]; });
  const file = a.exportJSON();
  const b = new Store(ids, mem());
  const rep = b.importJSON(file);
  assert.equal(rep.counts.favorites, 1);
  assert.deepEqual(b.data.status, { flam: 'comfortable' });
  assert.equal(b.data.notes.flam, 'keep grace low');
  assert.equal(b.data.queue[0].amount, 2);
  assert.throws(() => b.importJSON('nope'), /not valid JSON/);
  assert.throws(() => b.importJSON(JSON.stringify({ app: 'other', data: {} })), /not a Rums/);
  assert.throws(() => b.importJSON(JSON.stringify({ app: 'rums', schema: SCHEMA + 1, data: {} })), /newer version/);
  // Hostile values are dropped, not trusted.
  const rep2 = b.importJSON(JSON.stringify({ app: 'rums', schema: 1, data: { favorites: ['flam', '<script>'], queue: [{ id: 'flam', bpm: 5000, goal: 'reps', amount: 4 }, { id: 'drag', bpm: 70, goal: 'reps', amount: 4 }] } }));
  assert.deepEqual(b.data.favorites, ['flam']);
  assert.equal(b.data.queue.length, 1);
  assert.equal(rep2.counts.queue, 1);
});

test('sanitize keeps only valid queue goals', () => {
  const { data } = sanitize({ queue: [{ id: 'flam', bpm: 60, goal: 'minutes', amount: 0.1 }, { id: 'flam', bpm: 60, goal: 'reps', amount: 12, lead: 'L' }] }, ids);
  assert.deepEqual(data.queue, [{ id: 'flam', bpm: 60, goal: 'reps', amount: 12, lead: 'L' }]);
});
