// @ts-check
/* Small DOM helpers shared by every view. */

/** Escape text for HTML. */
export function esc(/** @type {any} */ s) {
  return String(s ?? '').replace(/[&<>"']/g, c => /** @type {Record<string,string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** @param {string} sel @param {ParentNode} [root] @returns {any} */
export const $ = (sel, root = document) => root.querySelector(sel);
/** @param {string} sel @param {ParentNode} [root] @returns {any[]} */
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/**
 * addEventListener returning a remover.
 * @param {EventTarget} el @param {string} type @param {(e:any) => void} fn @param {AddEventListenerOptions|boolean} [opt]
 */
export function on(el, type, fn, opt) { el.addEventListener(type, fn, opt); return () => el.removeEventListener(type, fn, opt); }

/** Collects cleanup functions for a view or component. */
export class Scope {
  constructor() { /** @type {(() => void)[]} */ this.fns = []; }
  add(/** @type {() => void} */ fn) { this.fns.push(fn); return fn; }
  on(/** @type {EventTarget} */ el, /** @type {string} */ type, /** @type {(e:any) => void} */ fn, /** @type {any} */ opt) { return this.add(on(el, type, fn, opt)); }
  dispose() { while (this.fns.length) { try { /** @type {() => void} */ (this.fns.pop())(); } catch (e) { console.error(e); } } }
}

export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

let liveEl = /** @type {HTMLElement|null} */ (null);
/** Polite announcement for state changes (never per stroke). */
export function announce(/** @type {string} */ msg) {
  if (!liveEl) liveEl = document.getElementById('live');
  if (!liveEl) return;
  liveEl.textContent = '';
  setTimeout(() => { if (liveEl) liveEl.textContent = msg; }, 30);
}

let toastTimer = 0;
export function toast(/** @type {string} */ msg) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { if (t) t.hidden = true; }, 3500);
}

/** Page title and description for the current view. */
export function setMeta(/** @type {string} */ title, /** @type {string} */ description) {
  document.title = title ? `${title} · Rums` : 'Rums · Drum rudiments, metronome and practice';
  const m = document.querySelector('meta[name="description"]');
  if (m && description) m.setAttribute('content', description);
}

/** True when a key press belongs to a form field, editable region, button or slider. */
export function isTypingTarget(/** @type {EventTarget|null} */ t) {
  const el = /** @type {HTMLElement|null} */ (t);
  if (!el || !el.tagName) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') return true;
  const role = el.getAttribute('role');
  return role === 'slider' || role === 'textbox' || role === 'spinbutton';
}

/** Focused element that handles Space/Enter itself (buttons, links, summaries). */
export function isActivationTarget(/** @type {EventTarget|null} */ t) {
  const el = /** @type {HTMLElement|null} */ (t);
  if (!el || !el.tagName) return false;
  return ['BUTTON', 'A', 'SUMMARY'].includes(el.tagName) || el.getAttribute('role') === 'button';
}

export const ICONS = {
  play: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor"/></svg>',
  pause: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z" fill="currentColor"/></svg>',
  stop: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="5.5" y="5.5" width="13" height="13" rx="1.5" fill="currentColor"/></svg>',
  prev: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  next: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  starOn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  sound: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 010 7M18 6a8.5 8.5 0 010 12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  mute: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  logo: '<svg viewBox="0 0 32 32" aria-hidden="true"><ellipse cx="16" cy="19" rx="12.5" ry="6.5" fill="#22313f"/><ellipse cx="16" cy="17.5" rx="12.5" ry="6.5" fill="#5d7896"/><ellipse cx="16" cy="17.5" rx="7" ry="3.4" fill="#4f6680"/><path d="M4 4.5l11.2 12" stroke="#1c6bb0" stroke-width="2.6" stroke-linecap="round"/><path d="M28 4.5L16.8 16.5" stroke="#b04c14" stroke-width="2.6" stroke-linecap="round"/></svg>',
};

/** Sticking preview as coloured letters (graces small, accents marked). */
export function stickHTML(/** @type {{hand:string, level:string}[]} */ strokes) {
  const acc = strokes.some(s => s.level === 'accent');
  return `<span class="stk${acc ? ' withacc' : ''}" aria-hidden="true">${strokes.map(s => {
    const g = s.level === 'grace';
    return `<span class="h${s.hand}${g ? ' g' : ''}${s.level === 'accent' ? ' a' : ''}">${s.hand}</span>`;
  }).join('')}</span>`;
}

/** Spoken version of a sticking, for screen readers. */
export function stickLabel(/** @type {{hand:string, level:string}[]} */ strokes) {
  return strokes.map(s => (s.level === 'grace' ? `grace ${s.hand}` : s.level === 'accent' ? `accented ${s.hand}` : s.hand)).join(', ');
}

export function fmtTime(/** @type {number} */ sec) {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
