"use client";

// Overview, Transactions and Expenses: where the cash is, what really moved, and what falls due.
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useOsMe } from "../OsProvider";
import { downloadCsv, flError } from "../finance";
import { Badge, Empty, ErrorLine, Field, Section, Select, Sheet, Stat, btn, btnDanger, btnGhost, btnPrimary, input, linkCls, muted, panel } from "../ui";
import { fmtDate, type Tone } from "@/lib/os/meta";
import { formatIDR, toCsv } from "@/lib/os/finance";
import {
  FLOW_LABEL, SCENARIOS, SCENARIO_LABEL, STATE_LABEL, actualMonths, cashNow, dueIn, isOperating, monthLabel, monthOf, monthlyCost, monthsFrom, obligations, runRate, shortIDR, survivalRevenue, toIDR,
  type Account, type CashRecord, type PlanItem, type RecordState,
} from "@/lib/os/fpa";
import { cn } from "@/lib/utils";
import { CashChart } from "./cash-chart";
import { COMPANY, EVIDENCE_OPTIONS, EditSheet, EvidenceBadge, Note, NumTable, idr, opts, signed, type Ctx, type F } from "./shared";

// ── Overview ───────────────────────────────────────────────────────────────────────────────────────────────────────
export function Overview({ ctx, href }: { ctx: Ctx; href: (tab: string) => string }) {
  const { data, usd, start } = ctx;
  const runs = SCENARIOS.map((scenario) => ({ scenario, p: ctx.run(scenario) }));
  const base = runs[1].p;
  const now = runRate(data.items, monthOf(ctx.today), usd), need = survivalRevenue(base, data.items, "base", usd);
  const review = data.records.filter((r) => r.state === "review").length;
  const history = actualMonths(ctx.actual).slice(-4);
  const missing = [...new Set([...now.missing.map((i) => i.name), ...base.missing])];
  const company = (c: string) => { const r = runRate(data.items, start, usd, c), s = survivalRevenue(ctx.run("base", c), data.items, "base", usd, c); return { r, s }; };
  return (
    <div className="space-y-6" data-testid="os-fpa-overview">
      <CashPlaces ctx={ctx} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Running cost now, per month" value={shortIDR(now.current)} hint={`Bills we can prove: ${shortIDR(now.actual + now.committed)}${now.missing.length ? `. ${now.missing.length} unknown` : ""}`} href={href("expenses")} />
        <Stat label="With planned pay and tools" value={shortIDR(need.monthly)} hint="Base plan, by month 12" href={href("plan")} />
        <Stat label="Sales needed per month" value={need.revenue === null ? "—" : shortIDR(need.revenue)} hint={need.marginPct === null ? "No sales planned yet" : need.revenue === null ? "Planned sales lose money" : `To cover that, at a ${Math.round(need.marginPct)}% margin, without GIF`} tone={need.revenue === null ? "red" : undefined} href={href("revenue")} />
        <Stat label="Stops losing money, base plan" value={base.breakEvenMonth ? monthLabel(base.breakEvenMonth) : "Not in 12 months"} tone={base.breakEvenMonth ? undefined : "red"} hint={base.capitalNeeded ? `Cash gap ${shortIDR(base.capitalNeeded)} by ${monthLabel(base.lowestMonth)}` : "Cash stays above zero"} href={href("plan")} />
      </div>
      {(review > 0 || missing.length > 0 || ctx.opening === null) && (
        <Section title="Before you trust these numbers">
          <ul className={cn(panel, "divide-y divide-[#F0F2F5] text-sm")} data-testid="os-fpa-attention">
            {ctx.opening === null && <li className="px-3 py-2.5">Type in the balance of each account above. Until then the plan starts from Rp 0.</li>}
            {review > 0 && <li className="px-3 py-2.5"><Link className={linkCls} href={`${href("transactions")}&state=review`}>{review} bank transactions need your decision</Link>. They are not in any total.</li>}
            {missing.length > 0 && <li className="px-3 py-2.5"><span className="font-medium">No amount yet:</span> {missing.join(", ")}. These are not counted, so real costs are higher. <Link className={linkCls} href={href("expenses")}>Add the amounts</Link></li>}
          </ul>
        </Section>
      )}
      <Section title="Next 12 months">
        <CashChart series={runs} />
        <div className="mt-3"><NumTable testId="os-fpa-scenarios" caption="Scenario summary" head={["Scenario", "Revenue", "Result", "Lowest cash", "Cash needed", "Stops losing money"]}
          rows={runs.map(({ scenario, p }) => ({ key: scenario, cells: [SCENARIO_LABEL[scenario], formatIDR(p.totals.revenue), { v: formatIDR(p.totals.result), cls: signed(p.totals.result) }, { v: `${shortIDR(p.lowest)} (${monthLabel(p.lowestMonth)})`, cls: signed(p.lowest) }, formatIDR(p.capitalNeeded), p.breakEvenMonth ? monthLabel(p.breakEvenMonth) : "Not in 12 months"] }))} /></div>
      </Section>
      <Section title="By company, per month">
        <NumTable testId="os-fpa-by-company" caption="Monthly cost by company" head={["Company", "Bills we can prove", "Estimates", "Proposed", "Pay, month 12", "Sales needed"]}
          rows={["IEL", "ELC", "HQ"].map((c) => { const { r, s } = company(c), pay = ctx.run("base", c).rows[11].pay; return { key: c, cells: [COMPANY[c], formatIDR(r.actual + r.committed), formatIDR(r.estimate), formatIDR(r.proposed), formatIDR(pay), c === "HQ" ? "Paid by both" : s.revenue === null ? "—" : formatIDR(s.revenue)] }; })} />
      </Section>
      <Section title="What really happened" action={<Link className={cn(linkCls, "text-sm")} href={href("transactions")}>All transactions</Link>}>
        {history.length ? <ActualTable rows={history} /> : <Empty compact title="No confirmed transactions yet" />}
      </Section>
    </div>
  );
}

/** Midtrans, the PT account and any other place money sits. People type the real balance; nothing works it out. */
function CashPlaces({ ctx }: { ctx: Ctx }) {
  const { supabase } = useOsMe();
  const { rows, total } = cashNow(ctx.data.accounts, ctx.data.balances);
  const [open, setOpen] = useState<Account | null>(null);
  const [v, setV] = useState({ amount: "", on: ctx.today });
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    const n = idr(v.amount);
    if (n === null || !open) return setErr("Type the balance in whole rupiah, like 1.500.000.");
    const { error } = await supabase.from("os_fin_balances").upsert({ account_id: open.id, as_of: v.on, balance: n, source: "Typed in by a person" }, { onConflict: "account_id,as_of" });
    if (error) return setErr(flError(error.message));
    setOpen(null); ctx.reload();
  };
  return (
    <Section title="Cash now">
      <div className="grid gap-3 sm:grid-cols-3" data-testid="os-fpa-cash">
        <Stat label="Total" value={total === null ? "Not set" : formatIDR(total)} tone={total === null ? "amber" : undefined} hint="The plan starts from this" />
        {rows.map(({ account, balance }) => (
          <div key={account.id} className={cn(panel, "p-3")}>
            <p className="text-xs font-medium text-[#66768A]">{account.name}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{balance ? formatIDR(balance.balance) : "Not set"}</p>
            <div className="mt-1 flex items-center justify-between gap-2"><Note>{balance ? `As of ${fmtDate(balance.as_of)}` : "No balance yet"}</Note>
              {ctx.fin.operate && <button type="button" className={btnGhost} onClick={() => { setErr(null); setV({ amount: balance ? formatIDR(balance.balance) : "", on: ctx.today }); setOpen(account); }}>Update<span className="sr-only"> {account.name}</span></button>}</div>
          </div>
        ))}
      </div>
      {open && (
        <Sheet open title={open.name} onClose={() => setOpen(null)} footer={<><button type="button" className={btn} onClick={() => setOpen(null)}>Cancel</button><button type="button" className={btnPrimary} onClick={save} data-testid="os-fpa-balance-save">Save</button></>}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <Field label="Balance (IDR)" hint="Copy it from the account. Older balances stay in the history.">{(id) => <input id={id} className={input} inputMode="numeric" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} />}</Field>
            <Field label="Date">{(id) => <input id={id} type="date" className={input} max={ctx.today} value={v.on} onChange={(e) => setV({ ...v, on: e.target.value })} />}</Field>
            <ErrorLine message={err} />
          </form>
        </Sheet>
      )}
    </Section>
  );
}

export function ActualTable({ rows }: { rows: ReturnType<typeof actualMonths> }) {
  const sum = (k: "income" | "expense" | "net" | "financing" | "owner" | "reimbursed") => rows.reduce((a, r) => a + r[k], 0);
  return <NumTable testId="os-fpa-actuals" caption="Confirmed business money by month" head={["Month", "Income", "Expenses", "Net business cash", "Loans", "Owner money", "Reimbursed"]}
    rows={rows.map((r) => ({ key: r.month, cells: [monthLabel(r.month), formatIDR(r.income), formatIDR(r.expense), { v: formatIDR(r.net), cls: signed(r.net) }, formatIDR(r.financing), formatIDR(r.owner), formatIDR(r.reimbursed)] }))}
    foot={["Total", formatIDR(sum("income")), formatIDR(sum("expense")), { v: formatIDR(sum("net")), cls: signed(sum("net")) }, formatIDR(sum("financing")), formatIDR(sum("owner")), formatIDR(sum("reimbursed"))]} />;
}

// ── Transactions ───────────────────────────────────────────────────────────────────────────────────────────────────
const STATE_TONE: Record<RecordState, Tone> = { business: "green", review: "amber", personal: "neutral", removed: "red" };
const RECORD_FIELDS: F[] = [
  { k: "txn_date", label: "Date", type: "date", required: true }, { k: "direction", label: "Money", type: "select", required: true, options: [{ value: "out", label: "Out" }, { value: "in", label: "In" }] },
  { k: "amount", label: "Amount (IDR)", type: "idr", required: true }, { k: "business_amount", label: "Business part (IDR)", type: "idr", hint: "Only if part of it was personal. Empty = all of it." },
  { k: "flow", label: "What it is", type: "select", required: true, options: opts(FLOW_LABEL) }, { k: "state", label: "Counts as", type: "select", required: true, options: opts(STATE_LABEL) },
  { k: "company_code", label: "Company", type: "company", required: true }, { k: "project_id", label: "Project", type: "project" },
  { k: "category_code", label: "Category", type: "category" }, { k: "tag", label: "Group", hint: "For example a trip or a campaign" },
  { k: "description", label: "Description", required: true, wide: true }, { k: "reference", label: "Reference" }, { k: "source", label: "Source", required: true, hint: "Statement, receipt or invoice" },
  { k: "document_id", label: "Document ID", placeholder: "DOC-0001" }, { k: "sensitive", label: "Founders only", type: "check", hint: "Use it for loans and pay" }, { k: "note", label: "Note", type: "area" },
];

export function Transactions({ ctx, initialState }: { ctx: Ctx; initialState?: string | null }) {
  const { supabase } = useOsMe();
  const all = ctx.data.records;
  const [state, setState] = useState<string>(initialState ?? (ctx.founder && all.some((r) => r.state === "review") ? "review" : "business"));
  const [month, setMonth] = useState(""), [tag, setTag] = useState(""), [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [edit, setEdit] = useState<CashRecord | "new" | null>(null);
  const [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const months = [...new Set(all.map((r) => monthOf(r.txn_date)))].sort();
  const inState = all.filter((r) => (!state || r.state === state) && (!month || monthOf(r.txn_date) === month));
  const tags = [...new Set(inState.map((r) => r.tag ?? "Other"))].sort();
  const shown = inState.filter((r) => (!tag || (r.tag ?? "Other") === tag) && (!q || `${r.description} ${r.note ?? ""} ${r.id} ${r.amount}`.toLowerCase().includes(q.toLowerCase())));
  const groups = useMemo(() => { const m = new Map<string, CashRecord[]>(); shown.forEach((r) => m.set(r.tag ?? "Other", [...(m.get(r.tag ?? "Other") ?? []), r])); return [...m.entries()].sort((a, b) => total(b[1], "in") + total(b[1], "out") - total(a[1], "in") - total(a[1], "out")); }, [shown]);
  const ids = shown.filter((r) => picked.has(r.id)).map((r) => r.id);
  const move = async (list: string[], to: RecordState) => {
    setBusy(true); setErr(null);
    for (let i = 0; i < list.length; i += 100) {
      const { error } = await supabase.from("os_fin_records").update({ state: to }).in("id", list.slice(i, i + 100));
      if (error) { setErr(flError(error.message)); break; }
    }
    setBusy(false); setPicked(new Set()); ctx.reload();
  };
  const toggle = (list: string[], on: boolean) => setPicked((p) => { const n = new Set(p); list.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });
  const monthly = actualMonths(ctx.actual);
  const by = (key: (a: Ctx["actual"][number]) => string) => {
    const m = new Map<string, number>(); ctx.actual.filter((a) => a.flow === "expense").forEach((a) => m.set(key(a), (m.get(key(a)) ?? 0) + (a.direction === "out" ? a.amount : -a.amount)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const exportCsv = () => downloadCsv(`cash-records-${ctx.today}.csv`, toCsv(["ID", "Date", "Direction", "Amount", "Business part", "Type", "Status", "Company", "Project", "Category", "Group", "Description", "Reference", "Source", "Note"],
    shown.map((r) => [r.id, r.txn_date, r.direction, r.amount, r.business_amount, FLOW_LABEL[r.flow], STATE_LABEL[r.state], COMPANY[r.company_code], r.project_id, r.category_code, r.tag, r.description, r.reference, r.source, r.note])));
  return (
    <div className="space-y-6" data-testid="os-fpa-transactions">
      <Section title="Confirmed business money" action={ctx.fin.operate ? <button type="button" className={btnPrimary} onClick={() => setEdit("new")} data-testid="os-fpa-record-new">Add a transaction</button> : undefined}>
        {monthly.length ? <ActualTable rows={monthly} /> : <Empty compact title="Nothing confirmed yet" />}
        <Note className="mt-2">Only lines marked Business count. Loans, owner money and reimbursements are shown apart because they are not sales or costs.</Note>
        {ctx.actual.length > 0 && <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {[["Expenses by category", by((a) => ctx.categoryName(a.category_code))], ["Expenses by project or group", by((a) => (a.project_id ? ctx.projectName(a.project_id) : a.group ?? "No project"))]].map(([t, rows]) => (
            <NumTable key={t as string} min={240} caption={t as string} head={[t as string, "IDR"]} rows={(rows as [string, number][]).map(([k, v]) => ({ key: k, cells: [k, formatIDR(v)] }))} />
          ))}
        </div>}
      </Section>
      <Section title="Transactions" action={<button type="button" className={btn} onClick={exportCsv} disabled={!shown.length}>Download CSV</button>}>
        <div className="mb-3 grid gap-2 sm:grid-cols-4">
          <Select ariaLabel="Status" value={state} onChange={(v) => { setState(v); setTag(""); setPicked(new Set()); }} placeholder="Any status" options={(ctx.founder ? Object.keys(STATE_LABEL) as RecordState[] : ["business" as const]).map((s) => ({ value: s, label: `${STATE_LABEL[s]} (${all.filter((r) => r.state === s).length})` }))} />
          <Select ariaLabel="Month" value={month} onChange={setMonth} placeholder="Any month" options={months.map((m) => ({ value: m, label: monthLabel(m) }))} />
          <Select ariaLabel="Group" value={tag} onChange={setTag} placeholder="Any group" options={tags} />
          <input aria-label="Search transactions" className={input} placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <ErrorLine message={err} />
        {ctx.founder && ids.length > 0 && (
          <div className="sticky top-2 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-[#C9D1DB] bg-white p-2 text-sm shadow-sm" data-testid="os-fpa-bulk">
            <span className="px-1 font-medium">{ids.length} selected</span>
            <button type="button" className={btnPrimary} disabled={busy} onClick={() => move(ids, "business")}>Business</button>
            <button type="button" className={btn} disabled={busy} onClick={() => move(ids, "personal")}>Personal</button>
            {state !== "review" && <button type="button" className={btn} disabled={busy} onClick={() => move(ids, "review")}>Needs review</button>}
            <button type="button" className={btnDanger} disabled={busy} onClick={() => move(ids, "removed")}>Delete</button>
            <button type="button" className={btnGhost} onClick={() => setPicked(new Set())}>Clear</button>
          </div>
        )}
        {groups.length ? groups.map(([name, list]) => {
          const gids = list.map((r) => r.id), on = gids.every((id) => picked.has(id));
          return (
            <details key={name} className={cn(panel, "mb-3 overflow-hidden")} open={groups.length < 4 || Boolean(q)}>
              <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 bg-[#FAFBFC] px-3 py-2.5 text-sm">
                {ctx.founder && <input type="checkbox" aria-label={`Select all in ${name}`} className="h-4 w-4" checked={on} onClick={(e) => e.stopPropagation()} onChange={(e) => toggle(gids, e.target.checked)} />}
                <span className="font-medium">{name}</span><span className={cn("text-xs", muted)}>{list.length} {list.length === 1 ? "line" : "lines"}</span>
                <span className="ml-auto text-xs tabular-nums">{total(list, "in") > 0 && <span className="text-[#1D6B4F]">in {formatIDR(total(list, "in"))}</span>} {total(list, "out") > 0 && <span>out {formatIDR(total(list, "out"))}</span>}</span>
              </summary>
              <ul className="divide-y divide-[#F0F2F5]">
                {list.map((r) => (
                  <li key={r.id} className="flex gap-3 px-3 py-2.5 text-sm" data-testid={`os-record-${r.ref ?? r.id}`}>
                    {ctx.founder && <input type="checkbox" aria-label={`Select ${r.id}`} className="mt-1 h-4 w-4 shrink-0" checked={picked.has(r.id)} onChange={(e) => toggle([r.id], e.target.checked)} />}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-3"><span className="text-xs tabular-nums text-[#66768A]">{fmtDate(r.txn_date)}</span><span className="break-words">{r.description}</span></div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#66768A]"><Badge tone={STATE_TONE[r.state]}>{STATE_LABEL[r.state]}</Badge>{r.state === "review" && r.likely && <Badge tone={r.likely === "business" ? "blue" : "neutral"}>Probably {r.likely}</Badge>}<span>{FLOW_LABEL[r.flow]} · {COMPANY[r.company_code]} · {r.source}</span></div>
                      {r.note && <p className="mt-1 text-xs text-[#4A5A6E]">{r.note}</p>}
                    </div>
                    <div className="shrink-0 text-right"><p className={cn("font-medium tabular-nums", r.direction === "in" && "text-[#1D6B4F]")}>{formatIDR(r.direction === "in" ? r.amount : -r.amount)}</p>
                      {r.business_amount !== null && <p className="text-xs text-[#66768A]">business {formatIDR(r.business_amount)}</p>}
                      {ctx.founder && <div className="mt-1 flex justify-end gap-1"><button type="button" className={btnGhost} onClick={() => setEdit(r)}>Edit<span className="sr-only"> {r.id}</span></button>
                        {r.state === "removed" ? <button type="button" className={btnGhost} disabled={busy} onClick={() => move([r.id], "review")}>Restore</button> : <button type="button" className={btnGhost} disabled={busy} onClick={() => move([r.id], "removed")}>Delete<span className="sr-only"> {r.id}</span></button>}</div>}
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          );
        }) : <Empty compact title="No transactions match" />}
      </Section>
      {edit && <EditSheet ctx={ctx} title={edit === "new" ? "Add a transaction" : "Edit transaction"} table="os_fin_records" row={edit === "new" ? null : edit} onClose={() => setEdit(null)}
        fields={ctx.founder ? RECORD_FIELDS : RECORD_FIELDS.filter((f) => !["state", "sensitive"].includes(f.k))} fixed={ctx.founder ? undefined : { state: "business" }}
        defaults={{ txn_date: ctx.today, direction: "out", flow: "expense", state: "business", company_code: "IEL", source: "Added by hand" }}
        extra={(v) => { const n = idr(String(v.amount ?? "")); const twin = edit === "new" && n ? [...all, ...ctx.data.ledger.map((t) => ({ ...t, state: "business" as RecordState }))].find((r) => r.state !== "removed" && Number(r.amount) === n && Math.abs(Date.parse(r.txn_date) - Date.parse(String(v.txn_date))) < 4 * 864e5) : null;
          return twin ? <p role="status" className="rounded-lg bg-[#FCF1DC] px-3 py-2 text-sm text-[#865400]">This may be a duplicate: {twin.id}, {fmtDate(twin.txn_date)}, {twin.description}.</p> : null; }} />}
    </div>
  );
}
const total = (list: CashRecord[], d: "in" | "out") => list.filter((r) => r.direction === d).reduce((a, r) => a + Number(r.business_amount ?? r.amount), 0);

// ── Expenses and obligations ───────────────────────────────────────────────────────────────────────────────────────
const SECTION_LABEL: Record<string, string> = { software: "Software", infrastructure: "Hosting and domains", ai: "AI usage", marketing: "Marketing", programme: "Programmes and events", contractor: "Contractors", admin_legal: "Admin and legal", fees: "Fees", tax: "Tax", financing: "Loans and investment", other: "Other" };
const ITEM_FIELDS: F[] = [
  { k: "name", label: "Name", required: true, wide: true }, { k: "company_code", label: "Company", type: "company", required: true }, { k: "section", label: "Type", type: "select", required: true, options: opts(SECTION_LABEL) },
  { k: "direction", label: "Money", type: "select", required: true, options: [{ value: "out", label: "Out" }, { value: "in", label: "In" }], show: (v) => v.section === "financing" },
  { k: "vendor", label: "Supplier" }, { k: "evidence", label: "How sure are we?", type: "select", required: true, options: EVIDENCE_OPTIONS },
  { k: "currency", label: "Currency", type: "select", required: true, options: ["IDR", "USD", "SGD", "MYR", "THB"].map((c) => ({ value: c, label: c })) },
  { k: "amount", label: "Amount each time", type: "num", hint: "Plain number, like 95000 or 22.20", show: (v) => v.evidence !== "missing" },
  { k: "cadence", label: "How often", type: "select", required: true, options: opts({ monthly: "Monthly", quarterly: "Every 3 months", yearly: "Yearly", once: "Once" }) }, { k: "due_day", label: "Day of the month", type: "num", show: (v) => v.cadence !== "once" },
  { k: "start_on", label: "First due", type: "date", required: true }, { k: "end_on", label: "Last month", type: "date" },
  { k: "project_id", label: "Project", type: "project" }, { k: "category_code", label: "Category", type: "category" }, { k: "owner_person_id", label: "Owner", type: "person" }, { k: "document_id", label: "Document ID", placeholder: "DOC-0001" },
  { k: "status", label: "Status", type: "select", required: true, options: opts({ active: "Active", paused: "Paused", ended: "Ended" }) }, { k: "essential", label: "Needed to stay open", type: "check" },
  { k: "scenarios", label: "Count it in", type: "scenarios" }, { k: "basis", label: "Where the number comes from", type: "area" }, { k: "notes", label: "Notes", type: "area" },
];

export function Expenses({ ctx }: { ctx: Ctx }) {
  const { supabase } = useOsMe();
  const { data, usd } = ctx;
  const [company, setCompany] = useState(""), [edit, setEdit] = useState<PlanItem | "new" | null>(null);
  const [ask, setAsk] = useState<{ item: PlanItem; month: string; amount: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null), [err, setErr] = useState<string | null>(null);
  const items = data.items.filter((i) => !company || i.company_code === company);
  const now = runRate(items, monthOf(ctx.today), usd);
  const months = monthsFrom(ctx.today, 12);
  const due = obligations(items, months.slice(0, 4), usd).filter((o) => o.date >= ctx.today);
  const request = async () => {
    if (!ask) return;
    const n = ask.amount ? idr(ask.amount) : null;
    if (ask.amount && !n) return setErr("Type the amount in whole rupiah.");
    const { data: id, error } = await supabase.rpc("os_fin_plan_request", { p_item: ask.item.id, p_month: ask.month, p_amount: n });
    if (error) return setErr(flError(error.message));
    setAsk(null); setErr(null); setMsg(`${id} is waiting for approval in the ledger. Nothing has been paid.`); ctx.reload();
  };
  const operating = items.filter(isOperating), loans = items.filter((i) => !isOperating(i));
  const row = (i: PlanItem) => {
    const v = toIDR(i.amount, i.currency, usd);
    return (
      <li key={i.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-3 py-2.5 text-sm" data-testid={`os-item-${i.ref ?? i.id}`}>
        <div className="min-w-0 flex-1 basis-56"><p className="font-medium">{i.name}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#66768A]"><EvidenceBadge value={i.evidence} />{i.status !== "active" && <Badge>{i.status === "paused" ? "Paused, not counted" : "Ended"}</Badge>}<span>{COMPANY[i.company_code]} · {SECTION_LABEL[i.section]}{i.vendor ? ` · ${i.vendor}` : ""}</span></p>
          {(i.basis || i.notes) && <p className="mt-1 text-xs text-[#4A5A6E]">{[i.basis, i.notes].filter(Boolean).join(" ")}</p>}</div>
        <div className="text-right"><p className="font-medium tabular-nums">{v === null ? "Amount unknown" : formatIDR(v)}</p><Note>{i.cadence === "once" ? `once, ${fmtDate(i.start_on)}` : { monthly: "a month", quarterly: "every 3 months", yearly: "a year" }[i.cadence]}{i.currency !== "IDR" && i.amount !== null ? ` · ${i.currency} ${i.amount}` : ""}</Note></div>
        {ctx.fin.operate && <button type="button" className={btnGhost} onClick={() => setEdit(i)}>Edit<span className="sr-only"> {i.name}</span></button>}
      </li>
    );
  };
  return (
    <div className="space-y-6" data-testid="os-fpa-expenses">
      <div className="flex flex-wrap items-center justify-between gap-2"><div className="w-48"><Select ariaLabel="Company" value={company} onChange={setCompany} placeholder="All companies" options={opts(COMPANY)} /></div>
        {ctx.fin.operate && <button type="button" className={btnPrimary} onClick={() => setEdit("new")} data-testid="os-fpa-item-new">Add a cost</button>}</div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Proven bills, per month" value={formatIDR(now.actual + now.committed)} /><Stat label="Estimates, per month" value={formatIDR(now.estimate)} />
        <Stat label="Needed to stay open" value={formatIDR(now.essential)} hint="Without proposals or pay" /><Stat label="Unknown amounts" value={now.missing.length} tone={now.missing.length ? "red" : undefined} hint="Not counted until filled in" />
      </div>
      {msg && <p role="status" className="rounded-lg bg-[#E7F4EC] px-3 py-2 text-sm text-[#22663F]">{msg} <Link className="underline" href="/os/d/fin?tab=ledger">Open the ledger</Link></p>}
      <Section title="What falls due next">
        {due.length ? <ul className={cn(panel, "divide-y divide-[#F0F2F5]")} data-testid="os-fpa-due">{due.slice(0, 40).map((o) => (
          <li key={o.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm"><span className="w-24 text-xs tabular-nums text-[#66768A]">{fmtDate(o.date)}</span><span className="min-w-0 flex-1 basis-40">{o.name}</span><EvidenceBadge value={o.evidence} />
            <span className="w-36 text-right font-medium tabular-nums">{o.amount === null ? "Unknown" : formatIDR(o.direction === "in" ? o.amount : -o.amount)}</span>
            {ctx.fin.operate && o.item && o.direction === "out" && !o.item.sensitive && <button type="button" className={btnGhost} onClick={() => { setErr(null); setAsk({ item: o.item!, month: o.month, amount: "" }); }}>Request payment<span className="sr-only"> of {o.name}</span></button>}</li>
        ))}</ul> : <Empty compact title="Nothing due in the next months" />}
      </Section>
      <Section title="Costs">{operating.length ? <ul className={cn(panel, "divide-y divide-[#F0F2F5]")}>{operating.map(row)}</ul> : <Empty compact title="No costs yet" body="Add one, or import a plan under Plan." />}</Section>
      {loans.length > 0 && <Section title="Loans and investment"><Note className="mb-2">They move cash but are not a cost or a sale. Paused lines count for nothing.</Note><ul className={cn(panel, "divide-y divide-[#F0F2F5]")}>{loans.map(row)}</ul></Section>}
      <Section title="Twelve-month calendar">
        <NumTable min={1100} caption="Costs by month" head={["Type", ...months.map(monthLabel)]}
          rows={Object.keys(SECTION_LABEL).filter((s) => operating.some((i) => i.section === s && i.status === "active")).map((s) => ({ key: s, cells: [SECTION_LABEL[s], ...months.map((m) => { const list = operating.filter((i) => i.section === s && dueIn(i, m)); const un = list.some((i) => toIDR(i.amount, i.currency, usd) === null); return `${shortIDR(list.reduce((a, i) => a + (toIDR(i.amount, i.currency, usd) ?? 0), 0))}${un ? " +?" : ""}`; })] }))}
          foot={["Total", ...months.map((m) => shortIDR(operating.filter((i) => dueIn(i, m)).reduce((a, i) => a + (toIDR(i.amount, i.currency, usd) ?? 0), 0)))]} />
        <Note className="mt-2">+? means one of the amounts is unknown. Average per month of all recurring lines: {formatIDR(operating.filter((i) => i.status === "active").reduce((a, i) => a + (monthlyCost(i, usd) ?? 0), 0))}.</Note>
      </Section>
      {edit && <EditSheet ctx={ctx} title={edit === "new" ? "Add a cost" : "Edit cost"} table="os_fin_plan_items" row={edit === "new" ? null : edit} onClose={() => setEdit(null)}
        fields={ctx.founder ? [...ITEM_FIELDS, { k: "sensitive", label: "Founders only", type: "check" }] : ITEM_FIELDS.map((f) => (f.k === "section" ? { ...f, options: f.options!.filter((o) => o.value !== "financing") } : f))}
        defaults={{ company_code: "IEL", section: "software", direction: "out", evidence: "estimate", currency: "IDR", cadence: "monthly", start_on: ctx.today, status: "active" }} />}
      {ask && <Sheet open title="Request payment" onClose={() => setAsk(null)} footer={<><button type="button" className={btn} onClick={() => setAsk(null)}>Cancel</button><button type="button" className={btnPrimary} onClick={request} data-testid="os-fpa-request">Send for approval</button></>}>
        <div className="space-y-3 text-sm"><p>{ask.item.name}, {monthLabel(ask.month)}. This creates an expense request. A founder approves it and someone pays it outside Company OS.</p>
          <Field label="Amount on the invoice (IDR)" hint={toIDR(ask.item.amount, ask.item.currency, usd) === null ? "Needed: the plan has no amount" : `Empty = ${formatIDR(toIDR(ask.item.amount, ask.item.currency, usd))}`}>{(id) => <input id={id} className={input} inputMode="numeric" value={ask.amount} onChange={(e) => setAsk({ ...ask, amount: e.target.value })} />}</Field>
          <ErrorLine message={err} /></div></Sheet>}
    </div>
  );
}

/** A founder loads a plan file or a batch of bank lines. Rows that exist stay as they are, so a second import is safe. */
export function ImportPlan({ ctx }: { ctx: Ctx }) {
  const { supabase } = useOsMe();
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), [over, setOver] = useState(false);
  const load = async (textValue: string) => {
    setErr(null); setMsg(null);
    let p: unknown;
    try { p = JSON.parse(textValue); } catch { return setErr("That file isn't a finance plan (JSON)."); }
    setBusy(true);
    const { data, error } = await supabase.rpc("os_fin_plan_import", { p, p_overwrite: over });
    setBusy(false);
    if (error) return setErr(flError(error.message));
    setMsg(Object.entries(data as Record<string, { added: number; changed: number; skipped: number }>).filter(([, v]) => v.added + v.changed + v.skipped).map(([k, v]) => `${k.replace("_", " ")}: ${v.added} added${v.changed ? `, ${v.changed} replaced` : ""}${v.skipped ? `, ${v.skipped} already there` : ""}`).join(". "));
    ctx.reload();
  };
  return (
    <Section title="Import a plan file">
      <div className={cn(panel, "space-y-3 p-3 text-sm")}>
        <p>Loads costs, products, pay, investments or bank lines from a JSON file. Rows you already have are kept.</p>
        <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={over} onChange={(e) => setOver(e.target.checked)} />Replace rows I already have (this overwrites your edits)</label>
        <input ref={file} type="file" accept="application/json,.json" aria-label="Plan file" className={input} data-testid="os-fpa-import" disabled={busy} onChange={async (e) => { const f = e.target.files?.[0]; if (f) await load(await f.text()); if (file.current) file.current.value = ""; }} />
        {msg && <p role="status" className="text-[#22663F]" data-testid="os-fpa-import-result">{msg}</p>}
        <ErrorLine message={err} />
      </div>
    </Section>
  );
}
