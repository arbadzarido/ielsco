// Saving an interview evaluation: an update never sends fixed columns, and success means the database confirmed it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EVALUATION_INSERT_COLUMNS, EVALUATION_UPDATE_COLUMNS, insertPayload, saveEvaluation, updatePayload } from "../src/lib/os/evaluation-save.ts";
import { stageConcern } from "../src/lib/os/interview-review.ts";

const row = { kind: "interview", status: "submitted", ratings: { communication: "4" }, recommendation: "recommended", summary: null, author_person_id: "X" };
const client = (reply) => { const log = []; const q = { update: (v) => (log.push(["update", v]), q), insert: (v) => (log.push(["insert", v]), q), eq: () => q, select: async () => reply }; return { log, from: () => q }; };

test("submitting a saved draft doesn't resend kind (the 15 Dec 'permission denied' bug)", async () => {
  const c = client({ data: [{ id: "e", status: "submitted" }], error: null });
  assert.deepEqual(await saveEvaluation(c, "app", "e", row), { error: null });
  const [op, sent] = c.log[0];
  assert.equal(op, "update");
  for (const k of ["kind", "application_id", "author_person_id", "id"]) assert.ok(!(k in sent), k);
  assert.equal(sent.summary, null, "clearing a field is still sent");
  assert.ok(Object.keys(insertPayload("app", row)).every((k) => EVALUATION_INSERT_COLUMNS.includes(k)));
  assert.equal(insertPayload("app", row).kind, "interview");
  assert.ok(!EVALUATION_UPDATE_COLUMNS.includes("kind")); assert.ok("status" in updatePayload(row));
});

test("no returned row, or the wrong status, is a failure", async () => {
  assert.match((await saveEvaluation(client({ data: [], error: null }), "a", "e", row)).error.message, /didn't confirm/);
  assert.match((await saveEvaluation(client({ data: [{ id: "e", status: "draft" }], error: null }), "a", "e", row)).error.message, /didn't confirm/);
  assert.match((await saveEvaluation(client({ data: null, error: { message: "permission denied for table os_recruitment_evaluations" } }), "a", "e", row)).error.message, /isn't allowed/);
  assert.match((await saveEvaluation(client({ data: null, error: { message: "Score all six criteria (1–5) before submitting" } }), "a", "e", row)).error.message, /Score all six/);
});

test("both evaluation forms save through saveEvaluation", () => {
  for (const f of ["../src/components/os/recruitment/InterviewAssessment.tsx", "../src/app/os/(app)/recruitment/[id]/page.tsx"])
    assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), "utf8"), /os_recruitment_evaluations"\)\s*\.(update|insert)/);
});

test("the form is refilled only when the saved evaluation changed", () => {
  const s = readFileSync(new URL("../src/components/os/recruitment/InterviewAssessment.tsx", import.meta.url), "utf8");
  assert.match(s, /\}, \[version\]\);/); assert.doesNotMatch(s, /\}, \[mine\]\);/);
});

test("a final stage without a submitted evaluation, or outside the approval flow, is flagged", () => {
  const c = { application_id: "a", stage: "accepted", interview_format: "group", interview_kind: null, results_published_at: null };
  const e = (status) => [{ application_id: "a", author_person_id: "P", kind: "interview", status, ratings: {}, recommendation: null }];
  assert.equal(stageConcern(c, e("draft")), "no_evaluation");
  assert.equal(stageConcern(c, e("submitted")), "not_approved");
  assert.equal(stageConcern({ ...c, results_published_at: "2026-12-16" }, e("submitted")), null);
  assert.equal(stageConcern({ ...c, stage: "interview" }, []), null);
  assert.equal(stageConcern({ ...c, stage: "rejected", interview_format: null }, []), null, "screening rejections are normal");
});
