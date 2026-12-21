// 2027 KPI framework helpers: tiers, periods, progress and status (shared by the KPI dashboard and its tests).
// The database stores targets per period (os_kpi_targets) and actual values (os_kpi_values); everything here is
// presentation logic only. Permissions are enforced in the database (migration 20270124000000).

export type KpiTier = "organization" | "project" | "department";
export type KpiMeasure = "level" | "flow" | "rate";
export type KpiStatus = "On track" | "At risk" | "Off track" | "No data" | "No target";
export type TargetBasis = "Founder target" | "Approved" | "Proposed" | "Manager-set" | "Derived";

export const TIER_LABEL: Record<KpiTier, string> = { organization: "Organisation", project: "Project", department: "Department" };
export const BASIS_HINT: Record<TargetBasis, string> = {
  "Founder target": "Set by the founders as a strategic target.",
  Approved: "Approved earlier in a recorded decision.",
  Proposed: "A proposal: confirm or change it.",
  "Manager-set": "Set by the division's manager.",
  Derived: "Worked out from the plan or the financial model, not set directly.",
};

export interface Target { kpi_id: string; period_type: "year" | "quarter" | "month"; period_label: string; period_start: string; period_end: string;
  target_value: number | null; forecast_value: number | null; target_basis: TargetBasis; note: string | null }
export interface Value { kpi_id: string; period_label: string; period_end: string; value: number }

/** "2027", "2027-Q1" or "2027-01" for a period type and a date inside it. */
export function periodLabel(type: "year" | "quarter" | "month", date: string): string {
  const y = date.slice(0, 4);
  const m = Number(date.slice(5, 7));
  if (type === "year") return y;
  if (type === "quarter") return `${y}-Q${Math.floor((m - 1) / 3) + 1}`;
  return `${y}-${String(m).padStart(2, "0")}`;
}

/** First and last day of a period label. Throws for anything that isn't 2027, 2027-Q1 or 2027-01. */
export function periodBounds(label: string): { type: "year" | "quarter" | "month"; start: string; end: string } {
  const pad = (n: number) => String(n).padStart(2, "0");
  const last = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  let mt = /^(\d{4})$/.exec(label);
  if (mt) return { type: "year", start: `${mt[1]}-01-01`, end: `${mt[1]}-12-31` };
  mt = /^(\d{4})-Q([1-4])$/.exec(label);
  if (mt) { const y = Number(mt[1]); const s = (Number(mt[2]) - 1) * 3 + 1; return { type: "quarter", start: `${y}-${pad(s)}-01`, end: `${y}-${pad(s + 2)}-${last(y, s + 2)}` }; }
  mt = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(label);
  if (mt) { const y = Number(mt[1]); const m = Number(mt[2]); return { type: "month", start: `${y}-${pad(m)}-01`, end: `${y}-${pad(m)}-${last(y, m)}` }; }
  throw new Error("Period must look like 2027, 2027-Q1 or 2027-01");
}

/** The actual for a period: the latest value inside it for levels and rates, the sum of values inside it for flows. */
export function actualFor(values: Value[], measure: KpiMeasure, start: string, end: string): number | null {
  const inside = values.filter((v) => v.period_end >= start && v.period_end <= end);
  if (measure === "flow") return inside.length ? inside.reduce((s, v) => s + Number(v.value), 0) : null;
  const upto = values.filter((v) => v.period_end <= end).sort((a, b) => (a.period_end < b.period_end ? 1 : -1));
  return upto.length ? Number(upto[0].value) : null;
}

/** Progress in percent (direction-aware) and status: ≥ 90% on track, ≥ 70% at risk, otherwise off track. */
export function score(actual: number | null, target: number | null, direction: "higher" | "lower" = "higher"): { pct: number | null; status: KpiStatus } {
  if (actual === null || actual === undefined) return { pct: null, status: "No data" };
  if (target === null || target === undefined || target === 0) return { pct: null, status: "No target" };
  const pct = direction === "lower" ? (actual === 0 ? 100 : Math.round((1000 * target) / actual) / 10) : Math.round((1000 * actual) / target) / 10;
  return { pct, status: pct >= 90 ? "On track" : pct >= 70 ? "At risk" : "Off track" };
}

/** The target that applies to a date: the month's, else (for levels and rates) the quarter's or the year's. */
export function targetFor(targets: Target[], measure: KpiMeasure, date: string): Target | null {
  const inMonth = targets.find((t) => t.period_type === "month" && t.period_start <= date && t.period_end >= date);
  if (inMonth) return inMonth;
  if (measure === "flow") return null;
  return targets.find((t) => t.period_type === "quarter" && t.period_start <= date && t.period_end >= date)
    ?? targets.find((t) => t.period_type === "year" && t.period_start <= date && t.period_end >= date) ?? null;
}

/** Compact number for dashboards: Rp and counts with k / M / B. */
export function fmtKpi(v: number | null | undefined, unit: string | null): string {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return "—";
  const n = Number(v);
  if (unit === "%") return `${Math.round(n * 10) / 10}%`;
  if (unit === "Yes/No") return n >= 1 ? "Yes" : "No";
  const abs = Math.abs(n);
  const short = abs >= 1e9 ? `${Math.round(n / 1e8) / 10}B` : abs >= 1e6 ? `${Math.round(n / 1e5) / 10}M` : abs >= 1e4 ? `${Math.round(n / 100) / 10}k` : `${Math.round(n * 10) / 10}`;
  return unit === "IDR" ? `Rp${short}` : short;
}

export const KPI_STATUS_TONE: Record<KpiStatus, "green" | "amber" | "red" | "neutral"> = {
  "On track": "green", "At risk": "amber", "Off track": "red", "No data": "neutral", "No target": "neutral",
};

/** Monday of the week (ISO) for a yyyy-mm-dd date. */
export function weekOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}
