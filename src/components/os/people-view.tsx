"use client";

// The People directory (moved from /os/people, which now opens Departments → People).

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { useOsMe } from "./OsProvider";
import { CompleteProfileNudge, DEPARTMENT_OPTIONS, DIVISION_OPTIONS, EditMyProfileSheet, OrgChartView, PersonCard, PersonPhoto, PersonSheet, usePeopleDirectory } from "./people-directory";
import { TableExport, type ExportColumn } from "./table-export";
import { Empty, ErrorLine, Loading, RowList, Select, StatusBadge, Tabs, btn, input } from "./ui";
import { directReports, filterDirectory, nameLines } from "@/lib/os/people-directory";
import { ROLE_LABEL } from "@/lib/os/types";
import { cn } from "@/lib/utils";

const VIEWS = [{ key: "chart", label: "Org chart" }, { key: "directory", label: "Directory" }, { key: "list", label: "List" }];

// Organization & People Directory: who leads what, who reports to whom, and a profile for everyone with a Company OS
// staff account. Everything comes from the People records (os_people, os_person_profiles, os_person_divisions) plus
// each person's own directory profile; see components/os/people-directory.tsx.
/** The People directory: org chart, profile cards and a list. Shown as the People tab of Departments. */
export function PeopleView({ base = "/os/departments?tab=people" }: { base?: string }) {
  const { me } = useOsMe();
  const params = useSearchParams();
  const view = VIEWS.some((v) => v.key === params.get("view")) ? params.get("view")! : "chart";
  const { data, error, reload } = usePeopleDirectory();
  const [q, setQ] = useState("");
  const [department, setDepartment] = useState("");
  const [division, setDivision] = useState("");
  const [team, setTeam] = useState<"" | "mine">("");
  const [open, setOpen] = useState<string | null>(params.get("person"));
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    const onOpen = (e: Event) => setOpen((e as CustomEvent<string>).detail);
    window.addEventListener("os-open-person", onOpen);
    return () => window.removeEventListener("os-open-person", onOpen);
  }, []);

  if (error && !data) return <ErrorLine message={error} />;
  if (!data) return <Loading label="Loading the organization…" />;
  const mine = data.byId.get(me.person.id);
  const hasReports = directReports(data.rows, me.person.id).length > 0;
  const people = filterDirectory(data.rows, data.memberships, { q, department, division, team, me: me.person.id });

  const divisionsOf = (id: string) => data.memberships.filter((d) => d.person_id === id).map((d) => `${DIVISION_OPTIONS.find((o) => o.value === d.division_id)?.label ?? d.division_id}${d.is_manager ? " (manager)" : ""}`);
  const exportCols: ExportColumn<(typeof people)[number]>[] = [
    { label: "Name", value: (p) => p.full_name }, { label: "Preferred name", value: (p) => p.preferred_name },
    { label: "Work email", value: (p) => p.work_email, email: true },
    { label: "Title", value: (p) => p.title ?? ROLE_LABEL[p.org_role as keyof typeof ROLE_LABEL] ?? p.org_role },
    { label: "Divisions", value: (p) => divisionsOf(p.person_id) },
    { label: "Reports to", value: (p) => (p.manager_person_id ? data.byId.get(p.manager_person_id)?.full_name ?? "" : "") },
    { label: "Status", value: (p) => (p.status === "onboarding" ? "Onboarding" : "Active") }, { label: "LinkedIn", value: (p) => p.linkedin_url },
  ];

  const filters = (
    <div className="mb-4 grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center">
      <label className="relative col-span-2 md:w-72">
        <span className="sr-only">Search people</span>
        <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8593A3]" aria-hidden="true" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, role, department or division" className={cn(input, "pl-8")} data-testid="people-search" />
      </label>
      <Select ariaLabel="Department" value={department} onChange={setDepartment} options={DEPARTMENT_OPTIONS} placeholder="All departments" className="md:w-48" />
      <Select ariaLabel="Division" value={division} onChange={setDivision} options={DIVISION_OPTIONS} placeholder="All divisions" className="md:w-40" />
      {hasReports && (
        <Select ariaLabel="Team" value={team} onChange={(v) => setTeam(v as "" | "mine")} options={[{ value: "mine", label: "My direct reports" }]} placeholder="Everyone" className="col-span-2 md:w-44" />
      )}
      <TableExport rows={people} columns={exportCols} name="people" className="col-span-2 md:ml-auto" testId="os-people-export" />
    </div>
  );

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-start gap-2">
        <p className="min-w-0 flex-1 text-sm text-[#66768A]">The organization chart and a profile for everyone on the team. Roles, departments and reporting lines come from the People records; each person keeps their own photo, introduction, goals and links up to date.</p>
        {mine && <button type="button" className={btn} onClick={() => setEditing(true)} data-testid="edit-my-profile-btn">Edit my profile</button>}
      </div>
      <CompleteProfileNudge row={mine} onEdit={() => setEditing(true)} />
      <Tabs label="People views" tabs={VIEWS.map((v) => ({ ...v, count: v.key === "chart" ? undefined : data.rows.length }))} current={view} hrefFor={(k) => `${base}&view=${k}`} />
      <ErrorLine message={error} />

      {view === "chart" && <OrgChartView data={data} onOpen={setOpen} />}

      {view === "directory" && (
        <>
          {filters}
          {people.length ? (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" data-testid="people-grid">
              {people.map((r) => <li key={r.person_id}><PersonCard row={r} data={data} onOpen={setOpen} /></li>)}
            </ul>
          ) : <Empty title="No one matches" body="Clear the search or filters." />}
        </>
      )}

      {view === "list" && (
        <>
          {filters}
          <RowList testId="os-people-list" rows={people} rowKey={(p) => p.person_id} rowHref={(p) => `/os/people/${p.person_id}`}
            empty={<Empty title="No one matches" body="Clear the filters." />}
            columns={[
              { key: "n", label: "Name", primary: true, className: "w-[28%]", render: (p) => <span className="flex min-w-0 items-center gap-2"><PersonPhoto row={p} size={22} /><span className="truncate">{nameLines(p)[0]}</span></span> },
              { key: "t", label: "Title", className: "w-[20%]", render: (p) => <span className="truncate">{p.title ?? ROLE_LABEL[p.org_role as keyof typeof ROLE_LABEL]}</span> },
              { key: "d", label: "Divisions", className: "w-[24%]", render: (p) => <span className="truncate text-xs text-[#66768A]">{data.memberships.filter((d) => d.person_id === p.person_id).map((d) => `${DIVISION_OPTIONS.find((o) => o.value === d.division_id)?.label ?? d.division_id}${d.is_manager ? " (manager)" : ""}`).join(", ") || "—"}</span> },
              { key: "m", label: "Reports to", className: "w-32", render: (p) => <span className="truncate text-xs">{p.manager_person_id && data.byId.get(p.manager_person_id) ? nameLines(data.byId.get(p.manager_person_id)!)[0] : "—"}</span> },
              { key: "s", label: "Status", className: "w-24", hideOnMobile: true, render: (p) => <StatusBadge value={p.status === "onboarding" ? "Onboarding" : "Active"} /> },
            ]} />
        </>
      )}

      <PersonSheet id={open} data={data} onClose={() => setOpen(null)} onEdit={() => { setOpen(null); setEditing(true); }} />
      <EditMyProfileSheet open={editing} row={mine ?? null} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} />
    </div>
  );
}
