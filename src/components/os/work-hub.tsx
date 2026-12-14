"use client";

// Assignments & Reports hub (/os/assignments): Overview · My Work · Assignments · Reports · Reviews, all filtered by one
// period (month, week or day) and the same filters, over the same records: tasks, the assignment board, submissions and
// reviews. Nothing here keeps its own copy of the work; every row links to its task. RLS decides what each person sees.
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, MessageSquareText, Play, Plus, Search, Sparkles } from "lucide-react";
import { useOsMe } from "./OsProvider";
import { friendlyError, useDirectory, useMyScope, useQuery } from "./data";
import { Badge, Empty, ErrorLine, Section, Sheet, Stat, btn, btnGhost, btnPrimary, input, linkCls, muted, panel, ring } from "./ui";
import { TaskSheet } from "./work-forms";
import { fmtDate, fmtDateTime, personLabel } from "@/lib/os/meta";
import { DIVISIONS, divisionById } from "@/lib/os/org";
import { lifecycle } from "@/lib/os/submissions";
import {
  BAND_LABEL, activitySummary, anchorDate, categoryLabel, hoursWaiting, inPeriod, mergeSettings, originLabel, personLoad, planSuggestions,
  teamDelivery, workPoints, isFounderReview, founderReviewQuestion, type Band, type Period, type Suggestion, type WorkSettings, type WorkTask,
} from "@/lib/os/work-model";
import { cn } from "@/lib/utils";

export type HubTab = "overview" | "mine" | "assignments" | "reports" | "reviews";
export const HUB_TABS: { key: HubTab; label: string }[] = [
  { key: "overview", label: "Overview" }, { key: "mine", label: "My Work" }, { key: "assignments", label: "Assignments" },
  { key: "reports", label: "Reports" }, { key: "reviews", label: "Reviews" },
];
/** Old ?view= links keep working: each maps to a tab and the period it used to show. */
export function legacyView(view: string | null): { tab: HubTab; p?: string } | null {
  switch (view) {
    case "sprint": return { tab: "assignments", p: "2027-01" };
    case "reports": return { tab: "reports", p: "2026-11" };
    case "division": return { tab: "assignments", p: "2026-12" };
    case "review": return { tab: "reviews" };
    case "mine": return { tab: "mine" };
    case "all": return { tab: "assignments" };
    default: return null;
  }
}

export type BoardRow = WorkTask & {
  kind: string; assignment_key: string | null; priority: string; department: string | null; review_state: string; current_reviewer: string | null;
  last_round: number | null; last_submitted_at: string | null; last_link: string | null; submission_required: boolean;
};
export type TaskRowW = WorkTask & { priority: string; kind: string; project_id: string | null; created_by: string | null; purpose?: string | null; request_id?: string | null };
export interface Filters { division: string; person: string; status: string; q: string; all: boolean }

const TONE: Record<string, "neutral" | "teal" | "violet" | "amber" | "green" | "red"> = {
  Assigned: "neutral", Started: "teal", "Under review": "violet", "Revision requested": "amber", Approved: "green", Completed: "green", Cancelled: "neutral",
};
const BAND_TONE: Record<Band, "neutral" | "green" | "amber" | "red"> = { under: "neutral", within: "green", near: "amber", over: "red" };
const statusOf = (r: { status: string; review_state?: string | null; submission_required?: boolean; started_at?: string | null }) =>
  lifecycle({ status: r.status, review_state: r.review_state ?? "none", submission_required: !!r.submission_required, started_at: r.started_at ?? null });

/** Wrapping tab bar: never scrolls sideways, wraps onto two lines on a phone. */
export function HubTabs({ current, hrefFor, counts }: { current: HubTab; hrefFor: (k: HubTab) => string; counts?: Partial<Record<HubTab, number>> }) {
  return (
    <nav aria-label="Assignments and reports" className="mb-4 border-b border-[#E6E9EE]">
      <ul className="flex flex-wrap gap-x-1">
        {HUB_TABS.map((t) => (
          <li key={t.key}>
            <Link href={hrefFor(t.key)} scroll={false} aria-current={t.key === current ? "page" : undefined} data-testid={`os-hub-tab-${t.key}`}
              className={cn("-mb-px flex min-h-10 items-center gap-1.5 border-b-2 px-2.5 text-sm font-medium", ring,
                t.key === current ? "border-[#2F4157] text-[#1F2D3D]" : "border-transparent text-[#66768A] hover:text-[#1F2D3D]")}>
              {t.label}{counts?.[t.key] ? <span className="rounded bg-[#FCEBD9] px-1 text-xs text-[#7A4B00]">{counts[t.key]}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function FilterBar({ f, set, people, showPerson }: { f: Filters; set: (k: keyof Filters, v: string | boolean) => void; people: { id: string; label: string }[]; showPerson: boolean }) {
  return (
    <div className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center" data-testid="os-hub-filters">
      <label className="relative col-span-2 sm:w-64">
        <span className="sr-only">Search</span>
        <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8593A3]" aria-hidden="true" />
        <input type="search" value={f.q} onChange={(e) => set("q", e.target.value)} placeholder="Search title or ID" className={cn(input, "pl-8")} />
      </label>
      <label className="sr-only" htmlFor="os-hub-div">Division</label>
      <select id="os-hub-div" className={cn(input, "sm:w-44")} value={f.division} onChange={(e) => set("division", e.target.value)}>
        <option value="">All divisions</option>{DIVISIONS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select>
      <label className="sr-only" htmlFor="os-hub-status">Status</label>
      <select id="os-hub-status" className={cn(input, "sm:w-44")} value={f.status} onChange={(e) => set("status", e.target.value)}>
        <option value="">Any status</option>{["Assigned", "Started", "Under review", "Revision requested", "Approved", "Overdue", "Blocked"].map((s) => <option key={s}>{s}</option>)}
      </select>
      {showPerson && (<>
        <label className="sr-only" htmlFor="os-hub-person">Person</label>
        <select id="os-hub-person" className={cn(input, "sm:w-44")} value={f.person} onChange={(e) => set("person", e.target.value)}>
          <option value="">Everyone</option>{people.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </>)}
      <label className="col-span-2 flex items-center gap-2 text-sm text-[#3A4B60] sm:col-span-1">
        <input type="checkbox" className="h-4 w-4" checked={f.all} onChange={(e) => set("all", e.target.checked)} />Whole history
      </label>
    </div>
  );
}

/** Rows that match the period (by deadline, else submission, else creation) and the filters. */
export function applyFilters<T extends WorkTask & { kind?: string | null; review_state?: string | null; submission_required?: boolean }>(rows: T[], p: Period, f: Filters, today: string): T[] {
  const q = f.q.trim().toLowerCase();
  return rows.filter((r) => {
    if (!f.all && !inPeriod(anchorDate(r) ?? r.submitted_at ?? null, p)) return false;
    if (f.division && r.division_id !== f.division) return false;
    if (f.person && r.owner_person_id !== f.person) return false;
    if (q && !(r.title.toLowerCase().includes(q) || r.id.toLowerCase().includes(q))) return false;
    if (f.status === "Overdue") return isLate(r, today);
    if (f.status === "Blocked") return r.status === "Blocked";
    if (f.status) return statusOf(r) === f.status;
    return true;
  });
}
const isLate = (r: { due_date: string | null; status: string; review_state?: string | null }, today: string) =>
  !!r.due_date && r.due_date < today && !["Done", "Cancelled"].includes(r.status) && r.review_state !== "submitted";

// ── Shared row list: a table on wide screens, cards on phones ─────────────────────────────────────────────────────

function WorkList({ rows, people, today, empty, showReviewer = true, testId }: { rows: BoardRow[]; people: Map<string, { full_name: string; short_name: string | null }>; today: string; empty: string; showReviewer?: boolean; testId: string }) {
  if (!rows.length) return <Empty title="Nothing here" body={empty} compact />;
  return (
    <div data-testid={testId}>
      <ul className="space-y-2 md:hidden">
        {rows.map((r) => (
          <li key={r.id} className={cn(panel, "p-3")} data-testid="os-assignment-row">
            <div className="flex items-start justify-between gap-2">
              <Link href={`/os/tasks/${r.id}`} className={cn(linkCls, "font-medium")}>{r.title}</Link>
              <Badge tone={TONE[statusOf(r)] ?? "neutral"}>{statusOf(r)}</Badge>
            </div>
            <p className={cn("mt-1 text-xs", muted)}>{r.id} · {personLabel(people, r.owner_person_id)} · {divisionById(r.division_id)?.name ?? "—"}</p>
            <p className={cn("mt-1 text-xs", isLate(r, today) ? "font-medium text-[#A12D2F]" : muted)}>Due {fmtDate(r.due_date)}{r.last_round ? ` · Round ${r.last_round} sent ${fmtDateTime(r.last_submitted_at)}` : " · Not submitted"}</p>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-hidden rounded-xl border border-[#E6E9EE] bg-white md:block">
        <table className="w-full table-fixed border-collapse text-[13px]">
          <thead><tr>{["Assignment", "Owner", "Status", "Submission", "Due", ...(showReviewer ? ["Reviewer"] : []), "Link"].map((h, i) => (
            <th key={h} className={cn("border-b border-[#DDE2E8] bg-[#F7F8FA] px-2.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-[#66768A]", i === 0 && "w-[34%]")}>{h}</th>))}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="align-top hover:bg-[#FAFBFC]" data-testid="os-assignment-row">
                <td className="border-b border-[#EEF1F5] px-2.5 py-2"><Link href={`/os/tasks/${r.id}`} className={cn(linkCls, "font-normal")}>{r.title}</Link><span className={cn("block text-[11px]", muted)}>{r.id} · {divisionById(r.division_id)?.name ?? "—"} · {r.kind === "report" ? "Report" : r.kind === "assignment" ? "Assignment" : "Task"}</span></td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-2">{personLabel(people, r.owner_person_id)}</td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-2"><Badge tone={TONE[statusOf(r)] ?? "neutral"}>{statusOf(r)}</Badge>{r.started_at && <span className={cn("block text-[11px]", muted)}>started {fmtDateTime(r.started_at)}</span>}</td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-2">{r.last_round ? <>Round {r.last_round}<span className={cn("block text-[11px]", muted)}>{fmtDateTime(r.last_submitted_at)}</span></> : <span className={muted}>Not submitted</span>}</td>
                <td className={cn("border-b border-[#EEF1F5] px-2.5 py-2 tabular-nums", isLate(r, today) && "font-medium text-[#A12D2F]")}>{fmtDate(r.due_date)}</td>
                {showReviewer && <td className="border-b border-[#EEF1F5] px-2.5 py-2">{personLabel(people, r.current_reviewer ?? r.reviewer_person_id ?? null, "—")}</td>}
                <td className="border-b border-[#EEF1F5] px-2.5 py-2">{r.last_link ? <a href={r.last_link} target="_blank" rel="noopener noreferrer" className={cn(linkCls, "inline-flex items-center gap-1 font-normal")}>Open<ExternalLink size={12} aria-hidden="true" /></a> : <span className={muted}>—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StatusStats({ rows, today }: { rows: BoardRow[]; today: string }) {
  const c = (s: string) => rows.filter((r) => statusOf(r) === s).length;
  const late = rows.filter((r) => isLate(r, today)).length;
  return (
    <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      <Stat label="Assigned" value={c("Assigned")} />
      <Stat label="Started" value={c("Started")} />
      <Stat label="Under review" value={c("Under review")} tone={c("Under review") ? "amber" : undefined} />
      <Stat label="Revision requested" value={c("Revision requested")} />
      <Stat label="Approved" value={c("Approved") + c("Completed")} />
      <Stat label="Overdue, not submitted" value={late} tone={late ? "red" : undefined} />
    </div>
  );
}

/** "Company OS or chat?" — the rule from the manager reports (gro-01, mkt-01, ppl-01). */
export function OsOrChatRule() {
  return (
    <div className="mb-4 flex gap-3 rounded-xl border border-[#D9E4EA] bg-[#F4F8FA] p-3 text-sm text-[#2F4157]" data-testid="os-or-chat-rule">
      <MessageSquareText size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <p><strong>Company OS or chat?</strong> Requests, feedback, approvals and final files go on the task, request or content item. Chat is for a heads-up, a follow-up or a quick question. An urgent approval given in chat is recorded on the item the same day. <Link href="/os/help?a=os-or-chat" className={linkCls}>The full rule</Link></p>
    </div>
  );
}

// ── Overview ──────────────────────────────────────────────────────────────────────────────────────────────────────

export function OverviewView({ board, tasks, period, today, filters, settings, capacity, members, onPlan }: {
  board: BoardRow[]; tasks: TaskRowW[]; period: Period; today: string; filters: Filters; settings: WorkSettings;
  capacity: Map<string, number>; members: { person_id: string; division_id: string; is_manager: boolean }[]; onPlan: (division: string) => void;
}) {
  const { me } = useOsMe();
  const scope = useMyScope();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const now = Date.now();
  const inScope = applyFilters(board, period, filters, today);
  const reviewWait = board.filter((r) => r.review_state === "submitted" && (r.current_reviewer === me.person.id || (scope.isAdmin && filters.person === "")));
  const lateReviews = reviewWait.filter((r) => hoursWaiting(r.last_submitted_at, now) > settings.reviewSlaHours);
  const myOpen = tasks.filter((t) => t.owner_person_id === me.person.id && !["Done", "Cancelled"].includes(t.status));
  const proposals = tasks.filter((t) => t.proposal_state === "proposed" && t.status !== "Cancelled" && (scope.isAdmin || (t.division_id && scope.managed.has(t.division_id))));
  const attention: { key: string; text: ReactNode; tone: "red" | "amber" }[] = [
    ...myOpen.filter((t) => isLate(t, today)).slice(0, 6).map((t) => ({ key: `o${t.id}`, tone: "red" as const, text: <>Your <Link href={`/os/tasks/${t.id}`} className={linkCls}>{t.title}</Link> was due {fmtDate(t.due_date)}.</> })),
    ...lateReviews.slice(0, 6).map((r) => ({ key: `r${r.id}`, tone: "amber" as const, text: <><Link href={`/os/tasks/${r.id}`} className={linkCls}>{r.title}</Link> has waited {hoursWaiting(r.last_submitted_at, now)} h for review (window {settings.reviewSlaHours} h).</> })),
    ...myOpen.filter((t) => t.status === "Blocked").slice(0, 4).map((t) => ({ key: `b${t.id}`, tone: "amber" as const, text: <><Link href={`/os/tasks/${t.id}`} className={linkCls}>{t.title}</Link> is blocked{t.blocker ? `: ${t.blocker}` : "; add what is blocking it"}.</> })),
    ...(proposals.length ? [{ key: "props", tone: "amber" as const, text: <>{proposals.length} task proposal(s) wait for your decision. <Link href="/os/assignments?tab=reviews" className={linkCls}>Review them</Link></> }] : []),
  ];
  // Team: people in the divisions I manage (founders: everyone, or the filtered division).
  const teamDivs = scope.isAdmin ? new Set(filters.division ? [filters.division] : DIVISIONS.map((d) => d.id)) : new Set([...scope.managed].filter((d) => !filters.division || d === filters.division));
  const teamIds = [...new Set(members.filter((m) => teamDivs.has(m.division_id)).map((m) => m.person_id))].filter((id) => people.get(id)?.status !== "offboarded");
  const lp = period.mode === "month" ? period : { ...period };
  const loads = teamIds.map((id) => ({ id, l: personLoad(id, tasks, lp, today, capacity.get(id) ?? null, settings) })).sort((a, b) => personLabel(people, a.id).localeCompare(personLabel(people, b.id)));
  return (
    <div>
      <OsOrChatRule />
      <StatusStats rows={inScope} today={today} />
      <Section title="Needs attention">
        {attention.length ? (
          <ul className="space-y-1.5" data-testid="os-hub-attention">
            {attention.map((a) => <li key={a.key} className="flex gap-2 text-sm"><AlertTriangle size={15} className={cn("mt-0.5 shrink-0", a.tone === "red" ? "text-[#A12D2F]" : "text-[#B26B00]")} aria-hidden="true" /><span>{a.text}</span></li>)}
          </ul>
        ) : <p className={cn("flex items-center gap-2 text-sm", muted)}><CheckCircle2 size={15} aria-hidden="true" />Nothing overdue, blocked or waiting on you.</p>}
      </Section>
      {(scope.isAdmin || scope.isManager) && (
        <Section title={`Team workload · ${period.label}`} action={scope.isManager || scope.isAdmin ? (
          <div className="flex flex-wrap gap-2">{[...(scope.isAdmin ? new Set(filters.division ? [filters.division] : []) : scope.managed)].map((d) => (
            <button key={d} type="button" className={btn} onClick={() => onPlan(d)} data-testid="os-plan-open"><Sparkles size={14} aria-hidden="true" />Plan {divisionById(d)?.name ?? d}&apos;s work</button>))}
            {scope.isAdmin && !filters.division && <span className={cn("self-center text-xs", muted)}>Pick a division to plan its work</span>}</div>) : undefined}>
          {!loads.length ? <Empty title="No team members" body="People appear here once they belong to a division you manage." compact /> : (
            <>
              <ul className="space-y-2 md:hidden">
                {loads.map(({ id, l }) => (
                  <li key={id} className={cn(panel, "p-3 text-sm")}>
                    <div className="flex items-center justify-between"><span className="font-medium">{personLabel(people, id)}</span><Badge tone={BAND_TONE[l.band]}>{BAND_LABEL[l.band]}</Badge></div>
                    <p className={cn("mt-1 text-xs", muted)}>{l.assigned} / {l.target} pts planned · {l.completed} done · delivery {l.deliveryPct ?? "—"}% · {l.overdueCount} overdue · {l.blockedCount} blocked</p>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-hidden rounded-xl border border-[#E6E9EE] bg-white md:block" data-testid="os-team-workload">
                <table className="w-full border-collapse text-[13px]">
                  <thead><tr>{["Person", "Planned / target", "Self-initiated", "Completed", "Remaining", "Delivery", "Quality", "Overdue", "Blocked", "Capacity"].map((h) => (
                    <th key={h} className="border-b border-[#DDE2E8] bg-[#F7F8FA] px-2.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-[#66768A]">{h}</th>))}</tr></thead>
                  <tbody>{loads.map(({ id, l }) => (
                    <tr key={id} className="hover:bg-[#FAFBFC]">
                      <td className="border-b border-[#EEF1F5] px-2.5 py-2 font-medium"><Link className={linkCls} href={`/os/assignments?tab=mine&who=${id}&p=${period.key}`}>{personLabel(people, id)}</Link></td>
                      <td className="border-b border-[#EEF1F5] px-2.5 py-2 tabular-nums">{l.assigned} / {l.target}{l.proposed ? <span className={cn("block text-[11px]", muted)}>+{l.proposed} proposed</span> : null}</td>
                      <td className="border-b border-[#EEF1F5] px-2.5 py-2 tabular-nums">{l.selfInitiated}</td>
                      <td className="border-b border-[#EEF1F5] px-2.5 py-2 tabular-nums">{l.completed}</td>
                      <td className="border-b border-[#EEF1F5] px-2.5 py-2 tabular-nums">{l.remaining}</td>
                      <td className="border-b border-[#EEF1F5] px-2.5 py-2 tabular-nums">{l.deliveryPct == null ? "—" : `${l.deliveryPct}%`}</td>
                      <td className="border-b border-[#EEF1F5] px-2.5 py-2 tabular-nums">{l.qualityPct == null ? "—" : `${l.qualityPct}%`}</td>
                      <td className={cn("border-b border-[#EEF1F5] px-2.5 py-2 tabular-nums", l.overdueCount && "text-[#A12D2F]")}>{l.overdueCount}</td>
                      <td className="border-b border-[#EEF1F5] px-2.5 py-2 tabular-nums">{l.blockedCount}</td>
                      <td className="border-b border-[#EEF1F5] px-2.5 py-2"><Badge tone={BAND_TONE[l.band]}>{BAND_LABEL[l.band]}</Badge></td>
                    </tr>))}</tbody>
                </table>
              </div>
              {scope.isManager && [...scope.managed].map((d) => { const td = teamDelivery(me.person.id, members.filter((m) => m.division_id === d).map((m) => m.person_id), tasks, period, today, settings); return (
                <p key={d} className={cn("mt-2 text-xs", muted)}>{divisionById(d)?.name}: team delivery {td.teamDeliveryPct ?? "—"}% across {td.teamSize} people; {td.delegatedShare ?? "—"}% of the division&apos;s planned points sit with the team.</p>); })}
              <p className={cn("mt-2 text-xs", muted)}>Points = category weight × effort. Workload, delivery and performance are separate numbers: a long list of small tasks does not raise any of them. No ranking is shown. <Link href="/os/help?a=workload" className={linkCls}>How workload is counted</Link></p>
            </>
          )}
        </Section>
      )}
    </div>
  );
}

// ── My Work ───────────────────────────────────────────────────────────────────────────────────────────────────────

export function MyWorkView({ tasks, period, today, filters, settings, personId, reload }: {
  tasks: TaskRowW[]; period: Period; today: string; filters: Filters; settings: WorkSettings; personId: string; reload: () => void;
}) {
  const { supabase, me } = useOsMe();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const [propose, setPropose] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const mineAll = tasks.filter((t) => t.owner_person_id === personId);
  const shown = applyFilters(mineAll, period, { ...filters, person: "" }, today);
  const overdueOutside = filters.all ? [] : mineAll.filter((t) => isLate(t, today) && !shown.includes(t));
  const load = personLoad(personId, tasks, period, today, null, settings);
  const isFounderSelf = me.person.org_role === "founder" && personId === me.person.id;
  const founderReview = isFounderSelf ? tasks.filter(isFounderReview) : [];
  const groups: { title: string; rows: TaskRowW[] }[] = [
    { title: "Overdue from earlier", rows: overdueOutside },
    { title: "To do", rows: shown.filter((t) => !["Done", "Cancelled"].includes(t.status) && !founderReview.includes(t)) },
    { title: "Done in this period", rows: shown.filter((t) => t.status === "Done") },
  ];
  const myDivision = me.divisions[0]?.division_id ?? "";
  async function start(id: string) {
    setBusy(id); setErr(null);
    const { error } = await supabase.rpc("os_task_start", { p_task: id });
    setBusy(null); if (error) setErr(friendlyError(error.message)); else reload();
  }
  return (
    <div data-testid="os-my-work">
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Planned points" value={`${load.assigned} / ${load.target}`} hint={BAND_LABEL[load.band]} />
        <Stat label="Completed points" value={load.completed} />
        <Stat label="Delivery" value={load.deliveryPct == null ? "—" : `${load.deliveryPct}%`} hint="of what was due" />
        <Stat label="Overdue" value={load.overdueCount} tone={load.overdueCount ? "red" : undefined} />
      </div>
      {personId === me.person.id && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <button type="button" className={btnPrimary} onClick={() => setPropose(true)} data-testid="os-propose-task"><Plus size={14} aria-hidden="true" />{me.person.org_role === "member" ? "Propose a task" : "New task"}</button>
          <span className={cn("text-xs", muted)}>{me.person.org_role === "member" ? "Your manager approves proposals; you can start on them meanwhile." : "Tasks you create for your division are approved work."}</span>
        </div>
      )}
      <ErrorLine message={err} />
      {founderReview.length > 0 && (
        <Section title={`Founder review (${founderReview.length})`}>
          <p className={cn("mb-2 text-xs", muted)}>Open work parked for your yes or no. These have no deadline, so they stay out of overdue and delivery counts. Open one and set Done, a new deadline, or Cancelled with the reason.</p>
          <ul className="divide-y divide-[#EEF1F5] rounded-xl border border-[#F1D9A8] bg-[#FFFBF2]" data-testid="os-founder-review">
            {founderReview.map((t) => (
              <li key={t.id} className="px-3 py-2.5 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Link href={`/os/tasks/${t.id}`} className={cn(linkCls, "min-w-0 flex-1 font-normal")}>{t.title}</Link>
                  <span className={cn("text-xs", muted)}>{t.id}</span>
                  <Badge tone="neutral">{t.owner_person_id === me.person.id ? "Yours" : personLabel(people, t.owner_person_id ?? "")}</Badge>
                </div>
                <p className={cn("mt-1 text-xs", muted)}>{founderReviewQuestion(t)}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {groups.map((g) => g.rows.length > 0 && (
        <Section key={g.title} title={`${g.title} (${g.rows.length})`}>
          <ul className="divide-y divide-[#EEF1F5] rounded-xl border border-[#E6E9EE] bg-white">
            {g.rows.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
                <Link href={`/os/tasks/${t.id}`} className={cn(linkCls, "min-w-0 flex-1 font-normal")}>{t.title}</Link>
                <span className={cn("text-xs", muted)}>{t.id}</span>
                {t.proposal_state === "proposed" && <Badge tone="amber">Proposal</Badge>}
                {t.work_category && <Badge tone="neutral">{categoryLabel(t.work_category)}{t.effort ? ` · ${t.effort}` : ""}</Badge>}
                <Badge tone={t.status === "Blocked" ? "red" : TONE[statusOf(t)] ?? "neutral"}>{t.status === "Blocked" ? "Blocked" : statusOf(t)}</Badge>
                <span className={cn("text-xs tabular-nums", isLate(t, today) ? "font-medium text-[#A12D2F]" : muted)}>{t.due_date ? `Due ${fmtDate(t.due_date)}` : "No deadline"}</span>
                <span className={cn("text-xs tabular-nums", muted)}>{workPoints(t, settings)} pts</span>
                {personId === me.person.id && ["Backlog", "Ready"].includes(t.status) && !t.started_at && (
                  <button type="button" className={btnGhost} disabled={busy === t.id} onClick={() => start(t.id)} data-testid="os-my-start"><Play size={13} aria-hidden="true" />Start</button>)}
              </li>
            ))}
          </ul>
        </Section>
      ))}
      {!groups.some((g) => g.rows.length) && !founderReview.length && <Empty title="Nothing in this period" body={`No work for ${personLabel(people, personId)} in ${period.label}. Choose another period or tick Whole history.`} />}
      <TaskSheet open={propose} onClose={() => setPropose(false)} onSaved={(id) => { setPropose(false); reload(); window.location.assign(`/os/tasks/${id}`); }}
        defaults={{ owner_person_id: me.person.id, division_id: myDivision }}
        intro={me.person.org_role === "member" ? "A proposal: your manager approves it before it counts in workload. Say why it matters and what will exist when it is done." : undefined} />
    </div>
  );
}

// ── Assignments ───────────────────────────────────────────────────────────────────────────────────────────────────

export function AssignmentsView({ board, period, today, filters }: { board: BoardRow[]; period: Period; today: string; filters: Filters }) {
  const dir = useDirectory();
  const rows = applyFilters(board.filter((r) => r.kind === "assignment"), period, filters, today);
  return (
    <div>
      <StatusStats rows={rows} today={today} />
      <WorkList rows={rows} people={dir?.peopleById ?? new Map()} today={today} testId="os-assignment-board" empty={`No assignments due in ${period.label}. Use the arrows or the month list for other periods.`} />
    </div>
  );
}

// ── Reports ───────────────────────────────────────────────────────────────────────────────────────────────────────

type PeriodReport = { id: number; person_id: string; period_key: string; status: string; accomplishments: string | null; outstanding: string | null; blockers: string | null; next_priorities: string | null; support_needed: string | null; manager_comment: string | null; submitted_at: string | null };

export function ReportsView({ board, tasks, period, today, filters, reportsAvailable }: { board: BoardRow[]; tasks: TaskRowW[]; period: Period; today: string; filters: Filters; reportsAvailable: boolean }) {
  const { me, supabase } = useOsMe();
  const scope = useMyScope();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const rows = applyFilters(board.filter((r) => r.kind === "report"), period, filters, today);
  const reportPeriod = period.mode === "day" ? null : period;
  const reports = useQuery<PeriodReport[]>((s) => (reportsAvailable && reportPeriod ? s.from("os_period_reports").select("id, person_id, period_key, status, accomplishments, outstanding, blockers, next_priorities, support_needed, manager_comment, submitted_at").eq("period_key", reportPeriod.key) : Promise.resolve({ data: [], error: null })) as never, [reportPeriod?.key, reportsAvailable]);
  const mine = (reports.data ?? []).find((r) => r.person_id === me.person.id) ?? null;
  const team = (reports.data ?? []).filter((r) => r.person_id !== me.person.id);
  const [f, setF] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const auto = reportPeriod ? activitySummary(me.person.id, tasks, reportPeriod, today) : null;
  const val = (k: keyof PeriodReport) => f[k] ?? ((mine?.[k] as string | null) ?? "");
  async function save(submit: boolean) {
    if (!reportPeriod) return;
    setErr(null); setMsg(null);
    const body = { accomplishments: val("accomplishments") || null, outstanding: val("outstanding") || null, blockers: val("blockers") || null, next_priorities: val("next_priorities") || null, support_needed: val("support_needed") || null, activity: auto ?? {} };
    const res = mine
      ? await supabase.from("os_period_reports").update({ ...body, ...(submit ? { status: "submitted" } : {}) }).eq("id", mine.id)
      : await supabase.from("os_period_reports").insert({ ...body, person_id: me.person.id, period_key: reportPeriod.key, period_start: reportPeriod.start, period_end: reportPeriod.end });
    if (res.error) return setErr(friendlyError(res.error.message));
    if (submit && !mine) { const again = await supabase.from("os_period_reports").update({ status: "submitted" }).eq("person_id", me.person.id).eq("period_key", reportPeriod.key); if (again.error) return setErr(friendlyError(again.error.message)); }
    setF({}); setMsg(submit ? "Report submitted to your manager." : "Saved."); reports.reload();
  }
  async function acknowledge(r: PeriodReport, comment: string) {
    const { error } = await supabase.from("os_period_reports").update({ status: "acknowledged", manager_comment: comment || null }).eq("id", r.id);
    if (error) setErr(friendlyError(error.message)); else reports.reload();
  }
  const Txt = ({ k, label, hint }: { k: keyof PeriodReport; label: string; hint?: string }) => (
    <label className="block text-sm"><span className="font-medium text-[#1F2D3D]">{label}</span>{hint && <span className={cn("block text-xs", muted)}>{hint}</span>}
      <textarea rows={2} className={cn(input, "mt-1")} value={val(k)} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} disabled={mine?.status === "acknowledged"} /></label>
  );
  return (
    <div>
      {(scope.isAdmin || scope.isManager) && (
        <p className="mb-3 text-sm"><Link href="/os/improvements" className={linkCls} data-testid="os-feedback-matrix-link">Manager feedback: decision matrix</Link><span className={muted}> · every suggestion from the Division Workflow reports and what was decided</span></p>
      )}
      <Section title={`Formal reports due in ${period.label}`}>
        <WorkList rows={rows} people={people} today={today} testId="os-report-board" empty="No formal report tasks in this period." />
      </Section>
      {reportsAvailable && reportPeriod && (
        <Section title={`My ${reportPeriod.mode === "week" ? "weekly" : "monthly"} report · ${reportPeriod.label}`}>
          <div className={cn(panel, "p-4")} data-testid="os-period-report">
            <p className={cn("mb-3 text-sm", muted)}>The list below comes from your recorded tasks, so you don&apos;t retype your work. Add only the context.</p>
            {auto && (
              <div className="mb-4 grid gap-3 text-sm sm:grid-cols-2">
                <Recorded title="Finished" items={auto.accomplished.map((t) => ({ id: t.id, text: t.title }))} />
                <Recorded title="Still open" items={auto.outstanding.map((t) => ({ id: t.id, text: `${t.title}${t.overdue ? " (overdue)" : ""}` }))} />
                <Recorded title="Blocked" items={auto.blocked.map((t) => ({ id: t.id, text: `${t.title}${t.blocker ? `: ${t.blocker}` : ""}` }))} />
                <Recorded title="Coming next" items={auto.upcoming.map((t) => ({ id: t.id, text: `${t.title} · ${fmtDate(t.due)}` }))} />
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Txt k="accomplishments" label="Accomplishments: what mattered" hint="Results and impact, not a copy of the list" />
              <Txt k="outstanding" label="Outstanding" />
              <Txt k="blockers" label="Blockers" />
              <Txt k="next_priorities" label="Next priorities" />
              <Txt k="support_needed" label="Support needed" />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {mine?.status !== "acknowledged" && <button type="button" className={btn} onClick={() => save(false)}>Save draft</button>}
              {mine?.status !== "acknowledged" && mine?.status !== "submitted" && <button type="button" className={btnPrimary} onClick={() => save(true)} data-testid="os-period-report-submit">Submit to my manager</button>}
              {mine && <Badge tone={mine.status === "acknowledged" ? "green" : mine.status === "submitted" ? "violet" : "neutral"}>{mine.status === "acknowledged" ? "Acknowledged" : mine.status === "submitted" ? "Submitted" : "Draft"}</Badge>}
              {mine?.manager_comment && <span className="text-sm">Manager: “{mine.manager_comment}”</span>}
              {msg && <span className="text-sm text-[#1F6B5C]" role="status">{msg}</span>}
            </div>
            <ErrorLine message={err} />
          </div>
        </Section>
      )}
      {reportsAvailable && team.length > 0 && (
        <Section title="Team reports">
          <ul className="space-y-2">{team.map((r) => <TeamReport key={r.id} r={r} who={personLabel(people, r.person_id)} onAck={acknowledge} />)}</ul>
        </Section>
      )}
    </div>
  );
}
function Recorded({ title, items }: { title: string; items: { id: string; text: string }[] }) {
  return (
    <div><p className="text-xs font-semibold uppercase tracking-wide text-[#66768A]">{title} ({items.length})</p>
      {items.length ? <ul className="mt-1 space-y-0.5">{items.slice(0, 8).map((i) => <li key={i.id}><Link href={`/os/tasks/${i.id}`} className={cn(linkCls, "font-normal")}>{i.text}</Link></li>)}{items.length > 8 && <li className={muted}>+{items.length - 8} more</li>}</ul> : <p className={muted}>None recorded</p>}</div>
  );
}
function TeamReport({ r, who, onAck }: { r: PeriodReport; who: string; onAck: (r: PeriodReport, c: string) => void }) {
  const [c, setC] = useState("");
  return (
    <li className={cn(panel, "p-3 text-sm")}>
      <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{who}</span><Badge tone={r.status === "acknowledged" ? "green" : r.status === "submitted" ? "violet" : "neutral"}>{r.status}</Badge></div>
      {[["Accomplishments", r.accomplishments], ["Outstanding", r.outstanding], ["Blockers", r.blockers], ["Next", r.next_priorities], ["Support needed", r.support_needed]].filter(([, v]) => v).map(([k, v]) => <p key={k} className="mt-1"><span className={muted}>{k}: </span>{v}</p>)}
      {r.status === "submitted" && <div className="mt-2 flex flex-wrap gap-2"><input className={cn(input, "flex-1")} placeholder="Comment (optional)" value={c} onChange={(e) => setC(e.target.value)} aria-label={`Comment for ${who}`} /><button type="button" className={btn} onClick={() => onAck(r, c)}>Acknowledge</button></div>}
    </li>
  );
}

// ── Reviews ───────────────────────────────────────────────────────────────────────────────────────────────────────

export function ReviewsView({ board, tasks, period, today, filters, settings, reload }: { board: BoardRow[]; tasks: TaskRowW[]; period: Period; today: string; filters: Filters; settings: WorkSettings; reload: () => void }) {
  const { me, supabase } = useOsMe();
  const scope = useMyScope();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const now = Date.now();
  const [everyone, setEveryone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<Record<string, string>>({});
  const waiting = board.filter((r) => r.review_state === "submitted" && (r.current_reviewer === me.person.id || (everyone && scope.isAdmin)))
    .filter((r) => (!filters.division || r.division_id === filters.division) && (!filters.q || r.title.toLowerCase().includes(filters.q.toLowerCase())))
    .sort((a, b) => (a.last_submitted_at ?? "").localeCompare(b.last_submitted_at ?? ""));
  const decided = applyFilters(board.filter((r) => r.approved_at && inPeriod(r.approved_at, period)), period, { ...filters, all: true }, today);
  const proposals = tasks.filter((t) => t.proposal_state === "proposed" && t.status !== "Cancelled" && (scope.isAdmin || (t.division_id && scope.managed.has(t.division_id))));
  async function decide(id: string, decision: "approve" | "reject") {
    setErr(null);
    const { error } = await supabase.rpc("os_task_proposal_decide", { p_task: id, p_decision: decision, p_note: note[id] ?? null });
    if (error) setErr(friendlyError(error.message)); else reload();
  }
  return (
    <div data-testid="os-reviews">
      <Section title={`Waiting for ${everyone ? "a reviewer" : "your review"} (${waiting.length})`} action={scope.isAdmin ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={everyone} onChange={(e) => setEveryone(e.target.checked)} />Everyone&apos;s</label> : undefined}>
        {!waiting.length ? <Empty title="Nothing waiting" body="No submission is waiting for your review." compact /> : (
          <ul className="divide-y divide-[#EEF1F5] rounded-xl border border-[#E6E9EE] bg-white">
            {waiting.map((r) => { const h = hoursWaiting(r.last_submitted_at, now); const late = h > settings.reviewSlaHours; return (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm" data-testid="os-review-waiting">
                <Link href={`/os/tasks/${r.id}`} className={cn(linkCls, "min-w-0 flex-1 font-normal")}>{r.title}</Link>
                <span className={cn("text-xs", muted)}>{personLabel(people, r.owner_person_id)} · Round {r.last_round ?? 1}{everyone ? ` · reviewer ${personLabel(people, r.current_reviewer, "—")}` : ""}</span>
                <Badge tone={late ? "red" : "violet"}>{late ? `Waiting ${h} h · past ${settings.reviewSlaHours} h` : `Waiting ${h} h`}</Badge>
              </li>); })}
          </ul>
        )}
      </Section>
      {proposals.length > 0 && (
        <Section title={`Task proposals (${proposals.length})`}>
          <ul className="space-y-2" data-testid="os-proposals">
            {proposals.map((t) => (
              <li key={t.id} className={cn(panel, "p-3 text-sm")}>
                <div className="flex flex-wrap items-center gap-2"><Link href={`/os/tasks/${t.id}`} className={cn(linkCls, "flex-1")}>{t.title}</Link><span className={cn("text-xs", muted)}>{personLabel(people, t.owner_person_id)} · {originLabel(t.origin)} · {categoryLabel(t.work_category)}{t.effort ? ` · ${t.effort}` : ""}</span></div>
                {t.purpose && <p className={cn("mt-1", muted)}>Why: {t.purpose}</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  <input className={cn(input, "flex-1")} placeholder="Note (required to decline)" value={note[t.id] ?? ""} onChange={(e) => setNote((x) => ({ ...x, [t.id]: e.target.value }))} aria-label={`Note on ${t.title}`} />
                  <button type="button" className={btnPrimary} onClick={() => decide(t.id, "approve")} data-testid="os-proposal-approve">Approve</button>
                  <button type="button" className={btn} onClick={() => decide(t.id, "reject")}>Decline</button>
                </div>
              </li>
            ))}
          </ul>
          <ErrorLine message={err} />
        </Section>
      )}
      <Section title={`Approved in ${period.label} (${decided.length})`}>
        <WorkList rows={decided} people={people} today={today} testId="os-review-history" empty="No approvals recorded in this period." />
      </Section>
    </div>
  );
}

// ── Plan my division's work ───────────────────────────────────────────────────────────────────────────────────────

export function PlanSheet({ division, onClose, tasks, period, today, onCreated }: { division: string | null; onClose: () => void; tasks: TaskRowW[]; period: Period; today: string; onCreated: () => void }) {
  const { supabase } = useOsMe();
  const dir = useDirectory();
  const open = !!division;
  const src = useQuery<{ objectives: PlanInputsData["objectives"]; milestones: PlanInputsData["milestones"]; projects: PlanInputsData["projects"]; responsibilities: PlanInputsData["responsibilities"]; decisions: PlanInputsData["decisions"] }>(async (s) => {
    if (!division) return { data: null, error: null };
    const [o, m, p, r, d] = await Promise.all([
      s.from("os_objectives").select("id, title, division_id, status").eq("division_id", division),
      s.from("os_timeline_items").select("id, title, due_date, status, owner_person_id").eq("lead_division_id", division).gte("due_date", today).order("due_date").limit(40),
      s.from("os_projects").select("id, name, division_id, status, due_date").eq("division_id", division),
      s.from("os_responsibilities").select("id, title, division_id, cadence, owner_person_id, effort, status").eq("division_id", division),
      s.from("os_plan_decisions").select("suggestion_key, state, defer_until").eq("division_id", division),
    ]);
    const error = o.error ?? p.error ?? r.error ?? d.error;
    return { data: { objectives: o.data ?? [], milestones: m.data ?? [], projects: p.data ?? [], responsibilities: r.data ?? [], decisions: d.data ?? [] }, error } as never;
  }, [division, today]);
  const suggestions = useMemo(() => (division && src.data ? planSuggestions({ divisionId: division, today, period, tasks, ...src.data }) : []), [division, src.data, tasks, today, period]);
  const [accepting, setAccepting] = useState<Suggestion | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function decide(s: Suggestion, state: "rejected" | "deferred" | "accepted", taskId?: string) {
    if (!division) return;
    setErr(null);
    const { error } = await supabase.from("os_plan_decisions").upsert({ division_id: division, suggestion_key: s.key, state, task_id: taskId ?? null, defer_until: state === "deferred" ? addDays14(today) : null }, { onConflict: "division_id,suggestion_key" });
    if (error) setErr(friendlyError(error.message)); else src.reload();
  }
  return (
    <>
      <Sheet open={open && !accepting} onClose={onClose} title={`Plan ${divisionById(division)?.name ?? ""}'s work · ${period.label}`} wide>
        <p className={cn("mb-3 text-sm", muted)}>Suggestions from active objectives, project milestones, blocked work, approved recurring responsibilities and overdue items. Nothing is created until you accept or assign it.</p>
        <ErrorLine message={src.error ?? err} />
        {!suggestions.length ? <Empty title="Nothing to suggest" body="Every active objective and project has open work, and nothing is blocked or overdue." compact /> : (
          <ul className="space-y-2" data-testid="os-plan-suggestions">
            {suggestions.map((s) => (
              <li key={s.key} className={cn(panel, "p-3 text-sm")} data-testid="os-plan-suggestion">
                <div className="flex flex-wrap items-center gap-2"><span className="flex-1 font-medium">{s.title}</span><Badge tone="neutral">{categoryLabel(s.category)} · {s.effort}</Badge></div>
                <p className={cn("mt-1", muted)}>{s.why}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {s.link.task_id ? <Link href={`/os/tasks/${s.link.task_id}`} className={btn}>Open {s.link.task_id}</Link> : <button type="button" className={btnPrimary} onClick={() => setAccepting(s)} data-testid="os-plan-accept">Accept or edit</button>}
                  {!s.link.task_id && <button type="button" className={btn} onClick={() => setAccepting({ ...s, owner: null })}>Assign…</button>}
                  <button type="button" className={btnGhost} onClick={() => decide(s, "deferred")}>Defer 2 weeks</button>
                  <button type="button" className={btnGhost} onClick={() => decide(s, "rejected")}>Reject</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className={cn("mt-3 text-xs", muted)}>{dir ? "" : ""}Recurring work comes from approved responsibilities; managers approve them on the division page.</p>
      </Sheet>
      <TaskSheet open={!!accepting} onClose={() => setAccepting(null)} onSaved={async (id) => { if (accepting) await decide(accepting, "accepted", id); setAccepting(null); onCreated(); }}
        defaults={accepting ? { title: accepting.title, purpose: accepting.why, work_category: accepting.category, effort: accepting.effort, due_date: accepting.due ?? undefined, division_id: division ?? undefined,
          owner_person_id: accepting.owner ?? undefined, objective_id: accepting.link.objective_id, project_id: accepting.link.project_id, responsibility_id: accepting.link.responsibility_id } : undefined}
        intro="From a planning suggestion. Edit anything before saving; choose the owner to assign it." />
    </>
  );
}
type PlanInputsData = Parameters<typeof planSuggestions>[0];
const addDays14 = (d: string) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 14); return x.toISOString().slice(0, 10); };

export { mergeSettings };
