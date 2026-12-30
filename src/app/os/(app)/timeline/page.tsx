"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Diamond } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import Link from "next/link";
import { friendlyError, useDirectory, useQuery } from "@/components/os/data";
import { ErrorLine, KeyValue, Loading, PageTitle, Select, Sheet, StatusBadge, Tabs, btn, btnPrimary, input, muted, panel } from "@/components/os/ui";
import { TIMELINE_STATUSES, WORKSPACES, fmtDate, relativeDue, todayJakarta } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Item = {
  id: string; company_code: string; workstream_code: string | null; workstream_name: string | null; title: string; deliverable: string | null;
  owner_person_id: string | null; owner_name: string | null; lead_division: string | null; supporting_divisions: string | null; dependencies: string | null;
  planned_start: string | null; due_date: string | null; status: string; decision_gate: string | null; budget_dependency: string | null; evidence: string | null;
  risk: string | null; related_event: string | null; linked_refs: string | null; is_major: boolean; planning_label: string | null; lead_division_id: string | null; project_id: string | null;
};
const COLS = "id, company_code, workstream_code, workstream_name, title, deliverable, owner_person_id, owner_name, lead_division, supporting_divisions, dependencies, planned_start, due_date, status, decision_gate, budget_dependency, evidence, risk, related_event, linked_refs, is_major, planning_label, lead_division_id, project_id";
const MONTH = (iso: string) => iso.slice(0, 7);
const monthLabel = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
const dayNum = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86400000);
const BAR: Record<string, string> = { Done: "bg-[#9DC3A8]", "In progress": "bg-[#7FA3B8]", Blocked: "bg-[#E2A3A4]", Deferred: "bg-[#D5D9DF]", Cancelled: "bg-[#E6E9EE]", "Not started": "bg-[#B8C4D2]" };

export default function TimelinePage() {
  const params = useSearchParams();
  const v = params.get("view");
  const view = v === "month" || v === "list" || v === "year" ? v : "programmes";
  const items = useQuery<Item[]>((s) => s.from("os_timeline_items").select(COLS).order("due_date", { nullsFirst: false }), []);
  const [ws, setWs] = useState("");
  const [status, setStatus] = useState("");
  const [majorOnly, setMajorOnly] = useState(false);
  const [decidedOnly, setDecidedOnly] = useState(true);
  const [company, setCompany] = useState(params.get("c") ?? "");
  const [division, setDivision] = useState("");
  const [project, setProject] = useState(params.get("p") ?? "");
  const dir = useDirectory();
  const projects = useQuery<{ id: string; name: string }[]>((s) => s.from("os_projects").select("id, name").order("name").limit(300), []);
  const [open, setOpen] = useState<string | null>(params.get("focus"));
  const all = useMemo(() => items.data ?? [], [items.data]);
  const streams = useMemo(() => Array.from(new Map(all.filter((i) => i.workstream_code).map((i) => [i.workstream_code!, i.workstream_name ?? ""])).entries()).sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })), [all]);
  const rows = all.filter((i) => (!ws || i.workstream_code === ws) && (!status || i.status === status) && (!majorOnly || i.is_major)
    && (!company || i.company_code === company) && (!division || i.lead_division_id === division) && (!project || i.project_id === project));
  const months = useMemo(() => {
    const ds = all.flatMap((i) => [i.planned_start, i.due_date]).filter(Boolean) as string[];
    if (!ds.length) return [] as string[];
    const [a, b] = [ds.reduce((x, y) => (x < y ? x : y)), ds.reduce((x, y) => (x > y ? x : y))];
    const out: string[] = []; let y = Number(a.slice(0, 4)), m = Number(a.slice(5, 7));
    while (`${y}-${String(m).padStart(2, "0")}` <= MONTH(b)) { out.push(`${y}-${String(m).padStart(2, "0")}`); m++; if (m > 12) { m = 1; y++; } }
    return out;
  }, [all]);
  const [month, setMonth] = useState(MONTH(todayJakarta()));
  const selected = all.find((i) => i.id === open) ?? null;

  return (
    <div>
      <PageTitle title="Master Timeline" description="Programme calendar: the decided dates for each programme, month by month. Annual, Monthly and List show every milestone, including proposals and company-wide items." />
      <Tabs label="Timeline views" current={view} hrefFor={(k) => `/os/timeline${k === "programmes" ? "" : `?view=${k}`}`}
        tabs={[{ key: "programmes", label: "Programme calendar" }, { key: "year", label: "Annual" }, { key: "month", label: "Monthly" }, { key: "list", label: "List" }]} />
      <div className="mb-4 grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center">
        <Select ariaLabel="Workstream" value={ws} onChange={setWs} options={streams.map(([c, n]) => ({ value: c, label: `${c} ${n}` }))} placeholder="All workstreams" className="col-span-2 md:w-72" />
        <Select ariaLabel="Status" value={status} onChange={setStatus} options={TIMELINE_STATUSES} placeholder="Any status" className="md:w-36" />
        <Select ariaLabel="Company" value={company} onChange={setCompany} options={WORKSPACES.map((w) => ({ value: w.code, label: w.name }))} placeholder="Company-wide" className="md:w-36" />
        <Select ariaLabel="Division" value={division} onChange={setDivision} options={(dir?.divisions ?? []).map((d) => ({ value: d.id, label: d.name }))} placeholder="All divisions" className="md:w-44" />
        <Select ariaLabel="Project" value={project} onChange={setProject} options={(projects.data ?? []).map((p) => ({ value: p.id, label: `${p.id} · ${p.name}` }))} placeholder="All projects" className="col-span-2 md:w-56" />
        {view === "month" && <Select ariaLabel="Month" value={month} onChange={setMonth} options={months.map((m) => ({ value: m, label: monthLabel(m) }))} className="md:w-32" />}
        <label className="col-span-2 flex min-h-10 items-center gap-2 text-sm text-[#3A4B60]"><input type="checkbox" className="h-4 w-4" checked={majorOnly} onChange={(e) => setMajorOnly(e.target.checked)} />Major milestones only</label>
        {view === "programmes" && <label className="col-span-2 flex min-h-10 items-center gap-2 text-sm text-[#3A4B60]"><input type="checkbox" className="h-4 w-4" checked={decidedOnly} onChange={(e) => setDecidedOnly(e.target.checked)} />Decided dates only</label>}
      </div>
      <ErrorLine message={items.error} />
      {items.loading && !items.data ? <Loading /> : !all.length ? <p className={cn("text-sm", muted)}>No timeline items you can see.</p>
        : view === "programmes" ? <ProgrammeView rows={rows.filter((i) => i.status !== "Cancelled" && (!decidedOnly || i.planning_label === "Decided date"))} projects={projects.data ?? []} onOpen={setOpen} />
        : view === "year" ? <YearView rows={rows} months={months} streams={streams.filter(([c]) => !ws || c === ws)} onOpen={setOpen} />
        : view === "month" ? <MonthView rows={rows.filter((i) => (i.due_date && MONTH(i.due_date) === month) || (i.planned_start && MONTH(i.planned_start) <= month && i.due_date && MONTH(i.due_date) >= month))} streams={streams} onOpen={setOpen} />
        : <ListView rows={rows} onOpen={setOpen} />}
      {selected && <ItemSheet item={selected} onClose={() => setOpen(null)} onSaved={() => items.reload()} />}
    </div>
  );
}

const SHORT = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
/** "13–14 Feb", "25 Nov – 5 Jun" or "20 Mar". */
function dateRange(start: string | null, due: string | null): string {
  const a = start && due && start < due ? start : null;
  if (!due) return start ? SHORT(start) : "—";
  if (!a) return SHORT(due);
  if (MONTH(a) === MONTH(due)) return `${Number(a.slice(8, 10))}–${SHORT(due)}`;
  return `${SHORT(a)} – ${SHORT(due)}`;
}

/** One section per programme (project), with its dated milestones grouped by the month they start in. */
function ProgrammeView({ rows, projects, onOpen }: { rows: Item[]; projects: { id: string; name: string }[]; onOpen: (id: string) => void }) {
  const when = (i: Item) => (i.planned_start && i.due_date && i.planned_start < i.due_date ? i.planned_start : i.due_date) ?? "";
  const dated = rows.filter((i) => i.project_id && i.due_date);
  const groups = Array.from(dated.reduce((m, i) => m.set(i.project_id!, [...(m.get(i.project_id!) ?? []), i]), new Map<string, Item[]>()).entries())
    .map(([pid, list]) => ({ pid, name: projects.find((p) => p.id === pid)?.name ?? pid, list: list.sort((x, y) => when(x).localeCompare(when(y)) || x.id.localeCompare(y.id, undefined, { numeric: true })) }))
    .sort((a, b) => when(a.list[0]).localeCompare(when(b.list[0])));
  if (!groups.length) return <p className={cn("text-sm", muted)}>No programme dates match. Turn off “Decided dates only” to see proposed dates.</p>;
  const today = todayJakarta();
  return (
    <div className="space-y-6" data-testid="os-timeline-programmes">
      {groups.map((g) => {
        const months = Array.from(new Set(g.list.map((i) => MONTH(when(i)))));
        return (
          <section key={g.pid} aria-labelledby={`prog-${g.pid}`}>
            <h2 id={`prog-${g.pid}`} className="mb-2 flex flex-wrap items-baseline gap-x-2 text-base font-semibold text-[#1F2D3D]">
              <Link href={`/os/projects/${g.pid}`} className="hover:underline">{g.name}</Link>
              <span className={cn("text-xs font-normal", muted)}>{g.list.length} dates</span>
            </h2>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {months.map((m) => (
                <div key={m} className={cn(panel, "p-3")}>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[#66768A]">{monthLabel(m)}</p>
                  <ul className="space-y-1">
                    {g.list.filter((i) => MONTH(when(i)) === m).map((i) => {
                      const past = i.due_date! < today || i.status === "Done";
                      return (
                        <li key={i.id}>
                          <button type="button" onClick={() => onOpen(i.id)} title={`${i.id} · ${i.status}${i.planning_label ? ` · ${i.planning_label}` : ""}`}
                            className={cn("flex w-full gap-2 rounded px-1 py-0.5 text-left text-sm hover:bg-[#F3F5F8]", past && "text-[#8A97A8]")}>
                            <span className="w-24 shrink-0 text-xs font-medium tabular-nums text-[#3A4B60]">{dateRange(i.planned_start, i.due_date)}</span>
                            <span className="min-w-0 flex-1">{i.is_major && <Diamond size={10} className="mr-1 inline" aria-label="Major milestone" />}{i.title}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        );
      })}
      <p className={cn("text-xs", muted)}>Each date sits in the month it starts. Select a date for details and to update its status. Company-wide milestones without a programme are in Annual and List.</p>
    </div>
  );
}

/** Simple Gantt-style lanes: one lane per workstream, one bar per item from planned start to due date. */
function YearView({ rows, months, streams, onOpen }: { rows: Item[]; months: string[]; streams: [string, string][]; onOpen: (id: string) => void }) {
  if (!months.length) return null;
  const start = dayNum(`${months[0]}-01`);
  const lastM = months[months.length - 1];
  const end = dayNum(`${lastM}-01`) + new Date(Date.UTC(Number(lastM.slice(0, 4)), Number(lastM.slice(5, 7)), 0)).getUTCDate();
  const span = end - start;
  const pct = (iso: string) => ((dayNum(iso) - start) / span) * 100;
  const today = todayJakarta();
  return (
    <div className={cn(panel, "overflow-x-auto")} data-testid="os-timeline-year">
      <div className="min-w-[880px]">
        <div className="sticky top-0 flex border-b border-[#E6E9EE] bg-[#FAFBFC] text-xs text-[#66768A]">
          <div className="w-44 shrink-0 px-3 py-2 font-medium">Workstream</div>
          <div className="relative flex flex-1">{months.map((m) => <div key={m} className="flex-1 border-l border-[#EEF1F5] px-1.5 py-2">{monthLabel(m)}</div>)}</div>
        </div>
        {streams.map(([code, name]) => {
          const lane = rows.filter((i) => i.workstream_code === code && i.due_date);
          if (!lane.length) return null;
          return (
            <div key={code} className="flex border-b border-[#F0F2F5] last:border-0">
              <div className="w-44 shrink-0 px-3 py-2 text-xs"><p className="font-semibold text-[#1F2D3D]">{code}</p><p className={cn("line-clamp-2", muted)}>{name}</p></div>
              <div className="relative flex-1 py-1.5">
                {months.map((m, i) => <div key={m} className="absolute inset-y-0 border-l border-[#F3F5F8]" style={{ left: `${(i / months.length) * 100}%` }} aria-hidden="true" />)}
                {today >= `${months[0]}-01` && <div className="absolute inset-y-0 w-px bg-[#A12D2F]/50" style={{ left: `${pct(today)}%` }} aria-hidden="true" />}
                <ul className="relative space-y-1">
                  {lane.map((i) => {
                    const s = i.planned_start && i.planned_start <= i.due_date! ? i.planned_start : i.due_date!;
                    const left = pct(s), width = Math.max(pct(i.due_date!) - left + 100 / span, 0.6);
                    return (
                      <li key={i.id} className="relative h-6">
                        <button type="button" onClick={() => onOpen(i.id)} title={`${i.id} ${i.title} · ${fmtDate(s)} – ${fmtDate(i.due_date)}`}
                          className={cn("absolute top-0 flex h-6 min-w-6 items-center gap-1 overflow-hidden rounded px-1.5 text-left text-[11px] font-medium text-[#1F2D3D] hover:ring-2 hover:ring-[#577E90]", BAR[i.status] ?? BAR["Not started"])}
                          style={{ left: `${left}%`, width: `${width}%` }}>
                          {i.is_major && <Diamond size={10} className="shrink-0" aria-label="Major milestone" />}
                          <span className="truncate">{i.title}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          );
        })}
      </div>
      <p className={cn("border-t border-[#E6E9EE] px-3 py-2 text-xs", muted)}>Bars run from planned start to due date. The red line is today. Select a bar for details.</p>
    </div>
  );
}

function MonthView({ rows, streams, onOpen }: { rows: Item[]; streams: [string, string][]; onOpen: (id: string) => void }) {
  if (!rows.length) return <p className={cn("text-sm", muted)}>Nothing planned or due in this month.</p>;
  return (
    <div className="space-y-4" data-testid="os-timeline-month">
      {streams.map(([code, name]) => {
        const lane = rows.filter((i) => i.workstream_code === code);
        if (!lane.length) return null;
        return (
          <section key={code}>
            <h2 className="mb-1.5 text-sm font-semibold">{code} <span className={cn("font-normal", muted)}>{name}</span></h2>
            <ListView rows={lane} onOpen={onOpen} />
          </section>
        );
      })}
    </div>
  );
}

function ListView({ rows, onOpen }: { rows: Item[]; onOpen: (id: string) => void }) {
  return (
    <ul className={cn(panel, "divide-y divide-[#F0F2F5]")} data-testid="os-timeline-list">
      {rows.map((i) => { const r = i.status !== "Done" && i.status !== "Cancelled" ? relativeDue(i.due_date) : null; return (
        <li key={i.id}>
          <button type="button" onClick={() => onOpen(i.id)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-left text-sm hover:bg-[#FAFBFC]">
            <span className="w-14 shrink-0 text-xs text-[#66768A]">{i.id}</span>
            <span className="min-w-0 flex-1">{i.is_major && <Diamond size={11} className="mr-1 inline" aria-label="Major milestone" />}{i.title}</span>
            <span className="text-xs text-[#66768A]">{i.owner_name ?? "—"}</span>
            <span className={cn("w-24 text-xs", r?.overdue && "font-medium text-[#A12D2F]")}>{r?.overdue ? r.label : fmtDate(i.due_date)}</span>
            <StatusBadge value={i.status} />
          </button>
        </li>); })}
      {!rows.length && <li className={cn("px-3 py-3 text-sm", muted)}>No items match.</li>}
    </ul>
  );
}

function ItemSheet({ item, onClose, onSaved }: { item: Item; onClose: () => void; onSaved: () => void }) {
  const { supabase } = useOsMe();
  const [st, setSt] = useState(item.status);
  const [due, setDue] = useState(item.due_date ?? "");
  const [evidence, setEvidence] = useState(item.evidence ?? "");
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    const { data, error } = await supabase.from("os_timeline_items").update({ status: st, due_date: due || null, evidence: evidence || null }).eq("id", item.id).select("id").maybeSingle();
    if (error || !data) return setErr(error ? friendlyError(error.message) : "Only founders and the lead division's manager can change timeline items.");
    onSaved(); onClose();
  }
  return (
    <Sheet open onClose={onClose} title={`${item.id} ${item.title}`} wide
      footer={<><button type="button" className={btn} onClick={onClose}>Close</button><button type="button" className={btnPrimary} onClick={save}>Save</button></>}>
      <div className="space-y-4">
        <ErrorLine message={err} />
        <Link href={`/os/timeline/${item.id}`} className={cn(btn, "w-fit")} data-testid="os-timeline-open">Open the milestone page: dependencies, tasks, events, documents</Link>
        {item.planning_label && <p className="rounded-lg bg-[#FFF7E6] px-3 py-2 text-xs text-[#865400]">{item.planning_label}</p>}
        <KeyValue items={[
          { label: "Workstream", value: `${item.workstream_code ?? ""} ${item.workstream_name ?? ""}` }, { label: "Owner", value: item.owner_name ?? item.owner_person_id ?? "—" },
          { label: "Lead division", value: item.lead_division ?? "—" }, { label: "Supporting", value: item.supporting_divisions ?? "—" },
          { label: "Planned start", value: fmtDate(item.planned_start) }, { label: "Due", value: fmtDate(item.due_date) },
          { label: "Deliverable", value: item.deliverable ?? "—" }, { label: "Dependencies", value: item.dependencies ?? "—" },
          { label: "Decision gate", value: item.decision_gate ?? "—" }, { label: "Budget", value: item.budget_dependency ?? "—" },
          { label: "Risk", value: item.risk ?? "—" }, { label: "Related", value: [item.related_event, item.linked_refs].filter(Boolean).join(" · ") || "—" },
        ]} />
        <div className="grid gap-3 border-t border-[#E6E9EE] pt-4 sm:grid-cols-2">
          <label className="text-xs font-medium text-[#3A4B60]">Status<Select value={st} onChange={setSt} options={TIMELINE_STATUSES} className="mt-1" /></label>
          <label className="text-xs font-medium text-[#3A4B60]">Due date<input type="date" className={cn(input, "mt-1")} value={due} onChange={(e) => setDue(e.target.value)} /></label>
          <label className="text-xs font-medium text-[#3A4B60] sm:col-span-2">Evidence of completion<textarea rows={2} className={cn(input, "mt-1")} value={evidence} onChange={(e) => setEvidence(e.target.value)} /></label>
        </div>
      </div>
    </Sheet>
  );
}
