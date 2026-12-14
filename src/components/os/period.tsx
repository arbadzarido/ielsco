"use client";

// Reusable period selector: month dropdown (with year), week chips, prev/next, a "This month / This week / Today"
// jump and a marker on the current period. The period lives in the URL (?p=2026-11, ?p=2026-W49 or ?p=2026-12-14),
// so a view can be linked to and every past month stays one click away. Wraps on small screens; nothing scrolls sideways.
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { MONTH_NAMES, containsToday, dayPeriod, monthPeriod, shiftPeriod, weekPeriod, weeksOfMonth, type Period, type PeriodMode } from "@/lib/os/work-model";
import { btn, btnGhost, input, muted, ring } from "./ui";

const MODES: { key: PeriodMode; label: string }[] = [{ key: "month", label: "Month" }, { key: "week", label: "Week" }, { key: "day", label: "Day" }];

export function PeriodSelector({ period, today, onChange, firstMonth = "2026-10", allowDay = true }: {
  period: Period; today: string; onChange: (key: string) => void; firstMonth?: string; allowDay?: boolean;
}) {
  const month = period.mode === "month" ? period.key
    : period.mode === "week" && period.end.slice(0, 7) > period.start.slice(0, 7) && containsMonthMostly(period) ? period.end.slice(0, 7)
    : period.start.slice(0, 7);
  const months = useMemo(() => {
    const out: string[] = [];
    const last = shiftPeriod(monthPeriod(today.slice(0, 7)), 1);
    for (let p = monthPeriod(firstMonth); p.key <= last.key; p = shiftPeriod(p, 1)) out.push(p.key);
    if (!out.includes(month)) out.push(month);
    return out.sort().reverse();
  }, [today, firstMonth, month]);
  const weeks = weeksOfMonth(month);
  const thisWeek = weekPeriod(today).key;
  const isCurrent = containsToday(period, today);
  const setMode = (m: PeriodMode) => {
    if (m === period.mode) return;
    const anchor = containsToday(monthPeriod(month), today) ? today : `${month}-01`;
    onChange(m === "month" ? month : m === "week" ? weekPeriod(anchor).key : dayPeriod(anchor).key);
  };
  const jumpLabel = period.mode === "month" ? "This month" : period.mode === "week" ? "This week" : "Today";
  const jump = () => onChange(period.mode === "month" ? today.slice(0, 7) : period.mode === "week" ? thisWeek : today);

  return (
    <div className="mb-4 space-y-2" data-testid="os-period-selector">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-[#E1E5EB] bg-white p-0.5" role="group" aria-label="Period length">
          {MODES.filter((m) => allowDay || m.key !== "day").map((m) => (
            <button key={m.key} type="button" onClick={() => setMode(m.key)} aria-pressed={period.mode === m.key}
              className={cn("min-h-9 rounded-md px-2.5 text-sm font-medium", ring, period.mode === m.key ? "bg-[#2F4157] text-white" : "text-[#3A4B60] hover:bg-[#EEF1F5]")}>{m.label}</button>
          ))}
        </div>
        <div className="inline-flex items-center gap-1">
          <button type="button" className={btnGhost} onClick={() => onChange(shiftPeriod(period, -1).key)} aria-label={`Previous ${period.mode}`}><ChevronLeft size={16} aria-hidden="true" /></button>
          <label className="sr-only" htmlFor="os-period-month">Month</label>
          <select id="os-period-month" value={month} onChange={(e) => onChange(period.mode === "month" ? e.target.value : period.mode === "week" ? weeksOfMonth(e.target.value)[0].key : `${e.target.value}-01`)}
            className={cn(input, "w-auto min-w-[10.5rem] py-1.5")}>
            {months.map((m) => <option key={m} value={m}>{MONTH_NAMES[Number(m.slice(5)) - 1]} {m.slice(0, 4)}{m === today.slice(0, 7) ? " · now" : ""}</option>)}
          </select>
          <button type="button" className={btnGhost} onClick={() => onChange(shiftPeriod(period, 1).key)} aria-label={`Next ${period.mode}`}><ChevronRight size={16} aria-hidden="true" /></button>
        </div>
        {period.mode === "day" && (
          <>
            <label className="sr-only" htmlFor="os-period-day">Day</label>
            <input id="os-period-day" type="date" value={period.start} onChange={(e) => e.target.value && onChange(e.target.value)} className={cn(input, "w-auto py-1.5")} />
          </>
        )}
        {!isCurrent && <button type="button" className={btn} onClick={jump}>{jumpLabel}</button>}
        <span className={cn("text-sm", muted)} aria-live="polite">
          {period.label}{isCurrent && <span className="ml-1.5 rounded bg-[#E6F2EF] px-1.5 py-0.5 text-xs font-medium text-[#1F6B5C]">Current</span>}
        </span>
      </div>
      {period.mode !== "day" && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Weeks in this month">
          {weeks.map((w) => {
            const on = period.mode === "week" && period.key === w.key;
            return (
              <button key={w.key} type="button" onClick={() => onChange(on ? month : w.key)} aria-pressed={on}
                className={cn("inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-xs font-medium", ring,
                  on ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#DDE2E8] bg-white text-[#3A4B60] hover:bg-[#F3F5F8]")}>
                {w.label.replace("Week ", "W")}
                {w.key === thisWeek && <span className={cn("h-1.5 w-1.5 rounded-full", on ? "bg-white" : "bg-[#1F6B5C]")} aria-label="current week" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
// A week that straddles two months is listed under the month that holds most of its days.
function containsMonthMostly(p: Period) {
  const endDay = Number(p.end.slice(8, 10));
  return endDay >= 4;
}
