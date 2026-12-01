// @ts-check
/* Click pattern and trainer controls, shared by the metronome page and the lesson player. */

import { esc, Scope } from './dom.js';
import { nextId } from './controls.js';
import { BEAT_SYMBOL } from '../music/ticks.js';
import { validateProgram, programLength } from '../engine/plan.js';

/** @typedef {import('../music/ticks.js').Meter} Meter */
/** @typedef {import('../engine/plan.js').ClickSettings} ClickSettings */
/** @typedef {import('../engine/plan.js').TempoProgram} TempoProgram */

/** Subdivision choices, labelled relative to the beat unit so compound meters stay consistent. */
export function subOptions(/** @type {Meter} */ m, allowLadder = false) {
  const b = BEAT_SYMBOL[m.beatUnit];
  /** @type {[string,string][]} */
  let o;
  if (m.beatUnit === 'dotted-quarter') o = [['1', `Beats only (${b})`], ['3', `Eighths: 3 per ${b}`], ['6', `16ths: 6 per ${b}`]];
  else if (m.beatUnit === 'eighth') o = [['1', `Eighths only (${b})`], ['2', `16ths: 2 per ${b}`]];
  else if (m.beatUnit === 'half') o = [['1', 'Half notes only'], ['2', 'Quarters: 2 per half note'], ['4', 'Eighths: 4 per half note']];
  else {
    o = [['1', `Beats only (${b})`], ['2', `Eighths: 2 per ${b}`], ['3', `Triplets: 3 per ${b}`], ['4', `16ths: 4 per ${b}`], ['6', `Sextuplets: 6 per ${b}`]];
    if (allowLadder) o.push(['ladder', 'Ladder: 1, 2, 4, 8 per beat, a bar each']);
  }
  return o;
}

/** Default beat accents: beat one, plus the second group start in 6/8-in-eighths style meters. */
export function defaultBeats(/** @type {Meter} */ m) {
  return Array.from({ length: m.beatsPerBar }, (_, i) => (i === 0 || (m.beatUnit === 'eighth' && m.num % 3 === 0 && i % 3 === 0) ? 'accent' : 'normal'));
}

const NEXT = /** @type {Record<string,'accent'|'normal'|'mute'>} */ ({ accent: 'normal', normal: 'mute', mute: 'accent' });
const STATE_NAME = { accent: 'accented', normal: 'normal', mute: 'silent' };

export class ClickControls {
  /**
   * @param {HTMLElement} host
   * @param {{meter:Meter, settings:ClickSettings, onChange:(s:ClickSettings) => void, allowLadder?:boolean, showSound?:boolean}} o
   */
  constructor(host, o) {
    this.host = host;
    this.o = o;
    this.scope = new Scope();
    this.id = nextId('clk');
    this.s = { ...o.settings, beats: [...o.settings.beats], subs: [...(o.settings.subs || [])] };
    this.meter = o.meter;
    this.render();
    this.scope.on(host, 'change', e => {
      const t = /** @type {HTMLSelectElement} */ (e.target);
      if (t.id === `${this.id}-sub`) {
        if (t.value === 'ladder') { this.s.ladder = true; this.s.sub = 1; } else { this.s.ladder = false; this.s.sub = +t.value; }
        this.s.subs = Array.from({ length: this.s.sub }, (_, i) => this.s.subs[i] || 'normal');
        this.renderSubs();
        this.emit();
      }
    });
    this.scope.on(host, 'click', e => {
      const b = /** @type {HTMLElement} */ (e.target).closest('button[data-beat],button[data-slot]');
      if (!b) return;
      if (b.dataset.beat != null) { const i = +b.dataset.beat; this.s.beats[i] = NEXT[this.s.beats[i] || 'normal']; }
      else { const i = +(b.dataset.slot || 0); this.s.subs[i] = NEXT[this.s.subs[i] || 'normal']; }
      this.renderBeats(); this.renderSubs(); this.emit();
    });
  }
  emit() { this.o.onChange(this.settings()); }
  /** @returns {ClickSettings} */
  settings() { return { on: this.s.on !== false, sub: this.s.sub, beats: [...this.s.beats], subs: [...this.s.subs], ladder: !!this.s.ladder }; }
  setMeter(/** @type {Meter} */ m) {
    this.meter = m;
    this.s.beats = defaultBeats(m);
    const opts = subOptions(m, this.o.allowLadder).map(x => x[0]);
    if (!opts.includes(this.s.ladder ? 'ladder' : String(this.s.sub))) { this.s.sub = 1; this.s.ladder = false; }
    this.s.subs = Array.from({ length: this.s.sub }, () => 'normal');
    this.render();
  }
  render() {
    const m = this.meter, id = this.id;
    const opts = subOptions(m, this.o.allowLadder);
    const cur = this.s.ladder ? 'ladder' : String(this.s.sub);
    this.host.innerHTML = `<div class="stack">
      <div class="controls">
        <div class="field"><label class="lab" for="${id}-sub">Click subdivision</label>
          <select id="${id}-sub">${opts.map(([v, t]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
      </div>
      <div class="field"><span class="lab" id="${id}-bl">Beat accents: tap a beat to cycle accented, normal, silent</span><div class="beatline" id="${id}-beats" role="group" aria-labelledby="${id}-bl"></div></div>
      <div class="field" id="${id}-subwrap"><span class="lab" id="${id}-sl">Subdivision clicks inside each beat</span><div class="subline" id="${id}-subs" role="group" aria-labelledby="${id}-sl"></div></div>
    </div>`;
    this.renderBeats(); this.renderSubs();
  }
  renderBeats() {
    const el = /** @type {HTMLElement} */ (this.host.querySelector(`#${this.id}-beats`));
    el.innerHTML = Array.from({ length: this.meter.beatsPerBar }, (_, i) => {
      const st = this.s.beats[i] || 'normal';
      return `<button type="button" class="beatbtn ${st}" data-beat="${i}" aria-label="Beat ${i + 1}: ${STATE_NAME[st]}. Activate to change.">${i + 1}<small>${st === 'accent' ? 'accent' : st === 'mute' ? 'silent' : 'normal'}</small></button>`;
    }).join('');
  }
  renderSubs() {
    const wrap = /** @type {HTMLElement} */ (this.host.querySelector(`#${this.id}-subwrap`));
    const el = /** @type {HTMLElement} */ (this.host.querySelector(`#${this.id}-subs`));
    const n = this.s.ladder ? 1 : this.s.sub;
    wrap.hidden = n <= 1;
    el.innerHTML = Array.from({ length: Math.max(0, n - 1) }, (_, k) => {
      const i = k + 1, st = this.s.subs[i] || 'normal';
      return `<button type="button" class="beatbtn ${st}" data-slot="${i}" aria-label="Subdivision ${i + 1} of ${n}: ${STATE_NAME[st]}. Activate to change.">${i + 1}/${n}<small>${st === 'accent' ? 'loud' : st === 'mute' ? 'silent' : 'soft'}</small></button>`;
    }).join('');
  }
  /** Light the beat button for the current beat (visual beat indicator). */
  light(/** @type {number} */ beat) {
    this.host.querySelectorAll('[data-beat]').forEach(b => b.classList.toggle('on', +(/** @type {HTMLElement} */ (b).dataset.beat || -1) === beat));
  }
  destroy() { this.scope.dispose(); }
}

/**
 * @typedef {object} TrainerState
 * @property {'off'|'ramp'|'oco'} kind
 * @property {number} start
 * @property {number} target
 * @property {number} step
 * @property {number} every
 * @property {'bars'|'cycles'} unit
 * @property {boolean} gapOn
 * @property {number} audible
 * @property {number} silent
 * @property {boolean} muteDemo
 */

export const DEFAULT_TRAINER = /** @type {TrainerState} */ ({ kind: 'off', start: 60, target: 90, step: 5, every: 2, unit: 'bars', gapOn: false, audible: 3, silent: 1, muteDemo: false });

export class TrainerControls {
  /**
   * @param {HTMLElement} host
   * @param {{state:TrainerState, cycles?:boolean, demo?:boolean, onChange:(s:TrainerState) => void}} o
   */
  constructor(host, o) {
    this.host = host;
    this.o = o;
    this.s = { ...o.state };
    this.scope = new Scope();
    this.id = nextId('trn');
    this.render();
    this.scope.on(host, 'input', e => this.read(/** @type {HTMLElement} */ (e.target)));
    this.scope.on(host, 'change', e => this.read(/** @type {HTMLElement} */ (e.target)));
  }
  render() {
    const id = this.id, s = this.s;
    const unitSel = `<select id="${id}-unit" aria-label="Unit for the interval"><option value="bars"${s.unit === 'bars' ? ' selected' : ''}>bars</option>${this.o.cycles ? `<option value="cycles"${s.unit === 'cycles' ? ' selected' : ''}>phrase repeats</option>` : ''}</select>`;
    const numF = (/** @type {string} */ k, /** @type {string} */ label, /** @type {number} */ v, /** @type {number} */ min, /** @type {number} */ max) => `<div class="field"><label class="lab" for="${id}-${k}">${label}</label><input type="number" id="${id}-${k}" data-k="${k}" min="${min}" max="${max}" step="1" value="${v}" aria-describedby="${id}-${k}-e"><span class="err" id="${id}-${k}-e"></span></div>`;
    this.host.innerHTML = `<div class="stack">
      <div class="field"><span class="lab">Tempo trainer</span>
        <div class="seg" role="group" aria-label="Tempo trainer" id="${id}-kind">
          <button type="button" data-kind="off" aria-pressed="${s.kind === 'off'}">Off</button>
          <button type="button" data-kind="ramp" aria-pressed="${s.kind === 'ramp'}">Gradual ramp</button>
          <button type="button" data-kind="oco" aria-pressed="${s.kind === 'oco'}">Open–close–open</button></div></div>
      <div id="${id}-fields" class="controls"${s.kind === 'off' ? ' hidden' : ''}>
        ${numF('start', 'Start BPM', s.start, 30, 300)}
        ${numF('target', s.kind === 'oco' ? 'Upper BPM' : 'Target BPM', s.target, 30, 300)}
        ${numF('step', 'Change by (BPM)', s.step, 1, 50)}
        <div class="field"><label class="lab" for="${id}-every">Every</label><div class="row" style="gap:.4rem"><input type="number" id="${id}-every" data-k="every" min="1" max="64" step="1" value="${s.every}" aria-describedby="${id}-every-e">${unitSel}</div><span class="err" id="${id}-every-e"></span></div>
      </div>
      <p class="explain" id="${id}-sum" aria-live="polite"></p>
      <div class="field"><label class="check"><input type="checkbox" id="${id}-gap"${s.gapOn ? ' checked' : ''}> Gap click: silent bars to test your time</label></div>
      <div id="${id}-gapf" class="controls"${s.gapOn ? '' : ' hidden'}>
        ${numF('audible', 'Bars with click', s.audible, 1, 16)}
        ${numF('silent', 'Silent bars', s.silent, 1, 16)}
        ${this.o.demo ? `<label class="check"><input type="checkbox" id="${id}-mdemo"${s.muteDemo ? ' checked' : ''}> Silence the demonstration too</label>` : ''}
      </div>
    </div>`;
    this.scope.on(/** @type {HTMLElement} */ (this.host.querySelector(`#${id}-kind`)), 'click', e => {
      const b = /** @type {HTMLElement} */ (e.target).closest('[data-kind]');
      if (!b) return;
      this.s.kind = /** @type {any} */ (b.dataset.kind);
      if (this.s.kind === 'oco' && this.s.target <= this.s.start) this.s.target = Math.min(300, this.s.start + 30);
      this.render();
      this.emit();
    });
    this.summary();
  }
  read(/** @type {HTMLElement} */ t) {
    const id = this.id;
    if (t.id === `${id}-gap`) { this.s.gapOn = /** @type {HTMLInputElement} */ (t).checked; /** @type {HTMLElement} */ (this.host.querySelector(`#${id}-gapf`)).hidden = !this.s.gapOn; }
    else if (t.id === `${id}-mdemo`) this.s.muteDemo = /** @type {HTMLInputElement} */ (t).checked;
    else if (t.id === `${id}-unit`) this.s.unit = /** @type {any} */ (/** @type {HTMLSelectElement} */ (t).value);
    else if (t.dataset.k) {
      const v = Number(/** @type {HTMLInputElement} */ (t).value);
      /** @type {any} */ (this.s)[t.dataset.k] = /** @type {HTMLInputElement} */ (t).value.trim() === '' ? NaN : v;
    } else return;
    this.emit();
  }
  /** Field errors for the current settings (shown beside each field). */
  errors() {
    /** @type {Record<string,string>} */
    const e = this.s.kind === 'off' ? {} : validateProgram(this.program(true));
    if (this.s.gapOn) {
      if (!(Number.isInteger(this.s.audible) && this.s.audible >= 1 && this.s.audible <= 16)) e.audible = 'Use 1 to 16 bars.';
      if (!(Number.isInteger(this.s.silent) && this.s.silent >= 1 && this.s.silent <= 16)) e.silent = 'Use 1 to 16 bars.';
    }
    return e;
  }
  showErrors() {
    const e = this.errors();
    for (const k of ['start', 'target', 'step', 'every', 'audible', 'silent']) {
      const el = this.host.querySelector(`#${this.id}-${k}-e`), inp = this.host.querySelector(`#${this.id}-${k}`);
      if (el) el.textContent = e[k] || '';
      if (inp) inp.setAttribute('aria-invalid', String(!!e[k]));
    }
    return Object.keys(e).length === 0;
  }
  emit() { this.showErrors(); this.summary(); this.o.onChange({ ...this.s }); }
  /** @returns {TempoProgram} */
  program(raw = false) {
    const s = this.s;
    /** @type {TempoProgram} */
    const p = { kind: s.kind === 'oco' ? 'oco' : 'ramp', start: s.start, target: s.target, step: s.step, every: s.every, unit: this.o.cycles ? s.unit : 'bars' };
    if (raw) return p;
    return p;
  }
  /** Valid program or null (off / invalid). */
  activeProgram() { return this.s.kind !== 'off' && Object.keys(validateProgram(this.program(true))).length === 0 ? this.program() : null; }
  activeGap() { return this.s.gapOn && !this.errors().audible && !this.errors().silent ? { audible: this.s.audible, silent: this.s.silent, muteDemo: !!this.s.muteDemo } : null; }
  valid() { return Object.keys(this.errors()).length === 0; }
  summary() {
    const el = /** @type {HTMLElement} */ (this.host.querySelector(`#${this.id}-sum`));
    const s = this.s, unit = s.unit === 'cycles' && this.o.cycles ? (s.every === 1 ? 'phrase repeat' : 'phrase repeats') : (s.every === 1 ? 'bar' : 'bars');
    let t = '';
    if (s.kind !== 'off' && this.activeProgram()) {
      const p = /** @type {TempoProgram} */ (this.activeProgram());
      if (s.kind === 'ramp') t = `Starts at ${p.start} BPM and changes by ${p.step} every ${p.every} ${unit} until ${p.target}, then holds. Changes land on ${s.unit === 'cycles' && this.o.cycles ? 'the start of a phrase' : 'a bar line'}.`;
      else t = `Climbs from ${p.start} to ${p.target} BPM in steps of ${p.step}, then back down to ${p.start}: ${programLength(p)} steps of ${p.every} ${unit}, then it stops.`;
    }
    if (this.activeGap()) t += `${t ? ' ' : ''}Gap click: ${s.audible} bar${s.audible === 1 ? '' : 's'} with the click, then ${s.silent} silent; the beat keeps going underneath.`;
    el.textContent = t;
  }
  destroy() { this.scope.dispose(); }
}
