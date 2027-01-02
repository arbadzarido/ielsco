"use client";

import Link from "next/link";
import { use, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useDirectory, useQuery } from "@/components/os/data";
import { useOsMe } from "@/components/os/OsProvider";
import { PageBody, useUnits } from "@/components/os/units";
import { Empty, ErrorLine, Loading, PageTitle, Section, Stat, StatusBadge, Tabs, btn, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { fmtDate, personLabel } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

const TABS = [
  ["overview", "Dashboard"], ["plan", "Business plan"], ["organisation", "Organisation and team"], ["projects", "Projects"],
  ["roadmap", "Roadmap"], ["product", "Product"], ["operations", "Operations"], ["marketing", "Marketing and growth"],
  ["sales", "Sales and partnerships"], ["finance", "Finance"], ["kpis", "KPIs and OKRs"], ["risks", "Risks"],
  ["sops", "Documents and SOPs"], ["reporting", "Reporting"], ["brand", "Brand"], ["governance", "Governance"],
].map(([key, label]) => ({ key, label }));

type Row = { id: string; title: string; sub?: string | null; status?: string | null; href?: string };

function List({ title, q, empty }: { title: string; q: { data: Row[] | null; error: string | null; loading: boolean }; empty: string }) {
  return (
    <Section title={title}>
      <ErrorLine message={q.error} />
      {q.loading && !q.data ? <Loading /> : !q.data?.length ? <p className={cn("text-sm", muted)}>{empty}</p> : (
        <ul className={cn(panel, "divide-y divide-[#EEF1F4]")}>
          {q.data.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
              <span className="min-w-0">{r.href ? <Link href={r.href} className={linkCls}>{r.title}</Link> : r.title}{r.sub && <span className={cn("block text-xs", muted)}>{r.sub}</span>}</span>
              {r.status && <StatusBadge value={r.status} />}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** Live records of one unit from one table, shaped into rows. */
function useRows(unit: string, table: string, columns: string, map: (r: Record<string, string | null>) => Row, order: string) {
  return useQuery<Row[]>(async (s) => {
    const { data, error } = await s.from(table).select(columns).eq("business_unit", unit).order(order, { nullsFirst: false }).limit(300);
    return { data: data ? (data as unknown as Record<string, string | null>[]).map(map) : null, error };
  }, [unit, table]);
}

function Records({ unit, tab }: { unit: string; tab: string }) {
  const date = (v: string | null) => (v ? fmtDate(v) : null);
  const join = (...v: (string | null | undefined)[]) => v.filter(Boolean).join(" · ") || null;
  const projects = useRows(unit, "os_projects", "id, name, status, due_date", (r) => ({ id: r.id!, title: r.name!, status: r.status, sub: join(r.id, r.due_date && `due ${date(r.due_date)}`), href: `/os/projects/${r.id}` }), "id");
  const tasks = useRows(unit, "os_tasks", "id, title, status, due_date", (r) => ({ id: r.id!, title: r.title!, status: r.status, sub: join(r.id, r.due_date && `due ${date(r.due_date)}`), href: `/os/tasks/${r.id}` }), "due_date");
  const documents = useRows(unit, "os_documents", "id, title", (r) => ({ id: r.id!, title: r.title!, sub: r.id, href: `/os/documents/${r.id}` }), "id");
  const timeline = useRows(unit, "os_timeline_items", "*", (r) => ({ id: r.id!, title: r.title ?? r.name ?? r.id!, status: r.status, sub: join(r.id, date(r.due_date ?? r.end_date)), href: `/os/timeline/${r.id}` }), "id");
  const kpis = useRows(unit, "os_kpis", "id, name", (r) => ({ id: r.id!, title: r.name!, sub: r.id, href: `/os/kpis/${r.id}` }), "id");
  const partners = useRows(unit, "os_partnerships", "*", (r) => ({ id: r.id!, title: r.organisation ?? r.id!, status: r.stage ?? r.status, sub: join(r.id, r.next_action) }), "id");
  const campaigns = useRows(unit, "os_campaigns", "*", (r) => ({ id: r.id!, title: r.name ?? r.title ?? r.id!, status: r.status, href: `/os/campaigns/${r.id}` }), "id");
  const product = useRows(unit, "os_product_items", "*", (r) => ({ id: r.id!, title: r.title ?? r.name ?? r.id!, status: r.status }), "id");

  switch (tab) {
    case "overview": return <><List title="Next tasks" q={{ ...tasks, data: tasks.data?.filter((t) => t.status !== "Done" && t.status !== "Cancelled").slice(0, 10) ?? null }} empty="No open tasks." /></>;
    case "projects": return <List title="Projects" q={projects} empty="No project yet." />;
    case "operations": return <List title="Tasks" q={tasks} empty="No tasks yet." />;
    case "roadmap": return <List title="Master Timeline items" q={timeline} empty="No timeline item yet." />;
    case "kpis": return <List title="KPIs (targets and actual values)" q={kpis} empty="No KPI yet." />;
    case "sales": return <List title="Partnership pipeline" q={partners} empty="No partnership record yet." />;
    case "marketing": return <List title="Campaigns" q={campaigns} empty="No campaign yet." />;
    case "product": return <List title="Product backlog" q={product} empty="No product item yet." />;
    case "sops": return <List title="Documents" q={documents} empty="No document yet." />;
    default: return null;
  }
}

function Dashboard({ unit }: { unit: string }) {
  const q = useQuery<{ status: string; due_date: string | null; owner_person_id: string | null }[]>((s) => s.from("os_tasks").select("status, due_date, owner_person_id").eq("business_unit", unit).limit(5000), [unit]);
  const t = (q.data ?? []).filter((x) => x.status !== "Cancelled");
  const open = t.filter((x) => x.status !== "Done");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
      <Stat label="Open tasks" value={open.length} href={`/os/units/${unit}?tab=operations`} />
      <Stat label="Overdue" value={open.filter((x) => x.due_date && x.due_date < today).length} tone="red" />
      <Stat label="Without an owner" value={open.filter((x) => !x.owner_person_id).length} tone="amber" />
      <Stat label="Done" value={t.length - open.length} />
    </div>
  );
}

function Team({ unit }: { unit: string }) {
  const dir = useDirectory();
  const q = useQuery<{ id: string; person_id: string; role: string; title: string | null }[]>((s) => s.from("os_unit_members").select("id, person_id, role, title").eq("unit_key", unit).is("revoked_at", null).order("role"), [unit]);
  return (
    <List title="Team with access" empty="Nobody yet besides the founders."
      q={{ ...q, data: q.data?.map((m) => ({ id: m.id, title: personLabel(dir?.peopleById ?? new Map(), m.person_id), sub: m.title ?? dir?.peopleById.get(m.person_id)?.org_role ?? null, status: m.role === "lead" ? "Lead" : null })) ?? null }} />
  );
}

function Page({ unit, section }: { unit: string; section: string }) {
  const { supabase, person } = useOsMe();
  const q = useQuery<{ body: string; audience: string; updated_at: string } | null>((s) => s.from("os_unit_pages").select("body, audience, updated_at").eq("unit_key", unit).eq("section", section).maybeSingle(), [unit, section]);
  const lead = useQuery<boolean>((s) => s.rpc("os_unit_lead", { p_unit: unit }), [unit]);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const founderOnly = q.data?.audience === "founder" && person.org_role !== "founder";

  const save = async () => {
    const { error: e } = await supabase.from("os_unit_pages").upsert(
      { unit_key: unit, section, body: draft ?? "", audience: q.data?.audience ?? (section === "finance" ? "lead" : "unit"), updated_by: person.id, updated_at: new Date().toISOString() },
      { onConflict: "unit_key,section" });
    if (e) { setError(e.message); return; }
    setError(null); setDraft(null); q.reload();
  };

  if (q.loading) return <Loading />;
  return (
    <div className={cn(panel, "p-4")}>
      <ErrorLine message={q.error ?? error} />
      {draft !== null ? (
        <>
          <textarea className={cn(input, "min-h-[50vh] font-mono")} aria-label="Page text" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="mt-2 flex gap-2"><button type="button" className={btnPrimary} onClick={save}>Save</button><button type="button" className={btn} onClick={() => setDraft(null)}>Cancel</button></div>
        </>
      ) : (
        <>
          {q.data?.body ? <PageBody text={q.data.body} /> : <p className={cn("text-sm", muted)}>{section === "finance" ? "Visible to the unit lead and founders once written." : "Not written yet."}</p>}
          {lead.data === true && !founderOnly && <button type="button" className={cn(btn, "mt-4")} onClick={() => setDraft(q.data?.body ?? "")}>Edit page</button>}
        </>
      )}
    </div>
  );
}

export default function UnitPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = use(params);
  const units = useUnits();
  const search = useSearchParams();
  const unit = units.data?.find((u) => u.key === key);
  if (units.loading && !units.data) return <Loading />;
  if (!unit) return <Empty title="Workspace not available" body="You don't have access to this business unit." action={<Link href="/os/units" className={btn}>Your business units</Link>} />;
  const tab = TABS.some((t) => t.key === search.get("tab")) ? search.get("tab")! : "overview";

  return (
    <div data-testid="os-unit-page">
      <PageTitle crumbs={[{ label: "Business units", href: "/os/units" }]} title={unit.name} description={[unit.promise, unit.legal_name].filter(Boolean).join(" · ")} />
      <Tabs label={`${unit.name} sections`} tabs={TABS} current={tab} hrefFor={(t) => `/os/units/${key}${t === "overview" ? "" : `?tab=${t}`}`} />
      <div className="space-y-6" key={tab}>
        {tab === "overview" && <Dashboard unit={key} />}
        {tab === "organisation" && <Team unit={key} />}
        <Page unit={key} section={tab} />
        <Records unit={key} tab={tab} />
      </div>
    </div>
  );
}
