"use client";

// Closing cash by month, one line per scenario. The same numbers are in the table below it, so nothing depends on colour.
import { useEffect, useRef, useState } from "react";
import { panel } from "../ui";
import { SCENARIO_LABEL, monthLabel, shortIDR, type Projection, type Scenario } from "@/lib/os/fpa";
import { cn } from "@/lib/utils";

export const SCENARIO_COLOR: Record<Scenario, string> = { conservative: "#B45309", base: "#2457A6", growth: "#0B8F6A" };
const H = 260, T = 14, B = 28;

const niceStep = (range: number) => { const raw = range / 4, p = 10 ** Math.floor(Math.log10(raw || 1)); return [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= raw) ?? raw; };

export function CashChart({ series }: { series: { scenario: Scenario; p: Projection }[] }) {
  const ref = useRef<SVGSVGElement>(null);
  const [at, setAt] = useState<number | null>(null);
  // Drawn at the real width, so the text stays readable on a phone. End labels are dropped there; the legend stays.
  const [W, setW] = useState(760);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const fit = () => { if (el.clientWidth > 100) setW(Math.max(240, el.clientWidth - 24)); };  // 24: the panel's padding
    const o = new ResizeObserver(fit); o.observe(el); fit();
    return () => o.disconnect();
  }, []);
  const small = W < 560, L = 64, R = small ? 10 : 96, every = small ? 3 : W < 900 ? 2 : 1;
  const months = series[0].p.months, all = series.flatMap((s) => [s.p.opening, ...s.p.rows.map((r) => r.closing)]);
  const step = niceStep(Math.max(...all, 0) - Math.min(...all, 0) || 1), lo = Math.floor(Math.min(...all, 0) / step) * step, hi = Math.ceil(Math.max(...all, 0) / step) * step || step;
  const x = (i: number) => L + (i * (W - L - R)) / (months.length - 1), y = (v: number) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
  // End labels must not sit on each other: push them apart from the top down.
  const ends = series.map((s) => ({ s: s.scenario, y: y(s.p.rows[months.length - 1].closing) })).sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => { if (i && e.y - ends[i - 1].y < 14) e.y = ends[i - 1].y + 14; });
  const move = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return;
    setAt(Math.max(0, Math.min(months.length - 1, Math.round((((clientX - r.left) / r.width) * W - L) / ((W - L - R) / (months.length - 1))))));
  };
  return (
    <figure ref={box} className={cn(panel, "relative p-3")} data-testid="os-fpa-chart">
      <figcaption className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs text-[#66768A]">
        <span>Cash at the end of each month</span>
        <span className="flex gap-3">{series.map((s) => <span key={s.scenario} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-0.5 w-4 rounded" style={{ background: SCENARIO_COLOR[s.scenario] }} />{SCENARIO_LABEL[s.scenario]}</span>)}</span>
      </figcaption>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} height={H} className="w-full touch-pan-y" role="img" tabIndex={0}
        aria-label={`Cash at the end of each month. ${series.map((s) => `${SCENARIO_LABEL[s.scenario]}: lowest ${shortIDR(s.p.lowest)} in ${monthLabel(s.p.lowestMonth)}`).join(". ")}`}
        onPointerMove={(e) => move(e.clientX)} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
        onKeyDown={(e) => { if (e.key === "ArrowRight") setAt((a) => Math.min(months.length - 1, (a ?? -1) + 1)); if (e.key === "ArrowLeft") setAt((a) => Math.max(0, (a ?? months.length) - 1)); }}>
        {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={Math.abs(t) < step / 2 ? "#8593A3" : "#EEF1F5"} /><text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#66768A">{shortIDR(Math.abs(t) < step / 2 ? 0 : t)}</text></g>)}
        {months.map((m, i) => i % every === 0 && <text key={m} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#66768A">{monthLabel(m)}</text>)}
        {at !== null && <line x1={x(at)} x2={x(at)} y1={T} y2={H - B} stroke="#8593A3" strokeDasharray="3 3" />}
        {series.map((s) => <polyline key={s.scenario} fill="none" stroke={SCENARIO_COLOR[s.scenario]} strokeWidth="2" strokeLinejoin="round" points={s.p.rows.map((r, i) => `${x(i)},${y(r.closing)}`).join(" ")} />)}
        {series.map((s) => { const i = at ?? months.length - 1; return <circle key={s.scenario} cx={x(i)} cy={y(s.p.rows[i].closing)} r="4" fill={SCENARIO_COLOR[s.scenario]} stroke="#fff" strokeWidth="2" />; })}
        {!small && ends.map((e) => <text key={e.s} x={W - R + 10} y={e.y + 4} fontSize="11" fill="#3A4B60">{SCENARIO_LABEL[e.s]}</text>)}
      </svg>
      {at !== null && (
        <div role="status" className="pointer-events-none absolute top-8 z-10 rounded-lg border border-[#E1E5EB] bg-white px-2.5 py-2 text-xs shadow-md" style={x(at) > W / 2 ? { right: `${100 - (x(at) / W) * 100 + 2}%` } : { left: `${(x(at) / W) * 100 + 2}%` }}>
          <p className="mb-1 font-semibold">{monthLabel(months[at])}</p>
          {series.map((s) => <p key={s.scenario} className="flex items-center gap-1.5 tabular-nums"><span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: SCENARIO_COLOR[s.scenario] }} />{SCENARIO_LABEL[s.scenario]} <span className="ml-auto pl-3 font-medium">{shortIDR(s.p.rows[at].closing)}</span></p>)}
        </div>
      )}
    </figure>
  );
}
