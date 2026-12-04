// Run: npm test. Group-interview scheduling (Associate recruitment phase 2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { proposeSchedule, lifecycleStep, overlaps } from "../src/lib/os/interview-scheduling.ts";
import { RECRUITMENT } from "../src/data/careers/recruitment.ts";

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
  assert.match(t, /8 – 12 Dec\|Division group interviews/);
  assert.match(t, /13 – 14 Dec\|Final review/);
  assert.doesNotMatch(t, /1 – 4 Dec/);
  assert.equal(RECRUITMENT.phase1.startsAt, "2026-12-05T13:00:00+07:00");
});
