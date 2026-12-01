// Generates docs/content-verification.md from the rudiment data, so the document always
// describes what the site actually plays. Run: npm run docs   (tests fail if it is stale)
import { writeFileSync } from 'node:fs';
import { LIBRARY, FAMILIES } from '../site/js/data/library.js';
import { stickingText, mainStrokes } from '../site/js/music/compile.js';
import { countLabels } from '../site/js/music/counting.js';
import { BEAT_SYMBOL, beatsLabel } from '../site/js/music/ticks.js';

const cell = s => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

export function verificationDoc() {
  const rows = LIBRARY.map(r => {
    const c = r.compiled('R');
    const m = r.meterInfo;
    const acc = mainStrokes(c.strokes).filter(s => s.level === 'accent');
    const labels = countLabels(mainStrokes(c.strokes).map(s => s.tick), m);
    const mains = mainStrokes(c.strokes);
    const where = s => { const l = labels[mains.indexOf(s)], beat = String(Math.floor(s.tick / m.beatTicks) % m.beatsPerBar + 1); return /^\d+$/.test(l) ? `beat ${l}` : `“${beat} ${l}”`; };
    const accTxt = acc.length ? acc.map(s => `${s.hand} on ${where(s)}`).join(', ') : 'none';
    const special = [];
    if (c.strokes.some(s => s.graceKind === 'flam')) special.push('flam grace ~30 ms before its main note, from the other hand');
    if (c.strokes.some(s => s.graceKind === 'drag')) special.push('drag: two graces ~36 ms apart, the last ~36 ms before the main note');
    if (r.phrase.events.some(e => e.technique === 'roll')) special.push(`measured doubles at 32nd-note rate (${c.strokes.length} strokes from ${r.phrase.events.filter(e => !e.rest).length} written note${r.phrase.events.filter(e => !e.rest).length === 1 ? '' : 's'})`);
    if (r.phrase.events.some(e => e.technique === 'buzz')) special.push('multiple-bounce strokes on a 16th-note hand pulse; bounce count varies with tempo');
    if (r.phrase.events.some(e => e.rest)) special.push('rest kept as silent metrical time');
    if (r.phrase.tuplets.length) special.push(`${r.phrase.tuplets.map(t => t.n).join(', ')}-tuplets`);
    if (r.rollCount) special.push('stroke count printed over each roll');
    const lead = r.pasRows === 2 ? 'PAS lists right and left lead; each group repeats the lead' : (r.phrase.groups.length > 1 && new Set(r.phrase.groups.map(g => c.strokes.find(s => s.group === g.index && s.level !== 'grace').hand)).size > 1 ? 'phrase alternates lead (turnaround included)' : 'same lead every group');
    return `| ${r.n} | ${cell(r.name)} | ${m.id}, ${BEAT_SYMBOL[m.beatUnit]} beat; ${beatsLabel(r.phrase.length, m.beatTicks)} (${r.phrase.groups.length} group${r.phrase.groups.length > 1 ? 's' : ''}) | \`${stickingText(c.strokes, { sep: ' ' })}\` | ${cell(accTxt)} | ${cell([lead, ...special].join('; '))} | ${cell(r.verify)} |`;
  });
  return `# Content verification

Every rudiment in Rums was checked against the official **PAS International Drum Rudiments** sheet
(<https://pas.org/rudiments/>, PDF <https://pas.org/wp-content/uploads/2024/04/pas-rudiments.pdf>, 2024 printing of the 1984 chart).

This file is generated from the site's data by \`npm run docs\`; the "Check notes" column is written by hand for each entry.

## How each entry was checked

1. Both PDF pages were rendered at 300 dpi and each rudiment was read from the image (note values, beams and secondary-beam breaks, tuplet numbers, dots, rests, ties, roll slashes, the buzz "z", grace notes, accents, printed stroke counts and every sticking row). Extracted PDF text was not used for rhythm or sticking.
2. A separate hand transcription of all 40 (\`tests/fixtures/pas.mjs\`: physical sticking with accents and grace order, main-stroke onsets, phrase length, and notation facts such as ties and slash counts) is compared with the compiled data by \`npm test\`. The fixture was typed from the images, not generated from the data.
3. The rendered Rums notation for all 40 was compared visually with the PAS images. That comparison found and fixed a stroke-count label placed over an accent on the Six Stroke Roll.

Corrections made to the earlier First Sticks data during this check: the Multiple Bounce Roll is now PAS's single half note with a "z" (it had been measured 16th-note buzzes); the Double Stroke Open Roll is now a half note with three slashes (it had been eighth notes with one slash); the Eleven Stroke Roll lost a tie that PAS does not print.

## Interpretation decisions (Rums, not PAS)

- **Meter and beat unit.** PAS prints no time signatures. Rums counts each phrase in the simplest meter that fits it: 2/4 for one- and two-beat phrases, 4/4 for four beats, 3/4 for the Seventeen Stroke Roll (three beats per roll), and 6/8 with a dotted-quarter beat (♩.) for the eight rudiments PAS groups in sixes or threes of straight notes (#17, 19, 21, 26, 30, 33, 36, 39). The BPM always names its beat unit.
- **Phrase length** is what PAS prints, usually two groups. Where PAS prints the second group with the other hand, that turnaround is part of the phrase; where PAS prints two sticking rows (right and left lead), each group repeats the chosen lead.
- **Roll slashes** are played as measured 32nd-note doubles (beams plus slashes = 3). The Double Stroke Open Roll's half note therefore expands to 16 strokes; PAS's printed \`RRLLRRLL\` is read as the doubling pattern.
- **Multiple Bounce Roll.** PAS fixes neither hand rate nor bounce count. Rums alternates buzz strokes on a 16th-note pulse and lets each synthesized buzz contain a tempo-dependent number of decaying rebounds (deterministic). Teachers vary the hand pulse with tempo (for example Vic Firth's multiple-bounce exercises use duple, triplet and quintuplet subdivisions).
- **Grace notes** take no metrical time. A flam grace sounds 30 ms before its main note; drag graces are 36 ms apart. When the previous stroke is close (fast tempos), the spacing shrinks to at most 40% of the gap, so grace notes never cross the previous stroke and never become a measured rhythm.
- **Lesson 25** is described only as a lesson number from old drum books with no descriptive name; PAS has published a historical article on that naming (<https://pas.org/publication-articles/the-lesson-25-rudiment-its-one-of-the-oldest-and-most-used-yet-it-is-unnamed>).
- Difficulty levels, learning order, drills, mistakes and kit examples are Rums teaching guidance.

## The 40 entries

Sticking is shown for right lead as played: lower-case letters are grace notes, \`>\` marks an accent.
Accents are given with their count syllable.

| # | Name | Phrase and meter | Sticking (as played) | Accents | Special timing and behaviour | Check notes |
|---|---|---|---|---|---|---|
${rows.join('\n')}

## Families

${FAMILIES.map(f => `- ${f.pas}: ${f.count} (${LIBRARY.filter(r => r.family === f.id).map(r => r.n).join(', ')})`).join('\n')}
`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  writeFileSync(new URL('../docs/content-verification.md', import.meta.url), verificationDoc());
  console.log('Wrote docs/content-verification.md');
}
