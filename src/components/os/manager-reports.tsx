"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Lock } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { friendlyError, useDirectory, useQuery } from "@/components/os/data";
import { TableExport, type ExportColumn } from "@/components/os/table-export";
import { Badge, Empty, ErrorLine, Loading, btn, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { personLabel } from "@/lib/os/meta";
import { FOUNDER_RATINGS, type ManagerReport, managerReportSummary, ratingLabel } from "@/lib/os/manager-reports";
import { MONTH_NAMES } from "@/lib/os/work-model";
import { cn } from "@/lib/utils";

// Founders only (the database refuses everyone else): one record per manager per month, compiled from the OS, with
// the tasks still open at month end and the founders' own assessment. The nightly job compiles the current month and,
// on the first three days of a month, the month before. A founder can recompile or close the month here.
export function ManagerReports({ month }: { month: string }) {
  const { supabase } = useOsMe();
  const dir = useDirectory();
  const people = useMemo(() => dir?.peopleById ?? new Map<string, { full_name: string; short_name: string | null }>(), [dir]);
  const q = useQuery<ManagerReport[]>((s) => s.from("os_manager_reports").select("*").eq("month", `${month}-01`).order("person_id") as never, [month]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const rows = useMemo(() => [...(q.data ?? [])].sort((a, b) => personLabel(people, a.person_id).localeCompare(personLabel(people, b.person_id))), [q.data, people]);
  const closed = rows.length > 0 && rows.every((r) => r.closed_at);
  const label = `${MONTH_NAMES[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;

  const compile = async () => {
    setBusy(true); setErr(null); setMsg(null);
    const { data, error } = await supabase.rpc("os_manager_reports_compile", { p_month: `${month}-01` });
    setBusy(false);
    if (error) return setErr(friendlyError(error.message));
    setMsg(`Compiled ${data ?? 0} manager record(s) from the OS.`); q.reload();
  };
  const setClosed = async (close: boolean) => {
    setBusy(true); setErr(null); setMsg(null);
    const { error } = await supabase.from("os_manager_reports").update({ closed_at: close ? new Date().toISOString() : null }).eq("month", `${month}-01`);
    setBusy(false);
    if (error) return setErr(friendlyError(error.message));
    setMsg(close ? `${label} is closed. Its figures stay as they are now.` : `${label} is open again. The nightly job and Recompile refresh it.`); q.reload();
  };

  const columns: ExportColumn<ManagerReport>[] = [
    { label: "Month", value: () => month },
    { label: "Manager", value: (r) => personLabel(people, r.person_id) },
    { label: "Divisions", value: (r) => r.divisions },
    { label: "Done", value: (r) => r.metrics.tasks_done ?? 0 },
    { label: "Done on time", value: (r) => r.metrics.tasks_done_on_time ?? 0 },
    { label: "Due in month", value: (r) => r.metrics.tasks_due ?? 0 },
    { label: "Due and done", value: (r) => r.metrics.due_done ?? 0 },
    { label: "Open at month end", value: (r) => r.metrics.open_due ?? 0 },
    { label: "Overdue", value: (r) => r.metrics.overdue ?? 0 },
    { label: "Blocked", value: (r) => r.metrics.blocked ?? 0 },
    { label: "Submissions", value: (r) => r.metrics.submissions ?? 0 },
    { label: "Approved", value: (r) => r.metrics.submissions_approved ?? 0 },
    { label: "Sent back", value: (r) => r.metrics.submissions_revision ?? 0 },
    { label: "Reviews decided", value: (r) => r.metrics.reviews_decided ?? 0 },
    { label: "Documents", value: (r) => r.metrics.documents ?? 0 },
    { label: "Recruitment evaluations", value: (r) => r.metrics.recruitment_evaluations ?? 0 },
    { label: "Login days", value: (r) => r.metrics.login_days ?? 0 },
    { label: "Team done", value: (r) => r.metrics.team_tasks_done ?? 0 },
    { label: "Team overdue", value: (r) => r.metrics.team_overdue ?? 0 },
    { label: "Scorecard", value: (r) => (r.metrics.scorecard_overall != null ? `${r.metrics.scorecard_overall} (${r.metrics.scorecard_status})` : r.metrics.scorecard_status ?? "Not started") },
    { label: "Open tasks", value: (r) => r.open_tasks.map((t) => `${t.id} ${t.title}${t.due ? ` (due ${t.due})` : ""}`).join("; ") },
    { label: "Founders' rating", value: (r) => ratingLabel(r.founder_rating) },
    { label: "Founders' assessment", value: (r) => r.founder_assessment ?? "" },
  ];

  if (q.loading && !q.data) return <Loading />;
  return (
    <div data-testid="os-manager-reports">
      <p className={cn("mb-3 flex items-center gap-1.5 text-xs", muted)}><Lock size={12} aria-hidden="true" />Founders only. Managers don&apos;t see this page or your assessment; they see their own scorecard and get reminders about open tasks.</p>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" className={btn} onClick={compile} disabled={busy || closed} data-testid="os-manager-reports-compile">{rows.length ? "Recompile from the OS" : "Compile now"}</button>
        {rows.length > 0 && (closed
          ? <button type="button" className={btn} onClick={() => setClosed(false)} disabled={busy}>Reopen month</button>
          : <button type="button" className={btnPrimary} onClick={() => setClosed(true)} disabled={busy} data-testid="os-manager-reports-close">Close month</button>)}
        {rows.length > 0 && <TableExport rows={rows} columns={columns} name={`manager-report-${month}`} />}
        {closed ? <Badge tone="violet">Closed</Badge> : rows[0]?.compiled_at ? <span className={cn("text-xs", muted)}>Last compiled {new Date(rows[0].compiled_at).toLocaleString("en-GB", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })} WIB</span> : null}
      </div>
      <ErrorLine message={err ?? q.error} />
      {msg && <p className="mb-2 text-sm text-[#1F6B5C]" role="status">{msg}</p>}
      {!rows.length ? (
        <Empty title={`No manager record for ${label} yet`} body="The nightly job compiles it. You can also compile it now." />
      ) : (
        <div className="grid gap-3">{rows.map((r) => <ManagerCard key={r.id} r={r} name={personLabel(people, r.person_id)} by={r.assessed_by ? personLabel(people, r.assessed_by) : null} onSaved={q.reload} />)}</div>
      )}
      <p className={cn("mt-4 text-xs", muted)}>
        Counted from what is recorded in the OS only. Work done on WhatsApp, in calls or in Drive without a record isn&apos;t visible, so write it in your assessment.
        Open tasks are the ones due by the end of the month that weren&apos;t finished. <Link className={linkCls} href="/os/help?a=manager-report">How this report works</Link>
      </p>
    </div>
  );
}

function ManagerCard({ r, name, by, onSaved }: { r: ManagerReport; name: string; by: string | null; onSaved: () => void }) {
  const { supabase } = useOsMe();
  const [text, setText] = useState<string | null>(null);
  const [rating, setRating] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const s = managerReportSummary(r.metrics);
  const dirty = (text != null && text !== (r.founder_assessment ?? "")) || (rating != null && rating !== String(r.founder_rating ?? ""));
  const save = async () => {
    setErr(null); setSaved(false);
    const { error } = await supabase.from("os_manager_reports").update({
      founder_assessment: (text ?? r.founder_assessment ?? "").trim() || null,
      founder_rating: (rating ?? String(r.founder_rating ?? "")) === "" ? null : Number(rating ?? r.founder_rating),
    }).eq("id", r.id);
    if (error) return setErr(friendlyError(error.message));
    setSaved(true); setText(null); setRating(null); onSaved();
  };
  return (
    <article className={cn(panel, "p-3")} data-testid="os-manager-report-card">
      <header className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">{name}</h3>
        <span className={cn("text-xs", muted)}>{r.divisions.join(", ") || "No division"}</span>
        {s.flags.map((f) => <Badge key={f.text} tone={f.tone}>{f.text}</Badge>)}
      </header>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[13px] sm:grid-cols-4">
        {s.items.map((it) => (
          <div key={it.label} className="flex justify-between gap-2 border-b border-[#EEF1F5] py-1"><dt className={muted}>{it.label}</dt><dd className="tabular-nums">{it.value}</dd></div>
        ))}
      </dl>
      {r.open_tasks.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer font-medium">{r.open_tasks.length} task(s) open at month end</summary>
          <ul className="mt-1 space-y-0.5 pl-4">{r.open_tasks.map((t) => (
            <li key={t.id} className="list-disc"><Link className={linkCls} href={`/os/tasks/${t.id}`}>{t.id}</Link> {t.title} <span className={cn("text-xs", muted)}>· {t.status}{t.due ? ` · due ${t.due}` : ""}{t.blocker ? ` · blocker: ${t.blocker}` : ""}</span></li>
          ))}</ul>
        </details>
      )}
      <div className="mt-3 grid gap-2 sm:grid-cols-[12rem_1fr]">
        <div>
          <label className={cn("mb-1 block text-xs font-medium", muted)} htmlFor={`rating-${r.id}`}>Founders&apos; rating</label>
          <select id={`rating-${r.id}`} className={input} value={rating ?? String(r.founder_rating ?? "")} onChange={(e) => setRating(e.target.value)}>
            <option value="">Not rated</option>
            {FOUNDER_RATINGS.map((x) => <option key={x.value} value={x.value}>{x.value} · {x.label}</option>)}
          </select>
        </div>
        <div>
          <label className={cn("mb-1 block text-xs font-medium", muted)} htmlFor={`assess-${r.id}`}>Founders&apos; assessment</label>
          <textarea id={`assess-${r.id}`} rows={3} maxLength={5000} className={input} placeholder="What went well, what didn't, work the OS can't see, what to change next month"
            value={text ?? r.founder_assessment ?? ""} onChange={(e) => setText(e.target.value)} data-testid="os-manager-report-assessment" />
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" className={btn} onClick={save} disabled={!dirty} data-testid="os-manager-report-save">Save assessment</button>
        {r.assessed_at && <span className={cn("text-xs", muted)}>Last written {new Date(r.assessed_at).toLocaleDateString("en-GB", { timeZone: "Asia/Jakarta", dateStyle: "medium" })}{by ? ` by ${by}` : ""}</span>}
        {saved && <span className="text-xs text-[#1F6B5C]" role="status">Saved.</span>}
      </div>
      <ErrorLine message={err} />
    </article>
  );
}
