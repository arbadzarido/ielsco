"use client";

// Budgets, Plan (scenarios, assumptions), Pay, Investments and Reports. Revenue is in revenue.tsx.
import { useState } from "react";
import { useOsMe } from "../OsProvider";
import { useDirectory, useQuery } from "../data";
import { BudgetTable, downloadCsv, flError } from "../finance";
import { FinanceBudgets } from "../finance-workspace";
import { Badge, Empty, ErrorLine, Field, Section, Select, Sheet, Stat, btn, btnGhost, btnPrimary, input, muted, panel } from "../ui";
import { fmtDate, personLabel } from "@/lib/os/meta";
import { BUDGET_COLUMNS, formatIDR, toCsv, type BudgetRow, type BudgetSummary } from "@/lib/os/finance";
import {
  SCENARIOS, SCENARIO_LABEL, actualMonths, addMonth, budgetVariance, monthLabel, monthOf, projectBreakEven, roi, runRate, shortIDR, survivalRevenue,
  type Assumption, type Investment, type Scenario,
} from "@/lib/os/fpa";
import { cn } from "@/lib/utils";
import { CashChart } from "./cash-chart";
import { ActualTable, ImportPlan } from "./money";
import { COMPANY, EVIDENCE_OPTIONS, EditSheet, EvidenceBadge, Note, NumTable, ScenarioPicker, idr, opts, pct, signed, units, type Compensation, type Ctx, type F } from "./shared";

// ── Budgets ────────────────────────────────────────────────────────────────────────────────────────────────────────
type Budget = BudgetRow & { owner_person_id: string | null; forecast: number | null; replaces_id: string | null; document_id: string | null };
export function Budgets({ ctx }: { ctx: Ctx }) {
  const { supabase, me } = useOsMe();
  const dir = useDirectory();
  const rows = useQuery<Budget[]>((s) => s.from("os_fin_budgets").select(`${BUDGET_COLUMNS}, owner_person_id, forecast, replaces_id, document_id`).eq("status", "approved").order("period_start", { ascending: false }) as never, []);
  const sums = useQuery<BudgetSummary[]>((s) => s.rpc("os_fin_budget_summary", { p_company: null, p_division: null, p_on: null }) as never, []);
  const [open, setOpen] = useState<{ b: Budget; mode: "forecast" | "change"; v: string; why: string } | null>(null), [err, setErr] = useState<string | null>(null);
  const save = async () => {
    if (!open) return;
    const n = idr(open.v), b = open.b;
    if (n === null || (open.mode === "change" && !n)) return setErr("Type the amount in whole rupiah.");
    const { error } = open.mode === "forecast" ? await supabase.rpc("os_fin_budget_forecast", { p_id: b.id, p_forecast: n, p_note: open.why || null })
      : await supabase.rpc("os_fin_budget_save", {
        p_id: null, p_company: b.company_code, p_division: b.division_id, p_project: b.project_id, p_category: b.category_code, p_name: b.name, p_start: b.period_start, p_end: b.period_end, p_amount: n,
        p_notes: open.why || null, p_request: null, p_owner: b.owner_person_id, p_forecast: b.forecast, p_replaces: b.id, p_document: b.document_id,
      });
    if (error) return setErr(flError(error.message));
    setOpen(null); setErr(null); rows.reload(); sums.reload(); ctx.reload();
  };
  const row = (b: Budget) => {
    const s = sums.data?.find((x) => x.budget_id === b.id), actual = Number(s?.actual ?? 0), committed = Number(s?.committed ?? 0);
    const k = budgetVariance({ budget: Number(b.amount), actual, committed, forecast: b.forecast });
    return { key: b.id, cells: [
      <span key="n">{b.name}<span className={cn("block text-xs font-normal", muted)}>{COMPANY[b.company_code]} · {dir?.divisionById.get(b.division_id ?? "")?.name ?? "Company-wide"} · to {fmtDate(b.period_end)}</span></span>,
      personLabel(dir?.peopleById ?? new Map(), b.owner_person_id), formatIDR(b.amount), formatIDR(actual), formatIDR(committed), formatIDR(Number(b.amount) - actual - committed), formatIDR(k.expected),
      { v: <>{formatIDR(k.variance)} {k.state !== "under" && <Badge tone={k.state === "over" ? "red" : "amber"}>{k.state === "over" ? "Over" : "Close"}</Badge>}</>, cls: signed(k.variance) },
      <span key="a" className="inline-flex gap-1">
        {(ctx.fin.operate || b.owner_person_id === me.person.id) && <button type="button" className={btnGhost} onClick={() => setOpen({ b, mode: "forecast", v: b.forecast ? formatIDR(b.forecast) : "", why: "" })}>Update forecast</button>}
        {ctx.fin.operate && <button type="button" className={btnGhost} onClick={() => setOpen({ b, mode: "change", v: formatIDR(b.amount), why: "" })}>Change budget</button>}
      </span>,
    ] };
  };
  return (
    <div className="space-y-6" data-testid="os-fpa-budgets">
      <Section title="Approved budgets">
        {rows.data?.length ? <NumTable testId="os-fpa-variance" min={1000} caption="Budgets with forecast and variance" head={["Budget", "Owner", "Approved", "Spent", "Committed", "Remaining", "Expected at the end", "Difference", ""]} rows={rows.data.map(row)} />
          : <Empty compact title="No approved budgets yet" body="Propose one below. Someone else approves it." />}
      </Section>
      <FinanceBudgets />
      {open && (
        <Sheet open title={open.mode === "forecast" ? "Update forecast" : "Change budget"} onClose={() => setOpen(null)} footer={<><button type="button" className={btn} onClick={() => setOpen(null)}>Cancel</button><button type="button" className={btnPrimary} onClick={save}>{open.mode === "forecast" ? "Save" : "Send for approval"}</button></>}>
          <div className="space-y-3 text-sm">
            <p>{open.mode === "forecast" ? `What ${open.b.name} will really cost by the end.` : `The approved ${formatIDR(open.b.amount)} stays in force until the new amount is approved.`}</p>
            <Field label="Amount (IDR)">{(i) => <input id={i} className={input} inputMode="numeric" value={open.v} onChange={(e) => setOpen({ ...open, v: e.target.value })} />}</Field>
            <Field label="Why">{(i) => <input id={i} className={input} value={open.why} maxLength={500} onChange={(e) => setOpen({ ...open, why: e.target.value })} />}</Field>
            <ErrorLine message={err} />
          </div>
        </Sheet>
      )}
    </div>
  );
}

// ── Plan ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const LEVELS = [["100", "Sales as planned"], ["75", "Only 75% of sales"], ["50", "Only half of sales"], ["25", "Only a quarter of sales"], ["0", "No new sales"], ["125", "25% more sales"]].map(([value, label]) => ({ value, label }));
export function Plan({ ctx }: { ctx: Ctx }) {
  const [scenario, setScenario] = useState<Scenario>("base"), [company, setCompany] = useState(""), [level, setLevel] = useState("100"), [edit, setEdit] = useState<Assumption | null>(null);
  const all = SCENARIOS.map((s) => ({ scenario: s, p: ctx.run(s, company || undefined, Number(level)) })), p = all.find((x) => x.scenario === scenario)!.p;
  const num = (a: Assumption, s: Scenario) => (a[s] === null ? "—" : a.unit === "idr" ? formatIDR(a[s]) : `${Number(a[s])}${a.unit === "pct" ? "%" : ""}`);
  const canEdit = (a: Assumption) => ctx.founder || (ctx.fin.operate && !a.key.startsWith("governance."));
  return (
    <div className="space-y-6" data-testid="os-fpa-plan">
      <div className="flex flex-wrap items-end gap-3">
        <ScenarioPicker value={scenario} onChange={setScenario} />
        <div className="w-48"><Select ariaLabel="Company" value={company} onChange={setCompany} placeholder="Both companies" options={opts(COMPANY)} /></div>
        <div className="w-56"><Select ariaLabel="Sales level" value={level} onChange={setLevel} options={LEVELS} /></div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Result, 12 months" value={shortIDR(p.totals.result)} tone={p.totals.result < 0 ? "red" : undefined} />
        <Stat label="Stops losing money" value={p.breakEvenMonth ? monthLabel(p.breakEvenMonth) : "Not in 12 months"} tone={p.breakEvenMonth ? undefined : "red"} />
        <Stat label="Cash runs out" value={p.runwayMonths === null ? "Not in 12 months" : p.runwayMonths === 0 ? "In the first month" : `After ${p.runwayMonths} months`} tone={p.runwayMonths === null ? undefined : "red"} />
        <Stat label="Cash needed" value={shortIDR(p.capitalNeeded)} hint={`Plus a reserve of ${shortIDR(p.reserve)}`} />
      </div>
      {(company || ctx.opening === null) && <Note>{company ? "One company is shown from Rp 0, because the cash belongs to both." : "The cash balance isn't set, so this starts from Rp 0."}</Note>}
      <CashChart series={all} />
      <ProjectionTable p={p} />
      {p.missing.length > 0 && <p className="rounded-lg bg-[#FCF1DC] px-3 py-2 text-sm text-[#865400]">Not counted because nobody knows the amount yet: {p.missing.join(", ")}.</p>}
      <Section title="Assumptions">
        <NumTable testId="os-fpa-assumptions" caption="Assumptions" head={["Assumption", "Conservative", "Base", "Growth", "", ""]} rows={ctx.data.assumptions.map((a) => ({ key: a.key, cells: [
          <span key="l">{a.label}<span className={cn("block max-w-md text-xs font-normal", muted)}>{a.basis}</span></span>, num(a, "conservative"), num(a, "base"), num(a, "growth"), <EvidenceBadge key="e" value={a.evidence} />,
          canEdit(a) ? <button key="b" type="button" className={btnGhost} onClick={() => setEdit(a)}>Edit<span className="sr-only"> {a.label}</span></button> : "",
        ] }))} />
      </Section>
      {ctx.founder && <ImportPlan ctx={ctx} />}
      {edit && <EditSheet ctx={ctx} title={edit.label} table="os_fin_assumptions" idKey="key" row={edit} onClose={() => setEdit(null)}
        fields={[...SCENARIOS.map((s): F => ({ k: s, label: SCENARIO_LABEL[s], type: "num" })), { k: "evidence", label: "How sure are we?", type: "select", required: true, options: EVIDENCE_OPTIONS }, { k: "basis", label: "Where it comes from", type: "area" }]} />}
    </div>
  );
}

type Row = ReturnType<Ctx["run"]>["rows"][number];
const PL: [keyof Row, string, boolean?][] = [
  ["revenue", "Revenue earned"], ["direct", "Direct cost"], ["fees", "Payment fees"], ["grossProfit", "Gross profit", true], ["opex", "Operating costs"], ["pay", "Pay"], ["contingency", "Contingency"], ["tax", "Tax"], ["result", "Result", true],
  ["cashFromCustomers", "Cash from customers"], ["financingIn", "Loans received"], ["cashOut", "Cash paid out"], ["financingOut", "Loans repaid"], ["net", "Net cash", true], ["closing", "Cash at month end", true],
];
function ProjectionTable({ p }: { p: ReturnType<Ctx["run"]> }) {
  return <NumTable testId="os-fpa-projection" min={1240} caption="Twelve-month projection, in rupiah" head={["", ...p.months.map(monthLabel), "Total"]}
    rows={PL.map(([k, label, strong]) => ({ key: k, strong, cells: [<span key="l" className="whitespace-nowrap">{label}</span>, ...[...p.rows, p.totals].map((r) => ({ v: shortIDR(Number(r[k])), cls: signed(Number(r[k])) }))] }))} />;
}

// ── Pay (founders only: the database returns nothing to anyone else) ───────────────────────────────────────────────
const PAY_FIELDS: F[] = [
  { k: "role_title", label: "Role", required: true }, { k: "person_id", label: "Person", type: "person", hint: "Empty = a role to hire" },
  { k: "kind", label: "Type", type: "select", required: true, options: opts({ founder: "Founder", manager: "Manager", associate: "Associate", employee: "Employee", contractor: "Contractor" }) }, { k: "company_code", label: "Company", type: "company", required: true },
  { k: "proposed_monthly", label: "Proposed, per month", type: "idr" }, { k: "committed_monthly", label: "Agreed in writing, per month", type: "idr" }, { k: "start_on", label: "From", type: "date", required: true }, { k: "end_on", label: "Until", type: "date" },
  { k: "status", label: "Status", type: "select", required: true, options: opts({ active: "Active", ended: "Ended" }) }, { k: "document_id", label: "Agreement ID", placeholder: "DOC-0001" }, { k: "scenarios", label: "Count it in", type: "scenarios" }, { k: "basis", label: "Where the number comes from", type: "area" },
];
const PAYMENT_FIELDS: F[] = [{ k: "month", label: "For the month of", type: "date", required: true, hint: "The first day of the month" }, { k: "amount", label: "Amount (IDR)", type: "idr", required: true }, { k: "paid_on", label: "Paid on", type: "date", required: true }, { k: "reference", label: "Bank reference" }];
export function Pay({ ctx }: { ctx: Ctx }) {
  const { data } = ctx;
  const [edit, setEdit] = useState<Compensation | "new" | null>(null), [paid, setPaid] = useState<Compensation | null>(null);
  if (!ctx.founder) return <Empty title="Founders only" body="Finance sees the monthly total in the plan, not who earns what." />;
  const months = Array.from({ length: 12 }, (_, i) => addMonth(ctx.start, i));
  const got = (id: string) => data.compPayments.filter((x) => x.comp_id === id).reduce((a, x) => a + Number(x.amount), 0);
  const at = (s: Scenario, m: string, k: "proposed" | "committed") => data.pay.filter((x) => x.scenario === s && x.month.slice(0, 7) === m.slice(0, 7)).reduce((a, x) => a + Number(x[k]), 0);
  return (
    <div className="space-y-6" data-testid="os-fpa-pay">
      <p className="text-sm">Proposed pay is a real cost even when nobody is paid yet. It counts in the plan and stays apart from money already paid.</p>
      <Section title="Monthly total">
        <NumTable min={1100} caption="Pay by month" head={["", ...months.map(monthLabel)]} rows={[
          ...SCENARIOS.map((s) => ({ key: s, cells: [`Planned, ${SCENARIO_LABEL[s].toLowerCase()}`, ...months.map((m) => shortIDR(at(s, m, "proposed")))] })),
          { key: "c", cells: ["Agreed in writing", ...months.map((m) => shortIDR(at("base", m, "committed")))] },
        ]} />
        <Note className="mt-2">Paid so far: {formatIDR(data.compPayments.reduce((a, x) => a + Number(x.amount), 0))}.</Note>
      </Section>
      <Section title="People and roles" action={<button type="button" className={btnPrimary} onClick={() => setEdit("new")}>Add pay</button>}>
        {data.compensation.length ? <ul className={cn(panel, "divide-y divide-[#F0F2F5]")}>{data.compensation.map((c) => (
          <li key={c.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
            <div className="min-w-0 flex-1 basis-56"><p className="font-medium">{c.role_title}</p>
              <Note>{COMPANY[c.company_code]} · from {fmtDate(c.start_on)}{c.end_on ? ` to ${fmtDate(c.end_on)}` : ""} · {c.scenarios.length === 3 ? "every scenario" : c.scenarios.map((s) => SCENARIO_LABEL[s]).join(", ")}</Note>{c.basis && <Note>{c.basis}</Note>}</div>
            <div className="text-right"><p className="font-medium tabular-nums">{c.committed_monthly !== null ? `${formatIDR(c.committed_monthly)} agreed` : `${formatIDR(c.proposed_monthly)} proposed`}</p><Note>Paid so far {formatIDR(got(c.id))}</Note></div>
            <button type="button" className={btnGhost} onClick={() => setPaid(c)}>Record payment<span className="sr-only"> for {c.role_title}</span></button>
            <button type="button" className={btnGhost} onClick={() => setEdit(c)}>Edit<span className="sr-only"> {c.role_title}</span></button>
          </li>
        ))}</ul> : <Empty compact title="No pay planned yet" />}
      </Section>
      {edit && <EditSheet ctx={ctx} title={edit === "new" ? "Add pay" : "Edit pay"} table="os_fin_compensation" row={edit === "new" ? null : edit} fields={PAY_FIELDS} onClose={() => setEdit(null)} defaults={{ kind: "manager", company_code: "IEL", start_on: ctx.start, status: "active" }} />}
      {paid && <EditSheet ctx={ctx} title={`Payment: ${paid.role_title}`} table="os_fin_comp_payments" fields={PAYMENT_FIELDS} fixed={{ comp_id: paid.id }} intro="Records money that was already paid. It doesn't send anything."
        defaults={{ month: monthOf(ctx.today), paid_on: ctx.today, amount: paid.committed_monthly ?? paid.proposed_monthly }} onClose={() => setPaid(null)} />}
    </div>
  );
}

// ── Investments ────────────────────────────────────────────────────────────────────────────────────────────────────
const INV_FIELDS: F[] = [
  { k: "name", label: "Name", required: true, wide: true }, { k: "company_code", label: "Company", type: "company", required: true }, { k: "project_id", label: "Project", type: "project" },
  { k: "kind", label: "Type", type: "select", required: true, options: opts({ project: "Project", campaign: "Campaign", tool: "Tool", hiring: "Hiring", other: "Other" }) },
  { k: "status", label: "Status", type: "select", required: true, options: opts({ proposed: "Proposed", approved: "Approved", running: "Running", finished: "Finished", stopped: "Stopped" }) },
  { k: "measurable", label: "We can trace sales to it", type: "check" }, { k: "upfront_cost", label: "Cost at the start", type: "idr" }, { k: "monthly_cost", label: "Cost per month", type: "idr", required: true }, { k: "months", label: "Months", type: "num", required: true },
  { k: "unit", label: "One sale is a", required: true }, { k: "contribution", label: "Left per sale (IDR)", type: "num" }, { k: "units_worst", label: "Extra sales, worst case", type: "num" }, { k: "units_base", label: "Extra sales, expected", type: "num" },
  { k: "units_best", label: "Extra sales, best case", type: "num" }, { k: "actual_cost", label: "Really spent", type: "idr" }, { k: "actual_units", label: "Real extra sales", type: "num" }, { k: "owner_person_id", label: "Owner", type: "person" },
  { k: "evidence", label: "How sure are we?", type: "select", required: true, options: EVIDENCE_OPTIONS }, { k: "attribution", label: "How sales are traced", type: "area" }, { k: "strategic_value", label: "Value that isn't money", type: "area" }, { k: "basis", label: "Where the numbers come from", type: "area" },
];
export function Investments({ ctx }: { ctx: Ctx }) {
  const [edit, setEdit] = useState<Investment | "new" | null>(null);
  const n = (v: number | null) => (v === null ? null : Number(v));
  const card = (i: Investment) => {
    const cases = [["Worst", i.units_worst], ["Expected", i.units_base], ["Best", i.units_best]].map(([k, u]) => ({ k: k as string, u: n(u as number | null), r: roi(i, n(u as number | null)) }));
    if (i.actual_units !== null || i.actual_cost !== null) cases.push({ k: "Real", u: n(i.actual_units), r: roi({ ...i, upfront_cost: i.actual_cost ?? i.upfront_cost, monthly_cost: i.actual_cost !== null ? 0 : i.monthly_cost }, n(i.actual_units)) });
    const { cost, breakEven } = cases[0].r;
    const verdict = !i.measurable ? "No return is calculated because sales can't be traced to it." : breakEven === null ? "" : Number.isFinite(breakEven) ? `It pays back after ${units(breakEven)} extra sales (${i.unit}).` : "Each sale loses money, so it never pays back.";
    return (
      <section key={i.id} className={cn(panel, "space-y-3 p-3")} aria-label={i.name}>
        <div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-semibold">{i.name}</h2><EvidenceBadge value={i.evidence} /><Badge>{i.status[0].toUpperCase() + i.status.slice(1)}</Badge>
          {ctx.fin.operate && <button type="button" className={cn(btnGhost, "ml-auto")} onClick={() => setEdit(i)}>Edit<span className="sr-only"> {i.name}</span></button>}</div>
        <p className="text-sm">{cost === null ? "The cost isn't known." : `It costs ${formatIDR(cost)}.`} {verdict}</p>
        {i.measurable && <NumTable min={520} caption={`Return on ${i.name}`} head={["Case", "Extra sales", "Comes back", "Net", "Return", "Pays back in"]} rows={cases.map(({ k, u, r }) => ({ key: k, cells: [
          k, units(u), r.value === null ? "—" : formatIDR(r.value), r.net === null ? "—" : { v: formatIDR(r.net), cls: signed(r.net) }, pct(r.roiPct), r.net === null ? "—" : r.net < 0 ? "Never" : r.paybackMonths ? `${r.paybackMonths} months` : "Right away"] }))} />}
        <Note>{[i.basis, i.attribution && `Traced by: ${i.attribution}`, i.strategic_value && `Other value: ${i.strategic_value}`].filter(Boolean).join(" ")}</Note>
      </section>
    );
  };
  return (
    <div className="space-y-4" data-testid="os-fpa-investments">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="max-w-2xl text-sm">Is it worth the money? Only sales we can trace count. Everything else is written down as value, without a made-up return.</p>
        {ctx.fin.operate && <button type="button" className={btnPrimary} onClick={() => setEdit("new")}>Add an investment</button>}</div>
      {ctx.data.investments.length ? ctx.data.investments.map(card) : <Empty compact title="No investments yet" />}
      {edit && <EditSheet ctx={ctx} title={edit === "new" ? "Add an investment" : "Edit investment"} table="os_fin_investments" row={edit === "new" ? null : edit} fields={INV_FIELDS} onClose={() => setEdit(null)}
        defaults={{ company_code: "IEL", kind: "campaign", status: "proposed", measurable: true, monthly_cost: 0, months: 3, unit: "sale", evidence: "proposed" }} />}
    </div>
  );
}

// ── Reports ────────────────────────────────────────────────────────────────────────────────────────────────────────
export function Reports({ ctx }: { ctx: Ctx }) {
  const { data, usd } = ctx;
  const [scenario, setScenario] = useState<Scenario>("base");
  const runs = SCENARIOS.map((s) => ({ s, p: ctx.run(s) })), p = runs.find((r) => r.s === scenario)!.p;
  const budgets = useQuery<BudgetSummary[]>((s) => s.rpc("os_fin_budget_summary", { p_company: null, p_division: null, p_on: null }) as never, []);
  const now = runRate(data.items, monthOf(ctx.today), usd), need = survivalRevenue(runs[1].p, data.items, "base", usd), months = actualMonths(ctx.actual);
  const projects = [...new Set([...ctx.actual.map((a) => a.project_id), ...p.lines.filter((l) => l.revenue > 0).map((l) => l.product.project_id)])];
  const csv = () => downloadCsv(`projection-${scenario}-${ctx.today}.csv`, toCsv(["", ...p.months.map((m) => m.slice(0, 7)), "Total"], PL.map(([k, l]) => [l, ...[...p.rows, p.totals].map((r) => Math.round(Number(r[k])))])));
  const income = months.reduce((a, m) => a + m.income, 0), spent = months.reduce((a, m) => a + m.expense, 0), waiting = data.records.filter((r) => r.state === "review").length;
  const byProject = (id: string | null) => {
    const a = actualMonths(ctx.actual.filter((x) => x.project_id === id)), i = a.reduce((s, m) => s + m.income, 0), e = a.reduce((s, m) => s + m.expense, 0);
    const ls = p.lines.filter((l) => l.product.project_id === id), planned = id ? projectBreakEven(p, id, data.items, usd).contribution : ls.reduce((s, l) => s + (l.contribution ?? 0), 0);
    return { key: id ?? "none", cells: [ctx.projectName(id), formatIDR(i), formatIDR(e), { v: formatIDR(i - e), cls: signed(i - e) }, formatIDR(ls.reduce((s, l) => s + l.revenue, 0)), { v: formatIDR(planned), cls: signed(planned) }] };
  };
  return (
    <div className="space-y-6" data-testid="os-fpa-reports">
      <Section title="Management report" action={<button type="button" className={btn} onClick={() => window.print()}>Print</button>}>
        <ul className={cn(panel, "list-disc space-y-1.5 py-3 pl-8 pr-4 text-sm")} data-testid="os-fpa-report">
          <li>Cash on hand: {ctx.opening === null ? "not set" : formatIDR(ctx.opening)}.</li>
          <li>Confirmed so far: {formatIDR(income)} income and {formatIDR(spent)} expenses, a net of {formatIDR(income - spent)}, across {months.length} months with records.{waiting > 0 && ` ${waiting} bank lines still wait for a decision.`}</li>
          <li>Bills today: {formatIDR(now.current)} a month, of which {formatIDR(now.actual + now.committed)} is proven.{now.missing.length ? ` Unknown: ${now.missing.map((i) => i.name).join(", ")}.` : ""}</li>
          <li>With planned pay and tools: {formatIDR(need.monthly)} a month. {need.revenue !== null ? `That needs ${formatIDR(need.revenue)} in sales each month.` : need.marginPct === null ? "No everyday sales are planned yet." : "Planned sales lose money, so margins must improve first."}</li>
          {runs.map(({ s, p: x }) => <li key={s}>{SCENARIO_LABEL[s]}: revenue {formatIDR(x.totals.revenue)}, result {formatIDR(x.totals.result)}. {x.breakEvenMonth ? `Stops losing money in ${monthLabel(x.breakEvenMonth)}.` : "Still loses money after 12 months."} {x.capitalNeeded ? `Needs ${formatIDR(x.capitalNeeded)} by ${monthLabel(x.lowestMonth)}.` : "Needs no extra cash."}</li>)}
        </ul>
      </Section>
      <Section title="Cash flow, real">{months.length ? <ActualTable rows={months} /> : <Empty compact title="No confirmed transactions yet" />}</Section>
      <Section title="Profit and loss, plan" action={<button type="button" className={btn} onClick={csv}>Download CSV</button>}><div className="mb-3"><ScenarioPicker value={scenario} onChange={setScenario} /></div><ProjectionTable p={p} /></Section>
      <Section title="By project">
        <NumTable caption="Project results" head={["Project", "Real income", "Real expenses", "Real net", "Planned revenue", "Planned result"]} rows={projects.map(byProject)} />
        <Note className="mt-2">Planned result is before shared bills and pay.</Note>
      </Section>
      <Section title="Budgets against spending"><BudgetTable rows={budgets.data} /></Section>
    </div>
  );
}
