// Financial planning arithmetic (src/lib/os/fpa.ts): unknowns stay unknown, cash and profit stay apart.
import test from "node:test";
import assert from "node:assert/strict";
import { actualMonths, actuals, addMonth, breakEvenUnits, cashNow, projectBreakEven, survivalRevenue, budgetVariance, dueIn, monthsFrom, obligations, priceForMargin, project, roi, runRate, shortIDR, toIDR, unitEconomics } from "../src/lib/os/fpa.ts";

const ALL = ["conservative", "base", "growth"];
const item = (x = {}) => ({
  id: "FPI-0001", company_code: "IEL", division_id: null, project_id: null, section: "software", direction: "out", name: "Tool", vendor: null, currency: "IDR",
  amount: 100000, cadence: "monthly", start_on: "2027-01-01", end_on: null, due_day: 5, evidence: "actual", basis: "invoice", essential: true, scenarios: ALL,
  sensitive: false, owner_person_id: null, document_id: null, category_code: null, status: "active", notes: null, ...x,
});
const product = (x = {}) => ({
  id: "FPR-0001", company_code: "IEL", project_id: null, line: "L", name: "P", class: "revenue", revenue_model: "one_time", unit: "sale", price: 100000,
  price_status: "live", variable_cost: 40000, group_cost: null, group_size: null, cost_evidence: "estimate", fee_pct: 0, fee_flat: 0, cac: null,
  upfront_pct: 100, balance_by: null, recognise: "sale", spread_months: null, delivery_on: null, cost_on: null, opening_units: 0, opening_collected: 0,
  capacity: null, active: true, sort: 1, ...x,
});
const assumptions = [["model.usd_idr", 18500], ["model.tax_pct", 0], ["model.contingency_pct", 0], ["model.churn_pct", 50], ["model.reserve_months", 3]]
  .map(([key, v]) => ({ key, label: key, unit: "number", conservative: v, base: v, growth: v, evidence: "proposed", basis: null, sort: 1 }));
const run = (x) => project({ scenario: "base", start: "2027-01-01", products: [], forecast: [], items: [], pay: [], assumptions, opening: 0, ...x });
const sell = (month, units) => ({ product_id: "FPR-0001", scenario: "base", month, units });

test("months roll over the year", () => {
  assert.equal(addMonth("2026-12-01", 1), "2027-01-01");
  assert.equal(addMonth("2027-01-01", -1), "2026-12-01");
  assert.deepEqual(monthsFrom("2026-11-15", 3), ["2026-11-01", "2026-12-01", "2027-01-01"]);
});
test("quarterly and yearly lines fall due from their own start", () => {
  assert.equal(dueIn(item({ cadence: "quarterly" }), "2027-04-01"), true);
  assert.equal(dueIn(item({ cadence: "quarterly" }), "2027-05-01"), false);
  assert.equal(dueIn(item({ cadence: "yearly" }), "2028-01-01"), true);
  assert.equal(dueIn(item({ end_on: "2027-03-31" }), "2027-04-01"), false);
  assert.equal(dueIn(item({ status: "ended" }), "2027-01-01"), false);
});
test("a currency without a kept rate is unknown, not zero", () => {
  assert.equal(toIDR(10, "SGD", 18500), null);
  assert.equal(toIDR(22.2, "USD", 18500), 410700);
});
test("run rate separates evidence and lists what is missing", () => {
  const r = runRate([
    item(), item({ evidence: "estimate", amount: 1200000, cadence: "yearly", essential: false }), item({ evidence: "proposed", amount: 2000000 }),
    item({ evidence: "missing", amount: null }), item({ section: "financing", amount: 9000000 }), item({ cadence: "once", amount: 5000000 }),
  ], "2027-02-01", 18500);
  assert.deepEqual([r.actual, r.estimate, r.proposed, r.current, r.essential, r.missing.length], [100000, 100000, 2000000, 200000, 100000, 1]);
});
test("obligations clamp the day to the month and keep unknown amounts", () => {
  const o = obligations([item({ due_day: 31 }), item({ id: "FPI-0002", amount: null, evidence: "missing" })], ["2027-02-01"], 18500);
  assert.deepEqual(o.map((x) => [x.date, x.amount]), [["2027-02-05", null], ["2027-02-28", 100000]]);
});
test("unit economics: fee, margin, break-even price and target price agree", () => {
  const p = product({ price: 69000, variable_cost: 4700, fee_flat: 4000 });
  const u = unitEconomics(p, 69000);
  assert.equal(u.contribution, 60300);
  assert.equal(u.breakEvenPrice, 8700);
  assert.equal(unitEconomics(p, 8700).contribution, 0);
  assert.ok(unitEconomics(p, priceForMargin(p, 60, undefined, 100)).marginPct >= 60);
});
test("a class costs the same however many join, so fill decides the margin", () => {
  const c = product({ price: 199000, variable_cost: 25000, group_cost: 400000, group_size: 20, fee_pct: 3 });
  assert.equal(unitEconomics(c, 199000, 8).contribution, 199000 - 5970 - 25000 - 50000);
  assert.equal(unitEconomics(c, 199000).groupBreakEven, 3);
  assert.ok(unitEconomics(c, 199000, 2).contribution < 0);
});
test("unknown cost gives an unknown margin", () => {
  assert.equal(unitEconomics(product({ variable_cost: null }), 100000).contribution, null);
  assert.equal(breakEvenUnits(1000, null), null);
});
test("selling below cost never breaks even", () => {
  assert.equal(breakEvenUnits(1000, -5), Infinity);
  assert.equal(breakEvenUnits(1000, 0), Infinity);
  assert.equal(breakEvenUnits(1000, 300), 4);
});

const delegate = (x = {}) => product({ price: 13000000, variable_cost: 10000000, upfront_pct: 20, balance_by: "2027-06-30", recognise: "delivery", delivery_on: "2027-07-27", cost_on: "2027-06-01", ...x });
test("a deposit is cash now and revenue on delivery", () => {
  const r = run({ products: [delegate()], forecast: [sell("2027-01-01", 2)] });
  assert.equal(r.rows[0].cashIn, 5200000);
  assert.equal(r.rows[0].revenue, 0);
  assert.equal(Math.round(r.rows[1].cashIn), 4160000);
  assert.deepEqual([r.rows[6].revenue, r.rows[6].direct], [26000000, 20000000]);
  assert.equal(Math.round(r.rows[5].cashOut), 20000000);
  assert.equal(Math.round(r.totals.cashFromCustomers), 26000000);
});
test("people who already paid a deposit owe only the rest and are counted once", () => {
  const r = run({ products: [delegate({ variable_cost: 0, opening_units: 3, opening_collected: 8000000 })] });
  assert.equal(Math.round(r.totals.cashFromCustomers), 31000000);
  assert.equal(r.totals.revenue, 39000000);
  assert.equal(r.lines[0].units, 3);
});
test("a delivery after the window earns nothing inside it", () => {
  const r = run({ products: [delegate({ delivery_on: "2028-03-01", cost_on: null })], forecast: [sell("2027-01-01", 1)] });
  assert.equal(r.totals.revenue, 0);
  assert.equal(r.totals.direct, 0);
});
test("subscribers churn, and revenue follows the people still paying", () => {
  const r = run({ products: [product({ revenue_model: "subscription", price: 1000, variable_cost: 0 })], forecast: [sell("2027-01-01", 100)] });
  assert.deepEqual(r.rows.slice(0, 3).map((x) => x.revenue), [100000, 50000, 25000]);
});
test("a six-month pass is paid once and earned over six months", () => {
  const r = run({ products: [product({ price: 120000, variable_cost: 6000, recognise: "spread", spread_months: 6 })], forecast: [sell("2027-01-01", 1)] });
  assert.deepEqual([r.rows[0].cashIn, r.rows[0].revenue, r.rows[5].revenue, r.rows[6].revenue], [120000, 20000, 20000, 0]);
  assert.equal(Math.round(r.totals.direct), 6000);
});
test("loans move cash, never profit", () => {
  const r = run({ items: [item({ section: "financing", direction: "in", cadence: "once", amount: 30000000 }), item({ section: "financing", cadence: "once", start_on: "2027-02-01", amount: 20000000 })] });
  assert.deepEqual([r.totals.result, r.rows[0].closing, r.rows[1].closing], [0, 30000000, 10000000]);
});
test("capital needed is the deepest hole, and an unknown opening balance is flagged", () => {
  const items = [item({ amount: 1000000 })];
  const r = run({ items, opening: null });
  assert.deepEqual([r.capitalNeeded, r.openingKnown, r.breakEvenMonth], [12000000, false, null]);
  assert.equal(run({ items, opening: 3500000 }).runwayMonths, 3);
});
test("one good month is not break-even when the months after it lose money", () => {
  const products = [product({ price: 5000000, variable_cost: 0 })], items = [item({ amount: 1000000 })];
  assert.equal(run({ products, items, forecast: [sell("2027-03-01", 1)] }).breakEvenMonth, null);
  assert.equal(run({ products, items, forecast: monthsFrom("2027-04-01", 9).map((m) => sell(m, 1)) }).breakEvenMonth, "2027-04-01");
});
test("scenarios, companies and proposals stay apart; unknown amounts are named", () => {
  const items = [item({ scenarios: ["growth"], amount: 500000 }), item({ company_code: "ELC", amount: 300000 }), item({ name: "Email hosting", amount: null, evidence: "missing" })];
  const iel = run({ items, company: "IEL" });
  assert.equal(iel.totals.opex, 0);
  assert.deepEqual(iel.missing, ["Email hosting"]);
  assert.equal(run({ items }).totals.opex, 3600000);
  assert.equal(run({ items, scenario: "growth" }).totals.opex, 9600000);
});
test("pay, contingency and tax come out of the result", () => {
  const pay = [{ month: "2027-01-01", company_code: "IEL", scenario: "base", proposed: 1000000, committed: 0, paid: 0 }];
  const r = run({ pay, items: [item({ amount: 1000000 })], assumptions: assumptions.map((a) => (a.key === "model.contingency_pct" ? { ...a, base: 10 } : a)) });
  assert.equal(r.rows[0].result, -2200000);
});
test("ROI: traced sales only, and none for strategic work", () => {
  const i = { upfront_cost: 2000000, monthly_cost: 0, months: 4, contribution: 100000, measurable: true };
  const r = roi(i, 30);
  assert.deepEqual([r.roiPct, r.breakEven, r.paybackMonths], [50, 20, 2.7]);
  assert.equal(roi({ ...i, measurable: false }, 30).roiPct, null);
  assert.equal(roi({ ...i, upfront_cost: null }, 30).cost, null);
});
test("budget variance uses the larger of the forecast and what is already committed", () => {
  assert.deepEqual(budgetVariance({ budget: 1000, actual: 700, committed: 200, forecast: 800 }), { expected: 900, variance: 100, pct: 90, state: "near" });
  assert.equal(budgetVariance({ budget: 1000, actual: 0, committed: 0, forecast: 1200 }).state, "over");
});
test("short rupiah", () => {
  assert.deepEqual([1850000, -39000000, null, 10500000, 200000, 999900].map(shortIDR), ["Rp 1.9M", "−Rp 39M", "—", "Rp 10.5M", "Rp 200K", "Rp 1M"]);
});

const rec = (x = {}) => ({ id: "CSH-0001", txn_date: "2026-10-12", direction: "out", amount: 33000, business_amount: null, flow: "expense", state: "business", company_code: "IEL", project_id: null, category_code: null, description: "x", ...x });
test("only confirmed records count, and deleting or adding one changes the total", () => {
  const list = [rec(), rec({ state: "review", amount: 9e6 }), rec({ state: "removed", amount: 9e6 }), rec({ state: "personal", amount: 9e6 }), rec({ amount: 100000, business_amount: 40000 })];
  assert.equal(actualMonths(actuals(list, []))[0].expense, 73000);
  list[0] = { ...list[0], state: "removed" };
  assert.equal(actualMonths(actuals(list, []))[0].expense, 40000);
});
test("loans, owner money and own transfers are not revenue", () => {
  const list = [rec({ direction: "in", flow: "income", amount: 350000 }), rec({ direction: "in", flow: "financing", amount: 12e6 }), rec({ direction: "in", flow: "owner_in", amount: 1e6 }),
    rec({ direction: "in", flow: "reimbursement", amount: 5000 }), rec({ direction: "in", flow: "transfer", amount: 7e6 })];
  assert.deepEqual(actualMonths(actuals(list, []))[0], { month: "2026-10-01", income: 350000, expense: 0, net: 350000, financing: 12e6, owner: 1e6, reimbursed: 5000, cash: 13355000 });
});
test("the ledger joins in once it is settled", () => {
  const t = { id: "TRX-0001", kind: "expense", status: "approved", company_code: "IEL", project_id: null, category_code: null, amount: 1000, txn_date: "2026-10-30", settled_on: "2026-11-02", description: "x" };
  assert.equal(actuals([], [t]).length, 0);
  assert.equal(actuals([], [{ ...t, status: "paid" }])[0].month, "2026-11-01");
});
test("cash is what people typed in, and unknown until every place has a balance", () => {
  const acc = ["a", "b"].map((id) => ({ id, active: true })), b = (account_id, as_of, balance) => ({ account_id, as_of, balance });
  assert.equal(cashNow(acc, [b("a", "2026-12-01", 5)]).total, null);
  assert.equal(cashNow(acc, [b("a", "2026-12-01", 5), b("a", "2026-12-15", 8), b("b", "2026-12-02", 1)]).total, 9);
});
test("survival revenue is monthly bills over the real margin; a project counts its one-off costs", () => {
  const items = [item({ amount: 600000 }), item({ cadence: "once", project_id: "PRJ", amount: 1000000, start_on: "2027-06-01" })];
  const products = [product({ project_id: "PRJ" })], p = run({ products, items, forecast: [sell("2027-01-01", 10)] });
  assert.deepEqual(survivalRevenue(p, items, "base", 18500), { monthly: 600000, marginPct: 60, revenue: 1000000 });
  const be = projectBreakEven(p, "PRJ", items, 18500);
  assert.deepEqual([be.fixed, be.units, be.planned, be.contribution], [1000000, 17, 10, -400000]);
});
test("half the planned sales bring half the revenue", () => {
  assert.equal(run({ products: [product()], forecast: [sell("2027-01-01", 10)], salesPct: 50 }).totals.revenue, 500000);
});
