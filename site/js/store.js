// @ts-check
/* Practice data saved in this browser (localStorage). Every section is validated on
   load and on import; a corrupt section is reset on its own instead of breaking the
   site. Older First Sticks progress is migrated once. */

export const SCHEMA = 1;
const KEY = 'rums:v1';
const OLD_KEY = 'first-sticks-rudiments';

export const STATUSES = /** @type {const} */ (['learning', 'comfortable', 'solid']);
export const STATUS_NAMES = { none: 'Not started', learning: 'Learning', comfortable: 'Comfortable', solid: 'Solid' };

/**
 * @typedef {object} RudimentSettings
 * @property {number} [bpm]
 * @property {'R'|'L'} [lead]
 * @property {0|1|2} [countIn]
 * @property {'both'|'demo'|'click'} [mode]
 */
/**
 * @typedef {object} QueueItem
 * @property {string} id      rudiment id
 * @property {number} bpm
 * @property {'minutes'|'reps'} goal
 * @property {number} amount  minutes (0.5-60) or phrase repetitions (1-500)
 * @property {'R'|'L'} lead
 */
/**
 * @typedef {object} Data
 * @property {number} schema
 * @property {string[]} favorites
 * @property {Record<string, 'learning'|'comfortable'|'solid'>} status
 * @property {Record<string, string>} notes
 * @property {Record<string, number>} comfortBpm
 * @property {Record<string, RudimentSettings>} settings
 * @property {Record<string, {seconds:number, last:string}>} log
 * @property {QueueItem[]} queue
 * @property {Record<string, any>} metronome
 * @property {Record<string, any>} mix
 * @property {{lead:'R'|'L', lastLesson:string|null}} prefs
 * @property {string[]} migrations
 */

/** @returns {Data} */
export function emptyData() {
  return { schema: SCHEMA, favorites: [], status: {}, notes: {}, comfortBpm: {}, settings: {}, log: {}, queue: [], metronome: {}, mix: {}, prefs: { lead: 'R', lastLesson: null }, migrations: [] };
}

const isObj = (/** @type {any} */ v) => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (/** @type {any} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

/**
 * Validate and clean raw data. Unknown rudiment ids and malformed values are dropped.
 * @param {any} raw
 * @param {Set<string>} ids  valid rudiment ids
 * @returns {{data: Data, dropped: string[]}}
 */
export function sanitize(raw, ids) {
  const d = emptyData();
  /** @type {string[]} */
  const dropped = [];
  if (!isObj(raw)) return { data: d, dropped: raw == null ? [] : ['everything (not an object)'] };
  const section = (/** @type {string} */ name, /** @type {() => void} */ fn) => {
    try { fn(); } catch (e) { dropped.push(name); }
  };
  section('favorites', () => {
    if (raw.favorites == null) return;
    if (!Array.isArray(raw.favorites)) throw 0;
    d.favorites = [...new Set(raw.favorites.filter((/** @type {any} */ x) => typeof x === 'string' && ids.has(x)))];
  });
  section('status', () => {
    if (raw.status == null) return;
    if (!isObj(raw.status)) throw 0;
    for (const [k, v] of Object.entries(raw.status)) if (ids.has(k) && STATUSES.includes(/** @type {any} */ (v))) d.status[k] = /** @type {any} */ (v);
  });
  section('notes', () => {
    if (raw.notes == null) return;
    if (!isObj(raw.notes)) throw 0;
    for (const [k, v] of Object.entries(raw.notes)) if (ids.has(k) && typeof v === 'string' && v.trim()) d.notes[k] = v.slice(0, 4000);
  });
  section('comfortable BPM', () => {
    if (raw.comfortBpm == null) return;
    if (!isObj(raw.comfortBpm)) throw 0;
    for (const [k, v] of Object.entries(raw.comfortBpm)) if (ids.has(k) && num(v, 30, 300)) d.comfortBpm[k] = Math.round(/** @type {number} */ (v));
  });
  section('settings', () => {
    if (raw.settings == null) return;
    if (!isObj(raw.settings)) throw 0;
    for (const [k, v] of Object.entries(raw.settings)) {
      if (!ids.has(k) || !isObj(v)) continue;
      /** @type {RudimentSettings} */
      const s = {};
      if (num(v.bpm, 30, 300)) s.bpm = Math.round(v.bpm);
      if (v.lead === 'R' || v.lead === 'L') s.lead = v.lead;
      if ([0, 1, 2].includes(v.countIn)) s.countIn = v.countIn;
      if (['both', 'demo', 'click'].includes(v.mode)) s.mode = v.mode;
      d.settings[k] = s;
    }
  });
  section('practice log', () => {
    if (raw.log == null) return;
    if (!isObj(raw.log)) throw 0;
    for (const [k, v] of Object.entries(raw.log)) {
      if (ids.has(k) && isObj(v) && num(v.seconds, 0, 1e7)) d.log[k] = { seconds: Math.round(v.seconds), last: typeof v.last === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.last) ? v.last : '' };
    }
  });
  section('session queue', () => {
    if (raw.queue == null) return;
    if (!Array.isArray(raw.queue)) throw 0;
    d.queue = raw.queue.slice(0, 50).filter((/** @type {any} */ q) => isObj(q) && ids.has(q.id) && num(q.bpm, 30, 300)
      && (q.goal === 'minutes' ? num(q.amount, 0.5, 60) : q.goal === 'reps' && num(q.amount, 1, 500))).map((/** @type {any} */ q) => ({
      id: q.id, bpm: Math.round(q.bpm), goal: q.goal, amount: q.goal === 'minutes' ? Math.round(q.amount * 2) / 2 : Math.round(q.amount), lead: q.lead === 'L' ? 'L' : 'R',
    }));
  });
  section('metronome', () => { if (raw.metronome != null) { if (!isObj(raw.metronome)) throw 0; d.metronome = JSON.parse(JSON.stringify(raw.metronome)); } });
  section('sound', () => {
    if (raw.mix == null) return;
    if (!isObj(raw.mix)) throw 0;
    const m = raw.mix;
    for (const k of ['master', 'demo', 'click']) if (num(m[k], 0, 1)) d.mix[k] = m[k];
    for (const k of ['masterMute', 'demoMute', 'clickMute']) if (typeof m[k] === 'boolean') d.mix[k] = m[k];
    if (['beep', 'wood', 'tick'].includes(m.clickSound)) d.mix.clickSound = m.clickSound;
    if (['pad', 'snare'].includes(m.demoSound)) d.mix.demoSound = m.demoSound;
  });
  section('preferences', () => {
    if (raw.prefs == null) return;
    if (!isObj(raw.prefs)) throw 0;
    if (raw.prefs.lead === 'L') d.prefs.lead = 'L';
    if (typeof raw.prefs.lastLesson === 'string' && ids.has(raw.prefs.lastLesson)) d.prefs.lastLesson = raw.prefs.lastLesson;
  });
  if (Array.isArray(raw.migrations)) d.migrations = raw.migrations.filter((/** @type {any} */ x) => typeof x === 'string').slice(0, 20);
  return { data: d, dropped };
}

/**
 * Store bound to localStorage (or any Storage-like object).
 */
export class Store {
  /**
   * @param {Set<string>} ids
   * @param {{getItem(k:string):string|null, setItem(k:string,v:string):void}|null} [storage]
   */
  constructor(ids, storage) {
    this.ids = ids;
    /** @type {any} */
    let st = storage;
    if (st === undefined) { try { st = globalThis.localStorage; st.getItem('x'); } catch (_) { st = null; } }
    this.storage = st;
    this.available = !!st;
    /** @type {string[]} */
    this.problems = [];
    /** @type {Set<() => void>} */
    this.listeners = new Set();
    this.data = this.load();
  }

  load() {
    /** @type {any} */
    let raw = null;
    try { const s = this.storage && this.storage.getItem(KEY); raw = s ? JSON.parse(s) : null; }
    catch (e) { this.problems.push('saved data was unreadable and has been reset'); }
    if (raw && (typeof raw.schema !== 'number' || raw.schema > SCHEMA)) { this.problems.push('saved data came from a newer version and was not loaded'); raw = null; }
    const { data, dropped } = sanitize(raw, this.ids);
    if (dropped.length) this.problems.push(`some saved ${dropped.join(', ')} could not be read and was reset`);
    this.migrateFirstSticks(data);
    return data;
  }

  /** One-time import of progress saved by the First Sticks rudiment pages. */
  migrateFirstSticks(/** @type {Data} */ d) {
    if (d.migrations.includes('first-sticks-1') || !this.storage) return;
    try {
      const s = this.storage.getItem(OLD_KEY);
      const old = s ? JSON.parse(s) : null;
      if (old && isObj(old)) {
        if (isObj(old.done)) for (const [id, date] of Object.entries(old.done)) {
          if (!this.ids.has(id)) continue;
          if (!d.status[id]) d.status[id] = 'learning';
          if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) d.log[id] = { seconds: d.log[id]?.seconds || 0, last: date };
        }
        if (old.lead === 'L') d.prefs.lead = 'L';
      }
    } catch (_) { /* old data unreadable: nothing to migrate */ }
    d.migrations.push('first-sticks-1');
    this.data = d;
    this.save();
  }

  save() {
    if (!this.storage) return;
    try { this.storage.setItem(KEY, JSON.stringify(this.data)); } catch (_) { this.available = false; }
    for (const fn of this.listeners) fn();
  }

  onChange(/** @type {() => void} */ fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  /** @param {(d:Data) => void} fn */
  update(fn) { fn(this.data); this.save(); }

  isFavorite(/** @type {string} */ id) { return this.data.favorites.includes(id); }
  toggleFavorite(/** @type {string} */ id) {
    this.update(d => { d.favorites = d.favorites.includes(id) ? d.favorites.filter(x => x !== id) : [...d.favorites, id]; });
  }
  statusOf(/** @type {string} */ id) { return this.data.status[id] || 'none'; }
  setStatus(/** @type {string} */ id, /** @type {string} */ s) {
    this.update(d => { if (STATUSES.includes(/** @type {any} */ (s))) d.status[id] = /** @type {any} */ (s); else delete d.status[id]; });
  }
  settingsOf(/** @type {string} */ id) { return this.data.settings[id] || {}; }
  /** @param {string} id @param {RudimentSettings} s */
  saveSettings(id, s) { this.update(d => { d.settings[id] = { ...(d.settings[id] || {}), ...s }; }); }
  /** Add active practice seconds (player running, tab visible). */
  logTime(/** @type {string} */ id, /** @type {number} */ seconds) {
    if (!(seconds > 0) || !this.ids.has(id)) return;
    const today = new Date();
    const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    this.update(d => { const e = d.log[id] || { seconds: 0, last: '' }; e.seconds += seconds; e.last = day; d.log[id] = e; });
  }

  /** Export file contents. */
  exportJSON() {
    return JSON.stringify({ app: 'rums', schema: SCHEMA, exportedAt: new Date().toISOString(), data: this.data }, null, 2);
  }

  /**
   * Replace saved data with an exported file. Returns a report, or throws with a reason.
   * @param {string} text
   */
  importJSON(text) {
    let raw;
    try { raw = JSON.parse(text); } catch (_) { throw new Error('That file is not valid JSON.'); }
    if (!isObj(raw) || raw.app !== 'rums' || !isObj(raw.data)) throw new Error('That file is not a Rums practice export.');
    if (typeof raw.schema !== 'number' || raw.schema > SCHEMA) throw new Error('That file came from a newer version of Rums.');
    const { data, dropped } = sanitize({ ...raw.data, schema: raw.schema }, this.ids);
    data.migrations = [...new Set([...data.migrations, 'first-sticks-1'])];
    this.data = data;
    this.save();
    return {
      dropped,
      counts: { favorites: data.favorites.length, statuses: Object.keys(data.status).length, notes: Object.keys(data.notes).length, queue: data.queue.length },
    };
  }

  reset() { this.data = emptyData(); this.data.migrations = ['first-sticks-1']; this.save(); }
}
