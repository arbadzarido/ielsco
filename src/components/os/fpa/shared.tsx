"use client";

// Shared by the Financial Command Center tabs: one load of the plan, one generic edit form, small table pieces.
// Every query runs as the signed-in person, so RLS decides what each tab holds (pay and unconfirmed bank lines reach
// founders only). All arithmetic lives in src/lib/os/fpa.ts.
import { useMemo, useState, type ReactNode } from "react";
import { useOsMe } from "../OsProvider";
import { useDirectory, useQuery } from "../data";
import { flError, useCategories, useFinRoles, type Category, type FinRoles } from "../finance";
import { CompanySelect, PersonSelect } from "../pickers";
import { Badge, ErrorLine, Field, Select, Sheet, btn, btnPrimary, input, muted, panel } from "../ui";
import { fmtDate, personLabel, todayJakarta, type Tone } from "@/lib/os/meta";
import { formatIDR, parseIDR } from "@/lib/os/finance";
import {
  EVIDENCE_HINT, EVIDENCE_LABEL, SCENARIOS, SCENARIO_LABEL, actuals, addMonth, assume, cashNow, monthOf, project,
  type Account, type Actual, type Assumption, type Balance, type CashRecord, type Evidence, type ForecastCell, type Investment, type LedgerLine, type PayMonth,
  type PlanItem, type Product, type Projection, type Scenario,
} from "@/lib/os/fpa";
import { cn } from "@/lib/utils";

export interface Compensation {
  id: string; ref: string | null; company_code: string; person_id: string | null; role_title: string; kind: string; proposed_monthly: number | null; committed_monthly: number | null;
  start_on: string; end_on: string | null; scenarios: Scenario[]; basis: string | null; document_id: string | null; status: string; notes: string | null; updated_at: string; updated_by: string | null;
}
export interface CompPayment { id: string; comp_id: string; month: string; amount: number; paid_on: string; reference: string | null }
export interface Fpa {
  items: PlanItem[]; products: Product[]; forecast: ForecastCell[]; assumptions: Assumption[]; records: CashRecord[]; ledger: LedgerLine[]; accounts: Account[]; balances: Balance[];
  investments: Investment[]; pay: PayMonth[]; compensation: Compensation[]; compPayments: CompPayment[]; projects: { id: string; name: string; company_code: string }[];
}
const ordered: [keyof Fpa, string, string][] = [
  ["items", "os_fin_plan_items", "name"], ["products", "os_fin_products", "sort"], ["forecast", "os_fin_forecast", "month"], ["assumptions", "os_fin_assumptions", "sort"],
  ["accounts", "os_fin_accounts", "name"], ["balances", "os_fin_balances", "as_of"], ["investments", "os_fin_investments", "name"],
  ["compensation", "os_fin_compensation", "start_on"], ["compPayments", "os_fin_comp_payments", "month"],
];

export interface Ctx {
  data: Fpa; reload: () => void; fin: FinRoles; founder: boolean; today: string; start: string; usd: number; opening: number | null; actual: Actual[]; categories: Category[];
  run: (s: Scenario, company?: string, salesPct?: number) => Projection; projectName: (id: string | null) => string; categoryName: (code: string | null) => string;
}
/** The whole plan, loaded once for every tab. The projection starts next month, from the cash people typed in. */
export function useFpa(): { ctx: Ctx | null; error: string | null; ready: boolean; allowed: boolean } {
  const { me } = useOsMe();
  const fin = useFinRoles();
  const cats = useCategories();
  const today = todayJakarta();
  const start = addMonth(monthOf(today), 1);
  const q = useQuery<Fpa>(async (s) => {
    const out: Record<string, unknown> = {};
    // Bank lines pass the 1,000-row page after a year or so; read them in pages.
    const records: CashRecord[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await s.from("os_fin_records").select("*").order("txn_date", { ascending: false }).order("id").range(from, from + 999);
      if (error) return { data: null, error };
      records.push(...((data ?? []) as CashRecord[]));
      if ((data ?? []).length < 1000) break;
    }
    const res = await Promise.all([
      ...ordered.map(([, t, o]) => s.from(t).select("*").order(o).limit(1000)),
      s.from("os_fin_transactions").select("id, kind, status, company_code, project_id, category_code, amount, txn_date, settled_on, description").order("txn_date", { ascending: false }).limit(1000),
      s.rpc("os_fin_comp_monthly", { p_from: start, p_to: addMonth(start, 11) }),
      s.from("os_projects").select("id, name, company_code").order("name").limit(500),
    ]);
    const bad = res.find((r) => r.error);
    if (bad?.error) return { data: null, error: bad.error };
    ordered.forEach(([k], i) => { out[k] = res[i].data ?? []; });
    const n = ordered.length;
    return { data: { ...out, records, ledger: res[n].data ?? [], pay: res[n + 1].data ?? [], projects: res[n + 2].data ?? [] } as unknown as Fpa, error: null };
  }, [start]);
  const data = fin.view ? q.data : null;
  const ctx = useMemo<Ctx | null>(() => {
    if (!data) return null;
    const { total } = cashNow(data.accounts, data.balances);
    const names = new Map(data.projects.map((p) => [p.id, p.name])), categories = cats.data ?? [];
    return {
      data, reload: q.reload, fin, founder: me.person.org_role === "founder", today, start, usd: assume(data.assumptions, "model.usd_idr", "base"), opening: total, categories,
      actual: actuals(data.records, data.ledger),
      run: (scenario, company, salesPct) => project({ scenario, company, salesPct, start, products: data.products, forecast: data.forecast, items: data.items, pay: data.pay, assumptions: data.assumptions, opening: company ? 0 : total }),
      projectName: (id) => (id ? names.get(id) ?? id : "No project"), categoryName: (c) => (c ? categories.find((x) => x.code === c)?.name ?? c : "No category"),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, cats.data, fin.operate, fin.approver, me, today, start]);
  return { ctx, error: q.error, ready: fin.ready && (!fin.view || Boolean(q.data) || Boolean(q.error)), allowed: fin.view };
}

// ── Small pieces ───────────────────────────────────────────────────────────────────────────────────────────────────
const EV_TONE: Record<Evidence, Tone> = { actual: "green", committed: "blue", estimate: "amber", proposed: "violet", missing: "red" };
export const EvidenceBadge = ({ value }: { value: Evidence }) => <span title={EVIDENCE_HINT[value]}><Badge tone={EV_TONE[value]}>{EVIDENCE_LABEL[value]}</Badge></span>;
export const COMPANY: Record<string, string> = { HQ: "Shared", IEL: "IELSco", ELC: "Elco AI" };
export const Note = ({ children, className }: { children: ReactNode; className?: string }) => <p className={cn("text-xs", muted, className)}>{children}</p>;
export const signed = (n: number) => (n < 0 ? "text-[#A12D2F]" : undefined);

export function ScenarioPicker({ value, onChange }: { value: Scenario; onChange: (s: Scenario) => void }) {
  return (
    <div role="group" aria-label="Scenario" className="flex flex-wrap gap-1">
      {SCENARIOS.map((s) => <button key={s} type="button" aria-pressed={s === value} onClick={() => onChange(s)} className={s === value ? btnPrimary : btn}>{SCENARIO_LABEL[s]}</button>)}
    </div>
  );
}

type Cell = { v: ReactNode; cls?: string } | ReactNode;
const isCell = (c: Cell): c is { v: ReactNode; cls?: string } => typeof c === "object" && c !== null && "v" in (c as object);
/** A plain numbers table: first column is the row's name, the rest align right. Scrolls sideways inside its own box. */
export function NumTable({ head, rows, foot, caption, testId, min = 640 }: { head: string[]; rows: { key: string; cells: Cell[]; strong?: boolean }[]; foot?: Cell[]; caption: string; testId?: string; min?: number }) {
  const line = (cells: Cell[]) => cells.map((c, i) => {
    const cls = cn("px-3 py-2", i ? "whitespace-nowrap text-right tabular-nums" : "sticky left-0 min-w-24 bg-inherit text-left font-medium", isCell(c) && c.cls), v = isCell(c) ? c.v : c;
    return i ? <td key={i} className={cls}>{v}</td> : <th key={i} scope="row" className={cls}>{v}</th>;
  });
  return (
    <div className={cn(panel, "relative overflow-x-auto")} data-testid={testId} tabIndex={0} role="region" aria-label={caption}>
      <table className="w-full text-sm" style={{ minWidth: min }}>
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-[#E6E9EE] bg-[#FAFBFC] text-xs text-[#66768A]"><tr>{head.map((h, i) => <th key={h + i} scope="col" className={cn("px-3 py-2 font-medium", i ? "whitespace-nowrap text-right" : "sticky left-0 bg-[#FAFBFC] text-left")}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.key} className={cn("border-b border-[#F0F2F5] bg-white last:border-0", r.strong && "bg-[#FAFBFC] font-semibold")}>{line(r.cells)}</tr>)}</tbody>
        {foot && <tfoot className="bg-[#FAFBFC] font-semibold"><tr className="bg-[#FAFBFC]">{line(foot)}</tr></tfoot>}
      </table>
    </div>
  );
}

// ── One form for every record ──────────────────────────────────────────────────────────────────────────────────────
export interface F {
  k: string; label: string; type?: "text" | "area" | "idr" | "num" | "date" | "select" | "person" | "project" | "company" | "category" | "check" | "scenarios";
  options?: { value: string; label: string }[]; hint?: string; required?: boolean; wide?: boolean; placeholder?: string; show?: (v: Record<string, unknown>) => boolean;
}
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v));
/** Zero is a real amount here (parseIDR refuses it on purpose for requests). */
export const idr = (t: string) => (/^(rp)?\s*0$/i.test(t.trim()) ? 0 : parseIDR(t));

/** Add or change one row. Only the listed fields are written. If someone else changed the row since it was opened,
 *  nothing is saved and the person is told, so two people can't overwrite each other. */
export function EditSheet({ ctx, title, table, idKey = "id", row, defaults, fields, onClose, intro, fixed, extra }: {
  ctx: Ctx; title: string; table: string; idKey?: string; row?: object | null; defaults?: Record<string, unknown>; fields: F[]; onClose: (saved: boolean) => void;
  intro?: ReactNode; fixed?: Record<string, unknown>; extra?: (v: Record<string, unknown>) => ReactNode;
}) {
  const { supabase } = useOsMe();
  const dir = useDirectory();
  const orig = row as Record<string, unknown> | null | undefined;
  const [v, setV] = useState<Record<string, unknown>>(() => {
    const src = orig ?? defaults ?? {};
    return Object.fromEntries(fields.map((f) => [f.k, f.type === "check" ? Boolean(src[f.k]) : f.type === "scenarios" ? src[f.k] ?? [...SCENARIOS] : f.type === "idr" && src[f.k] != null ? formatIDR(src[f.k] as number) : text(src[f.k])]));
  });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: string, x: unknown) => setV((o) => ({ ...o, [k]: x }));
  const shown = fields.filter((f) => !f.show || f.show(v));
  const save = async () => {
    const out: Record<string, unknown> = {};
    for (const f of fields) {
      const raw = v[f.k], on = shown.includes(f);
      if (f.type === "check" || f.type === "scenarios") { out[f.k] = raw; continue; }
      const t = String(raw ?? "").trim();
      if (!on && f.type === "select") continue; // a hidden choice keeps its value
      if (!t || !on) { if (on && f.required) return setErr(`${f.label} is needed.`); out[f.k] = null; continue; }
      if (f.type === "idr" || f.type === "num") {
        const n = f.type === "idr" ? idr(t.replace("−", "")) : Number(t.replace(",", "."));
        if (n === null || !Number.isFinite(n)) return setErr(`${f.label}: type a number${f.type === "idr" ? " in whole rupiah, like 1.500.000" : ""}.`);
        out[f.k] = n;
      } else out[f.k] = t;
    }
    // A database default is better than an explicit null on a new row.
    if (!orig) for (const k of Object.keys(out)) if (out[k] === null) delete out[k];
    setBusy(true); setErr(null);
    const body = { ...out, ...fixed };
    const q = orig ? supabase.from(table).update(body).eq(idKey, orig[idKey] as string).eq("updated_at", orig.updated_at as string).select(idKey) : supabase.from(table).insert(body).select(idKey);
    const { data, error } = await q;
    setBusy(false);
    if (error) return setErr(/row-level|permission/.test(error.message) ? "You don't have permission to do that." : /check constraint/.test(error.message) ? "Two of these values don't fit together. Check the amount, the dates and the status." : flError(error.message));
    if (!data?.length) return setErr("Someone else changed this while it was open. Close it and open it again.");
    ctx.reload(); onClose(true);
  };
  const control = (f: F, id: string) => {
    const t = text(v[f.k]), on = (x: string) => set(f.k, x);
    if (f.type === "select") return <Select id={id} value={t} onChange={on} placeholder={f.required ? undefined : "None"} options={f.options ?? []} />;
    if (f.type === "company") return <CompanySelect id={id} value={t} onChange={on} />;
    if (f.type === "person") return <PersonSelect id={id} value={t} onChange={on} />;
    if (f.type === "project") return <Select id={id} value={t} onChange={on} placeholder="No project" options={ctx.data.projects.map((p) => ({ value: p.id, label: p.name }))} />;
    if (f.type === "category") return <Select id={id} value={t} onChange={on} placeholder="No category" options={ctx.categories.filter((c) => c.active || c.code === t).map((c) => ({ value: c.code, label: c.name }))} />;
    if (f.type === "area") return <textarea id={id} className={cn(input, "min-h-16")} value={t} maxLength={1000} onChange={(e) => on(e.target.value)} placeholder={f.placeholder} />;
    if (f.type === "check") return <input id={id} type="checkbox" className="h-5 w-5" checked={Boolean(v[f.k])} onChange={(e) => set(f.k, e.target.checked)} />;
    if (f.type === "scenarios") return (
      <span id={id} className="flex flex-wrap gap-3 pt-1 text-sm">{SCENARIOS.map((s) => {
        const list = (v[f.k] as string[]) ?? [];
        return <label key={s} className="inline-flex items-center gap-1.5"><input type="checkbox" className="h-4 w-4" checked={list.includes(s)} onChange={(e) => set(f.k, e.target.checked ? [...list, s] : list.filter((x) => x !== s))} />{SCENARIO_LABEL[s]}</label>;
      })}</span>
    );
    return <input id={id} type={f.type === "date" ? "date" : "text"} inputMode={f.type === "idr" || f.type === "num" ? "decimal" : undefined} className={input} value={t} maxLength={400} onChange={(e) => on(e.target.value)} placeholder={f.placeholder} />;
  };
  return (
    <Sheet open wide title={title} onClose={() => onClose(false)} footer={<><button type="button" className={btn} onClick={() => onClose(false)}>Cancel</button><button type="button" className={btnPrimary} disabled={busy} onClick={save} data-testid="os-fpa-save">Save</button></>}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (!busy) void save(); }}>
        {intro && <div className={cn("text-sm", muted)}>{intro}</div>}
        <div className="grid gap-3 sm:grid-cols-2">
          {shown.map((f) => <Field key={f.k} label={f.label + (f.required ? " *" : "")} hint={f.hint} className={f.wide || f.type === "area" || f.type === "scenarios" ? "sm:col-span-2" : undefined}>{(id) => control(f, id)}</Field>)}
        </div>
        {extra?.(v)}
        <ErrorLine message={err} />
        {orig?.updated_at ? <Note>{text(orig[idKey])} · last changed {fmtDate(String(orig.updated_at).slice(0, 10))}{orig.updated_by ? ` by ${personLabel(dir?.peopleById ?? new Map(), orig.updated_by as string)}` : ""}. Every change stays in the audit log.</Note> : null}
      </form>
    </Sheet>
  );
}
export const opts = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => ({ value, label }));
export const EVIDENCE_OPTIONS = opts(EVIDENCE_LABEL);
export const pct = (n: number | null) => (n === null ? "—" : `${Math.round(n)}%`);
export const units = (n: number | null) => (n === null ? "Unknown" : Number.isFinite(n) ? n.toLocaleString("en-GB", { maximumFractionDigits: 1 }) : "Never");
