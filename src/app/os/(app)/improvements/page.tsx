"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useOsMe } from "@/components/os/OsProvider";
import { friendlyError, useDirectory, useQuery } from "@/components/os/data";
import { Badge, Empty, ErrorLine, Loading, PageTitle, Stat, input, linkCls, muted, panel } from "@/components/os/ui";
import { personLabel } from "@/lib/os/meta";
import { DIVISIONS, divisionById } from "@/lib/os/org";
import { cn } from "@/lib/utils";

// Manager feedback decision matrix: every suggestion from the "Division Workflow & Company OS Improvement Report"
// assignments, with the manager's original words kept as written (the database refuses edits to them). Founders set the
// decision and status; managers and the authors read it.
type Item = {
  id: string; item_key: string; source_task_id: string | null; source_ref: string | null; source_status: string; division_id: string | null; author_person_id: string | null;
  original_feedback: string; problem: string | null; proposed_solution: string | null; benefit: string | null; complexity: string; priority: string;
  decision: string; decision_note: string | null; where_in_os: string | null; status: string; implemented_ref: string | null;
};
const DECISIONS: { value: string; label: string; tone: "green" | "blue" | "neutral" | "red" | "amber" }[] = [
  { value: "implement_now", label: "Implement now", tone: "green" }, { value: "later", label: "Later", tone: "blue" },
  { value: "already_exists", label: "Already exists", tone: "neutral" }, { value: "not_recommended", label: "Not recommended", tone: "red" },
  { value: "needs_clarification", label: "Needs clarification", tone: "amber" },
];
const STATUSES = ["open", "in_progress", "done", "deferred", "closed"];
const statusLabel = (s: string) => s.replace("_", " ").replace(/^./, (c) => c.toUpperCase());

export default function ImprovementsPage() {
  const { supabase, me } = useOsMe();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const items = useQuery<Item[]>((s) => s.from("os_improvement_items").select("*").order("item_key"), []);
  const [div, setDiv] = useState("");
  const [dec, setDec] = useState("");
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [err, setErr] = useState<string | null>(null);
  const rows = useMemo(() => (items.data ?? []).filter((i) => (!div || i.division_id === div) && (!dec || i.decision === dec)
    && (!q || `${i.original_feedback} ${i.problem ?? ""} ${i.proposed_solution ?? ""}`.toLowerCase().includes(q.toLowerCase()))), [items.data, div, dec, q]);
  const count = (d: string) => (items.data ?? []).filter((i) => i.decision === d).length;
  const update = async (id: string, patch: Partial<Item>) => {
    setErr(null);
    const { error } = await supabase.from("os_improvement_items").update(patch).eq("id", id);
    if (error) setErr(friendlyError(error.message)); else items.reload();
  };
  return (
    <div className="pb-20">
      <PageTitle title="Manager feedback: decision matrix" crumbs={[{ label: "Assignments and reports", href: "/os/assignments?tab=reports" }]}
        description="Every suggestion from the Division Workflow & Company OS Improvement Reports. The manager's own words are kept exactly as written; the analysis and decision sit beside them." />
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {DECISIONS.map((d) => <Stat key={d.value} label={d.label} value={count(d.value)} />)}
      </div>
      <div className="mb-4 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
        <select className={cn(input, "sm:w-48")} value={div} onChange={(e) => setDiv(e.target.value)} aria-label="Division"><option value="">All divisions</option>{DIVISIONS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        <select className={cn(input, "sm:w-52")} value={dec} onChange={(e) => setDec(e.target.value)} aria-label="Decision"><option value="">Any decision</option>{DECISIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select>
        <input type="search" className={cn(input, "sm:w-64")} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search feedback" aria-label="Search feedback" />
      </div>
      <ErrorLine message={items.error ?? err} />
      {items.loading && !items.data ? <Loading /> : !rows.length ? <Empty title="No items" body="Nothing matches, or you don't have access to this matrix." /> : (
        <ul className="space-y-3" data-testid="os-improvements">
          {rows.map((i) => { const d = DECISIONS.find((x) => x.value === i.decision); return (
            <li key={i.id} className={cn(panel, "p-4 text-sm")} data-testid="os-improvement">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{i.id}</span>
                <span className={muted}>{divisionById(i.division_id)?.name ?? "—"} · {personLabel(people, i.author_person_id, "—")} · {i.source_task_id ? <Link className={linkCls} href={`/os/tasks/${i.source_task_id}`}>{i.source_ref ?? i.source_task_id}</Link> : i.source_ref}{i.source_status === "draft" ? " (unsubmitted draft)" : ""}</span>
                <span className="flex-1" />
                <Badge tone={d?.tone ?? "neutral"}>{d?.label ?? i.decision}</Badge>
                <Badge tone="neutral">{i.priority} · {i.complexity} effort</Badge>
                <Badge tone={i.status === "done" ? "green" : i.status === "in_progress" ? "teal" : "neutral"}>{statusLabel(i.status)}</Badge>
              </div>
              <blockquote className="mt-2 border-l-2 border-[#C9D3DE] pl-3 text-[#1F2D3D]"><span className={cn("block text-[11px] font-semibold uppercase tracking-wide", muted)}>Original feedback</span>{i.original_feedback}</blockquote>
              <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-[140px_1fr]">
                {[["Problem", i.problem], ["Proposed solution", i.proposed_solution], ["Benefit", i.benefit], ["Where in the OS", i.where_in_os], ["Decision note", i.decision_note], ["Implemented in", i.implemented_ref]].filter(([, v]) => v).map(([k, v]) => (
                  <div key={k} className="contents"><dt className={muted}>{k}</dt><dd>{v}</dd></div>))}
              </dl>
              {me.isAdmin && (
                <div className="mt-3 flex flex-wrap gap-2 border-t border-[#EEF1F5] pt-3">
                  <select className={cn(input, "w-52")} value={i.decision} onChange={(e) => update(i.id, { decision: e.target.value })} aria-label={`Decision for ${i.id}`}>{DECISIONS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select>
                  <select className={cn(input, "w-40")} value={i.status} onChange={(e) => update(i.id, { status: e.target.value })} aria-label={`Status of ${i.id}`}>{STATUSES.map((x) => <option key={x} value={x}>{statusLabel(x)}</option>)}</select>
                  <NoteEditor value={i.decision_note ?? ""} onSave={(v) => update(i.id, { decision_note: v || null })} />
                </div>
              )}
            </li>); })}
        </ul>
      )}
    </div>
  );
}

function NoteEditor({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  return <input className={cn(input, "min-w-64 flex-1")} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onSave(v.trim())} placeholder="Decision note (saved when you leave the field)" aria-label="Decision note" />;
}
