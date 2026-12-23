// Decision Center page logic (src/lib/os/decisions.ts): default options, the reason rules, filters, deadlines and
// how impacts are described before a founder confirms.
import test from "node:test";
import assert from "node:assert/strict";
import { describeImpact, dueBucket, filterInbox, impactsFor, needsConfirmation, noteRequired, NO_FILTERS, optionsFor, rankInbox, showValue, statusLabel } from "../src/lib/os/decisions.ts";

const row = (x = {}) => ({ kind: "company", ref: "OD-0001", decision_id: "OD-0001", title: "Tutor rate", question: "Which rate?", status: "Pending", priority: "P2 High",
  due_date: null, owner_person_id: "PPL-0007", proposed_by: null, company_code: "IEL", division_id: "DIV-02", project_id: "PRJ-0038", source_kind: "task",
  source_ref: "TSK-0283", recommended_option: "A", structured: true, href: "/os/decisions/OD-0001", sensitivity: "Internal", created_at: "2026-12-23", ...x });
const imp = (x = {}) => ({ id: 1, module: "finance_product", target_ref: "FPR-0003", field: "group_cost", op: "set", label: "Collective tutor cost", mode: "auto",
  financial: true, option_key: "A", task_title: null, task_owner: null, inform: [], auto_ok: true, current: { value: 400000 }, new_value: 600000, expected_value: 400000, stale: false, ...x });

test("a proposal without options gets approve, analysis and reject", () => {
  const o = optionsFor([], "Use the lean Discord structure");
  assert.deepEqual(o.map((x) => [x.key, x.kind]), [["A", "approve"], ["B", "analysis"], ["C", "reject"]]);
  assert.equal(o[0].summary, "Use the lean Discord structure");
  assert.equal(optionsFor([{ key: "A", label: "x" }], "p").length, 1);
});

test("reasons are required where the database requires them", () => {
  const opts = [{ key: "A", kind: "approve", label: "a" }, { key: "B", kind: "alternative", label: "b" }, { key: "C", kind: "analysis", label: "c" }, { key: "D", kind: "reject", label: "d" }];
  assert.equal(noteRequired(opts[0], "A"), null);
  assert.match(noteRequired(opts[1], "A"), /different option/);
  assert.match(noteRequired(opts[2], "A"), /analysis/);
  assert.match(noteRequired(opts[3], "A"), /rejected/);
  assert.equal(noteRequired(opts[1], null), null);
});

test("financial changes need confirmation only for approving options", () => {
  const list = [imp(), imp({ id: 2, module: "task", financial: false, option_key: null })];
  assert.equal(needsConfirmation(list, { key: "A", kind: "approve", label: "a" }), true);
  assert.equal(needsConfirmation(list, { key: "B", kind: "alternative", label: "b" }), false);
  assert.equal(needsConfirmation(list, { key: "C", kind: "analysis", label: "c" }), false);
  assert.deepEqual(impactsFor(list, "B").map((i) => i.id), [2]);
});

test("impacts read as before and after", () => {
  assert.equal(describeImpact(imp()), "Collective tutor cost: Rp400,000 → Rp600,000");
  assert.equal(describeImpact(imp({ op: "flag", module: "document", financial: false })), "Collective tutor cost (marked out of date)");
  assert.equal(describeImpact(imp({ mode: "task", task_title: "Update DOC-0194" })), "Follow-up task: Update DOC-0194");
  assert.match(describeImpact(imp({ current: null, new_value: null })), /visible to Finance/);
  assert.equal(showValue("cost_basis", "Agreed"), "Agreed");
  assert.equal(showValue("blocker", null), "—");
});

test("deadline buckets use the Jakarta date", () => {
  const today = "2026-12-24";
  assert.equal(dueBucket("2026-12-23", today), "overdue");
  assert.equal(dueBucket("2026-12-31", today), "week");
  assert.equal(dueBucket("2027-01-20", today), "month");
  assert.equal(dueBucket("2027-03-01", today), "later");
  assert.equal(dueBucket(null, today), "none");
});

test("filters combine and overdue P1 items come first", () => {
  const rows = [row(), row({ ref: "SU-DEC-004", kind: "programme", division_id: null, priority: "P1 Critical", due_date: "2026-12-31" }),
    row({ ref: "OD-0002", priority: "P3 Normal", due_date: "2026-12-01", owner_person_id: "PPL-0001", title: "Accountant" })];
  assert.deepEqual(filterInbox(rows, { ...NO_FILTERS, division: "DIV-02" }).map((r) => r.ref), ["OD-0001", "OD-0002"]);
  assert.deepEqual(filterInbox(rows, { ...NO_FILTERS, owner: "PPL-0001" }).map((r) => r.ref), ["OD-0002"]);
  assert.deepEqual(filterInbox(rows, { ...NO_FILTERS, q: "accountant" }).map((r) => r.ref), ["OD-0002"]);
  assert.deepEqual(filterInbox(rows, { ...NO_FILTERS, due: "overdue" }, "2026-12-24").map((r) => r.ref), ["OD-0002"]);
  assert.deepEqual(filterInbox(rows, { ...NO_FILTERS, kind: "programme" }).map((r) => r.ref), ["SU-DEC-004"]);
  assert.deepEqual([...rows].sort((a, b) => rankInbox(a, b, "2026-12-24")).map((r) => r.ref), ["OD-0002", "SU-DEC-004", "OD-0001"]);
  assert.equal(statusLabel("Proposed"), "Pending");
});
