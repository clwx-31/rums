// @ts-check
/* Animated practice pad seen from the drummer's seat: left stick on the left, right on the right.
   Stick height is computed every frame from the transport's scheduled strokes, so the
   preparation leads into the impact and the impact coincides with the scheduled attack.
   It is a schematic teaching aid, not a model of grip or wrist motion. */

import { esc, reducedMotion } from './dom.js';

/**
 * @typedef {object} VisStroke
 * @property {number} attack     clock time of the attack
 * @property {'R'|'L'} hand
 * @property {'grace'|'tap'|'accent'} level
 * @property {string} [technique]
 * @property {number} [run]
 * @property {number} [runPos]
 * @property {string} [graceKind]
 * @property {number} [sub]
 * @property {number} [buzzSec]  length of a buzz stroke
 * @property {string} key        unique per scheduled stroke
 */

const REST = { L: { hx: 34, hy: 206, tx: 128, ty: 116 }, R: { hx: 266, hy: 206, tx: 172, ty: 116 } };
const LIFT = 74; // px of tip travel at full height

/** Prep height for a stroke (0..1): accents high, taps low, grace notes barely off the pad. */
export function strokeHeight(/** @type {VisStroke} */ s) {
  if (s.level === 'grace') return 0.12;
  if (s.technique === 'buzz') return s.level === 'accent' ? 0.55 : 0.3;
  let h = s.level === 'accent' ? 1 : 0.38;
  if ((s.technique === 'roll' && (s.sub || 0) % 2 === 1) || (s.run && s.run > 1 && (s.runPos || 0) > 0)) h *= 0.6; // rebound strokes of doubles/triples
  return h;
}

/** Name shown for the technique of a stroke. */
export function techniqueName(/** @type {VisStroke} */ s) {
  if (s.level === 'grace') return s.graceKind === 'drag' ? 'Drag grace' : 'Flam grace';
  if (s.technique === 'buzz') return 'Buzz';
  if (s.technique === 'roll') return 'Double (roll)';
  if (s.run === 2) return 'Double';
  if (s.run === 3) return 'Triple';
  if (s.run && s.run > 3) return `${s.run} in a row`;
  return 'Single';
}

export class PadView {
  /** @param {HTMLElement} host */
  constructor(host) {
    this.host = host;
    this.reduced = reducedMotion();
    host.classList.add('padviz');
    host.innerHTML = `<svg viewBox="0 0 300 226" role="img" aria-label="Practice pad from the drummer's seat. Left stick on the left, right stick on the right. A schematic guide, not a model of grip or wrist technique.">
      <ellipse class="pad-rim" cx="150" cy="128" rx="108" ry="50"/>
      <ellipse class="pad-top" cx="150" cy="120" rx="106" ry="48"/>
      <ellipse class="pad-gum" cx="150" cy="118" rx="64" ry="29"/>
      <g class="ripples"></g>
      <ellipse class="shadow" data-sh="L" cx="${REST.L.tx}" cy="${REST.L.ty + 2}" rx="9" ry="3.5"/>
      <ellipse class="shadow" data-sh="R" cx="${REST.R.tx}" cy="${REST.R.ty + 2}" rx="9" ry="3.5"/>
      <g data-stick="L"><path class="stickL" d=""/><ellipse class="tip" rx="5" ry="3.6"/></g>
      <g data-stick="R"><path class="stickR" d=""/><ellipse class="tip" rx="5" ry="3.6"/></g>
      <circle class="hand-ind" data-ind="L" cx="34" cy="206" r="13"/>
      <circle class="hand-ind" data-ind="R" cx="266" cy="206" r="13"/>
      <text class="handlab L" x="34" y="210.5" text-anchor="middle">L</text>
      <text class="handlab R" x="266" y="210.5" text-anchor="middle">R</text>
      <text class="handlab L" x="56" y="222" font-size="10">left hand</text>
      <text class="handlab R" x="244" y="222" font-size="10" text-anchor="end">right hand</text>
    </svg>`;
    const q = (/** @type {string} */ s) => /** @type {any} */ (host.querySelector(s));
    this.el = {
      L: { stick: q('[data-stick="L"] path'), tip: q('[data-stick="L"] .tip'), sh: q('[data-sh="L"]'), ind: q('[data-ind="L"]') },
      R: { stick: q('[data-stick="R"] path'), tip: q('[data-stick="R"] .tip'), sh: q('[data-sh="R"]'), ind: q('[data-ind="R"]') },
    };
    this.ripples = q('.ripples');
    /** @type {Record<string,string>} */
    this.seen = { L: '', R: '' };
    this.onTech = /** @type {(name:string, hand:string, level:string) => void} */ (() => {});
    this.drawHand('L', 0.32);
    this.drawHand('R', 0.32);
  }

  /** Draw one stick at height h (0 = tip on the pad, 1 = full accent height). */
  drawHand(/** @type {'L'|'R'} */ hand, /** @type {number} */ h) {
    const r = REST[hand], e = this.el[hand];
    const hh = this.reduced ? 0.32 : Math.max(0, Math.min(1.1, h));
    const tx = r.tx + (r.hx - r.tx) * 0.1 * hh, ty = r.ty - LIFT * hh;
    // Tapered stick: thick at the hand, thin at the tip.
    const dx = tx - r.hx, dy = ty - r.hy, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    const w0 = 5.2, w1 = 2.2;
    e.stick.setAttribute('d', `M${(r.hx + nx * w0).toFixed(1)} ${(r.hy + ny * w0).toFixed(1)}L${(tx + nx * w1).toFixed(1)} ${(ty + ny * w1).toFixed(1)}L${(tx - nx * w1).toFixed(1)} ${(ty - ny * w1).toFixed(1)}L${(r.hx - nx * w0).toFixed(1)} ${(r.hy - ny * w0).toFixed(1)}Z`);
    e.tip.setAttribute('cx', tx.toFixed(1));
    e.tip.setAttribute('cy', ty.toFixed(1));
    const s = 1 - Math.min(0.7, hh * 0.65);
    e.sh.setAttribute('rx', (9 * s).toFixed(1));
    e.sh.setAttribute('ry', (3.5 * s).toFixed(1));
    e.sh.setAttribute('opacity', (0.32 - hh * 0.18).toFixed(2));
  }

  /** Impact marker: size by dynamic; flams and drags show small rings before the main one. */
  impact(/** @type {VisStroke} */ s) {
    const r = REST[s.hand];
    this.el[s.hand].ind.classList.add('on');
    clearTimeout(/** @type {any} */ (this)[`t${s.hand}`]);
    /** @type {any} */ (this)[`t${s.hand}`] = setTimeout(() => this.el[s.hand].ind.classList.remove('on'), s.level === 'grace' ? 70 : 140);
    this.onTech(techniqueName(s), s.hand, s.level);
    if (this.reduced) return;
    const size = s.level === 'accent' ? 24 : s.level === 'grace' ? 8 : 14;
    const add = (/** @type {number} */ delay, /** @type {number} */ sz, /** @type {number} */ op) => {
      const c = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
      c.setAttribute('class', 'ripple');
      c.setAttribute('cx', String(r.tx)); c.setAttribute('cy', String(r.ty + 1));
      c.setAttribute('rx', String(sz)); c.setAttribute('ry', String(sz * 0.45));
      this.ripples.appendChild(c);
      const a = c.animate([{ opacity: op, transform: 'scale(.35)' }, { opacity: 0, transform: 'scale(1)' }], { duration: 260, delay, easing: 'ease-out', fill: 'forwards' });
      /** @type {any} */ (c.style).transformBox = 'fill-box'; c.style.transformOrigin = 'center';
      a.onfinish = () => c.remove();
    };
    if (s.technique === 'buzz' && s.buzzSec) {
      const n = Math.max(3, Math.min(9, Math.round(s.buzzSec / 0.03)));
      for (let k = 0; k < n; k++) add(k * (s.buzzSec / n) * 1000, 9 - k * 0.5, 0.75 * Math.pow(0.85, k));
    } else add(0, size, s.level === 'grace' ? 0.6 : 0.95);
    while (this.ripples.childNodes.length > 24) this.ripples.firstChild.remove();
  }

  /**
   * Render the frame for clock time `now` from scheduled strokes (sorted by attack).
   * @param {number} now @param {VisStroke[]} strokes
   */
  frame(now, strokes) {
    for (const hand of /** @type {const} */ (['L', 'R'])) {
      let prev = null, next = null;
      for (const s of strokes) {
        if (s.hand !== hand) continue;
        if (s.attack <= now) prev = s; else { next = s; break; }
      }
      if (prev && prev.key !== this.seen[hand] && now - prev.attack < 0.25) { this.seen[hand] = prev.key; this.impact(prev); }
      this.drawHand(hand, heightAt(now, prev, next));
    }
  }

  /** Static pose for step mode: the stroking hand at the pad, the other at rest. */
  pose(/** @type {VisStroke|null} */ s) {
    this.drawHand('L', s && s.hand === 'L' ? 0 : 0.32);
    this.drawHand('R', s && s.hand === 'R' ? 0 : 0.32);
    if (s) this.impact(s);
  }

  rest() { this.drawHand('L', 0.32); this.drawHand('R', 0.32); this.seen = { L: '', R: '' }; }
}

const easeOut = (/** @type {number} */ x) => 1 - (1 - x) * (1 - x);

/**
 * Stick height at time t between the previous and next strokes of one hand.
 * Rebound after an attack, hold at the next stroke's preparation height, then an
 * accelerating downstroke that reaches the pad exactly at the next attack.
 * @param {number} t @param {VisStroke|null} prev @param {VisStroke|null} next
 */
export function heightAt(t, prev, next) {
  const restH = 0.32;
  if (prev && prev.technique === 'buzz' && prev.buzzSec && t - prev.attack < prev.buzzSec) {
    const x = t - prev.attack;
    return 0.03 + 0.04 * Math.abs(Math.sin(x * 90)) * Math.exp(-x * 8);
  }
  if (!next) {
    if (!prev) return restH;
    const x = Math.min(1, (t - prev.attack) / 0.14);
    return restH * easeOut(x);
  }
  const D = prev ? next.attack - prev.attack : 0.8;
  const scale = Math.pow(Math.min(1, D / 0.24), 0.6);
  const H = Math.max(0.05, strokeHeight(next) * scale);
  const down = Math.min(0.12, 0.45 * D), up = Math.min(0.11, 0.45 * D);
  const toNext = next.attack - t;
  if (toNext < down) { const x = toNext / down; return H * x * x; }
  if (prev && t - prev.attack < up) return H * easeOut((t - prev.attack) / up);
  return H;
}

export { esc };
