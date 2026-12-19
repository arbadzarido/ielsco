"use client";

// Sound and motion preferences for the member dashboard, kept on this device (localStorage).
//  * Sound: off until the member turns it on (no unexpected noise in a class or an office). Toggle in Settings or on
//    a celebration.
//  * Motion: "system" follows prefers-reduced-motion; "reduced" forces calm mode on this device even when the system
//    allows motion. Reduced motion is applied as html[data-motion="reduced"] (globals.css stops decorative animation).
import { useEffect, useState } from "react";

export type MotionPref = "system" | "reduced";
const SOUND_KEY = "ielsco.sound";
const MOTION_KEY = "ielsco.motion";
const EVENT = "ielsco:feedback-prefs";

const read = (k: string) => { try { return window.localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { window.localStorage.setItem(k, v); } catch { /* private mode */ } };

export function soundEnabled(): boolean { return typeof window !== "undefined" && read(SOUND_KEY) === "on"; }
export function motionPref(): MotionPref { return typeof window !== "undefined" && read(MOTION_KEY) === "reduced" ? "reduced" : "system"; }

/** True when animation should be calm: the member chose reduced motion here, or the system asks for it. */
export function motionReduced(): boolean {
  if (typeof window === "undefined") return false;
  return motionPref() === "reduced" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function applyMotionAttribute() {
  if (typeof document === "undefined") return;
  if (motionPref() === "reduced") document.documentElement.setAttribute("data-motion", "reduced");
  else document.documentElement.removeAttribute("data-motion");
}

export function setSoundEnabled(on: boolean) { write(SOUND_KEY, on ? "on" : "off"); window.dispatchEvent(new Event(EVENT)); }
export function setMotionPref(p: MotionPref) { write(MOTION_KEY, p); applyMotionAttribute(); window.dispatchEvent(new Event(EVENT)); }

/** Live preferences. Defaults (sound off, motion system) on the server and the first client render. */
export function useFeedbackPrefs() {
  const [state, set] = useState<{ sound: boolean; motion: MotionPref; reduced: boolean }>({ sound: false, motion: "system", reduced: false });
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    const f = () => set({ sound: soundEnabled(), motion: motionPref(), reduced: motionReduced() });
    f(); applyMotionAttribute();
    window.addEventListener(EVENT, f); window.addEventListener("storage", f); m.addEventListener("change", f);
    return () => { window.removeEventListener(EVENT, f); window.removeEventListener("storage", f); m.removeEventListener("change", f); };
  }, []);
  return state;
}
