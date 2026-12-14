// Company OS work model: one vocabulary for tasks, assignments and reports, plus the pure calculations behind periods,
// workload, the monthly scorecard, the evidence-based SWOT and duplicate checks. No I/O here: pages pass rows in.
// Tests: tests/company-os-work-model.test.mjs. Docs: docs/COMPANY-OS-WORK-MODEL.md.
//
// Three numbers are kept apart on purpose and never added together:
//   workload    = how much approved work a person carries (points vs their capacity);
//   delivery    = how much of what was due got done, credited fairly (blockers and approved revisions are not failures);
//   performance = the monthly scorecard, where impact needs a human judgement, so task counts alone can never reach 100.

// ── Vocabulary ─────────────────────────────────────────────────────────────────────────────────────────────────────

export type WorkCategory = "recurring" | "project" | "strategic" | "urgent" | "development";
export const WORK_CATEGORIES: { value: WorkCategory; label: string; hint: string }[] = [
  { value: "recurring", label: "Recurring Ops", hint: "Routine work that comes back every week or month" },
  { value: "project", label: "Project", hint: "A deliverable inside a project or workstream" },
  { value: "strategic", label: "Strategic", hint: "Moves a company or division objective" },
  { value: "urgent", label: "Urgent / Ad-hoc", hint: "Unplanned work that could not wait" },
  { value: "development", label: "Development", hint: "Learning, training or growing a skill" },
];
export const categoryLabel = (c: string | null | undefined) => WORK_CATEGORIES.find((x) => x.value === c)?.label ?? "Not set";

export type WorkOrigin = "founder" | "manager" | "self" | "recurring" | "project" | "system";
export const WORK_ORIGINS: { value: WorkOrigin; label: string }[] = [
  { value: "founder", label: "Founder" }, { value: "manager", label: "Manager" }, { value: "self", label: "Self-initiated" },
  { value: "recurring", label: "Recurring" }, { value: "project", label: "Project" }, { value: "system", label: "System" },
];
export const originLabel = (o: string | null | undefined) => WORK_ORIGINS.find((x) => x.value === o)?.label ?? "Not set";

export type Effort = "XS" | "S" | "M" | "L" | "XL";
export const EFFORTS: { value: Effort; label: string; hint: string }[] = [
  { value: "XS", label: "XS", hint: "Under an hour" }, { value: "S", label: "S", hint: "A few hours" },
  { value: "M", label: "M", hint: "About a day" }, { value: "L", label: "L", hint: "Several days" },
  { value: "XL", label: "XL", hint: "A week or more" },
];

/** Priority stays the existing four levels (stored as "P1 Critical" … "P4 Low"); it is about urgency, not the kind of work. */
export const PRIORITY_HINT: Record<string, string> = {
  "P1 Critical": "Blocks the company or a deadline this week",
  "P2 High": "Important this month",
  "P3 Normal": "Planned work",
  "P4 Low": "When there is time",
};

export interface WorkSettings {
  weights: Record<WorkCategory, number>;
  effort: Record<Effort, number>;
  defaultTarget: number;         // monthly workload points for one person when no capacity is set
  smallWorkShare: number;        // at most this share of the target can come from XS work (anti task-count inflation)
  reviewSlaHours: number;        // a submission waiting longer than this is a late review
}
export const DEFAULT_SETTINGS: WorkSettings = {
  weights: { recurring: 1.0, project: 1.5, strategic: 2.0, urgent: 1.5, development: 0.75 },
  effort: { XS: 0.5, S: 1, M: 2, L: 3, XL: 5 },
  defaultTarget: 24,
  smallWorkShare: 0.2,
  reviewSlaHours: 48,
};
/** Settings from the database row, falling back field by field to the defaults (a partial row never breaks the page). */
export function mergeSettings(row: Partial<{ weights: Partial<Record<string, number>>; effort: Partial<Record<string, number>>; default_target: number; small_work_share: number; review_sla_hours: number }> | null | undefined): WorkSettings {
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : d);
  const w = row?.weights ?? {}, e = row?.effort ?? {};
  return {
    weights: Object.fromEntries(WORK_CATEGORIES.map((c) => [c.value, num(w[c.value], DEFAULT_SETTINGS.weights[c.value])])) as Record<WorkCategory, number>,
    effort: Object.fromEntries(EFFORTS.map((x) => [x.value, num(e[x.value], DEFAULT_SETTINGS.effort[x.value])])) as Record<Effort, number>,
    defaultTarget: num(row?.default_target, DEFAULT_SETTINGS.defaultTarget) || DEFAULT_SETTINGS.defaultTarget,
    smallWorkShare: Math.min(1, num(row?.small_work_share, DEFAULT_SETTINGS.smallWorkShare)),
    reviewSlaHours: num(row?.review_sla_hours, DEFAULT_SETTINGS.reviewSlaHours) || DEFAULT_SETTINGS.reviewSlaHours,
  };
}

/** Workload points = category weight × effort multiplier. Unset category counts as Project; unset effort as S. */
export function workPoints(t: { work_category?: string | null; effort?: string | null }, s: WorkSettings = DEFAULT_SETTINGS): number {
  const w = s.weights[(t.work_category ?? "project") as WorkCategory] ?? s.weights.project;
  const e = s.effort[(t.effort ?? "S") as Effort] ?? s.effort.S;
  return Math.round(w * e * 100) / 100;
}

// ── Periods (Asia/Jakarta civil dates as YYYY-MM-DD strings) ──────────────────────────────────────────────────────

export type PeriodMode = "month" | "week" | "day";
export interface Period { mode: PeriodMode; start: string; end: string; key: string; label: string }

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pad = (n: number) => String(n).padStart(2, "0");
const toUtc = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d); };
const fromUtc = (ms: number) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
export const shiftDays = (iso: string, n: number) => fromUtc(toUtc(iso) + n * 86400000);
const dow = (iso: string) => (new Date(toUtc(iso)).getUTCDay() + 6) % 7; // Monday 0 … Sunday 6
export const mondayOf = (iso: string) => shiftDays(iso, -dow(iso));
const lastDayOfMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m is 1-based

/** ISO-8601 week number and its year (the week belongs to the year of its Thursday). */
export function isoWeek(iso: string): { year: number; week: number } {
  const thursday = shiftDays(mondayOf(iso), 3);
  const year = Number(thursday.slice(0, 4));
  const jan4 = `${year}-01-04`;
  return { year, week: Math.round((toUtc(mondayOf(thursday)) - toUtc(mondayOf(jan4))) / (7 * 86400000)) + 1 };
}
const shortDate = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

export function monthPeriod(ym: string): Period {
  const [y, m] = ym.split("-").map(Number);
  return { mode: "month", start: `${y}-${pad(m)}-01`, end: `${y}-${pad(m)}-${pad(lastDayOfMonth(y, m))}`, key: `${y}-${pad(m)}`, label: `${LONG_MONTHS[m - 1]} ${y}` };
}
export function weekPeriod(anyDay: string): Period {
  const start = mondayOf(anyDay), end = shiftDays(start, 6), w = isoWeek(start);
  return { mode: "week", start, end, key: `${w.year}-W${pad(w.week)}`, label: `Week ${w.week} · ${shortDate(start)}–${shortDate(end)}` };
}
export function dayPeriod(day: string): Period {
  return { mode: "day", start: day, end: day, key: day, label: shortDate(day) + " " + day.slice(0, 4) };
}
/** Parses a period key from the URL (2026-11, 2026-W49 or 2026-12-14); anything else falls back to the month of `today`. */
export function parsePeriod(key: string | null | undefined, today: string): Period {
  if (key && /^\d{4}-\d{2}$/.test(key)) { const m = Number(key.slice(5)); if (m >= 1 && m <= 12) return monthPeriod(key); }
  const wk = key?.match(/^(\d{4})-W(\d{2})$/);
  if (wk) {
    const year = Number(wk[1]), week = Number(wk[2]);
    if (week >= 1 && week <= 53) { const w1 = mondayOf(`${year}-01-04`); const p = weekPeriod(shiftDays(w1, (week - 1) * 7)); if (isoWeek(p.start).year === year) return p; }
  }
  if (key && /^\d{4}-\d{2}-\d{2}$/.test(key) && !Number.isNaN(toUtc(key)) && fromUtc(toUtc(key)) === key) return dayPeriod(key);
  return monthPeriod(today.slice(0, 7));
}
export function shiftPeriod(p: Period, dir: -1 | 1): Period {
  if (p.mode === "day") return dayPeriod(shiftDays(p.start, dir));
  if (p.mode === "week") return weekPeriod(shiftDays(p.start, dir * 7));
  const [y, m] = p.key.split("-").map(Number);
  const n = y * 12 + (m - 1) + dir;
  return monthPeriod(`${Math.floor(n / 12)}-${pad((n % 12) + 1)}`);
}
/** The Monday-start weeks that overlap a month (the chips under the month picker). */
export function weeksOfMonth(ym: string): Period[] {
  const mp = monthPeriod(ym);
  const out: Period[] = [];
  for (let d = mondayOf(mp.start); d <= mp.end; d = shiftDays(d, 7)) out.push(weekPeriod(d));
  return out;
}
export const inPeriod = (date: string | null | undefined, p: Period) => !!date && date.slice(0, 10) >= p.start && date.slice(0, 10) <= p.end;
export const containsToday = (p: Period, today: string) => today >= p.start && today <= p.end;
/** The month a period belongs to (for the month dropdown when a week or day is selected). */
export const periodMonth = (p: Period) => p.start.slice(0, 7) === p.end.slice(0, 7) || p.mode === "month" ? p.start.slice(0, 7) : p.end.slice(0, 7);
export const MONTH_NAMES = LONG_MONTHS;

// ── Workload ───────────────────────────────────────────────────────────────────────────────────────────────────────

export interface WorkTask {
  id: string; title: string; status: string; owner_person_id: string | null; due_date: string | null; completed_at: string | null;
  created_at?: string | null; started_at?: string | null; approved_at?: string | null; submitted_at?: string | null;
  work_category?: string | null; effort?: string | null; origin?: string | null; proposal_state?: string | null;
  blocker?: string | null; review_state?: string | null; division_id?: string | null; project_id?: string | null;
  objective_id?: string | null; responsibility_id?: string | null; kind?: string | null; reviewer_person_id?: string | null;
  revision_rounds?: number | null; quality_rating?: number | null; no_deadline_reason?: string | null;
}
/** Open tasks parked for a founder's yes/no: no deadline, reason written as "Founder review: <question>". */
export const FOUNDER_REVIEW_PREFIX = "Founder review:";
export function isFounderReview(t: Pick<WorkTask, "status" | "due_date" | "no_deadline_reason">): boolean {
  return !["Done", "Cancelled"].includes(t.status) && !t.due_date && (t.no_deadline_reason ?? "").trim().startsWith(FOUNDER_REVIEW_PREFIX);
}
export function founderReviewQuestion(t: Pick<WorkTask, "no_deadline_reason">): string {
  return (t.no_deadline_reason ?? "").trim().slice(FOUNDER_REVIEW_PREFIX.length).trim();
}
export type Band = "under" | "within" | "near" | "over";
export const BAND_LABEL: Record<Band, string> = { under: "Under capacity", within: "Within capacity", near: "Near capacity", over: "Over capacity" };
export function capacityBand(load: number, target: number): Band {
  const r = target > 0 ? load / target : 0;
  return r < 0.6 ? "under" : r <= 0.85 ? "within" : r <= 1.0 ? "near" : "over";
}

const isOpen = (t: WorkTask) => !["Done", "Cancelled"].includes(t.status);
const counts = (t: WorkTask) => t.status !== "Cancelled" && (t.proposal_state ?? "approved") === "approved";
const doneDate = (t: WorkTask) => (t.completed_at ?? t.approved_at ?? null)?.slice(0, 10) ?? null;
/** The date a task belongs to a period by: its deadline, else when it was finished, else when it was created. */
export const anchorDate = (t: WorkTask) => t.due_date ?? doneDate(t) ?? t.created_at?.slice(0, 10) ?? null;

/** Credit for finished work: on time = full; late but a blocker was recorded = full; late without a recorded reason = 85 %. */
export function outcomeCredit(t: WorkTask): number {
  if (t.status !== "Done") return 0;
  const d = doneDate(t);
  if (!t.due_date || !d || d <= t.due_date) return 1;
  return t.blocker && t.blocker.trim() ? 1 : 0.85;
}

export interface PersonLoad {
  personId: string; target: number;
  assigned: number; selfInitiated: number; completed: number; overdue: number; blocked: number; proposed: number;
  remaining: number; band: Band;
  deliveryPct: number | null; qualityPct: number | null;
  taskCount: number; doneCount: number; overdueCount: number; blockedCount: number;
}
/**
 * One person's month. `tasks` are tasks they own (any period); the period filter happens here.
 * Points: assigned = every approved, non-cancelled task anchored in the period; completed = outcome-credited points of
 * the finished ones, with XS work capped at `smallWorkShare` of the target so many tiny tasks cannot fill a month.
 */
export function personLoad(personId: string, tasks: WorkTask[], p: Period, today: string, target: number | null | undefined, s: WorkSettings = DEFAULT_SETTINGS): PersonLoad {
  const tgt = target && target > 0 ? target : s.defaultTarget;
  const mine = tasks.filter((t) => t.owner_person_id === personId && inPeriod(anchorDate(t), p));
  const counted = mine.filter(counts);
  const pts = (t: WorkTask) => workPoints(t, s);
  const sum = (xs: WorkTask[], f: (t: WorkTask) => number = pts) => Math.round(xs.reduce((a, t) => a + f(t), 0) * 100) / 100;
  const done = counted.filter((t) => t.status === "Done");
  const overdue = counted.filter((t) => isOpen(t) && t.due_date && t.due_date < today && t.review_state !== "submitted");
  const blocked = counted.filter((t) => t.status === "Blocked");
  const small = done.filter((t) => (t.effort ?? "S") === "XS");
  const smallCap = tgt * s.smallWorkShare;
  const smallCredit = Math.min(sum(small, (t) => pts(t) * outcomeCredit(t)), smallCap);
  const completed = Math.round((sum(done.filter((t) => (t.effort ?? "S") !== "XS"), (t) => pts(t) * outcomeCredit(t)) + smallCredit) * 100) / 100;
  const assigned = sum(counted);
  // Work still blocked with a recorded reason is not held against the person: it leaves the "due" base until unblocked.
  const excused = (t: WorkTask) => t.status === "Blocked" && !!t.blocker?.trim();
  const dueSoFar = counted.filter((t) => !excused(t) && (t.due_date ? t.due_date <= today : t.status === "Done"));
  const duePts = sum(dueSoFar);
  const deliveredDue = sum(dueSoFar.filter((t) => t.status === "Done"), (t) => pts(t) * outcomeCredit(t));
  const reviewed = counted.filter((t) => t.review_state === "approved" || (t.status === "Done" && typeof t.quality_rating === "number"));
  const qualityScores = reviewed.map((t) => (typeof t.quality_rating === "number" ? Math.max(0, Math.min(5, t.quality_rating)) / 5 : 1));
  return {
    personId, target: tgt,
    assigned, selfInitiated: sum(counted.filter((t) => t.origin === "self")), completed,
    overdue: sum(overdue), blocked: sum(blocked), proposed: sum(mine.filter((t) => t.proposal_state === "proposed")),
    remaining: Math.round(Math.max(0, tgt - sum(counted.filter(isOpen)) - completed) * 100) / 100,
    band: capacityBand(sum(counted.filter(isOpen)) + completed, tgt),
    deliveryPct: duePts > 0 ? Math.round((deliveredDue / duePts) * 100) : null,
    qualityPct: qualityScores.length ? Math.round((qualityScores.reduce((a, b) => a + b, 0) / qualityScores.length) * 100) : null,
    taskCount: counted.length, doneCount: done.length, overdueCount: overdue.length, blockedCount: blocked.length,
  };
}

/** A manager's team view: delivery across the division and how much of it they delegated (not how many tasks they hold). */
export function teamDelivery(managerId: string, teamIds: string[], tasks: WorkTask[], p: Period, today: string, s: WorkSettings = DEFAULT_SETTINGS) {
  const team = teamIds.filter((id) => id !== managerId);
  const loads = team.map((id) => personLoad(id, tasks, p, today, null, s));
  const due = loads.reduce((a, l) => a + (l.deliveryPct == null ? 0 : 1), 0);
  const avg = due ? Math.round(loads.reduce((a, l) => a + (l.deliveryPct ?? 0), 0) / due) : null;
  const own = personLoad(managerId, tasks, p, today, null, s);
  const teamPts = loads.reduce((a, l) => a + l.assigned, 0);
  return { teamSize: team.length, teamDeliveryPct: avg, delegatedShare: teamPts + own.assigned > 0 ? Math.round((teamPts / (teamPts + own.assigned)) * 100) : null };
}

// ── Review turnaround ─────────────────────────────────────────────────────────────────────────────────────────────

export interface ReviewEvent { task_id: string; reviewer_person_id: string | null; submitted_at: string; decided_at: string | null }
/** Share of a reviewer's decisions made within the SLA, and how many are waiting past it now. */
export function reviewTurnaround(reviewerId: string, events: ReviewEvent[], nowMs: number, s: WorkSettings = DEFAULT_SETTINGS) {
  const mine = events.filter((e) => e.reviewer_person_id === reviewerId);
  const sla = s.reviewSlaHours * 3600000;
  const decided = mine.filter((e) => e.decided_at);
  const onTime = decided.filter((e) => Date.parse(e.decided_at!) - Date.parse(e.submitted_at) <= sla).length;
  const waitingLate = mine.filter((e) => !e.decided_at && nowMs - Date.parse(e.submitted_at) > sla).length;
  return { decided: decided.length, onTimePct: decided.length ? Math.round((onTime / decided.length) * 100) : null, waitingLate };
}
export const hoursWaiting = (submittedAt: string | null | undefined, nowMs: number) => (submittedAt ? Math.max(0, Math.floor((nowMs - Date.parse(submittedAt)) / 3600000)) : 0);

// ── Monthly scorecard ──────────────────────────────────────────────────────────────────────────────────────────────

export type Dimension = "delivery" | "quality" | "impact" | "ownership" | "collaboration" | "learning";
export const DIMENSIONS: { key: Dimension; label: string; hint: string }[] = [
  { key: "delivery", label: "Delivery", hint: "What was due got done, on time or with a recorded reason" },
  { key: "quality", label: "Quality", hint: "Work was approved; revisions that end in approval are normal" },
  { key: "impact", label: "Impact", hint: "Moved an objective or a project outcome (judged by the manager)" },
  { key: "ownership", label: "Ownership", hint: "Raised blockers early, proposed useful work, followed through" },
  { key: "collaboration", label: "Collaboration", hint: "Reviews, hand-offs and help to other divisions" },
  { key: "learning", label: "Learning", hint: "Development work and applied feedback" },
];
export type Role = "associate" | "manager";
export const SCORE_WEIGHTS: Record<Role, Record<Dimension, number>> = {
  associate: { delivery: 30, quality: 20, impact: 20, ownership: 15, collaboration: 10, learning: 5 },
  manager: { delivery: 25, quality: 15, impact: 20, ownership: 15, collaboration: 20, learning: 5 },
};
export type Confidence = "high" | "medium" | "low" | "insufficient";
export interface DimensionResult { key: Dimension; score: number | null; confidence: Confidence; evidence: string[] }
export type ScoreBand = "Needs Attention" | "Developing" | "On Track" | "Strong" | "Excellent";
export function scoreBand(score: number): ScoreBand {
  return score < 50 ? "Needs Attention" : score < 70 ? "Developing" : score < 85 ? "On Track" : score < 95 ? "Strong" : "Excellent";
}
const conf = (n: number): Confidence => (n >= 5 ? "high" : n >= 3 ? "medium" : n >= 1 ? "low" : "insufficient");
const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

export interface ScoreInputs {
  role: Role; load: PersonLoad; tasks: WorkTask[]; period: Period; today: string;
  team?: { teamDeliveryPct: number | null; delegatedShare: number | null; teamSize: number } | null;
  reviews?: { decided: number; onTimePct: number | null; waitingLate: number } | null;
  helpedOthers?: number;            // requests or tasks finished for another division in the period
  managerImpact?: number | null;    // 0–100, only a human sets this
}
/**
 * The auto-generated draft. Every dimension carries its evidence and a confidence; with no evidence it is
 * "insufficient" and has no score instead of a guessed one. Impact is never inferred from counts: without the
 * manager's judgement it stays empty, and the overall score is shown as partial.
 */
export function draftScorecard(i: ScoreInputs): { dims: DimensionResult[]; overall: number | null; partial: boolean; band: ScoreBand | null } {
  const inP = i.tasks.filter((t) => t.owner_person_id === i.load.personId && inPeriod(anchorDate(t), i.period) && counts(t));
  const dims: DimensionResult[] = [];
  // Delivery
  {
    const own = i.load.deliveryPct;
    const ev: string[] = [];
    if (own != null) ev.push(`${i.load.doneCount} of ${inP.filter((t) => (t.due_date ? t.due_date <= i.today : t.status === "Done")).length} due items finished (${own}% of due points, blockers credited)`);
    if (i.load.overdueCount) ev.push(`${i.load.overdueCount} overdue and not submitted`);
    let score = own;
    if (i.role === "manager" && i.team && i.team.teamDeliveryPct != null) {
      ev.push(`Team delivery ${i.team.teamDeliveryPct}% across ${i.team.teamSize} people`);
      score = own == null ? i.team.teamDeliveryPct : Math.round(own * 0.5 + i.team.teamDeliveryPct * 0.5);
    }
    dims.push({ key: "delivery", score: score == null ? null : clamp(score), confidence: score == null ? "insufficient" : conf(inP.length), evidence: ev });
  }
  // Quality
  {
    const approved = inP.filter((t) => t.review_state === "approved");
    const rated = inP.filter((t) => typeof t.quality_rating === "number");
    const ev: string[] = [];
    if (approved.length) ev.push(`${approved.length} submission(s) approved${approved.some((t) => (t.revision_rounds ?? 0) > 0) ? ", some after a revision (not counted against you)" : ""}`);
    if (rated.length) ev.push(`${rated.length} reviewer quality rating(s)`);
    const waitingRevision = inP.filter((t) => t.review_state === "revision_requested").length;
    if (waitingRevision) ev.push(`${waitingRevision} revision(s) still open`);
    dims.push({ key: "quality", score: i.load.qualityPct == null ? null : clamp(i.load.qualityPct), confidence: conf(approved.length + rated.length), evidence: ev });
  }
  // Impact: human only
  {
    const linked = inP.filter((t) => t.objective_id || t.project_id).length;
    const ev = linked ? [`${linked} item(s) linked to an objective or project`] : [];
    dims.push({ key: "impact", score: i.managerImpact == null ? null : clamp(i.managerImpact), confidence: i.managerImpact == null ? "insufficient" : "medium", evidence: i.managerImpact == null ? [...ev, "Needs the manager's judgement"] : ev });
  }
  // Ownership
  {
    const selfDone = inP.filter((t) => t.origin === "self" && t.status === "Done").length;
    const flagged = inP.filter((t) => t.blocker && t.blocker.trim()).length;
    const startedEarly = inP.filter((t) => t.started_at && t.due_date && t.started_at.slice(0, 10) < t.due_date).length;
    const n = selfDone + flagged + startedEarly;
    const ev: string[] = [];
    if (selfDone) ev.push(`${selfDone} self-initiated item(s) approved and finished`);
    if (flagged) ev.push(`${flagged} blocker(s) recorded on the task`);
    if (startedEarly) ev.push(`${startedEarly} item(s) started before the deadline`);
    const base = inP.length ? Math.min(1, (startedEarly + flagged) / Math.max(1, inP.length)) * 70 + Math.min(selfDone, 3) * 10 : null;
    dims.push({ key: "ownership", score: n ? clamp(base ?? 0) : null, confidence: conf(n), evidence: ev });
  }
  // Collaboration
  {
    const ev: string[] = [];
    const parts: number[] = [];
    if (i.reviews && i.reviews.decided) { ev.push(`${i.reviews.decided} review decision(s), ${i.reviews.onTimePct}% within the review window`); parts.push(i.reviews.onTimePct ?? 0); }
    if (i.reviews?.waitingLate) ev.push(`${i.reviews.waitingLate} submission(s) waiting past the review window`);
    if (i.helpedOthers) { ev.push(`${i.helpedOthers} item(s) finished for another division`); parts.push(Math.min(100, 60 + i.helpedOthers * 10)); }
    if (i.role === "manager" && i.team?.delegatedShare != null) { ev.push(`${i.team.delegatedShare}% of division work delegated`); parts.push(Math.min(100, 40 + i.team.delegatedShare)); }
    const score = parts.length ? clamp(parts.reduce((a, b) => a + b, 0) / parts.length - (i.reviews?.waitingLate ? 10 : 0)) : null;
    dims.push({ key: "collaboration", score, confidence: conf((i.reviews?.decided ?? 0) + (i.helpedOthers ?? 0)), evidence: ev });
  }
  // Learning
  {
    const dev = inP.filter((t) => t.work_category === "development");
    const done = dev.filter((t) => t.status === "Done").length;
    dims.push({ key: "learning", score: dev.length ? clamp((done / dev.length) * 100) : null, confidence: conf(dev.length), evidence: dev.length ? [`${done} of ${dev.length} development item(s) finished`] : [] });
  }
  const w = SCORE_WEIGHTS[i.role];
  const scored = dims.filter((d) => d.score != null);
  const totalW = scored.reduce((a, d) => a + w[d.key], 0);
  const overall = totalW ? clamp(scored.reduce((a, d) => a + (d.score as number) * w[d.key], 0) / totalW) : null;
  // Without Impact the score is partial and capped below Excellent: activity alone cannot earn the top band.
  const partial = scored.length < dims.length;
  const capped = overall == null ? null : partial ? Math.min(overall, 94) : overall;
  return { dims, overall: capped, partial, band: capped == null ? null : scoreBand(capped) };
}

/** Final score from the manager's dimension scores (the person's manager finalises; the draft only suggests). */
export function finalScore(scores: Partial<Record<Dimension, number | null>>, role: Role): number | null {
  const w = SCORE_WEIGHTS[role];
  const keys = DIMENSIONS.map((d) => d.key).filter((k) => typeof scores[k] === "number");
  if (keys.length < DIMENSIONS.length) return null;
  return clamp(keys.reduce((a, k) => a + (scores[k] as number) * w[k], 0) / keys.reduce((a, k) => a + w[k], 0));
}

// ── Evidence-based SWOT and action plan ───────────────────────────────────────────────────────────────────────────

export interface Finding { text: string; evidence: string[]; confidence: Confidence; improvement: string | null }
export interface Swot { strengths: Finding[]; weaknesses: Finding[]; opportunities: Finding[]; threats: Finding[] }
export const INSUFFICIENT = "Insufficient evidence";
export function draftSwot(dims: DimensionResult[], load: PersonLoad): Swot {
  const label = (k: Dimension) => DIMENSIONS.find((d) => d.key === k)!.label;
  const strengths = dims.filter((d) => d.score != null && d.score >= 85 && d.confidence !== "insufficient")
    .map((d) => ({ text: `${label(d.key)} is a strength`, evidence: d.evidence, confidence: d.confidence, improvement: "Keep doing this and share how you do it with the team" }));
  const weaknesses = dims.filter((d) => d.score != null && d.score < 60 && d.confidence !== "insufficient")
    .map((d) => ({ text: `${label(d.key)} needs attention`, evidence: d.evidence, confidence: d.confidence, improvement: IMPROVE[d.key] }));
  const opportunities: Finding[] = [];
  if (load.band === "under") opportunities.push({ text: "Room for one more meaningful piece of work", evidence: [`${load.assigned + 0} of ${load.target} workload points planned this month`], confidence: "medium", improvement: "Agree one project or development task with your manager" });
  const learning = dims.find((d) => d.key === "learning");
  if (learning && learning.score == null) opportunities.push({ text: "No development work recorded", evidence: [], confidence: "low", improvement: "Add one Development task (a course, shadowing or a skill practice)" });
  const threats: Finding[] = [];
  if (load.band === "over") threats.push({ text: "Workload is above capacity", evidence: [`${load.assigned} of ${load.target} points`], confidence: "high", improvement: "Ask your manager to re-prioritise or move one item" });
  if (load.blockedCount) threats.push({ text: "Blocked work", evidence: [`${load.blockedCount} blocked item(s)`], confidence: "high", improvement: "Name what unblocks it and who can help on the task" });
  if (load.overdueCount >= 2) threats.push({ text: "Several items are overdue", evidence: [`${load.overdueCount} overdue item(s)`], confidence: "medium", improvement: "Agree new dates or drop work that no longer matters" });
  const none = (): Finding[] => [{ text: INSUFFICIENT, evidence: [], confidence: "insufficient", improvement: null }];
  return {
    strengths: strengths.length ? strengths : none(), weaknesses: weaknesses.length ? weaknesses : none(),
    opportunities: opportunities.length ? opportunities : none(), threats: threats.length ? threats : none(),
  };
}
const IMPROVE: Record<Dimension, string> = {
  delivery: "Break big items into smaller ones with their own dates, and record blockers on the task when they happen",
  quality: "Ask for the acceptance criteria before starting and check the definition of done before submitting",
  impact: "Link each piece of work to an objective or project outcome and agree what success looks like",
  ownership: "Raise blockers on the task the day they appear and propose the next step yourself",
  collaboration: "Review submissions within two days and answer requests from other divisions on the record",
  learning: "Plan one small development task each month",
};
export interface ActionPlan { keepDoing: string[]; improve: string[]; goals: string[]; support: string[]; reviewDate: string }
export function draftActionPlan(swot: Swot, p: Period): ActionPlan {
  const real = (xs: Finding[]) => xs.filter((f) => f.confidence !== "insufficient");
  const goals = real(swot.weaknesses).map((f) => `${f.text.replace(" needs attention", "")}: one measurable step next month (agree the number with your manager)`);
  if (goals.length < 2) goals.push("Finish every item due next month on time or with a recorded reason");
  if (goals.length < 2) goals.push("Add one Development task and finish it");
  const next = shiftPeriod(monthPeriod(p.start.slice(0, 7)), 1);
  return {
    keepDoing: real(swot.strengths).map((f) => f.text.replace(" is a strength", "")),
    improve: real(swot.weaknesses).map((f) => f.improvement ?? f.text),
    goals: goals.slice(0, 4),
    support: real(swot.threats).map((f) => f.improvement ?? f.text),
    reviewDate: next.end,
  };
}

// ── Duplicate check before creating a task ────────────────────────────────────────────────────────────────────────

const STOP = new Set(["the", "a", "an", "and", "or", "of", "for", "to", "in", "on", "with", "by", "dan", "untuk", "di", "ke", "yang", "dari", "&", "-", "·", ":"]);
export const titleTokens = (s: string) => new Set(s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)));
export function similarity(a: string, b: string): number {
  const A = titleTokens(a), B = titleTokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0; A.forEach((w) => { if (B.has(w)) inter++; });
  return inter / (A.size + B.size - inter);
}
export interface DraftTask { title: string; project_id?: string | null; owner_person_id?: string | null; due_date?: string | null; deliverable?: string | null }
/** Likely duplicates of a task about to be created, best first. Only open tasks; a match needs real title overlap. */
export function findDuplicates(draft: DraftTask, existing: (WorkTask & { definition_of_done?: string | null })[], limit = 3) {
  if (titleTokens(draft.title).size === 0) return [];
  return existing.filter((t) => isOpen(t)).map((t) => {
    let score = similarity(draft.title, t.title);
    const reasons: string[] = [];
    if (score >= 0.34) reasons.push("similar title");
    if (score > 0 && draft.project_id && draft.project_id === t.project_id) { score += 0.15; reasons.push("same project"); }
    if (score > 0 && draft.owner_person_id && draft.owner_person_id === t.owner_person_id) { score += 0.1; reasons.push("same owner"); }
    if (score > 0 && draft.due_date && t.due_date && Math.abs(toUtc(draft.due_date) - toUtc(t.due_date)) <= 7 * 86400000) { score += 0.05; reasons.push("deadline within a week"); }
    if (score > 0 && draft.deliverable && t.definition_of_done && similarity(draft.deliverable, t.definition_of_done) >= 0.3) { score += 0.1; reasons.push("same deliverable"); }
    return { task: t, score: Math.round(score * 100) / 100, reasons };
  }).filter((m) => m.score >= 0.45 && m.reasons.includes("similar title")).sort((a, b) => b.score - a.score).slice(0, limit);
}

/** What a new task still needs before it can be created (the one work model's minimum). */
export function missingForTask(d: { title?: string; purpose?: string | null; link?: string | null; outcome?: string | null; owner?: string | null; due?: string | null; noDeadlineReason?: string | null }): string[] {
  const miss: string[] = [];
  if (!d.title?.trim()) miss.push("title");
  if (!d.purpose?.trim()) miss.push("purpose (why this matters)");
  if (!d.link) miss.push("link to an objective, project or recurring responsibility");
  if (!d.outcome?.trim()) miss.push("expected outcome");
  if (!d.owner) miss.push("owner");
  if (!d.due && !d.noDeadlineReason?.trim()) miss.push("deadline (or why there is none)");
  return miss;
}

// ── Reports from recorded activity ────────────────────────────────────────────────────────────────────────────────

/** The automatic part of a period report: what the person's recorded tasks say. Context is written by the person. */
export function activitySummary(personId: string, tasks: WorkTask[], p: Period, today: string) {
  const mine = tasks.filter((t) => t.owner_person_id === personId);
  const doneIn = mine.filter((t) => t.status === "Done" && inPeriod(doneDate(t), p));
  const open = mine.filter((t) => isOpen(t) && (inPeriod(t.due_date, p) || (t.due_date != null && t.due_date < p.start)));
  return {
    accomplished: doneIn.map((t) => ({ id: t.id, title: t.title })),
    outstanding: open.filter((t) => t.status !== "Blocked").map((t) => ({ id: t.id, title: t.title, due: t.due_date, overdue: !!t.due_date && t.due_date < today })),
    blocked: mine.filter((t) => t.status === "Blocked").map((t) => ({ id: t.id, title: t.title, blocker: t.blocker ?? null })),
    upcoming: mine.filter((t) => isOpen(t) && t.due_date && t.due_date > p.end).sort((a, b) => (a.due_date! < b.due_date! ? -1 : 1)).slice(0, 5).map((t) => ({ id: t.id, title: t.title, due: t.due_date })),
  };
}

// ── Reward readiness (simulation only: no money, no promise, no payout formula) ───────────────────────────────────

export interface ReadinessRule { minMonths: number; minAverage: number; minLastScore: number; requireNoOpenConcern: boolean }
export const DEFAULT_READINESS: ReadinessRule = { minMonths: 3, minAverage: 70, minLastScore: 70, requireNoOpenConcern: true };
export function readiness(history: { month: string; score: number | null; finalised: boolean }[], openConcern: boolean, r: ReadinessRule = DEFAULT_READINESS) {
  const fin = history.filter((h) => h.finalised && h.score != null).sort((a, b) => (a.month < b.month ? -1 : 1));
  const avg = fin.length ? Math.round(fin.reduce((a, h) => a + (h.score as number), 0) / fin.length) : null;
  const last = fin.length ? (fin[fin.length - 1].score as number) : null;
  const reasons: string[] = [];
  if (fin.length < r.minMonths) reasons.push(`${fin.length} of ${r.minMonths} finalised months`);
  if (avg != null && avg < r.minAverage) reasons.push(`average ${avg} is below ${r.minAverage}`);
  if (last != null && last < r.minLastScore) reasons.push(`last month ${last} is below ${r.minLastScore}`);
  if (r.requireNoOpenConcern && openConcern) reasons.push("an open concern is being discussed");
  return { months: fin.length, average: avg, last, ready: reasons.length === 0, reasons };
}

// ── Planning suggestions (computed from OS data; the manager accepts, edits, rejects, defers or assigns; never auto-created) ──

export interface PlanInputs {
  divisionId: string; today: string; period: Period;
  objectives: { id: string; title: string; division_id: string | null; status: string }[];
  milestones: { id: string; title: string; due_date: string | null; status: string; owner_person_id?: string | null }[];
  projects: { id: string; name: string; division_id: string | null; status: string; due_date: string | null }[];
  responsibilities: { id: number; title: string; division_id: string; cadence: string; owner_person_id: string | null; effort: string; status: string }[];
  tasks: WorkTask[];
  decisions: { suggestion_key: string; state: string; defer_until: string | null }[];
}
export interface Suggestion {
  key: string; source: "objective" | "milestone" | "project" | "blocker" | "recurring" | "overdue";
  title: string; why: string; category: WorkCategory; effort: Effort; due: string | null; owner: string | null;
  link: { objective_id?: string; project_id?: string; responsibility_id?: string; task_id?: string };
}
/** Suggestions for one division and period. Decided ones are hidden (deferred ones come back after their date). */
export function planSuggestions(i: PlanInputs): Suggestion[] {
  const out: Suggestion[] = [];
  const divTasks = i.tasks.filter((t) => t.division_id === i.divisionId && t.status !== "Cancelled");
  const open = divTasks.filter((t) => isOpen(t));
  for (const o of i.objectives.filter((o) => o.division_id === i.divisionId && o.status === "Active")) {
    if (!open.some((t) => t.objective_id === o.id))
      out.push({ key: `objective:${o.id}`, source: "objective", title: `Next step for ${o.title}`, why: `Objective ${o.id} is active and has no open work linked to it.`, category: "strategic", effort: "M", due: i.period.end, owner: null, link: { objective_id: o.id } });
  }
  const horizon = shiftDays(i.today, 30);
  for (const m of i.milestones.filter((m) => m.due_date && m.due_date >= i.today && m.due_date <= horizon && !["Done", "Cancelled"].includes(m.status))) {
    out.push({ key: `milestone:${m.id}`, source: "milestone", title: `Prepare ${m.title}`, why: `Milestone ${m.id} is due ${m.due_date}.`, category: "project", effort: "M", due: shiftDays(m.due_date!, -3) < i.today ? m.due_date : shiftDays(m.due_date!, -3), owner: m.owner_person_id ?? null, link: {} });
  }
  for (const p of i.projects.filter((p) => p.division_id === i.divisionId && p.status === "Active")) {
    if (!open.some((t) => t.project_id === p.id))
      out.push({ key: `project:${p.id}`, source: "project", title: `Plan the next deliverable for ${p.name}`, why: `Project ${p.id} is active with no open tasks.`, category: "project", effort: "S", due: i.period.end, owner: null, link: { project_id: p.id } });
  }
  for (const t of open.filter((t) => t.status === "Blocked")) {
    out.push({ key: `blocker:${t.id}`, source: "blocker", title: `Unblock: ${t.title}`, why: t.blocker ? `Blocked: ${t.blocker}` : `${t.id} is blocked with no reason recorded.`, category: "urgent", effort: "S", due: shiftDays(i.today, 2), owner: null, link: { task_id: t.id } });
  }
  for (const r of i.responsibilities.filter((r) => r.division_id === i.divisionId && r.status === "approved")) {
    const has = divTasks.some((t) => String(t.responsibility_id ?? "") === String(r.id) && inPeriod(t.due_date, i.period));
    if (!has) out.push({ key: `recurring:${r.id}:${i.period.key}`, source: "recurring", title: r.title, why: `Approved ${r.cadence} responsibility with no task in ${i.period.label}.`, category: "recurring", effort: (r.effort as Effort) ?? "S", due: i.period.end, owner: r.owner_person_id, link: { responsibility_id: String(r.id) } });
  }
  for (const t of open.filter((t) => t.due_date && t.due_date < i.today && t.status !== "Blocked" && t.review_state !== "submitted").slice(0, 10)) {
    out.push({ key: `overdue:${t.id}`, source: "overdue", title: `Re-plan: ${t.title}`, why: `${t.id} was due ${t.due_date}. Agree a new date, split it, or drop it.`, category: (t.work_category as WorkCategory) ?? "project", effort: "XS", due: null, owner: t.owner_person_id, link: { task_id: t.id } });
  }
  const hidden = new Set(i.decisions.filter((d) => d.state !== "deferred" || !d.defer_until || d.defer_until > i.today).map((d) => d.suggestion_key));
  return out.filter((s) => !hidden.has(s.key));
}
