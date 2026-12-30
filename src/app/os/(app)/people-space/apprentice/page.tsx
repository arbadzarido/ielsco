"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Check, ExternalLink, Paperclip, Plus, Trash2, X } from "lucide-react";
import { useViewer } from "@/components/os/apprentice-gate";
import { useOsMe } from "@/components/os/OsProvider";
import { PeopleSpaceTabs, rpcError } from "@/components/os/peoples-space";
import { Badge, Empty, ErrorLine, Field, Loading, PageTitle, Section, Select, Sheet, Stat, btn, btnDanger, btnGhost, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { fmtDate, fmtDateTime } from "@/lib/os/meta";
import { RECORD_KINDS, RECORD_STATE, proofKey, recordProgress, type ApprenticeRecord } from "@/lib/os/peoples-space";
import { cn } from "@/lib/utils";

type Appr = { id: string; person_id: string; division_id: string; role_title: string; manager_person_id: string | null; status: string; starts_on: string | null; ends_on: string | null };
const COLS = "id, apprenticeship_id, kind, title, detail, held_on, due_on, state, proof_url, proof_path, note, submitted_at, review_reason, reviewed_at, created_at";

// /os/people-space/apprentice: trainings, assignments and attendance during the apprenticeship. The apprentice submits
// proof (a screenshot of attendance or the task given that day, or a link); the manager approves it or says why not.
// Only approved items count towards the percentage.
export default function ApprenticePage() {
  const viewer = useViewer();
  if (!viewer) return <Loading />;
  return (
    <div className="pb-16">
      <PeopleSpaceTabs />
      {viewer.apprentice ? <MyTracker /> : <ManagerTracker />}
    </div>
  );
}

function useRecords(filter: { apprenticeship?: string | null }) {
  const { supabase } = useOsMe();
  const [rows, setRows] = useState<ApprenticeRecord[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    let q = supabase.from("os_apprentice_records").select(COLS).order("held_on", { ascending: true, nullsFirst: false }).order("created_at");
    if (filter.apprenticeship) q = q.eq("apprenticeship_id", filter.apprenticeship);
    const { data, error } = await q;
    if (error) setErr(rpcError(error.message)); else setRows((data ?? []) as ApprenticeRecord[]);
  }, [supabase, filter.apprenticeship]);
  useEffect(() => { load(); }, [load]);
  return { rows, err, reload: load };
}

function ProgressBar({ rows }: { rows: ApprenticeRecord[] }) {
  const p = recordProgress(rows);
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="os-appr-progress">
      <Stat label="Approved" value={`${p.percent}%`} hint={`${p.approved} of ${p.total}`} />
      <Stat label="Waiting for approval" value={p.waiting} />
      {p.byKind.slice(0, 2).map((k) => <Stat key={k.value} label={k.label} value={`${k.percent}%`} hint={`${k.approved} of ${k.total} approved`} />)}
    </div>
  );
}

function ProofLink({ r }: { r: ApprenticeRecord }) {
  const { supabase } = useOsMe();
  const [busy, setBusy] = useState(false);
  if (r.proof_url) return <a className={cn(linkCls, "inline-flex items-center gap-1 text-xs")} href={r.proof_url} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} aria-hidden="true" />Proof link</a>;
  if (!r.proof_path) return null;
  const open = async () => {
    setBusy(true);
    const { data } = await supabase.storage.from("os-proof").createSignedUrl(r.proof_path!, 300);
    setBusy(false);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };
  return <button type="button" className={cn(linkCls, "inline-flex items-center gap-1 text-xs")} onClick={open} disabled={busy}><Paperclip size={12} aria-hidden="true" />{busy ? "Opening…" : "Proof file"}</button>;
}

function RecordRow({ r, actions, who }: { r: ApprenticeRecord; actions?: ReactNode; who?: string }) {
  const st = RECORD_STATE[r.state] ?? RECORD_STATE.open;
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
      <div className="min-w-0 flex-1">
        {who && <p className="text-xs font-semibold text-[#3A4B60]">{who}</p>}
        <p className="font-medium">{r.title} <span className={cn("text-xs font-normal", muted)}>· {RECORD_KINDS.find((k) => k.value === r.kind)?.label}{r.held_on ? ` · ${fmtDate(r.held_on)}` : ""}{r.due_on ? ` · due ${fmtDate(r.due_on)}` : ""}</span></p>
        {r.detail && <p className={cn("text-xs", muted)}>{r.detail}</p>}
        {r.note && <p className="text-xs">Note: {r.note}</p>}
        {r.state === "rejected" && r.review_reason && <p className="text-xs text-[#A12D2F]">Not approved: {r.review_reason}</p>}
        <div className="mt-0.5 flex flex-wrap gap-3"><ProofLink r={r} />{r.submitted_at && <span className={cn("text-xs", muted)}>Submitted {fmtDateTime(r.submitted_at)}</span>}</div>
      </div>
      <Badge tone={st.tone}>{st.label}</Badge>
      {actions}
    </li>
  );
}

// ── The apprentice's own tracker ────────────────────────────────────────────────────────────────────────────────────
function MyTracker() {
  const { supabase } = useOsMe();
  const [mine, setMine] = useState<{ id: string; status: string; manager: { name: string; short_name: string | null } | null } | null | undefined>(undefined);
  useEffect(() => { Promise.resolve(supabase.rpc("os_my_apprenticeship")).then((r) => setMine((r.data as never) ?? null)).catch(() => setMine(null)); }, [supabase]);
  const { rows, err, reload } = useRecords({ apprenticeship: mine?.id ?? "__none__" });
  const [submit, setSubmit] = useState<ApprenticeRecord | null>(null);
  const [adding, setAdding] = useState(false);
  if (mine === undefined) return <Loading />;
  if (!mine) return <Empty title="No apprenticeship" body="This page is for apprentices. Your onboarding steps are in Onboarding." action={<Link className={btnPrimary} href="/os/onboarding">Go to Onboarding</Link>} />;
  const todo = (rows ?? []).filter((r) => r.state === "open" || r.state === "rejected");
  const rest = (rows ?? []).filter((r) => r.state !== "open" && r.state !== "rejected");
  return (
    <>
      <PageTitle title="My apprenticeship tracker" description={`Trainings, assignments and attendance. Upload proof for each one; ${mine.manager?.short_name || mine.manager?.name || "your manager"} approves it. Only approved items count.`}
        actions={<button type="button" className={btn} onClick={() => setAdding(true)} data-testid="os-appr-log"><Plus size={15} aria-hidden="true" />Log attendance</button>} />
      <ErrorLine message={err} />
      {!rows ? <Loading /> : (
        <div className="grid gap-5">
          <ProgressBar rows={rows} />
          <Section title={`To submit (${todo.length})`}>
            {!todo.length ? <Empty compact title="Nothing to submit" body="New trainings and assignments from your manager appear here." /> : (
              <ul className="divide-y divide-[#EEF1F5] rounded-xl border border-[#E6E9EE] bg-white">
                {todo.map((r) => <RecordRow key={r.id} r={r} actions={<button type="button" className={btnPrimary} onClick={() => setSubmit(r)} data-testid="os-appr-submit">{r.state === "rejected" ? "Resubmit" : "Submit proof"}</button>} />)}
              </ul>
            )}
          </Section>
          <Section title="Submitted">
            {!rest.length ? <p className={cn("text-sm", muted)}>Nothing yet.</p> : <ul className="divide-y divide-[#EEF1F5] rounded-xl border border-[#E6E9EE] bg-white">{rest.map((r) => <RecordRow key={r.id} r={r} />)}</ul>}
          </Section>
        </div>
      )}
      {submit && <SubmitSheet r={submit} onClose={() => setSubmit(null)} onDone={() => { setSubmit(null); reload(); }} />}
      {adding && <AddSheet apprenticeship={mine.id} self onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload(); }} />}
    </>
  );
}

function SubmitSheet({ r, onClose, onDone }: { r: ApprenticeRecord; onClose: () => void; onDone: () => void }) {
  const { supabase, me } = useOsMe();
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true); setErr(null);
    let path: string | null = null;
    if (file) {
      if (file.size > 5 * 1024 * 1024) { setBusy(false); return setErr("Files can be up to 5 MB."); }
      path = proofKey(me.person.id, file.name);
      const up = await supabase.storage.from("os-proof").upload(path, file, { contentType: file.type, upsert: false });
      if (up.error) { setBusy(false); return setErr("The upload failed. Use a PNG, JPG, WebP or PDF up to 5 MB, or paste a link instead."); }
    }
    const { error } = await supabase.rpc("os_apprentice_record_submit", { p_id: r.id, p_proof_url: url.trim() || null, p_proof_path: path, p_note: note });
    setBusy(false);
    if (error) setErr(rpcError(error.message)); else onDone();
  };
  return (
    <Sheet open onClose={onClose} title={`Proof · ${r.title}`}
      footer={<><button type="button" className={btn} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} disabled={busy || (!file && !/^https:\/\//.test(url.trim()))} onClick={send}>{busy ? "Sending…" : "Submit for approval"}</button></>}>
      <div className="space-y-4">
        <p className={cn("text-sm", muted)}>For a training, add a screenshot that shows you were there until the end (attendance list, the end of the call, or the task given in the session). For an assignment, add the work or a link to it.</p>
        <ErrorLine message={err} />
        <Field label="Screenshot or file" hint="PNG, JPG, WebP or PDF, up to 5 MB. Only you, your manager, People and founders can open it.">{(id) => <input id={id} type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className={input} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />}</Field>
        <Field label="Or a link" hint="Google Drive, Docs or another https link.">{(id) => <input id={id} className={input} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" inputMode="url" />}</Field>
        <Field label="Note (optional)">{(id) => <textarea id={id} rows={2} className={input} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} />}</Field>
      </div>
    </Sheet>
  );
}

function AddSheet({ apprenticeship, divisions, self, onClose, onDone }: { apprenticeship?: string; divisions?: { id: string; name: string }[]; self?: boolean; onClose: () => void; onDone: () => void }) {
  const { supabase } = useOsMe();
  const [kind, setKind] = useState(self ? "attendance" : "training");
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [held, setHeld] = useState("");
  const [due, setDue] = useState("");
  const [division, setDivision] = useState(divisions?.[0]?.id ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc("os_apprentice_record_add", { p_apprenticeship: apprenticeship ?? null, p_division: apprenticeship ? null : division, p_kind: kind, p_title: title, p_detail: detail || null, p_held_on: held || null, p_due_on: due || null });
    setBusy(false);
    if (error) setErr(rpcError(error.message)); else onDone();
  };
  const kinds = self ? RECORD_KINDS.filter((k) => k.value !== "assignment") : RECORD_KINDS;
  return (
    <Sheet open onClose={onClose} title={self ? "Log attendance or training" : "Add a training or assignment"}
      footer={<><button type="button" className={btn} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} disabled={busy || title.trim().length < 2 || (!apprenticeship && !division)} onClick={save} data-testid="os-appr-add-save">{busy ? "Saving…" : "Add"}</button></>}>
      <div className="space-y-4">
        <ErrorLine message={err} />
        {!apprenticeship && divisions && <Field label="For every apprentice in" hint="It is added to each running apprenticeship in the division.">{(id) => <Select id={id} value={division} onChange={setDivision} options={divisions.map((d) => ({ value: d.id, label: d.name }))} />}</Field>}
        <Field label="Type">{(id) => <Select id={id} value={kind} onChange={setKind} options={kinds} />}</Field>
        <Field label="Title">{(id) => <input id={id} className={input} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Divisional training 1: Recruitment basics" />}</Field>
        <Field label="What counts as proof (optional)">{(id) => <textarea id={id} rows={2} className={input} value={detail} onChange={(e) => setDetail(e.target.value)} maxLength={2000} />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date held">{(id) => <input id={id} type="date" className={input} value={held} onChange={(e) => setHeld(e.target.value)} />}</Field>
          {!self && <Field label="Proof due">{(id) => <input id={id} type="date" className={input} value={due} onChange={(e) => setDue(e.target.value)} />}</Field>}
        </div>
      </div>
    </Sheet>
  );
}

// ── Managers and People ─────────────────────────────────────────────────────────────────────────────────────────────
function ManagerTracker() {
  const { supabase, me } = useOsMe();
  const [apprs, setApprs] = useState<Appr[] | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [divs, setDivs] = useState<{ id: string; name: string }[]>([]);
  const { rows, err, reload } = useRecords({});
  const [adding, setAdding] = useState<string | "division" | null>(null);
  const [reject, setReject] = useState<ApprenticeRecord | null>(null);
  const [actErr, setActErr] = useState<string | null>(null);
  const [who, setWho] = useState("");

  useEffect(() => {
    let live = true;
    (async () => {
      const a = await supabase.from("os_apprenticeships").select("id, person_id, division_id, role_title, manager_person_id, status, starts_on, ends_on").in("status", ["active", "in_review"]).order("division_id");
      const list = (a.data ?? []) as Appr[];
      const ids = [...new Set(list.map((x) => x.person_id))];
      const [p, d] = await Promise.all([
        ids.length ? supabase.from("os_people").select("id, full_name, short_name").in("id", ids) : Promise.resolve({ data: [] }),
        supabase.from("os_divisions").select("id, name"),
      ]);
      if (!live) return;
      setApprs(list);
      setNames(new Map(((p.data ?? []) as { id: string; full_name: string; short_name: string | null }[]).map((x) => [x.id, x.short_name || x.full_name])));
      const dn = new Map(((d.data ?? []) as { id: string; name: string }[]).map((x) => [x.id, x.name]));
      const managed = new Set(me.divisions.filter((x) => x.is_manager).map((x) => x.division_id));
      setDivs([...new Set(list.map((x) => x.division_id))].filter((id) => me.isAdmin || managed.has(id) || list.some((x) => x.division_id === id && x.manager_person_id === me.person.id)).map((id) => ({ id, name: dn.get(id) ?? id })));
    })();
    return () => { live = false; };
  }, [supabase, me]);

  const byAppr = useMemo(() => {
    const m = new Map<string, ApprenticeRecord[]>();
    for (const r of rows ?? []) m.set(r.apprenticeship_id, [...(m.get(r.apprenticeship_id) ?? []), r]);
    return m;
  }, [rows]);
  const apprById = useMemo(() => new Map((apprs ?? []).map((a) => [a.id, a])), [apprs]);
  const waiting = (rows ?? []).filter((r) => r.state === "submitted" && apprById.has(r.apprenticeship_id));
  const approve = async (r: ApprenticeRecord) => {
    setActErr(null);
    const { error } = await supabase.rpc("os_apprentice_record_review", { p_id: r.id, p_approve: true, p_reason: null });
    if (error) setActErr(rpcError(error.message)); else reload();
  };
  const remove = async (r: ApprenticeRecord) => {
    setActErr(null);
    const { error } = await supabase.rpc("os_apprentice_record_remove", { p_id: r.id });
    if (error) setActErr(rpcError(error.message)); else reload();
  };
  const label = (a?: Appr) => (a ? names.get(a.person_id) ?? a.person_id : "");
  const shown = (apprs ?? []).filter((a) => !who || a.id === who);

  if (!apprs || !rows) return <><PageTitle title="Apprentice tracker" /><ErrorLine message={err} /><Loading /></>;
  return (
    <>
      <PageTitle title="Apprentice tracker" description="Trainings, assignments and attendance for the apprentices you look after. Approve proof, or say why it isn't approved. Only approved items count."
        actions={<>{divs.length > 0 && <button type="button" className={btnPrimary} onClick={() => setAdding("division")} data-testid="os-appr-add"><Plus size={15} aria-hidden="true" />Add for a division</button>}<Link href="/os/onboarding" className={btn}>Onboarding checklists</Link></>} />
      <ErrorLine message={err ?? actErr} />
      {!apprs.length ? <Empty title="No running apprenticeships you look after" body="Apprentices appear here once People activates them." /> : (
        <div className="grid gap-6">
          <Section title={`Waiting for your approval (${waiting.length})`}>
            {!waiting.length ? <p className={cn("text-sm", muted)}>Nothing waiting.</p> : (
              <ul className="divide-y divide-[#EEF1F5] rounded-xl border border-[#E6E9EE] bg-white" data-testid="os-appr-queue">
                {waiting.map((r) => (
                  <RecordRow key={r.id} r={r} who={label(apprById.get(r.apprenticeship_id))} actions={<div className="flex gap-1">
                    <button type="button" className={btnPrimary} onClick={() => approve(r)} data-testid="os-appr-approve"><Check size={15} aria-hidden="true" />Approve</button>
                    <button type="button" className={btnDanger} onClick={() => setReject(r)} data-testid="os-appr-reject"><X size={15} aria-hidden="true" />Not approved</button>
                  </div>} />
                ))}
              </ul>
            )}
          </Section>
          <Section title="Apprentices" action={<Select ariaLabel="Apprentice" value={who} onChange={setWho} placeholder="Everyone" options={apprs.map((a) => ({ value: a.id, label: label(a) }))} className="w-52" />}>
            <div className="grid gap-4">
              {shown.map((a) => {
                const rs = byAppr.get(a.id) ?? [];
                const p = recordProgress(rs);
                return (
                  <div key={a.id} className={cn(panel, "p-3")} data-testid={`os-appr-${a.person_id}`}>
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <p className="flex-1 font-semibold">{label(a)} <span className={cn("text-xs font-normal", muted)}>· {a.role_title}{a.ends_on ? ` · until ${fmtDate(a.ends_on)}` : ""}</span></p>
                      <Badge tone={p.percent >= 80 ? "green" : p.percent >= 50 ? "teal" : "neutral"}>{p.percent}% approved</Badge>
                      <span className={cn("text-xs", muted)}>{p.approved}/{p.total}{p.waiting ? ` · ${p.waiting} waiting` : ""}</span>
                      <button type="button" className={btnGhost} onClick={() => setAdding(a.id)}><Plus size={14} aria-hidden="true" />Add</button>
                    </div>
                    {!rs.length ? <p className={cn("text-sm", muted)}>No trainings or assignments yet.</p> : (
                      <ul className="divide-y divide-[#EEF1F5] rounded-lg border border-[#EEF1F5] bg-white">
                        {rs.map((r) => <RecordRow key={r.id} r={r} actions={r.state !== "approved" ? <button type="button" className={btnGhost} aria-label={`Remove ${r.title}`} onClick={() => remove(r)}><Trash2 size={14} aria-hidden="true" /></button> : undefined} />)}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </Section>
        </div>
      )}
      {adding && <AddSheet apprenticeship={adding === "division" ? undefined : adding} divisions={adding === "division" ? divs : undefined} onClose={() => setAdding(null)} onDone={() => { setAdding(null); reload(); }} />}
      {reject && <RejectSheet r={reject} onClose={() => setReject(null)} onDone={() => { setReject(null); reload(); }} />}
    </>
  );
}

function RejectSheet({ r, onClose, onDone }: { r: ApprenticeRecord; onClose: () => void; onDone: () => void }) {
  const { supabase } = useOsMe();
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const send = async () => {
    const { error } = await supabase.rpc("os_apprentice_record_review", { p_id: r.id, p_approve: false, p_reason: reason });
    if (error) setErr(rpcError(error.message)); else onDone();
  };
  return (
    <Sheet open onClose={onClose} title={`Not approved · ${r.title}`}
      footer={<><button type="button" className={btn} onClick={onClose}>Cancel</button><button type="button" className={btnDanger} disabled={reason.trim().length < 5} onClick={send} data-testid="os-appr-reject-send">Send reason</button></>}>
      <div className="space-y-3">
        <ErrorLine message={err} />
        <p className={cn("text-sm", muted)}>The apprentice sees your reason and can submit new proof.</p>
        <Field label="Reason">{(id) => <textarea id={id} rows={3} className={input} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} placeholder="For example: the screenshot is from the start of the session, not the end." />}</Field>
      </div>
    </Sheet>
  );
}
