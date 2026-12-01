// @ts-check
/* Entry point: hash routing (works on any static host and survives refreshes of any
   lesson URL), the header sound panel, and the audio status banner. */

import { transport, audio, ready, store } from './app.js';
import { BY_ID, LIBRARY_ERRORS } from './data/library.js';
import { Mixer } from './ui/controls.js';
import { ICONS } from './ui/dom.js';
import { mountLibrary } from './ui/library.js';
import { mountLesson } from './ui/lesson.js';
import { mountMetronome } from './ui/metronome.js';
import { mountPractice } from './ui/practice.js';
import { mountBasics } from './ui/basics.js';
import { mountHome, mountHelp, mountNotFound } from './ui/pages.js';
import { mountPieces, mountPiece, BY_PIECE } from './ui/pieces.js';

const view = /** @type {HTMLElement} */ (document.getElementById('view'));
/** @type {() => void} */
let cleanup = () => {};
let first = true;

const BASICS = ['setup', 'grip', 'stroke', 'sticking', 'test', 'kit', 'beat', 'routine'];

/** Old First Sticks links (#r-flam, #rudiments, #grip) keep working. */
function legacy(/** @type {string} */ h) {
  if (h.startsWith('r-') && BY_ID.has(h.slice(2))) return `/rudiments/${h.slice(2)}`;
  if (h === 'rudiments') return '/rudiments';
  if (h === 'top') return '/basics';
  if (BASICS.includes(h)) return `/basics/${h}`;
  return null;
}

function parse() {
  let h = location.hash.slice(1);
  try { h = decodeURIComponent(h); } catch (_) { /* keep raw */ }
  if (!h.startsWith('/')) {
    const to = legacy(h);
    if (to) { history.replaceState(null, '', `#${to}`); h = to; }
    else if (h === '') h = '/';
  }
  const [path, qs = ''] = h.split('?');
  /** @type {Record<string,string>} */
  const query = Object.fromEntries(new URLSearchParams(qs));
  return { path: path.replace(/\/+$/, '') || '/', query };
}

function route() {
  const { path, query } = parse();
  const parts = path.split('/').filter(Boolean);
  try { cleanup(); } catch (e) { console.error(e); }
  // Leaving a page always silences it, including notes already queued.
  transport.stop('route');
  view.innerHTML = '';
  let nav = '';
  let section = '';
  if (parts.length === 0 || (parts[0] === 'start-here' && parts.length === 1)) { cleanup = mountHome(view, parts[0]); nav = 'home'; section = parts[0] || ''; }
  else if (parts[0] === 'rudiments' && parts.length === 1) { cleanup = mountLibrary(view, query); nav = 'rudiments'; }
  else if (parts[0] === 'rudiments' && parts.length === 2 && BY_ID.has(parts[1])) { cleanup = mountLesson(view, /** @type {any} */ (BY_ID.get(parts[1]))); nav = 'rudiments'; }
  else if (parts[0] === 'pieces' && parts.length === 1) { cleanup = mountPieces(view); nav = 'pieces'; }
  else if (parts[0] === 'pieces' && parts.length === 2 && BY_PIECE.has(parts[1])) { cleanup = mountPiece(view, /** @type {any} */ (BY_PIECE.get(parts[1]))); nav = 'pieces'; }
  else if (parts[0] === 'metronome' && parts.length === 1) { cleanup = mountMetronome(view); nav = 'metronome'; }
  else if (parts[0] === 'practice' && parts.length === 1) { cleanup = mountPractice(view, query); nav = 'practice'; }
  else if (parts[0] === 'basics' && (parts.length === 1 || (parts.length === 2 && BASICS.includes(parts[1])))) { section = parts[1] || ''; cleanup = mountBasics(view, section); nav = 'basics'; }
  else if (parts[0] === 'help' && parts.length <= 2) { section = parts[1] || ''; cleanup = mountHelp(view, section); nav = 'help'; }
  else { cleanup = mountNotFound(view, path); }
  document.querySelectorAll('.mainnav a').forEach(a => {
    if (/** @type {HTMLElement} */ (a).dataset.nav === nav) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  if (!section) window.scrollTo(0, 0);
  // Move focus to the new page heading for keyboard and screen-reader users (not on first load).
  const h1 = /** @type {HTMLElement|null} */ (view.querySelector('h1'));
  if (h1 && !first) h1.focus({ preventScroll: !!section });
  first = false;
}

/* ---------- header sound panel ---------- */
const soundBtn = /** @type {HTMLButtonElement} */ (document.getElementById('sound-btn'));
const soundPanel = /** @type {HTMLElement} */ (document.getElementById('sound-panel'));
let mixer = /** @type {Mixer|null} */ (null);
function setSoundOpen(/** @type {boolean} */ on) {
  soundPanel.hidden = !on;
  soundBtn.setAttribute('aria-expanded', String(on));
  if (on && !mixer) mixer = new Mixer(/** @type {HTMLElement} */ (soundPanel.querySelector('.mixhost')));
  if (on) /** @type {HTMLElement|null} */ (soundPanel.querySelector('input'))?.focus();
}
soundBtn.addEventListener('click', () => { ready(); setSoundOpen(soundPanel.hidden); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !soundPanel.hidden) { e.stopPropagation(); setSoundOpen(false); soundBtn.focus(); } }, true);
document.addEventListener('click', e => { if (!soundPanel.hidden && !soundPanel.contains(/** @type {Node} */ (e.target)) && !soundBtn.contains(/** @type {Node} */ (e.target))) setSoundOpen(false); });
const syncSoundIcon = () => { soundBtn.innerHTML = `${audio.mix.masterMute ? ICONS.mute : ICONS.sound}<span class="sr">Sound settings</span>`; };
syncSoundIcon();
store.onChange(syncSoundIcon);

/* ---------- audio status ---------- */
const banner = /** @type {HTMLElement} */ (document.getElementById('audio-banner'));
const bannerText = /** @type {HTMLElement} */ (banner.querySelector('p'));
function showAudio(/** @type {string} */ s) {
  if (s === 'running' || s === 'idle') { banner.hidden = true; return; }
  banner.hidden = false;
  bannerText.textContent = s === 'unavailable'
    ? 'This browser cannot play Web Audio. The notation, strip and pad still run in time, silently.'
    : s === 'interrupted'
      ? 'Audio was interrupted (for example by a call or another app). Playback paused. Press Enable sound, then Play.'
      : 'The browser is blocking sound. Press Enable sound; on a phone, also check that silent mode is off.';
  /** @type {HTMLElement} */ (banner.querySelector('button')).hidden = s === 'unavailable';
}
audio.onStatus(showAudio);
/** @type {HTMLElement} */ (banner.querySelector('button')).addEventListener('click', async () => { const ok = await ready(); if (ok === 'sound') banner.hidden = true; });

if (LIBRARY_ERRORS.length) console.error('Rudiment data problems:', LIBRARY_ERRORS);

// Read-only handles for automated browser checks (no secrets: the same objects the page already uses).
/** @type {any} */ (window).rumsDebug = { transport, audio, store, BY_ID };

window.addEventListener('hashchange', route);
route();
document.documentElement.classList.add('ready');
