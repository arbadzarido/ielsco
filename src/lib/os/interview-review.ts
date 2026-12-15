// Interview review: one status model for the Company OS review workspace, the candidate page and the decision board.
// Everything is derived from the same rows the applicant dashboard uses (os_recruitment_candidates, evaluations), so
// there is no second copy of any status. Pure functions: tested in tests/interview-review.test.mjs.
import { RUBRIC, weightedScore } from "./interview-bank.ts";

export type ReviewCand = {
  application_id: string; stage: string; assigned_division_id: string | null; assigned_role: string | null;
  interview_format: string | null; interview_kind: string | null; interview_status: string | null; interview_slot_id: string | null;
  video_submitted_at: string | null; video_review_started_at: string | null; video_url?: string | null;
  reviewer_person_id?: string | null; final_decision?: string | null; final_approved_at?: string | null; results_published_at?: string | null;
};
export type ReviewEval = {
  id?: string; application_id: string; author_person_id: string; kind: string; status?: string | null; ratings: Record<string, string>;
  recommendation: string | null; strengths?: string | null; concerns?: string | null; summary?: string | null; submitted_at?: string | null; updated_at?: string;
  disrupted?: boolean | null; interview_feedback?: string | null;
};

export type Format = "group" | "video";
// The format the candidate is assessed in: video (chosen or arranged as an alternative), otherwise a live group/individual interview.
export function reviewFormat(c: Pick<ReviewCand, "interview_format" | "interview_kind">): Format | null {
  if (c.interview_format === "video" || c.interview_kind === "video") return "video";
  if (c.interview_format === "group" || c.interview_kind === "group" || c.interview_kind === "individual") return "group";
  return null;
}

export const isInterviewEval = (e: ReviewEval) => e.kind === "interview";
const isSubmitted = (e: ReviewEval) => isInterviewEval(e) && (e.status ?? "submitted") === "submitted";
// Submitted reviews with scores. A "disrupted" report (the candidate had no fair chance to answer) isn't a review.
export const submittedEvals = (evals: ReviewEval[], app: string) => evals.filter((e) => e.application_id === app && isSubmitted(e) && !e.disrupted);
export const disruptedReports = (evals: ReviewEval[], app: string) => evals.filter((e) => e.application_id === app && isSubmitted(e) && !!e.disrupted);

// Submission / interview status, as the review table shows it.
export type SubmissionStatus = "not_submitted" | "submitted" | "under_review" | "reviewed" | "not_scheduled" | "scheduled" | "confirmed" | "interviewed" | "missed";
export const SUBMISSION_LABEL: Record<SubmissionStatus, string> = {
  not_submitted: "Not submitted", submitted: "Submitted", under_review: "Under review", reviewed: "Reviewed",
  not_scheduled: "Not scheduled", scheduled: "Proposed", confirmed: "Confirmed", interviewed: "Interviewed", missed: "Missed",
};
export function submissionStatus(c: ReviewCand, evals: ReviewEval[]): SubmissionStatus {
  const reviewed = submittedEvals(evals, c.application_id).length > 0;
  if (reviewFormat(c) === "video") {
    if (!c.video_submitted_at) return "not_submitted";
    return reviewed ? "reviewed" : c.video_review_started_at ? "under_review" : "submitted";
  }
  if (reviewed || c.interview_status === "completed") return "interviewed";
  if (c.interview_status === "missed") return "missed";
  if (c.interview_status === "confirmed") return "confirmed";
  if (c.interview_slot_id || c.interview_status === "proposed") return "scheduled";
  return "not_scheduled";
}

// Assessment status for the viewer: completed when any reviewer has submitted; in progress when the viewer has a draft
// (drafts are private to their author) or a video is being watched.
export type AssessmentStatus = "not_started" | "in_progress" | "completed" | "alternative_needed";
export const ASSESSMENT_LABEL: Record<AssessmentStatus, string> = { not_started: "Not started", in_progress: "In progress", completed: "Completed", alternative_needed: "Alternative assessment needed" };
export function assessmentStatus(c: ReviewCand, evals: ReviewEval[], myId: string): AssessmentStatus {
  if (submittedEvals(evals, c.application_id).length) return "completed";
  if (disruptedReports(evals, c.application_id).length) return "alternative_needed";
  const draft = evals.some((e) => e.application_id === c.application_id && isInterviewEval(e) && e.author_person_id === myId && e.status === "draft");
  return draft || (reviewFormat(c) === "video" && c.video_review_started_at) ? "in_progress" : "not_started";
}

// Consolidated view of all submitted reviews of one candidate.
export type Consolidated = { reviews: number; score: number | null; perCriterion: Record<string, number | null>; recommendation: string | null; split: boolean; recommendations: string[] };
const REC_ORDER = ["strongly_recommended", "recommended", "further_consideration", "not_recommended"];
export function consolidate(evals: ReviewEval[], app: string): Consolidated {
  const subs = submittedEvals(evals, app);
  const scores = subs.map((e) => weightedScore(e.ratings)).filter((x): x is number => x != null);
  const perCriterion: Record<string, number | null> = {};
  for (const c of RUBRIC) {
    const v = subs.map((e) => Number(e.ratings[c.key])).filter((x) => x >= 1 && x <= 5);
    perCriterion[c.key] = v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100 : null;
  }
  const recs = subs.map((e) => e.recommendation).filter((r): r is string => !!r && REC_ORDER.includes(r));
  // The most common recommendation; on a tie, the more cautious one (later in the order), so a split is never rounded up.
  let recommendation: string | null = null;
  if (recs.length) {
    const count = (r: string) => recs.filter((x) => x === r).length;
    recommendation = [...REC_ORDER].reverse().reduce((best, r) => (count(r) > (best ? count(best) : 0) ? r : best), null as string | null);
  }
  return {
    reviews: subs.length,
    score: scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100 : null,
    perCriterion, recommendation, split: new Set(recs).size > 1, recommendations: recs,
  };
}

// Role capacity: targets against the pipeline. "Recommended" = consolidated Strong Yes / Yes; "Selected" = final
// decision Advance; "Remaining" = target maximum minus selected (never below zero).
export type CapacityRow = {
  role_key: string; division_id: string; target_min: number; target_max: number; note?: string | null;
  shortlisted: number; assessed: number; recommended: number; selected: number; waitlisted: number; remaining: number;
  flag: "below_min" | "over_max" | "ok" | "open";
};
export function capacityRows(caps: { role_key: string; division_id: string; target_min: number; target_max: number; note?: string | null }[], cands: ReviewCand[], evals: ReviewEval[]): CapacityRow[] {
  const live = cands.filter((c) => !["withdrawn", "rejected"].includes(c.stage) || c.final_decision);
  return caps.map((cap) => {
    const inRole = live.filter((c) => c.assigned_role === cap.role_key);
    const cons = inRole.map((c) => consolidate(evals, c.application_id));
    const selected = inRole.filter((c) => c.final_decision === "advance").length;
    const waitlisted = inRole.filter((c) => c.final_decision === "waitlist").length;
    const recommended = cons.filter((x) => x.recommendation === "strongly_recommended" || x.recommendation === "recommended").length;
    const assessed = cons.filter((x) => x.reviews > 0).length;
    const decidedAll = inRole.length > 0 && inRole.every((c) => c.final_decision);
    const flag = selected > cap.target_max ? "over_max" : (decidedAll || assessed === inRole.length) && selected < cap.target_min ? "below_min" : selected >= cap.target_min ? "ok" : "open";
    return { ...cap, shortlisted: inRole.length, assessed, recommended, selected, waitlisted, remaining: Math.max(cap.target_max - selected, 0), flag };
  });
}
export const CAPACITY_FLAG_LABEL: Record<CapacityRow["flag"], string> = {
  below_min: "Gap: fewer suitable candidates than the minimum", over_max: "Over the target maximum", ok: "Within target", open: "Still assessing",
};

// Who reviews: the named reviewer, else the interviewer of their slot, else the division's managers.
export function reviewerIds(c: ReviewCand, slotManager: (slotId: string | null) => string | null, divisionManagers: (division: string | null) => string[]): string[] {
  if (c.reviewer_person_id) return [c.reviewer_person_id];
  const m = reviewFormat(c) === "group" ? slotManager(c.interview_slot_id) : null;
  return m ? [m] : divisionManagers(c.assigned_division_id);
}

// The end-to-end step a candidate is at, for People/HR and the founder.
export function pipelineStep(c: ReviewCand, evals: ReviewEval[]): string {
  if (c.results_published_at) return c.final_decision === "advance" ? "Selected · apprenticeship" : c.final_decision === "waitlist" ? "Waitlisted" : "Not selected";
  if (c.final_decision && c.final_approved_at) return "Approved · results not published";
  if (c.final_decision) return "Decision recorded · awaiting founder approval";
  if (submittedEvals(evals, c.application_id).length) return "Recommendation in · People/HR review";
  const s = submissionStatus(c, evals);
  if (reviewFormat(c) === "video") return s === "not_submitted" ? "Video submission pending" : "Assessment in progress";
  if (s === "interviewed") return "Assessment in progress";
  if (s === "scheduled" || s === "confirmed") return "Interview scheduled";
  return reviewFormat(c) ? "Interview format selected" : "Shortlisted";
}

// A final stage set straight from the stage menu skips the assessment or the approval, and applicants see the stage at
// once. Flag it for People/HR; nothing is reversed automatically.
export type StageConcern = "no_evaluation" | "not_approved";
export function stageConcern(c: ReviewCand, evals: ReviewEval[]): StageConcern | null {
  if (!["accepted", "waitlisted", "rejected"].includes(c.stage) || !reviewFormat(c) || c.results_published_at) return null;
  return submittedEvals(evals, c.application_id).length ? "not_approved" : "no_evaluation";
}
