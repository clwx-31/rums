// @ts-check
/* App-wide services: the single transport, the audio engine, saved data, and the
   rules for pausing when the page is hidden or audio is interrupted. */

import { audio } from './audio/engine.js';
import { Transport } from './engine/transport.js';
import { Store } from './store.js';
import { LIBRARY, BY_ID } from './data/library.js';

export const store = new Store(new Set(LIBRARY.map(r => r.id)));
audio.setMix(store.data.mix);
export const transport = new Transport({ clock: audio.clock, sink: audio.sink });
export { audio, LIBRARY, BY_ID };

/**
 * Whoever started the current run registers how to pause it politely (keeping a resume
 * point). If nobody did, the run is simply stopped.
 * @type {{owner:string, pause:(reason:string) => void}|null}
 */
let controller = null;
export function setController(/** @type {typeof controller} */ c) { controller = c; }
export function clearController(/** @type {string} */ owner) { if (controller && controller.owner === owner) controller = null; }

/** Pause or stop whatever is playing, with a reason shown to the user. */
export function interrupt(/** @type {string} */ reason) {
  if (!transport.playing) return;
  if (controller && controller.owner === transport.owner) controller.pause(reason);
  else transport.stop(reason);
}

if (typeof document !== 'undefined') {
  // Browsers throttle timers in hidden tabs; we pause instead of promising timing we cannot keep.
  document.addEventListener('visibilitychange', () => { if (document.hidden) interrupt('hidden'); });
  audio.onStatus(s => { if (s !== 'running') interrupt('audio'); });
}

/**
 * Prepare audio inside a user gesture. Returns 'sound' when audio is running, or
 * 'visual' when the visual guide will run without sound.
 */
export async function ready() {
  const ok = await audio.unlock();
  return ok ? 'sound' : 'visual';
}

/** Persist mixer changes. */
export function saveMix() { store.update(d => { d.mix = { ...audio.mix }; }); }
