// @ts-check
/* Notation and sticking legend. Lessons show the entries their phrase uses; Help shows all. */

const I = {
  acc: '<svg viewBox="0 0 28 20" aria-hidden="true"><path d="M6 4l16 6-16 6" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>',
  flam: '<svg viewBox="0 0 28 28" aria-hidden="true"><ellipse cx="9" cy="21" rx="4" ry="2.8" fill="currentColor" transform="rotate(-20 9 21)"/><path d="M12.4 20V6c1 3 5 4 4 8M7.5 13l9-5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M6 25q8 4 16-1" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>',
  drag: '<svg viewBox="0 0 28 28" aria-hidden="true"><ellipse cx="6" cy="21" rx="3.4" ry="2.4" fill="currentColor" transform="rotate(-20 6 21)"/><ellipse cx="15" cy="21" rx="3.4" ry="2.4" fill="currentColor" transform="rotate(-20 15 21)"/><path d="M9 20V6M18 20V6" stroke="currentColor" stroke-width="1.5"/><path d="M9 6h9M9 9.5h9" stroke="currentColor" stroke-width="2"/></svg>',
  roll: '<svg viewBox="0 0 28 28" aria-hidden="true"><ellipse cx="10" cy="22" rx="5" ry="3.5" fill="currentColor" transform="rotate(-20 10 22)"/><path d="M14.5 21V2" stroke="currentColor" stroke-width="1.6"/><path d="M9 15l11-4M9 10.5l11-4M9 6l11-4" stroke="currentColor" stroke-width="2.2"/></svg>',
  buzz: '<svg viewBox="0 0 28 28" aria-hidden="true"><ellipse cx="10" cy="22" rx="5" ry="3.5" fill="none" stroke="currentColor" stroke-width="1.8" transform="rotate(-20 10 22)"/><path d="M14.5 21V2" stroke="currentColor" stroke-width="1.6"/><path d="M10 7h9l-9 9h9" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  tie: '<svg viewBox="0 0 28 18" aria-hidden="true"><path d="M3 5q11 12 22 0" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  rest: '<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="11" cy="9" r="3" fill="currentColor"/><path d="M11.5 11q4 1.5 7-5L12 25" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  repeat: '<svg viewBox="0 0 28 28" aria-hidden="true"><rect x="4" y="4" width="3.5" height="20" fill="currentColor"/><path d="M11 4v20" stroke="currentColor" stroke-width="1.5"/><circle cx="16" cy="11" r="1.8" fill="currentColor"/><circle cx="16" cy="17" r="1.8" fill="currentColor"/></svg>',
};

/** @type {{key:string, dt:string, name:string, text:string}[]} */
export const LEGEND = [
  { key: 'hands', dt: '<span class="R">R</span>&nbsp;<span class="L">L</span>', name: 'Right and left hand', text: 'R is always orange and L always blue, with the letter shown too, so the colour is never the only clue.' },
  { key: 'tap', dt: '<span style="font-size:.8em">▮</span>', name: 'Stroke height', text: 'In the strip, the bar under each letter shows how high to start: tall for an accent (about 12 in / 30 cm), short for a tap (about 2 in / 5 cm).' },
  { key: 'accent', dt: I.acc, name: 'Accent', text: 'Play this note louder, from a higher stick height.' },
  { key: 'grace', dt: '<span class="L" style="font-size:.62em">L</span><span class="R">R</span>', name: 'Grace note (small letter)', text: 'A quiet extra stroke from very low, just before the main note, shown as a smaller letter (written “l” or “r” in plain text). It takes no time of its own.' },
  { key: 'flam', dt: I.flam, name: 'Flam', text: 'One grace note from the other hand, a split second before the main note: “fl-AM”, not two hits and not together.' },
  { key: 'drag', dt: I.drag, name: 'Drag', text: 'Two quick, quiet grace notes from one hand before a main note from the other.' },
  { key: 'roll', dt: I.roll, name: 'Roll slashes', text: 'Slashes through a stem divide the note into faster notes played as doubles (two per hand). The strip shows every stroke.' },
  { key: 'buzz', dt: I.buzz, name: 'Buzz (z)', text: 'Press the stick into the pad so it bounces several times: a multiple-bounce stroke.' },
  { key: 'tie', dt: I.tie, name: 'Tie', text: 'Joins a roll to the note it ends on, with no gap between them.' },
  { key: 'count', dt: '<i style="font:italic 700 1rem Georgia,serif">5</i>', name: 'Stroke count', text: 'The number over a numbered roll is its total number of strokes, including the final accent.' },
  { key: 'tuplet', dt: '<i style="font:italic 700 1rem Georgia,serif">3</i>', name: 'Tuplet', text: 'A 3 or 6 over notes: fit that many evenly into the space of 2 or 4.' },
  { key: 'rest', dt: I.rest, name: 'Rest', text: 'Silence for that length. Keep counting through it.' },
  { key: 'dot', dt: '<span>•</span>', name: 'Dot', text: 'A dotted note lasts half as long again.' },
  { key: 'repeat', dt: I.repeat, name: 'Repeat signs', text: 'The phrase between the repeat signs loops. Rums loops it until you stop.' },
];

/**
 * @param {import('../music/pattern.js').WrittenPhrase|null} [p] limit to what the phrase uses
 */
export function legendHTML(p) {
  const uses = (/** @type {string} */ k) => {
    if (!p) return true;
    const ev = p.events;
    switch (k) {
      case 'accent': return ev.some(e => e.accent);
      case 'grace': return ev.some(e => e.grace);
      case 'flam': return ev.some(e => e.grace?.kind === 'flam');
      case 'drag': return ev.some(e => e.grace?.kind === 'drag');
      case 'roll': return ev.some(e => e.technique === 'roll');
      case 'buzz': return ev.some(e => e.technique === 'buzz');
      case 'tie': return ev.some(e => e.tie);
      case 'count': return ev.some(e => e.technique === 'roll' && e.tie);
      case 'tuplet': return p.tuplets.length > 0;
      case 'rest': return ev.some(e => e.rest);
      case 'dot': return ev.some(e => e.dots);
      default: return true;
    }
  };
  return `<dl class="legend">${LEGEND.filter(x => uses(x.key)).map(x => `<div><dt>${x.dt}</dt><dd><b>${x.name}.</b> ${x.text}</dd></div>`).join('')}</dl>`;
}
