"use client";

// Revenue: products, unit economics, break-even, the sales forecast and a price calculator. Planning only: nothing
// here changes a live price.
import { useState } from "react";
import { useOsMe } from "../OsProvider";
import { flError } from "../finance";
import { Badge, ErrorLine, Field, Section, Select, Stat, btnGhost, btnPrimary, input, muted, panel } from "../ui";
import { formatIDR } from "@/lib/os/finance";
import { breakEvenUnits, monthLabel, monthlyTarget, priceForMargin, projectBreakEven, shortIDR, survivalRevenue, unitEconomics, type Product, type Scenario } from "@/lib/os/fpa";
import { cn } from "@/lib/utils";
import { EVIDENCE_OPTIONS, EditSheet, EvidenceBadge, Note, NumTable, ScenarioPicker, idr, opts, pct, signed, units, type Ctx, type F } from "./shared";

const CLASS_LABEL: Record<string, string> = { revenue: "Earns money", acquisition: "Brings people in", community: "Community", strategic: "Strategic" };
const PRODUCT_FIELDS: F[] = [
  { k: "name", label: "Product", required: true }, { k: "line", label: "Business line", required: true }, { k: "company_code", label: "Company", type: "company", required: true }, { k: "project_id", label: "Project", type: "project" },
  { k: "class", label: "Job", type: "select", required: true, options: opts(CLASS_LABEL) }, { k: "revenue_model", label: "Paid", type: "select", required: true, options: opts({ one_time: "Once per sale", subscription: "Every month" }) },
  { k: "unit", label: "One sale is a", required: true, hint: "delegate, student, pass" }, { k: "price", label: "Price (IDR)", type: "idr" }, { k: "price_status", label: "Price is", type: "select", required: true, options: opts({ live: "Live", proposed: "Proposed" }) },
  { k: "price_source", label: "Where the price is published" }, { k: "recommended_price", label: "Recommended price", type: "idr" }, { k: "price_low", label: "Lowest sensible price", type: "idr" }, { k: "price_high", label: "Highest sensible price", type: "idr" },
  { k: "max_discount_pct", label: "Largest discount, %", type: "num" }, { k: "variable_cost", label: "Cost per sale (IDR)", type: "idr", hint: "Empty = unknown" }, { k: "group_cost", label: "Cost per class or group", type: "idr" }, { k: "group_size", label: "People per group", type: "num" },
  { k: "fee_pct", label: "Payment fee, %", type: "num", required: true }, { k: "fee_flat", label: "Payment fee, flat", type: "idr", required: true }, { k: "cac", label: "Cost to win a customer", type: "idr", hint: "Only from real spending" }, { k: "cac_basis", label: "How that was measured" },
  { k: "cost_evidence", label: "How sure is the cost?", type: "select", required: true, options: EVIDENCE_OPTIONS }, { k: "cost_basis", label: "Where the cost comes from", type: "area" },
  { k: "upfront_pct", label: "Paid on the day, %", type: "num", required: true }, { k: "balance_by", label: "Rest paid by", type: "date" }, { k: "recognise", label: "Earned", type: "select", required: true, options: opts({ sale: "When sold", spread: "Over several months", delivery: "When delivered" }) },
  { k: "spread_months", label: "Months", type: "num", show: (v) => v.recognise === "spread" }, { k: "delivery_on", label: "Delivered on", type: "date", show: (v) => v.recognise === "delivery" }, { k: "cost_on", label: "Costs paid on", type: "date", show: (v) => v.recognise === "delivery" },
  { k: "opening_units", label: "Already sold", type: "num", required: true }, { k: "opening_collected", label: "Already collected (IDR)", type: "idr", required: true }, { k: "capacity", label: "Places available", type: "num" }, { k: "owner_person_id", label: "Owner", type: "person" },
  { k: "channels", label: "How it sells", type: "area" }, { k: "upsell", label: "What to offer next", type: "area" }, { k: "notes", label: "Notes", type: "area" }, { k: "active", label: "In the plan", type: "check" },
];

export function Revenue({ ctx }: { ctx: Ctx }) {
  const { supabase } = useOsMe();
  const { data, usd, fin } = ctx;
  const [scenario, setScenario] = useState<Scenario>("base"), [edit, setEdit] = useState<Product | "new" | null>(null), [err, setErr] = useState<string | null>(null);
  const p = ctx.run(scenario), need = survivalRevenue(p, data.items, scenario, usd).monthly;
  const active = data.products.filter((x) => x.active).sort((a, b) => a.sort - b.sort), sells = active.filter((x) => x.class === "revenue"), rest = active.filter((x) => x.class !== "revenue");
  const lines = [...new Set(sells.map((x) => x.line))], projects = [...new Set(sells.filter((x) => x.project_id).map((x) => x.project_id!))];
  const cell = new Map(data.forecast.filter((f) => f.scenario === scenario).map((f) => [`${f.product_id}:${f.month.slice(0, 7)}`, Number(f.units)]));
  const planned = (x: Product, m: string) => cell.get(`${x.id}:${m.slice(0, 7)}`) ?? 0;
  const setUnits = async (x: Product, month: string, t: string) => {
    const n = t.trim() === "" ? 0 : Number(t.replace(",", "."));
    if (!Number.isFinite(n) || n < 0) return setErr("Type how many you plan to sell, like 12.");
    if (n === planned(x, month)) return;
    const { error } = await supabase.from("os_fin_forecast").upsert({ product_id: x.id, scenario, month, units: n }, { onConflict: "product_id,scenario,month" });
    setErr(error ? flError(error.message) : null); if (!error) ctx.reload();
  };
  const lineRow = (name: string) => {
    const ls = p.lines.filter((l) => l.product.line === name && l.product.class === "revenue"), rev = ls.reduce((a, l) => a + l.revenue, 0), left = ls.reduce((a, l) => a + (l.contribution ?? 0), 0), known = ls.every((l) => !l.units || l.contribution !== null);
    return { key: name, cells: [name, units(ls.reduce((a, l) => a + l.units, 0)), formatIDR(rev), known ? formatIDR(rev - left) : "Unknown", known ? { v: formatIDR(left), cls: signed(left) } : "Unknown", known && rev ? pct((left / rev) * 100) : "—", formatIDR(rev / 12)] };
  };
  const priceRow = (x: Product) => {
    const u = unitEconomics(x, x.price);
    return { key: x.id, cells: [
      <span key="n">{fin.operate ? <button type="button" className="text-left underline decoration-[#C9D1DB] underline-offset-2 hover:decoration-current" onClick={() => setEdit(x)}>{x.name}</button> : x.name}{x.price_status === "proposed" && <Badge tone="violet" className="ml-2">Proposed</Badge>}</span>,
      formatIDR(x.price), u.direct === null ? "Unknown" : formatIDR(u.direct + u.fee), u.contribution === null ? "Unknown" : { v: formatIDR(u.contribution), cls: signed(u.contribution) }, pct(u.marginPct), u.breakEvenPrice === null ? "Unknown" : formatIDR(u.breakEvenPrice),
      x.recommended_price === null ? "—" : { v: formatIDR(x.recommended_price), cls: Number(x.recommended_price) !== Number(x.price) ? "font-semibold" : undefined }, x.max_discount_pct === null ? "—" : `${Number(x.max_discount_pct)}%`, <EvidenceBadge key="e" value={x.cost_evidence} />,
    ] };
  };
  return (
    <div className="space-y-6" data-testid="os-fpa-revenue">
      <div className="flex flex-wrap items-center justify-between gap-2"><ScenarioPicker value={scenario} onChange={setScenario} />{fin.operate && <button type="button" className={btnPrimary} onClick={() => setEdit("new")}>Add a product</button>}</div>
      <Section title="By business line, 12 months">
        <NumTable testId="os-fpa-lines" caption="Revenue by business line" head={["Line", "Sales", "Revenue", "Direct cost and fees", "Left over", "Margin", "Revenue per month"]} rows={lines.map(lineRow)} />
        <Note className="mt-2">Left over is before shared costs, prizes, pay and tax. Sales are a plan, not a promise.</Note>
      </Section>
      {projects.map((id) => {
        const b = projectBreakEven(p, id, data.items, usd);
        return (
          <Section key={id} title={`Break-even: ${ctx.projectName(id)}`}>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid={`os-fpa-be-${id}`}>
              <Stat label="One-off costs" value={shortIDR(b.fixed)} hint={b.missing.length ? `Not known: ${b.missing.join(", ")}` : undefined} />
              <Stat label={`Needed: ${b.best?.product.name ?? "sales"}`} value={units(b.units)} hint={`The other seats ${b.others < 0 ? "lose" : "add"} ${shortIDR(Math.abs(b.others))}`} />
              <Stat label="Planned" value={units(b.planned)} tone={b.units !== null && b.planned < b.units ? "red" : undefined} />
              <Stat label="Result in this plan" value={shortIDR(b.contribution)} tone={b.contribution < 0 ? "red" : undefined} hint={b.missing.length ? "Before the unknown costs" : undefined} />
            </div>
          </Section>
        );
      })}
      <Section title="Price and margin per sale">
        <NumTable testId="os-fpa-units" min={980} caption="Price and margin per sale" head={["Product", "Price", "Cost and fee", "Left per sale", "Margin", "Lowest price that covers cost", "Recommended", "Largest discount", "Cost is"]} rows={sells.map(priceRow)} />
        <Note className="mt-2">Classes are costed as if full. Recommended prices are advice: changing one here never changes a website or a checkout.</Note>
      </Section>
      <Section title="Sales needed if one product paid every bill">
        <Note className="mb-2">Monthly cost to cover: {formatIDR(need)}.</Note>
        <NumTable min={420} caption="Sales needed by product" head={["Product", "Sales a month", "Revenue a month"]} rows={sells.filter((x) => x.price).map((x) => { const t = monthlyTarget(x, need); return { key: x.id, cells: [x.name, units(t.units), t.revenue === null ? "—" : formatIDR(t.revenue)] }; })} />
      </Section>
      <Section title="Planned sales by month">
        <Note className="mb-2">{fin.operate ? "Type over a number and leave the box: the whole plan updates. " : ""}Subscriptions count new customers only; the plan works out who stays.</Note>
        <ErrorLine message={err} />
        <NumTable testId="os-fpa-forecast" min={1120} caption="Planned sales by month" head={["Product", ...p.months.map(monthLabel), "Total"]} rows={sells.map((x) => ({ key: `${x.id}${scenario}`, cells: [
          x.name, ...p.months.map((m) => fin.operate
            ? <input key={`${m}${planned(x, m)}`} aria-label={`${x.name}, ${monthLabel(m)}`} inputMode="decimal" defaultValue={planned(x, m) || ""} placeholder="0" onBlur={(e) => setUnits(x, m, e.target.value)} className="min-h-8 w-14 rounded-lg border border-[#DDE2E8] px-1.5 py-1 text-right text-sm focus:border-[#577E90] focus:outline-none focus:ring-2 focus:ring-[#577E90]" />
            : units(planned(x, m))), units(p.months.reduce((a, m) => a + planned(x, m), 0))] }))} />
      </Section>
      {rest.length > 0 && (
        <Section title="Work that doesn't sell anything">
          <ul className={cn(panel, "divide-y divide-[#F0F2F5]")}>{rest.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2.5 text-sm"><span className="font-medium">{x.name}</span><Badge tone="teal">{CLASS_LABEL[x.class]}</Badge>
              {fin.operate && <button type="button" className={cn(btnGhost, "ml-auto")} onClick={() => setEdit(x)}>Edit<span className="sr-only"> {x.name}</span></button>}<span className={cn("basis-full text-xs", muted)}>{x.notes}</span></li>
          ))}</ul>
        </Section>
      )}
      {sells.length > 0 && <PriceCalculator products={sells} />}
      {edit && <EditSheet ctx={ctx} title={edit === "new" ? "Add a product" : "Edit product"} table="os_fin_products" row={edit === "new" ? null : edit} fields={PRODUCT_FIELDS} onClose={() => setEdit(null)}
        intro="For planning only. Live prices are changed on the product itself, after approval."
        defaults={{ company_code: "IEL", class: "revenue", revenue_model: "one_time", unit: "sale", price_status: "proposed", fee_pct: 0, fee_flat: 0, cost_evidence: "missing", upfront_pct: 100, recognise: "sale", opening_units: 0, opening_collected: 0, active: true }} />}
    </div>
  );
}

function PriceCalculator({ products }: { products: Product[] }) {
  const [id, setId] = useState(""), [v, setV] = useState({ price: "", cost: "", fixed: "", margin: "40", off: "0", fill: "" });
  const p = products.find((x) => x.id === id) ?? products[0];
  const money = (t: string, d: number | null) => (t.trim() ? idr(t) : d);
  const list = money(v.price, p.price), price = list === null ? null : Math.round(Number(list) * (1 - (Number(v.off) || 0) / 100)), fill = Number(v.fill) || undefined;
  const shape = { ...p, variable_cost: money(v.cost, p.variable_cost) }, u = unitEconomics(shape, price, fill), target = priceForMargin(shape, Number(v.margin) || 0, fill, 1000), fixed = money(v.fixed, 0);
  const f = (k: keyof typeof v, label: string, ph: string) => <Field label={label}>{(i) => <input id={i} className={input} inputMode="decimal" placeholder={ph} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />}</Field>;
  return (
    <Section title="Try a price">
      <div className={cn(panel, "space-y-3 p-3")} data-testid="os-fpa-calc">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Product">{(i) => <Select id={i} value={p.id} onChange={setId} options={products.map((x) => ({ value: x.id, label: x.name }))} />}</Field>
          {f("price", "Price (IDR)", formatIDR(p.price))}{f("off", "Discount, %", "0")}{f("cost", "Cost per sale", p.variable_cost === null ? "Unknown" : formatIDR(p.variable_cost))}
          {p.group_cost !== null && f("fill", "People in the class", String(p.group_size ?? ""))}{f("fixed", "Fixed cost to recover", "Rp 0")}{f("margin", "Margin you want, %", "40")}
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Left per sale" value={u.contribution === null ? "Unknown" : formatIDR(u.contribution)} tone={u.contribution !== null && u.contribution < 0 ? "red" : undefined} hint={`Margin ${pct(u.marginPct)}`} />
          <Stat label="Sales to recover the cost" value={fixed === null ? "—" : units(breakEvenUnits(fixed, u.contribution))} />
          <Stat label={`Price for a ${v.margin || 0}% margin`} value={target === null ? "Not possible" : formatIDR(target)} />
          <Stat label="Biggest discount before a loss" value={pct(u.maxDiscountPct)} hint={u.groupBreakEven ? `A class needs ${u.groupBreakEven} people` : undefined} />
        </div>
        <Note>Nothing here is saved. Empty boxes use the plan&apos;s numbers.</Note>
      </div>
    </Section>
  );
}
