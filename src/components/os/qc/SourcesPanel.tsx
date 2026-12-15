"use client";

// Sources of truth for a task: approved policies and decisions first, then strategy, SOPs and records, with drafts and
// superseded documents labelled. Conflicts are shown, never resolved here. From os_task_sources (the person's own access).
import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, ExternalLink } from "lucide-react";
import { useQuery } from "@/components/os/data";
import { Badge, btnGhost, linkCls, muted, panel } from "@/components/os/ui";
import { TIER_TONE, sourceHref, type SourceRef, type SourceRow } from "@/lib/os/qc";
import { fmtDate } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

const useTaskSources = (taskId: string, on = true) =>
  useQuery<SourceRow[]>((s) => (on ? s.rpc("os_task_sources", { p_task: taskId }) : Promise.resolve({ data: [], error: null })), [taskId, on]);

function Row({ s }: { s: SourceRow }) {
  const href = sourceHref(s);
  return (
    <>
      <div className="flex items-start gap-2">
        {href ? <Link href={href} className={cn(linkCls, "min-w-0 break-words font-normal")}>{s.title}</Link> : <span className="min-w-0 break-words">{s.title}</span>}
        {s.url && <a href={s.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${s.title}`} className={cn(linkCls, "mt-0.5 shrink-0")}><ExternalLink size={13} aria-hidden="true" /></a>}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <Badge tone={TIER_TONE[s.tier] ?? "neutral"}>{s.tier_label}</Badge>
        <span className={muted}>{[s.kind === "decision" ? null : s.id, s.version, s.status, s.approved_at ? `approved ${fmtDate(s.approved_at.slice(0, 10))}` : null].filter(Boolean).join(" · ")}</span>
      </div>
      {s.flag && <p className="mt-0.5 text-xs text-[#865400]">{s.flag}</p>}
    </>
  );
}

export function SourcesPanel({ taskId }: { taskId: string }) {
  const q = useTaskSources(taskId);
  const [all, setAll] = useState(false);
  const rows = q.data ?? [];
  const conflicts = [...new Set(rows.map((r) => r.conflict).filter(Boolean))] as string[];
  const shown = all ? rows : rows.slice(0, 5);
  return (
    <section className={cn(panel, "p-4")} data-testid="os-sources">
      <h2 className="text-sm font-semibold">Sources of truth</h2>
      <p className={cn("mt-0.5 text-xs", muted)}>What this work should follow, most authoritative first. A draft is not a decision.</p>
      {conflicts.map((c) => (
        <div key={c} className="mt-3 flex gap-2 rounded-lg border border-[#F1D5A6] bg-[#FFFBF2] p-2.5 text-sm" role="note" data-testid="os-source-conflict">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-[#865400]" aria-hidden="true" />
          <div className="min-w-0"><p>{c}</p><p className={cn("mt-0.5 text-xs", muted)}>Not sure which one applies? Ask in a review, or escalate to the person who owns the decision.</p></div>
        </div>
      ))}
      {rows.length ? (
        <ul className="mt-2 divide-y divide-[#F0F2F5] text-sm">{shown.map((s) => <li key={`${s.kind}:${s.id}`} className="py-2"><Row s={s} /></li>)}</ul>
      ) : <p className={cn("mt-3 text-sm", muted)}>{q.loading ? "Looking for linked documents and decisions…" : "No approved document, decision or project is linked yet. Link one to this task or its project, or ask your manager what this work should follow."}</p>}
      {rows.length > 5 && <button type="button" className={cn(btnGhost, "mt-1")} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${rows.length}`}</button>}
    </section>
  );
}

/** Tick the records a question or a decision is based on. Only records the person can open are listed. */
export function SourcePicker({ taskId, value, onChange }: { taskId: string; value: SourceRef[]; onChange: (v: SourceRef[]) => void }) {
  const [open, setOpen] = useState(false);
  const q = useTaskSources(taskId, open);
  const has = (s: SourceRow) => value.some((v) => v.type === s.kind && v.id === s.id);
  const rows = (q.data ?? []).filter((s) => s.tier < 7);
  return (
    <details className="text-sm" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)} data-testid="os-source-picker">
      <summary className={cn("cursor-pointer text-xs font-medium", muted)}>Based on a document or decision?{value.length ? ` (${value.length} chosen)` : " (optional)"}</summary>
      <ul className="mt-2 max-h-56 space-y-1.5 overflow-y-auto rounded-lg border border-[#E6E9EE] bg-white p-2">
        {rows.map((s) => (
          <li key={`${s.kind}:${s.id}`}><label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={has(s)}
            onChange={(e) => onChange(e.target.checked ? [...value, { type: s.kind, id: s.id }].slice(0, 12) : value.filter((v) => !(v.type === s.kind && v.id === s.id)))} />
            <span className="min-w-0">{s.title}<span className={cn("block text-xs", s.tier === 5 ? "text-[#865400]" : muted)}>{s.tier_label}</span></span></label></li>
        ))}
        {!q.loading && !rows.length && <li className={cn("text-xs", muted)}>Nothing is linked to this task or its project yet.</li>}
      </ul>
    </details>
  );
}
