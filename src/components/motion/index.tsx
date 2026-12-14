"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Check, Copy, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { dur, rollValue, shake, useReducedMotion } from "@/lib/motion";

// Shared motion primitives (IELSco). Elco AI has the same set in frontend/src/components/motion, with the same names,
// props and timings, so both products feel like one family. See docs/MOTION-SYSTEM.md.
//
//   <RollingNumber value={n} />                         numbers count to their value (no layout shift, one text node)
//   <AnimatedProgress value={3} max={10} label="…" />   progress bar that eases to its value (transform only)
//   <TabIndicator containerRef={ref} activeKey={tab} />  a pill or line that slides to the active tab
//   <CopyButton text={url} />                           "Copy" → "Copied" with a check, announced politely
//   <ActionButton status="loading|success|error">       press, loading, success and error states in one button
//   const [ref, nudge] = useShake()                     one short nudge for invalid input (lib/motion.ts)

// Isomorphic layout effect: no SSR warning, measured before paint on the client.
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
const fmt = (n: number, decimals: number, locale?: string) =>
  n.toLocaleString(locale ?? "en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/** Counts from the previous value to `value` (from 0 the first time it is shown). The server renders the final value,
 * so there is no hydration mismatch; the count starts after mount. The final value reserves the width (.motion-roll),
 * so nothing shifts. Instant with reduced motion. */
export function RollingNumber({ value, decimals = 0, locale, duration = dur.count, prefix = "", suffix = "", className, testId }: {
  value: number; decimals?: number; locale?: string; duration?: number; prefix?: string; suffix?: string; className?: string; testId?: string;
}) {
  const target = Number.isFinite(value) ? value : 0;
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(target);
  const from = useRef<number | null>(null);
  useEffect(() => {
    if (reduced || typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setShown(target); from.current = target; return; }
    const start = from.current ?? 0;
    if (start === target) { setShown(target); from.current = target; return; }
    let raf = 0; let t0: number | undefined;
    const step = (now: number) => {
      t0 ??= now;
      const t = Math.min(1, (now - t0) / duration);
      const v = rollValue(start, target, t, decimals);
      from.current = v; setShown(v);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced, duration, decimals]);
  const final = `${prefix}${fmt(target, decimals, locale)}${suffix}`;
  return (
    <span className={cn("motion-roll tabular-nums", className)} data-final={final} data-testid={testId}>
      <span>{prefix}{fmt(shown, decimals, locale)}{suffix}</span>
    </span>
  );
}

/** Determinate progress bar. Grows from 0 when first shown, then eases between values (transform: scaleX). */
export function AnimatedProgress({ value, max = 100, label, className = "h-2 bg-[#EEF1F5]", barClassName = "bg-[#2F4157]", barStyle, min = 0, testId }: {
  value: number; max?: number; label: string; className?: string; barClassName?: string; barStyle?: CSSProperties; min?: number; testId?: string;
}) {
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const [ready, setReady] = useState(false);
  useEffect(() => { const r = requestAnimationFrame(() => setReady(true)); return () => cancelAnimationFrame(r); }, []);
  const shown = ready ? Math.max(pct, value > 0 ? min : 0) : 0;
  return (
    <div className={cn("motion-progress overflow-hidden rounded-full", className)} role="progressbar" aria-label={label}
      aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} data-testid={testId}>
      <span className={cn("motion-progress-fill block h-full w-full rounded-full", barClassName)} style={{ ...barStyle, transform: `scaleX(${shown})` }} />
    </div>
  );
}

/** Sliding indicator for a row of tabs/chips. Render it inside the (position: relative) container; it follows the
 * element marked [aria-selected=true], [aria-current=page], [aria-pressed=true] or [data-active=true], also on resize.
 * Give the tabs `relative z-[1]` so their labels sit above the pill. */
export function TabIndicator({ containerRef, activeKey, variant = "pill", className }: {
  containerRef: RefObject<HTMLElement | null>; activeKey: unknown; variant?: "pill" | "line"; className?: string;
}) {
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const measure = useCallback(() => {
    const c = containerRef.current; if (!c) return;
    const el = c.querySelector<HTMLElement>('[aria-selected="true"], [aria-current="page"], [aria-pressed="true"], [data-active="true"]');
    setBox(el ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : null);
  }, [containerRef]);
  useIsoLayoutEffect(measure, [measure, activeKey]);
  useEffect(() => {
    const c = containerRef.current; if (!c || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure); ro.observe(c); return () => ro.disconnect();
  }, [containerRef, measure]);
  if (!box) return null;
  const line = variant === "line";
  return (
    <span aria-hidden="true" data-testid="tab-indicator"
      className={cn("motion-tab-indicator pointer-events-none absolute left-0 top-0 rounded-full",
        line ? "bg-[#2F4157]" : "bg-white shadow-[0_1px_2px_rgba(47,65,87,0.08),0_4px_12px_rgba(47,65,87,0.08)]", className)}
      style={{ width: box.w, height: line ? 2 : box.h, transform: `translate(${box.x}px, ${line ? box.y + box.h - 2 : box.y}px)` }} />
  );
}

/** Copy text with a visible and announced "Copied" state for ~1.8 s; a failure nudges and says so. */
export function CopyButton({ text, label = "Copy", copiedLabel = "Copied", className, iconOnly = false, onCopied, testId = "copy-btn" }: {
  text: string | (() => string); label?: string; copiedLabel?: string; className?: string; iconOnly?: boolean; onCopied?: () => void; testId?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    try { await navigator.clipboard.writeText(typeof text === "function" ? text() : text); setState("copied"); onCopied?.(); }
    catch { setState("error"); shake(ref.current); }
    clearTimeout(timer.current); timer.current = setTimeout(() => setState("idle"), 1800);
  };
  const Icon = state === "copied" ? Check : state === "error" ? X : Copy;
  const words = state === "copied" ? copiedLabel : state === "error" ? "Couldn't copy" : label;
  return (
    <button ref={ref} type="button" onClick={copy} data-testid={testId} data-state={state} className={cn("motion-press", className)} aria-label={iconOnly ? words : undefined}>
      <Icon key={state} className={cn("h-4 w-4 shrink-0", state !== "idle" && "motion-pop")} aria-hidden="true" />
      {!iconOnly && <span>{words}</span>}
      <span className="sr-only" aria-live="polite">{state === "copied" ? copiedLabel : ""}</span>
    </button>
  );
}

export type ActionStatus = "idle" | "loading" | "success" | "error";

/** A button that shows its own action states: loading (spinner, aria-busy, no double submits), success (a check that
 * settles in) and error (one nudge). Pair with useActionStatus(). */
export function ActionButton({ status = "idle", children, className, successLabel, errorLabel, icon, disabled, ...rest }: {
  status?: ActionStatus; children: ReactNode; successLabel?: ReactNode; errorLabel?: ReactNode; icon?: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (status === "error") shake(ref.current); }, [status]);
  const lead = status === "loading" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
    : status === "success" ? <Check className="motion-pop h-4 w-4" aria-hidden="true" />
    : status === "error" ? <X className="motion-pop h-4 w-4" aria-hidden="true" /> : icon;
  const words = status === "success" && successLabel ? successLabel : status === "error" && errorLabel ? errorLabel : children;
  return (
    <button ref={ref} className={cn("motion-press", className)} aria-busy={status === "loading" || undefined} data-status={status}
      disabled={disabled || status === "loading"} {...rest}>{lead}{words}</button>
  );
}

/** [status, run(asyncFn), setStatus]: loading → success (resets after `resetMs`) or error (stays until the next run). */
export function useActionStatus(resetMs = 1600) {
  const [status, setStatus] = useState<ActionStatus>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const run = useCallback(async <T,>(fn: () => Promise<T>) => {
    clearTimeout(timer.current); setStatus("loading");
    try { const r = await fn(); setStatus("success"); timer.current = setTimeout(() => setStatus("idle"), resetMs); return r; }
    catch (e) { setStatus("error"); throw e; }
  }, [resetMs]);
  return [status, run, setStatus] as const;
}
