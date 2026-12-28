"use client";

import { usePublishAssistantContext } from "@/components/os/assistant/page-context";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CircleDot, LayoutGrid, List, Lock, Mic, Plane, Plus, Rocket, Search, Shield, Sparkles } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { useDirectory, useQuery } from "@/components/os/data";
import { PROJECT_COLUMNS, ProjectSheet, type ProjectRow } from "@/components/os/work-forms";
import { Empty, Loading, Progress, PageTitle, RowList, Section, Select, StatusBadge, ErrorLine, btnGhost, btnPrimary, input, muted, panel, ring } from "@/components/os/ui";
import { PROJECT_STATUSES, WORKSPACES, companyName, fmtDate, personLabel, relativeDue } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

// Programmes used to be their own menu group; they sit with the projects now (feedback, 27 December 2026).
const PROGRAMMES = [
  { href: "/os/circle", label: "IELS Circle", body: "Speaking club sessions and hosts.", icon: CircleDot },
  { href: "/os/step-up", label: "Step Up", body: "Cohorts, sessions and decisions.", icon: Rocket },
  { href: "/os/gif", label: "GIF Summer 2027", body: "Delegates, decisions and the programme.", icon: Plane },
  { href: "/os/speakers", label: "Speakers", body: "Speaker pipeline and bookings.", icon: Mic },
  { href: "/os/stories", label: "Stories & opportunities", body: "Member stories and opportunity drops.", icon: Sparkles },
  { href: "/os/community", label: "Community safety", body: "Reports and moderation.", icon: Shield },
];
const LAYOUT_KEY = "os.projects.layout";

export default function ProjectsPage() {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const { me } = useOsMe();
  // List or grid: from the URL when given, otherwise the last choice on this device.
  const [layout, setLayoutState] = useState<"list" | "grid">(params.get("layout") === "grid" ? "grid" : "list");
  useEffect(() => {
    if (params.get("layout")) return;
    try { if (localStorage.getItem(LAYOUT_KEY) === "grid") setLayoutState("grid"); } catch { /* private mode */ }
  }, [params]);
  const setLayout = (v: "list" | "grid") => {
    setLayoutState(v);
    try { localStorage.setItem(LAYOUT_KEY, v); } catch { /* private mode */ }
    const q = new URLSearchParams(params.toString()); q.set("layout", v);
    router.replace(`${path}?${q.toString()}`, { scroll: false });
  };
  const participants = me.person.org_role === "founder" || me.person.org_role === "manager";
  const dir = useDirectory();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [company, setCompany] = useState(params.get("company") ?? "");
  const [division, setDivision] = useState(params.get("division") ?? "");
  const [showClosed, setShowClosed] = useState(false);
  const [creating, setCreating] = useState(params.get("new") === "1");
  usePublishAssistantContext({ filters: { search: q, status, company, division, show_closed: showClosed ? "yes" : "" } });
  const projects = useQuery<ProjectRow[]>((s) => s.from("os_projects").select(PROJECT_COLUMNS).order("due_date", { nullsFirst: false }), []);
  const tasks = useQuery<{ project_id: string; status: string }[]>((s) => s.from("os_tasks").select("project_id, status").not("project_id", "is", null), []);
  const counts = useMemo(() => {
    const m = new Map<string, { done: number; total: number }>();
    (tasks.data ?? []).forEach((t) => {
      if (t.status === "Cancelled") return;
      const c = m.get(t.project_id) ?? { done: 0, total: 0 };
      c.total++; if (t.status === "Done") c.done++;
      m.set(t.project_id, c);
    });
    return m;
  }, [tasks.data]);
  const rows = (projects.data ?? []).filter((p) =>
    (showClosed || !["Completed", "Cancelled"].includes(p.status)) && (!status || p.status === status) && (!company || p.company_code === company)
    && (!division || p.division_id === division) && (!q || `${p.id} ${p.name} ${p.description ?? ""}`.toLowerCase().includes(q.toLowerCase())));

  return (
    <div>
      <PageTitle title="Projects & programmes" description="Projects and initiatives across HQ, IELSco and Elco AI that you can see, and the programmes they run."
        actions={<button type="button" className={btnPrimary} onClick={() => setCreating(true)} data-testid="os-new-project"><Plus size={16} aria-hidden="true" />New project</button>} />
      <div className="mb-4 grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center">
        <label className="relative col-span-2 md:w-64">
          <span className="sr-only">Search projects</span>
          <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8593A3]" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search projects" className={cn(input, "pl-8")} />
        </label>
        <Select ariaLabel="Status" value={status} onChange={setStatus} options={PROJECT_STATUSES} placeholder="Any status" className="md:w-40" />
        <Select ariaLabel="Company" value={company} onChange={setCompany} options={WORKSPACES.map((w) => ({ value: w.code, label: w.name }))} placeholder="All companies" className="md:w-40" />
        <Select ariaLabel="Division" value={division} onChange={setDivision} options={(dir?.divisions ?? []).map((d) => ({ value: d.id, label: d.name }))} placeholder="All divisions" className="col-span-2 md:w-48" />
        <label className="col-span-2 flex min-h-10 items-center gap-2 text-sm text-[#3A4B60]"><input type="checkbox" className="h-4 w-4" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />Show completed and cancelled</label>
        <div className="col-span-2 flex gap-1 md:ml-auto" role="radiogroup" aria-label="Layout">
          {([["list", "List", List], ["grid", "Grid", LayoutGrid]] as const).map(([k, l, Icon]) => (
            <button key={k} type="button" role="radio" aria-checked={layout === k} onClick={() => setLayout(k)} className={cn(btnGhost, layout === k && "bg-[#EEF1F5]")} data-testid={`os-projects-${k}`}><Icon size={15} aria-hidden="true" />{l}</button>
          ))}
        </div>
      </div>
      <ErrorLine message={projects.error} />
      {projects.loading && !projects.data ? <Loading /> : layout === "grid" ? (
        rows.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="os-project-grid">
            {rows.map((p) => { const r = !["Completed", "Cancelled"].includes(p.status) ? relativeDue(p.due_date) : null; return (
              <li key={p.id}>
                <Link href={`/os/projects/${p.id}`} className={cn(panel, ring, "flex h-full flex-col gap-2 p-4 hover:border-[#C9D2DC]")}>
                  <div className="flex items-start gap-2"><p className="min-w-0 flex-1 font-semibold">{p.name}</p><StatusBadge value={p.status} /></div>
                  {p.description && <p className={cn("line-clamp-2 text-sm", muted)}>{p.description}</p>}
                  <p className={cn("text-xs", muted)}>{companyName(p.company_code)}{p.division_id ? ` · ${dir?.divisionById.get(p.division_id)?.name ?? ""}` : ""} · {personLabel(dir?.peopleById ?? new Map(), p.owner_person_id)}</p>
                  <div className="mt-auto flex items-center gap-3"><Progress {...(counts.get(p.id) ?? { done: 0, total: 0 })} /><span className={cn("ml-auto text-xs", r?.overdue && "font-medium text-[#A12D2F]")}>{p.due_date ? (r?.overdue ? r.label : fmtDate(p.due_date)) : "No deadline"}</span></div>
                </Link>
              </li>); })}
          </ul>
        ) : <Empty title={projects.data?.length ? "No projects match" : "No projects yet"} body="Clear the filters to see more." />
      ) : (
        <RowList testId="os-project-list" rows={rows} rowKey={(p) => p.id} rowHref={(p) => `/os/projects/${p.id}`}
          empty={<Empty title={projects.data?.length ? "No projects match" : "No projects yet"} body={projects.data?.length ? "Clear the filters to see more." : "Create the first project for your division. Tasks, documents and decisions can then be linked to it."}
            action={<button type="button" className={btnPrimary} onClick={() => setCreating(true)}>New project</button>} />}
          columns={[
            { key: "name", label: "Project", primary: true, className: "w-[34%]", render: (p) => <span className="truncate">{p.name}</span> },
            { key: "status", label: "Status", className: "w-28", render: (p) => <StatusBadge value={p.status} /> },
            { key: "owner", label: "Owner", className: "w-32", render: (p) => <span className="truncate">{personLabel(dir?.peopleById ?? new Map(), p.owner_person_id)}</span> },
            { key: "where", label: "Company", className: "w-36", render: (p) => <span className="truncate text-xs text-[#66768A]">{companyName(p.company_code)}{p.division_id ? ` · ${dir?.divisionById.get(p.division_id)?.name ?? ""}` : ""}</span> },
            { key: "progress", label: "Progress", className: "w-32", render: (p) => <Progress {...(counts.get(p.id) ?? { done: 0, total: 0 })} /> },
            { key: "due", label: "Deadline", className: "w-32", render: (p) => { const r = !["Completed", "Cancelled"].includes(p.status) ? relativeDue(p.due_date) : null; return <span className={cn("text-xs", r?.overdue && "font-medium text-[#A12D2F]")}>{p.due_date ? (r?.overdue ? r.label : fmtDate(p.due_date)) : "—"}</span>; } },
          ]} />
      )}
      <Section title="Programmes" className="mt-8">
        <ul className={cn(layout === "grid" ? "grid gap-3 sm:grid-cols-2 xl:grid-cols-3" : "divide-y divide-[#EEF1F5] rounded-xl border border-[#E6E9EE] bg-white")} data-testid="os-programmes">
          {[...PROGRAMMES, ...(participants ? [{ href: "/os/participants", label: "Participants", body: "Participant data, founders and managers only.", icon: Lock }] : [])].map((g) => (
            <li key={g.href}>
              <Link href={g.href} className={cn(ring, "flex items-start gap-3", layout === "grid" ? cn(panel, "h-full p-4 hover:border-[#C9D2DC]") : "px-3 py-2.5 hover:bg-[#F7F8FA]")}>
                <g.icon size={17} className="mt-0.5 shrink-0 text-[#577E90]" aria-hidden="true" />
                <span className="min-w-0"><span className="block text-sm font-medium">{g.label}</span><span className={cn("block text-xs", muted)}>{g.body}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>
      <ProjectSheet open={creating} defaults={{ company_code: company || undefined, division_id: division || undefined }} onClose={() => setCreating(false)} onSaved={(id) => router.push(`/os/projects/${id}`)} />
    </div>
  );
}
