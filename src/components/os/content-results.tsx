"use client";

// Results of a published post. The 7-day report (gro-03 / mkt-06): Growth records the metrics the platform shows about
// seven days after publication, with the measurement date, the source and a screenshot link as evidence. Publication
// alone is not completion: the report is then reviewed and its insight shared with Marketing. Likes are compared with
// the minimum-likes target in force on the measurement day; a miss is a flag for discussion, never an automatic penalty.
import { useState } from "react";
import { useOsMe } from "./OsProvider";
import { friendlyError, useDirectory, useQuery } from "./data";
import { Badge, ErrorLine, Select, btn, btnPrimary, input, linkCls, muted } from "./ui";
import { addDays, fmtDate, fmtDateTime, personLabel, todayJakarta, type Tone } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Result = { id: number; measured_on: string; platform: string | null; reach: number | null; impressions: number | null; views: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null; engagements: number | null; clicks: number | null; profile_visits: number | null; follows: number | null; leads: number | null; source: string; evidence_url: string | null; insights_link: string | null; note: string | null; recorded_by: string | null; is_seven_day: boolean };
export type Perf = { item_id: string; published_on: string; due_on: string; status: string; target_likes: number | null; below_target: boolean | null; context_note: string | null; review_note: string | null; insight: string | null; reviewed_by: string | null; reviewed_at: string | null; shared_at: string | null; submitted_at: string | null };
export const PERF_STATUS: Record<string, { label: string; tone: Tone }> = {
  awaiting_report: { label: "Published · waiting for 7-day report", tone: "amber" },
  report_submitted: { label: "Report submitted", tone: "blue" },
  reviewed: { label: "Reviewed", tone: "violet" },
  insights_shared: { label: "Insights shared with Marketing", tone: "green" },
};
const METRICS = ["likes", "comments", "shares", "saves", "reach", "impressions", "views", "profile_visits", "follows", "clicks"] as const;
const LABEL: Record<string, string> = { profile_visits: "Profile visits", follows: "New follows" };
const SOURCES = [{ value: "platform_insights", label: "Platform insights" }, { value: "manual", label: "Counted manually" }, { value: "third_party", label: "Third-party tool" }];
const num = (v: string) => (v.trim() === "" ? null : Math.max(0, Math.round(Number(v))));

/** Engagement rate = (likes + comments + shares + saves) / reach. Shown only when reach is known. */
export function engagementRate(r: Partial<Result>): number | null {
  const e = (r.likes ?? 0) + (r.comments ?? 0) + (r.shares ?? 0) + (r.saves ?? 0);
  return r.reach && r.reach > 0 ? Math.round((e / r.reach) * 1000) / 10 : null;
}

export function ContentResults({ itemId, publishedOn, channel }: { itemId: string; publishedOn: string | null; channel?: string | null }) {
  const { supabase } = useOsMe();
  const dir = useDirectory();
  const rows = useQuery<Result[]>((s) => s.from("os_content_results").select("*").eq("item_id", itemId).order("measured_on", { ascending: false }), [itemId]);
  const perf = useQuery<Perf | null>((s) => s.from("os_content_performance").select("*").eq("item_id", itemId).maybeSingle(), [itemId]);
  const blank = { measured_on: todayJakarta(), platform: channel ?? "", source: "platform_insights", evidence_url: "", note: "", ...Object.fromEntries(METRICS.map((m) => [m, ""])) } as Record<string, string>;
  const [f, setF] = useState<Record<string, string>>(blank);
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const due = perf.data?.due_on ?? (publishedOn ? addDays(publishedOn.slice(0, 10), 7) : null);
  const early = due && todayJakarta() < due;
  const p = perf.data;
  const save = async () => {
    setErr(null);
    const seven = !!due && f.measured_on >= due && p?.status === "awaiting_report";
    const { error } = await supabase.from("os_content_results").insert({
      item_id: itemId, measured_on: f.measured_on, platform: f.platform.trim() || null, source: f.source, evidence_url: f.evidence_url.trim() || null,
      insights_link: f.evidence_url.trim() || null, note: f.note.trim() || null, is_seven_day: seven,
      ...Object.fromEntries(METRICS.map((m) => [m, num(f[m])])),
      engagements: (num(f.likes) ?? 0) + (num(f.comments) ?? 0) + (num(f.shares) ?? 0) + (num(f.saves) ?? 0) || null,
    });
    if (error) return setErr(friendlyError(error.message));
    setF(blank); rows.reload(); perf.reload();
  };
  const act = async (action: string, text?: string) => {
    setErr(null);
    const { error } = await supabase.rpc("os_content_perf_action", { p_item: itemId, p_action: action, p_note: text ?? null });
    if (error) return setErr(/^(Only|Submit|Review|Write|Not allowed|This content)/.test(error.message) ? error.message : friendlyError(error.message));
    setNote(""); perf.reload();
  };
  return (
    <div className="mt-2 rounded-lg border border-[#E6E9EE] p-3 text-sm" data-testid="os-content-results">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold">Performance</p>
        {p && <Badge tone={PERF_STATUS[p.status]?.tone ?? "neutral"}>{PERF_STATUS[p.status]?.label ?? p.status}</Badge>}
        {p?.below_target && <Badge tone="amber">Below {p.target_likes} likes target</Badge>}
      </div>
      <p className={cn("text-xs", muted)}>{due ? (early ? `The 7-day report is due on ${fmtDate(due)}. Earlier readings are saved as interim results.` : `7-day report due ${fmtDate(due)}. Record what the platform shows, with a screenshot link.`) : "Record results about seven days after it went live."}</p>
      {(rows.data ?? []).map((r) => {
        const er = engagementRate(r);
        return (
          <p key={r.id} className="mt-1 text-xs">
            {r.is_seven_day && <Badge tone="blue" className="mr-1">7-day</Badge>}{fmtDate(r.measured_on)}{r.platform ? ` · ${r.platform}` : ""}: {METRICS.filter((m) => r[m] != null).map((m) => `${LABEL[m] ?? m} ${r[m]}`).join(" · ") || "no metrics"}{er != null ? ` · ER ${er}%` : ""}
            {r.note ? ` · ${r.note}` : ""} · {SOURCES.find((s) => s.value === r.source)?.label ?? r.source} · {personLabel(dir?.peopleById ?? new Map(), r.recorded_by, "—")}
            {(r.evidence_url || r.insights_link) && <> · <a className={linkCls} href={(r.evidence_url || r.insights_link)!} target="_blank" rel="noopener noreferrer">evidence</a></>}
          </p>
        );
      })}
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
        <input type="date" className={input} aria-label="Measured on" value={f.measured_on} onChange={(e) => setF({ ...f, measured_on: e.target.value })} />
        <input className={input} placeholder="Platform" aria-label="Platform" value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value })} />
        <Select ariaLabel="Source" value={f.source} onChange={(v) => setF({ ...f, source: v })} options={SOURCES} className="col-span-2 sm:col-span-3" />
        {METRICS.map((k) => (
          <input key={k} type="number" min={0} inputMode="numeric" className={input} placeholder={LABEL[k] ?? k[0].toUpperCase() + k.slice(1)} aria-label={LABEL[k] ?? k} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
        ))}
        <input className={cn(input, "col-span-2 sm:col-span-3")} placeholder="Screenshot or insights link (https://…)" aria-label="Evidence link" value={f.evidence_url} onChange={(e) => setF({ ...f, evidence_url: e.target.value })} />
        <input className={cn(input, "col-span-2")} placeholder="Note (format, timing, anything unusual)" aria-label="Note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      </div>
      <button type="button" className={cn(btn, "mt-2")} onClick={save} disabled={!METRICS.some((m) => f[m] !== "") && !f.note.trim()} data-testid="os-content-results-save">
        {due && f.measured_on >= due && p?.status === "awaiting_report" ? "Submit 7-day report" : "Record results"}</button>
      {p && p.status !== "awaiting_report" && (
        <div className="mt-3 space-y-2 border-t border-[#EEF1F5] pt-3">
          {p.context_note && <p className="text-xs"><b>Context:</b> {p.context_note}</p>}
          {p.review_note && <p className="text-xs"><b>Review:</b> {p.review_note} ({personLabel(dir?.peopleById ?? new Map(), p.reviewed_by, "—")}, {fmtDateTime(p.reviewed_at)})</p>}
          {p.insight && <p className="text-xs"><b>Insight for Marketing:</b> {p.insight} ({fmtDateTime(p.shared_at)})</p>}
          {p.status !== "insights_shared" && (
            <>
              <textarea rows={2} className={input} placeholder={p.status === "report_submitted" ? "Review note, or context for a below-target result (reach, format, objective)" : "Insight for Marketing: what to repeat or change"} value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note" />
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btn} disabled={!note.trim()} onClick={() => act("context", note)}>Save context</button>
                {p.status === "report_submitted" && <button type="button" className={btn} onClick={() => act("review", note)}>Mark reviewed</button>}
                <button type="button" className={btnPrimary} disabled={note.trim().length < 10} onClick={() => act("share", note)}>Share insight with Marketing</button>
              </div>
            </>
          )}
        </div>
      )}
      <ErrorLine message={rows.error ?? err} />
    </div>
  );
}
