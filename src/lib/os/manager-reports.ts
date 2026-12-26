// Monthly manager report (os_manager_reports, founders only): the row shape and how the compiled figures are shown.
// The figures are compiled in the database (os_manager_reports_compile); nothing here changes them.
// Tests: tests/company-os-manager-reports.test.mjs. Docs: docs/COMPANY-OS-WORK-MODEL.md (Monthly manager report).

export interface ManagerMetrics {
  as_of?: string; tasks_due?: number; tasks_done?: number; tasks_done_on_time?: number; due_done?: number; open_due?: number;
  overdue?: number; blocked?: number; no_deadline_open?: number; submissions?: number; submissions_approved?: number;
  submissions_revision?: number; reviews_decided?: number; documents?: number; recruitment_evaluations?: number; login_days?: number;
  team_tasks_due?: number; team_tasks_done?: number; team_overdue?: number; scorecard_status?: string | null; scorecard_overall?: number | string | null;
}
export interface OpenTask { id: string; title: string; status: string; due: string | null; blocker: string | null }
export interface ManagerReport {
  id: number; person_id: string; month: string; divisions: string[]; metrics: ManagerMetrics; open_tasks: OpenTask[];
  compiled_at: string | null; closed_at: string | null; founder_rating: number | null; founder_assessment: string | null;
  assessed_by: string | null; assessed_at: string | null;
}

export const FOUNDER_RATINGS = [
  { value: 1, label: "Well below expectations" },
  { value: 2, label: "Below expectations" },
  { value: 3, label: "Meets expectations" },
  { value: 4, label: "Above expectations" },
  { value: 5, label: "Outstanding" },
] as const;
export const ratingLabel = (n: number | null | undefined) => (n == null ? "" : `${n} · ${FOUNDER_RATINGS.find((r) => r.value === n)?.label ?? ""}`);

type FlagTone = "red" | "amber" | "green" | "neutral";
/** What a founder reads first on a manager's card: the figures in a fixed order and a few plain flags. */
export function managerReportSummary(m: ManagerMetrics) {
  const n = (v: number | undefined) => v ?? 0;
  const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "—");
  const items = [
    { label: "Done", value: `${n(m.tasks_done)} (${n(m.tasks_done_on_time)} on time)` },
    { label: "Due this month", value: `${n(m.due_done)} of ${n(m.tasks_due)} done` },
    { label: "Delivery", value: pct(n(m.due_done), n(m.tasks_due)) },
    { label: "Open at month end", value: n(m.open_due) },
    { label: "Overdue", value: n(m.overdue) },
    { label: "Blocked", value: n(m.blocked) },
    { label: "Submitted", value: `${n(m.submissions)} (${n(m.submissions_approved)} approved, ${n(m.submissions_revision)} sent back)` },
    { label: "Reviews decided", value: n(m.reviews_decided) },
    { label: "Documents", value: n(m.documents) },
    { label: "Recruitment evaluations", value: n(m.recruitment_evaluations) },
    { label: "Login days", value: n(m.login_days) },
    { label: "Team", value: `${n(m.team_tasks_done)} done, ${n(m.team_overdue)} overdue` },
    { label: "Scorecard", value: m.scorecard_overall != null ? `${Number(m.scorecard_overall)} · ${m.scorecard_status}` : m.scorecard_status ? String(m.scorecard_status) : "Not started" },
  ];
  const flags: { text: string; tone: FlagTone }[] = [];
  if (n(m.overdue) > 0) flags.push({ text: `${n(m.overdue)} overdue`, tone: "red" });
  if (n(m.blocked) > 0) flags.push({ text: `${n(m.blocked)} blocked`, tone: "amber" });
  if (n(m.no_deadline_open) > 0) flags.push({ text: `${n(m.no_deadline_open)} open without a deadline`, tone: "amber" });
  if (n(m.tasks_due) > 0 && n(m.due_done) === n(m.tasks_due)) flags.push({ text: "Everything due was done", tone: "green" });
  if (n(m.tasks_done) + n(m.submissions) + n(m.documents) + n(m.recruitment_evaluations) === 0) flags.push({ text: "No recorded work this month", tone: "neutral" });
  return { items, flags };
}
