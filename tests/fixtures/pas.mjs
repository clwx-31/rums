// Independent transcription of the PAS International Drum Rudiments sheet (right lead),
// typed by hand from the notation images, not generated from site/js/data patterns.
//   sticking: every physical stroke; lower case = grace note, ">" = accent
//   onsets:   main-stroke onsets in quarter notes (fractions allowed), grace notes excluded
//   length:   phrase length in quarter notes
//   meter:    counting meter Rums uses (compound meters count dotted quarters)
//   written:  notation facts: ties, roll slashes, buzz, rests, tuplets, printed roll counts
const k8 = n => Array.from({ length: n }, (_, i) => `${i}/8`);
const k4 = n => Array.from({ length: n }, (_, i) => `${i}/4`);
const k6 = n => Array.from({ length: n }, (_, i) => `${i}/6`);
const shift = (arr, by) => arr.map(x => `${x}+${by}`);

export const PAS = {
  1: { sticking: 'R L R L R L R L', onsets: k8(8), length: 1, meter: '2/4' },
  2: { sticking: 'R L R L R L R L', onsets: ['0', '1/6', '1/3', '1/2', '1', '7/6', '4/3', '3/2'], length: 2, meter: '2/4', written: { tuplets: 2 } },
  3: { sticking: 'R L R L R L R', onsets: [...k6(6), '1'], length: 2, meter: '2/4', written: { tuplets: 1 } },
  4: { sticking: 'R L R L R L R L', onsets: k4(8), length: 2, meter: '2/4', buzz: true, written: { buzzNotes: 1, notes: 1 } },
  5: { sticking: 'R R R L L L R R R L L L', onsets: k6(12), length: 2, meter: '2/4', written: { tuplets: 4 } },
  6: { sticking: 'R R L L R R L L R R L L R R L L', onsets: k8(16), length: 2, meter: '2/4', written: { notes: 1, slashes: [3] } },
  7: { sticking: 'R R L L R> L L R R L>', onsets: [...k8(4), '1/2', ...shift(k8(4), 1), '3/2'], length: 2, meter: '2/4', written: { ties: 2, slashes: [2, 2], rollCounts: [5, 5] } },
  8: { sticking: 'R> L L R R L> R> L L R R L>', onsets: ['0', '1/4', '3/8', '1/2', '5/8', '3/4', '1', '5/4', '11/8', '3/2', '13/8', '7/4'], length: 2, meter: '2/4', written: { ties: 2, slashes: [2, 2], rollCounts: [6, 6] } },
  9: { sticking: 'R R L L R R L> R R L L R R L>', onsets: [...k8(6), '3/4', ...shift(k8(6), 1), '7/4'], length: 2, meter: '2/4', written: { ties: 2, slashes: [2, 2], rollCounts: [7, 7] } },
  10: { sticking: 'R R L L R R L L R> L L R R L L R R L>', onsets: [...k8(8), '1', ...shift(k8(8), 2), '3'], length: 4, meter: '4/4', written: { ties: 2, slashes: [3, 3], rollCounts: [9, 9] } },
  11: { sticking: 'R R L L R R L L R> L> R R L L R R L L R> L>', onsets: [...k8(8), '1', '5/4', ...shift(k8(8), 2), '3', '13/4'], length: 4, meter: '4/4', written: { ties: 2, rests: 2, slashes: [3, 3], rollCounts: [10, 10] } },
  12: { sticking: 'R R L L R R L L R R L> R R L L R R L L R R L>', onsets: [...k8(8), '1', '9/8', '5/4', ...shift(k8(8), 2), '3', '25/8', '13/4'], length: 4, meter: '4/4', written: { ties: 2, rests: 2, slashes: [3, 1, 3, 1], rollCounts: [11, 11] } },
  13: { sticking: 'R R L L R R L L R R L L R> L L R R L L R R L L R R L>', onsets: [...k8(12), '3/2', ...shift(k8(12), 2), '7/2'], length: 4, meter: '4/4', written: { ties: 4, slashes: [3, 2, 3, 2], rollCounts: [13, 13] } },
  14: { sticking: 'R R L L R R L L R R L L R R L> R R L L R R L L R R L L R R L>', onsets: [...k8(14), '7/4', ...shift(k8(14), 2), '15/4'], length: 4, meter: '4/4', written: { ties: 4, slashes: [3, 2, 3, 2], rollCounts: [15, 15] } },
  15: { sticking: 'R R L L R R L L R R L L R R L L R> L L R R L L R R L L R R L L R R L>', onsets: [...k8(16), '2', ...shift(k8(16), 3), '5'], length: 6, meter: '3/4', written: { ties: 2, slashes: [3, 3], rollCounts: [17, 17] } },
  16: { sticking: 'R> L R R L> R L L', onsets: k4(8), length: 2, meter: '2/4' },
  17: { sticking: 'R> L R L R R L> R L R L L', onsets: k4(12), length: 3, meter: '6/8' },
  18: { sticking: 'R> L R L R L R R L> R L R L R L L', onsets: k4(16), length: 4, meter: '4/4' },
  19: { sticking: 'R> L R R L L R> L R R L L', onsets: k4(12), length: 3, meter: '6/8' },
  20: { sticking: 'lR rL', onsets: ['0', '1'], length: 2, meter: '2/4' },
  21: { sticking: 'lR> L R rL> R L', onsets: ['0', '1/2', '1', '3/2', '2', '5/2'], length: 3, meter: '6/8' },
  22: { sticking: 'lR> R rL> L lR> R rL> L', onsets: k4(8), length: 2, meter: '2/4' },
  23: { sticking: 'lR L> R L lR', onsets: ['0', '1/4', '1/2', '3/4', '1'], length: 2, meter: '2/4' },
  24: { sticking: 'lR> L R R rL> R L L', onsets: k4(8), length: 2, meter: '2/4' },
  25: { sticking: 'lR> R L R rL> L R L', onsets: k4(8), length: 2, meter: '2/4' },
  26: { sticking: 'lR> L R R L L rL> R L L R R', onsets: k4(12), length: 3, meter: '6/8' },
  27: { sticking: 'lR> L R rL> lR> L R rL>', onsets: k4(8), length: 2, meter: '2/4' },
  28: { sticking: 'lR> R L lR> R L', onsets: k6(6), length: 1, meter: '2/4', written: { tuplets: 2 } },
  29: { sticking: 'lR> L rL> R lR> L rL> R', onsets: k4(8), length: 2, meter: '2/4' },
  30: { sticking: 'lR> L L R rL> R R L', onsets: ['0', '1/2', '3/4', '1', '3/2', '2', '9/4', '5/2'], length: 3, meter: '6/8' },
  31: { sticking: 'llR rrL', onsets: ['0', '1'], length: 2, meter: '2/4' },
  32: { sticking: 'llR L> rrL R>', onsets: ['0', '1/2', '1', '3/2'], length: 2, meter: '2/4' },
  33: { sticking: 'llR llR L> rrL rrL R>', onsets: ['0', '1/2', '1', '3/2', '2', '5/2'], length: 3, meter: '6/8' },
  34: { sticking: 'llR L R> llR L R>', onsets: ['0', '1/4', '1/2', '1', '5/4', '3/2'], length: 2, meter: '2/4' },
  35: { sticking: 'R> R L R R L> L R L L', onsets: ['0', '1/8', '1/4', '1/2', '3/4', '1', '9/8', '5/4', '3/2', '7/4'], length: 2, meter: '2/4', written: { slashes: [1, 1] } },
  36: { sticking: 'R> llR L R R L> rrL R L L', onsets: ['0', '1/2', '3/4', '1', '5/4', '3/2', '2', '9/4', '5/2', '11/4'], length: 3, meter: '6/8' },
  37: { sticking: 'R> llR llR L R R L> rrL rrL R L L', onsets: ['0', '1/2', '1', '5/4', '3/2', '7/4', '2', '5/2', '3', '13/4', '7/2', '15/4'], length: 4, meter: '4/4' },
  38: { sticking: 'llR L R L> rrL R L R>', onsets: ['0', '1/6', '1/3', '1/2', '1', '7/6', '4/3', '3/2'], length: 2, meter: '2/4', written: { tuplets: 2 } },
  39: { sticking: 'llR llR L R L> rrL rrL R L R>', onsets: ['0', '1/2', '2/3', '5/6', '1', '3/2', '2', '13/6', '7/3', '5/2'], length: 3, meter: '6/8', written: { tuplets: 2 } },
  40: { sticking: 'llR llR llR L R L> rrL rrL rrL R L R>', onsets: ['0', '1/2', '1', '7/6', '4/3', '3/2', '2', '5/2', '3', '19/6', '10/3', '7/2'], length: 4, meter: '4/4', written: { tuplets: 2 } },
};

/** "a/b+c" style quarter-note positions to ticks (960 per quarter). */
export function q(str) {
  const [frac, add] = String(str).split('+');
  const [a, b] = frac.split('/').map(Number);
  return Math.round(((b ? a / b : a) + (add ? Number(add) : 0)) * 960);
}

export const NAMES = {
  rolls: ['Single Stroke Roll', 'Single Stroke Four', 'Single Stroke Seven', 'Multiple Bounce Roll', 'Triple Stroke Roll', 'Double Stroke Open Roll', 'Five Stroke Roll', 'Six Stroke Roll', 'Seven Stroke Roll', 'Nine Stroke Roll', 'Ten Stroke Roll', 'Eleven Stroke Roll', 'Thirteen Stroke Roll', 'Fifteen Stroke Roll', 'Seventeen Stroke Roll'],
  diddles: ['Single Paradiddle', 'Double Paradiddle', 'Triple Paradiddle', 'Single Paradiddle-diddle'],
  flams: ['Flam', 'Flam Accent', 'Flam Tap', 'Flamacue', 'Flam Paradiddle', 'Single Flammed Mill', 'Flam Paradiddle-diddle', 'Pataflafla', 'Swiss Army Triplet', 'Inverted Flam Tap', 'Flam Drag'],
  drags: ['Drag', 'Single Drag Tap', 'Double Drag Tap', 'Lesson 25', 'Single Dragadiddle', 'Drag Paradiddle #1', 'Drag Paradiddle #2', 'Single Ratamacue', 'Double Ratamacue', 'Triple Ratamacue'],
};
