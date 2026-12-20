// Organization & People Directory (Company OS). Pure helpers, so `node --test` can import this file directly.
// Rows come from public.os_people_directory() (migration 20261217120700); division membership from
// os_person_divisions; department names, order and leads from lib/os/org.ts. Nothing here invents a reporting line:
// "reports to" is os_person_profiles.manager_person_id, and a division's manager is os_person_divisions.is_manager.

import { DEPARTMENTS, DIVISIONS, type DepartmentKey } from "./org.ts";

export interface DirectoryRow {
  person_id: string; full_name: string; preferred_name: string | null; org_role: string; status: string;
  title: string | null; manager_person_id: string | null; work_email: string | null; bio: string | null;
  linkedin_url: string | null; instagram_url: string | null; photo_path: string | null; account_photo_url: string | null;
  /** Apprentices only: the division of their apprenticeship (they are not division members until conversion). */
  division_id?: string | null;
}
export interface Membership { person_id: string; division_id: string; is_manager: boolean }

export interface DivisionNode {
  id: string; code: string; name: string; department: DepartmentKey;
  managers: string[]; members: string[];
}
export interface DepartmentNode {
  key: DepartmentKey; name: string; leadIds: string[]; leadTitle: string; divisions: DivisionNode[];
}
export interface OrgChart {
  leadership: string[]; // founders, CEO first (the founder nobody else in the list reports to)
  departments: DepartmentNode[];
  /** People on the directory with no current division (shown so nobody disappears from the chart). */
  unassigned: string[];
  /** Members of divisions that are not part of the two departments (Finance, Legal and the retired ones). */
  otherDivisions: DivisionNode[];
}

const ROLE_ORDER: Record<string, number> = { founder: 0, manager: 1, member: 2, apprentice: 3 };
const byName = (rows: Map<string, DirectoryRow>) => (a: string, b: string) =>
  (rows.get(a)?.full_name ?? a).localeCompare(rows.get(b)?.full_name ?? b);

export const displayName = (r: Pick<DirectoryRow, "full_name" | "preferred_name">) => r.preferred_name?.trim() || r.full_name;

/** The name people see first, plus the full name underneath when the preferred name differs. */
export function nameLines(r: Pick<DirectoryRow, "full_name" | "preferred_name">): [string, string | null] {
  const d = displayName(r);
  return [d, d === r.full_name ? null : r.full_name];
}

/** Division memberships plus each apprentice's apprenticeship division (as a team member, never a manager). */
export function withApprentices(rows: DirectoryRow[], memberships: Membership[]): Membership[] {
  const extra = rows.filter((r) => r.org_role === "apprentice" && r.division_id
    && !memberships.some((m) => m.person_id === r.person_id && m.division_id === r.division_id))
    .map((r) => ({ person_id: r.person_id, division_id: r.division_id!, is_manager: false }));
  return [...memberships, ...extra];
}

export function buildOrgChart(rows: DirectoryRow[], memberships: Membership[]): OrgChart {
  const byId = new Map(rows.map((r) => [r.person_id, r]));
  const sort = byName(byId);
  const listed = (id: string) => byId.has(id);

  const founders = rows.filter((r) => r.org_role === "founder").map((r) => r.person_id);
  // The top of the chart is the founder who reports to no other founder (the CEO); the others follow.
  founders.sort((a, b) => {
    const top = (id: string) => (byId.get(id)?.manager_person_id && founders.includes(byId.get(id)!.manager_person_id!) ? 1 : 0);
    return top(a) - top(b) || sort(a, b);
  });

  const divNode = (id: string, code: string, name: string, department: DepartmentKey): DivisionNode => {
    const ms = memberships.filter((m) => m.division_id === id && listed(m.person_id));
    const managers = ms.filter((m) => m.is_manager).map((m) => m.person_id).sort(sort);
    const members = ms.filter((m) => !m.is_manager && !managers.includes(m.person_id)).map((m) => m.person_id)
      .sort((a, b) => (ROLE_ORDER[byId.get(a)!.org_role] ?? 9) - (ROLE_ORDER[byId.get(b)!.org_role] ?? 9) || sort(a, b));
    return { id, code, name, department, managers, members };
  };

  const departments: DepartmentNode[] = DEPARTMENTS.map((d) => {
    const divisions = d.divisions.map((code) => DIVISIONS.find((x) => x.code === code)!).map((x) => divNode(x.id, x.code, x.name, d.key));
    // Department lead: whoever the division managers in this department report to, when that is a founder. Falls
    // back to the lead named in org.ts only if it matches a listed founder by first name.
    const counts = new Map<string, number>();
    for (const dv of divisions) for (const m of dv.managers) {
      const to = byId.get(m)?.manager_person_id;
      if (to && byId.get(to)?.org_role === "founder") counts.set(to, (counts.get(to) ?? 0) + 1);
    }
    let leadIds = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id).slice(0, 1);
    if (!leadIds.length) {
      const named = founders.find((id) => byId.get(id)!.full_name.toLowerCase().includes(d.lead.toLowerCase()));
      if (named) leadIds = [named];
    }
    return { key: d.key, name: d.name, leadIds, leadTitle: d.leadTitle, divisions };
  });

  const known = new Set(DIVISIONS.map((d) => d.id));
  const otherIds = [...new Set(memberships.filter((m) => !known.has(m.division_id) && listed(m.person_id)).map((m) => m.division_id))];
  const otherDivisions = otherIds.sort().map((id) => divNode(id, id, id, "operations"));

  const placed = new Set<string>([...founders, ...memberships.filter((m) => listed(m.person_id)).map((m) => m.person_id)]);
  const unassigned = rows.map((r) => r.person_id).filter((id) => !placed.has(id)).sort(sort);
  return { leadership: founders, departments, unassigned, otherDivisions };
}

/** Departments and divisions a person belongs to, for cards and filters. */
export function placementOf(personId: string, memberships: Membership[]) {
  const mine = memberships.filter((m) => m.person_id === personId);
  const divisions = mine.map((m) => ({ ...m, def: DIVISIONS.find((d) => d.id === m.division_id) }));
  const departments = [...new Set(divisions.map((d) => d.def?.department).filter(Boolean))] as DepartmentKey[];
  return { divisions, departments };
}

export interface DirectoryFilter { q?: string; department?: string; division?: string; team?: "mine" | ""; me?: string }

/** Search by name, preferred name, title, department or division; filter by department, division or "my team". */
export function filterDirectory(rows: DirectoryRow[], memberships: Membership[], f: DirectoryFilter): DirectoryRow[] {
  const q = (f.q ?? "").trim().toLowerCase();
  return rows.filter((r) => {
    const place = placementOf(r.person_id, memberships);
    if (f.department && !place.departments.includes(f.department as DepartmentKey)) return false;
    if (f.division && !place.divisions.some((d) => d.division_id === f.division)) return false;
    if (f.team === "mine" && f.me && r.manager_person_id !== f.me) return false;
    if (!q) return true;
    const dept = place.departments.map((k) => DEPARTMENTS.find((d) => d.key === k)?.name ?? k);
    const hay = [r.full_name, r.preferred_name, r.title, r.org_role, ...dept, ...place.divisions.map((d) => d.def?.name ?? d.division_id)]
      .filter(Boolean).join(" ").toLowerCase();
    return q.split(/\s+/).every((w) => hay.includes(w));
  });
}

/** Direct reports of a person (by reporting line), sorted by name. */
export function directReports(rows: DirectoryRow[], personId: string): DirectoryRow[] {
  return rows.filter((r) => r.manager_person_id === personId).sort((a, b) => a.full_name.localeCompare(b.full_name));
}

/** What is still missing from a profile (for the "complete your profile" prompt and the founders' overview). */
export function missingFields(r: DirectoryRow): string[] {
  const out: string[] = [];
  if (!r.photo_path && !r.account_photo_url) out.push("photo");
  if (!r.bio) out.push("bio");
  if (!r.linkedin_url) out.push("LinkedIn");
  if (!r.instagram_url) out.push("Instagram");
  return out;
}

/** Client-side mirror of public.os_directory_link() so the form can show the problem before saving. */
export function normalizeSocial(kind: "linkedin" | "instagram", value: string): { ok: true; value: string | null } | { ok: false; error: string } {
  let v = value.trim();
  if (!v) return { ok: true, value: null };
  if (kind === "instagram") {
    v = v.replace(/^@/, "");
    if (/^[A-Za-z0-9._]{1,30}$/.test(v)) return { ok: true, value: `https://www.instagram.com/${v}/` };
  }
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  v = v.replace(/^http:\/\//i, "https://").replace(/[?#].*$/, "");
  if (kind === "linkedin" && !/^https:\/\/([a-z]{2,3}\.)?(www\.)?linkedin\.com\/\S{1,200}$/i.test(v))
    return { ok: false, error: "Use a LinkedIn profile link, like https://www.linkedin.com/in/your-name" };
  if (kind === "instagram" && !/^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]{1,30}\/?$/i.test(v))
    return { ok: false, error: "Use your Instagram handle or profile link, like @yourname" };
  return { ok: true, value: v };
}

/** "@handle" for an Instagram profile link. */
export const instagramHandle = (url: string | null) => (url ? `@${url.replace(/^https:\/\/(www\.)?instagram\.com\//i, "").replace(/\/$/, "")}` : null);
