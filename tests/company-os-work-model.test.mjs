// Pure work-model rules (src/lib/os/work-model.ts): periods, workload points and bands, outcome credit, anti-inflation cap,
// scorecard draft (impact needs a human), SWOT with "insufficient evidence", duplicates, planning suggestions, readiness.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as W from "../src/lib/os/work-model.ts";

test("periods: months, ISO weeks, week chips, prev/next, parsing", () => {
  assert.deepEqual(W.monthPeriod("2026-11"), { mode: "month", start: "2026-11-01", end: "2026-11-30", key: "2026-11", label: "November 2026" });
  assert.equal(W.isoWeek("2026-12-14").week, 51);
  assert.equal(W.isoWeek("2027-01-01").year, 2026); // Friday 1 Jan 2027 belongs to 2026-W53
  assert.equal(W.weekPeriod("2026-12-16").start, "2026-12-14");
  assert.equal(W.weekPeriod("2026-12-16").end, "2026-12-20");
  assert.equal(W.weeksOfMonth("2026-12").length, 5);
  assert.equal(W.shiftPeriod(W.monthPeriod("2027-01"), -1).key, "2026-12");
  assert.equal(W.shiftPeriod(W.monthPeriod("2026-12"), 1).key, "2027-01");
  assert.equal(W.parsePeriod("2026-W51", "2026-12-14").start, "2026-12-14");
  assert.equal(W.parsePeriod("2026-13", "2026-12-14").key, "2026-12");
  assert.equal(W.parsePeriod("garbage", "2026-12-14").key, "2026-12");
  assert.equal(W.parsePeriod("2026-12-14", "2026-12-14").mode, "day");
  assert.equal(W.parsePeriod("2026-02-30", "2026-12-14").mode, "month");
  for (const k of ["2026-W01", "2026-W53", "2027-W01"]) assert.equal(W.parsePeriod(k, "2026-12-14").key, k);
});

test("points = weight × effort, configurable, with safe defaults", () => {
  assert.equal(W.workPoints({ work_category: "strategic", effort: "L" }), 6);
  assert.equal(W.workPoints({ work_category: "development", effort: "M" }), 1.5);
  assert.equal(W.workPoints({}), 1.5); // project × S
  const s = W.mergeSettings({ weights: { strategic: 3, bogus: 9 }, effort: { XL: -1 }, default_target: 0 });
  assert.equal(s.weights.strategic, 3); assert.equal(s.effort.XL, 5); assert.equal(s.defaultTarget, 24);
});

const T = (o) => ({ id: o.id ?? "TSK-1", title: o.title ?? "x", status: "Ready", owner_person_id: "P", due_date: "2026-12-10", completed_at: null, ...o });
const DEC = W.monthPeriod("2026-12");

test("outcome credit: blockers and on-time are full credit, unexplained lateness is 85%", () => {
  assert.equal(W.outcomeCredit(T({ status: "Done", completed_at: "2026-12-09T10:00:00Z" })), 1);
  assert.equal(W.outcomeCredit(T({ status: "Done", completed_at: "2026-12-12T10:00:00Z" })), 0.85);
  assert.equal(W.outcomeCredit(T({ status: "Done", completed_at: "2026-12-12T10:00:00Z", blocker: "Waiting for vendor" })), 1);
});

test("workload: proposals don't count; bands; many XS tasks can't fill a month", () => {
  const big = [T({ id: "a", work_category: "strategic", effort: "XL", status: "In Progress" }), T({ id: "b", effort: "M", proposal_state: "proposed" })];
  const l = W.personLoad("P", big, DEC, "2026-12-14", 10);
  assert.equal(l.assigned, 10); assert.equal(l.proposed, 3); assert.equal(l.band, "near"); assert.equal(l.overdueCount, 1);
  const tiny = Array.from({ length: 60 }, (_, i) => T({ id: `t${i}`, effort: "XS", work_category: "strategic", status: "Done", completed_at: "2026-12-05T00:00:00Z" }));
  const t = W.personLoad("P", tiny, DEC, "2026-12-14", 24);
  assert.equal(t.completed, 4.8); // capped at 20% of 24, though 60 tasks were done
  assert.equal(W.capacityBand(5, 24), "under"); assert.equal(W.capacityBand(30, 24), "over");
});

test("scorecard: impact needs the manager; without it the score is partial and below Excellent", () => {
  const tasks = Array.from({ length: 6 }, (_, i) => T({ id: `d${i}`, status: "Done", completed_at: "2026-12-05T00:00:00Z", review_state: "approved", started_at: "2026-12-01T00:00:00Z", effort: "M" }));
  const load = W.personLoad("P", tasks, DEC, "2026-12-20", 24);
  const d = W.draftScorecard({ role: "associate", load, tasks, period: DEC, today: "2026-12-20" });
  assert.equal(d.dims.find((x) => x.key === "impact").score, null);
  assert.equal(d.partial, true); assert.ok(d.overall <= 94);
  const learning = d.dims.find((x) => x.key === "learning");
  assert.equal(learning.confidence, "insufficient"); assert.equal(learning.score, null);
  const full = W.draftScorecard({ role: "associate", load, tasks, period: DEC, today: "2026-12-20", managerImpact: 90 });
  assert.equal(full.dims.find((x) => x.key === "impact").score, 90);
  assert.equal(W.scoreBand(49), "Needs Attention"); assert.equal(W.scoreBand(70), "On Track"); assert.equal(W.scoreBand(95), "Excellent");
  assert.equal(W.finalScore({ delivery: 80, quality: 80, impact: 80, ownership: 80, collaboration: 80, learning: 80 }, "manager"), 80);
  assert.equal(W.finalScore({ delivery: 80 }, "associate"), null);
});

test("SWOT says 'insufficient evidence' instead of inventing findings", () => {
  const load = W.personLoad("P", [], DEC, "2026-12-20", 24);
  const d = W.draftScorecard({ role: "associate", load, tasks: [], period: DEC, today: "2026-12-20" });
  const s = W.draftSwot(d.dims, load);
  assert.equal(s.strengths[0].text, W.INSUFFICIENT); assert.equal(s.weaknesses[0].text, W.INSUFFICIENT);
  const plan = W.draftActionPlan(s, DEC);
  assert.ok(plan.goals.length >= 2 && plan.goals.length <= 4); assert.equal(plan.reviewDate, "2027-01-31");
});

test("duplicates: similar titles are caught, unrelated ones are not", () => {
  const ex = [T({ id: "TSK-9", title: "Build the December 2026 Content Distribution Calendar", project_id: "PRJ-1" }), T({ id: "TSK-8", title: "Partner pipeline review" })];
  const m = W.findDuplicates({ title: "December content distribution calendar", project_id: "PRJ-1" }, ex);
  assert.equal(m[0].task.id, "TSK-9"); assert.ok(m[0].reasons.includes("same project"));
  assert.equal(W.findDuplicates({ title: "Order office chairs" }, ex).length, 0);
  assert.deepEqual(W.missingForTask({ title: "x", owner: "P", due: "2026-12-01" }), ["purpose (why this matters)", "link to an objective, project or recurring responsibility", "expected outcome"]);
});

test("planning suggestions: from objectives, blockers, recurring work; decisions hide them", () => {
  const base = { divisionId: "DIV-03", today: "2026-12-14", period: DEC, milestones: [], projects: [], decisions: [],
    objectives: [{ id: "OBJ-1", title: "Grow Elco", division_id: "DIV-03", status: "Active" }],
    responsibilities: [{ id: 7, title: "Friday recap", division_id: "DIV-03", cadence: "weekly", owner_person_id: "P", effort: "S", status: "approved" }],
    tasks: [T({ id: "TSK-2", division_id: "DIV-03", status: "Blocked", blocker: "No budget" })] };
  const s = W.planSuggestions(base);
  assert.deepEqual(s.map((x) => x.source).sort(), ["blocker", "objective", "recurring"]);
  const hidden = W.planSuggestions({ ...base, decisions: [{ suggestion_key: "objective:OBJ-1", state: "rejected", defer_until: null }, { suggestion_key: "blocker:TSK-2", state: "deferred", defer_until: "2026-12-01" }] });
  assert.deepEqual(hidden.map((x) => x.source).sort(), ["blocker", "recurring"]);
});

test("reward readiness is a simulation with reasons, never money", () => {
  const r = W.readiness([{ month: "2026-10", score: 80, finalised: true }, { month: "2026-11", score: 60, finalised: true }], false);
  assert.equal(r.ready, false); assert.ok(r.reasons.some((x) => /2 of 3/.test(x))); assert.ok(r.reasons.some((x) => /last month 60/.test(x)));
  assert.equal(W.readiness([{ month: "a", score: 90, finalised: true }, { month: "b", score: 85, finalised: true }, { month: "c", score: 88, finalised: true }], false).ready, true);
  assert.ok(!Object.keys(r).some((k) => /pay|amount|money|bonus/i.test(k)));
});

test("delivery: blocked work with a recorded reason is not counted as missed", () => {
  const p = W.monthPeriod("2026-12");
  const base = { owner_person_id: "P", work_category: "project", effort: "M", completed_at: null };
  const done = { ...base, id: "a", title: "a", status: "Done", due_date: "2026-12-05", completed_at: "2026-12-04T10:00:00Z" };
  const blockedWithReason = { ...base, id: "b", title: "b", status: "Blocked", due_date: "2026-12-06", blocker: "Waiting for the school list" };
  const blockedSilent = { ...base, id: "c", title: "c", status: "Blocked", due_date: "2026-12-06", blocker: null };
  assert.equal(W.personLoad("P", [done, blockedWithReason], p, "2026-12-14").deliveryPct, 100);
  assert.equal(W.personLoad("P", [done, blockedSilent], p, "2026-12-14").deliveryPct, 50);
});

test("founder review: open, no deadline, reason starts with 'Founder review:'", () => {
  const base = { status: "Backlog", due_date: null, no_deadline_reason: "Founder review: was the meeting held?" };
  assert.equal(W.isFounderReview(base), true);
  assert.equal(W.founderReviewQuestion(base), "was the meeting held?");
  assert.equal(W.isFounderReview({ ...base, status: "Done" }), false);
  assert.equal(W.isFounderReview({ ...base, status: "Cancelled" }), false);
  assert.equal(W.isFounderReview({ ...base, due_date: "2026-12-20" }), false);
  assert.equal(W.isFounderReview({ ...base, no_deadline_reason: "Recurring, no single deadline" }), false);
  assert.equal(W.isFounderReview({ ...base, no_deadline_reason: null }), false);
});
