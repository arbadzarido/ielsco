// Founders' "View as" picker: grouping and labels (src/components/os/view-as.tsx). Pure, so it is unit tested.
import type { OrgRole } from "./types";

export interface ViewAsCandidate {
  person_id: string;
  full_name: string;
  short_name: string | null;
  org_role: OrgRole;
  status: string;
  divisions: { id: string; name: string; manager: boolean }[];
}

const GROUPS: { role: OrgRole; title: string }[] = [
  { role: "manager", title: "Managers" },
  { role: "member", title: "Team members and associates" },
  { role: "apprentice", title: "Apprentices" },
  { role: "guest", title: "Guests" },
];

export function describeDivisions(c: Pick<ViewAsCandidate, "divisions">): string {
  if (!c.divisions.length) return "No division yet";
  return c.divisions.map((d) => (d.manager ? `${d.name} (manages)` : d.name)).join(", ");
}

/** Groups candidates by role in GROUPS order and filters by name or division. */
export function groupCandidates(list: ViewAsCandidate[], query: string): { role: OrgRole; title: string; people: ViewAsCandidate[] }[] {
  const q = query.trim().toLowerCase();
  const hit = (c: ViewAsCandidate) => !q || [c.full_name, c.short_name ?? "", ...c.divisions.map((d) => d.name)].some((s) => s.toLowerCase().includes(q));
  return GROUPS.map((g) => ({ ...g, people: list.filter((c) => c.org_role === g.role && hit(c)) })).filter((g) => g.people.length > 0);
}
