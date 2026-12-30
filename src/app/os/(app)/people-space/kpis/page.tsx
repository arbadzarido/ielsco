"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { PeopleSpaceTabs, rpcError, useMyPeople } from "@/components/os/peoples-space";
import { Badge, Empty, ErrorLine, Field, Loading, PageTitle, Section, Select, Sheet, btn, btnGhost, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { todayJakarta } from "@/lib/os/meta";
import { KPI_GUIDE, KPI_STATUS, monthLabel, monthStart, shiftMonth } from "@/lib/os/peoples-space";
import { cn } from "@/lib/utils";

type Kpi = { id: string; person_id: string; month: string; title: string; measure: string | null; target: string; weight: number | null; actual: string | null; status: string; member_note: string | null; manager_note: string | null };
const TONE: Record<string, "neutral" | "green" | "teal" | "red"> = { planned: "neutral", met: "green", partly_met: "teal", missed: "red", dropped: "neutral" };

// /os/people-space/kpis: monthly KPI planning. At the end of each month a division manager sets two to four KPIs for
// each person in their team for the month ahead; the person records the actual; the manager closes each one.
// Company and project KPIs stay in /os/kpis.
export default function MemberKpisPage() {
  const { me, supabase } = useOsMe();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const today = todayJakarta();
  const asked = params.get("m") ?? "";
  // Managers plan next month by default; everyone else sees this month.
  const people = useMyPeople();
  const planning = !!people && people.length > 0;
  const month = /^\d{4}-\d{2}$/.test(asked) ? asked : planning ? shiftMonth(today.slice(0, 7), 1) : today.slice(0, 7);
  const [rows, setRows] = useState<Kpi[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ person: string; k: Kpi | null } | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from("os_member_kpis").select("*").eq("month", monthStart(month)).order("created_at");
    if (error) setErr(rpcError(error.message)); else setRows((data ?? []) as Kpi[]);
  }, [supabase, month]);
  useEffect(() => { setRows(null); load(); }, [load]);
  const go = (k: string) => router.replace(`${path}?m=${k}`, { scroll: false });
  const mine = (rows ?? []).filter((k) => k.person_id === me.person.id);
  const byPerson = useMemo(() => {
    const m = new Map<string, Kpi[]>();
    for (const k of rows ?? []) m.set(k.person_id, [...(m.get(k.person_id) ?? []), k]);
    return m;
  }, [rows]);

  return (
    <div className="pb-16">
      <PeopleSpaceTabs />
      <PageTitle title="Monthly KPIs" description="KPIs for each person, set by their manager for the month ahead. Company and project KPIs are in Company KPIs."
        actions={<div className="flex items-center gap-1">
          <button type="button" className={btnGhost} aria-label="Previous month" onClick={() => go(shiftMonth(month, -1))}><ChevronLeft size={16} aria-hidden="true" /></button>
          <span className="min-w-32 text-center text-sm font-medium">{monthLabel(month)}</span>
          <button type="button" className={btnGhost} aria-label="Next month" onClick={() => go(shiftMonth(month, 1))}><ChevronRight size={16} aria-hidden="true" /></button>
        </div>} />
      <ErrorLine message={err} />
      {!rows || !people ? <Loading /> : (
        <div className="grid gap-6">
          <Section title="My KPIs">
            {!mine.length ? <Empty compact title={`No KPIs for ${monthLabel(month)} yet`} body="Your manager sets them at the end of the month before." /> : (
              <ul className="divide-y divide-[#EEF1F5] rounded-xl border border-[#E6E9EE] bg-white" data-testid="os-my-kpis">
                {mine.map((k) => <KpiRow key={k.id} k={k} onOpen={() => setEdit({ person: k.person_id, k })} />)}
              </ul>
            )}
          </Section>
          {planning && (
            <Section title="My team">
              <div className={cn(panel, "mb-4 p-3 text-sm")} data-testid="os-kpi-guide">
                <p className="mb-1 font-semibold">How to set monthly KPIs</p>
                <ul className="list-disc space-y-0.5 pl-5">{KPI_GUIDE.map((g) => <li key={g}>{g}</li>)}</ul>
                <p className={cn("mt-1 text-xs", muted)}>Division KPIs and targets: <Link className={linkCls} href="/os/kpis">Company KPIs</Link>.</p>
              </div>
              <div className="grid gap-3">
                {people.map((p) => {
                  const ks = byPerson.get(p.id) ?? [];
                  return (
                    <div key={p.id} className={cn(panel, "p-3")} data-testid={`os-kpi-person-${p.id}`}>
                      <div className="mb-2 flex items-center gap-2">
                        <p className="flex-1 font-semibold">{p.name}</p>
                        {ks.length < 2 && <Badge tone="amber">{ks.length ? "Add one more" : "Not planned"}</Badge>}
                        <button type="button" className={btn} onClick={() => setEdit({ person: p.id, k: null })}><Plus size={14} aria-hidden="true" />KPI</button>
                      </div>
                      {ks.length > 0 && <ul className="divide-y divide-[#EEF1F5] rounded-lg border border-[#EEF1F5] bg-white">{ks.map((k) => <KpiRow key={k.id} k={k} onOpen={() => setEdit({ person: p.id, k })} />)}</ul>}
                    </div>
                  );
                })}
              </div>
            </Section>
          )}
        </div>
      )}
      {edit && <KpiSheet person={edit.person} month={month} k={edit.k} manager={edit.person !== me.person.id} onClose={() => setEdit(null)} onDone={() => { setEdit(null); load(); }} />}
    </div>
  );
}

function KpiRow({ k, onOpen }: { k: Kpi; onOpen: () => void }) {
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-left text-sm hover:bg-[#F7F8FA]">
        <span className="min-w-0 flex-1"><span className="font-medium">{k.title}</span>{k.measure && <span className={cn("block text-xs", muted)}>{k.measure}</span>}</span>
        <span className="text-xs">Target <strong>{k.target}</strong>{k.actual ? <> · Actual <strong>{k.actual}</strong></> : null}</span>
        <Badge tone={TONE[k.status] ?? "neutral"}>{KPI_STATUS.find((s) => s.value === k.status)?.label ?? k.status}</Badge>
      </button>
    </li>
  );
}

function KpiSheet({ person, month, k, manager, onClose, onDone }: { person: string; month: string; k: Kpi | null; manager: boolean; onClose: () => void; onDone: () => void }) {
  const { supabase } = useOsMe();
  const [f, setF] = useState<Record<string, string>>({
    title: k?.title ?? "", measure: k?.measure ?? "", target: k?.target ?? "", weight: k?.weight != null ? String(k.weight) : "",
    actual: k?.actual ?? "", status: k?.status ?? "planned", member_note: k?.member_note ?? "", manager_note: k?.manager_note ?? "",
  });
  const [err, setErr] = useState<string | null>(null);
  const set = (key: string) => (e: { target: { value: string } }) => setF({ ...f, [key]: e.target.value });
  const save = async () => {
    setErr(null);
    const patch = manager ? { title: f.title, measure: f.measure, target: f.target, weight: f.weight, actual: f.actual, status: f.status, manager_note: f.manager_note } : { actual: f.actual, member_note: f.member_note };
    const { error } = await supabase.rpc("os_member_kpi_save", { p_id: k?.id ?? null, p_person: person, p_month: monthStart(month), p_patch: patch });
    if (error) setErr(rpcError(error.message)); else onDone();
  };
  const del = async () => {
    if (!k) return;
    const { error } = await supabase.rpc("os_member_kpi_delete", { p_id: k.id });
    if (error) setErr(rpcError(error.message)); else onDone();
  };
  return (
    <Sheet open onClose={onClose} title={k ? k.title : `New KPI · ${monthLabel(month)}`}
      footer={<>{manager && k && <button type="button" className={cn(btnGhost, "mr-auto")} onClick={del}><Trash2 size={14} aria-hidden="true" />Remove</button>}<button type="button" className={btn} onClick={onClose}>Cancel</button>
        <button type="button" className={btnPrimary} onClick={save} disabled={manager && (f.title.trim().length < 3 || !f.target.trim())} data-testid="os-kpi-save">Save</button></>}>
      <div className="space-y-4">
        <ErrorLine message={err} />
        {manager ? (<>
          <Field label="KPI">{(id) => <input id={id} className={input} value={f.title} onChange={set("title")} maxLength={200} placeholder="Applicants screened" />}</Field>
          <Field label="How it is measured" hint="Where the evidence is, so nobody has to ask.">{(id) => <input id={id} className={input} value={f.measure} onChange={set("measure")} maxLength={500} placeholder="Count of reviewed CVs in Recruitment" />}</Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Target">{(id) => <input id={id} className={input} value={f.target} onChange={set("target")} maxLength={120} placeholder="40 CVs" />}</Field>
            <Field label="Weight % (optional)">{(id) => <input id={id} type="number" min={0} max={100} className={input} value={f.weight} onChange={set("weight")} />}</Field>
          </div>
          {k && <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Actual">{(id) => <input id={id} className={input} value={f.actual} onChange={set("actual")} maxLength={120} />}</Field>
              <Field label="Result">{(id) => <Select id={id} value={f.status} onChange={(v) => setF({ ...f, status: v })} options={KPI_STATUS} />}</Field>
            </div>
            {k.member_note && <p className="text-sm"><span className={muted}>From the person: </span>{k.member_note}</p>}
            <Field label="Your note">{(id) => <textarea id={id} rows={2} className={input} value={f.manager_note} onChange={set("manager_note")} maxLength={1000} />}</Field>
          </>}
        </>) : (<>
          <p className="text-sm">Target <strong>{k?.target}</strong>{k?.measure ? <span className={muted}> · {k.measure}</span> : null}</p>
          <Field label="Actual">{(id) => <input id={id} className={input} value={f.actual} onChange={set("actual")} maxLength={120} />}</Field>
          <Field label="Note for your manager">{(id) => <textarea id={id} rows={2} className={input} value={f.member_note} onChange={set("member_note")} maxLength={1000} />}</Field>
          {k?.manager_note && <p className="text-sm"><span className={muted}>Manager: </span>{k.manager_note}</p>}
        </>)}
      </div>
    </Sheet>
  );
}
