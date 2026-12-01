// @ts-check
/* Fills, grooves and song parts for the drum kit. Each piece is written as bars on a
   16th-note grid and turned into a track for the shared transport.

   Everlong (Foo Fighters, 1997): Rums' own description of the drum part of the intro,
   cross-checked against several fan transcriptions and lessons (see `sources`). No lyrics,
   recordings or published transcriptions are reproduced. */

/** @typedef {import('../engine/plan.js').TrackEvent} TrackEvent */

/**
 * One bar pattern. Strings have 16 characters, one per 16th note ("1 e & a 2 e & a ...").
 * hh: x = hi-hat, X = accented hi-hat; sn / bd / cr: o = hit. "." or "-" = nothing.
 * @typedef {object} BarPattern
 * @property {string} [cr]
 * @property {string} [hh]
 * @property {string} [sn]
 * @property {string} [bd]
 * @property {string} [sticking]  16 characters of R/L (or "."), the hand for each hand stroke
 */

/**
 * @typedef {object} PieceSection
 * @property {string} id
 * @property {string} title
 * @property {string} bars      human bar range, e.g. "Bars 8–11"
 * @property {number} repeat    how many times the pattern is played
 * @property {BarPattern|null} pattern  null = drums rest
 * @property {number} [beats]   play only this many beats of the pattern (the landing)
 * @property {[number, number]} [dyn]  hi-hat loudness from the first to the last repeat (0..1)
 * @property {string} text
 */

/**
 * @typedef {object} Piece
 * @property {string} id
 * @property {string} title
 * @property {string} artist
 * @property {string} part
 * @property {'fill'|'groove'|'piece'} kind
 * @property {string} meter
 * @property {number} recordBpm
 * @property {number} startBpm
 * @property {string} summary
 * @property {string} kit
 * @property {string} hands
 * @property {PieceSection[]} sections
 * @property {string[]} steps
 * @property {string[]} mistakes
 * @property {string[]} padTips
 * @property {{label:string, url:string, note:string}[]} sources
 */

const HANDS = 'RLRLRLRLRLRLRLRL';

/** @type {Piece[]} */
export const PIECES = [
  {
    id: 'everlong-intro',
    title: 'Everlong',
    artist: 'Foo Fighters',
    part: 'Intro',
    kind: 'piece',
    meter: '4/4',
    recordBpm: 158,
    startBpm: 80,
    summary: 'The drums sneak in under the guitar with fast, quiet 16th notes on the hi-hat, add the kick, then a two-note snare pickup launches the whole band.',
    kit: 'Closed hi-hat, snare, kick and a crash cymbal. On a practice pad: play the hi-hat part on the pad, tap the kick with your right foot, and play the crash as one big stroke.',
    hands: 'At 158 BPM the hi-hat 16th notes go by at about ten per second, too fast for one hand, so both hands play them: R L R L. Starting with the right puts the right hand on every beat, so the accents on 2 and 4 are right-hand strokes. (Rums suggests this sticking; the recording does not show which hand plays.)',
    sections: [
      { id: 'wait', title: 'Guitar alone', bars: 'Bars 1–7', repeat: 7, pattern: null,
        text: 'The drums rest while the guitar plays the riff by itself. Count seven bars of “1 2 3 4”. Rums plays only the click here; it does not play the guitar.' },
      { id: 'hats', title: 'Hi-hat enters', bars: 'Bars 8–11', repeat: 4, dyn: [0.35, 1],
        pattern: { hh: 'xxxxXxxxxxxxXxxx', sticking: HANDS },
        text: 'Closed hi-hat in 16th notes, both hands, accents on beats 2 and 4. Start quietly and grow a little louder over the four bars.' },
      { id: 'kick', title: 'Kick on 2 and 4', bars: 'Bars 12–13', repeat: 2,
        pattern: { hh: 'xxxxxxxxxxxxxxxx', bd: '....o.......o...', sticking: HANDS },
        text: 'Keep the hi-hat going and add the kick on beats 2 and 4, right where the accents were.' },
      { id: 'pickup', title: 'Snare pickup', bars: 'Bar 14', repeat: 1,
        pattern: { hh: 'xxxxxxxxxxxxxx..', sn: '..............oo', bd: '....o.......o...', sticking: HANDS },
        text: 'Same as before until beat 4. On “4 & a” the hi-hat stops after “4 e” and both hands drop to the snare for two 16th notes, right then left.' },
      { id: 'land', title: 'Band comes in', bars: 'Bar 15, beat 1', repeat: 1, beats: 1,
        pattern: { cr: 'o...............', bd: 'o...............', sticking: 'R...............' },
        text: 'Crash with the right hand and kick together on beat 1: the whole band enters and the main groove starts. This is where the intro ends.' },
    ],
    steps: [
      'Count bars 1–7 out loud with the click. Losing count here is the most common way to come in wrong.',
      'Loop bars 8–11 at 80 BPM: hi-hat only, R L R L, accents on 2 and 4.',
      'Loop bars 12–15 and add the kick on 2 and 4, then the snare pickup and the crash landing.',
      'Play the whole intro from bar 1. Raise the tempo in small steps (the trainer below can do it) until you reach 158.',
    ],
    mistakes: [
      'Coming in a bar early or late after the guitar intro. Count the seven bars instead of guessing.',
      'Letting the accents drift onto the left hand or onto beats 1 and 3. They belong on 2 and 4.',
      'Rushing the snare pickup so the crash lands early. The two snare notes are the last two 16ths of the bar.',
    ],
    padTips: [
      'Hi-hat part on the pad, both hands, keeping the unaccented notes low.',
      'Right foot taps the floor on 2 and 4 for the kick.',
      'For the crash, play one big right-hand stroke with the foot on beat 1.',
    ],
    sources: [
      { label: 'Beat Note: Everlong for beginner drummers', url: 'https://beat-note.app/blog/beginners/song/tutorial/2024/06/17/tutorial-foo-fighters-everlong-beginner/', note: '158 BPM; seven bars of guitar before the drums.' },
      { label: 'Drumeo: two famous fills from Everlong', url: 'https://www.drumeo.com/beat/everlong-drum-fills/', note: 'Album tempo 158 BPM.' },
      { label: 'Ultimate Guitar drum tabs (user-submitted)', url: 'https://tabs.ultimate-guitar.com/tab/foo-fighters/everlong-drums-880537', note: 'Fan transcriptions compared for the hi-hat, kick and snare-pickup pattern; they agree on the intro.' },
      { label: 'Wikipedia: Everlong', url: 'https://en.wikipedia.org/wiki/Everlong', note: 'Release and credits (drums on the album by Dave Grohl).' },
    ],
  },
];

export const BY_PIECE = new Map(PIECES.map(p => [p.id, p]));

const VOICE = /** @type {Record<string,string>} */ ({ cr: 'cr', hh: 'hh', sn: 'sn', bd: 'k' });

/**
 * Build the playable track for a piece.
 * Events carry `col` (16th-note index from the start) and `section` for the display.
 * @param {Piece} p
 * @returns {{track: import('../engine/plan.js').Track & {events: (TrackEvent & {section:number})[]}, barStarts: number[], sectionBars: {start:number, end:number}[]}}
 */
export function pieceTrack(p) {
  const BAR = 3840, SIX = 240;
  /** @type {(TrackEvent & {section:number})[]} */
  const events = [];
  /** @type {{start:number,end:number}[]} */
  const groups = [];
  /** @type {{start:number,end:number}[]} */
  const sectionBars = [];
  let bar = 0;
  p.sections.forEach((s, si) => {
    const start = bar * BAR;
    for (let r = 0; r < s.repeat; r++, bar++) {
      const pat = s.pattern;
      if (!pat) continue;
      const slots = s.beats ? s.beats * 4 : 16;
      for (let k = 0; k < slots; k++) {
        const tick = bar * BAR + k * SIX, col = bar * 16 + k;
        const hand = /** @type {'R'|'L'|null} */ (pat.sticking && 'RL'.includes(pat.sticking[k]) ? pat.sticking[k] : null);
        const dyn = s.dyn ? s.dyn[0] + ((s.dyn[1] - s.dyn[0]) * (r * 16 + k)) / Math.max(1, s.repeat * 16 - 1) : 1;
        for (const inst of /** @type {const} */ (['cr', 'hh', 'sn', 'bd'])) {
          const c = (pat[inst] || '')[k];
          if (!c || c === '.' || c === '-') continue;
          const isHand = inst !== 'bd';
          events.push({
            tick, col, section: si, voice: VOICE[inst], hand: isHand ? hand : 'F',
            level: c === 'X' || inst === 'cr' || inst === 'bd' || inst === 'sn' ? 'accent' : 'tap',
            vel: inst === 'hh' ? dyn : 1,
          });
        }
      }
    }
    const end = s.beats ? (bar - 1) * BAR + s.beats * 960 : bar * BAR;
    groups.push({ start, end });
    sectionBars.push({ start: start / BAR, end: bar });
  });
  const length = bar * BAR;
  // Loop ranges follow sections; the landing section ends after its beats but the bar stays whole.
  groups[groups.length - 1].end = length;
  events.sort((a, b) => a.tick - b.tick);
  return { track: { length, events, groups }, barStarts: sectionBars.map(s => s.start), sectionBars };
}
