import { useState } from 'react';

/** Where a browser keeps whether the sound of the panel is on: every tab of it the same. */
const STORAGE_KEY = 'amin.sound';
/** Two chimes closer than this make one: a lead and its handoff, a burst after a reconnection. */
export const CHIME_GAP_MS = 2_000;

/** Whether the sound is on in this browser; on until a manager turns it off. */
export function soundOn(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    // Storage refused (a private window in some browsers): the sound stays on.
    return true;
  }
}

function saveSoundOn(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // Not kept: it holds for this page only.
  }
}

/** The switch of the sound in the frame: its state, and the way to change it. */
export function useSoundSetting() {
  const [on, setOn] = useState(soundOn);
  const toggle = () => {
    saveSoundOn(!on);
    setOn(!on);
  };
  return { on, toggle };
}

/**
 * The chime of the panel (spec, section 9: a sound and a notification of the browser of a new
 * lead and of a conversation handed over; stage 4, part 5): two short notes the browser makes
 * itself — no file to load, nothing the server's content policy would refuse. A browser lets a
 * page start its sound only from a click or a key press in it: `unlock` is called from one, and
 * until then `play` is silent. One per CHIME_GAP_MS at most; nothing while the sound is off or the
 * browser has no Web Audio.
 */
export function createChime(): { play: () => void; unlock: () => void } {
  let context: AudioContext | undefined;
  let lastAt = Number.NEGATIVE_INFINITY;
  return {
    unlock: () => {
      if (context !== undefined || typeof AudioContext === 'undefined') return;
      try {
        context = new AudioContext();
        void context.resume().catch(() => undefined);
      } catch {
        // A browser without sound right now: the notifications still tell.
        context = undefined;
      }
    },
    play: () => {
      const now = performance.now();
      if (!soundOn() || context === undefined || now - lastAt < CHIME_GAP_MS) return;
      lastAt = now;
      try {
        // A browser may suspend it in a tab long in the background; the click came before.
        if (context.state === 'suspended') void context.resume().catch(() => undefined);
        const start = context.currentTime;
        for (const [index, frequency] of [880, 1320].entries()) {
          const at = start + index * 0.15;
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          oscillator.frequency.value = frequency;
          gain.gain.setValueAtTime(0.0001, at);
          gain.gain.exponentialRampToValueAtTime(0.2, at + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
          oscillator.connect(gain).connect(context.destination);
          oscillator.start(at);
          oscillator.stop(at + 0.32);
        }
      } catch {
        // A browser without sound right now: the notification still tells.
      }
    },
  };
}
