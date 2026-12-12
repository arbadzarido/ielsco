"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import { useOs } from "@/components/os/OsProvider";
import { btn, btnPrimary, ring } from "@/components/os/ui";
import { TOURS, defaultTour, toursFor, visibleSteps, type TourKey, type TourStep, type Viewer } from "@/lib/os/tours";
import { cn } from "@/lib/utils";

type Progress = { tour_key: string; step: number; status: string };
type Ctx = { start: (key?: TourKey, fromStep?: number) => void; available: TourKey[]; viewer: Viewer | null };
const TourCtx = createContext<Ctx>({ start: () => {}, available: [], viewer: null });
export const useTour = () => useContext(TourCtx);

const present = (t: string) => typeof document !== "undefined" && !!visibleEl(t);
function visibleEl(t: string): HTMLElement | null {
  const all = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${t}"]`));
  return all.find((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }) ?? null;
}

// Interactive tours over the real interface: first sign-in welcome (Start / Skip / Resume), progress saved per person,
// restartable from Help and the account page.
export function TourProvider({ children, viewer }: { children: ReactNode; viewer: Viewer | null }) {
  const { state, supabase } = useOs();
  const pathname = usePathname();
  const search = useSearchParams();
  const [progress, setProgress] = useState<Progress[] | null>(null);
  const [active, setActive] = useState<{ key: TourKey; steps: TourStep[]; i: number } | null>(null);
  const [welcome, setWelcome] = useState<{ key: TourKey; resume: number | null } | null>(null);
  const ready = state.status === "ready" && !!viewer;

  useEffect(() => {
    if (!ready) return;
    supabase.from("os_tour_progress").select("tour_key, step, status").then(({ data }) => setProgress((data ?? []) as Progress[]));
  }, [ready, supabase]);

  const save = useCallback((key: TourKey, step: number, status: "in_progress" | "completed" | "skipped") => {
    supabase.rpc("os_tour_save", { p_tour: key, p_step: step, p_status: status }).then(() => {
      setProgress((p) => [...(p ?? []).filter((x) => x.tour_key !== key), { tour_key: key, step, status }]);
      if (key === "apprentice" && status === "completed") window.dispatchEvent(new Event("os-data-changed"));
    });
  }, [supabase]);

  const start = useCallback((key?: TourKey, fromStep = 0) => {
    if (!viewer) return;
    const k = key ?? defaultTour(viewer);
    // On phones the sidebar is a drawer: steps show as cards without a highlight.
    const steps = visibleSteps(k, viewer, (t) => (window.innerWidth < 1024 ? true : present(t)));
    if (!steps.length) return;
    setWelcome(null);
    setActive({ key: k, steps, i: Math.min(fromStep, steps.length - 1) });
    save(k, Math.min(fromStep, steps.length - 1), "in_progress");
  }, [viewer, save]);

  // First sign-in: offer the default tour once (until started, skipped or finished).
  useEffect(() => {
    if (!ready || !progress || active || welcome) return;
    try { if (sessionStorage.getItem("os.tour.later") === "1") return; } catch { /* storage blocked */ }
    const k = defaultTour(viewer!);
    const row = progress.find((p) => p.tour_key === k);
    if (!row) setWelcome({ key: k, resume: null });
    else if (row.status === "in_progress" && row.step > 0) setWelcome({ key: k, resume: row.step });
  }, [ready, progress, active, welcome, viewer]);

  // ?tour=<key> starts a tour (links from Help, onboarding and the account page).
  useEffect(() => {
    const k = search.get("tour") as TourKey | null;
    if (ready && k && TOURS[k] && viewer && toursFor(viewer).includes(k)) { const id = setTimeout(() => start(k), 400); return () => clearTimeout(id); }
  }, [search, ready, viewer, start]);

  const go = (i: number) => { if (!active) return; setActive({ ...active, i }); save(active.key, i, "in_progress"); };
  const finish = (status: "completed" | "skipped") => { if (active) save(active.key, active.i, status); setActive(null); };
  const value = useMemo(() => ({ start, available: viewer ? toursFor(viewer) : [], viewer }), [start, viewer]);

  return (
    <TourCtx.Provider value={value}>
      {children}
      {welcome && !active && <Welcome k={welcome.key} resume={welcome.resume} onStart={() => start(welcome.key, welcome.resume ?? 0)} onRestart={() => start(welcome.key, 0)}
        onSkip={() => { save(welcome.key, 0, "skipped"); setWelcome(null); }} onLater={() => { try { sessionStorage.setItem("os.tour.later", "1"); } catch { /* storage blocked */ } setWelcome(null); }} />}
      {active && <Spotlight key={`${active.key}-${active.i}-${pathname}`} step={active.steps[active.i]} i={active.i} n={active.steps.length} title={TOURS[active.key].title}
        onBack={() => go(active.i - 1)} onNext={() => (active.i + 1 < active.steps.length ? go(active.i + 1) : finish("completed"))} onClose={() => finish("skipped")} />}
    </TourCtx.Provider>
  );
}

function Welcome({ k, resume, onStart, onRestart, onSkip, onLater }: { k: TourKey; resume: number | null; onStart: () => void; onRestart: () => void; onSkip: () => void; onLater: () => void }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-[#0F1B2A]/40 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="os-tour-welcome-title" data-testid="os-tour-welcome">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#577E90]">{TOURS[k].title}</p>
        <h2 id="os-tour-welcome-title" className="mt-1 text-lg font-semibold text-[#1F2D3D]">{resume != null ? "Pick up where you left off?" : "Welcome! Want a quick tour?"}</h2>
        <p className="mt-2 text-sm text-[#3A4B60]">{resume != null ? `You stopped at step ${resume + 1} of the tour.` : `${TOURS[k].steps.length} short steps on the real Company OS. It takes about three minutes; you can skip it and restart it any time from Help.`}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={btnPrimary} onClick={onStart} data-testid="os-tour-start" autoFocus>{resume != null ? "Resume tour" : "Start tour"}</button>
          {resume != null && <button type="button" className={btn} onClick={onRestart}>Start over</button>}
          <button type="button" className={btn} onClick={onSkip} data-testid="os-tour-skip">Skip</button>
          <button type="button" className={cn(btn, "border-transparent")} onClick={onLater}>Later</button>
        </div>
      </div>
    </div>
  );
}

function Spotlight({ step, i, n, title, onBack, onNext, onClose }: { step: TourStep; i: number; n: number; title: string; onBack: () => void; onNext: () => void; onClose: () => void }) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  useLayoutEffect(() => {
    if (!step.target) { setRect(null); return; }
    const el = visibleEl(step.target);
    if (!el) { setRect(null); return; }
    el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const update = () => setRect(el.getBoundingClientRect());
    update();
    const id = setTimeout(update, 250);
    window.addEventListener("resize", update); window.addEventListener("scroll", update, true);
    return () => { clearTimeout(id); window.removeEventListener("resize", update); window.removeEventListener("scroll", update, true); };
  }, [step.target]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); if (e.key === "ArrowRight") onNext(); if (e.key === "ArrowLeft" && i > 0) onBack(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onBack, onNext, onClose, i]);
  const pad = 6;
  const card = rect
    ? (() => {
        const w = 320, h = 190, vw = window.innerWidth, vh = window.innerHeight;
        const right = rect.right + 16 + w < vw;
        const left = right ? rect.right + 16 : Math.max(12, Math.min(rect.left, vw - w - 12));
        const top = right ? Math.max(12, Math.min(rect.top - 8, vh - h - 12)) : rect.bottom + 12 + h < vh ? rect.bottom + 12 : Math.max(12, rect.top - h - 12);
        return { left, top, width: w };
      })()
    : null;
  return (
    <div className="fixed inset-0 z-[70]" data-testid="os-tour" aria-live="polite">
      {rect ? (
        <div className="pointer-events-none fixed rounded-xl ring-2 ring-[#F2B33D] transition-all duration-200" data-testid="os-tour-highlight"
          style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, boxShadow: "0 0 0 9999px rgba(15,27,42,0.45)" }} />
      ) : <div className="fixed inset-0 bg-[#0F1B2A]/45" />}
      <div role="dialog" aria-modal="true" aria-labelledby="os-tour-step-title" data-testid="os-tour-card"
        className={cn("fixed rounded-2xl bg-white p-4 shadow-2xl", !card && "left-1/2 top-1/2 w-[min(92vw,380px)] -translate-x-1/2 -translate-y-1/2")} style={card ?? undefined}>
        <div className="flex items-start justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#577E90]">{title} · {i + 1} of {n}</p>
          <button type="button" aria-label="Close the tour" onClick={onClose} className={cn("-m-1 rounded-md p-1 text-[#66768A] hover:bg-[#F0F2F5]", ring)}><X size={16} aria-hidden="true" /></button>
        </div>
        <h2 id="os-tour-step-title" className="mt-1 text-base font-semibold text-[#1F2D3D]">{step.title}</h2>
        <p className="mt-1 text-sm text-[#3A4B60]">{step.body}</p>
        {step.target && !rect && <p className="mt-1 text-xs text-[#66768A]">On a phone you&apos;ll find this in the menu (top left).</p>}
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-[#EEF1F5]"><div className="h-full bg-[#2F4157]" style={{ width: `${((i + 1) / n) * 100}%` }} /></div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <button type="button" className={cn(btn, "border-transparent text-[#66768A]")} onClick={onClose} data-testid="os-tour-close">Skip tour</button>
          <div className="flex gap-2">
            {i > 0 && <button type="button" className={btn} onClick={onBack} data-testid="os-tour-back">Back</button>}
            <button type="button" className={btnPrimary} onClick={onNext} data-testid="os-tour-next">{i + 1 === n ? "Finish" : "Next"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
