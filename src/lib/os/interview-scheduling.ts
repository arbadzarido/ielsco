// Group-interview scheduling for Associate recruitment (phase 2). Pure functions: the OS page proposes a schedule
// from the slots managers added and the slots applicants ticked; a person reviews it before anything is published.
//
// Rules (founder brief, 4 Dec 2026):
//   1. Prefer the slots that the most still-unplaced candidates can attend.
//   2. Only slots a manager added (so the manager is available) and that aren't cancelled.
//   3. Never more candidates in a slot than its maximum group size.
//   4. Groups are per division (a slot belongs to one division; candidates are allocated to one).
//   5. One interview per candidate, and one interviewer is never put in two overlapping slots.
//   7. Never more than 6 candidates in a group (founder rule, 6 Dec), whatever a slot says; same-role candidates are
//      kept together where possible.
//   6. Candidates with no common slot (or who submitted nothing) are flagged for an alternative arrangement, never
//      dropped or rejected.

export type SchedSlot = {
  id: string; division_id: string; starts_at: string; duration_minutes: number; max_candidates: number;
  manager_person_id: string; status: "open" | "proposed" | "confirmed" | "cancelled";
  // Tied to one role (optional): only candidates allocated to that role can be placed in it.
  role_key?: string | null;
};
export type SchedCandidate = {
  id: string; division_id: string | null; votes: string[];
  role?: string | null;
  // Already in a confirmed slot: kept where they are and counted against that slot's capacity.
  confirmed_slot_id?: string | null;
};
export type Proposal = {
  assignments: Record<string, string>;          // candidate id → slot id (new proposals only)
  kept: Record<string, string>;                 // candidate id → confirmed slot id (unchanged)
  unplaced: { id: string; reason: "no_availability" | "no_common_slot" | "no_division" }[];
  slotLoad: Record<string, number>;             // slot id → candidates (kept + proposed)
};

export const MAX_GROUP = 6;
export const SESSION_MINUTES = 45;
const end = (s: SchedSlot) => Date.parse(s.starts_at) + s.duration_minutes * 60_000;
export const overlaps = (a: SchedSlot, b: SchedSlot) => Date.parse(a.starts_at) < end(b) && Date.parse(b.starts_at) < end(a);

export function proposeSchedule(slots: SchedSlot[], candidates: SchedCandidate[]): Proposal {
  const usable = slots.filter((s) => s.status !== "cancelled");
  const byId = new Map(usable.map((s) => [s.id, s]));
  const load: Record<string, number> = Object.fromEntries(usable.map((s) => [s.id, 0]));
  const kept: Record<string, string> = {};
  const assignments: Record<string, string> = {};
  const unplaced: Proposal["unplaced"] = [];
  // Slots that will run (confirmed already, or chosen now): used to stop one interviewer being double-booked.
  const running: SchedSlot[] = [];

  for (const c of candidates) {
    const s = c.confirmed_slot_id ? byId.get(c.confirmed_slot_id) : undefined;
    if (s && s.status === "confirmed") { kept[c.id] = s.id; load[s.id] += 1; if (!running.includes(s)) running.push(s); }
  }
  for (const s of usable) if (s.status === "confirmed" && !running.includes(s)) running.push(s);

  let pool = candidates.filter((c) => !kept[c.id]);
  for (const c of pool) {
    if (!c.division_id) unplaced.push({ id: c.id, reason: "no_division" });
    else if (!c.votes.some((v) => { const s = byId.get(v); return !!s && s.division_id === c.division_id && (!s.role_key || s.role_key === c.role); })) unplaced.push({ id: c.id, reason: "no_availability" });
  }
  const skip = new Set(unplaced.map((u) => u.id));
  pool = pool.filter((c) => !skip.has(c.id));
  const fits = (c: SchedCandidate, s: SchedSlot) => s.division_id === c.division_id && (!s.role_key || s.role_key === c.role);
  const options = (c: SchedCandidate) => c.votes.filter((v) => { const s = byId.get(v); return !!s && fits(c, s); });
  const cap = (s: SchedSlot) => Math.min(s.max_candidates, MAX_GROUP);

  for (;;) {
    const blocked = (s: SchedSlot) => !running.includes(s) && running.some((r) => r.manager_person_id === s.manager_person_id && overlaps(r, s));
    let best: SchedSlot | null = null, bestN = 0;
    for (const s of usable) {
      if (load[s.id] >= cap(s) || blocked(s)) continue;
      const n = pool.filter((c) => options(c).includes(s.id)).length;
      if (n > bestN || (n === bestN && n > 0 && best && Date.parse(s.starts_at) < Date.parse(best.starts_at))) { best = s; bestN = n; }
    }
    if (!best || bestN === 0) break;
    // Fill it: candidates of the role most of its voters share first (same-role groups), then hardest-to-place first
    // (fewest options), then by id for a stable result.
    const voters = pool.filter((c) => options(c).includes(best!.id));
    const roleCount = new Map<string, number>();
    for (const c of voters) roleCount.set(c.role ?? "", (roleCount.get(c.role ?? "") ?? 0) + 1);
    const lead = [...roleCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? "";
    const takers = voters
      .sort((a, b) => Number((a.role ?? "") !== lead) - Number((b.role ?? "") !== lead) || options(a).length - options(b).length || a.id.localeCompare(b.id))
      .slice(0, cap(best) - load[best.id]);
    for (const c of takers) { assignments[c.id] = best.id; load[best.id] += 1; }
    if (!running.includes(best)) running.push(best);
    const placed = new Set(takers.map((t) => t.id));
    pool = pool.filter((c) => !placed.has(c.id));
  }
  for (const c of pool) unplaced.push({ id: c.id, reason: "no_common_slot" });
  return { assignments, kept, unplaced, slotLoad: load };
}

export const UNPLACED_LABEL: Record<Proposal["unplaced"][number]["reason"], string> = {
  no_availability: "Hasn't chosen any slot yet",
  no_common_slot: "No slot left that fits: arrange an individual or video interview",
  no_division: "No division allocated",
};

// Interview evaluation (managers). Words, not scores, like screening; nothing is totalled or ranked.
export const INTERVIEW_CRITERIA: { key: string; label: string; hint: string }[] = [
  { key: "motivation_alignment", label: "Motivation and alignment", hint: "With IELSco's vision" },
  { key: "division_understanding", label: "Understanding of the division", hint: "What the work involves" },
  { key: "communication", label: "Communication", hint: "Clear, respectful, listens" },
  { key: "skills_potential", label: "Relevant skills and potential", hint: "Potential counts more than experience" },
  { key: "ownership", label: "Ownership and accountability", hint: "Follows through" },
  { key: "collaboration", label: "Collaboration and teamwork", hint: "Works well with others" },
  { key: "learning_mindset", label: "Learning mindset", hint: "Open to feedback and new things" },
  { key: "commitment", label: "Availability and commitment", hint: "10–12 hours a week is realistic" },
];
export const INTERVIEW_RECOMMENDATIONS: { value: string; label: string }[] = [
  { value: "advance", label: "Recommend" }, { value: "hold", label: "Maybe / discuss" }, { value: "decline", label: "Don't recommend" },
];

export const PHASE1_LABEL: Record<string, string> = {
  unknown: "No reply yet", confirmed: "Confirmed", cannot_attend: "Can't attend", attended: "Attended", absent: "Didn't attend",
};
export const WHATSAPP_LABEL: Record<string, string> = { unknown: "Not verified", joined: "Joined", not_joined: "Not joined" };
export const INTERVIEW_STATUS_LABEL: Record<string, string> = {
  none: "Not scheduled", proposed: "Proposed", confirmed: "Scheduled", completed: "Completed", missed: "Missed",
};

// The candidate's place in the revised lifecycle, derived from the stored stage and interview fields (no extra
// stage per step, so earlier history stays valid). Missing the Founder Introduction never changes the stage.
export function lifecycleStep(c: { stage: string | null; availability_submitted_at?: string | null; interview_status?: string | null } & FormatFields): string {
  const s = c.stage ?? "new";
  if (s === "withdrawn") return "Withdrawn";
  if (s === "accepted") return "Selected";
  if (s === "rejected") return "Not selected";
  if (s === "final_evaluation") return "Final review";
  if (s !== "interview") return s === "new" ? "Application received" : "Screening";
  if (c.interview_status === "completed") return "Interview completed";
  if (formatOf(c) === "video") return c.video_submitted_at ? "Video submitted" : "Video interview";
  if (c.interview_status === "confirmed") return "Interview scheduled";
  if (c.availability_submitted_at) return "Interview availability";
  return "Shortlisted";
}

// Two equal interview formats (8 Dec 2026): the candidate's choice, stored in interview_format ('group' | 'video');
// a video interview People arranged earlier (interview_kind = 'video') counts as video.
export type FormatFields = {
  interview_format?: string | null; interview_kind?: string | null; video_case_revealed_at?: string | null;
  video_submitted_at?: string | null; video_review_started_at?: string | null;
};
export const formatOf = (c: FormatFields): "group" | "video" | null =>
  c.interview_format === "group" || c.interview_format === "video" ? c.interview_format : c.interview_kind === "video" ? "video" : null;
export const FORMAT_LABEL: Record<string, string> = { group: "Group interview", video: "Video interview", none: "Not chosen yet" };

// Video submission status (the dashboard adds "Upload failed" on the applicant's side).
export const VIDEO_STATUS_LABEL: Record<string, string> = {
  not_started: "Not started", format_selected: "Format selected", in_progress: "In progress", submitted: "Submitted",
  under_review: "Under review", reviewed: "Reviewed",
};
export function videoStatus(c: FormatFields, reviewed = false): keyof typeof VIDEO_STATUS_LABEL {
  if (formatOf(c) !== "video") return "not_started";
  if (c.video_submitted_at) return reviewed ? "reviewed" : c.video_review_started_at ? "under_review" : "submitted";
  if (c.video_case_revealed_at) return "in_progress";
  return "format_selected";
}

// Sessions a division needs at the maximum group size (a planning figure for managers).
export const sessionsNeeded = (candidates: number) => Math.ceil(candidates / MAX_GROUP);

// Case cards: inside one session every candidate of the same role gets a different variant (A, B, C…).
export function caseIndices(slotOf: Record<string, string>, roleOf: (id: string) => string | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  const groups = new Map<string, string[]>();
  for (const [cid, sid] of Object.entries(slotOf)) {
    const k = `${sid}|${roleOf(cid) ?? ""}`;
    groups.set(k, [...(groups.get(k) ?? []), cid]);
  }
  for (const ids of groups.values()) ids.sort().forEach((cid, i) => { out[cid] = i; });
  return out;
}
