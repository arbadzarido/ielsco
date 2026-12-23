"use client";

// Small data hooks shared by Company OS pages. Every query runs as the signed-in person, so RLS decides the rows.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useOsMe } from "./OsProvider";
import type { OsDivision } from "@/lib/os/types";

export interface DirPerson { id: string; full_name: string; short_name: string | null; org_role: string; status: string }
export interface Directory {
  people: DirPerson[];
  peopleById: Map<string, DirPerson>;
  divisions: OsDivision[];
  divisionById: Map<string, OsDivision>;
  /** Division ids each person belongs to (empty when the signed-in person cannot read memberships). */
  divisionsByPerson: Map<string, Set<string>>;
  /** People flagged as manager of at least one division (empty when the signed-in person cannot read memberships). */
  divisionManagers: Set<string>;
}

/**
 * Who may review tasks: founders and managers (org role Manager, or a team member flagged as a division's manager).
 * Never associates, apprentices or guests. Mirrors public.os_can_review_tasks, which the database enforces.
 */
export function canReviewTasks(p: DirPerson, dir: Pick<Directory, "divisionManagers"> | null | undefined): boolean {
  if (!["active", "onboarding"].includes(p.status)) return false;
  return p.org_role === "founder" || p.org_role === "manager" || (p.org_role === "member" && !!dir?.divisionManagers.has(p.id));
}

const cache = new WeakMap<SupabaseClient, Promise<Directory>>();

async function loadDirectory(supabase: SupabaseClient): Promise<Directory> {
  const [p, d, m] = await Promise.all([
    supabase.from("os_people").select("id, full_name, short_name, org_role, status").order("full_name"),
    supabase.from("os_divisions").select("id, code, name, owner_person_id, drive_folder_id").order("id"),
    supabase.from("os_person_divisions").select("person_id, division_id, is_manager"),
  ]);
  const people = (p.data ?? []) as DirPerson[];
  const divisions = (d.data ?? []) as OsDivision[];
  const divisionsByPerson = new Map<string, Set<string>>();
  const divisionManagers = new Set<string>();
  for (const r of (m.data ?? []) as { person_id: string; division_id: string; is_manager: boolean }[]) {
    const set = divisionsByPerson.get(r.person_id) ?? new Set<string>();
    set.add(r.division_id); divisionsByPerson.set(r.person_id, set);
    if (r.is_manager) divisionManagers.add(r.person_id);
  }
  return { people, peopleById: new Map(people.map((x) => [x.id, x])), divisions, divisionById: new Map(divisions.map((x) => [x.id, x])), divisionsByPerson, divisionManagers };
}

export function useDirectory(): Directory | null {
  const { supabase } = useOsMe();
  const [dir, setDir] = useState<Directory | null>(null);
  useEffect(() => {
    let p = cache.get(supabase);
    if (!p) { p = loadDirectory(supabase); cache.set(supabase, p); }
    let live = true;
    p.then((d) => live && setDir(d));
    return () => { live = false; };
  }, [supabase]);
  return dir;
}

export function invalidateDirectory(supabase: SupabaseClient) { cache.delete(supabase); }

export const DATA_CHANGED = "os-data-changed";
/** Tell every open list on the page that records changed (after the assistant created or updated something). */
export function announceDataChanged() { try { window.dispatchEvent(new Event(DATA_CHANGED)); } catch { /* server */ } }

/** Run a query function and keep {data, error, loading}; reload() re-runs it. */
export function useQuery<T>(fn: (s: SupabaseClient) => PromiseLike<{ data: T | null; error: { message: string } | null }>, deps: unknown[]) {
  const { supabase } = useOsMe();
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    Promise.resolve(run(supabase)).then(
      ({ data, error }) => live && setState({ data, error: error ? friendlyError(error.message) : null, loading: false }),
      (e: unknown) => live && setState({ data: null, error: friendlyError(e instanceof Error ? e.message : String(e)), loading: false }),
    );
    return () => { live = false; };
  }, [run, supabase, tick]);
  // Elco Assistant announces changes it made, so the page behind the panel shows them without a reload.
  useEffect(() => {
    const again = () => setTick((t) => t + 1);
    window.addEventListener(DATA_CHANGED, again);
    return () => window.removeEventListener(DATA_CHANGED, again);
  }, []);
  return { ...state, reload: () => setTick((t) => t + 1) };
}

/** Database errors in words a person can act on. Never echoes SQL or internal identifiers. */
export function friendlyError(message: string): string {
  if (/row-level security|permission denied|42501/i.test(message)) return "You don't have permission to do that here.";
  if (/duplicate key|unique/i.test(message)) return "That already exists.";
  if (/check constraint/i.test(message)) return "One of the values isn't allowed. Check the form and try again.";
  if (/violates foreign key|23503|Unknown project|Unknown parent/i.test(message)) return "A linked record doesn't exist or you can't see it.";
  if (/Failed to fetch|NetworkError/i.test(message)) return "Couldn't reach the server. Check your connection and try again.";
  // Our own trigger messages are written for people already.
  if (/^(Only|A |The |Values|Subtasks|Grants|Comment|This subdivision|That subdivision|This task|You can|Add |Every |Choose |Say what|Unknown reviewer|Use Request review|Quality reports|An A\/B|Mark the comparison|Say why|Someone else|Archive it|Consent|This speaker|A speaker)/.test(message)) return message;
  return "Something went wrong. Please try again.";
}

/** The divisions the signed-in person belongs to, and whether they manage each. */
export function useMyScope() {
  const { me } = useOsMe();
  return useMemo(() => {
    const isFounder = me.person.org_role === "founder";
    const managed = new Set(me.divisions.filter((d) => d.is_manager).map((d) => d.division_id));
    const member = new Set(me.divisions.map((d) => d.division_id));
    return { me, isFounder, isAdmin: me.isAdmin, managed, member, isManager: managed.size > 0 && me.person.org_role !== "member", companies: me.companies };
  }, [me]);
}
