"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Coffee, Lock, Plus } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { PeopleSpaceTabs, rpcError, useMyPeople, usePeopleSide } from "@/components/os/peoples-space";
import { Badge, Empty, ErrorLine, Field, Loading, PageTitle, Section, Select, Sheet, btn, btnGhost, btnPrimary, input, muted } from "@/components/os/ui";
import { addDays, fmtDate, todayJakarta } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Cc = { id: string; manager_person_id: string; member_person_id: string; held_on: string; topics: string | null; notes: string | null; follow_ups: string | null; member_note: string | null };

// /os/people-space/cc: Coffee & Conversations, regular 1-on-1s between a manager and each person in their team. Notes
// are read only by the two people in the conversation. Founders and People see only that it happened.
export default function CcPage() {
  const { me, supabase } = useOsMe();
  const people = useMyPeople();
  const peopleSide = usePeopleSide();
  const [rows, setRows] = useState<Cc[] | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<Cc | "new" | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from("os_cc_sessions").select("*").order("held_on", { ascending: false });
    if (error) return setErr(rpcError(error.message));
    const list = (data ?? []) as Cc[];
    setRows(list);
    const ids = [...new Set(list.flatMap((c) => [c.manager_person_id, c.member_person_id]))];
    if (ids.length) {
      const p = await supabase.from("os_people").select("id, full_name, short_name").in("id", ids);
      setNames(new Map(((p.data ?? []) as { id: string; full_name: string; short_name: string | null }[]).map((x) => [x.id, x.short_name || x.full_name])));
    }
  }, [supabase]);
  useEffect(() => { load(); }, [load]);
  const name = (id: string) => names.get(id) ?? people?.find((p) => p.id === id)?.name ?? id;
  const last = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of rows ?? []) if (c.manager_person_id === me.person.id && !m.has(c.member_person_id)) m.set(c.member_person_id, c.held_on);
    return m;
  }, [rows, me.person.id]);
  const today = todayJakarta();

  return (
    <div className="pb-16">
      <PeopleSpaceTabs />
      <PageTitle title="Coffee & Conversations" description="Regular 1-on-1s between managers and their team: a safe space to talk openly, understand challenges and stay engaged."
        actions={people && people.length > 0 ? <button type="button" className={btnPrimary} onClick={() => setOpen("new")} data-testid="os-cc-new"><Plus size={15} aria-hidden="true" />Log a CC</button> : undefined} />
      <p className={cn("mb-4 flex items-center gap-1.5 text-xs", muted)}><Lock size={12} aria-hidden="true" />Notes are visible only to the two of you. Founders and People see the date, never the notes.</p>
      <ErrorLine message={err} />
      {!rows || !people ? <Loading /> : (
        <div className="grid gap-6">
          {people.length > 0 && (
            <Section title="My team">
              <ul className="divide-y divide-[#EEF1F5] rounded-xl border border-[#E6E9EE] bg-white">
                {people.map((p) => { const l = last.get(p.id); const stale = !l || l < addDays(today, -30); return (
                  <li key={p.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <span className="flex-1 font-medium">{p.name}</span>
                    <span className={cn("text-xs", muted)}>{l ? `Last CC ${fmtDate(l)}` : "No CC yet"}</span>
                    {stale && <Badge tone="amber">Due</Badge>}
                  </li>); })}
              </ul>
            </Section>
          )}
          <Section title="Conversations">
            {!rows.length ? <Empty compact title="No conversations yet" body="Your manager logs each CC here after you meet." /> : (
              <ul className="divide-y divide-[#EEF1F5] rounded-xl border border-[#E6E9EE] bg-white" data-testid="os-cc-list">
                {rows.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => setOpen(c)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-[#F7F8FA]">
                      <Coffee size={16} className="text-[#8593A3]" aria-hidden="true" />
                      <span className="flex-1"><span className="font-medium">{c.manager_person_id === me.person.id ? name(c.member_person_id) : name(c.manager_person_id)}</span>{c.topics && <span className={cn("block truncate text-xs", muted)}>{c.topics}</span>}</span>
                      <span className="text-xs">{fmtDate(c.held_on)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          {peopleSide && <Overview name={name} />}
        </div>
      )}
      {open && <CcSheet c={open === "new" ? null : open} people={people ?? []} onClose={() => setOpen(null)} onDone={() => { setOpen(null); load(); }} />}
    </div>
  );
}

function CcSheet({ c, people, onClose, onDone }: { c: Cc | null; people: { id: string; name: string }[]; onClose: () => void; onDone: () => void }) {
  const { me, supabase } = useOsMe();
  const isManager = !c || c.manager_person_id === me.person.id;
  const [f, setF] = useState({ member: c?.member_person_id ?? people[0]?.id ?? "", held_on: c?.held_on ?? todayJakarta(), topics: c?.topics ?? "", notes: c?.notes ?? "", follow_ups: c?.follow_ups ?? "", member_note: c?.member_note ?? "" });
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    setErr(null);
    const patch = isManager ? { topics: f.topics, notes: f.notes, follow_ups: f.follow_ups } : { member_note: f.member_note };
    const { error } = await supabase.rpc("os_cc_save", { p_id: c?.id ?? null, p_member: f.member, p_held_on: isManager ? f.held_on : null, p_patch: patch });
    if (error) setErr(rpcError(error.message)); else onDone();
  };
  const del = async () => {
    if (!c) return;
    const { error } = await supabase.rpc("os_cc_delete", { p_id: c.id });
    if (error) setErr(rpcError(error.message)); else onDone();
  };
  return (
    <Sheet open onClose={onClose} title={c ? `CC · ${fmtDate(c.held_on)}` : "Log a Coffee & Conversation"}
      footer={<>{c && isManager && <button type="button" className={cn(btnGhost, "mr-auto")} onClick={del}>Remove</button>}<button type="button" className={btn} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} onClick={save} disabled={isManager && !f.member} data-testid="os-cc-save">Save</button></>}>
      <div className="space-y-4">
        <ErrorLine message={err} />
        {isManager ? (<>
          {!c && <Field label="With">{(id) => <Select id={id} value={f.member} onChange={(v) => setF({ ...f, member: v })} options={people.map((p) => ({ value: p.id, label: p.name }))} />}</Field>}
          <Field label="Date">{(id) => <input id={id} type="date" className={input} value={f.held_on} onChange={(e) => setF({ ...f, held_on: e.target.value })} />}</Field>
          <Field label="Topics" hint="Short, both of you see it.">{(id) => <input id={id} className={input} value={f.topics} onChange={(e) => setF({ ...f, topics: e.target.value })} maxLength={2000} placeholder="Workload, exams in January, wants to try design" />}</Field>
          <Field label="Notes">{(id) => <textarea id={id} rows={4} className={input} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={4000} />}</Field>
          <Field label="Follow-ups">{(id) => <textarea id={id} rows={2} className={input} value={f.follow_ups} onChange={(e) => setF({ ...f, follow_ups: e.target.value })} maxLength={2000} />}</Field>
          {c?.member_note && <p className="text-sm"><span className={muted}>Their note: </span>{c.member_note}</p>}
        </>) : (<>
          {c?.topics && <p className="text-sm"><span className={muted}>Topics: </span>{c.topics}</p>}
          {c?.notes && <p className="whitespace-pre-line text-sm"><span className={muted}>Notes: </span>{c.notes}</p>}
          {c?.follow_ups && <p className="whitespace-pre-line text-sm"><span className={muted}>Follow-ups: </span>{c.follow_ups}</p>}
          <Field label="Your note" hint="Anything you want to add or correct.">{(id) => <textarea id={id} rows={3} className={input} value={f.member_note} onChange={(e) => setF({ ...f, member_note: e.target.value })} maxLength={2000} />}</Field>
        </>)}
      </div>
    </Sheet>
  );
}

function Overview({ name }: { name: (id: string) => string }) {
  const { supabase } = useOsMe();
  const [rows, setRows] = useState<{ manager: string; member: string; held_on: string }[] | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    (async () => {
      const r = await supabase.rpc("os_cc_overview", { p_since: addDays(todayJakarta(), -90) });
      const list = (r.data ?? []) as { manager: string; member: string; held_on: string }[];
      setRows(list);
      const ids = [...new Set(list.flatMap((x) => [x.manager, x.member]))];
      if (ids.length) { const p = await supabase.from("os_people").select("id, full_name, short_name").in("id", ids); setNames(new Map(((p.data ?? []) as { id: string; full_name: string; short_name: string | null }[]).map((x) => [x.id, x.short_name || x.full_name]))); }
    })();
  }, [supabase]);
  const n = (id: string) => names.get(id) ?? name(id);
  return (
    <Section title="Last 90 days (founders and People)">
      {!rows ? <Loading /> : !rows.length ? <p className={cn("text-sm", muted)}>No CCs logged yet.</p> : (
        <ul className="divide-y divide-[#EEF1F5] rounded-xl border border-[#E6E9EE] bg-white text-sm">
          {rows.map((r, i) => <li key={i} className="flex gap-3 px-3 py-1.5"><span className="flex-1">{n(r.manager)} with {n(r.member)}</span><span className={cn("text-xs", muted)}>{fmtDate(r.held_on)}</span></li>)}
        </ul>
      )}
    </Section>
  );
}
