// @ts-check
/* One-line percussion notation as an SVG string (pure; no DOM).
   Draws noteheads, stems, flags, primary/secondary beams with beamlets, dots, rests,
   accents, ties, roll slashes, buzz "z", tuplet numbers, roll stroke counts, flam and
   drag grace notes with slurs, bar lines, repeat signs and the sticking letters.
   Every written note is a <g data-ev="eN">; every grace note a <g data-glyph="eNgK">. */

import { VALUE_BEAMS } from './ticks.js';
import { rollSlashes } from './pattern.js';

/** @typedef {import('./pattern.js').WrittenPhrase} WrittenPhrase */
/** @typedef {import('./pattern.js').WrittenEvent} WrittenEvent */

const Y = 76;            // staff line / notehead centre
const STEM = 36;         // stem length
const BEAM_H = 4.4, BEAM_GAP = 7;
const f1 = (/** @type {number} */ x) => Math.round(x * 10) / 10;
const esc = (/** @type {string} */ s) => String(s).replace(/[&<>"]/g, c => /** @type {Record<string,string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function line(/** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ x2, /** @type {number} */ y2, /** @type {string} */ cls) {
  return `<line class="${cls}" x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}"/>`;
}
function rect(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, cls = 'bm') {
  return `<rect class="${cls}" x="${f1(x)}" y="${f1(y)}" width="${f1(Math.max(w, 0.5))}" height="${f1(h)}"/>`;
}
function head(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ rx, /** @type {number} */ ry, /** @type {string} */ cls) {
  return `<ellipse class="${cls}" cx="${f1(x)}" cy="${f1(y)}" rx="${rx}" ry="${ry}" transform="rotate(-20 ${f1(x)} ${f1(y)})"/>`;
}

/** Horizontal space for a note, by duration, plus room for its grace notes. */
function noteWidth(/** @type {WrittenEvent} */ ev) {
  return Math.max(24, 30 * Math.pow(ev.dur / 240, 0.55)) + (ev.dots ? 6 : 0) + (ev.technique !== 'stroke' && ev.value <= 4 ? 6 : 0);
}
function graceWidth(/** @type {WrittenEvent} */ ev) { return ev.grace ? (ev.grace.kind === 'drag' ? 26 : 17) : 0; }

/**
 * @param {WrittenPhrase} p
 * @param {{barTicks:number, rollCount?:boolean, label?:string, sticking?:boolean}} opt
 * @returns {{svg:string, width:number, height:number, x:Record<string,number>}}
 */
export function renderNotation(p, opt) {
  const evs = p.events;
  const X = /** @type {number[]} */ ([]);
  let x = 30; // after the start repeat sign
  const barX = /** @type {number[]} */ ([]);
  evs.forEach((ev, i) => {
    if (i > 0 && ev.onset % opt.barTicks === 0) { barX.push(x + 2); x += 12; }
    else if (i > 0 && evs[i - 1].beam !== ev.beam) x += 7;
    x += graceWidth(ev);
    X[i] = x + 7;
    x += noteWidth(ev);
  });
  const width = Math.ceil(x + 26);
  const height = 120;
  const sx = (/** @type {number} */ i) => X[i] + 5.6; // stem x (stems up, right side of the head)
  const out = [];

  // Staff line, repeat signs, internal bar lines.
  out.push(line(8, Y, width - 8, Y, 'st'));
  out.push(rect(10, Y - 18, 3.2, 36, 'bar thick') + line(17, Y - 18, 17, Y + 18, 'bar') + `<circle class="dt" cx="22" cy="${Y - 6}" r="1.9"/><circle class="dt" cx="22" cy="${Y + 6}" r="1.9"/>`);
  for (const bx of barX) out.push(line(bx, Y - 18, bx, Y + 18, 'bar'));
  out.push(`<circle class="dt" cx="${width - 22}" cy="${Y - 6}" r="1.9"/><circle class="dt" cx="${width - 22}" cy="${Y + 6}" r="1.9"/>` + line(width - 17, Y - 18, width - 17, Y + 18, 'bar') + rect(width - 13.2, Y - 18, 3.2, 36, 'bar thick'));

  // Which notes are joined by beams: consecutive beamable notes in a beam group, rests break.
  /** @type {number[][]} */
  const runs = [];
  /** @type {boolean[]} */
  const beamed = [];
  for (const b of p.beams) {
    /** @type {number[]} */
    let run = [];
    for (const i of [...b, -1]) {
      const ok = i >= 0 && !evs[i].rest && VALUE_BEAMS[evs[i].value] >= 1;
      if (ok) { run.push(i); continue; }
      if (run.length > 1) { runs.push(run); run.forEach(j => { beamed[j] = true; }); }
      run = [];
    }
  }

  evs.forEach((ev, i) => {
    const nx = X[i], s0 = sx(i), top = Y - STEM;
    let g = `<g class="nt" data-ev="${ev.id}">`;
    g += `<rect class="hl" x="${f1(nx - 11 - graceWidth(ev))}" y="${Y - 62}" width="${f1(22 + graceWidth(ev))}" height="104" rx="6"/>`;
    if (ev.rest) {
      if (ev.value >= 8) {
        // Eighth rest: a dot with a hook and a slanted stem; 16th rests get a second hook.
        g += `<g class="rs"><circle cx="${f1(nx)}" cy="${Y - 5}" r="2.6"/><path d="M${f1(nx + 0.6)} ${Y - 3.5}Q${f1(nx + 4)} ${Y - 2} ${f1(nx + 6.4)} ${Y - 8}L${f1(nx + 1.2)} ${Y + 10}"/>`;
        if (ev.value >= 16) g += `<circle cx="${f1(nx - 1.4)}" cy="${Y + 2}" r="2.4"/><path d="M${f1(nx - 0.8)} ${Y + 3.4}Q${f1(nx + 2.6)} ${Y + 5} ${f1(nx + 4.4)} ${Y}"/>`;
        g += '</g>';
      } else {
        g += `<path class="rs qr" d="M${f1(nx - 2)} ${Y - 14}l5 6-4 5 5 6c-4-2-7 0-4 4-6-3-4-9 1-8l-4-5 4-5z"/>`;
      }
      g += `<text class="lt rest-l" x="${f1(nx)}" y="${Y + 34}">–</text>`;
      out.push(g + '</g>');
      return;
    }
    // Grace notes before the main note.
    if (ev.grace) g += graceSvg(ev, nx);
    g += head(nx, Y, 6.1, 4.4, ev.value <= 2 ? 'hd op' : 'hd');
    g += line(s0, Y - 1.5, s0, top, 'stem');
    if (ev.dots) g += `<circle class="dt" cx="${f1(nx + 10.5)}" cy="${Y - 2.5}" r="1.9"/>`;
    const lv = VALUE_BEAMS[ev.value];
    if (!beamed[i]) for (let k = 0; k < lv; k++) g += `<path class="fl" d="M${f1(s0)} ${f1(top + k * BEAM_GAP)}c1 6 9 7 8 15"/>`;
    // Roll slashes across the stem (below any beams or flags).
    const sl = rollSlashes(ev);
    const slBase = beamed[i] || lv ? Y - 10 - 0 : Y - 16;
    for (let k = 0; k < sl; k++) {
      const yy = slBase - k * 5.4 - (beamed[i] && lv >= 2 ? 0 : 0);
      g += line(s0 - 5, yy + 3, s0 + 5, yy - 3, 'sl');
    }
    if (ev.technique === 'buzz') g += `<path class="zz" d="M${f1(s0 - 4.5)} ${Y - 26}h9l-9 9h9"/>`;
    if (ev.accent) g += `<path class="ac" d="M${f1(nx - 5.5)} ${top - 15}L${f1(nx + 5.5)} ${top - 11}L${f1(nx - 5.5)} ${top - 7}"/>`;
    if (opt.sticking !== false) g += `<text class="lt l${ev.hand}" x="${f1(nx)}" y="${Y + 34}">${ev.hand}</text>`;
    out.push(g + '</g>');
  });

  // Beams: primary across each run, secondary per level with breaks and beamlets.
  for (const run of runs) {
    const top = Y - STEM;
    for (let lv = 1; lv <= 3; lv++) {
      const y = top + (lv - 1) * BEAM_GAP;
      run.forEach((a, j) => {
        if (VALUE_BEAMS[evs[a].value] < lv) return;
        const nb = j + 1 < run.length && VALUE_BEAMS[evs[run[j + 1]].value] >= lv && (lv === 1 || !evs[run[j + 1]].subBreak);
        const pb = j > 0 && VALUE_BEAMS[evs[run[j - 1]].value] >= lv && (lv === 1 || !evs[a].subBreak);
        if (nb) out.push(rect(sx(a) - 0.65, y, sx(run[j + 1]) - sx(a) + 1.3, BEAM_H));
        else if (!pb) {
          // Isolated shorter note inside a beam: a beamlet toward its rhythmic partner.
          const right = j === 0 ? true : j === run.length - 1 ? false : evs[run[j - 1]].dur <= evs[run[j + 1]].dur || !!evs[a].subBreak;
          out.push(rect(right ? sx(a) - 0.65 : sx(a) - 8.6, y, 9.25, BEAM_H));
        }
      });
    }
  }

  // Tuplet numbers, centred over their notes.
  for (const t of p.tuplets) {
    const cx = (sx(t.from) + sx(t.to)) / 2 - 3;
    const lift = evs.slice(t.from, t.to + 1).some(e => e.accent && Math.abs(X[e.index] - cx) < 12) ? 12 : 0;
    out.push(`<text class="tn" x="${f1(cx)}" y="${Y - STEM - 8 - lift}">${t.n}</text>`);
  }
  // Ties (written roll releases), under the noteheads.
  evs.forEach((ev, i) => {
    if (!ev.tie || i + 1 >= evs.length) return;
    const x1 = X[i] + 2, x2 = X[i + 1] - 3;
    out.push(`<path class="tie" d="M${f1(x1)} ${Y + 7}Q${f1((x1 + x2) / 2)} ${Y + 17} ${f1(x2)} ${Y + 7}"/>`);
  });
  // Stroke counts over numbered rolls (PAS prints 5, 6, 7 ... over each group).
  if (opt.rollCount) {
    for (const g of p.groups) {
      const first = g.events.find(k => evs[k].technique === 'roll');
      if (first == null) continue;
      const count = g.events.reduce((s, k) => s + (evs[k].rest ? 0 : evs[k].technique === 'roll' ? evs[k].dur / (evs[k].rollValue ? 3840 / evs[k].rollValue : 1) : 1), 0);
      const gx = X[g.events[0]] - (evs[g.events[0]].accent ? 2 : 0);
      out.push(`<text class="rcn" x="${f1(gx - 4)}" y="${Y - STEM - 9}">${count}</text>`);
    }
  }
  const label = opt.label ? ` aria-label="${esc(opt.label)}"` : '';
  return {
    svg: `<svg class="nsvg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img"${label}>${out.join('')}</svg>`,
    width, height, x: Object.fromEntries(evs.map((e, i) => [e.id, X[i]])),
  };
}

/** Grace notes: a slashed small eighth (flam) or two beamed small 16ths (drag), slurred to the main note. */
function graceSvg(/** @type {WrittenEvent} */ ev, /** @type {number} */ x) {
  const gr = /** @type {NonNullable<WrittenEvent['grace']>} */ (ev.grace);
  const h = gr.hands[0];
  let s = '';
  const gy = Y - 1;
  if (gr.kind === 'flam') {
    const gx = x - 14, gs = gx + 3.3;
    s += `<g class="gr" data-glyph="${ev.id}g0">${head(gx, gy, 3.7, 2.7, 'hd g')}${line(gs, gy - 2, gs, gy - 25, 'gst')}`;
    s += `<path class="fl" d="M${f1(gs)} ${gy - 25}c1 4 6 5 5 10"/>${line(gs - 4.2, gy - 11, gs + 5, gy - 19, 'gsl')}`;
    s += `<text class="lt g l${h}" x="${f1(gx)}" y="${Y + 33}">${h.toLowerCase()}</text></g>`;
    s += `<path class="tie" d="M${f1(gx - 1)} ${Y + 4}Q${f1((gx + x) / 2)} ${Y + 11} ${f1(x - 4)} ${Y + 5}"/>`;
  } else {
    const g1 = x - 23, g2 = x - 14, s1 = g1 + 3.3, s2 = g2 + 3.3;
    s += `<g class="gr" data-glyph="${ev.id}g0">${head(g1, gy, 3.7, 2.7, 'hd g')}${line(s1, gy - 2, s1, gy - 24, 'gst')}<text class="lt g l${h}" x="${f1(g1)}" y="${Y + 33}">${h.toLowerCase()}</text></g>`;
    s += `<g class="gr" data-glyph="${ev.id}g1">${head(g2, gy, 3.7, 2.7, 'hd g')}${line(s2, gy - 2, s2, gy - 24, 'gst')}<text class="lt g l${h}" x="${f1(g2 + 1)}" y="${Y + 33}">${h.toLowerCase()}</text></g>`;
    s += rect(s1 - 0.3, gy - 25, s2 - s1 + 0.6, 2.3) + rect(s1 - 0.3, gy - 21, s2 - s1 + 0.6, 2.3);
    s += `<path class="tie" d="M${f1(g1 - 1)} ${Y + 4}Q${f1((g1 + x) / 2)} ${Y + 12} ${f1(x - 4)} ${Y + 5}"/>`;
  }
  return s;
}
