"use client";

// People's Space: the tab bar shared by every HR page, and the small pieces those pages share. What anyone can read
// or change is decided in the database (20270201000000_company_os_peoples_space.sql).
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useViewer } from "./apprentice-gate";
import { useOsMe } from "./OsProvider";
import { Tabs } from "./ui";
import { PS_TABS, psTabsFor } from "@/lib/os/peoples-space";

export function PeopleSpaceTabs() {
  const pathname = usePathname();
  const viewer = useViewer();
  if (!viewer) return null;
  const tabs = psTabsFor(viewer);
  const current = PS_TABS.find((t) => t.match.test(pathname))?.key ?? "";
  return (
    <div data-testid="os-people-space-tabs">
      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#8593A3]">People&apos;s Space</p>
      <Tabs label="People's Space" tabs={tabs.map((t) => ({ key: t.key, label: t.label }))} current={current} hrefFor={(k) => tabs.find((t) => t.key === k)!.href} />
    </div>
  );
}

export type PsPerson = { id: string; name: string; full_name: string; org_role: string };

/** The people I set KPIs for and hold CCs with (from the database: those I manage; founders: everyone). */
export function useMyPeople() {
  const { supabase, me } = useOsMe();
  const [people, setPeople] = useState<PsPerson[] | null>(null);
  useEffect(() => {
    let live = true;
    Promise.resolve(supabase.rpc("os_ps_my_people")).then((r) => live && setPeople(((r.data as PsPerson[] | null) ?? []))).catch(() => live && setPeople([]));
    return () => { live = false; };
  }, [supabase, me.person.id]);
  return people;
}

/** Founders and the People manager (and an explicit people grant). */
export function usePeopleSide() {
  const { supabase, me } = useOsMe();
  const [ok, setOk] = useState(false);
  useEffect(() => {
    let live = true;
    if (me.person.org_role === "apprentice") return;
    Promise.resolve(supabase.rpc("os_people_db_access")).then((r) => live && setOk(r.data === true)).catch(() => {});
    return () => { live = false; };
  }, [supabase, me.person.id, me.person.org_role]);
  return ok;
}

export function rpcError(message: string): string {
  // Our own function messages are already written for people; strip Postgres noise from anything else.
  if (/permission denied|42501/i.test(message) && !/Only|not|Founders/i.test(message)) return "You don't have permission to do that.";
  return message.replace(/^.*?ERROR:\s*/, "");
}
