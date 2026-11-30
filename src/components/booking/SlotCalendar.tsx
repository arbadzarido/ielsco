"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { zonedLocalToUtc } from "@/lib/tutoring/client";

// Student-first booking calendar: the next `days` days × hourly start times in the viewer's time zone. Learners tap the
// hours that suit THEM (any hour, not only the mentor's preset availability). Used for One private session requests and
// for Studio group availability; with `counts` it becomes the tutor's view of how many students can make each hour.
// Values are UTC ISO strings of the hour start.

export interface SlotCalendarProps {
  zone: string;
  picked: string[];
  onToggle?: (iso: string) => void;
  max?: number;
  days?: number;
  startHour?: number;
  endHour?: number; // last start hour (inclusive)
  minNoticeHours?: number;
  counts?: Record<string, number>;
  total?: number;
  suggested?: Set<string>;
  blocked?: Map<string, string>; // iso -> reason (e.g. "Public class")
  testId?: string;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function slotKey(iso: string) { return new Date(iso).toISOString().replace(/\.\d{3}Z$/, ".000Z"); }

export function SlotCalendar({ zone, picked, onToggle, max = 3, days = 14, startHour = 7, endHour = 21, minNoticeHours = 12, counts, total, suggested, blocked, testId = "slot-calendar" }: SlotCalendarProps) {
  const [page, setPage] = useState(0);
  const grid = useMemo(() => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const base = new Date(`${today}T12:00:00Z`);
    const earliest = Date.now() + minNoticeHours * 3600e3;
    return Array.from({ length: days }, (_, i) => {
      const d = new Date(base.getTime() + i * 864e5);
      const ymd = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
      const label = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(d);
      const hours = [];
      for (let h = startHour; h <= endHour; h++) {
        const iso = slotKey(zonedLocalToUtc(`${ymd}T${pad(h)}:00`, zone));
        hours.push({ h, iso, past: new Date(iso).getTime() < earliest });
      }
      return { ymd, label, hours };
    });
  }, [zone, days, startHour, endHour, minNoticeHours]);
  const perPage = 7;
  const pages = Math.ceil(grid.length / perPage);
  const view = grid.slice(page * perPage, page * perPage + perPage);
  const pickedSet = new Set(picked.map(slotKey));
  const full = pickedSet.size >= max;

  return (
    <div data-testid={testId}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm text-[#2F4157]/70">{counts ? `Numbers show how many of ${total ?? "your"} students can make each hour.` : `Tap the hours that suit you (up to ${max}). Times are in your time zone.`}</p>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Previous week" disabled={page === 0} onClick={() => setPage(page - 1)} className="rounded-full border border-[#E3E7ED] p-1.5 disabled:opacity-30"><ChevronLeft size={16} aria-hidden="true" /></button>
          <button type="button" aria-label="Next week" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} className="rounded-full border border-[#E3E7ED] p-1.5 disabled:opacity-30"><ChevronRight size={16} aria-hidden="true" /></button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border border-[#E3E7ED]">
        <table className="w-full min-w-[560px] border-collapse text-center text-sm">
          <thead>
            <tr className="bg-[#F7F8FA]"><th className="w-14 px-1 py-2" scope="col"><span className="sr-only">Time</span></th>
              {view.map((d) => <th key={d.ymd} scope="col" className="px-1 py-2 font-semibold text-[#2F4157]">{d.label}</th>)}</tr>
          </thead>
          <tbody>
            {Array.from({ length: endHour - startHour + 1 }, (_, r) => startHour + r).map((h) => (
              <tr key={h} className="border-t border-[#EEF1F5]">
                <th scope="row" className="px-1 py-1 text-xs font-medium text-[#2F4157]/60">{pad(h)}:00</th>
                {view.map((d) => {
                  const s = d.hours.find((x) => x.h === h)!;
                  const on = pickedSet.has(s.iso);
                  const why = blocked?.get(s.iso);
                  const n = counts?.[s.iso] ?? 0;
                  const disabled = s.past || !!why || (!counts && !on && full) || !onToggle;
                  return (
                    <td key={d.ymd} className="p-0.5">
                      <button type="button" disabled={disabled} onClick={() => onToggle?.(s.iso)} aria-pressed={on} data-slot={s.iso}
                        title={why ?? (suggested?.has(s.iso) ? "Your mentor is usually free" : undefined)}
                        aria-label={`${d.label} ${pad(h)}:00${why ? `, ${why}` : ""}${counts ? `, ${n} available` : ""}`}
                        className={cn("h-8 w-full rounded-md text-xs font-semibold transition-colors",
                          s.past ? "bg-transparent text-transparent" :
                          why ? "bg-[#EEF2F7] text-[#2F4157]/50" :
                          on ? "bg-[#2F4157] text-white" :
                          counts ? (n === 0 ? "bg-white text-[#2F4157]/30 hover:bg-[#F4F6F9]" : n >= (total ?? 99) ? "bg-[#2D7A58] text-white" : "bg-[#D7EDE1] text-[#1F5A40]") :
                          suggested?.has(s.iso) ? "bg-[#E7F3EC] text-[#1F5A40] hover:bg-[#D7EDE1]" : "bg-white hover:bg-[#F4F6F9]")}>
                        {why ? "·" : counts ? (n || "") : on ? "✓" : ""}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!counts && <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#2F4157]/60">
        <span><span className="mr-1 inline-block h-3 w-3 rounded-sm bg-[#2F4157] align-middle" /> your choice</span>
        {suggested && <span><span className="mr-1 inline-block h-3 w-3 rounded-sm bg-[#E7F3EC] align-middle" /> mentor usually free</span>}
        {blocked && <span><span className="mr-1 inline-block h-3 w-3 rounded-sm bg-[#EEF2F7] align-middle" /> your public class</span>}
      </p>}
    </div>
  );
}
