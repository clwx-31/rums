// @ts-check
/* Home, Help and Not found. */

import { esc, setMeta, stickHTML, stickLabel } from './dom.js';
import { LIBRARY, BY_ID, START_HERE, FAMILIES, BASICS_LESSONS } from '../data/library.js';
import { store } from '../app.js';
import { STATUS_NAMES } from '../store.js';
import { legendHTML } from './legend.js';

/** @param {HTMLElement} root @param {string} [section] */
export function mountHome(root, section) {
  setMeta('', 'Rums: learn and practise all 40 PAS drum rudiments with synchronized notation, an animated practice pad, slow and step-by-step playback, a metronome and daily practice sessions.');
  const last = store.data.prefs.lastLesson ? BY_ID.get(store.data.prefs.lastLesson) : null;
  const steps = START_HERE.map((s, i) => {
    if (s.ref.startsWith('basics:')) {
      const k = s.ref.slice(7);
      return `<li><a class="pcard main" href="#/basics/${k}"><span class="eyebrow">Step ${i + 1} · First Sticks</span><b>Basic stroke control</b><span class="adds">${esc(s.adds)}</span><span class="note">Lessons: ${esc(BASICS_LESSONS.grip)}, ${esc(BASICS_LESSONS[k])}</span></a></li>`;
    }
    const r = /** @type {any} */ (BY_ID.get(s.ref)), st = store.statusOf(r.id);
    const strokes = r.compiled('R').strokes;
    return `<li><a class="pcard${i < 6 ? ' main' : ''}" href="#/rudiments/${r.id}"><span class="eyebrow">Step ${i + 1} · PAS #${r.n}</span><b>${esc(r.name)}</b><span aria-label="Sticking: ${esc(stickLabel(strokes.slice(0, 16)))}">${stickHTML(strokes.slice(0, 16))}</span><span class="adds">Adds: ${esc(s.adds)}</span><span class="note">${STATUS_NAMES[st]}</span></a></li>`;
  }).join('');
  root.innerHTML = `<div class="wrap">
    <section class="hero">
      <span class="eyebrow">Drum rudiments · metronome · practice</span>
      <h1 tabindex="-1">Rums</h1>
      <p class="lede">Pick any of the 40 standard drum rudiments and see exactly how it goes: real notation, every stroke spelled out, an animated pad showing which hand plays and how high, all in time with the sound. Slow it down, step through it, then practise with the metronome.</p>
      <div class="row"><a class="btn" href="#/rudiments">Browse the 40 rudiments</a><a class="btn ghost" href="#/metronome">Metronome</a><a class="btn ghost" href="#/practice">Practice session</a></div>
      ${last ? `<p>Continue: <a href="#/rudiments/${last.id}"><b>#${last.n} ${esc(last.name)}</b></a></p>` : ''}
    </section>
    <section class="section" id="start-here" aria-labelledby="sh-h"><h2 id="sh-h">Start here</h2>
      <p>A suggested order for a beginner, one new skill at a time. It is a guide, not a gate: every rudiment is open from the start.</p>
      <ol class="path">${steps}</ol>
      <p class="note">After these, sort the library by <a href="#/rudiments">suggested learning order</a>.</p>
    </section>
    <section class="section" aria-labelledby="fam-h"><h2 id="fam-h">The four families</h2>
      <div class="tiles">${FAMILIES.map(f => `<a class="tile" href="#/rudiments?family=${f.id}"><span class="eyebrow">${esc(f.pas)} · ${f.count}</span><b>${esc(f.name)}</b><span>${esc(f.blurb)}</span></a>`).join('')}</div>
    </section>
    <section class="section" aria-labelledby="more-h"><h2 id="more-h">Also here</h2>
      <div class="tiles">
        <a class="tile" href="#/basics"><span class="eyebrow">Beginner course</span><b>First Sticks</b><span>Set-up, grip, the four strokes, counting, an even-hands test, the kit and your first beat.</span></a>
        <a class="tile" href="#/help"><span class="eyebrow">Guide</span><b>How to use Rums</b><span>Reading the notation, slowing down, step mode, click-only practice and the tempo trainer.</span></a>
        <a class="tile" href="#/practice"><span class="eyebrow">Progress</span><b>Your practice data</b><span>Favorites, notes, status and time, saved in this browser, with export and import.</span></a>
      </div>
    </section>
  </div>`;
  if (section === 'start-here') requestAnimationFrame(() => root.querySelector('#start-here')?.scrollIntoView());
  return () => {};
}

/** @param {HTMLElement} root @param {string} [section] */
export function mountHelp(root, section) {
  setMeta('How to use Rums', 'How to find a rudiment, slow it down or step through it, practise with the click only, use the tempo trainer, and read the notation.');
  root.innerHTML = `<div class="wrap narrow">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="#/">Rums</a><span aria-hidden="true">/</span><span>Help</span></nav>
    <header class="lhead"><h1 tabindex="-1">How to use Rums</h1><p class="lede">Everything works on a practice pad or an electronic kit. Sound starts only after you press a button.</p></header>
    <section class="section"><h2>Find a rudiment</h2><ul>
      <li>Open <a href="#/rudiments">Rudiments</a> and search by name (“flam tap”), number (“24”) or nickname (“buzz roll”, “7 stroke roll”, “ratamacue”). Press Enter to open the best match.</li>
      <li>Filter by family, suggested level, favorites or your own practice status; sort by official PAS order, name or suggested learning order.</li>
      <li>New to rudiments? Follow <a href="#/start-here">Start Here</a>.</li></ul></section>
    <section class="section"><h2>Slow it down and step through it</h2><ul>
      <li>Every lesson starts slow. Change the tempo with the slider, the number box or the −5/−1/+1/+5 buttons. The label shows which note the BPM counts: ♩ (quarter) or, for 6/8 rudiments, ♩. (dotted quarter, three eighth notes).</li>
      <li>A new tempo starts on the next beat. Lead, loop range and timing changes restart the loop from its first group.</li>
      <li><b>Step mode:</b> Previous stroke and Next stroke play one stroke at a time, grace notes and both strokes of every double included, with a description of each.</li>
      <li><b>Exploded (teaching) view</b> gives each grace note its own slot so you can hear the order. It is not the real rhythm; switch back to Real timing to practise.</li>
      <li><b>Loop from / to</b> repeats part of the phrase. Ranges are whole groups, so a flam or roll is never cut in half, and the length is shown in beats and seconds.</li>
      <li><b>Pause</b> remembers where you were; Resume starts from the beginning of that group. Stop returns to the beginning. Switching tabs pauses playback.</li></ul></section>
    <section class="section"><h2>Practise with the click only</h2><p>Set Sound to <b>Click only</b>. The notation, strip and pad keep moving in time, silently, so you can play the strokes yourself. <b>Demo only</b> removes the click instead. Each has its own volume under Volume and sounds, and a count-in of one or two bars can lead in.</p></section>
    <section class="section"><h2>Use a tempo trainer</h2><ul>
      <li>Open <b>Tempo trainer and gap click</b> in a lesson or on the <a href="#/metronome">Metronome</a>.</li>
      <li><b>Gradual ramp:</b> start BPM, target BPM, change size and how often, counted in bars or in phrase repeats. Changes land on a bar line or the start of a phrase.</li>
      <li><b>Open–close–open:</b> climbs from a slow tempo to your upper tempo and back down, then stops. Every rudiment on the PAS sheet is meant to be practised this way.</li>
      <li><b>Gap click:</b> some bars with the click, some silent. The beat keeps counting underneath, and the animation keeps going.</li>
      <li>While a trainer runs it controls the tempo; stop to change it.</li></ul></section>
    <section class="section"><h2>Keyboard</h2><ul>
      <li><span class="kbd">Space</span> play or pause, <span class="kbd">Esc</span> stop, <span class="kbd">←</span> <span class="kbd">→</span> step, <span class="kbd">−</span> <span class="kbd">+</span> tempo by 1 (with <span class="kbd">Shift</span> by 5), <span class="kbd">L</span> switch lead.</li>
      <li>On the metronome page <span class="kbd">T</span> taps the tempo.</li>
      <li>Shortcuts are ignored while you type in a field or operate a focused button, menu or slider.</li></ul></section>
    <section class="section" id="legend"><h2>Notation and sticking legend</h2>${legendHTML(null)}</section>
    <section class="section"><h2>What the animation and sound are</h2>
      <p>The pad is a schematic: it shows which hand plays, how high it starts and when it lands, timed from the same schedule as the sound. It does not show grip or wrist technique. Sounds are synthesized in your browser; the buzz roll is an approximation of a real multiple-bounce stroke. If you set your system to reduce motion, the sticks stay still and the hand markers light up instead.</p></section>
    <section class="section"><h2>Your data</h2><p>Favorites, notes, status, comfortable tempo and player time are saved only in this browser. They do not follow you to another device; use Export on the <a href="#/practice">Practice</a> page to move them. Progress is self-reported: Rums does not listen to your playing and never scores accuracy.</p></section>
    <section class="section"><h2>Sources</h2><ul>
      <li>Names, numbers and notation were checked against the <a href="https://pas.org/rudiments/" rel="noopener">PAS International Drum Rudiments</a> and its <a href="https://pas.org/wp-content/uploads/2024/04/pas-rudiments.pdf" rel="noopener">official PDF</a>. Rums draws its own notation and writes its own explanations.</li>
      <li>Suggested levels, learning order, drills and kit examples are Rums teaching guidance, not PAS material.</li></ul></section>
  </div>`;
  if (section) requestAnimationFrame(() => root.querySelector(`#${CSS.escape(section)}`)?.scrollIntoView());
  return () => {};
}

/** @param {HTMLElement} root @param {string} path */
export function mountNotFound(root, path) {
  setMeta('Page not found', 'This page does not exist in Rums.');
  const guess = LIBRARY.find(r => path.includes(r.id));
  root.innerHTML = `<div class="wrap narrow notfound"><h1 tabindex="-1">Not found</h1>
    <p class="lede">There is no page at “${esc(path)}”.</p>
    ${guess ? `<p>Did you mean <a href="#/rudiments/${guess.id}">${esc(guess.name)}</a>?</p>` : ''}
    <div class="row"><a class="btn" href="#/rudiments">All 40 rudiments</a><a class="btn ghost" href="#/">Home</a></div></div>`;
  return () => {};
}
