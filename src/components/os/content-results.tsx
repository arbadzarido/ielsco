"use client";

// Results of a published post, recorded about seven days after it went live (gro-03 / mkt-06).
import { useState } from "react";
import { useOsMe } from "./OsProvider";
import { friendlyError, useDirectory, useQuery } from "./data";
import { ErrorLine, btn, input, linkCls, muted } from "./ui";
import { addDays, fmtDate, personLabel, todayJakarta } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Result = { id: number; measured_on: string; reach: number | null; engagements: number | null; clicks: number | null; leads: number | null; insights_link: string | null; note: string | null; recorded_by: string | null };
const num = (v: string) => (v.trim() === "" ? null : Math.max(0, Math.round(Number(v))));

export function ContentResults({ itemId, publishedOn }: { itemId: string; publishedOn: string | null }) {
  const { supabase } = useOsMe();
  const dir = useDirectory();
  const rows = useQuery<Result[]>((s) => s.from("os_content_results").select("id, measured_on, reach, engagements, clicks, leads, insights_link, note, recorded_by").eq("item_id", itemId).order("measured_on", { ascending: false }), [itemId]);
  const [f, setF] = useState({ reach: "", engagements: "", clicks: "", leads: "", insights_link: "", note: "" });
  const [err, setErr] = useState<string | null>(null);
  const due = publishedOn ? addDays(publishedOn.slice(0, 10), 7) : null;
  const waiting = due && todayJakarta() < due;
  const save = async () => {
    setErr(null);
    const { error } = await supabase.from("os_content_results").insert({ item_id: itemId, reach: num(f.reach), engagements: num(f.engagements), clicks: num(f.clicks), leads: num(f.leads), insights_link: f.insights_link.trim() || null, note: f.note.trim() || null });
    if (error) return setErr(friendlyError(error.message));
    setF({ reach: "", engagements: "", clicks: "", leads: "", insights_link: "", note: "" }); rows.reload();
  };
  return (
    <div className="mt-2 rounded-lg border border-[#E6E9EE] p-3 text-sm" data-testid="os-content-results">
      <p className="font-semibold">Results</p>
      <p className={cn("text-xs", muted)}>{due ? (waiting ? `Record results from ${fmtDate(due)}, seven days after it went live.` : `Seven days have passed (since ${fmtDate(due)}). Record what it achieved.`) : "Record what it achieved about seven days after it went live."}</p>
      {(rows.data ?? []).map((r) => (
        <p key={r.id} className="mt-1 text-xs">{fmtDate(r.measured_on)}: reach {r.reach ?? "—"} · engagements {r.engagements ?? "—"} · clicks {r.clicks ?? "—"} · leads {r.leads ?? "—"}{r.note ? ` · ${r.note}` : ""} · {personLabel(dir?.peopleById ?? new Map(), r.recorded_by, "—")}{r.insights_link && <> · <a className={linkCls} href={r.insights_link} target="_blank" rel="noopener noreferrer">insights</a></>}</p>
      ))}
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(["reach", "engagements", "clicks", "leads"] as const).map((k) => (
          <input key={k} type="number" min={0} inputMode="numeric" className={input} placeholder={k[0].toUpperCase() + k.slice(1)} aria-label={k} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
        ))}
        <input className={cn(input, "col-span-2")} placeholder="Insights screenshot or link (https://…)" aria-label="Insights link" value={f.insights_link} onChange={(e) => setF({ ...f, insights_link: e.target.value })} />
        <input className={cn(input, "col-span-2")} placeholder="What worked, what to change" aria-label="Note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      </div>
      <button type="button" className={cn(btn, "mt-2")} onClick={save} disabled={!f.reach && !f.engagements && !f.note.trim()} data-testid="os-content-results-save">Record results</button>
      <ErrorLine message={rows.error ?? err} />
    </div>
  );
}
