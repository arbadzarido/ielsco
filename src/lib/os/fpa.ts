// Financial planning arithmetic for the Financial Command Center. Pure: no dates from the clock, no data access
// (tests import it with the .ts extension). Amounts are rupiah. The ledger holds what happened; this only plans.
//
// Two rules the whole file follows:
//   * something unknown stays unknown. A cost without an amount is listed in `missing`, never counted as zero quietly.
//   * cash and profit are different lines. A deposit is cash when it arrives and revenue when the service is delivered.

export type Scenario = "conservative" | "base" | "growth";
export const SCENARIOS: Scenario[] = ["conservative", "base", "growth"];
export const SCENARIO_LABEL: Record<Scenario, string> = { conservative: "Conservative", base: "Base", growth: "Growth" };
export type Evidence = "actual" | "committed" | "estimate" | "proposed" | "missing";
export const EVIDENCE_LABEL: Record<Evidence, string> = { actual: "Actual", committed: "Committed", estimate: "Estimate", proposed: "Proposed", missing: "Unknown" };
export const EVIDENCE_HINT: Record<Evidence, string> = {
  actual: "Seen on an invoice, receipt or bank record.",
  committed: "Agreed in writing or already owed.",
  estimate: "Worked out from a source, not from a bill.",
  proposed: "Not approved. It only counts in the scenarios you choose.",
  missing: "We know it exists but not how much it is.",
};

export interface PlanItem {
  id: string; ref?: string | null; company_code: string; division_id: string | null; project_id: string | null; section: string; direction: "out" | "in";
  name: string; vendor: string | null; currency: string; amount: number | null; cadence: "once" | "monthly" | "quarterly" | "yearly"; start_on: string;
  end_on: string | null; due_day: number | null; evidence: Evidence; basis: string | null; essential: boolean; scenarios: Scenario[]; sensitive: boolean;
  owner_person_id: string | null; document_id: string | null; category_code: string | null; status: "active" | "paused" | "ended"; notes: string | null;
  updated_at?: string; updated_by?: string | null;
}
export interface Product {
  id: string; ref?: string | null; company_code: string; project_id: string | null; line: string; name: string;
  class: "revenue" | "acquisition" | "community" | "strategic"; revenue_model: "one_time" | "subscription"; unit: string; price: number | null;
  price_status: "live" | "proposed"; price_source: string | null; recommended_price: number | null; price_low: number | null; price_high: number | null;
  max_discount_pct: number | null; variable_cost: number | null; group_cost: number | null; group_size: number | null; cost_evidence: Evidence;
  cost_basis: string | null; fee_pct: number; fee_flat: number; cac: number | null; cac_basis: string | null; upfront_pct: number; balance_by: string | null;
  recognise: "sale" | "spread" | "delivery"; spread_months: number | null; delivery_on: string | null; cost_on: string | null; opening_units: number;
  opening_collected: number; capacity: number | null; channels: string | null; upsell: string | null; notes: string | null; owner_person_id: string | null;
  active: boolean; sort: number; updated_at?: string; updated_by?: string | null;
}
export interface ForecastCell { product_id: string; scenario: Scenario; month: string; units: number }
export interface Assumption {
  key: string; label: string; unit: "idr" | "pct" | "number" | "date"; conservative: number | null; base: number | null; growth: number | null;
  evidence: Evidence; basis: string | null; sort: number;
}
export interface PayMonth { month: string; company_code: string; scenario: Scenario; proposed: number; committed: number; paid: number }

const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
const n0 = (v: unknown) => Number(v ?? 0) || 0;

// ── Months ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export const monthOf = (d: string) => `${d.slice(0, 7)}-01`;
export function addMonth(m: string, n: number): string {
  const t = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1 + n;
  return `${String(Math.floor(t / 12)).padStart(4, "0")}-${String((t % 12) + 1).padStart(2, "0")}-01`;
}
export const monthsFrom = (start: string, n: number) => Array.from({ length: n }, (_, i) => addMonth(monthOf(start), i));
export const monthDiff = (a: string, b: string) =>
  (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
export const monthLabel = (m: string) =>
  new Date(`${m.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });

// ── Assumptions and currency ───────────────────────────────────────────────────────────────────────────────────────
export function assume(list: Assumption[], key: string, s: Scenario, fallback = 0): number {
  const a = list.find((x) => x.key === key);
  const v = a ? num(a[s]) ?? num(a.base) : null;
  return v === null || !Number.isFinite(v) ? fallback : v;
}
/** Rupiah for an amount in its own currency; null when the amount or the rate isn't known. Only USD has a kept rate. */
export function toIDR(amount: number | null, currency: string, usdIdr: number): number | null {
  if (amount === null || amount === undefined) return null;
  if (currency === "IDR") return Math.round(Number(amount));
  if (currency === "USD" && usdIdr > 0) return Math.round(Number(amount) * usdIdr);
  return null;
}

// ── Costs and obligations ──────────────────────────────────────────────────────────────────────────────────────────
/** Is this line billed in the month? Quarterly and yearly lines count from the month they start. */
export function dueIn(i: Pick<PlanItem, "cadence" | "start_on" | "end_on" | "status">, month: string): boolean {
  if (i.status !== "active") return false;
  const k = monthDiff(monthOf(i.start_on), month);
  if (k < 0 || (i.end_on && month > monthOf(i.end_on))) return false;
  return i.cadence === "once" ? k === 0 : i.cadence === "monthly" ? true : i.cadence === "quarterly" ? k % 3 === 0 : k % 12 === 0;
}
/** What a recurring line costs per month on average. One-off lines have no monthly cost. */
export function monthlyCost(i: Pick<PlanItem, "cadence" | "amount" | "currency">, usdIdr: number): number | null {
  const v = toIDR(i.amount, i.currency, usdIdr);
  if (v === null) return null;
  return i.cadence === "monthly" ? v : i.cadence === "quarterly" ? Math.round(v / 3) : i.cadence === "yearly" ? Math.round(v / 12) : 0;
}
export const isOperating = (i: Pick<PlanItem, "section">) => i.section !== "financing";

export interface RunRate { actual: number; committed: number; estimate: number; proposed: number; essential: number; current: number; missing: PlanItem[] }
/** The monthly cost of staying open in one month, split by how sure we are. `current` leaves proposals out. */
export function runRate(items: PlanItem[], month: string, usdIdr: number, company?: string): RunRate {
  const r: RunRate = { actual: 0, committed: 0, estimate: 0, proposed: 0, essential: 0, current: 0, missing: [] };
  for (const i of items) {
    if ((company && i.company_code !== company) || i.direction !== "out" || !isOperating(i) || i.status !== "active" || i.cadence === "once") continue;
    if (monthOf(i.start_on) > month || (i.end_on && monthOf(i.end_on) < month)) continue;
    const v = monthlyCost(i, usdIdr);
    if (v === null || i.evidence === "missing") { r.missing.push(i); continue; }
    r[i.evidence] += v;
    if (i.evidence !== "proposed") { r.current += v; if (i.essential) r.essential += v; }
  }
  return r;
}

export interface Obligation {
  key: string; date: string; month: string; name: string; company_code: string; amount: number | null; direction: "out" | "in"; evidence: Evidence;
  section: string; item?: PlanItem;
}
const lastDay = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
/** Everything that falls due, month by month, for the obligations calendar. */
export function obligations(items: PlanItem[], months: string[], usdIdr: number): Obligation[] {
  const out: Obligation[] = [];
  for (const m of months) for (const i of items) {
    if (!dueIn(i, m)) continue;
    const day = i.cadence === "once" ? Number(i.start_on.slice(8, 10)) : Math.min(i.due_day ?? 1, lastDay(m));
    out.push({
      key: `${i.id}:${m}`, date: `${m.slice(0, 8)}${String(day).padStart(2, "0")}`, month: m, name: i.name, company_code: i.company_code,
      amount: toIDR(i.amount, i.currency, usdIdr), direction: i.direction, evidence: i.evidence, section: i.section, item: i,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

// ── Unit economics ─────────────────────────────────────────────────────────────────────────────────────────────────
type CostShape = Pick<Product, "variable_cost" | "group_cost" | "group_size" | "fee_pct" | "fee_flat">;
export interface UnitEconomics {
  price: number | null; fee: number; direct: number | null; contribution: number | null; marginPct: number | null; breakEvenPrice: number | null;
  maxDiscountPct: number | null; afterCac: number | null; groupBreakEven: number | null;
}
/** One sale. `fill` is how many customers share a group (a class); it defaults to a full group.
 * breakEvenPrice is the lowest price that still covers direct cost and the payment fee. */
export function unitEconomics(p: CostShape & { cac?: number | null }, price: number | null, fill?: number): UnitEconomics {
  const grouped = p.group_cost !== null && p.group_cost !== undefined;
  const known = p.variable_cost !== null || grouped;
  const share = grouped ? Number(p.group_cost) / Math.max(1, fill ?? p.group_size ?? 1) : 0;
  const direct = known ? n0(p.variable_cost) + share : null;
  const pct = n0(p.fee_pct) / 100;
  const fee = price === null ? 0 : price * pct + (price > 0 ? n0(p.fee_flat) : 0);
  const contribution = price === null || direct === null ? null : Math.round(price - fee - direct);
  const breakEvenPrice = direct === null ? null : Math.ceil((direct + n0(p.fee_flat)) / (1 - pct));
  const perHead = price === null ? null : price - fee - n0(p.variable_cost);
  return {
    price, fee: Math.round(fee), direct: direct === null ? null : Math.round(direct), contribution, breakEvenPrice,
    marginPct: contribution === null || !price ? null : (contribution / price) * 100,
    maxDiscountPct: breakEvenPrice === null || !price ? null : Math.max(0, (1 - breakEvenPrice / price) * 100),
    afterCac: contribution === null || p.cac === null || p.cac === undefined ? null : contribution - Number(p.cac),
    groupBreakEven: grouped && perHead !== null && perHead > 0 ? Math.ceil(Number(p.group_cost) / perHead) : null,
  };
}
/** The price that leaves `marginPct` after direct cost and fees, rounded up to a clean step. */
export function priceForMargin(p: CostShape, marginPct: number, fill?: number, step = 1000): number | null {
  const { direct } = unitEconomics(p, 0, fill);
  const left = 1 - n0(p.fee_pct) / 100 - marginPct / 100;
  return direct === null || left <= 0 ? null : Math.ceil((direct + n0(p.fee_flat)) / left / step) * step;
}
/** Units to cover a fixed cost. null = contribution unknown. Infinity = each sale loses money, so volume never helps. */
export function breakEvenUnits(fixed: number, contribution: number | null): number | null {
  if (contribution === null) return null;
  return fixed <= 0 ? 0 : contribution <= 0 ? Infinity : Math.ceil(fixed / contribution);
}
/** Customers needed each month to cover a monthly cost with one product alone. */
export function monthlyTarget(p: Product, monthlyCostIDR: number, fill?: number): { units: number | null; revenue: number | null } {
  const units = breakEvenUnits(monthlyCostIDR, unitEconomics(p, p.price, fill).contribution);
  return { units, revenue: units === null || !Number.isFinite(units) || p.price === null ? null : units * Number(p.price) };
}

// ── The 12-month projection ────────────────────────────────────────────────────────────────────────────────────────
export interface ProductMonth { units: number; serving: number; revenue: number; direct: number; fees: number; cashIn: number; cashDirect: number }
export interface MonthRow {
  month: string; sales: number; revenue: number; direct: number; fees: number; grossProfit: number; opex: number; pay: number; contingency: number;
  tax: number; result: number; cashFromCustomers: number; financingIn: number; cashIn: number; cashOut: number; financingOut: number; net: number; closing: number;
}
const FLOWS = ["sales", "revenue", "direct", "fees", "grossProfit", "opex", "pay", "contingency", "tax", "result", "cashFromCustomers", "financingIn",
  "cashIn", "cashOut", "financingOut", "net"] as const;
export interface LineTotal {
  product: Product; units: number; revenue: number; direct: number | null; fees: number; contribution: number | null; cashIn: number; byMonth: ProductMonth[];
}
export interface Projection {
  months: string[]; rows: MonthRow[]; lines: LineTotal[]; totals: MonthRow; opening: number; openingKnown: boolean; lowest: number; lowestMonth: string;
  capitalNeeded: number; breakEvenMonth: string | null; cashPositiveMonth: string | null; runwayMonths: number | null; reserve: number; missing: string[];
}
export interface ProjectionInput {
  scenario: Scenario; start: string; count?: number; company?: string | null; products: Product[]; forecast: ForecastCell[]; items: PlanItem[];
  pay: PayMonth[]; assumptions: Assumption[]; opening: number | null;
  /** Percent of the planned sales that happen: 100 = as planned. For "what if we miss the target". */
  salesPct?: number;
}

/** Units, revenue, cost and cash of one product, month by month. */
export function projectProduct(p: Product, months: string[], unitsFor: (m: string) => number, churnPct: number): ProductMonth[] {
  const rows: ProductMonth[] = months.map(() => ({ units: 0, serving: 0, revenue: 0, direct: 0, fees: 0, cashIn: 0, cashDirect: 0 }));
  const last = months.length - 1;
  const at = (m: string) => Math.min(Math.max(monthDiff(months[0], m), 0), last); // a date before the window lands in its first month
  const price = n0(p.price);
  const fee = (amount: number, sales: number) => amount * (n0(p.fee_pct) / 100) + (amount > 0 ? sales * n0(p.fee_flat) : 0);
  const groups = (n: number) => (p.group_cost !== null && n > 0 ? Math.ceil(n / Math.max(1, n0(p.group_size))) * n0(p.group_cost) : 0);

  if (p.revenue_model === "subscription") {
    let serving = n0(p.opening_units);
    months.forEach((m, k) => {
      const units = unitsFor(m), r = rows[k];
      serving = serving * (1 - churnPct / 100) + units;
      r.units = units; r.serving = serving; r.revenue = r.cashIn = serving * price;
      r.direct = r.cashDirect = serving * n0(p.variable_cost) + groups(serving);
      r.fees = fee(r.revenue, serving);
    });
    return rows;
  }

  const balanceAt = p.balance_by ? at(monthOf(p.balance_by)) : 0;
  /** Spread an amount in equal parts over the months up to the one the balance is due. */
  const instalments = (from: number, amount: number) => {
    if (amount <= 0) return;
    const start = Math.min(from, last), end = Math.max(start, balanceAt);
    for (let j = start; j <= end; j++) { const part = amount / (end - start + 1); rows[j].cashIn += part; rows[j].fees += fee(part, 0); }
  };
  let delivered = 0;
  const earn = (k: number, units: number) => {
    if (p.recognise === "delivery") { delivered += units; return; }
    const n = p.recognise === "spread" ? Math.max(1, n0(p.spread_months)) : 1;
    for (let j = 0; j < n && k + j <= last; j++) {
      const r = rows[k + j], cost = (units * n0(p.variable_cost)) / n + (j === 0 ? groups(units) : 0);
      r.revenue += (units * price) / n; r.direct += cost; r.cashDirect += cost; r.serving += units;
    }
  };
  const open = n0(p.opening_units);
  if (open > 0) { instalments(0, open * price - n0(p.opening_collected)); earn(0, open); }
  months.forEach((m, k) => {
    const units = unitsFor(m);
    if (units <= 0) return;
    const value = units * price, now = k >= balanceAt ? value : value * (n0(p.upfront_pct) / 100);
    rows[k].units += units; rows[k].cashIn += now; rows[k].fees += fee(now, units);
    instalments(k + 1, value - now);
    earn(k, units);
  });
  if (p.recognise === "delivery" && delivered > 0 && p.delivery_on && monthDiff(months[0], p.delivery_on) <= last) {
    const r = rows[at(monthOf(p.delivery_on))], cost = delivered * n0(p.variable_cost) + groups(delivered);
    r.revenue += delivered * price; r.direct += cost; r.serving = delivered;
    rows[at(monthOf(p.cost_on ?? p.delivery_on))].cashDirect += cost;
  }
  return rows;
}

export function project(input: ProjectionInput): Projection {
  const { scenario, company } = input;
  const months = monthsFrom(input.start, input.count ?? 12);
  const mine = (x: { company_code: string }) => !company || x.company_code === company;
  const usd = assume(input.assumptions, "model.usd_idr", scenario);
  const churn = assume(input.assumptions, "model.churn_pct", scenario);
  const contingencyPct = assume(input.assumptions, "model.contingency_pct", scenario);
  const taxPct = assume(input.assumptions, "model.tax_pct", scenario);
  const units = new Map(input.forecast.filter((f) => f.scenario === scenario).map((f) => [`${f.product_id}:${f.month.slice(0, 7)}`, Number(f.units)]));
  const missing: string[] = [];

  const lines: LineTotal[] = input.products.filter((p) => p.active && mine(p)).map((product) => {
    const byMonth = projectProduct(product, months, (m) => (units.get(`${product.id}:${m.slice(0, 7)}`) ?? 0) * ((input.salesPct ?? 100) / 100), churn);
    const sum = (k: keyof ProductMonth) => byMonth.reduce((a, r) => a + r[k], 0);
    const sold = sum("units") + n0(product.opening_units);
    const costKnown = product.variable_cost !== null || product.group_cost !== null;
    if (sold > 0 && !costKnown) missing.push(`${product.name}: cost per ${product.unit}`);
    if (sold > 0 && product.price === null) missing.push(`${product.name}: price`);
    const revenue = sum("revenue"), direct = sum("direct"), fees = sum("fees");
    return { product, units: sold, revenue, direct: costKnown ? direct : null, fees, contribution: costKnown ? revenue - direct - fees : null, cashIn: sum("cashIn"), byMonth };
  });

  const items = input.items.filter((i) => i.status === "active" && mine(i) && i.scenarios.includes(scenario));
  for (const i of items) if (toIDR(i.amount, i.currency, usd) === null && months.some((m) => dueIn(i, m))) missing.push(i.name);

  let cash = input.opening ?? 0;
  const rows: MonthRow[] = months.map((month, k) => {
    const t = (f: keyof ProductMonth) => lines.reduce((a, l) => a + l.byMonth[k][f], 0);
    const due = items.filter((i) => dueIn(i, month));
    const total = (f: (i: PlanItem) => boolean) => due.filter(f).reduce((a, i) => a + (toIDR(i.amount, i.currency, usd) ?? 0), 0);
    const opex = total((i) => i.direction === "out" && isOperating(i));
    const financingIn = total((i) => i.direction === "in"), financingOut = total((i) => i.direction === "out" && !isOperating(i));
    const pay = input.pay.filter((x) => mine(x) && x.scenario === scenario && x.month.slice(0, 7) === month.slice(0, 7)).reduce((a, x) => a + Number(x.proposed), 0);
    const revenue = t("revenue"), direct = t("direct"), fees = t("fees"), cashFromCustomers = t("cashIn");
    const contingency = (opex + pay) * (contingencyPct / 100), tax = revenue * (taxPct / 100);
    const grossProfit = revenue - direct - fees, result = grossProfit - opex - pay - contingency - tax;
    const cashIn = cashFromCustomers + financingIn, cashOut = t("cashDirect") + fees + opex + pay + contingency + tax;
    const net = cashIn - cashOut - financingOut;
    cash += net;
    return { month, sales: t("units"), revenue, direct, fees, grossProfit, opex, pay, contingency, tax, result, cashFromCustomers, financingIn, cashIn, cashOut, financingOut, net, closing: cash };
  });
  const totals = { month: "Total", closing: cash } as MonthRow;
  for (const key of FLOWS) totals[key] = rows.reduce((a, r) => a + r[key], 0);

  const low = rows.reduce((a, r) => (r.closing < a.closing ? r : a), rows[0]);
  // Break-even is the first month from which the rest of the period never adds up to a loss again, so one good month
  // (a programme being delivered) doesn't count as "broke even" when the months after it lose money.
  const settles = (key: "result" | "net") => rows.find((r, k) => {
    if (r[key] < 0 || r.revenue + r.cashFromCustomers <= 0) return false;
    let run = 0;
    return rows.slice(k).every((x) => (run += x[key]) >= 0);
  })?.month ?? null;
  const out = rows.findIndex((r) => r.closing < 0);
  const fixed = rows.reduce((a, r) => a + r.opex + r.pay + r.contingency, 0) / Math.max(1, rows.length);
  return {
    months, rows, lines, totals, opening: input.opening ?? 0, openingKnown: input.opening !== null, lowest: low.closing, lowestMonth: low.month,
    capitalNeeded: Math.round(Math.max(0, -low.closing)), breakEvenMonth: settles("result"), cashPositiveMonth: settles("net"),
    runwayMonths: out === -1 ? null : out, reserve: Math.round(fixed * assume(input.assumptions, "model.reserve_months", scenario)), missing: [...new Set(missing)],
  };
}

// ── Investments ────────────────────────────────────────────────────────────────────────────────────────────────────
export interface Investment {
  id: string; ref?: string | null; company_code: string; project_id: string | null; name: string; kind: string; upfront_cost: number | null; monthly_cost: number;
  months: number; unit: string; contribution: number | null; units_worst: number | null; units_base: number | null; units_best: number | null;
  actual_cost: number | null; actual_units: number | null; measurable: boolean; strategic_value: string | null; attribution: string | null;
  evidence: Evidence; basis: string | null; status: string; owner_person_id: string | null; updated_at?: string; updated_by?: string | null;
}
export interface Roi { cost: number | null; value: number | null; net: number | null; roiPct: number | null; breakEven: number | null; paybackMonths: number | null }
/** Return from sales that can be traced to it. Work marked not measurable gets no ROI rather than a made-up one. */
export function roi(i: Pick<Investment, "upfront_cost" | "monthly_cost" | "months" | "contribution" | "measurable">, units: number | null): Roi {
  const cost = i.upfront_cost === null ? null : Number(i.upfront_cost) + n0(i.monthly_cost) * n0(i.months);
  const each = num(i.contribution);
  const none: Roi = { cost, value: null, net: null, roiPct: null, breakEven: null, paybackMonths: null };
  if (!i.measurable) return none;
  const breakEven = cost === null ? null : breakEvenUnits(cost, each);
  if (cost === null || each === null || units === null) return { ...none, breakEven };
  const value = Number(units) * each, perMonth = value / Math.max(1, n0(i.months)) - n0(i.monthly_cost);
  return {
    cost, value, net: value - cost, roiPct: cost > 0 ? ((value - cost) / cost) * 100 : null, breakEven,
    paybackMonths: perMonth > 0 ? Math.ceil((Number(i.upfront_cost) / perMonth) * 10) / 10 : null,
  };
}

// ── Budgets ────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface Variance { expected: number; variance: number; pct: number; state: "under" | "near" | "over" }
/** Expected final cost (the owner's forecast, or what is already spent and committed if higher) against the budget. */
export function budgetVariance(b: { budget: number; actual: number; committed: number; forecast: number | null }): Variance {
  const used = n0(b.actual) + n0(b.committed), expected = Math.max(used, n0(b.forecast)), budget = n0(b.budget);
  const pct = budget > 0 ? Math.round((expected / budget) * 100) : 0;
  return { expected, variance: budget - expected, pct, state: expected > budget ? "over" : pct >= 85 ? "near" : "under" };
}

/** Compact rupiah for tiles and charts: Rp 1.8M, Rp 350K. */
export function shortIDR(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "—";
  const v = Number(n), a = Math.abs(v), sign = v < 0 ? "−" : "";
  const [div, unit, digits] = a >= 1e9 ? [1e9, "B", 2] : a >= 999.5e3 ? [1e6, "M", a >= 1e8 ? 0 : 1] : a >= 1e3 ? [1e3, "K", 0] : [1, "", 0];
  return `${sign}Rp ${String(Number((a / div).toFixed(digits)))}${unit}`;
}

// ── What really happened: cash records plus the ledger ─────────────────────────────────────────────────────────────
export type RecordFlow = "income" | "expense" | "reimbursement" | "financing" | "owner_in" | "owner_out" | "transfer";
export type RecordState = "business" | "review" | "personal" | "removed";
export const FLOW_LABEL: Record<RecordFlow, string> = {
  income: "Income", expense: "Expense", reimbursement: "Reimbursement", financing: "Loan or investment", owner_in: "Owner put money in",
  owner_out: "Owner took money out", transfer: "Between own accounts",
};
export const STATE_LABEL: Record<RecordState, string> = { business: "Business", review: "Needs review", personal: "Personal", removed: "Deleted" };
export interface CashRecord {
  id: string; ref: string | null; txn_date: string; direction: "in" | "out"; amount: number; business_amount: number | null; flow: RecordFlow; state: RecordState;
  likely: "business" | "personal" | null; company_code: string; project_id: string | null; category_code: string | null; tag: string | null; description: string;
  reference: string | null; source: string; note: string | null; document_id: string | null; sensitive: boolean; updated_at?: string; updated_by?: string | null;
}
export interface LedgerLine { id: string; kind: string; status: string; company_code: string; project_id: string | null; category_code: string | null; amount: number; txn_date: string; settled_on: string | null; description: string }
/** One settled line, whichever list it came from. `signed` is positive when it helps the company's cash. */
export interface Actual { id: string; date: string; month: string; company_code: string; project_id: string | null; category_code: string | null; flow: RecordFlow; direction: "in" | "out"; amount: number; description: string; group: string | null }
/** Only confirmed business records and settled ledger lines. Anything waiting, personal or deleted is left out. */
export function actuals(records: CashRecord[], ledger: LedgerLine[]): Actual[] {
  const a: Actual[] = records.filter((r) => r.state === "business" && r.flow !== "transfer").map((r) => ({
    id: r.id, date: r.txn_date, month: monthOf(r.txn_date), company_code: r.company_code, project_id: r.project_id, category_code: r.category_code, flow: r.flow,
    direction: r.direction, amount: Number(r.business_amount ?? r.amount), description: r.description, group: r.tag,
  }));
  for (const t of ledger) {
    if (!["paid", "received", "reconciled"].includes(t.status)) continue;
    const date = t.settled_on ?? t.txn_date, income = t.kind === "income";
    a.push({ id: t.id, date, month: monthOf(date), company_code: t.company_code, project_id: t.project_id, category_code: t.category_code,
      flow: t.category_code === "financing" || t.category_code === "loan_repayment" ? "financing" : income ? "income" : "expense", direction: income ? "in" : "out", amount: Number(t.amount), description: t.description, group: null });
  }
  return a.sort((x, y) => y.date.localeCompare(x.date));
}
export interface ActualMonth { month: string; income: number; expense: number; net: number; financing: number; owner: number; reimbursed: number; cash: number }
/** Income and expenses make the business result. Loans, owner money and reimbursements are shown apart: they are cash,
 * not revenue or cost. A refund of an expense (an expense line coming in) reduces the expense. */
export function actualMonths(list: Actual[], months?: string[]): ActualMonth[] {
  const keys = months ?? [...new Set(list.map((a) => a.month))].sort();
  return keys.map((month) => {
    const r = { month, income: 0, expense: 0, net: 0, financing: 0, owner: 0, reimbursed: 0, cash: 0 };
    for (const a of list) {
      if (a.month !== month) continue;
      const s = a.direction === "in" ? a.amount : -a.amount;
      r.cash += s;
      if (a.flow === "income") r.income += s; else if (a.flow === "expense") r.expense -= s; else if (a.flow === "financing") r.financing += s;
      else if (a.flow === "reimbursement") r.reimbursed += s; else r.owner += s;
    }
    r.net = r.income - r.expense;
    return r;
  });
}

export interface Account { id: string; company_code: string; name: string; kind: string; institution: string | null; active: boolean }
export interface Balance { id: string; account_id: string; as_of: string; balance: number; source: string; updated_at?: string }
/** The cash people typed in: the newest balance of each place money sits. null until every place has one. */
export function cashNow(accounts: Account[], balances: Balance[]): { total: number | null; rows: { account: Account; balance: Balance | null }[] } {
  const rows = accounts.filter((a) => a.active).map((account) => ({
    account, balance: balances.filter((b) => b.account_id === account.id).sort((x, y) => y.as_of.localeCompare(x.as_of))[0] ?? null,
  }));
  return { rows, total: rows.length && rows.every((r) => r.balance) ? rows.reduce((a, r) => a + Number(r.balance!.balance), 0) : null };
}

/** Revenue needed each month to pay the monthly bills, at the margin this scenario's everyday sales leave. A programme
 * delivered once (GIF) is left out: its money goes to its own costs first. */
export function survivalRevenue(p: Projection, items: PlanItem[], scenario: Scenario, usdIdr: number, company?: string | null): { monthly: number; marginPct: number | null; revenue: number | null } {
  const ids = items.filter((i) => i.direction === "out" && isOperating(i) && i.status === "active" && i.cadence !== "once" && i.scenarios.includes(scenario) && (!company || i.company_code === company));
  const last = p.months[p.months.length - 1];
  const bills = ids.filter((i) => monthOf(i.start_on) <= last && (!i.end_on || i.end_on >= last)).reduce((a, i) => a + (monthlyCost(i, usdIdr) ?? 0), 0);
  const monthly = bills + (p.rows[p.rows.length - 1]?.pay ?? 0);
  const sold = p.lines.filter((l) => l.revenue > 0 && l.contribution !== null && l.product.recognise !== "delivery");
  const revenue = sold.reduce((a, l) => a + l.revenue, 0), left = sold.reduce((a, l) => a + (l.contribution ?? 0), 0);
  const marginPct = revenue > 0 ? (left / revenue) * 100 : null;
  return { monthly: Math.round(monthly), marginPct, revenue: marginPct === null || marginPct <= 0 ? null : Math.round(monthly / (marginPct / 100)) };
}
/** Break-even for a project with one-off costs: how many of its best product must sell once the other seats are counted. */
export function projectBreakEven(p: Projection, projectId: string, items: PlanItem[], usdIdr: number): { fixed: number; missing: string[]; others: number; best: LineTotal | null; units: number | null; planned: number; contribution: number } {
  const own = items.filter((i) => i.project_id === projectId && i.status === "active" && i.direction === "out" && i.cadence === "once");
  const fixed = own.reduce((a, i) => a + (toIDR(i.amount, i.currency, usdIdr) ?? 0), 0);
  const lines = p.lines.filter((l) => l.product.project_id === projectId && l.product.price !== null && l.contribution !== null);
  const each = (l: LineTotal) => unitEconomics(l.product, l.product.price).contribution ?? 0;
  const best = [...lines].sort((a, b) => each(b) - each(a))[0] ?? null;
  const others = lines.filter((l) => l !== best).reduce((a, l) => a + each(l) * l.units, 0);
  return { fixed, missing: own.filter((i) => toIDR(i.amount, i.currency, usdIdr) === null).map((i) => i.name), others, best,
    units: best ? breakEvenUnits(fixed - others, each(best)) : null, planned: best?.units ?? 0, contribution: lines.reduce((a, l) => a + (l.contribution ?? 0), 0) - fixed };
}
