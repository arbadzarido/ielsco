"use client";

// 2027 targets for one tiered KPI: the period table (target, forecast, basis, actual, progress), and the two edit forms
// (set a period target; change the baseline or definition). Both forms call database functions that check who may
// edit and require a reason, which is kept in the change history.
import { useState } from "react";
import { useOsMe } from "@/components/os/OsProvider";
import { friendlyError, useDirectory, useMyScope, useQuery } from "@/components/os/data";
import { Badge, ErrorLine, Field, KeyValue, Section, btn, btnPrimary, input, muted, panel } from "@/components/os/ui";
import { personLabel } from "@/lib/os/meta";
import { BASIS_HINT, KPI_STATUS_TONE, TIER_LABEL, actualFor, fmtKpi, periodBounds, score, type KpiMeasure, type KpiTier, type Target, type Value } from "@/lib/os/kpi-plan";
import { cn } from "@/lib/utils";

export interface TieredKpi { id: string; tier: KpiTier; kpi_key: string | null; division_id: string | null; responsible_division_id: string | null; project_id: string | null;
  update_owner_person_id: string | null; unit: string | null; measure: KpiMeasure; direction: "higher" | "lower"; baseline_value: number | null; baseline_date: string | null;
  baseline_note: string | null; business_link: string | null; frequency: string | null; auto_source: string | null; kpi_group: string | null; definition: string | null; data_source: string | null }

export function KpiPlanPanel({ k, values, onChanged }: { k: TieredKpi; values: Value[]; onChanged: () => void }) {
  const { supabase } = useOsMe();
  const dir = useDirectory();
  const { isFounder, managed } = useMyScope();
  const targets = useQuery<Target[]>((s) => s.from("os_kpi_targets").select("kpi_id, period_type, period_label, period_start, period_end, target_value, forecast_value, target_basis, note").eq("kpi_id", k.id).order("period_start"), [k.id]);
  const canEdit = isFounder || (k.tier === "department" && !!k.division_id && managed.has(k.division_id));
  const [t, setT] = useState({ period: "", target: "", forecast: "", reason: "" });
  const [b, setB] = useState({ value: k.baseline_value === null ? "" : String(k.baseline_value), date: k.baseline_date ?? "", note: k.baseline_note ?? "", owner: k.update_owner_person_id ?? "", reason: "" });
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const order = { year: 0, quarter: 1, month: 2 } as const;
  const rows = [...(targets.data ?? [])].sort((x, y) => (x.period_start === y.period_start ? order[x.period_type] - order[y.period_type] : x.period_start < y.period_start ? -1 : 1));

  async function saveTarget() {
    setErr(null); setOk(null);
    try { periodBounds(t.period.trim()); } catch (e) { return setErr((e as Error).message); }
    const target = t.target.trim() === "" ? null : Number(t.target); const forecast = t.forecast.trim() === "" ? null : Number(t.forecast);
    if ((target !== null && !Number.isFinite(target)) || (forecast !== null && !Number.isFinite(forecast))) return setErr("Targets and forecasts are numbers.");
    if (t.reason.trim().length < 3) return setErr("Say why the target changes. The reason is kept in the history.");
    const { error } = await supabase.rpc("os_kpi_set_target", { p_kpi: k.id, p_period: t.period.trim(), p_target: target, p_forecast: forecast, p_reason: t.reason.trim(), p_basis: null });
    if (error) return setErr(friendlyError(error.message));
    setT({ period: "", target: "", forecast: "", reason: "" }); setOk("Target saved. It goes into this week's update for managers."); targets.reload(); onChanged();
  }
  async function saveBaseline() {
    setErr(null); setOk(null);
    if (b.reason.trim().length < 3) return setErr("Say why the baseline changes. The reason is kept in the history.");
    const patch: Record<string, unknown> = { baseline_value: b.value.trim() === "" ? null : Number(b.value), baseline_date: b.date || null, baseline_note: b.note.trim() || null };
    if (isFounder || managed.size) patch.update_owner_person_id = b.owner || null;
    const { error } = await supabase.rpc("os_kpi_update", { p_kpi: k.id, p_patch: patch, p_reason: b.reason.trim() });
    if (error) return setErr(friendlyError(error.message));
    setB({ ...b, reason: "" }); setOk("Baseline saved."); onChanged();
  }

  return (
    <Section title="2027 targets and progress">
      <div className={cn(panel, "mb-3 p-4")}>
        <KeyValue items={[
          { label: "Level", value: `${TIER_LABEL[k.tier]}${k.kpi_group ? ` · ${k.kpi_group}` : ""}` },
          { label: "Responsible division", value: dir?.divisionById.get(k.responsible_division_id ?? k.division_id ?? "")?.name ?? "Founders" },
          { label: "Who logs actuals", value: k.auto_source ? "Automatic from production (founders refresh)" : personLabel(dir?.peopleById ?? new Map(), k.update_owner_person_id) },
          { label: "How it adds up", value: k.measure === "flow" ? "Per period (sum of the values in the period)" : k.measure === "rate" ? "Rate (latest value)" : "Level (latest value)" },
          { label: "Better when", value: k.direction === "lower" ? "Lower" : "Higher" },
          { label: "Baseline", value: k.baseline_value === null ? (k.baseline_note ?? "—") : `${fmtKpi(k.baseline_value, k.unit)}${k.baseline_date ? ` on ${k.baseline_date}` : ""}${k.baseline_note ? ` · ${k.baseline_note}` : ""}` },
          { label: "Why it matters", value: k.business_link ?? "—" },
          { label: "Who can edit", value: k.tier === "department" ? "The division's manager and the founders" : "Founders only" },
        ]} />
      </div>
      <ErrorLine message={err ?? targets.error} />
      {ok && <p className="mb-2 text-sm text-[#22663F]" role="status">{ok}</p>}
      {rows.length ? (
        <div className={cn(panel, "mb-3 overflow-x-auto")}>
          <table className="w-full min-w-[640px] text-sm" data-testid="os-kpi-targets">
            <thead className="border-b border-[#E6E9EE] bg-[#FAFBFC] text-left text-xs text-[#66768A]"><tr>
              <th className="px-3 py-2 font-medium">Period</th><th className="px-3 py-2 text-right font-medium">Target</th><th className="px-3 py-2 font-medium">Basis</th>
              <th className="px-3 py-2 text-right font-medium">Forecast</th><th className="px-3 py-2 text-right font-medium">Actual</th><th className="px-3 py-2 font-medium">Status</th></tr></thead>
            <tbody>{rows.map((r) => {
              const actual = actualFor(values, k.measure, r.period_start, r.period_end);
              const sc = score(actual, r.target_value, k.direction);
              return (
                <tr key={r.period_label} className={cn("border-b border-[#F0F2F5] last:border-0", r.period_type !== "month" && "bg-[#FAFBFC] font-medium")}>
                  <td className="px-3 py-2">{r.period_label}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtKpi(r.target_value, k.unit)}</td>
                  <td className="px-3 py-2 text-xs" title={BASIS_HINT[r.target_basis]}>{r.target_basis}</td>
                  <td className="px-3 py-2 text-right text-xs tabular-nums">{fmtKpi(r.forecast_value, k.unit)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtKpi(actual, k.unit)}</td>
                  <td className="px-3 py-2"><Badge tone={KPI_STATUS_TONE[sc.status]}>{sc.status}{sc.pct !== null ? ` · ${sc.pct}%` : ""}</Badge></td>
                </tr>);
            })}</tbody>
          </table>
        </div>
      ) : <p className={cn("mb-3 text-sm", muted)}>No 2027 targets yet.</p>}
      <p className={cn("mb-3 text-xs", muted)}>Target: what we aim for. Forecast: what the base scenario of the 2027 financial model expects. Founder target and Approved come from recorded decisions; Proposed and Derived still need confirming.</p>
      {canEdit && (
        <div className="grid gap-3 lg:grid-cols-2">
          <div className={cn(panel, "grid gap-3 p-4")} data-testid="os-kpi-set-target">
            <p className="text-sm font-medium">Set or change a target</p>
            <Field label="Period" hint="2027, 2027-Q1 or 2027-01">{(fid) => <input id={fid} className={input} value={t.period} onChange={(e) => setT({ ...t, period: e.target.value })} />}</Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={`Target${k.unit ? ` (${k.unit})` : ""}`}>{(fid) => <input id={fid} inputMode="decimal" className={input} value={t.target} onChange={(e) => setT({ ...t, target: e.target.value })} />}</Field>
              <Field label="Forecast (optional)">{(fid) => <input id={fid} inputMode="decimal" className={input} value={t.forecast} onChange={(e) => setT({ ...t, forecast: e.target.value })} />}</Field>
            </div>
            <Field label="Reason (kept in the history)">{(fid) => <textarea id={fid} rows={2} className={input} value={t.reason} onChange={(e) => setT({ ...t, reason: e.target.value })} />}</Field>
            <div><button type="button" className={btnPrimary} onClick={saveTarget}>Save target</button></div>
          </div>
          <div className={cn(panel, "grid gap-3 p-4")} data-testid="os-kpi-baseline">
            <p className="text-sm font-medium">Baseline and who logs actuals</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Baseline value">{(fid) => <input id={fid} inputMode="decimal" className={input} value={b.value} onChange={(e) => setB({ ...b, value: e.target.value })} />}</Field>
              <Field label="Measured on">{(fid) => <input id={fid} type="date" className={input} value={b.date} onChange={(e) => setB({ ...b, date: e.target.value })} />}</Field>
            </div>
            <Field label="Baseline note">{(fid) => <input id={fid} className={input} value={b.note} onChange={(e) => setB({ ...b, note: e.target.value })} />}</Field>
            <Field label="Who logs actuals">{(fid) => (
              <select id={fid} className={input} value={b.owner} onChange={(e) => setB({ ...b, owner: e.target.value })}>
                <option value="">Nobody named</option>
                {(dir?.people ?? []).filter((p) => p.status === "active").map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </select>)}</Field>
            <Field label="Reason (kept in the history)">{(fid) => <textarea id={fid} rows={2} className={input} value={b.reason} onChange={(e) => setB({ ...b, reason: e.target.value })} />}</Field>
            <div><button type="button" className={btn} onClick={saveBaseline}>Save baseline</button></div>
          </div>
        </div>
      )}
    </Section>
  );
}
