// Quality control: the words and rules the review screens share. Pure (imported by tests with the .ts extension).
// The database (os_task_request_review, os_task_review_decide) checks everything again.

export type ReviewMode = "any" | "all" | "decider";
export const REVIEW_MODES: { value: ReviewMode; label: string }[] = [
  { value: "any", label: "Any one of them can decide" },
  { value: "all", label: "Everyone must give input" },
  { value: "decider", label: "One person decides" },
];
export const modeLabel = (m: string) => REVIEW_MODES.find((x) => x.value === m)?.label ?? m;

export const QUESTION_EXAMPLES = [
  "Does this content brief follow the approved marketing direction?",
  "Is this partnership research enough before I start outreach?",
  "The task and the project document disagree: which one should I follow?",
  "Does this deliverable meet the project's requirements, or is something missing?",
];

const VAGUE = /^\s*(please|pls|plz|tolong|mohon)?\s*(review|check|cek|approve|approval|look|see|done|finished|selesai|ready|need approval|needs approval|ready for review|for review|review please|please check)(\s+(this|it|ini|please|pls|thanks|thank you|now|asap|again|my work|the task|this task|for me))*\s*$/;
/** Why a question isn't specific enough to send, or null when it is fine. Mirrors os_private.qc_question_ok. */
export function questionProblem(q: string): string | null {
  const s = q.trim();
  if (!s) return "Ask the reviewer a question.";
  const plain = s.replace(/[!-/:-@[-`{-~]+/g, " ").trim().toLowerCase();
  if (VAGUE.test(plain) || s.length < 15 || s.split(/\s+/).length < 4) return "Be specific: what should the reviewer check or decide?";
  return null;
}

export interface SourceRef { type: string; id: string }
export type Decision = "accept" | "revise" | "clarify" | "escalate" | "cancel";
export interface ReviewRequest {
  id: number; task_id: string; round: number; request_kind: string; submitter_person_id: string; submitted_at: string; question: string | null;
  completed_summary: string | null; context: string | null; note: string | null; reviewers: string[]; review_mode: string; decider_person_id: string | null;
  due_at: string | null; status: string; reviewer_person_id: string | null; reviewed_at: string | null; closed_at: string | null; review_comment: string | null;
  close_reason: string | null; escalation_level: number; source_refs: SourceRef[];
}
export const REQUEST_COLUMNS = "id, task_id, round, request_kind, submitter_person_id, submitted_at, question, completed_summary, context, note, reviewers, review_mode, decider_person_id, due_at, status, reviewer_person_id, reviewed_at, closed_at, review_comment, close_reason, escalation_level, source_refs";
export interface ReviewEvent {
  id: number; task_id: string; submission_id: number | null; at: string; actor_person_id: string | null; action: string; next_person_id: string | null;
  comment: string | null; meta: Record<string, unknown>; source_refs: SourceRef[];
}
export const EVENT_COLUMNS = "id, task_id, submission_id, at, actor_person_id, action, next_person_id, comment, meta, source_refs";

export const REQUEST_STATUS: Record<string, { label: string; tone: "violet" | "green" | "amber" | "neutral" | "blue" }> = {
  submitted: { label: "Waiting for review", tone: "violet" }, approved: { label: "Accepted", tone: "green" },
  revision_requested: { label: "Revision requested", tone: "amber" }, answered: { label: "Answered", tone: "blue" },
  cancelled: { label: "Cancelled", tone: "neutral" }, superseded: { label: "Replaced", tone: "neutral" },
};

/** One line of the audit trail, in words. `name` turns a person id into a name. */
export function eventText(e: Pick<ReviewEvent, "action" | "meta" | "next_person_id">, name: (id: string) => string): string {
  const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => name(String(x))).join(", ") : "");
  switch (e.action) {
    case "started": return "started the work";
    case "submitted": return "submitted the work";
    case "completed": return e.meta?.path === "direct" ? "marked it Done directly, without a review" : "completed it";
    case "reopened": return `reopened it${e.meta?.to_status ? ` (now ${String(e.meta.to_status)})` : ""}`;
    case "qc_requested": return list(e.meta?.reviewers) ? `asked ${list(e.meta?.reviewers)} for a review` : "asked for a review";
    case "clarified": return e.meta?.keep_open ? "answered; the review stays open" : "answered and handed the task back";
    case "input": return `gave input: ${e.meta?.stance === "revise" ? "needs changes" : "accepts"}`;
    case "revision_requested": return "requested a revision";
    case "approved": return "accepted it after review";
    case "escalated": return `passed the review to ${list(e.meta?.reviewers) || (e.next_person_id ? name(e.next_person_id) : "someone else")}`;
    case "cancelled": return "closed the review without a decision";
    default: return e.action.replace(/_/g, " ");
  }
}

/** What each tagged reviewer has said on the open request since it last changed hands. */
export function reviewerInput(r: Pick<ReviewRequest, "id" | "reviewers">, events: Pick<ReviewEvent, "id" | "submission_id" | "actor_person_id" | "action" | "meta" | "comment" | "at">[]) {
  const mine = events.filter((e) => e.submission_id === r.id);
  const since = Math.max(0, ...mine.filter((e) => e.action === "escalated").map((e) => e.id));
  return r.reviewers.map((person) => {
    const last = mine.filter((e) => e.actor_person_id === person && e.id > since && ["input", "clarified"].includes(e.action)).sort((a, b) => b.id - a.id)[0];
    const label = !last ? "No response yet" : last.action === "clarified" ? "Answered" : last.meta?.stance === "revise" ? "Needs changes" : "Accepts";
    return { person, label, responded: !!last, comment: last?.comment ?? null, at: last?.at ?? null };
  });
}

export const isOverdue = (r: Pick<ReviewRequest, "status" | "due_at">, now = Date.now()) => r.status === "submitted" && !!r.due_at && Date.parse(r.due_at) < now;

export interface SourceRow {
  kind: string; id: string; title: string; status: string | null; tier: number; tier_label: string; detail: string | null; url: string | null;
  version: string | null; approved_at: string | null; updated_at: string | null; flag: string | null; conflict: string | null; linked: boolean;
}
export const sourceHref = (s: { type?: string; kind?: string; id: string }) => {
  const k = s.kind ?? s.type;
  return k === "document" ? `/os/documents/${s.id}` : k === "project" ? `/os/projects/${s.id}` : k === "task" ? `/os/tasks/${s.id}` : k === "milestone" ? `/os/timeline/${s.id}` : null;
};
export const TIER_TONE: Record<number, "green" | "blue" | "teal" | "neutral" | "amber" | "red"> = { 1: "green", 2: "green", 3: "teal", 4: "blue", 5: "amber", 6: "neutral", 7: "red" };

export interface QcMetrics {
  direct_done: number; review_done: number; done_unknown: number; requested: number; requested_qc: number; accepted: number; revised: number; answered: number;
  cancelled: number; first_pass_accepted: number; escalated: number; avg_turnaround_hours: number | null; open: number; overdue: number; reopened: number;
  mandatory_done: number; mandatory_open: number;
  pending_by_reviewer: { person_id: string; name: string | null; n: number; overdue: number; oldest: string }[];
  by_division: { division_id: string; name: string; requests: number; revised: number; pending: number; overdue: number; avg_hours: number | null }[];
}
/** Share of decided reviews, or null when nothing was decided (never a made-up 0 %). */
export const rate = (part: number, accepted: number, revised: number) => (accepted + revised ? Math.round((part / (accepted + revised)) * 100) : null);
export const hours = (h: number | null) => (h == null ? "—" : h < 48 ? `${Math.round(h)} h` : `${(h / 24).toFixed(1)} days`);

/** Messages raised by our own functions are written for people; anything that leaks SQL is not shown. */
export function reviewError(message: string): string {
  if (/row-level security|permission denied|violates|syntax|does not exist|schema cache/i.test(message)) return "That didn't work. Reload the page and try again.";
  if (/Failed to fetch|NetworkError/i.test(message)) return "Couldn't reach the server. Check your connection and try again.";
  return message;
}
