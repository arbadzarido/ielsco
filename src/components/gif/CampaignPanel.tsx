"use client";

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowRight, Ban, Check, CheckCircle2, ExternalLink, Loader2, Wallet } from "lucide-react";
import { btnLink, btnPrimary, card, cardGloss } from "@/components/dashboard/ui";
import { cn } from "@/lib/utils";
import { campaignTimeline, dayLabel, isOverdue, needsDelegate, requirementDates, wib, wibDay, type Reimbursement, type RequirementState } from "@/lib/gif/eligibility";
import type { PortalData } from "./useDelegatePortal";

// The delegate campaign on the Summer 2027 tab: what to do next, the shared timeline and the filming rules.
export function CampaignPanel({ data: d, items, onOpen }: { data: PortalData; items: RequirementState[]; onOpen: (key: string) => void }) {
  const c = d.campaign;
  if (!c) return null;
  const today = wibDay(new Date().toISOString());
  const timeline = campaignTimeline(c, items.map((i) => i.r), d.allAssignments);
  const byKey = new Map(items.map((i) => [i.r.key, i]));
  const next = items.map((it) => ({ it, ...requirementDates(it.r, d.allAssignments) }))
    .filter((x) => x.due && needsDelegate(x.it.status) && (!x.opens || Date.parse(x.opens) <= Date.now()))
    .sort((a, b) => a.due!.localeCompare(b.due!)).slice(0, 3);
  const days = Math.round((Date.parse(c.launch_on) - Date.parse(today)) / 86400000);
  return (
    <section className={cn(cardGloss, "min-w-0 space-y-5 p-5 sm:p-7")} data-testid="gif-campaign">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="text-xl font-bold sm:text-2xl">{c.title}</h3>
          {c.summary && <p className="mt-1 max-w-2xl text-[15px] text-[#2F4157]/75">{c.summary}</p>}
        </div>
        <p className="shrink-0 rounded-xl bg-[#EAEFF5] px-3 py-2 text-[14px] font-semibold" data-testid="gif-campaign-countdown">
          {days > 1 ? `Starts in ${days} days` : days === 1 ? "Starts tomorrow" : days === 0 ? "Starts today" : today <= c.ends_on ? "Running now" : "Finished"}
        </p>
      </div>

      {next.length > 0 && (
        <div>
          <h4 className="mb-2 text-[15px] font-bold">Do this next</h4>
          <ul className="space-y-2">
            {next.map(({ it, due }) => (
              <li key={it.r.id}>
                <button type="button" onClick={() => onOpen(it.r.key)} className="flex w-full min-w-0 items-center justify-between gap-3 rounded-xl border border-[#E3E7ED] bg-white px-4 py-3 text-left hover:border-[#577E90] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#577E90]">
                  <span className="min-w-0"><span className="block font-semibold leading-snug">{it.r.title}</span>
                    <span className={cn("block text-[13px]", isOverdue(it.status, due) || it.status === "revision_required" ? "font-semibold text-[#B4383A]" : "text-[#2F4157]/65")}>
                      {it.status === "revision_required" ? "Arba asked for a change" : isOverdue(it.status, due) ? `Late. It was due ${wib(due!)}, and you can still send it` : `Due ${wib(due!)}, 23:59 WIB`}</span></span>
                  <ArrowRight size={18} className="shrink-0 text-[#2F4157]/40" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <h4 className="mb-2 text-[15px] font-bold">Timeline</h4>
        <ol className="space-y-1" data-testid="gif-campaign-timeline">
          {timeline.map((m) => {
            const done = m.keys.length > 0 && m.keys.every((k) => { const s = byKey.get(k)?.status; return s && !needsDelegate(s); });
            const now = m.from <= today && today <= m.to;
            return (
              <li key={`${m.from}-${m.title}`} className={cn("grid grid-cols-[92px_1fr] gap-3 rounded-lg px-2 py-2 text-[14px] sm:grid-cols-[130px_1fr]", now && "bg-[#EAEFF5]")}>
                <span className="tabular-nums text-[#2F4157]/70">{m.from === m.to ? dayLabel(m.from) : `${dayLabel(m.from)} – ${dayLabel(m.to)}`}</span>
                <span className="min-w-0"><span className="font-semibold">{m.title}{done && <CheckCircle2 size={15} className="ml-1.5 inline text-[#2E6B4F]" aria-label="Sent" />}</span>
                  {m.detail && <span className="block text-[#2F4157]/70">{m.detail}</span>}</span>
              </li>
            );
          })}
        </ol>
        <p className="mt-2 text-[13px] text-[#2F4157]/60">Deadlines end at 23:59 WIB. Late work is still accepted until the catch-up week ends.</p>
      </div>

      <details className="rounded-xl bg-[#F7F8FA] p-4">
        <summary className="cursor-pointer text-[15px] font-bold">Before you post</summary>
        <div className="mt-3 grid grid-cols-1 gap-4 text-[14px] sm:grid-cols-2">
          <ul className="space-y-2">{(c.rules.do ?? []).map((x) => <li key={x} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-[#2E6B4F]" aria-hidden="true" />{x}</li>)}</ul>
          <ul className="space-y-2">{(c.rules.dont ?? []).map((x) => <li key={x} className="flex gap-2"><Ban size={16} className="mt-0.5 shrink-0 text-[#B4383A]" aria-hidden="true" />{x}</li>)}</ul>
        </div>
        {!!c.rules.facts?.length && <><p className="mt-4 text-[14px] font-semibold">Facts you can use</p><ul className="mt-1 list-disc space-y-1 pl-5 text-[14px]">{c.rules.facts.map((x) => <li key={x}>{x}</li>)}</ul></>}
        {c.rules.link && <a href={c.rules.link} target="_blank" rel="noopener noreferrer" className={cn(btnLink, "mt-3 text-[14px]")}>Open the GIF website <ExternalLink size={14} /></a>}
      </details>
    </section>
  );
}

export function ReimbursementCard({ supabase, rows, onChanged }: { supabase: SupabaseClient; rows: Reimbursement[]; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  if (!rows.length) return null;
  const cash = rows.find((r) => r.kind === "cash"), credit = rows.find((r) => r.kind === "mentoring_credit");
  const total = rows.reduce((s, r) => s + Number(r.amount), 0);
  const confirm = async () => {
    setBusy(true); setErr("");
    const { error } = await supabase.rpc("gif_confirm_reimbursement", { p_id: cash!.id });
    setBusy(false);
    if (error) setErr(error.message); else await onChanged();
  };
  return (
    <section className={cn(card, "min-w-0 space-y-3 p-5 sm:p-6")} data-testid="gif-reimbursement">
      <h3 className="flex items-center gap-2 text-lg font-bold"><Wallet size={18} aria-hidden="true" /> Your SGD {total} reimbursement</h3>
      <p className="text-[14px] text-[#2F4157]/75">IELSco owes you SGD {total} from GIF 2026. You receive it in two parts.</p>
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {cash && (
          <div className="rounded-xl bg-[#F7F8FA] p-4">
            <dt className="font-semibold">SGD {Number(cash.amount)} cash</dt>
            <dd className="mt-1 text-[14px] text-[#2F4157]/75">Arba sends this from personal funds, because we can&apos;t withdraw from the company account right now.</dd>
            <dd className="mt-2 text-[14px] font-semibold" data-testid="gif-cash-status">{cash.confirmed_at ? "Received. You confirmed it." : cash.status === "settled" ? `Sent on ${dayLabel(cash.settled_on!)}` : "Not sent yet"}</dd>
            {cash.status === "settled" && !cash.confirmed_at && (
              <button type="button" className={cn(btnPrimary, "mt-3 w-full px-4 py-2 text-[14px] sm:w-auto")} disabled={busy} onClick={() => void confirm()} data-testid="gif-cash-confirm">
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} I received it</button>
            )}
          </div>
        )}
        {credit && (
          <div className="rounded-xl bg-[#F7F8FA] p-4">
            <dt className="font-semibold">SGD {Number(credit.amount)} mentoring credit</dt>
            <dd className="mt-1 text-[14px] text-[#2F4157]/75">This goes towards your place in the GIF Summer 2027 Mentoring Program. It is saved under your name.</dd>
            <dd className="mt-2 text-[14px] font-semibold">{credit.status === "settled" ? `Applied on ${dayLabel(credit.settled_on!)}` : "Ready to use when you join"}</dd>
          </div>
        )}
      </dl>
      <p className="text-[13px] text-[#2F4157]/60">Never send bank details here. Arba contacts you directly about the transfer.</p>
      {err && <p role="alert" className="text-[14px] text-[#B4383A]">{err}</p>}
    </section>
  );
}
