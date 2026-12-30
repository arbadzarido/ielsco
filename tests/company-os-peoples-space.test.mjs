import { test } from "node:test";
import assert from "node:assert/strict";
import { FRAME_STATEMENTS, PS_TABS, frameOpen, frameProgress, frameReady, monthLabel, proofKey, psTabsFor, recordProgress, shiftMonth } from "../src/lib/os/peoples-space.ts";

test("People's Space tabs: apprentices get FRAME, KPIs, Apprentice and CC, not performance, reviews or recruitment", () => {
  const keys = psTabsFor({ apprentice: true, manager: false, admin: false }).map((t) => t.key);
  assert.deepEqual(keys, ["home", "frame", "kpis", "apprentice", "cc"]);
  assert.ok(psTabsFor({ apprentice: false, manager: true, admin: false }).some((t) => t.key === "recruitment"));
  assert.equal(new Set(PS_TABS.map((t) => t.key)).size, PS_TABS.length);
});

test("FRAME has five statements matching the database keys", () => {
  assert.deepEqual(FRAME_STATEMENTS.map((s) => s.key), ["collaboration", "communication", "ownership", "quality", "growth"]);
});

test("FRAME readiness and progress", () => {
  const all = { collaboration: 4, communication: 5, ownership: 3, quality: 4, growth: 2 };
  assert.equal(frameReady(all, "Clear and kind", "Reply sooner please"), true);
  assert.equal(frameReady({ ...all, growth: 0 }, "Clear and kind", "Reply sooner please"), false);
  assert.equal(frameReady(all, "short", "Reply sooner please"), false);
  assert.deepEqual(frameProgress([{ submitted_at: "x" }, { submitted_at: null }]), { done: 1, total: 2, percent: 50, complete: false });
  assert.equal(frameProgress([]).complete, true);
});

test("months", () => {
  assert.equal(shiftMonth("2027-01", -1), "2026-12");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(monthLabel("2027-02"), "February 2027");
  assert.equal(frameOpen("2026-12", "2027-01-05"), true);
  assert.equal(frameOpen("2027-01", "2027-01-05"), true);
  assert.equal(frameOpen("2026-11", "2027-01-05"), false);
});

test("apprentice progress counts approved records only", () => {
  const p = recordProgress([{ kind: "training", state: "approved" }, { kind: "training", state: "submitted" }, { kind: "assignment", state: "rejected" }, { kind: "attendance", state: "approved" }]);
  assert.equal(p.percent, 50);
  assert.equal(p.waiting, 1);
  assert.deepEqual(p.byKind.map((k) => [k.value, k.percent]), [["training", 50], ["assignment", 0], ["attendance", 100]]);
});

test("proof keys stay inside the person's folder and match the database check", () => {
  const k = proofKey("PPL-0101", "My Screenshot (1).PNG", 1);
  assert.equal(k, "PPL-0101/1-my-screenshot-1-.png");
  assert.match(k, /^PPL-[0-9]{4}\/[A-Za-z0-9._-]{1,120}$/);
  assert.match(proofKey("PPL-0101", "../../etc/passwd", 2), /^PPL-0101\/2-[a-z0-9._-]+$/);
});
