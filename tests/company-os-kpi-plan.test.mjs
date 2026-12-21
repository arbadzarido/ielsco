// 2027 KPI framework helpers (src/lib/os/kpi-plan.ts) and the plan seed generator's invariants.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { actualFor, fmtKpi, periodBounds, periodLabel, score, targetFor, weekOf } from "../src/lib/os/kpi-plan.ts";

test("period labels and bounds", () => {
  assert.equal(periodLabel("quarter", "2027-05-14"), "2027-Q2");
  assert.equal(periodLabel("month", "2027-05-14"), "2027-05");
  assert.deepEqual(periodBounds("2027-Q1"), { type: "quarter", start: "2027-01-01", end: "2027-03-31" });
  assert.deepEqual(periodBounds("2027-02"), { type: "month", start: "2027-02-01", end: "2027-02-28" });
  assert.deepEqual(periodBounds("2027"), { type: "year", start: "2027-01-01", end: "2027-12-31" });
  assert.throws(() => periodBounds("Q1 2027"));
});

test("actuals: flows sum inside the period, levels take the latest value up to its end", () => {
  const v = [{ kpi_id: "K", period_label: "a", period_end: "2027-01-10", value: 5 }, { kpi_id: "K", period_label: "b", period_end: "2027-01-31", value: 7 },
    { kpi_id: "K", period_label: "c", period_end: "2027-02-15", value: 20 }];
  assert.equal(actualFor(v, "flow", "2027-01-01", "2027-01-31"), 12);
  assert.equal(actualFor(v, "level", "2027-01-01", "2027-01-31"), 7);
  assert.equal(actualFor(v, "level", "2027-03-01", "2027-03-31"), 20, "a level carries forward");
  assert.equal(actualFor(v, "flow", "2027-03-01", "2027-03-31"), null);
});

test("score: thresholds and direction", () => {
  assert.deepEqual(score(95, 100), { pct: 95, status: "On track" });
  assert.deepEqual(score(75, 100), { pct: 75, status: "At risk" });
  assert.deepEqual(score(10, 100), { pct: 10, status: "Off track" });
  assert.deepEqual(score(null, 100), { pct: null, status: "No data" });
  assert.deepEqual(score(5, null), { pct: null, status: "No target" });
  assert.equal(score(20, 10, "lower").status, "Off track", "overdue tasks double the limit");
  assert.equal(score(8, 10, "lower").status, "On track");
});

test("targetFor: month first, then quarter or year for levels; flows need a month target", () => {
  const T = (type, label, start, end, v) => ({ kpi_id: "K", period_type: type, period_label: label, period_start: start, period_end: end, target_value: v, forecast_value: null, target_basis: "Proposed", note: null });
  const ts = [T("year", "2027", "2027-01-01", "2027-12-31", 50000), T("quarter", "2027-Q2", "2027-04-01", "2027-06-30", 35000), T("month", "2027-01", "2027-01-01", "2027-01-31", 3070)];
  assert.equal(targetFor(ts, "level", "2027-01-31").target_value, 3070);
  assert.equal(targetFor(ts, "level", "2027-05-31").target_value, 35000);
  assert.equal(targetFor(ts, "level", "2027-09-30").target_value, 50000);
  assert.equal(targetFor(ts, "flow", "2027-05-31"), null);
});

test("formatting and weeks", () => {
  assert.equal(fmtKpi(1_000_000_000, "IDR"), "Rp1B");
  assert.equal(fmtKpi(387_900_000, "IDR"), "Rp387.9M");
  assert.equal(fmtKpi(35000, "Count"), "35k");
  assert.equal(fmtKpi(42.25, "%"), "42.3%");
  assert.equal(fmtKpi(null, "Count"), "—");
  assert.equal(weekOf("2027-01-06"), "2027-01-04");
  assert.equal(weekOf("2027-01-04"), "2027-01-04");
  assert.equal(weekOf("2027-01-10"), "2027-01-04");
});

test("seed: founder targets, approved June path, Finance KPIs confidential, no individual targets", () => {
  const parts = ["20270124010000_company_os_2027_plan_seed", "20270124010100_company_os_2027_plan_seed_kpis", "20270124010200_company_os_2027_plan_seed_plan"]
    .map((f) => readFileSync(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), "utf8"));
  const sql = parts.join("\n");
  const doc = parts.slice(0, 2).flatMap((p) => JSON.parse(p.slice(p.indexOf("$kpis$") + 6, p.lastIndexOf("$kpis$"))));
  assert.equal(doc.length, 92);
  const by = Object.fromEntries(doc.map((k) => [k.k, k]));
  const per = (k, l) => by[k].per.find((p) => p[0] === l);
  assert.deepEqual(per("org.iel_users", "Y").slice(1, 2).concat(per("org.iel_users", "Y")[3]), [50000, "F"]);
  assert.equal(per("org.iel_users", "06")[1], 35000);
  assert.equal(per("org.iel_users", "Q2")[3], "F");
  assert.equal(per("org.elco_users", "Y")[1], 15000);
  assert.equal(per("org.elco_users", "06")[1], 5000);
  assert.equal(per("org.net_profit", "Y")[1], 1_000_000_000);
  assert.equal(per("org.iel_users", "01")[1], 3070, "January follows the approved June Channel Plan");
  for (const k of doc.filter((x) => x.g === "Finance")) assert.notEqual(k.s, "Internal", `${k.k} must not be Internal`);
  for (const k of doc) {
    assert.ok(["organization", "project", "department"].includes(k.t));
    if (k.t === "department") assert.ok(k.d, `${k.k} needs a division`);
    if (k.t === "project") assert.ok(k.p, `${k.k} needs a project`);
  }
  assert.equal(new Set(doc.map((k) => k.k)).size, doc.length, "keys are unique");
  assert.equal(new Set(doc.filter((k) => k.r).map((k) => k.r)).size, doc.filter((k) => k.r).length, "an existing KPI is reused once");
  assert.ok(!/individual OKR/i.test(sql));
  const dues = [...sql.matchAll(/'Ready', '[^']+', '(\d{4}-\d{2}-\d{2})'/g)].map((m) => m[1]);
  assert.ok(dues.length >= 20);
  for (const d of dues) assert.ok(d >= "2027-01-04", `assignment due ${d} is before work starts on 4 January`);
});
