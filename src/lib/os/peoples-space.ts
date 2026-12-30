// People's Space: the HR programmes in one menu group (IELS FRAME, monthly KPIs, the apprentice tracker, Coffee &
// Conversations, recruitment requests, My performance and reviews). Pure helpers; tested in
// tests/company-os-peoples-space.test.mjs. Who may see and change what is enforced in the database
// (20270201000000_company_os_peoples_space.sql), not here.

export type PsViewer = { apprentice: boolean; manager: boolean; admin: boolean };
export type PsTab = { key: string; label: string; href: string; match: RegExp; who: (v: PsViewer) => boolean };

// One list for the sidebar group and the tab bar on every People's Space page, so the two never drift apart.
export const PS_TABS: PsTab[] = [
  { key: "home", label: "Overview", href: "/os/people-space", match: /^\/os\/people-space\/?$/, who: () => true },
  { key: "frame", label: "IELS FRAME", href: "/os/people-space/frame", match: /^\/os\/people-space\/frame/, who: () => true },
  { key: "kpis", label: "Monthly KPIs", href: "/os/people-space/kpis", match: /^\/os\/people-space\/kpis/, who: () => true },
  { key: "apprentice", label: "Apprentice", href: "/os/people-space/apprentice", match: /^\/os\/people-space\/apprentice/, who: (v) => v.apprentice || v.manager || v.admin },
  { key: "performance", label: "My performance", href: "/os/performance", match: /^\/os\/performance/, who: (v) => !v.apprentice },
  { key: "cc", label: "Coffee & Conversations", href: "/os/people-space/cc", match: /^\/os\/people-space\/cc/, who: () => true },
  { key: "recruitment", label: "Recruitment requests", href: "/os/people-space/recruitment-requests", match: /^\/os\/people-space\/recruitment-requests/, who: (v) => !v.apprentice && (v.manager || v.admin) },
  { key: "reviews", label: "Reviews", href: "/os/reviews", match: /^\/os\/reviews/, who: (v) => !v.apprentice },
];
export const psTabsFor = (v: PsViewer) => PS_TABS.filter((t) => t.who(v));

// ── IELS FRAME ──────────────────────────────────────────────────────────────────────────────────────────────────────
export const FRAME_NAME = "IELS FRAME";
export const FRAME_LETTERS = [
  { letter: "F", word: "Feedback" }, { letter: "R", word: "Reflection" }, { letter: "A", word: "Assessment" },
  { letter: "M", word: "Measurement" }, { letter: "E", word: "Evaluation" },
] as const;
// The five statements (keys match os_frame_keys() in the database), each rated 1–5.
export const FRAME_STATEMENTS = [
  { key: "collaboration", label: "Collaboration", text: "Works well with me and with the team." },
  { key: "communication", label: "Communication", text: "Communicates clearly, and replies on time." },
  { key: "ownership", label: "Ownership", text: "Does what they commit to, or says early when they can't." },
  { key: "quality", label: "Quality", text: "The quality of their work meets what we agreed." },
  { key: "growth", label: "Growth", text: "Takes feedback well and keeps improving." },
] as const;
export type FrameKey = (typeof FRAME_STATEMENTS)[number]["key"];
export const FRAME_SCALE = ["", "Rarely", "Sometimes", "Often", "Usually", "Always"];
export const FRAME_MIN_REVIEWS = 2;
export const RELATION_LABEL: Record<string, string> = { manager: "Your manager", report: "Your team", peer: "Peers" };

export type FrameTarget = { subject: string; relation: "manager" | "report" | "peer"; name: string; submitted_at: string | null; ratings: Partial<Record<FrameKey, number>> | null; strengths: string | null; improve: string | null };

/** How much of my FRAME list is done this month. */
export function frameProgress(list: Pick<FrameTarget, "submitted_at">[]) {
  const done = list.filter((t) => t.submitted_at).length;
  return { done, total: list.length, percent: list.length ? Math.round((done / list.length) * 100) : 100, complete: done === list.length };
}

/** A submission is complete when every statement has 1–5 and both answers have at least 10 characters. */
export function frameReady(ratings: Partial<Record<string, number>>, strengths: string, improve: string): boolean {
  return FRAME_STATEMENTS.every((s) => Number.isInteger(ratings[s.key]) && ratings[s.key]! >= 1 && ratings[s.key]! <= 5)
    && strengths.trim().length >= 10 && improve.trim().length >= 10;
}

// ── Months ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/** "2027-01" → "2027-01-01". */
export const monthStart = (key: string) => `${key}-01`;
export function shiftMonth(key: string, by: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][m - 1]} ${y}`;
}
/** FRAME is open for the current month and the one before it (matches os_frame_open). */
export const frameOpen = (key: string, today: string) => key === today.slice(0, 7) || key === shiftMonth(today.slice(0, 7), -1);

// ── Apprentice tracker ──────────────────────────────────────────────────────────────────────────────────────────────
export const RECORD_KINDS = [
  { value: "training", label: "Training" }, { value: "assignment", label: "Assignment" },
  { value: "attendance", label: "Attendance" }, { value: "other", label: "Other" },
];
export const RECORD_STATE: Record<string, { label: string; tone: "neutral" | "amber" | "green" | "red" }> = {
  open: { label: "To submit", tone: "neutral" }, submitted: { label: "Waiting for approval", tone: "amber" },
  approved: { label: "Approved", tone: "green" }, rejected: { label: "Not approved", tone: "red" },
};
export type ApprenticeRecord = { id: string; apprenticeship_id: string; kind: string; title: string; detail: string | null; held_on: string | null; due_on: string | null; state: string; proof_url: string | null; proof_path: string | null; note: string | null; submitted_at: string | null; review_reason: string | null; reviewed_at: string | null; created_at: string };

/** Only approved records count. Overall and per kind. */
export function recordProgress(rows: Pick<ApprenticeRecord, "kind" | "state">[]) {
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
  const approved = rows.filter((r) => r.state === "approved").length;
  const byKind = RECORD_KINDS.map((k) => {
    const of = rows.filter((r) => r.kind === k.value);
    const ok = of.filter((r) => r.state === "approved").length;
    return { ...k, approved: ok, total: of.length, percent: pct(ok, of.length) };
  }).filter((k) => k.total > 0);
  return { approved, waiting: rows.filter((r) => r.state === "submitted").length, total: rows.length, percent: pct(approved, rows.length), byKind };
}

/** A storage key for an uploaded proof: PPL-0000/<time>-<clean name>, at most 120 characters after the folder. */
export function proofKey(personId: string, fileName: string, now = Date.now()): string {
  const clean = fileName.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-80) || "proof";
  return `${personId}/${now}-${clean}`;
}

// ── Monthly KPIs ────────────────────────────────────────────────────────────────────────────────────────────────────
export const KPI_STATUS = [
  { value: "planned", label: "Planned" }, { value: "met", label: "Met" }, { value: "partly_met", label: "Partly met" },
  { value: "missed", label: "Missed" }, { value: "dropped", label: "Dropped" },
];
// The guide shown to managers when they plan next month's KPIs (from People's monthly KPI planning proposal).
export const KPI_GUIDE = [
  "Set KPIs at the end of each month for the month ahead, for everyone in your division.",
  "Two to four KPIs per person. Each one is measurable (a number, a date or a clear done/not done) and fits their role.",
  "Write how it is measured and where the evidence lives, for example \"count in Recruitment\" or \"Drive folder link\".",
  "Agree them with the person. They record the actual at the end of the month; you close each one as met, partly met or missed.",
];

// ── Recruitment requests ────────────────────────────────────────────────────────────────────────────────────────────
export const RR_TYPES = [
  { value: "new_position", label: "New position" }, { value: "replacement", label: "Replacement hire" },
  { value: "additional", label: "Additional team members" }, { value: "other", label: "Other workforce need" },
];
export const RR_STATUS: Record<string, { label: string; tone: "neutral" | "amber" | "green" | "red" | "violet" }> = {
  submitted: { label: "Submitted", tone: "neutral" }, in_review: { label: "In review", tone: "amber" }, approved: { label: "Approved", tone: "green" },
  declined: { label: "Declined", tone: "red" }, recruiting: { label: "Recruiting", tone: "violet" }, filled: { label: "Filled", tone: "green" }, cancelled: { label: "Cancelled", tone: "neutral" },
};
