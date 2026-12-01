// @ts-check
/* Kit-orchestration example for a lesson: a bar of time and then the rudiment as a fill,
   or the rudiment split between cymbal and snare as a groove. Built from the same
   compiled strokes as the lesson, played through the shared transport. */

import { esc, Scope, ICONS, announce } from './dom.js';
import { TempoControl } from './controls.js';
import { meter as mkMeter } from '../music/ticks.js';
import { Plan } from '../engine/plan.js';
import { transport, audio, ready, setController, clearController } from '../app.js';

/** @typedef {import('../data/library.js').Rudiment} Rudiment */
/** @typedef {import('../engine/plan.js').TrackEvent} TrackEvent */

const VOICE_NAME = /** @type {Record<string,string>} */ ({ sn: 'Snare', hh: 'Hi-hat', rd: 'Ride', cr: 'Crash', k: 'Kick', t1: 'Tom 1', t2: 'Tom 2', ft: 'Floor tom' });

/**
 * @param {Rudiment} r @param {'R'|'L'} lead
 * @returns {{track: import('../engine/plan.js').Track, meter: import('../music/ticks.js').Meter, sections: {start:number,end:number,label:string}[]}}
 */
export function kitExample(r, lead) {
  const c = r.compiled(lead);
  const style = r.kit.style;
  const m = r.meterInfo.compound ? mkMeter('12/8') : r.meterInfo.id === '3/4' ? mkMeter('3/4') : mkMeter('4/4');
  const bar = m.barTicks, len = c.written.length;
  const fillBars = Math.max(1, Math.ceil(len / bar));
  const fillLen = fillBars * bar;
  const reps = Math.max(1, Math.floor(fillLen / len));
  /** @type {TrackEvent[]} */
  const events = [];
  const groove = style.startsWith('split-');
  const time = groove ? 0 : bar;
  // The rudiment, repeated to fill the fill (or groove) section.
  let accIdx = 0;
  const TOMS = ['t1', 't2', 'ft'];
  for (let k = 0; k < reps; k++) {
    /** @type {Record<string,string>} */
    const voiceOf = {};
    for (const s of c.strokes.filter(x => x.level !== 'grace')) {
      const at = k * len + s.tick;
      let v = 'sn';
      if (style === 'around') v = ['sn', 't1', 't2', 'ft'][Math.min(3, Math.floor((at / fillLen) * 4))];
      else if (style === 'accents' && s.level === 'accent') v = TOMS[accIdx++ % 3];
      else if (groove) v = s.hand === 'R' ? { 'split-hh': 'hh', 'split-ride': 'rd', 'split-ft': 'ft' }[style] || 'hh' : 'sn';
      voiceOf[s.sourceId] = voiceOf[s.sourceId] || v;
      events.push({ tick: time + at, hand: s.hand, level: s.level, voice: v, technique: s.technique, dur: s.dur, stroke: s });
    }
    for (const s of c.strokes.filter(x => x.level === 'grace')) {
      events.push({ tick: time + k * len + s.tick, hand: s.hand, level: 'grace', voice: voiceOf[s.sourceId] || 'sn', graceRank: s.graceRank, technique: 'grace', stroke: s });
    }
  }
  // Kick under a groove, or a bar of time before a fill.
  const beats = m.beatsPerBar;
  if (groove) {
    for (let b = 0; b < fillBars * beats; b++) if (m.compound || b % 2 === 0) events.push({ tick: b * m.beatTicks, hand: 'F', level: 'accent', voice: 'k' });
  } else {
    const eighth = 480;
    for (let t = 0; t < bar; t += eighth) events.push({ tick: t, hand: 'R', level: t === 0 ? 'accent' : 'tap', voice: t === 0 ? 'cr' : 'hh' });
    const snareBeats = m.id === '3/4' ? [1, 2] : m.compound ? [1, 3] : [1, 3];
    for (const b of snareBeats) events.push({ tick: b * m.beatTicks, hand: 'L', level: 'accent', voice: 'sn' });
    for (const b of (m.id === '3/4' ? [0] : [0, 2])) events.push({ tick: b * m.beatTicks, hand: 'F', level: 'accent', voice: 'k' });
  }
  events.sort((a, b) => a.tick - b.tick || (b.graceRank || 0) - (a.graceRank || 0));
  const total = time + fillLen;
  const sections = groove ? [{ start: 0, end: total, label: 'Groove' }] : [{ start: 0, end: bar, label: 'Time' }, { start: bar, end: total, label: fillBars > 1 ? `Fill (${fillBars} bars)` : 'Fill' }];
  // Fill leftover space (phrase shorter than the fill) stays silent: the rests are real time.
  return { track: { length: total, events, groups: [{ start: 0, end: total }] }, meter: m, sections };
}

export class KitDemo {
  /** @param {HTMLElement} host @param {Rudiment} r @param {() => 'R'|'L'} lead */
  constructor(host, r, lead) {
    this.host = host; this.r = r; this.leadFn = lead;
    this.owner = `kit-${r.id}`;
    this.scope = new Scope();
    this.bpm = Math.max(50, Math.min(100, r.bpm + 10));
    host.innerHTML = `<div class="tool">
      <div class="controls"><div data-k="tempo"></div>
        <label class="check"><input type="checkbox" data-k="click" checked> Metronome</label>
        <button type="button" class="btn" data-k="play">${ICONS.play}<span>Play on the kit</span></button></div>
      <p class="dim" data-k="how">Each column is one moment in time: R and L are your hands, F is your right foot, and the label names the drum.</p>
      <div class="phr" data-k="grid" aria-hidden="true"></div>
      <p class="readout" data-k="st" aria-live="polite"></p></div>`;
    const q = (/** @type {string} */ k) => /** @type {any} */ (host.querySelector(`[data-k="${k}"]`));
    this.el = { grid: q('grid'), st: q('st'), play: q('play'), click: q('click') };
    this.tempo = new TempoControl(q('tempo'), { value: this.bpm, beatUnit: r.meterInfo.compound ? 'dotted-quarter' : 'quarter', onChange: v => { this.bpm = v; if (transport.owner === this.owner) transport.setTempo(v); } });
    this.scope.on(this.el.play, 'click', () => this.toggle());
    this.scope.on(this.el.click, 'change', () => { if (transport.owner === this.owner && transport.run) transport.refresh(this.plan()); });
    this.scope.add(transport.on(e => { if (e.type === 'stop' && e.owner === this.owner) this.stopped(); }));
    this.build();
  }
  build() {
    this.ex = kitExample(this.r, this.leadFn());
    const cols = new Map();
    for (const e of this.ex.track.events) { if (!cols.has(e.tick)) cols.set(e.tick, []); cols.get(e.tick).push(e); }
    const ticks = [...cols.keys()].sort((a, b) => a - b);
    this.colOf = new Map(ticks.map((t, i) => [t, i]));
    let h = '', sec = 0;
    ticks.forEach((t, i) => {
      while (sec < this.ex.sections.length && this.ex.sections[sec].start <= t) { h += `<span class="pbl">${esc(this.ex.sections[sec].label)}</span>`; sec++; }
      const beat = t % this.ex.meter.beatTicks === 0 ? String(Math.floor((t % this.ex.meter.barTicks) / this.ex.meter.beatTicks) + 1) : '';
      const evs = cols.get(t).slice().sort((/** @type {any} */ a, /** @type {any} */ b) => (a.level === 'grace' ? 0 : 1) - (b.level === 'grace' ? 0 : 1) || 'RLF'.indexOf(a.hand) - 'RLF'.indexOf(b.hand));
      h += `<div class="pc" data-c="${i}"><i class="c">${beat || ' '}</i>${evs.map((/** @type {any} */ e) => `<span class="pl h${e.hand} ${e.level === 'accent' ? 'acc' : e.level}">${e.hand}${e.level !== 'grace' && VOICE_NAME[e.voice] ? `<small>${VOICE_NAME[e.voice]}</small>` : ''}</span>`).join('')}</div>`;
    });
    this.el.grid.innerHTML = h;
    this.cells = this.el.grid.querySelectorAll('.pc');
  }
  plan() {
    return new Plan({ meter: this.ex.meter, track: this.ex.track, countInBars: 1, click: { on: this.el.click.checked, sub: 1, beats: Array.from({ length: this.ex.meter.beatsPerBar }, (_, i) => (i ? 'normal' : 'accent')), subs: [] } });
  }
  async toggle() {
    if (transport.owner === this.owner) { transport.stop('user'); this.stopped(); return; }
    this.build();
    await ready();
    audio.setRunMode(true, true);
    transport.start(this.plan(), this.bpm, this.owner);
    setController({ owner: this.owner, pause: () => { transport.stop('pause'); this.stopped(); } });
    this.el.play.innerHTML = `${ICONS.stop}<span>Stop</span>`;
    this.el.st.textContent = this.ex.sections.length > 1 ? 'One bar of time, then the fill. It loops until you stop it.' : 'Groove: it loops until you stop it.';
    announce('Kit example playing');
    const tick = () => {
      if (transport.owner !== this.owner || !transport.run) return;
      const vt = transport.visualNow();
      let col = -1;
      for (const e of transport.run.planned) if (e.type === 'note' && e.attack <= vt && e.ev && e.ev.level !== 'grace') col = this.colOf.get(e.pos ?? -1) ?? col;
      if (col !== this.col) { this.cells[this.col]?.classList.remove('on'); this.cells[col]?.classList.add('on'); this.col = col; }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
  stopped() {
    cancelAnimationFrame(this.raf);
    clearController(this.owner);
    this.cells?.[this.col]?.classList.remove('on');
    this.col = -1;
    this.el.play.innerHTML = `${ICONS.play}<span>Play on the kit</span>`;
    this.el.st.textContent = '';
  }
  destroy() { if (transport.owner === this.owner) transport.stop('leave'); cancelAnimationFrame(this.raf); this.tempo.destroy(); this.scope.dispose(); }
}
