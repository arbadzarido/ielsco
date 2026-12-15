import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { QUESTION_EXAMPLES, eventText, hours, isOverdue, questionProblem, rate, reviewError, reviewerInput, sourceHref } from "../src/lib/os/qc.ts";
import { parseQuery } from "../src/lib/os/search.ts";

test("vague review requests are refused, specific questions pass", () => {
  for (const q of ["", "Please review", "please review this", "Done", "Check this", "Need approval", "Ready for review!", "tolong cek ini", "ok?"]) assert.ok(questionProblem(q), q);
  for (const q of [...QUESTION_EXAMPLES, "Apakah brief ini sudah sesuai arahan Q1?"]) assert.equal(questionProblem(q), null, q);
});

test("the form and the database use the same list of vague phrases", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20270107100000_company_os_quality_control.sql", import.meta.url), "utf8");
  const ts = readFileSync(new URL("../src/lib/os/qc.ts", import.meta.url), "utf8");
  const inSql = /!~\s*'(\^.*\$)'/.exec(sql)[1], inTs = /const VAGUE = \/(.*)\/;/.exec(ts)[1];
  assert.equal(inTs, inSql);
});

test("the history says who completed a task and how", () => {
  const name = (id) => ({ A: "Ana", B: "Budi" })[id] ?? id;
  const t = (action, meta = {}, next_person_id = null) => eventText({ action, meta, next_person_id }, name);
  assert.equal(t("completed", { path: "direct" }), "marked it Done directly, without a review");
  assert.equal(t("approved"), "accepted it after review");
  assert.equal(t("qc_requested", { reviewers: ["A", "B"] }), "asked Ana, Budi for a review");
  assert.equal(t("escalated", {}, "B"), "passed the review to Budi");
  assert.equal(t("reopened", { to_status: "In Progress" }), "reopened it (now In Progress)");
});

test("reviewer input starts again after an escalation", () => {
  const ev = (id, actor_person_id, action, meta = {}) => ({ id, submission_id: 1, actor_person_id, action, meta, comment: null, at: "2027-01-01" });
  const r = { id: 1, reviewers: ["A", "B"] };
  assert.deepEqual(reviewerInput(r, [ev(1, "A", "input", { stance: "accept" })]).map((x) => x.label), ["Accepts", "No response yet"]);
  assert.deepEqual(reviewerInput(r, [ev(1, "A", "input"), ev(2, "C", "escalated"), ev(3, "B", "input", { stance: "revise" })]).map((x) => x.label), ["No response yet", "Needs changes"]);
});

test("rates, durations, due dates and errors", () => {
  assert.equal(rate(0, 0, 0), null);
  assert.equal(rate(3, 3, 1), 75);
  assert.equal(hours(null), "—"); assert.equal(hours(30), "30 h"); assert.equal(hours(60), "2.5 days");
  assert.equal(isOverdue({ status: "submitted", due_at: "2020-01-01T00:00:00Z" }), true);
  assert.equal(isOverdue({ status: "approved", due_at: "2020-01-01T00:00:00Z" }), false);
  assert.equal(reviewError("Write the answer"), "Write the answer");
  assert.ok(!reviewError('new row violates row-level security policy for table "x"').includes("policy"));
  assert.equal(sourceHref({ type: "document", id: "DOC-0001" }), "/os/documents/DOC-0001");
  assert.equal(sourceHref({ kind: "decision", id: "DEC-1" }), null);
});

test("search reads “in review” as a state", () => {
  const p = parseQuery("tasks in review", { today: "2026-12-15", people: [], divisions: [], projects: [] });
  assert.ok(JSON.stringify(p).includes('"value":"review"'), JSON.stringify(p));
});
