"use client";

// Pickers used by the Company OS forms. Options come from the directory the person can read (RLS), so nobody can pick
// a person, company or division they cannot see.
import { canReviewTasks, useDirectory } from "./data";
import { useOsMe } from "./OsProvider";
import { Select } from "./ui";
import { WORKSPACES } from "@/lib/os/meta";

/** Division codes used to keep person pickers relevant. */
export const DIV = { OPS: "DIV-02", GROWTH: "DIV-03", CREATIVE: "DIV-04", PEOPLE: "DIV-05", PARTNERSHIPS: "DIV-06", MARKETING: "DIV-10" } as const;

/**
 * Person picker. With `divisions`, only founders and members of those divisions are offered (the current value always
 * stays in the list). If memberships cannot be read, everyone is offered so the form never ends up empty.
 * With `reviewers`, only founders and managers are offered (see canReviewTasks; the database refuses anyone else). A
 * current value that isn't eligible stays visible, marked, so an old record shows what it says.
 */
export function PersonSelect({ id, value, onChange, placeholder = "Unassigned", ariaLabel, staffOnly = true, divisions, reviewers = false }: {
  id?: string; value: string; onChange: (v: string) => void; placeholder?: string; ariaLabel?: string; staffOnly?: boolean;
  divisions?: (string | null | undefined)[]; reviewers?: boolean;
}) {
  const dir = useDirectory();
  const only = (divisions ?? []).filter((d): d is string => !!d);
  const filterByDivision = only.length > 0 && (dir?.divisionsByPerson.size ?? 0) > 0;
  const people = (dir?.people ?? []).filter((p) => ["active", "onboarding"].includes(p.status) && (!staffOnly || p.org_role !== "guest"))
    .filter((p) => !filterByDivision || p.id === value || p.org_role === "founder" || only.some((d) => dir?.divisionsByPerson.get(p.id)?.has(d)))
    .filter((p) => !reviewers || p.id === value || canReviewTasks(p, dir));
  const current = reviewers && value ? dir?.peopleById.get(value) : undefined;
  const stale = current && !canReviewTasks(current, dir) ? current.id : null;
  if (stale && !people.some((p) => p.id === stale)) people.push(current!);
  return <Select id={id} ariaLabel={ariaLabel} value={value} onChange={onChange} placeholder={placeholder}
    options={people.map((p) => ({ value: p.id, label: (p.short_name ? `${p.short_name} (${p.full_name})` : p.full_name) + (p.id === stale ? " · not a founder or manager" : "") }))} />;
}

export function DivisionSelect({ id, value, onChange, placeholder = "No division (company-wide)", ariaLabel }: {
  id?: string; value: string; onChange: (v: string) => void; placeholder?: string; ariaLabel?: string;
}) {
  const dir = useDirectory();
  return <Select id={id} ariaLabel={ariaLabel} value={value} onChange={onChange} placeholder={placeholder}
    options={(dir?.divisions ?? []).map((d) => ({ value: d.id, label: d.name }))} />;
}

/** Companies the person works in (founders with verified sign-in: all three). */
export function CompanySelect({ id, value, onChange, ariaLabel, includeHq = true }: {
  id?: string; value: string; onChange: (v: string) => void; ariaLabel?: string; includeHq?: boolean;
}) {
  const { me } = useOsMe();
  const options = WORKSPACES.filter((w) => (includeHq && w.code === "HQ") || me.isAdmin || me.companies.includes(w.code))
    .filter((w) => includeHq || w.code !== "HQ")
    .map((w) => ({ value: w.code, label: w.name }));
  return <Select id={id} ariaLabel={ariaLabel} value={value} onChange={onChange} options={options} />;
}

/** The default company for a new record: the first one the person works in. */
export function useDefaultCompany(): string {
  const { me } = useOsMe();
  return me.companies.find((c) => c !== "HQ") ?? me.companies[0] ?? "HQ";
}
