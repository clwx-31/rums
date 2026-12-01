// @ts-check
/** Tap tempo: averages recent taps, resets after a 2 s gap, ignores outliers and out-of-range results. */
export class TapTempo {
  constructor() {
    /** @type {number[]} */
    this.taps = [];
  }
  /** @returns {{bpm:number|null, n:number, msg:string}} */
  tap(/** @type {number} */ ms) {
    if (this.taps.length && ms - this.taps[this.taps.length - 1] > 2000) this.taps = [];
    this.taps.push(ms);
    if (this.taps.length > 8) this.taps.shift();
    const n = this.taps.length;
    if (n < 3) return { bpm: null, n, msg: n === 1 ? 'Keep tapping on the beat…' : 'One more tap…' };
    const iv = this.taps.slice(1).map((t, i) => t - this.taps[i]);
    const med = [...iv].sort((a, b) => a - b)[Math.floor(iv.length / 2)];
    const good = iv.filter(x => Math.abs(x - med) <= med * 0.4);
    const avg = good.reduce((a, b) => a + b, 0) / good.length;
    const bpm = Math.round(60000 / avg);
    if (bpm < 30 || bpm > 300) return { bpm: null, n, msg: `Taps suggest ${bpm} BPM, outside 30–300, so the tempo was not changed.` };
    return { bpm, n, msg: `${n} taps → ${bpm} BPM${good.length < iv.length ? ' (an uneven tap was ignored)' : ''}` };
  }
}
