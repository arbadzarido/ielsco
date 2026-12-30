"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useDirectory, useQuery } from "@/components/os/data";
import { useOsMe } from "@/components/os/OsProvider";
import { RecordSheet } from "@/components/os/records";
import { Badge, ErrorLine, Loading, PageTitle, RowList, Select, btnPrimary, linkCls, muted } from "@/components/os/ui";
import { fmtDate, personLabel } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Goal = { id: number; person_id: string; kind: string; period_month: string | null; title: string; description: string | null; status: string; progress: number; progress_note: string | null; achievement: string | null; evidence_url: string | null; manager_feedback: string | null; development_recommendation: string | null; recognition: boolean; task_ids: string[]; updated_at: string };
const STATUSES = [{ value: "draft", label: "Draft" }, { value: "active", label: "Active" }, { value: "achieved", label: "Achieved" }, { value: "partly_achieved", label: "Partly achieved" }, { value: "not_achieved", label: "Not achieved" }, { value: "dropped", label: "Dropped" }];

// /os/goals: individual goals and monthly objectives, progress, evidence, manager feedback, development
// recommendations and recognition. Work itself stays in Tasks; a goal links to the tasks that move it. You see your own
// goals, your direct reports' goals, and (for People, managers and founders) everyone's.
export default function GoalsPage() {
  const { me } = useOsMe();
  const dir = useDirectory();
  const rows = useQuery<Goal[]>((s) => s.from("os_member_goals").select("*").order("period_month", { ascending: false, nullsFirst: false }).order("updated_at", { ascending: false }), []);
  const [person, setPerson] = useState("");
  const [open, setOpen] = useState<Goal | "new" | null>(null);
  const people = dir?.peopleById ?? new Map();
  const ids = useMemo(() => Array.from(new Set((rows.data ?? []).map((g) => g.person_id))), [rows.data]);
  if (rows.loading && !rows.data) return <Loading />;
  const list = (rows.data ?? []).filter((g) => !person || g.person_id === person);
  const cur = open && open !== "new" ? open : null;
  const self = cur ? cur.person_id === me.person.id : true;
  const fields = [
    { key: "person_id", label: "Team member", kind: "person" as const, required: true },
    { key: "kind", label: "Type", kind: "select" as const, required: true, options: [{ value: "goal", label: "Goal" }, { value: "monthly_objective", label: "Monthly objective" }] },
    { key: "period_month", label: "Month (first day)", kind: "date" as const }, { key: "title", label: "Goal", required: true }, { key: "description", label: "Description", kind: "textarea" as const },
    { key: "status", label: "Status", kind: "select" as const, required: true, options: STATUSES }, { key: "progress", label: "Progress (%)" }, { key: "progress_note", label: "Progress update", kind: "textarea" as const },
    { key: "achievement", label: "Achievement", kind: "textarea" as const }, { key: "evidence_url", label: "Evidence link (https://…)" },
    ...(self && me.person.org_role !== "founder" ? [] : [
      { key: "manager_feedback", label: "Manager feedback", kind: "textarea" as const }, { key: "development_recommendation", label: "Development recommendation", kind: "textarea" as const },
      { key: "recognition", label: "Consider for recognition / member story", kind: "checkbox" as const },
    ]),
  ];
  return (
    <div data-testid="os-goals">
      <p className="mb-3 rounded-lg border border-[#F2D7A6] bg-[#FFF8EB] px-3 py-2 text-sm" data-testid="os-moved-note">Personal goals now live on each person&apos;s profile (<Link className="font-medium underline" href="/os/my-info">My information</Link> for your own). This page still lists every goal you can see.</p>
      <PageTitle title="Goals & development" description="Individual goals and monthly objectives with progress, evidence and feedback. Tasks stay in Tasks."
        actions={<button type="button" className={btnPrimary} onClick={() => setOpen("new")}><Plus size={15} aria-hidden="true" />Goal</button>} />
      {ids.length > 1 && <div className="mb-3 max-w-xs"><Select ariaLabel="Person" value={person} onChange={setPerson} placeholder="Everyone I can see" options={ids.map((id) => ({ value: id, label: personLabel(people, id, id) }))} /></div>}
      <ErrorLine message={rows.error} />
      <RowList rows={list} rowKey={(g) => String(g.id)} testId="os-goals-list"
        columns={[
          { key: "t", label: "Goal", primary: true, render: (g) => <button type="button" className="text-left font-medium hover:underline" onClick={() => setOpen(g)}>{g.title}</button> },
          { key: "p", label: "Person", render: (g) => personLabel(people, g.person_id, g.person_id) },
          { key: "m", label: "Month", render: (g) => g.period_month ? fmtDate(g.period_month).replace(/^\d+ /, "") : "—" },
          { key: "s", label: "Status", render: (g) => <Badge tone={g.status === "achieved" ? "green" : g.status === "active" ? "blue" : "neutral"}>{STATUSES.find((s) => s.value === g.status)?.label}</Badge> },
          { key: "pr", label: "Progress", render: (g) => `${g.progress}%` },
          { key: "e", label: "Evidence", render: (g) => g.evidence_url ? <a className={linkCls} href={g.evidence_url} target="_blank" rel="noopener noreferrer">link</a> : "—" },
          { key: "r", label: "", render: (g) => g.recognition ? <Badge tone="violet">Recognition</Badge> : null },
        ]} />
      <p className={cn("mt-2 text-xs", muted)}>Only managers, People and founders write feedback and recommendations; the person writes their own progress and evidence.</p>
      <RecordSheet open={!!open} title={cur ? cur.title : "New goal"} table="os_member_goals" record={cur as unknown as Record<string, unknown> | null} fields={fields}
        defaults={{ person_id: me.person.id, kind: "monthly_objective", status: "active", progress: 0 }}
        onClose={() => setOpen(null)} onSaved={() => { setOpen(null); rows.reload(); }} />
    </div>
  );
}
