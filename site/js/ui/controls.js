// @ts-check
/* Reusable controls shared by the lesson player, the metronome page and practice sessions. */

import { esc, Scope, ICONS } from './dom.js';
import { BEAT_SYMBOL, BEAT_NAME } from '../music/ticks.js';
import { audio, saveMix } from '../app.js';

export const BPM_MIN = 30, BPM_MAX = 300;

let uid = 0;
export const nextId = (/** @type {string} */ p) => `${p}-${++uid}`;

/**
 * Tempo: slider, direct numeric entry and −5/−1/+1/+5 buttons. Invalid typing shows an
 * error beside the field and is not applied (no silent correction).
 */
export class TempoControl {
  /**
   * @param {HTMLElement} host
   * @param {{value:number, beatUnit:keyof typeof BEAT_SYMBOL, onChange:(v:number) => void, label?:string, big?:boolean}} o
   */
  constructor(host, o) {
    this.o = o;
    this.value = o.value;
    this.scope = new Scope();
    const id = nextId('bpm');
    this.id = id;
    host.innerHTML = `<div class="tempo">
      <label class="lab" for="${id}-n">${esc(o.label || 'Tempo')} <span class="unit" id="${id}-u"></span></label>
      <div class="tr">
        <button type="button" class="tbtn sq" data-d="-5" aria-label="5 BPM slower">−5</button>
        <button type="button" class="tbtn sq" data-d="-1" aria-label="1 BPM slower">−1</button>
        <input type="number" id="${id}-n" inputmode="numeric" min="${BPM_MIN}" max="${BPM_MAX}" step="1" value="${o.value}" aria-describedby="${id}-e ${id}-p">
        <button type="button" class="tbtn sq" data-d="1" aria-label="1 BPM faster">+1</button>
        <button type="button" class="tbtn sq" data-d="5" aria-label="5 BPM faster">+5</button>
      </div>
      <input type="range" id="${id}-r" min="${BPM_MIN}" max="${BPM_MAX}" step="1" value="${o.value}" aria-label="Tempo slider" aria-valuetext="">
      <span class="err" id="${id}-e" aria-live="polite"></span>
      <span class="pending" id="${id}-p" aria-live="polite"></span>
    </div>`;
    this.num = /** @type {HTMLInputElement} */ (host.querySelector(`#${id}-n`));
    this.range = /** @type {HTMLInputElement} */ (host.querySelector(`#${id}-r`));
    this.errEl = /** @type {HTMLElement} */ (host.querySelector(`#${id}-e`));
    this.pendEl = /** @type {HTMLElement} */ (host.querySelector(`#${id}-p`));
    this.unitEl = /** @type {HTMLElement} */ (host.querySelector(`#${id}-u`));
    this.setUnit(o.beatUnit);
    this.scope.on(this.range, 'input', () => this.commit(+this.range.value));
    this.scope.on(this.num, 'input', () => this.validate(false));
    this.scope.on(this.num, 'change', () => this.validate(true));
    this.scope.on(this.num, 'keydown', e => { if (e.key === 'Enter') this.validate(true); });
    for (const b of host.querySelectorAll('button[data-d]')) {
      this.scope.on(b, 'click', () => this.commit(Math.max(BPM_MIN, Math.min(BPM_MAX, this.value + +(/** @type {HTMLElement} */ (b).dataset.d || 0)))));
    }
    this.sync();
  }
  setUnit(/** @type {keyof typeof BEAT_SYMBOL} */ u) {
    this.unit = u;
    this.unitEl.textContent = `(${BEAT_SYMBOL[u]} = BPM)`;
    this.unitEl.title = `Beats per minute of the ${BEAT_NAME[u]}`;
    this.sync();
  }
  validate(/** @type {boolean} */ final) {
    const raw = this.num.value.trim();
    const v = Number(raw);
    let msg = '';
    if (raw === '' || !Number.isFinite(v)) msg = `Enter a tempo from ${BPM_MIN} to ${BPM_MAX}.`;
    else if (!Number.isInteger(v)) msg = 'Use a whole number.';
    else if (v < BPM_MIN || v > BPM_MAX) msg = `${BPM_MIN}–${BPM_MAX} BPM only. ${v} was not applied.`;
    this.errEl.textContent = msg;
    this.num.setAttribute('aria-invalid', String(!!msg));
    if (!msg && (final || raw.length >= 2)) this.commit(v, true);
    return !msg;
  }
  commit(/** @type {number} */ v, fromNum = false) {
    if (!Number.isFinite(v) || v < BPM_MIN || v > BPM_MAX) return;
    v = Math.round(v);
    this.errEl.textContent = '';
    this.num.removeAttribute('aria-invalid');
    if (v === this.value) { if (!fromNum) this.sync(); return; }
    this.value = v;
    this.sync(fromNum);
    this.o.onChange(v);
  }
  /** External update (trainer steps, settings load). */
  set(/** @type {number} */ v) { this.value = v; this.sync(); }
  sync(skipNum = false) {
    if (!skipNum && document.activeElement !== this.num) this.num.value = String(this.value);
    this.range.value = String(this.value);
    this.range.setAttribute('aria-valuetext', `${this.value} beats per minute, ${BEAT_NAME[/** @type {keyof typeof BEAT_NAME} */ (this.unit)] || 'beat'}`);
  }
  pending(/** @type {string} */ msg) { this.pendEl.textContent = msg; }
  disable(/** @type {boolean} */ off, reason = '') {
    for (const el of [this.num, this.range, ...this.range.parentElement.querySelectorAll('button')]) /** @type {HTMLInputElement} */ (el).disabled = off;
    this.pendEl.textContent = off ? reason : '';
  }
  destroy() { this.scope.dispose(); }
}

/**
 * Segmented single-choice buttons.
 * @param {string} label @param {[string,string][]} opts value/label pairs @param {string} value
 */
export function segHTML(label, opts, value, id = nextId('seg')) {
  return `<div class="field"><span class="lab" id="${id}-l">${esc(label)}</span><div class="seg" id="${id}" role="group" aria-labelledby="${id}-l">${opts.map(([v, t]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${v === value}">${t}</button>`).join('')}</div></div>`;
}
/**
 * @param {HTMLElement} root @param {string} id @param {(v:string) => void} fn
 * @returns {() => void}
 */
export function bindSeg(root, id, fn) {
  const el = /** @type {HTMLElement} */ (root.querySelector(`#${id}`));
  const h = (/** @type {Event} */ e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest('button[data-v]');
    if (!b || /** @type {HTMLButtonElement} */ (b).disabled) return;
    setSeg(root, id, /** @type {string} */ (/** @type {HTMLElement} */ (b).dataset.v));
    fn(/** @type {string} */ (/** @type {HTMLElement} */ (b).dataset.v));
  };
  el.addEventListener('click', h);
  return () => el.removeEventListener('click', h);
}
export function setSeg(/** @type {HTMLElement} */ root, /** @type {string} */ id, /** @type {string} */ v) {
  root.querySelectorAll(`#${id} button`).forEach(x => x.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (x).dataset.v === v)));
}

/**
 * Master / demonstration / metronome volumes with mute buttons, plus sound choices.
 * Every instance edits the same audio mix, so the header and the player stay in sync.
 */
export class Mixer {
  /** @param {HTMLElement} host @param {{sounds?:boolean, demo?:boolean}} [o] */
  constructor(host, o = {}) {
    this.host = host;
    this.scope = new Scope();
    const id = nextId('mix');
    const ch = (/** @type {'master'|'demo'|'click'} */ k, /** @type {string} */ name) => `<div class="ch">
      <label class="lab" for="${id}-${k}">${name} <output id="${id}-${k}-o"></output></label>
      <div class="row"><input type="range" id="${id}-${k}" min="0" max="100" step="1" data-k="${k}">
      <button type="button" class="tbtn sq" data-mute="${k}" aria-pressed="false"></button></div></div>`;
    host.innerHTML = `<div class="mixer">${ch('master', 'Master volume')}${o.demo === false ? '' : ch('demo', 'Demonstration')}${ch('click', 'Metronome click')}
      ${o.sounds === false ? '' : `<div class="field"><label class="lab" for="${id}-cs">Click sound</label><select id="${id}-cs"><option value="wood">Woodblock</option><option value="beep">Beep</option><option value="tick">Tick</option></select></div>`}
      ${o.sounds === false || o.demo === false ? '' : `<div class="field"><label class="lab" for="${id}-ds">Demonstration sound</label><select id="${id}-ds"><option value="pad">Practice pad</option><option value="snare">Snare drum</option></select></div>`}</div>`;
    this.scope.on(host, 'input', e => {
      const t = /** @type {HTMLInputElement} */ (e.target);
      if (t.dataset.k) { audio.setMix({ [t.dataset.k]: +t.value / 100, [`${t.dataset.k}Mute`]: false }); Mixer.refreshAll(); }
    });
    this.scope.on(host, 'change', e => {
      const t = /** @type {HTMLInputElement} */ (e.target);
      if (t.dataset.k) saveMix();
      if (t.id === `${id}-cs`) { audio.setMix({ clickSound: /** @type {any} */ (t.value) }); saveMix(); audio.auditionClick('accent'); }
      if (t.id === `${id}-ds`) { audio.setMix({ demoSound: /** @type {any} */ (t.value) }); saveMix(); audio.audition({ hand: 'R', level: 'accent' }); }
    });
    this.scope.on(host, 'click', e => {
      const b = /** @type {HTMLElement} */ (e.target).closest('[data-mute]');
      if (!b) return;
      const k = /** @type {'master'|'demo'|'click'} */ (/** @type {HTMLElement} */ (b).dataset.mute);
      audio.setMix({ [`${k}Mute`]: !audio.mix[`${k}Mute`] });
      saveMix();
      Mixer.refreshAll();
    });
    this.id = id;
    Mixer.all.add(this);
    this.refresh();
  }
  refresh() {
    const m = audio.mix;
    for (const k of /** @type {const} */ (['master', 'demo', 'click'])) {
      const r = /** @type {HTMLInputElement|null} */ (this.host.querySelector(`#${this.id}-${k}`));
      if (!r) continue;
      r.value = String(Math.round(m[k] * 100));
      const muted = m[`${k}Mute`];
      /** @type {HTMLElement} */ (this.host.querySelector(`#${this.id}-${k}-o`)).textContent = muted ? 'muted' : `${Math.round(m[k] * 100)}%`;
      const b = /** @type {HTMLElement} */ (this.host.querySelector(`[data-mute="${k}"]`));
      b.setAttribute('aria-pressed', String(muted));
      b.innerHTML = muted ? ICONS.mute : ICONS.sound;
      b.setAttribute('aria-label', `${muted ? 'Unmute' : 'Mute'} ${k === 'master' ? 'all sound' : k === 'demo' ? 'demonstration' : 'metronome'}`);
    }
    const cs = /** @type {HTMLSelectElement|null} */ (this.host.querySelector(`#${this.id}-cs`));
    if (cs) cs.value = m.clickSound;
    const ds = /** @type {HTMLSelectElement|null} */ (this.host.querySelector(`#${this.id}-ds`));
    if (ds) ds.value = m.demoSound;
  }
  static refreshAll() { for (const m of Mixer.all) m.refresh(); }
  destroy() { this.scope.dispose(); Mixer.all.delete(this); }
}
/** @type {Set<Mixer>} */
Mixer.all = new Set();
