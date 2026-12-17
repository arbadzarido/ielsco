"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useDirectory, useQuery } from "@/components/os/data";
import { useOsMe } from "@/components/os/OsProvider";
import { Empty, ErrorLine, Loading, PageTitle, Section, Stat, linkCls, muted, panel } from "@/components/os/ui";
import { addDays, fmtDate, personLabel, todayJakarta } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Task = { id: string; title: string; status: string; priority: string; owner_person_id: string | null; due_date: string | null; division_id: string | null; project_id: string | null; completed_at: string | null };
const HQ = ["DIV-02", "DIV-03", "DIV-04", "DIV-05", "DIV-06", "DIV-10"];
const CODE: Record<string, string> = { "DIV-02": "ops", "DIV-03": "gro", "DIV-04": "cre", "DIV-05": "ppl", "DIV-06": "par", "DIV-10": "mkt" };

// /os/overview: the organisation at a glance for managers and founders. What is being worked on, by whom, what is
// blocked, waiting for review, due next, done this week, and content/report status, per division. Everything comes
// from the signed-in person's own queries (managers see all open divisions; Finance and Legal stay restricted).
export default function OverviewPage() {
  const { me } = useOsMe();
  const dir = useDirectory();
  const today = todayJakarta();
  const weekAgo = addDays(today, -7);
  const tasks = useQuery<Task[]>((s) => s.from("os_tasks").select("id, title, status, priority, owner_person_id, due_date, division_id, project_id, completed_at").is("parent_task_id", null).or(`status.neq.Done,completed_at.gte.${weekAgo}`).neq("status", "Cancelled").limit(3000), [weekAgo]);
  const perf = useQuery<{ status: string; due_on: string }[]>((s) => s.from("os_content_performance").select("status, due_on").neq("status", "insights_shared"), []);
  const speakers = useQuery<{ stage: string; follow_up_date: string | null }[]>((s) => s.from("os_speaker_approaches").select("stage, follow_up_date"), []);
  const partners = useQuery<{ stalled: boolean; decision_pending: string | null; pipeline_status: string }[]>((s) => s.from("os_partnership_pipeline").select("stalled, decision_pending, pipeline_status"), []);
  const leader = me.person.org_role === "founder" || me.person.org_role === "manager" || me.divisions.some((d) => d.is_manager);
  const t = useMemo(() => tasks.data ?? [], [tasks.data]);
  const open = useMemo(() => t.filter((x) => x.status !== "Done"), [t]);
  const by = useMemo(() => HQ.map((d) => {
    const o = open.filter((x) => x.division_id === d);
    return { d, open: o.length, progress: o.filter((x) => x.status === "In Progress").length, blocked: o.filter((x) => x.status === "Blocked").length, review: o.filter((x) => x.status === "In Review").length,
      overdue: o.filter((x) => x.due_date && x.due_date < today).length, done: t.filter((x) => x.division_id === d && x.status === "Done").length, people: new Set(o.map((x) => x.owner_person_id).filter(Boolean)).size };
  }), [open, t, today]);
  if (!leader) return <div><PageTitle title="Organisation overview" /><Empty title="For managers and founders" body="Your own work is in My tasks and your division's workspace." /></div>;
  if (tasks.loading && !tasks.data) return <Loading />;
  const people = dir?.peopleById ?? new Map();
  const divName = (id: string | null) => (id && dir?.divisionById.get(id)?.name) || id || "No division";
  const list = (rows: Task[], empty: string) => rows.length ? (
    <ul className={cn(panel, "divide-y divide-[#F0F2F5] text-sm")}>{rows.slice(0, 12).map((x) => <li key={x.id} className="flex flex-wrap items-center gap-x-3 px-3 py-2"><Link className={cn(linkCls, "font-normal")} href={`/os/tasks/${x.id}`}>{x.title}</Link><span className={cn("text-xs", muted)}>{personLabel(people, x.owner_person_id, "Unassigned")} · {divName(x.division_id)}{x.due_date ? ` · due ${fmtDate(x.due_date, { year: false })}` : ""}</span></li>)}</ul>
  ) : <Empty compact title={empty} />;
  const pf = perf.data ?? [];
  return (
    <div data-testid="os-overview">
      <PageTitle title="Organisation overview" description="What's being worked on, who owns it, what's blocked or waiting for review, what's due next and what was completed this week." />
      <ErrorLine message={tasks.error} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-6">
        <Stat label="Open tasks" value={open.length} href="/os/tasks?view=all" />
        <Stat label="Blocked" value={open.filter((x) => x.status === "Blocked").length} tone={open.some((x) => x.status === "Blocked") ? "red" : undefined} />
        <Stat label="Waiting for review" value={open.filter((x) => x.status === "In Review").length} />
        <Stat label="Overdue" value={open.filter((x) => x.due_date && x.due_date < today).length} tone="amber" href="/os/tasks?view=overdue" />
        <Stat label="Done this week" value={t.filter((x) => x.status === "Done").length} />
        <Stat label="7-day reports due" value={pf.filter((p) => p.status === "awaiting_report" && p.due_on <= today).length} href="/os/reports" />
      </div>
      <Section title="By division">
        <div className="overflow-x-auto rounded-xl border border-[#E6E9EE] bg-white">
          <table className="w-full min-w-[720px] text-[13px]">
            <thead><tr>{["Division", "Open", "In progress", "Blocked", "In review", "Overdue", "Done (7 days)", "People with open work"].map((h) => <th key={h} className="border-b border-[#DDE2E8] bg-[#F7F8FA] px-2.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-[#66768A]">{h}</th>)}</tr></thead>
            <tbody>{by.map((r) => <tr key={r.d}><td className="border-b border-[#EEF1F5] px-2.5 py-1.5"><Link className={linkCls} href={`/os/d/${CODE[r.d]}?tab=workflow`}>{divName(r.d)}</Link></td>{[r.open, r.progress, r.blocked, r.review, r.overdue, r.done, r.people].map((n, i) => <td key={i} className={cn("border-b border-[#EEF1F5] px-2.5 py-1.5 tabular-nums", (i === 2 || i === 4) && n > 0 && "font-semibold text-[#A12D2F]")}>{n}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </Section>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Section title="Blocked">{list(open.filter((x) => x.status === "Blocked"), "Nothing blocked.")}</Section>
        <Section title="Waiting for review">{list(open.filter((x) => x.status === "In Review"), "Nothing waiting for review.")}</Section>
        <Section title="Due in the next 7 days">{list(open.filter((x) => x.due_date && x.due_date >= today && x.due_date <= addDays(today, 7)).sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? "")), "Nothing due this week.")}</Section>
        <Section title="Completed this week">{list(t.filter((x) => x.status === "Done").sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? "")), "Nothing completed in the last 7 days.")}</Section>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Speakers confirmed" value={(speakers.data ?? []).filter((s) => s.stage === "confirmed").length} href="/os/speakers" />
        <Stat label="Speaker follow-ups overdue" value={(speakers.data ?? []).filter((s) => s.follow_up_date && s.follow_up_date < today && !["confirmed", "completed", "declined", "unresponsive"].includes(s.stage)).length} href="/os/speakers" />
        <Stat label="Partners stalled" value={(partners.data ?? []).filter((p) => p.stalled).length} href="/os/d/par?tab=workflow" />
        <Stat label="Partner decisions pending" value={(partners.data ?? []).filter((p) => p.decision_pending).length} href="/os/d/par?tab=workflow" />
      </div>
      <p className={cn("mt-4 text-xs", muted)}>Need to correct or undo something? Every change to work records is in the <Link className={linkCls} href="/os/history">change history</Link>, with revert.</p>
    </div>
  );
}
