"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { PeopleSpaceTabs, rpcError } from "@/components/os/peoples-space";
import { Badge, Empty, ErrorLine, Field, Loading, PageTitle, Select, Sheet, btn, btnPrimary, input, muted } from "@/components/os/ui";
import { fmtDate, fmtDateTime, todayJakarta } from "@/lib/os/meta";
import { RR_STATUS, RR_TYPES } from "@/lib/os/peoples-space";
import { cn } from "@/lib/utils";

type Rr = { id: string; division_id: string; requested_by: string; request_type: string; role_title: string; headcount: number; qualifications: string; responsibilities: string; justification: string; needed_by: string | null; status: string; people_note: string | null; decided_by: string | null; decided_at: string | null; created_at: string };

// /os/people-space/recruitment-requests: a division manager asks People for new positions, replacements or more people.
// People reviews each request, decides, and runs the recruitment once it is approved.
export default function RecruitmentRequestsPage() {
  const { me, supabase } = useOsMe();
  const [rows, setRows] = useState<Rr[] | null>(null);
  const [divs, setDivs] = useState<Map<string, string>>(new Map());
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [peopleSide, setPeopleSide] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<Rr | "new" | null>(null);
  const load = useCallback(async () => {
    const [r, d, ps] = await Promise.all([
      supabase.from("os_recruitment_requests").select("*").order("created_at", { ascending: false }),
      supabase.from("os_divisions").select("id, name"),
      supabase.rpc("os_rr_people_side"),
    ]);
    if (r.error) return setErr(rpcError(r.error.message));
    const list = (r.data ?? []) as Rr[];
    setRows(list); setPeopleSide(ps.data === true);
    setDivs(new Map(((d.data ?? []) as { id: string; name: string }[]).map((x) => [x.id, x.name])));
    const ids = [...new Set(list.flatMap((x) => [x.requested_by, x.decided_by].filter(Boolean) as string[]))];
    if (ids.length) { const p = await supabase.from("os_people").select("id, full_name, short_name").in("id", ids); setNames(new Map(((p.data ?? []) as { id: string; full_name: string; short_name: string | null }[]).map((x) => [x.id, x.short_name || x.full_name]))); }
  }, [supabase]);
  useEffect(() => { load(); }, [load]);
  const managed = me.divisions.filter((d) => d.is_manager).map((d) => d.division_id);
  const canAsk = me.isAdmin || managed.length > 0;

  return (
    <div className="pb-16">
      <PeopleSpaceTabs />
      <PageTitle title="Recruitment requests" description="Division managers ask People for new positions, replacement hires or more people. People reviews each one and runs the recruitment once it is approved."
        actions={canAsk ? <button type="button" className={btnPrimary} onClick={() => setOpen("new")} data-testid="os-rr-new"><Plus size={15} aria-hidden="true" />New request</button> : undefined} />
      <ErrorLine message={err} />
      {!rows ? <Loading /> : !rows.length ? <Empty title="No recruitment requests" body="Requests from your division, and for People every request, appear here." /> : (
        <ul className="divide-y divide-[#EEF1F5] rounded-xl border border-[#E6E9EE] bg-white" data-testid="os-rr-list">
          {rows.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => setOpen(r)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-left text-sm hover:bg-[#F7F8FA]">
                <span className="min-w-0 flex-1"><span className="font-medium">{r.role_title}</span> <span className={cn("text-xs", muted)}>× {r.headcount} · {divs.get(r.division_id) ?? r.division_id} · {RR_TYPES.find((t) => t.value === r.request_type)?.label}</span></span>
                <span className={cn("text-xs", muted)}>{r.needed_by ? `Needed by ${fmtDate(r.needed_by)}` : ""}</span>
                <Badge tone={RR_STATUS[r.status]?.tone ?? "neutral"}>{RR_STATUS[r.status]?.label ?? r.status}</Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open === "new" && <NewSheet divisions={(me.isAdmin ? [...divs.keys()] : managed).map((id) => ({ value: id, label: divs.get(id) ?? id }))} onClose={() => setOpen(null)} onDone={() => { setOpen(null); load(); }} />}
      {open && open !== "new" && <DetailSheet r={open} division={divs.get(open.division_id) ?? open.division_id} names={names} peopleSide={peopleSide} onClose={() => setOpen(null)} onDone={() => { setOpen(null); load(); }} />}
    </div>
  );
}

function NewSheet({ divisions, onClose, onDone }: { divisions: { value: string; label: string }[]; onClose: () => void; onDone: () => void }) {
  const { supabase } = useOsMe();
  const [f, setF] = useState({ division: divisions[0]?.value ?? "", type: "new_position", role: "", headcount: "1", qualifications: "", responsibilities: "", justification: "", needed_by: "" });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const ready = f.division && f.role.trim().length >= 2 && f.qualifications.trim().length >= 5 && f.responsibilities.trim().length >= 5 && f.justification.trim().length >= 5;
  const send = async () => {
    setErr(null);
    const { error } = await supabase.rpc("os_rr_submit", { p_division: f.division, p_type: f.type, p_role: f.role, p_headcount: Number(f.headcount) || 1, p_qualifications: f.qualifications, p_responsibilities: f.responsibilities, p_justification: f.justification, p_needed_by: f.needed_by || null });
    if (error) setErr(rpcError(error.message)); else onDone();
  };
  return (
    <Sheet open onClose={onClose} title="New recruitment request" wide
      footer={<><button type="button" className={btn} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} disabled={!ready} onClick={send} data-testid="os-rr-send">Send to People</button></>}>
      <div className="space-y-4">
        <ErrorLine message={err} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Division">{(id) => <Select id={id} value={f.division} onChange={(v) => setF({ ...f, division: v })} options={divisions} />}</Field>
          <Field label="Type of request">{(id) => <Select id={id} value={f.type} onChange={(v) => setF({ ...f, type: v })} options={RR_TYPES} />}</Field>
          <Field label="Role">{(id) => <input id={id} className={input} value={f.role} onChange={set("role")} maxLength={160} placeholder="Event Associate" />}</Field>
          <Field label="How many">{(id) => <input id={id} type="number" min={1} max={50} className={input} value={f.headcount} onChange={set("headcount")} />}</Field>
        </div>
        <Field label="Required qualifications">{(id) => <textarea id={id} rows={3} className={input} value={f.qualifications} onChange={set("qualifications")} maxLength={3000} />}</Field>
        <Field label="Responsibilities">{(id) => <textarea id={id} rows={3} className={input} value={f.responsibilities} onChange={set("responsibilities")} maxLength={3000} />}</Field>
        <Field label="Why it is needed">{(id) => <textarea id={id} rows={3} className={input} value={f.justification} onChange={set("justification")} maxLength={3000} />}</Field>
        <Field label="Needed by">{(id) => <input id={id} type="date" min={todayJakarta()} className={input} value={f.needed_by} onChange={set("needed_by")} />}</Field>
      </div>
    </Sheet>
  );
}

function DetailSheet({ r, division, names, peopleSide, onClose, onDone }: { r: Rr; division: string; names: Map<string, string>; peopleSide: boolean; onClose: () => void; onDone: () => void }) {
  const { me, supabase } = useOsMe();
  const [status, setStatus] = useState(r.status === "submitted" ? "in_review" : r.status);
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const decide = async (s: string) => {
    setErr(null);
    const { error } = await supabase.rpc("os_rr_decide", { p_id: r.id, p_status: s, p_note: note });
    if (error) setErr(rpcError(error.message)); else onDone();
  };
  const open = !["declined", "filled", "cancelled"].includes(r.status);
  return (
    <Sheet open onClose={onClose} title={`${r.role_title} × ${r.headcount}`} wide
      footer={<>{open && r.requested_by === me.person.id && <button type="button" className={cn(btn, "mr-auto")} onClick={() => decide("cancelled")}>Cancel request</button>}<button type="button" className={btn} onClick={onClose}>Close</button>
        {peopleSide && open && <button type="button" className={btnPrimary} onClick={() => decide(status)} data-testid="os-rr-decide">Update</button>}</>}>
      <div className="space-y-3 text-sm">
        <ErrorLine message={err} />
        <p><Badge tone={RR_STATUS[r.status]?.tone ?? "neutral"}>{RR_STATUS[r.status]?.label}</Badge> <span className={muted}>{division} · {RR_TYPES.find((t) => t.value === r.request_type)?.label} · from {names.get(r.requested_by) ?? r.requested_by} on {fmtDateTime(r.created_at)}{r.needed_by ? ` · needed by ${fmtDate(r.needed_by)}` : ""}</span></p>
        {([["Qualifications", r.qualifications], ["Responsibilities", r.responsibilities], ["Why it is needed", r.justification]] as const).map(([l, v]) => (
          <div key={l}><p className="text-xs font-semibold text-[#3A4B60]">{l}</p><p className="whitespace-pre-line">{v}</p></div>
        ))}
        {r.people_note && <div><p className="text-xs font-semibold text-[#3A4B60]">People</p><p className="whitespace-pre-line">{r.people_note}</p>{r.decided_by && <p className={cn("text-xs", muted)}>Decided by {names.get(r.decided_by) ?? r.decided_by}{r.decided_at ? ` on ${fmtDate(r.decided_at)}` : ""}</p>}</div>}
        {peopleSide && open && (
          <div className="grid gap-3 rounded-lg border border-[#E6E9EE] p-3">
            <Field label="Status">{(id) => <Select id={id} value={status} onChange={setStatus} options={["in_review", "approved", "declined", "recruiting", "filled"].map((s) => ({ value: s, label: RR_STATUS[s].label }))} />}</Field>
            <Field label={status === "declined" ? "Reason (required)" : "Note for the manager"}>{(id) => <textarea id={id} rows={3} className={input} value={note} onChange={(e) => setNote(e.target.value)} maxLength={3000} />}</Field>
          </div>
        )}
      </div>
    </Sheet>
  );
}
