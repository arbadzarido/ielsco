"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { useDirectory, useQuery } from "@/components/os/data";
import { Badge, Empty, ErrorLine, Loading, PageTitle, Stat, Tabs, linkCls, muted } from "@/components/os/ui";
import { fmtDate, fmtDateTime, personLabel, todayJakarta } from "@/lib/os/meta";
import { departmentName, divisionById } from "@/lib/os/org";
import { lifecycle } from "@/lib/os/submissions";
import { cn } from "@/lib/utils";

// Assignments and reports: every task of kind assignment/report with its lifecycle, submission and review, read from
// os_assignment_board (RLS-filtered like tasks). Statuses come from real activity (start, submit, review), not from
// someone editing a field.
type Row = {
  id: string; title: string; kind: string; assignment_key: string | null; status: string; priority: string; due_date: string | null; owner_person_id: string | null;
  reviewer_person_id: string | null; division_id: string | null; department: string | null; review_state: string; started_at: string | null; submitted_at: string | null;
  approved_at: string | null; completed_at: string | null; submission_required: boolean; current_reviewer: string | null; last_round: number | null;
  last_submission_status: string | null; last_submitted_at: string | null; last_link: string | null;
};
const VIEWS = [
  { key: "sprint", label: "January Sprint · 31 Jan" },
  { key: "reports", label: "Manager reports · 30 Nov" },
  { key: "division", label: "Division assignments · 7 Dec" },
  { key: "review", label: "Needs my review" },
  { key: "mine", label: "Mine" },
  { key: "all", label: "All" },
];
const TONE: Record<string, "neutral" | "teal" | "violet" | "amber" | "green"> = { Assigned: "neutral", Started: "teal", "Under review": "violet", "Revision requested": "amber", Approved: "green", Completed: "green", Cancelled: "neutral" };

export default function AssignmentsPage() {
  const params = useSearchParams();
  const view = VIEWS.some((v) => v.key === params.get("view")) ? params.get("view")! : "sprint";
  const { me } = useOsMe();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const rows = useQuery<Row[]>((s) => s.from("os_assignment_board").select("*").order("due_date", { nullsFirst: false }).order("division_id"), []);
  const today = todayJakarta();
  const all = useMemo(() => rows.data ?? [], [rows.data]);
  const list = useMemo(() => all.filter((r) => {
    if (view === "sprint") return (r.assignment_key ?? "").startsWith("jan-sprint-2027");
    if (view === "reports") return (r.assignment_key ?? "").startsWith("mgr-report-2026-11");
    if (view === "division") return (r.assignment_key ?? "").startsWith("div-assignment-2026-12");
    if (view === "review") return r.review_state === "submitted" && (r.current_reviewer === me.person.id || me.isAdmin);
    if (view === "mine") return r.owner_person_id === me.person.id;
    return true;
  }), [all, view, me]);
  const st = (r: Row) => lifecycle({ status: r.status, review_state: r.review_state, submission_required: r.submission_required, started_at: r.started_at });
  const count = (s: string) => list.filter((r) => st(r) === s).length;
  const overdue = list.filter((r) => r.due_date && r.due_date < today && !["Done", "Cancelled"].includes(r.status) && r.review_state !== "submitted").length;

  return (
    <div>
      <PageTitle title="Assignments and reports" description="Who has started, who has submitted, and what is waiting for review. Status follows real activity: starting the work, submitting it, and the reviewer's decision." />
      <Tabs label="Assignment views" tabs={VIEWS} current={view} hrefFor={(k) => `/os/assignments?view=${k}`} />
      <ErrorLine message={rows.error} />
      {rows.loading && !rows.data ? <Loading /> : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-6">
            <Stat label="Assigned" value={count("Assigned")} />
            <Stat label="Started" value={count("Started")} />
            <Stat label="Under review" value={count("Under review")} tone={count("Under review") ? "amber" : undefined} />
            <Stat label="Revision requested" value={count("Revision requested")} />
            <Stat label="Approved" value={count("Approved") + count("Completed")} />
            <Stat label="Overdue, not submitted" value={overdue} tone={overdue ? "red" : undefined} />
          </div>
          {!list.length ? <Empty title="Nothing here" body={view === "review" ? "No submission is waiting for your review." : "No assignments in this view."} /> : (
            <div className="overflow-x-auto rounded-xl border border-[#E6E9EE] bg-white" data-testid="os-assignment-board">
              <table className="w-full min-w-[1100px] border-collapse text-[13px]">
                <thead><tr>{["Manager / PIC", "Division", "Assignment", "Status", "Submission", "Deadline", "Reviewer", "Review", "Link", "Completed"].map((h) => (
                  <th key={h} className="border-b border-[#DDE2E8] bg-[#F7F8FA] px-2.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-[#66768A]">{h}</th>))}</tr></thead>
                <tbody>
                  {list.map((r) => {
                    const s = st(r);
                    const late = r.due_date && r.due_date < today && !["Done", "Cancelled"].includes(r.status) && r.review_state !== "submitted";
                    return (
                      <tr key={r.id} className="align-middle hover:bg-[#FAFBFC]" data-testid="os-assignment-row">
                        <td className="border-b border-[#EEF1F5] px-2.5 py-2 font-medium">{personLabel(people, r.owner_person_id)}</td>
                        <td className="border-b border-[#EEF1F5] px-2.5 py-2">{divisionById(r.division_id)?.name ?? "—"}<span className={cn("block text-[11px]", muted)}>{departmentName(r.department)}</span></td>
                        <td className="border-b border-[#EEF1F5] px-2.5 py-2"><Link href={`/os/tasks/${r.id}`} className={cn(linkCls, "font-normal")}>{r.title}</Link><span className={cn("block text-[11px]", muted)}>{r.id} · {r.kind === "report" ? "Report" : "Assignment"}</span></td>
                        <td className="border-b border-[#EEF1F5] px-2.5 py-2"><Badge tone={TONE[s] ?? "neutral"}>{s}</Badge>{r.started_at && <span className={cn("block text-[11px]", muted)}>started {fmtDateTime(r.started_at)}</span>}</td>
                        <td className="border-b border-[#EEF1F5] px-2.5 py-2">{r.last_round ? <>Round {r.last_round}<span className={cn("block text-[11px]", muted)}>{fmtDateTime(r.last_submitted_at)}</span></> : <span className={muted}>Not submitted</span>}</td>
                        <td className={cn("border-b border-[#EEF1F5] px-2.5 py-2 tabular-nums", late && "font-medium text-[#A12D2F]")}>{fmtDate(r.due_date)}</td>
                        <td className="border-b border-[#EEF1F5] px-2.5 py-2">{personLabel(people, r.current_reviewer ?? r.reviewer_person_id, "—")}</td>
                        <td className="border-b border-[#EEF1F5] px-2.5 py-2">{r.review_state === "submitted" ? <Badge tone="violet">Waiting</Badge> : r.review_state === "revision_requested" ? <Badge tone="amber">Revision</Badge> : r.review_state === "approved" ? <Badge tone="green">Approved</Badge> : <span className={muted}>—</span>}</td>
                        <td className="border-b border-[#EEF1F5] px-2.5 py-2">{r.last_link ? <a href={r.last_link} target="_blank" rel="noopener noreferrer" className={cn(linkCls, "inline-flex items-center gap-1 font-normal")}>Open<ExternalLink size={12} aria-hidden="true" /></a> : <span className={muted}>—</span>}</td>
                        <td className="border-b border-[#EEF1F5] px-2.5 py-2 tabular-nums">{r.approved_at ? fmtDate(r.approved_at.slice(0, 10)) : r.completed_at ? fmtDate(r.completed_at.slice(0, 10)) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className={cn("mt-2 text-xs", muted)}>Template for the manager reports: open the report task and choose “Create my report document”. Handbook → Division Workflow & Company OS Improvement Report shows the template.</p>
        </>
      )}
    </div>
  );
}
