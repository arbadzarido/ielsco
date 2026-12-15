"use client";

// Review queues in Assignments → Reviews: what waits for me (founders see every request to a founder, with the other
// founder's response), what I asked, my team's open reviews and revisions, and what was decided. Plus the quality
// figures for managers and founders. Same rounds and events as the task page; RLS decides what each person sees.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useOsMe } from "@/components/os/OsProvider";
import { useDirectory, useMyScope, useQuery } from "@/components/os/data";
import { Badge, Empty, ErrorLine, Loading, Section, Select, Stat, linkCls, muted, panel, ring } from "@/components/os/ui";
import { EVENT_COLUMNS, REQUEST_COLUMNS, REQUEST_STATUS, hours, isOverdue, rate, reviewerInput, type QcMetrics, type ReviewEvent, type ReviewRequest } from "@/lib/os/qc";
import { fmtDateTime, personLabel } from "@/lib/os/meta";
import { divisionById } from "@/lib/os/org";
import { cn } from "@/lib/utils";

export interface QueueTask { id: string; title: string; status: string; priority: string; division_id?: string | null; project_id?: string | null; owner_person_id?: string | null; reviewer_person_id?: string | null }
type Queue = "inbox" | "asked" | "team" | "closed";
const DAYS = 90;

export function ReviewQueues({ tasks, division, person, search, period }: { tasks: QueueTask[]; division: string; person: string; search: string; period: { start: string; end: string; label: string } }) {
  const { supabase, me } = useOsMe();
  const scope = useMyScope();
  const lead = scope.isAdmin; // a founder signed in with two-step verification
  const dir = useDirectory();
  const name = (id: string | null) => personLabel(dir?.peopleById ?? new Map(), id, "—");
  const [queue, setQueue] = useState<Queue>("inbox");
  const [only, setOnly] = useState("");
  const [since] = useState(() => new Date(Date.now() - DAYS * 86400000).toISOString());
  const reqs = useQuery<ReviewRequest[]>((s) => s.from("os_task_submissions").select(REQUEST_COLUMNS).or(`status.eq.submitted,submitted_at.gte.${since}`).order("submitted_at", { ascending: false }).limit(1000), []);
  const projects = useQuery<{ id: string; name: string }[]>((s) => s.from("os_projects").select("id, name"), []);
  const open = useMemo(() => (reqs.data ?? []).filter((r) => r.status === "submitted"), [reqs.data]);
  const openIds = open.map((r) => r.id);
  const events = useQuery<ReviewEvent[]>((s) => s.from("os_task_review_events").select(EVENT_COLUMNS).in("submission_id", openIds.length ? openIds : [-1]).order("id"), [openIds.join()]);
  const items = useQuery<{ submission_id: number }[]>((s) => s.from("os_task_submission_items").select("submission_id").in("submission_id", openIds.length ? openIds : [-1]), [openIds.join()]);
  // Overdue reminders are written when someone opens a queue (and nightly), once per reviewer.
  useEffect(() => { supabase.rpc("os_qc_sweep").then(() => undefined, () => undefined); }, [supabase]);

  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const projectName = useMemo(() => new Map((projects.data ?? []).map((p) => [p.id, p.name])), [projects.data]);
  const founders = useMemo(() => new Set([...(dir?.peopleById ?? new Map()).values()].filter((p) => (p as { org_role?: string }).org_role === "founder").map((p) => (p as { id: string }).id)), [dir]);
  const latest = useMemo(() => { const m = new Map<string, number>(); for (const r of reqs.data ?? []) m.set(r.task_id, Math.max(m.get(r.task_id) ?? 0, r.round)); return m; }, [reqs.data]);

  const isMine = (r: ReviewRequest) => r.submitter_person_id === me.person.id;
  const forMe = (r: ReviewRequest) => !isMine(r) && (r.reviewers.includes(me.person.id) || (scope.isFounder && r.reviewers.some((x) => founders.has(x))));
  const revising = (r: ReviewRequest) => r.status === "revision_requested" && latest.get(r.task_id) === r.round && !["Done", "Cancelled"].includes(byId.get(r.task_id)?.status ?? "Done");
  const teamRow = (r: ReviewRequest) => lead || scope.managed.has(byId.get(r.task_id)?.division_id ?? "") || r.reviewers.includes(me.person.id) || r.reviewer_person_id === me.person.id;

  const keep = (r: ReviewRequest) => {
    const t = byId.get(r.task_id);
    return (!division || t?.division_id === division) && (!person || r.submitter_person_id === person || r.reviewers.includes(person))
      && (!search || `${r.task_id} ${t?.title ?? ""} ${r.question ?? ""}`.toLowerCase().includes(search.toLowerCase()));
  };
  const answered = (r: ReviewRequest) => reviewerInput(r, events.data ?? []).find((x) => x.person === me.person.id)?.responded ?? false;
  const all = (reqs.data ?? []).filter(keep);
  const sets: Record<Queue, ReviewRequest[]> = {
    inbox: all.filter((r) => r.status === "submitted" && forMe(r)).sort((a, b) => (a.due_at ?? "9").localeCompare(b.due_at ?? "9")),
    asked: all.filter((r) => isMine(r) && (r.status !== "superseded")),
    team: all.filter((r) => teamRow(r) && (r.status === "submitted" || revising(r))),
    closed: all.filter((r) => !["submitted", "superseded"].includes(r.status) && (forMe(r) || teamRow(r) || isMine(r))),
  };
  const tabs: { key: Queue; label: string }[] = [
    { key: "inbox", label: scope.isFounder ? "Founder review" : "Waiting for me" }, { key: "asked", label: "I asked" },
    ...(lead || scope.isManager ? [{ key: "team" as const, label: lead ? "All open" : "My team" }] : []), { key: "closed", label: "Decided" },
  ];
  const rows = sets[queue].filter((r) => !only || (only === "overdue" ? isOverdue(r) : only === "revision" ? r.status === "revision_requested" : only === "escalated" ? r.escalation_level > 0 : r.status === only));
  // Moved to In Review before questions existed: the reviewer still needs to look, and the owner can ask properly.
  const legacy = queue === "inbox" ? tasks.filter((t) => t.status === "In Review" && t.reviewer_person_id === me.person.id && !open.some((r) => r.task_id === t.id)) : [];

  if (reqs.loading && !reqs.data) return <Loading />;
  return (
    <div className="space-y-6" data-testid="os-qc-queues">
      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="Review queues" className="flex flex-wrap gap-1 rounded-lg bg-[#EEF1F5] p-1">
            {tabs.map((t) => { const n = t.key === "closed" ? 0 : t.key === "asked" ? sets.asked.filter((r) => r.status === "submitted").length : sets[t.key].length; return (
              <button key={t.key} type="button" role="tab" aria-selected={queue === t.key} onClick={() => { setQueue(t.key); setOnly(""); }} data-testid={`os-queue-${t.key}`}
                className={cn("min-h-9 rounded-md px-3 text-sm font-medium", ring, queue === t.key ? "bg-white text-[#1F2D3D] shadow-sm" : "text-[#4B5A6B] hover:text-[#1F2D3D]")}>{t.label}{n ? ` (${n})` : ""}</button>); })}
          </div>
          <Select ariaLabel="Show" value={only} onChange={setOnly} className="w-40" options={[{ value: "", label: "All" },
            ...(queue === "closed" ? [] : [{ value: "overdue", label: "Overdue" }]), { value: "escalated", label: "Escalated" },
            ...(queue === "inbox" ? [] : [{ value: "revision", label: "Revision requested" }]), ...(queue === "asked" || queue === "closed" ? [{ value: "answered", label: "Answered" }, { value: "approved", label: "Accepted" }] : [])]} />
        </div>
        <ErrorLine message={reqs.error} />
        {!rows.length ? (
          <Empty compact title={queue === "inbox" ? "Nothing to review" : queue === "asked" ? "You haven't asked for a review" : "Nothing here"}
            body={queue === "asked" ? "Finished work can be set to Done without a review. Ask when you need feedback or a decision: open the task and choose Request review." : queue === "inbox" ? "Requests with a question for you appear here and in your notifications." : "Nothing matches these filters."} />
        ) : (
          <ul className={cn(panel, "divide-y divide-[#EEF1F5]")}>
            {rows.map((r) => {
              const t = byId.get(r.task_id), others = reviewerInput(r, events.data ?? []).filter((x) => x.person !== me.person.id), late = isOverdue(r);
              const files = (items.data ?? []).filter((i) => i.submission_id === r.id).length;
              const where = (t?.project_id && projectName.get(t.project_id)) || divisionById(t?.division_id ?? "")?.name;
              return (
                <li key={r.id} data-testid="os-review-waiting">
                  <Link href={`/os/tasks/${r.task_id}#review`} className={cn("block px-3 py-3 text-sm hover:bg-[#F7F9FB]", ring)}>
                    <span className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                      <span className="min-w-0 flex-1 basis-60 font-medium text-[#1F2D3D]">{r.question ?? (r.request_kind === "submission" ? `Submission to check, round ${r.round}` : r.completed_summary ?? "Review requested")}</span>
                      <span className="flex flex-wrap gap-1">
                        {r.escalation_level > 0 && <Badge tone="amber">Escalated</Badge>}
                        {t?.priority?.startsWith("P1") && <Badge tone="red">{t.priority}</Badge>}
                        <Badge tone={late ? "red" : REQUEST_STATUS[r.status]?.tone ?? "neutral"}>{late ? "Overdue" : REQUEST_STATUS[r.status]?.label ?? r.status}</Badge>
                      </span>
                    </span>
                    <span className={cn("mt-1 block text-xs", muted)}>{t?.title ?? r.task_id}{where ? ` · ${where}` : ""}{files ? ` · ${files} attached` : ""}</span>
                    <span className={cn("mt-0.5 block text-xs", muted)}>{isMine(r) ? "You" : name(r.submitter_person_id)} asked {fmtDateTime(r.submitted_at)}{r.status === "submitted" && r.due_at ? ` · due ${fmtDateTime(r.due_at)}` : ""}</span>
                    {r.status === "submitted" ? (
                      <span className={cn("mt-0.5 block text-xs", muted)}>{queue === "inbox" && answered(r) ? "You responded. " : ""}{others.length ? others.map((x) => `${name(x.person)}: ${x.label.toLowerCase()}`).join(" · ") : ""}</span>
                    ) : (r.review_comment || r.close_reason) ? <span className="mt-1 line-clamp-2 text-xs text-[#3A4B60]">{name(r.reviewer_person_id ?? r.submitter_person_id)}: {r.review_comment ?? r.close_reason}</span> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {(queue === "closed" || queue === "asked") && <p className={cn("mt-2 text-xs", muted)}>The last {DAYS} days. Older reviews stay on each task.</p>}
      </div>
      {legacy.length > 0 && (
        <Section title={`In review without a question (${legacy.length})`}>
          <p className={cn("mb-2 text-xs", muted)}>Sent before reviews needed a question. Open the task, or ask the owner to request the review again.</p>
          <ul className={cn(panel, "divide-y divide-[#EEF1F5] text-sm")}>{legacy.map((t) => <li key={t.id} className="flex flex-wrap gap-x-3 px-3 py-2"><Link href={`/os/tasks/${t.id}`} className={cn(linkCls, "min-w-0 flex-1 font-normal")}>{t.title}</Link><span className={cn("text-xs", muted)}>{name(t.owner_person_id ?? null)}</span></li>)}</ul>
        </Section>
      )}
      {(lead || scope.isManager) && <QualityFigures period={period} />}
    </div>
  );
}

function QualityFigures({ period }: { period: { start: string; end: string; label: string } }) {
  const [show, setShow] = useState(false);
  const q = useQuery<QcMetrics | null>((s) => (show ? s.rpc("os_qc_metrics", { p_from: period.start, p_to: period.end }) : Promise.resolve({ data: null, error: null })), [show, period.start, period.end]);
  const m = q.data;
  const pct = (n: number | null) => (n == null ? "—" : `${n}%`);
  return (
    <details className={cn(panel, "p-4")} onToggle={(e) => setShow((e.target as HTMLDetailsElement).open)} data-testid="os-qc-metrics">
      <summary className="cursor-pointer text-sm font-semibold">Quality in {period.label}</summary>
      <ErrorLine message={q.error} />
      {!m ? (show && q.loading ? <Loading /> : null) : (
        <div className="mt-4 space-y-5 text-sm">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat label="Done directly" value={m.direct_done} hint={m.review_done ? `${m.review_done} more after a review` : undefined} />
            <Stat label="Reviews asked" value={m.requested} hint={`${m.accepted} accepted, ${m.answered} answered`} />
            <Stat label="Accepted first time" value={pct(rate(m.first_pass_accepted, m.accepted, m.revised))} hint={`${m.revised} sent back for revision`} />
            <Stat label="Average review time" value={hours(m.avg_turnaround_hours)} hint={`${m.open} open now, ${m.overdue} overdue`} tone={m.overdue ? "amber" : undefined} />
          </div>
          <p className={cn("max-w-prose", muted)}>Revisions often point to unclear instructions, missing SOPs or too much work, and they don&apos;t measure a person. A division that asks few questions isn&apos;t automatically doing better work. {m.reopened ? `${m.reopened} finished task${m.reopened === 1 ? " was" : "s were"} reopened. ` : ""}{m.mandatory_open ? `${m.mandatory_open} open task${m.mandatory_open === 1 ? "" : "s"} need a review before done. ` : ""}{m.done_unknown ? `${m.done_unknown} were finished before this was recorded.` : ""}</p>
          {m.pending_by_reviewer.length > 0 && (
            <div><h3 className="mb-1.5 text-xs font-semibold text-[#3A4B60]">Waiting, by reviewer</h3>
              <ul className="space-y-1">{m.pending_by_reviewer.map((p) => <li key={p.person_id} className="flex flex-wrap justify-between gap-x-4"><span>{p.name ?? p.person_id}</span><span className={p.overdue ? "text-[#A12D2F]" : muted}>{p.n} waiting{p.overdue ? `, ${p.overdue} overdue` : ""}</span></li>)}</ul></div>
          )}
          {m.by_division.length > 0 && (
            <div className="overflow-x-auto"><table className="w-full min-w-[480px] text-left"><caption className="mb-1.5 text-left text-xs font-semibold text-[#3A4B60]">By division</caption>
              <thead className={cn("text-xs", muted)}><tr>{["Division", "Reviews", "Sent back", "Waiting", "Overdue", "Average time"].map((h, i) => <th key={h} scope="col" className={cn("py-1 font-medium", i && "text-right")}>{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-[#F0F2F5] tabular-nums">{m.by_division.map((d) => <tr key={d.division_id}><th scope="row" className="py-1.5 font-normal">{d.name}</th><td className="text-right">{d.requests}</td><td className="text-right">{d.revised}</td><td className="text-right">{d.pending}</td><td className="text-right">{d.overdue}</td><td className="text-right">{hours(d.avg_hours)}</td></tr>)}</tbody></table></div>
          )}
        </div>
      )}
    </details>
  );
}
