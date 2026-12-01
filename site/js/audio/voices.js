// @ts-check
/* Original synthesized sounds, rendered once into AudioBuffers when audio starts.
   No samples, recordings or third-party audio are used. Noise comes from a seeded
   generator, so the sounds are identical on every load. */

/** @param {number} seed */
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return (s / 4294967296) * 2 - 1; };
}

/**
 * Render a mono buffer from a sample function.
 * @param {BaseAudioContext} ctx @param {number} seconds
 * @param {(t:number, i:number) => number} fn
 */
function render(ctx, seconds, fn) {
  const sr = ctx.sampleRate, n = Math.max(1, Math.round(seconds * sr));
  const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < n; i++) { const v = fn(i / sr, i); d[i] = v; const a = Math.abs(v); if (a > peak) peak = a; }
  // Normalise to a common peak so dynamic levels come only from the gain stage.
  const k = peak > 0 ? 0.6 / peak : 0;
  for (let i = 0; i < n; i++) d[i] *= k;
  // Tiny fade-in/out to avoid clicks.
  const f = Math.min(32, n >> 2);
  for (let i = 0; i < f; i++) { d[i] *= i / f; d[n - 1 - i] *= i / f; }
  return buf;
}

/** One-pole filters for shaping noise. */
function filtered(/** @type {() => number} */ noise, /** @type {number} */ hp, /** @type {number} */ lp, /** @type {number} */ sr) {
  const ah = Math.exp((-2 * Math.PI * hp) / sr), al = 1 - Math.exp((-2 * Math.PI * lp) / sr);
  let xh = 0, yh = 0, yl = 0;
  return () => {
    const x = noise();
    yh = ah * (yh + x - xh); xh = x; // high-pass
    yl += al * (yh - yl);            // low-pass
    return yl;
  };
}

/**
 * Practice-pad stroke: a short rubbery thock. Brighter and longer for louder strokes.
 * @param {BaseAudioContext} ctx @param {'grace'|'tap'|'accent'} level @param {number} seed
 */
function pad(ctx, level, seed) {
  const sr = ctx.sampleRate;
  const P = { grace: { lp: 3200, tau: 0.012, f: 520, body: 0.5 }, tap: { lp: 5200, tau: 0.018, f: 600, body: 0.45 }, accent: { lp: 8000, tau: 0.026, f: 660, body: 0.4 } }[level];
  const nz = filtered(rng(seed), 900, P.lp, sr);
  let ph = 0;
  return render(ctx, 0.12, t => {
    const f = P.f * (1 + 0.6 * Math.exp(-t / 0.004));
    ph += (2 * Math.PI * f) / sr;
    const env = Math.exp(-t / P.tau);
    return env * ((1 - P.body) * nz() * 2.2 + P.body * Math.sin(ph) * Math.exp(-t / 0.02));
  });
}

/** Snare drum: crack plus a short rattle of snare wires. */
function snare(/** @type {BaseAudioContext} */ ctx, /** @type {'grace'|'tap'|'accent'} */ level, /** @type {number} */ seed) {
  const sr = ctx.sampleRate;
  const tau = { grace: 0.05, tap: 0.09, accent: 0.14 }[level];
  const nz = filtered(rng(seed), 1500, level === 'grace' ? 6000 : 9000, sr);
  let ph = 0;
  return render(ctx, 0.35, t => {
    const f = 190 * (1 + 0.5 * Math.exp(-t / 0.006));
    ph += (2 * Math.PI * f) / sr;
    return 0.55 * nz() * 2 * Math.exp(-t / tau) + 0.45 * Math.sin(ph) * Math.exp(-t / 0.035);
  });
}

/** Metronome clicks: three sound sets, each with an accent, a beat and a quieter subdivision. */
function click(/** @type {BaseAudioContext} */ ctx, /** @type {'beep'|'wood'|'tick'} */ kind, /** @type {'accent'|'normal'|'sub'} */ lvl) {
  const sr = ctx.sampleRate;
  if (kind === 'beep') {
    const f = { accent: 1760, normal: 1320, sub: 990 }[lvl];
    return render(ctx, 0.05, t => Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.012));
  }
  if (kind === 'wood') {
    const f = { accent: 1450, normal: 1050, sub: 800 }[lvl];
    const nz = filtered(rng(11), 2000, 7000, sr);
    return render(ctx, 0.06, t => Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.018) + 0.3 * nz() * Math.exp(-t / 0.002));
  }
  const hp = { accent: 3500, normal: 5000, sub: 6500 }[lvl];
  const nz = filtered(rng(23), hp, 14000, sr);
  return render(ctx, 0.03, t => nz() * Math.exp(-t / 0.004) + 0.4 * Math.sin(2 * Math.PI * (hp * 0.6) * t) * Math.exp(-t / 0.006));
}

/** Drum-kit voices for the groove and fill examples and the beginner lessons. */
function kit(/** @type {BaseAudioContext} */ ctx, /** @type {string} */ v) {
  const sr = ctx.sampleRate;
  let ph = 0;
  const sweep = (/** @type {number} */ f0, /** @type {number} */ f1, /** @type {number} */ k, /** @type {number} */ dur, /** @type {number} */ tau, /** @type {number} */ nzAmt) => {
    const nz = filtered(rng(f0 | 0), 600, 5000, sr);
    return render(ctx, dur, t => {
      const f = f1 + (f0 - f1) * Math.exp(-t / k);
      ph += (2 * Math.PI * f) / sr;
      return Math.sin(ph) * Math.exp(-t / tau) + nzAmt * nz() * Math.exp(-t / 0.01);
    });
  };
  switch (v) {
    case 'k': return sweep(150, 48, 0.03, 0.45, 0.13, 0.15);
    case 't1': return sweep(260, 200, 0.05, 0.5, 0.16, 0.25);
    case 't2': return sweep(200, 150, 0.05, 0.55, 0.18, 0.25);
    case 'ft': return sweep(140, 95, 0.06, 0.7, 0.22, 0.25);
    case 'hh': { const nz = filtered(rng(5), 7000, 15000, sr); return render(ctx, 0.08, t => nz() * Math.exp(-t / 0.018)); }
    case 'ho': { const nz = filtered(rng(6), 6000, 15000, sr); return render(ctx, 0.5, t => nz() * Math.exp(-t / 0.15)); }
    case 'cr': { const nz = filtered(rng(7), 3500, 14000, sr); return render(ctx, 1.6, t => nz() * Math.exp(-t / 0.45) * (1 - Math.exp(-t / 0.002))); }
    case 'rd': {
      const nz = filtered(rng(8), 5000, 13000, sr);
      const fs = [3170, 4630, 5280, 6900];
      return render(ctx, 0.9, t => 0.5 * nz() * Math.exp(-t / 0.12) + fs.reduce((s, f) => s + Math.sin(2 * Math.PI * f * t), 0) * 0.15 * Math.exp(-t / 0.35));
    }
    case 'chime': return render(ctx, 0.9, t => (Math.sin(2 * Math.PI * 880 * t) + 0.4 * Math.sin(2 * Math.PI * 1320 * t)) * Math.exp(-t / 0.25));
    default: return snare(ctx, 'accent', 3);
  }
}

/**
 * Render every buffer the app uses.
 * @param {BaseAudioContext} ctx
 */
export function createVoices(ctx) {
  /** @type {Record<string, AudioBuffer[]>} */
  const padB = { grace: [], tap: [], accent: [] };
  /** @type {Record<string, AudioBuffer[]>} */
  const snB = { grace: [], tap: [], accent: [] };
  for (const lvl of /** @type {const} */ (['grace', 'tap', 'accent'])) {
    for (let k = 0; k < 3; k++) { padB[lvl].push(pad(ctx, lvl, 101 + k * 17 + lvl.length)); snB[lvl].push(snare(ctx, lvl, 301 + k * 13 + lvl.length)); }
  }
  /** @type {Record<string, Record<string, AudioBuffer>>} */
  const clicks = {};
  for (const kind of /** @type {const} */ (['beep', 'wood', 'tick'])) {
    clicks[kind] = {};
    for (const lvl of /** @type {const} */ (['accent', 'normal', 'sub'])) clicks[kind][lvl] = click(ctx, kind, lvl);
  }
  /** @type {Record<string, AudioBuffer>} */
  const kitB = {};
  for (const v of ['k', 't1', 't2', 'ft', 'hh', 'ho', 'cr', 'rd', 'chime']) kitB[v] = kit(ctx, v);
  kitB.sn = snare(ctx, 'accent', 41);
  return { pad: padB, snare: snB, clicks, kit: kitB };
}

/** Gain for each written dynamic. Grace notes are clearly quieter than taps, taps than accents. */
export const LEVEL_GAIN = { grace: 0.17, tap: 0.42, accent: 1.0 };
export const CLICK_GAIN = { accent: 0.85, normal: 0.6, sub: 0.32 };

/**
 * Buzz-stroke rebounds: offsets (s) and gains for one multiple-bounce stroke.
 * Deterministic: bounces speed up and fade like a stick settling into the pad, and
 * stop before the next stroke. Count varies with the time available.
 * @param {number} available seconds until the next stroke
 */
export function buzzBounces(available) {
  /** @type {{at:number, gain:number}[]} */
  const out = [];
  let at = 0, gap = 0.032, gain = 1;
  const limit = Math.min(available * 0.92, 0.45);
  while (at <= limit && gain > 0.08 && out.length < 18) {
    out.push({ at, gain });
    at += gap; gap = Math.max(0.016, gap * 0.9); gain *= 0.84;
  }
  return out;
}
