// Run: npm test. Group-interview scheduling (Associate recruitment phase 2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { proposeSchedule, lifecycleStep, overlaps, caseIndices, sessionsNeeded, MAX_GROUP, formatOf, videoStatus } from "../src/lib/os/interview-scheduling.ts";
import { readFileSync } from "node:fs";
import { ROLES, GENERAL_QUESTIONS, RUBRIC, RECOMMENDATIONS_V2, SESSION_PLAN, defaultRole, caseFor, weightedScore } from "../src/lib/os/interview-bank.ts";
import { RECRUITMENT, VIDEO_SECTIONS, VIDEO_ROLE_QUESTIONS, VIDEO_MAX_SECONDS, VIDEO_MAX_BYTES } from "../src/data/careers/recruitment.ts";

const slot = (id, div, start, max = 3, manager = "PPL-0007", status = "open", dur = 60) =>
  ({ id, division_id: div, starts_at: start, duration_minutes: dur, max_candidates: max, manager_person_id: manager, status });
const cand = (id, div, votes, confirmed_slot_id = null) => ({ id, division_id: div, votes, confirmed_slot_id });

test("the slot most candidates can attend is chosen first", () => {
  const p = proposeSchedule(
    [slot("a", "DIV-02", "2026-12-08T12:00:00Z"), slot("b", "DIV-02", "2026-12-09T12:00:00Z")],
    [cand("1", "DIV-02", ["a", "b"]), cand("2", "DIV-02", ["b"]), cand("3", "DIV-02", ["b"])],
  );
  assert.deepEqual(p.assignments, { 1: "b", 2: "b", 3: "b" });
  assert.equal(p.unplaced.length, 0);
});

test("never above the group size; the overflow goes to the next best slot", () => {
  const p = proposeSchedule(
    [slot("a", "DIV-02", "2026-12-08T12:00:00Z", 2), slot("b", "DIV-02", "2026-12-09T12:00:00Z", 2)],
    [cand("1", "DIV-02", ["a"]), cand("2", "DIV-02", ["a", "b"]), cand("3", "DIV-02", ["a", "b"])],
  );
  assert.equal(p.slotLoad.a, 2);
  assert.equal(Object.values(p.assignments).filter((s) => s === "a").length, 2);
  assert.equal(p.assignments["1"], "a", "the candidate with only one option keeps it");
  assert.equal(Object.keys(p.assignments).length, 3);
});

test("candidates only go into their own division's slots", () => {
  const p = proposeSchedule([slot("a", "DIV-03", "2026-12-08T12:00:00Z")], [cand("1", "DIV-02", ["a"])]);
  assert.deepEqual(p.assignments, {});
  assert.deepEqual(p.unplaced, [{ id: "1", reason: "no_availability" }]);
});

test("one interviewer is never booked into two overlapping slots", () => {
  const p = proposeSchedule(
    [slot("a", "DIV-02", "2026-12-08T12:00:00Z", 2, "M1"), slot("b", "DIV-04", "2026-12-08T12:30:00Z", 2, "M1"), slot("c", "DIV-04", "2026-12-08T14:00:00Z", 2, "M1")],
    [cand("1", "DIV-02", ["a"]), cand("2", "DIV-02", ["a"]), cand("3", "DIV-04", ["b", "c"]), cand("4", "DIV-04", ["b"])],
  );
  assert.equal(p.assignments["1"], "a");
  assert.ok(!Object.values(p.assignments).includes("b"), "b overlaps a for the same manager");
  assert.equal(p.assignments["3"], "c");
  assert.deepEqual(p.unplaced, [{ id: "4", reason: "no_common_slot" }]);
});

test("no submission and no division are flagged, never dropped; cancelled slots are ignored", () => {
  const p = proposeSchedule([slot("a", "DIV-02", "2026-12-08T12:00:00Z", 3, "M1", "cancelled")],
    [cand("1", "DIV-02", []), cand("2", null, ["a"]), cand("3", "DIV-02", ["a"])]);
  assert.deepEqual(p.unplaced.map((u) => u.reason).sort(), ["no_availability", "no_availability", "no_division"]);
});

test("confirmed candidates stay where they are and count towards capacity", () => {
  const p = proposeSchedule([slot("a", "DIV-02", "2026-12-08T12:00:00Z", 2, "M1", "confirmed")],
    [cand("1", "DIV-02", ["a"], "a"), cand("2", "DIV-02", ["a"]), cand("3", "DIV-02", ["a"])]);
  assert.deepEqual(p.kept, { 1: "a" });
  assert.equal(Object.keys(p.assignments).length, 1);
  assert.equal(p.unplaced.length, 1);
});

test("overlap helper", () => {
  assert.ok(overlaps(slot("a", "D", "2026-12-08T12:00:00Z"), slot("b", "D", "2026-12-08T12:59:00Z")));
  assert.ok(!overlaps(slot("a", "D", "2026-12-08T12:00:00Z"), slot("b", "D", "2026-12-08T13:00:00Z")));
});

test("lifecycle: missing the founder session never moves a candidate out", () => {
  assert.equal(lifecycleStep({ stage: "interview" }), "Shortlisted");
  assert.equal(lifecycleStep({ stage: "interview", availability_submitted_at: "x" }), "Interview availability");
  assert.equal(lifecycleStep({ stage: "interview", interview_status: "confirmed" }), "Interview scheduled");
  assert.equal(lifecycleStep({ stage: "withdrawn" }), "Withdrawn");
  assert.equal(lifecycleStep({ stage: "rejected" }), "Not selected");
});

test("one authoritative timeline with the founder's fixed milestones", () => {
  const t = RECRUITMENT.timeline.map(([d, title]) => `${d}|${title}`).join("\n");
  assert.match(t, /Sat 5 Dec, 13:00 WIB\|Founder Introduction & Alignment Session/);
  assert.match(t, /9 – 12 Dec\|Group interviews/);
  assert.match(t, /Until Wed 9 Dec, 12:00 WIB\|Choose your interview format/);
  assert.match(t, /Until Mon 14 Dec, 23:59 WIB\|Video interviews due/);
  assert.match(t, /Wed 16 Dec\|Results/);
  assert.doesNotMatch(t, /1 – 4 Dec/);
  assert.equal(RECRUITMENT.phase1.startsAt, "2026-12-05T13:00:00+07:00");
});

test("never more than six in a group, even if a slot allows more", () => {
  const cands = Array.from({ length: 9 }, (_, i) => ({ id: `c${i}`, division_id: "DIV-02", votes: ["a"], role: "project_manager" }));
  const p = proposeSchedule([slot("a", "DIV-02", "2026-12-09T12:00:00Z", 20)], cands);
  assert.equal(Object.keys(p.assignments).length, MAX_GROUP);
  assert.equal(p.unplaced.length, 3);
  assert.equal(sessionsNeeded(19), 4);
  assert.equal(sessionsNeeded(6), 1);
});

test("same-role candidates are grouped together; role-tied slots only take that role", () => {
  const s1 = { ...slot("a", "DIV-06", "2026-12-09T12:00:00Z", 3), role_key: null };
  const s2 = { ...slot("b", "DIV-06", "2026-12-10T12:00:00Z", 3), role_key: "media_partnerships" };
  const c = (id, role, votes) => ({ id, division_id: "DIV-06", votes, role });
  const p = proposeSchedule([s1, s2], [c("1", "academic_partnerships", ["a"]), c("2", "academic_partnerships", ["a"]), c("3", "media_partnerships", ["a", "b"]), c("4", "media_partnerships", ["a", "b"]), c("5", "academic_partnerships", ["a", "b"])]);
  assert.equal(p.assignments["3"], "b"); assert.equal(p.assignments["4"], "b");
  assert.notEqual(p.assignments["5"], "b", "an academic candidate can't take a media-only slot");
  assert.equal(p.assignments["1"], "a"); assert.equal(p.assignments["2"], "a");
});

test("case cards are unique within a session for the same role", () => {
  const idx = caseIndices({ x: "a", y: "a", z: "a", w: "b" }, (id) => (id === "z" ? "content_writer" : "project_manager"));
  assert.notEqual(idx.x, idx.y);
  assert.equal(idx.z, 0); assert.equal(idx.w, 0);
});

test("every active role has a full question bank and six distinct cases", () => {
  assert.equal(ROLES.length, 12);
  for (const r of ROLES) {
    assert.ok(r.questions.length + GENERAL_QUESTIONS.length >= 5 && r.questions.length + GENERAL_QUESTIONS.length <= 12, r.key);
    assert.ok(r.questions.some((q) => q.area === "Role") && r.questions.some((q) => q.area === "Commitment"), r.key);
    assert.ok(r.cases.length >= MAX_GROUP && new Set(r.cases).size === r.cases.length, r.key);
  }
  assert.deepEqual(new Set(ROLES.map((r) => r.division)), new Set(["DIV-02", "DIV-03", "DIV-04", "DIV-05", "DIV-06", "DIV-10"]));
});

test("rubric weights total 100 and the weighted score needs all six", () => {
  assert.equal(RUBRIC.reduce((a, c) => a + c.weight, 0), 100);
  assert.equal(weightedScore({ motivation_alignment: 3 }), null);
  assert.equal(weightedScore(Object.fromEntries(RUBRIC.map((c) => [c.key, "5"]))), 5);
  assert.equal(weightedScore(Object.fromEntries(RUBRIC.map((c) => [c.key, c.key === "problem_solving" ? "1" : "5"]))), 4);
  assert.deepEqual(RECOMMENDATIONS_V2.map((r) => r.value), ["strongly_recommended", "recommended", "further_consideration", "not_recommended"]);
});

test("the session plan fits in 45 minutes", () => {
  const end = SESSION_PLAN.at(-1)[0].split("–")[1];
  assert.equal(end, "45:00");
});

test("default role follows the preferences inside the allocated division", () => {
  assert.equal(defaultRole("DIV-02", "O2", "C1"), "delegate_experience");
  assert.equal(defaultRole("DIV-05", "C2", "P2"), "people_development");
  assert.equal(defaultRole("DIV-10", "C1", "C2"), "content_writer");
  assert.equal(defaultRole("DIV-06", "C1", "R1"), "academic_partnerships");
  assert.equal(defaultRole(null, "O1", null), null);
  assert.match(caseFor("graphic_designer", 7).label, /Case B/);
});

// ── Two equal interview formats (8 Dec 2026) ──
test("the migration's case bank is exactly the TypeScript bank", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261223000000_recruitment_interview_formats.sql", import.meta.url), "utf8");
  const rows = [...sql.matchAll(/\('([a-z_]+)', (\d+), '((?:[^']|'')*)'\)/g)].map(([, k, i, b]) => [k, Number(i), b.replace(/''/g, "'")]);
  const want = ROLES.flatMap((r) => r.cases.map((c, i) => [r.key, i, c]));
  assert.deepEqual(rows, want);
});

test("the video interview fits in 7 minutes and every role has its own question", () => {
  assert.deepEqual(VIDEO_SECTIONS.map((v) => v.n), ["1", "2", "3", "4", "5"]);
  assert.ok(VIDEO_SECTIONS.reduce((n, v) => n + v.seconds, 0) <= VIDEO_MAX_SECONDS);
  assert.equal(VIDEO_MAX_SECONDS, 420);
  assert.equal(VIDEO_MAX_BYTES, 250 * 1024 * 1024);
  for (const r of ROLES) assert.ok((VIDEO_ROLE_QUESTIONS[r.key] ?? "").length > 20, r.key);
});

test("format and video status", () => {
  assert.equal(formatOf({}), null);
  assert.equal(formatOf({ interview_format: "group" }), "group");
  assert.equal(formatOf({ interview_kind: "video" }), "video");
  assert.equal(videoStatus({ interview_format: "video" }), "format_selected");
  assert.equal(videoStatus({ interview_format: "video", video_case_revealed_at: "x" }), "in_progress");
  assert.equal(videoStatus({ interview_format: "video", video_case_revealed_at: "x", video_submitted_at: "y" }), "submitted");
  assert.equal(videoStatus({ interview_format: "video", video_submitted_at: "y", video_review_started_at: "z" }), "under_review");
  assert.equal(videoStatus({ interview_format: "video", video_submitted_at: "y" }, true), "reviewed");
  assert.equal(lifecycleStep({ stage: "interview", interview_format: "video", video_submitted_at: "y", interview_status: "none", phase1_status: "unknown" }), "Video submitted");
});

test("the applicant dashboard never bundles the case bank", () => {
  const src = readFileSync(new URL("../src/components/careers/RecruitmentJourney.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(src, /interview-bank/);
  assert.match(src, /Both formats are assessed equally\./);
});
