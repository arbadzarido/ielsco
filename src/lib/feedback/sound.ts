"use client";

// Small UI sounds, synthesised with Web Audio (no files to download). Played only when the member turned sound on
// (lib/feedback/preferences.ts), only after a user gesture has unlocked audio, and quietly (peak gain 0.08).
import { soundEnabled } from "./preferences";

export type Cue = "tap" | "xp" | "achievement" | "level" | "streak" | "mention" | "message";

// Notes as [frequency Hz, start s, length s]. Bright, short and in one key (C major) so cues sit together.
const CUES: Record<Cue, [number, number, number][]> = {
  tap: [[880, 0, 0.05]],
  message: [[659, 0, 0.05], [988, 0.04, 0.07]],
  mention: [[1047, 0, 0.07], [784, 0.08, 0.1]],
  xp: [[784, 0, 0.08], [1047, 0.07, 0.12]],
  streak: [[659, 0, 0.09], [784, 0.08, 0.09], [988, 0.16, 0.16]],
  achievement: [[523, 0, 0.1], [659, 0.09, 0.1], [784, 0.18, 0.1], [1047, 0.27, 0.28]],
  level: [[392, 0, 0.12], [523, 0.11, 0.12], [659, 0.22, 0.12], [784, 0.33, 0.12], [1047, 0.44, 0.4]],
};

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  return ctx;
}

/** Plays a cue if sound is on. Pass force=true for the preview button in Settings. Never throws. */
export function play(cue: Cue, force = false) {
  if (!force && !soundEnabled()) return;
  try {
    const a = audio();
    if (!a) return;
    const t0 = a.currentTime + 0.01;
    const master = a.createGain();
    master.gain.value = 0.08;
    master.connect(a.destination);
    for (const [f, start, len] of CUES[cue]) {
      const o = a.createOscillator();
      const g = a.createGain();
      o.type = "triangle";
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t0 + start);
      g.gain.linearRampToValueAtTime(1, t0 + start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + start + len);
      o.connect(g).connect(master);
      o.start(t0 + start);
      o.stop(t0 + start + len + 0.02);
    }
  } catch { /* audio unavailable */ }
}
