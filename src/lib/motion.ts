"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

// IELSco motion system. Shared contract with Elco AI (elco-app frontend/src/lib/motion.js there; the same token names
// exist as --motion-* CSS variables in app/globals.css), so the two products feel like one family:
//   interaction   150–250 ms  ease.out      press, hover, toggles, tab indicator, copied/success states
//   section       200–350 ms  ease.out      entrances (rise 8–12 px + fade), page/content swaps, panels
//   exit          ~160 ms     ease.in       always faster than the entrance
//   spring        little bounce only        success pops, icons settling; never on text
//   stagger       30–50 ms between related items, capped after ~8 items
// Only transform and opacity animate. Everything respects prefers-reduced-motion. See docs/MOTION-SYSTEM.md.
export const ease = {
  out: "cubic-bezier(0.2, 0.7, 0.2, 1)",
  in: "cubic-bezier(0.4, 0, 1, 1)",
  inOut: "cubic-bezier(0.65, 0, 0.35, 1)",
  spring: "cubic-bezier(0.34, 1.25, 0.64, 1)",
} as const;
export const dur = { fast: 160, base: 220, section: 300, exit: 160, count: 700 } as const;
export const stagger = 40;
/** Delay (ms) for the i-th item of a staggered group, capped so long lists never wait. */
export const staggerDelay = (i: number, step = stagger, cap = 8) => Math.min(Math.max(0, i), cap) * step;

// Framer Motion presets for the pages that already use framer-motion (same timings as the CSS classes).
const bez = (s: string) => s.slice(13, -1).split(",").map(Number) as [number, number, number, number];
export const transitions = {
  enter: { duration: dur.section / 1000, ease: bez(ease.out) },
  exit: { duration: dur.exit / 1000, ease: bez(ease.in) },
  interaction: { duration: dur.base / 1000, ease: bez(ease.out) },
  /** Low-bounce spring: settles quickly with a barely visible overshoot. */
  spring: { type: "spring" as const, stiffness: 420, damping: 34, mass: 0.8 },
};
export const variants = {
  enter: { hidden: { opacity: 0, y: 10 }, shown: { opacity: 1, y: 0, transition: transitions.enter }, exit: { opacity: 0, y: 6, transition: transitions.exit } },
  list: { shown: { transition: { staggerChildren: stagger / 1000 } } },
};

// Rolling numbers: ease-out cubic, and the in-between value for progress t (0–1), rounded to `decimals`.
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
export function rollValue(from: number, to: number, t: number, decimals = 0) {
  const f = Math.pow(10, decimals);
  return Math.round((from + (to - from) * easeOutCubic(t)) * f) / f;
}

const reducedNow = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export const prefersReducedMotion = reducedNow;

/** Live prefers-reduced-motion flag. False on the server, so server and first client render match (no hydration
 * mismatch); it updates right after mount. */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    const f = () => setReduced(m.matches);
    f(); m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return reduced;
}

/** True after `ms` milliseconds (or immediately when ms <= 0). Used to stage the loader. */
export function useDelayed(ms: number, on = true) {
  const [ready, setReady] = useState(ms <= 0);
  useEffect(() => {
    if (!on || ms <= 0) return undefined;
    const t = setTimeout(() => setReady(true), ms);
    return () => clearTimeout(t);
  }, [ms, on]);
  return ready;
}

/** One short sideways nudge (invalid input, failed action). Never loops; skipped with reduced motion. */
export function shake(el: Element | null | undefined) {
  if (!el || reducedNow() || typeof (el as HTMLElement).animate !== "function") return;
  (el as HTMLElement).animate(
    [{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(5px)" }, { transform: "translateX(-3px)" }, { transform: "translateX(0)" }],
    { duration: 320, easing: ease.out });
}
/** [ref, trigger]: attach ref to the element to nudge; call trigger() on an invalid submit or a failed action. */
export function useShake<T extends HTMLElement = HTMLElement>(): [RefObject<T | null>, () => void] {
  const ref = useRef<T | null>(null);
  return [ref, () => shake(ref.current)];
}

/** Content rises in when `key` changes (a route change inside a persistent shell), without remounting anything.
 * Uses the Web Animations API with no fill, so no transform is left behind to trap fixed overlays. */
export function useEnterOnChange<T extends HTMLElement>(ref: RefObject<T | null>, key: unknown) {
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedNow() || typeof el.animate !== "function") return;
    el.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: dur.section, easing: ease.out });
  }, [ref, key]);
}
