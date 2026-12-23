"use client";

// Delegate campaign tracker: who has started, who is late, what waits for review and what each delegate is owed.
// Reads one sanitised snapshot (gif_monitor_snapshot): no letters, feedback, reflections, screenshots, message texts or
// senders. Founders and the Growth and Operations managers can open it; only GIF admins get the payment controls.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Download, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { btnLink, btnSecondary, card, cardGloss, focusRing, inputClass } from "@/components/dashboard/ui";
import { cn } from "@/lib/utils";
import { STATUS_LABEL, combineStatuses, fmtDateTime, isHttpUrl, toCsv, type Assessment, type Assignment, type DisplayStatus, type Submission } from "@/lib/gif/portal";
import {
  campaignTimeline, computeEligibility, dayLabel, isOverdue, needsDelegate, requirementDates, round1, wib,
  type Campaign, type Category, type Eligibility, type Reimbursement, type Requirement, type RequirementState, type Review, type Signals, type VerificationRequest,
} from "@/lib/gif/eligibility";
import type { RosterRow } from "@/lib/gif/report";
import { StatusPill } from "../shared";

interface Snapshot {
  campaign: Campaign | null; roster: RosterRow[]; assignments: Assignment[]; submissions: Submission[]; assessments: Assessment[];
  categories: Category[]; requirements: Requirement[]; reviews: Review[]; requests: VerificationRequest[]; signals: Signals[]; reimbursements?: Reimbursement[]; // founders and GIF admins only
}
interface Row { r: RosterRow; el: Eligibility; items: RequirementState[]; late: RequirementState[]; prep: DisplayStatus; work: DisplayStatus; community: DisplayStatus; reels: (RequirementState | undefined)[] }
const PREP = ["elco_ai", "elco_pass", "public_profile"];
const REELS = ["reels_1", "reels_2", "reels_3", "reels_4"];
const WORK = ["day2_group", "day3_group", "day2_reflection", "day3_reflection"];
const COMMUNITY = ["stories", "feedback", "letters", "messages"];

export function CampaignTracker({ supabase, canPay = false, openSubmission }: { supabase: SupabaseClient; canPay?: boolean; openSubmission?: (id: string) => void }) {
  const [d, setD] = useState<Snapshot | null>(null);
  const [err, setErr] = useState("");
  const [show, setShow] = useState<"all" | "late" | "review" | "notlinked">("all");
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("gif_monitor_snapshot");
    if (error) setErr(error.message); else { setErr(""); setD(data as Snapshot); }
  }, [supabase]);
  useEffect(() => { void load(); }, [load]);

  const rows = useMemo<Row[]>(() => !d ? [] : d.roster.map((r) => {
    const el = computeEligibility({ categories: d.categories, requirements: d.requirements, assignments: d.assignments, submissions: d.submissions, delegateId: r.delegate_id, teamId: r.team_id,
      reviews: d.reviews, requests: d.requests, signals: d.signals.find((s) => s.delegate_id === r.delegate_id) ?? null });
    const items = el.categories.flatMap((c) => c.items);
    const pick = (keys: string[]) => combineStatuses(items.filter((i) => keys.includes(i.r.key)).map((i) => i.status));
    return { r, el, items, late: items.filter((i) => isOverdue(i.status, requirementDates(i.r, d.assignments).due)), prep: pick(PREP), work: pick(WORK), community: pick(COMMUNITY),
      reels: REELS.map((k) => items.find((i) => i.r.key === k)) };
  }), [d]);

  if (err) return <p role="alert" className={cn(card, "p-5 text-[#B4383A]")}>{/not allowed/.test(err) ? "This view is for founders and the Growth and Operations managers." : err}</p>;
  if (!d) return <p className="flex items-center gap-2 py-8 text-[#2F4157]/70"><Loader2 size={18} className="animate-spin" /> Loading the campaign…</p>;

  const sent = rows.flatMap((x) => x.reels).filter((i) => i && !needsDelegate(i.status)).length;
  const approved = rows.flatMap((x) => x.reels).filter((i) => i?.verified).length;
  // A group project counts once in the review queue, not once per member.
  const queue = new Set(rows.flatMap((x) => x.items.filter((i) => i.status === "submitted" || i.status === "under_review").map((i) => i.submission?.id ?? `${i.r.id}:${x.r.delegate_id}`)));
  const money = d.reimbursements, cash = (money ?? []).filter((b) => b.kind === "cash"), credit = (money ?? []).filter((b) => b.kind === "mentoring_credit");
  const kpis: [string, string, string?][] = [
    ["Delegates ready", `${rows.filter((x) => !needsDelegate(x.prep)).length}/${rows.length}`, "Elco AI, Elco-Pass, profile"],
    ["Reels sent", `${sent}/${rows.length * 4}`, `${approved} approved`],
    ["Delegates with late work", String(rows.filter((x) => x.late.length).length)],
    ["Waiting for Arba's review", String(queue.size)],
    ...(money ? [["Cash sent", `${cash.filter((b) => b.status === "settled").length}/${cash.length}`, "SGD 20 each"] as [string, string, string]] : []),
  ];
  const shown = rows.filter((x) => show === "all" || (show === "late" ? x.late.length > 0 : show === "review" ? x.el.pendingReview > 0 : !x.r.linked));
  const timeline = campaignTimeline(d.campaign, d.requirements, d.assignments);
  const csv = () => {
    const text = toCsv(["ID", "Delegate", "Team", "Signed in", "Verified %", "Late tasks", ...d.requirements.map((q) => q.title), ...(money ? ["Cash SGD 20", "Credit SGD 30"] : [])],
      rows.map((x) => [x.r.participant_id, x.r.full_name, x.r.team_name, x.r.linked ? "Yes" : "No", round1(x.el.percent), x.late.map((i) => i.r.title).join("; "),
        ...d.requirements.map((q) => STATUS_LABEL[x.items.find((i) => i.r.id === q.id)?.status ?? "not_started"]),
        ...(money ? [cash, credit] : []).map((l) => { const b = l.find((y) => y.delegate_id === x.r.delegate_id); return b?.confirmed_at ? "Received" : b?.status === "settled" ? "Sent or applied" : "Pending"; })]));
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = `gif-delegate-campaign-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="min-w-0 space-y-6" data-testid="gif-tracker">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0"><h2 className="text-xl font-bold">{d.campaign?.title ?? "Delegate campaign"}</h2>
          {d.campaign && <p className="text-[14px] text-[#2F4157]/70">Launch {dayLabel(d.campaign.launch_on)} · catch-up ends {dayLabel(d.campaign.ends_on)} · all deadlines 23:59 WIB</p>}</div>
        <div className="flex gap-2"><button type="button" className={cn(btnSecondary, "px-4 py-2 text-[14px]")} onClick={() => void load()}><RefreshCw size={15} /> Refresh</button>
          <button type="button" className={cn(btnSecondary, "px-4 py-2 text-[14px]")} onClick={csv} data-testid="gif-tracker-csv"><Download size={15} /> CSV</button></div>
      </div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5" data-testid="gif-tracker-kpis">
        {kpis.map(([l, v, h]) => <div key={l} className={cn(cardGloss, "p-4")}><dt className="text-[13px] font-semibold text-[#2F4157]/65">{l}</dt><dd className="mt-1 text-2xl font-bold">{v}</dd>{h && <p className="text-[12px] text-[#2F4157]/55">{h}</p>}</div>)}
      </dl>

      <section className="min-w-0 space-y-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Show delegates">
          {([["all", "All delegates"], ["late", "Late"], ["review", "Waiting for review"], ["notlinked", "Never signed in"]] as const).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)} className={cn("rounded-full border px-3 py-1.5 text-[13px] font-semibold", focusRing, show === k ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#E3E7ED] bg-white")}>{l}</button>))}
        </div>
        <div className={cn(card, "overflow-x-auto")}>
          <table className="w-full min-w-[1120px] text-left text-[14px]" data-testid="gif-tracker-table">
            <thead className="border-b border-[#E3E7ED] bg-[#F7F8FA] text-[12px] text-[#2F4157]/65">
              <tr>{["Delegate", "Get ready", "Reels 1", "Reels 2", "Reels 3", "Reels 4", "Day 2 and 3 work", "Feedback and messages", "Verified"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {shown.map((x) => (
                <tr key={x.r.delegate_id} className="border-b border-[#E3E7ED] align-top last:border-0" data-testid="gif-tracker-row">
                  <td className="px-3 py-3"><button type="button" aria-expanded={open === x.r.delegate_id} onClick={() => setOpen(open === x.r.delegate_id ? null : x.r.delegate_id)} className={cn("text-left font-semibold hover:underline", focusRing)}>{x.r.full_name}</button>
                    <span className="block text-[12px] text-[#2F4157]/60">{x.r.team_name}{x.r.linked ? "" : " · never signed in"}</span>
                    {x.late.length > 0 && <span className="text-[12px] font-semibold text-[#B4383A]">{x.late.length} late</span>}
                    {open === x.r.delegate_id && (
                      <ul className="mt-2 w-72 space-y-1 text-[13px]">{x.items.map((i) => { const { due } = requirementDates(i.r, d.assignments); return (
                        <li key={i.r.id}><span className="font-medium">{i.r.title}</span>: {STATUS_LABEL[i.status]}{due && needsDelegate(i.status) ? `, due ${wib(due)}` : ""}</li>); })}</ul>)}
                  </td>
                  <td className="px-3 py-3"><StatusPill status={x.prep} /></td>
                  {x.reels.map((i, n) => <td key={n} className="px-3 py-3">{i && <StatusPill status={i.status} />}
                    {typeof i?.submission?.responses.reels_url === "string" && isHttpUrl(i.submission.responses.reels_url) && <a href={i.submission.responses.reels_url} target="_blank" rel="noopener noreferrer" className={cn(btnLink, "mt-1 text-[12px]")}>Watch <ExternalLink size={12} /></a>}
                    {openSubmission && i?.submission && i.status !== "in_progress" && <button type="button" className={cn(btnLink, "mt-1 block text-[12px]")} onClick={() => openSubmission(i.submission!.id)}>Review</button>}</td>)}
                  <td className="px-3 py-3"><StatusPill status={x.work} /></td>
                  <td className="px-3 py-3"><StatusPill status={x.community} /></td>
                  <td className="px-3 py-3 font-bold tabular-nums">{round1(x.el.percent)}%</td>
                </tr>))}
              {!shown.length && <tr><td colSpan={9} className="px-4 py-8 text-center text-[#2F4157]/60">No delegates here.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className={cn(card, "min-w-0 p-5")}>
          <h3 className="mb-3 text-lg font-bold">Timeline</h3>
          <ol className="space-y-2 text-[14px]">
            {timeline.map((m) => {
              const all = m.keys.length * rows.length;
              const done = rows.reduce((s, x) => s + x.items.filter((i) => m.keys.includes(i.r.key) && !needsDelegate(i.status)).length, 0);
              return <li key={`${m.from}-${m.title}`} className="grid grid-cols-[110px_1fr_auto] gap-3"><span className="tabular-nums text-[#2F4157]/65">{m.from === m.to ? dayLabel(m.from) : `${dayLabel(m.from)} – ${dayLabel(m.to)}`}</span>
                <span className="min-w-0"><span className="font-semibold">{m.title}</span>{m.detail && <span className="block text-[13px] text-[#2F4157]/65">{m.detail}</span>}</span>
                {all > 0 && <span className="font-semibold tabular-nums">{done}/{all}</span>}</li>;
            })}
          </ol>
        </section>
        {money && <Money supabase={supabase} rows={rows} list={money} canPay={canPay} onSaved={load} />}
      </div>
    </div>
  );
}

function Money({ supabase, rows, list, canPay, onSaved }: { supabase: SupabaseClient; rows: Row[]; list: Reimbursement[]; canPay: boolean; onSaved: () => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null); const [msg, setMsg] = useState("");
  const [on, setOn] = useState(() => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }));
  const set = async (b: Reimbursement, settled: boolean) => {
    setBusy(b.id); setMsg("");
    const { error } = await supabase.rpc("gif_admin_set_reimbursement", { p_id: b.id, p_settled: settled, p_on: settled ? on : null, p_note: null });
    setBusy(null); if (error) setMsg(error.message); else await onSaved();
  };
  const total = (k: Reimbursement["kind"], s?: string) => list.filter((b) => b.kind === k && (!s || b.status === s)).reduce((n, b) => n + Number(b.amount), 0);
  const label = (b: Reimbursement) => b.confirmed_at ? `Received, confirmed ${fmtDateTime(b.confirmed_at)}` : b.status === "settled" ? `${b.kind === "cash" ? "Sent" : "Applied"} ${dayLabel(b.settled_on!)}` : b.kind === "cash" ? "Not sent" : "Not used yet";
  return (
    <section className={cn(card, "min-w-0 p-5")} data-testid="gif-money">
      <h3 className="text-lg font-bold">SGD 50 reimbursement</h3>
      <p className="mt-1 text-[14px] text-[#2F4157]/70">Cash from Arba&apos;s personal funds: SGD {total("cash", "settled")} of {total("cash")} sent. IELSco owes Arba back what is sent. Mentoring credit: SGD {total("mentoring_credit", "settled")} of {total("mentoring_credit")} used.</p>
      {canPay && <label className="mt-3 flex flex-wrap items-center gap-2 text-[14px]"><span className="font-semibold">Date of the transfer</span><input type="date" className={cn(inputClass, "w-auto py-1.5 text-[14px]")} value={on} onChange={(e) => setOn(e.target.value)} /></label>}
      <ul className="mt-3 divide-y divide-[#EEF1F5]">
        {rows.map((x) => (
          <li key={x.r.delegate_id} className="py-2.5 text-[14px]"><p className="font-semibold">{x.r.full_name}</p>
            {(["cash", "mentoring_credit"] as const).map((k) => { const b = list.find((y) => y.delegate_id === x.r.delegate_id && y.kind === k); if (!b) return null; return (
              <p key={k} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[13px] text-[#2F4157]/75"><span>SGD {Number(b.amount)} {k === "cash" ? "cash" : "credit"}: {label(b)}</span>
                {canPay && !b.confirmed_at && <button type="button" className={cn(btnLink, "text-[13px]")} disabled={busy !== null} onClick={() => void set(b, b.status !== "settled")} data-testid={`gif-pay-${k}`}>{busy === b.id ? "Saving…" : b.status === "settled" ? "Undo" : k === "cash" ? "Mark as sent" : "Mark as used"}</button>}</p>); })}
          </li>))}
      </ul>
      {msg && <p role="alert" className="mt-2 text-[14px] text-[#B4383A]">{msg}</p>}
    </section>
  );
}
