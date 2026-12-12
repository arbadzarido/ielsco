import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewFormat, submissionStatus, assessmentStatus, consolidate, capacityRows, pipelineStep, reviewerIds } from "../src/lib/os/interview-review.ts";
import { RUBRIC, RECOMMENDATIONS_V2, FINAL_DECISIONS, weightedScore } from "../src/lib/os/interview-bank.ts";

const base = { application_id: "a", stage: "interview", assigned_division_id: "DIV-03", assigned_role: "kol_ugc", interview_format: null, interview_kind: null,
  interview_status: "none", interview_slot_id: null, video_submitted_at: null, video_review_started_at: null };
const six = (v) => Object.fromEntries(RUBRIC.map((c) => [c.key, String(v)]));
const ev = (o) => ({ application_id: "a", author_person_id: "P1", kind: "interview", status: "submitted", ratings: six(4), recommendation: "recommended", ...o });

test("the rubric matches the review guide", () => {
  assert.deepEqual(RUBRIC.map((c) => [c.label, c.weight]), [
    ["Motivation & Organizational Alignment", 15], ["Communication & Clarity", 15], ["Role Understanding & Relevant Skills", 20],
    ["Study Case & Problem-Solving", 25], ["Ownership & Initiative", 15], ["Commitment & Availability", 10]]);
  assert.ok(RUBRIC.every((c) => c.assess.length >= 2));
  assert.deepEqual(RECOMMENDATIONS_V2.map((r) => r.label), ["Strong Yes", "Yes", "Hold / Waitlist", "No"]);
  assert.deepEqual(RECOMMENDATIONS_V2.filter((r) => r.justify).map((r) => r.short), ["Strong Yes", "Hold", "No"]);
  assert.deepEqual(FINAL_DECISIONS.map((d) => d.value), ["advance", "waitlist", "not_selected"]);
  // The worked example from the guide: 4,3,4,4,3,5 → (60+45+80+100+45+50)/100 = 3.8
  assert.equal(weightedScore({ motivation_alignment: "4", communication: "3", role_understanding: "4", problem_solving: "4", ownership: "3", commitment: "5" }), 3.8);
});

test("format: video wins, group/individual count as live", () => {
  assert.equal(reviewFormat({ interview_format: "video", interview_kind: null }), "video");
  assert.equal(reviewFormat({ interview_format: "group", interview_kind: "video" }), "video");
  assert.equal(reviewFormat({ interview_format: null, interview_kind: "individual" }), "group");
  assert.equal(reviewFormat({ interview_format: null, interview_kind: null }), null);
});

test("video submission status follows the shared source of truth", () => {
  const v = { ...base, interview_format: "video" };
  assert.equal(submissionStatus(v, []), "not_submitted");
  assert.equal(submissionStatus({ ...v, video_submitted_at: "t" }, []), "submitted");
  assert.equal(submissionStatus({ ...v, video_submitted_at: "t", video_review_started_at: "t" }, []), "under_review");
  assert.equal(submissionStatus({ ...v, video_submitted_at: "t", video_review_started_at: "t" }, [ev({ status: "draft" })]), "under_review", "a draft is not a review");
  assert.equal(submissionStatus({ ...v, video_submitted_at: "t" }, [ev({})]), "reviewed");
});

test("group interview status", () => {
  const g = { ...base, interview_format: "group" };
  assert.equal(submissionStatus(g, []), "not_scheduled");
  assert.equal(submissionStatus({ ...g, interview_slot_id: "s", interview_status: "proposed" }, []), "scheduled");
  assert.equal(submissionStatus({ ...g, interview_slot_id: "s", interview_status: "confirmed" }, []), "confirmed");
  assert.equal(submissionStatus({ ...g, interview_status: "missed" }, []), "missed");
  assert.equal(submissionStatus({ ...g, interview_status: "confirmed" }, [ev({})]), "interviewed");
});

test("assessment status: drafts are the author's, submitted counts for everyone", () => {
  const v = { ...base, interview_format: "video", video_submitted_at: "t" };
  assert.equal(assessmentStatus(v, [], "P1"), "not_started");
  assert.equal(assessmentStatus(v, [ev({ status: "draft" })], "P1"), "in_progress");
  assert.equal(assessmentStatus(v, [ev({ status: "draft" })], "P2"), "not_started");
  assert.equal(assessmentStatus({ ...v, video_review_started_at: "t" }, [], "P2"), "in_progress");
  assert.equal(assessmentStatus(v, [ev({})], "P2"), "completed");
  assert.equal(assessmentStatus(v, [ev({ kind: "screening" })], "P2"), "not_started", "screening doesn't count");
  assert.equal(assessmentStatus(v, [ev({ disrupted: true, ratings: {}, recommendation: null })], "P2"), "alternative_needed");
  assert.equal(submissionStatus(v, [ev({ disrupted: true })]), "submitted", "a disruption report is not a review");
});

test("consolidation keeps a split cautious", () => {
  const c = consolidate([ev({ author_person_id: "P1", ratings: six(5), recommendation: "strongly_recommended" }), ev({ author_person_id: "P2", ratings: six(3), recommendation: "further_consideration" }), ev({ author_person_id: "P3", status: "draft", recommendation: "not_recommended" })], "a");
  assert.equal(c.reviews, 2);
  assert.equal(c.score, 4);
  assert.equal(c.perCriterion.communication, 4);
  assert.equal(c.split, true);
  assert.equal(c.recommendation, "further_consideration");
  assert.equal(consolidate([], "a").recommendation, null);
});

test("capacity: targets are not quotas, gaps are flagged", () => {
  const caps = [{ role_key: "kol_ugc", division_id: "DIV-03", target_min: 2, target_max: 4 }, { role_key: "graphic_designer", division_id: "DIV-04", target_min: 5, target_max: 6 }];
  const cands = [
    { ...base, application_id: "a", final_decision: "advance" },
    { ...base, application_id: "b", final_decision: "not_selected" },
    { ...base, application_id: "c", assigned_role: "graphic_designer" },
  ];
  const evals = [ev({ application_id: "a" }), ev({ application_id: "b", recommendation: "not_recommended" })];
  const [k, g] = capacityRows(caps, cands, evals);
  assert.deepEqual([k.shortlisted, k.assessed, k.recommended, k.selected, k.remaining, k.flag], [2, 2, 1, 1, 3, "below_min"]);
  assert.deepEqual([g.shortlisted, g.assessed, g.selected, g.remaining, g.flag], [1, 0, 0, 6, "open"]);
  const over = capacityRows([{ ...caps[0], target_max: 0, target_min: 0 }], cands, evals)[0];
  assert.equal(over.flag, "over_max");
});

test("reviewer and pipeline step", () => {
  const g = { ...base, interview_format: "group", interview_slot_id: "s" };
  assert.deepEqual(reviewerIds(g, () => "M1", () => ["D1"]), ["M1"]);
  assert.deepEqual(reviewerIds({ ...g, reviewer_person_id: "R" }, () => "M1", () => ["D1"]), ["R"]);
  assert.deepEqual(reviewerIds({ ...base, interview_format: "video" }, () => "M1", () => ["D1", "D2"]), ["D1", "D2"]);
  assert.equal(pipelineStep({ ...base, interview_format: "video" }, []), "Video submission pending");
  assert.equal(pipelineStep({ ...base, interview_format: "video" }, [ev({})]), "Recommendation in · People/HR review");
  assert.equal(pipelineStep({ ...base, final_decision: "advance" }, []), "Decision recorded · awaiting founder approval");
  assert.equal(pipelineStep({ ...base, final_decision: "advance", final_approved_at: "t", results_published_at: "t" }, []), "Selected · apprenticeship");
});
