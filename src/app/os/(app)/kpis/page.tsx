"use client";

import Link from "next/link";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Lock, Search } from "lucide-react";
import { friendlyError, useDirectory, useMyScope, useQuery } from "@/components/os/data";
import { useOsMe } from "@/components/os/OsProvider";
import { Badge, Empty, ErrorLine, Loading, PageTitle, RowList, Select, Stat, StatusBadge, Tabs, btn, input, muted } from "@/components/os/ui";
import { WORKSPACES, companyName, personLabel } from "@/lib/os/meta";
import { KPI_STATUS_TONE, TIER_LABEL, actualFor, fmtKpi, score, targetFor, type KpiMeasure, type KpiStatus, type Target, type Value } from "@/lib/os/kpi-plan";
import { cn } from "@/lib/utils";

// ── 2027 dashboard (tiered KPIs) ────────────────────────────────────────────────────────────────────────────────────
type Row = { id: string; kpi_key: string; tier: "organization" | "project" | "department"; company_code: string; project_id: string | null; division_id: string | null;
  responsible_division_id: string | null; update_owner_person_id: string | null; name: string; kpi_group: string | null; unit: string | null; measure: KpiMeasure;
  direction: "higher" | "lower"; frequency: string | null; sensitivity: string; baseline_value: number | null; target_status: string | null; auto_source: string | null };

const TABS = [
  { key: "organization", label: "Organisation" }, { key: "project", label: "Projects" }, { key: "department", label: "Departments" },
  { key: "channels", label: "Channels" }, { key: "dictionary", label: "KPI Dictionary" },
];
const PROJECTS: { id: string; label: string }[] = [
  { id: "PRJ-0032", label: "IELS Circle" }, { id: "PRJ-0033", label: "GIF Summer 2027" }, { id: "PRJ-0037", label: "Elco AI" },
  { id: "PRJ-0038", label: "Elcourse" }, { id: "PRJ-0043", label: "Step Up: Global Internship" },
];
const MONTHS = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, "0")}`);
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });

function defaultMonth() {
  const now = new Date().toISOString().slice(0, 7);
  return MONTHS.includes(now) ? now : MONTHS[0];
}

function Dashboard({ tab }: { tab: string }) {
  const dir = useDirectory();
  const { supabase } = useOsMe();
  const { isFounder, managed } = useMyScope();
  const [note, setNote] = useState<string | null>(null);
  const [month, setMonth] = useState(defaultMonth());
  const [project, setProject] = useState("");
  const [division, setDivision] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const rows = useQuery<Row[]>((s) => s.from("os_kpi_scoreboard").select("id, kpi_key, tier, company_code, project_id, division_id, responsible_division_id, update_owner_person_id, name, kpi_group, unit, measure, direction, frequency, sensitivity, baseline_value, target_status, auto_source").order("kpi_key"), []);
  const targets = useQuery<Target[]>((s) => s.from("os_kpi_targets").select("kpi_id, period_type, period_label, period_start, period_end, target_value, forecast_value, target_basis, note"), []);
  const values = useQuery<Value[]>((s) => s.from("os_kpi_values").select("kpi_id, period_label, period_end, value"), []);
  const tByKpi = new Map<string, Target[]>(); (targets.data ?? []).forEach((t) => tByKpi.set(t.kpi_id, [...(tByKpi.get(t.kpi_id) ?? []), t]));
  const vByKpi = new Map<string, Value[]>(); (values.data ?? []).forEach((v) => vByKpi.set(v.kpi_id, [...(vByKpi.get(v.kpi_id) ?? []), v]));
  const [y, m] = month.split("-").map(Number);
  const start = `${month}-01`; const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);

  const all = (rows.data ?? []).filter((r) => tab === "channels" ? r.kpi_group === "Channels" : r.tier === tab && r.kpi_group !== "Channels");
  const scored = all.map((r) => {
    const ts = tByKpi.get(r.id) ?? [];
    const t = targetFor(ts, r.measure, end);
    const year = ts.find((x) => x.period_type === "year");
    const actual = actualFor(vByKpi.get(r.id) ?? [], r.measure, start, end);
    const sc = score(actual, t?.target_value ?? null, r.direction);
    return { r, t, year, actual, ...sc };
  });
  const shown = scored.filter(({ r, status: st }) => (!project || r.project_id === project) && (!division || (r.responsible_division_id ?? r.division_id) === division)
    && (!status || st === status) && (!q || `${r.name} ${r.kpi_key} ${r.kpi_group ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const count = (s: KpiStatus) => scored.filter((x) => x.status === s).length;
  const divisions = (dir?.divisions ?? []).filter((d) => all.some((r) => (r.responsible_division_id ?? r.division_id) === d.id));
  const canEdit = (r: Row) => isFounder || (r.tier === "department" && !!r.division_id && managed.has(r.division_id));

  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="On track" value={count("On track")} />
        <Stat label="At risk" value={count("At risk")} tone="amber" />
        <Stat label="Off track" value={count("Off track")} tone="red" />
        <Stat label="No data yet" value={count("No data") + count("No target")} hint={`for ${monthName(month)}`} />
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center">
        <label className="relative col-span-2 md:w-56">
          <span className="sr-only">Search KPIs</span>
          <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8593A3]" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search KPIs" className={cn(input, "pl-8")} />
        </label>
        <Select ariaLabel="Month" value={month} onChange={setMonth} options={MONTHS.map((x) => ({ value: x, label: monthName(x) }))} className="md:w-36" />
        {tab === "project" && <Select ariaLabel="Project" value={project} onChange={setProject} options={PROJECTS.map((p) => ({ value: p.id, label: p.label }))} placeholder="All projects" className="md:w-52" />}
        {(tab === "department" || tab === "channels" || tab === "organization") && <Select ariaLabel="Division" value={division} onChange={setDivision} options={divisions.map((d) => ({ value: d.id, label: d.name }))} placeholder="All divisions" className="md:w-44" />}
        <Select ariaLabel="Status" value={status} onChange={setStatus} options={["On track", "At risk", "Off track", "No data", "No target"]} placeholder="Any status" className="md:w-36" />
      </div>
      {isFounder && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button type="button" className={btn} onClick={async () => { setNote(null); const r = await supabase.rpc("os_kpi_autofill", { p_period_end: null }); setNote(r.error ? friendlyError(r.error.message) : `Automatic values refreshed for ${r.data ?? 0} KPIs.`); values.reload(); }}>Refresh automatic values</button>
          <button type="button" className={btn} onClick={async () => { setNote(null); const r = await supabase.rpc("os_kpi_take_snapshot", { p_month: `${month}-01` }); setNote(r.error ? friendlyError(r.error.message) : `Snapshot of ${monthName(month)} saved for ${r.data ?? 0} KPIs.`); }}>Save {monthName(month)} snapshot</button>
          {note && <span className={cn("text-xs", muted)} role="status">{note}</span>}
        </div>
      )}
      <ErrorLine message={rows.error ?? targets.error ?? values.error} />
      {rows.loading && !rows.data ? <Loading /> : (
        <RowList testId="os-kpi-dashboard" rows={shown} rowKey={(x) => x.r.id} rowHref={(x) => `/os/kpis/${x.r.id}`}
          empty={<Empty title={all.length ? "No KPIs match" : "No KPIs here yet"} body={all.length ? "Clear the filters." : "You see the KPIs of your company and division. Finance KPIs are visible to founders only."} />}
          columns={[
            { key: "n", label: "KPI", primary: true, className: "w-[30%]", render: (x) => <span className="flex min-w-0 flex-col"><span className="truncate">{x.r.name}</span>
              <span className={cn("truncate text-xs", muted)}>{x.r.tier === "project" ? PROJECTS.find((p) => p.id === x.r.project_id)?.label ?? x.r.project_id : x.r.kpi_group ?? TIER_LABEL[x.r.tier]}
                {" · "}{dir?.divisionById.get(x.r.responsible_division_id ?? x.r.division_id ?? "")?.name ?? companyName(x.r.company_code)}{canEdit(x.r) ? " · you can edit" : ""}</span></span> },
            { key: "a", label: `Actual (${monthName(month)})`, className: "w-32", render: (x) => x.r.sensitivity !== "Internal" && x.actual === null ? <span className={cn("text-xs", muted)}><Lock size={12} className="mr-1 inline" aria-hidden="true" />—</span> : <span className="tabular-nums">{fmtKpi(x.actual, x.r.unit)}</span> },
            { key: "t", label: "Target", className: "w-36", render: (x) => x.t ? <span className="flex flex-col"><span className="tabular-nums">{fmtKpi(x.t.target_value, x.r.unit)}</span><span className={cn("text-xs", muted)}>{x.t.target_basis}</span></span> : <span className={cn("text-xs", muted)}>None this month</span> },
            { key: "f", label: "Forecast", className: "w-24", hideOnMobile: true, render: (x) => <span className="text-xs tabular-nums">{fmtKpi(x.t?.forecast_value ?? null, x.r.unit)}</span> },
            { key: "p", label: "Progress", className: "w-32", render: (x) => <span className="flex items-center gap-2"><Badge tone={KPI_STATUS_TONE[x.status]}>{x.status}</Badge>{x.pct !== null && <span className="text-xs tabular-nums">{x.pct}%</span>}</span> },
            { key: "y", label: "2027 target", className: "w-28", hideOnMobile: true, render: (x) => <span className="text-xs tabular-nums">{fmtKpi(x.year?.target_value ?? null, x.r.unit)}</span> },
            { key: "o", label: "Updated by", className: "w-32", hideOnMobile: true, render: (x) => <span className="truncate text-xs">{x.r.auto_source ? "Automatic" : personLabel(dir?.peopleById ?? new Map(), x.r.update_owner_person_id)}</span> },
          ]} />
      )}
      <p className={cn("mt-3 text-xs", muted)}>
        {shown.length} of {all.length} KPIs. Status compares the actual with the target for the month (flows) or the latest value with the target that applies (levels and rates): 90% or more is on track, 70% or more at risk.
        Organisation and project KPIs are edited by founders; each manager edits their own department&apos;s KPIs. Every target change needs a reason and is kept in the history.
      </p>
    </div>
  );
}

// ── KPI Dictionary (all KPIs, including the ones migrated from the Operations Master) ─────────────────────────────
type Kpi = { id: string; company_code: string; division_id: string | null; level: string | null; function: string | null; name: string; unit: string | null;
  reporting_period: string | null; target_value: number | null; target_status: string | null; sheet_latest_value: string | null; values_restricted: boolean; track_now: string | null; owner_text: string | null; tier: string | null };

function Dictionary({ initialCompany }: { initialCompany: string }) {
  const dir = useDirectory();
  const [q, setQ] = useState("");
  const [company, setCompany] = useState(initialCompany);
  const [level, setLevel] = useState("");
  const [fn, setFn] = useState("");
  const [track, setTrack] = useState("");
  const kpis = useQuery<Kpi[]>((s) => s.from("os_kpis").select("id, company_code, division_id, level, function, name, unit, reporting_period, target_value, target_status, sheet_latest_value, values_restricted, track_now, owner_text, tier").order("id"), []);
  const values = useQuery<{ kpi_id: string; period_label: string; value: number; period_end: string }[]>((s) => s.from("os_kpi_values").select("kpi_id, period_label, value, period_end").order("period_end", { ascending: false }), []);
  const latest = new Map<string, { period_label: string; value: number }>();
  (values.data ?? []).forEach((v) => { if (!latest.has(v.kpi_id)) latest.set(v.kpi_id, v); });
  const all = kpis.data ?? [];
  const functions = Array.from(new Set(all.map((k) => k.function).filter(Boolean) as string[])).sort();
  const rows = all.filter((k) => (!company || k.company_code === company) && (!level || k.level === level) && (!fn || k.function === fn)
    && (!track || (track === "yes" ? /^yes/i.test(k.track_now ?? "") : !/^yes/i.test(k.track_now ?? "")))
    && (!q || `${k.id} ${k.name} ${k.function ?? ""}`.toLowerCase().includes(q.toLowerCase())));

  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center">
        <label className="relative col-span-2 md:w-64">
          <span className="sr-only">Search KPIs</span>
          <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8593A3]" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search KPIs" className={cn(input, "pl-8")} />
        </label>
        <Select ariaLabel="Company" value={company} onChange={setCompany} options={WORKSPACES.map((w) => ({ value: w.code, label: w.name }))} placeholder="All companies" className="md:w-36" />
        <Select ariaLabel="Level" value={level} onChange={setLevel} options={["Company", "Function", "Role"]} placeholder="Any level" className="md:w-32" />
        <Select ariaLabel="Function" value={fn} onChange={setFn} options={functions} placeholder="Any function" className="col-span-2 md:w-52" />
        <Select ariaLabel="Tracked now" value={track} onChange={setTrack} options={[{ value: "yes", label: "Tracked now" }, { value: "no", label: "Not tracked yet" }]} placeholder="Tracked or not" className="col-span-2 md:w-40" />
      </div>
      <ErrorLine message={kpis.error} />
      {kpis.loading && !kpis.data ? <Loading /> : (
        <RowList testId="os-kpi-list" rows={rows} rowKey={(k) => k.id} rowHref={(k) => `/os/kpis/${k.id}`}
          empty={<Empty title={all.length ? "No KPIs match" : "No KPIs you can see"} body={all.length ? "Clear the filters." : "KPIs are visible to people in the KPI's company and division."} />}
          columns={[
            { key: "n", label: "KPI", primary: true, className: "w-[34%]", render: (k) => <span className="flex min-w-0 items-center gap-1.5">{k.values_restricted && <Lock size={13} className="shrink-0 text-[#66768A]" aria-label="Values restricted" />}<span className="truncate">{k.name}</span></span> },
            { key: "id", label: "ID", className: "w-24", render: (k) => <span className="text-xs text-[#66768A]">{k.id}</span> },
            { key: "w", label: "Company", className: "w-36", render: (k) => <span className="truncate text-xs text-[#66768A]">{companyName(k.company_code)} · {k.tier ? TIER_LABEL[k.tier as keyof typeof TIER_LABEL] : k.level ?? "—"}</span> },
            { key: "p", label: "Period", className: "w-24", hideOnMobile: true, render: (k) => <span className="text-xs">{k.reporting_period ?? "—"}</span> },
            { key: "v", label: "Latest", className: "w-36", render: (k) => { const l = latest.get(k.id); return k.values_restricted ? <span className={cn("text-xs", muted)}>Restricted</span> : l ? <span className="text-xs tabular-nums">{l.value}{k.unit === "%" ? "%" : ""} <span className={muted}>({l.period_label})</span></span> : <span className={cn("text-xs", muted)}>Not logged</span>; } },
            { key: "t", label: "Target", className: "w-36", render: (k) => k.target_value !== null ? <span className="text-xs tabular-nums">{k.target_value}{k.unit === "%" ? "%" : ""}</span> : <StatusBadge value={k.target_status ?? "No approved target"} /> },
          ]} />
      )}
      {dir && <p className={cn("mt-3 text-xs", muted)}>{rows.length} of {all.length} KPIs.</p>}
    </div>
  );
}

export default function KpisPage() {
  const params = useSearchParams();
  const tab = TABS.some((t) => t.key === params.get("tab")) ? params.get("tab")! : params.get("company") ? "dictionary" : "organization";
  return (
    <div>
      <PageTitle title="KPIs" description="2027 KPIs at three levels (organisation, projects, departments) plus channels, with targets by month, quarter and year. The KPI Dictionary keeps every KPI, including the ones migrated from the Operations Master."
        actions={<Link href="/os/updates" className={btn}>Weekly update</Link>} />
      <Tabs label="KPI levels" tabs={TABS} current={tab} hrefFor={(k) => `/os/kpis?tab=${k}`} />
      {tab === "dictionary" ? <Dictionary initialCompany={params.get("company") ?? ""} /> : <Dashboard key={tab} tab={tab} />}
    </div>
  );
}
