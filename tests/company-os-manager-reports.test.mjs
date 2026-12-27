// Monthly manager report display rules (src/lib/os/manager-reports.ts). The figures themselves are compiled and tested in
// the database: tests/db/company-os-manager-reports.pg.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../src/lib/os/manager-reports.ts";

test("summary shows the figures in order and flags overdue, blocked and missing deadlines", () => {
  const s = R.managerReportSummary({ tasks_done: 3, tasks_done_on_time: 2, tasks_due: 5, due_done: 2, open_due: 3, overdue: 2, blocked: 1, no_deadline_open: 1,
    submissions: 2, submissions_approved: 1, submissions_revision: 1, scorecard_status: "finalised", scorecard_overall: "78" });
  const v = Object.fromEntries(s.items.map((i) => [i.label, i.value]));
  assert.equal(v["Done"], "3 (2 on time)");
  assert.equal(v["Due this month"], "2 of 5 done");
  assert.equal(v["Delivery"], "40%");
  assert.equal(v["Scorecard"], "78 · finalised");
  assert.deepEqual(s.flags.map((f) => f.text), ["2 overdue", "1 blocked", "1 open without a deadline"]);
});

test("nothing due shows a dash, and an empty month says so", () => {
  const s = R.managerReportSummary({});
  assert.equal(s.items.find((i) => i.label === "Delivery").value, "—");
  assert.equal(s.items.find((i) => i.label === "Scorecard").value, "Not started");
  assert.deepEqual(s.flags.map((f) => f.text), ["No recorded work this month"]);
});

test("everything due done is called out; ratings read as words", () => {
  const s = R.managerReportSummary({ tasks_due: 4, due_done: 4, tasks_done: 4 });
  assert.deepEqual(s.flags.map((f) => f.text), ["Everything due was done"]);
  assert.equal(R.ratingLabel(4), "4 · Above expectations");
  assert.equal(R.ratingLabel(null), "");
});
