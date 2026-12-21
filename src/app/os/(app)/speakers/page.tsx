"use client";

import { useMemo, useState } from "react";
import { FileText, Plus } from "lucide-react";
import { useDirectory, useQuery } from "@/components/os/data";
import { RecordSheet } from "@/components/os/records";
import { TableExport, type ExportColumn } from "@/components/os/table-export";
import { Empty, ErrorLine, Field, Loading, PageTitle, RowList, Select, Sheet, btn, btnPrimary, input, linkCls, muted } from "@/components/os/ui";
import { fmtDate, fmtDateTime, personLabel, relativeDue } from "@/lib/os/meta";
import { TOR_FIELDS } from "@/lib/os/speaker-tor";
import { StageSelect } from "@/components/os/stage-select";
import { cn } from "@/lib/utils";

type Speaker = { id: string; full_name: string; expertise: string | null; background: string | null; position: string | null; organization: string | null; linkedin_url: string | null; contact_phone: string | null; contact_email: string | null; source: string | null; notes: string | null };
type Approach = { id: string; speaker_id: string; programme: string; session_label: string | null; topic: string | null; responsible_division: string; pic_person_id: string | null; manager_person_id: string | null; channel: string | null; stage: string; outreach_date: string | null; follow_up_date: string | null; meeting_on: string | null; confirmation_status: string; fee_basis: string | null; tor_status: string; tor_url: string | null; next_action: string | null; notes: string | null; updated_at: string };
type Ev = { id: number; at: string; actor_person_id: string | null; action: string; from_status: string | null; to_status: string | null; note: string | null };

export const SPEAKER_STAGES = [
  { value: "research", label: "Research" }, { value: "to_approach", label: "To approach" }, { value: "approached", label: "Approached" }, { value: "follow_up", label: "Follow-up" },
  { value: "interested", label: "Interested" }, { value: "meeting", label: "Meeting" }, { value: "confirmed", label: "Confirmed" }, { value: "completed", label: "Completed" },
  { value: "declined", label: "Declined" }, { value: "unresponsive", label: "Unresponsive" }, { value: "on_hold", label: "On hold" },
];
const TONE: Record<string, "neutral" | "blue" | "green" | "amber" | "red" | "violet"> = { confirmed: "green", completed: "green", interested: "violet", meeting: "violet", approached: "blue", follow_up: "amber", declined: "red", unresponsive: "red" };
const PROGRAMMES = ["IELS Insight Series", "IELS Circle", "Step Up", "Dare to Dream", "Global Gateway", "Inclusive English Class", "ESP Mentorship", "Global Skills Accelerator", "Campus Talks", "GIF Insight Talk"];

// /os/speakers: the Speaker Approach Tracker, shared by Operations and People. One record per speaker (duplicates are
// refused by name + organisation and by LinkedIn link), one approach per speaker, programme and session, with a stage
// history. Generates the speaker's TOR as an editable Google Doc and links it to the approach.
export default function SpeakersPage() {
  const dir = useDirectory();
  const speakers = useQuery<Speaker[]>((s) => s.from("os_speakers").select("*").order("full_name"), []);
  const approaches = useQuery<Approach[]>((s) => s.from("os_speaker_approaches").select("*").order("updated_at", { ascending: false }), []);
  const [stage, setStage] = useState("");
  const [prog, setProg] = useState("");
  const [q, setQ] = useState("");
  const [spk, setSpk] = useState<Speaker | "new" | null>(null);
  const [app, setApp] = useState<Approach | "new" | null>(null);
  const [tor, setTor] = useState<Approach | null>(null);
  const byId = useMemo(() => new Map((speakers.data ?? []).map((s) => [s.id, s])), [speakers.data]);
  const people = dir?.peopleById ?? new Map();
  if (!speakers.data && speakers.loading) return <Loading />;
  if (speakers.error && !speakers.data?.length) return <div><PageTitle title="Speakers" /><Empty title="Not shared with you" body="The speaker tracker is for Operations, People, managers and founders." /></div>;
  const rows = (approaches.data ?? []).filter((a) => (!stage || a.stage === stage) && (!prog || a.programme === prog) && (!q || (byId.get(a.speaker_id)?.full_name ?? "").toLowerCase().includes(q.toLowerCase())));
  const counts = Object.fromEntries(SPEAKER_STAGES.map((s) => [s.value, (approaches.data ?? []).filter((a) => a.stage === s.value).length]));
  const programmes = Array.from(new Set([...PROGRAMMES, ...(approaches.data ?? []).map((a) => a.programme)]));

  const spkFields = [
    { key: "full_name", label: "Full name", required: true }, { key: "position", label: "Position" }, { key: "organization", label: "Organisation / company" },
    { key: "expertise", label: "Expertise" }, { key: "background", label: "Background", kind: "textarea" as const }, { key: "linkedin_url", label: "LinkedIn (https://…)" },
    { key: "contact_phone", label: "Phone (only if the speaker shared it)" }, { key: "contact_email", label: "Email (only if the speaker shared it)" },
    { key: "source", label: "How we found them", hint: "e.g. referral from a partner, LinkedIn search" }, { key: "notes", label: "Notes", kind: "textarea" as const },
  ];
  const appFields = [
    { key: "speaker_id", label: "Speaker", kind: "select" as const, required: true, options: (speakers.data ?? []).map((s) => ({ value: s.id, label: `${s.full_name}${s.organization ? ` (${s.organization})` : ""}` })) },
    { key: "programme", label: "Programme", kind: "select" as const, required: true, options: programmes },
    { key: "session_label", label: "Session", hint: "e.g. Insight Talk 2, Circle week 3" }, { key: "topic", label: "Topic" },
    { key: "responsible_division", label: "Responsible division", kind: "select" as const, required: true, options: [{ value: "DIV-02", label: "Operations" }, { value: "DIV-05", label: "People" }] },
    { key: "pic_person_id", label: "PIC", kind: "person" as const }, { key: "manager_person_id", label: "Manager", kind: "person" as const },
    { key: "stage", label: "Stage", kind: "select" as const, required: true, options: SPEAKER_STAGES },
    { key: "channel", label: "Channel", kind: "select" as const, options: ["whatsapp", "email", "linkedin", "instagram", "referral", "call", "other"] },
    { key: "outreach_date", label: "First contact", kind: "date" as const }, { key: "follow_up_date", label: "Next follow-up", kind: "date" as const }, { key: "meeting_on", label: "Meeting", kind: "date" as const },
    { key: "confirmation_status", label: "Confirmation", kind: "select" as const, required: true, options: [{ value: "not_confirmed", label: "Not confirmed" }, { value: "tentative", label: "Tentative" }, { value: "confirmed", label: "Confirmed" }, { value: "cancelled", label: "Cancelled" }] },
    { key: "fee_basis", label: "Fee basis", hint: "e.g. Free (pro bono), honorarium" },
    { key: "tor_status", label: "TOR", kind: "select" as const, required: true, options: [{ value: "none", label: "Not started" }, { value: "drafting", label: "Drafting" }, { value: "sent", label: "Sent to speaker" }, { value: "agreed", label: "Agreed" }] },
    { key: "next_action", label: "Next action" }, { key: "notes", label: "Notes", kind: "textarea" as const },
  ];
  const curApp = app && app !== "new" ? app : null;
  const stageLabel = (v: string) => SPEAKER_STAGES.find((s) => s.value === v)?.label ?? v;
  const exportCols: ExportColumn<Approach>[] = [
    { label: "Speaker", value: (a) => byId.get(a.speaker_id)?.full_name ?? a.speaker_id },
    { label: "Email", value: (a) => byId.get(a.speaker_id)?.contact_email, email: true },
    { label: "Phone", value: (a) => byId.get(a.speaker_id)?.contact_phone },
    { label: "Position", value: (a) => byId.get(a.speaker_id)?.position },
    { label: "Organisation", value: (a) => byId.get(a.speaker_id)?.organization },
    { label: "LinkedIn", value: (a) => byId.get(a.speaker_id)?.linkedin_url },
    { label: "Programme", value: (a) => a.programme }, { label: "Session", value: (a) => a.session_label }, { label: "Topic", value: (a) => a.topic },
    { label: "Stage", value: (a) => stageLabel(a.stage) }, { label: "Confirmation", value: (a) => a.confirmation_status.replace(/_/g, " ") },
    { label: "PIC", value: (a) => a.pic_person_id ? personLabel(people, a.pic_person_id, "") : "" },
    { label: "Channel", value: (a) => a.channel }, { label: "First contact", value: (a) => a.outreach_date }, { label: "Next follow-up", value: (a) => a.follow_up_date },
    { label: "Next action", value: (a) => a.next_action }, { label: "TOR", value: (a) => a.tor_status }, { label: "TOR link", value: (a) => a.tor_url },
  ];

  return (
    <div data-testid="os-speakers">
      <PageTitle title="Speakers" description="Speaker Approach Tracker for Operations and People: who we approach, for which programme, where each stands and the next step."
        actions={<><button type="button" className={btn} onClick={() => setSpk("new")}><Plus size={15} aria-hidden="true" />Speaker</button><button type="button" className={btnPrimary} onClick={() => setApp("new")} disabled={!speakers.data?.length}><Plus size={15} aria-hidden="true" />Approach</button></>} />
      <div className="mb-4 flex flex-wrap gap-1.5">
        {SPEAKER_STAGES.map((s) => (
          <button key={s.value} type="button" onClick={() => setStage(stage === s.value ? "" : s.value)} className={cn("rounded-full border px-2.5 py-1 text-xs", stage === s.value ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#DDE2E8] bg-white")}>{s.label} {counts[s.value] ?? 0}</button>
        ))}
      </div>
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <input className={input} placeholder="Find a speaker" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a speaker" />
        <Select ariaLabel="Programme" value={prog} onChange={setProg} placeholder="All programmes" options={programmes} />
        <TableExport rows={rows} columns={exportCols} name="speakers" className="sm:justify-end" testId="os-speakers-export" />
      </div>
      <ErrorLine message={approaches.error} />
      <RowList rows={rows} rowKey={(a) => a.id} testId="os-speaker-approaches" empty={<Empty title="No approaches yet" body="Add the speaker first, then an approach for the programme and session." />}
        columns={[
          { key: "s", label: "Speaker", primary: true, render: (a) => <button type="button" className="text-left font-medium hover:underline" onClick={() => setApp(a)}>{byId.get(a.speaker_id)?.full_name ?? a.speaker_id}</button> },
          { key: "p", label: "Programme", render: (a) => `${a.programme}${a.session_label ? ` · ${a.session_label}` : ""}` },
          { key: "st", label: "Stage", className: "w-40", render: (a) => <StageSelect table="os_speaker_approaches" id={a.id} value={a.stage} options={SPEAKER_STAGES} tone={TONE[a.stage] ?? "neutral"} onChanged={() => approaches.reload()} testId={`os-speaker-stage-${a.id}`} /> },
          { key: "pic", label: "PIC", render: (a) => personLabel(people, a.pic_person_id, "—") },
          { key: "f", label: "Follow-up", render: (a) => { const r = relativeDue(a.follow_up_date); return a.follow_up_date ? <span className={cn(r?.overdue && "font-medium text-[#A12D2F]")}>{r?.overdue ? r.label : fmtDate(a.follow_up_date, { year: false })}</span> : "—"; } },
          { key: "n", label: "Next action", render: (a) => a.next_action ?? "—" },
          { key: "t", label: "TOR", render: (a) => a.tor_url ? <a className={linkCls} href={a.tor_url} target="_blank" rel="noopener noreferrer">{a.tor_status}</a> : <button type="button" className={cn(btn, "min-h-8 px-2")} onClick={() => setTor(a)}><FileText size={13} aria-hidden="true" />TOR</button> },
        ]} />
      <RecordSheet open={!!spk} title={spk && spk !== "new" ? spk.full_name : "New speaker"} table="os_speakers" record={spk && spk !== "new" ? spk as unknown as Record<string, unknown> : null} fields={spkFields}
        onClose={() => setSpk(null)} onSaved={() => { setSpk(null); speakers.reload(); }} />
      <RecordSheet open={!!app} title={curApp ? `${byId.get(curApp.speaker_id)?.full_name ?? ""} · ${curApp.programme}` : "New approach"} table="os_speaker_approaches" record={curApp as unknown as Record<string, unknown> | null} fields={appFields}
        defaults={{ stage: "research", responsible_division: "DIV-02", confirmation_status: "not_confirmed", tor_status: "none" }}
        extra={curApp ? <ApproachExtra a={curApp} speaker={byId.get(curApp.speaker_id)} onTor={() => { setTor(curApp); setApp(null); }} onEditSpeaker={() => { const s = byId.get(curApp.speaker_id); setApp(null); if (s) setSpk(s); }} /> : undefined}
        onClose={() => setApp(null)} onSaved={() => { setApp(null); approaches.reload(); }} />
      <TorSheet a={tor} speaker={tor ? byId.get(tor.speaker_id) : undefined} onClose={() => setTor(null)} onDone={() => { setTor(null); approaches.reload(); }} />
    </div>
  );
}

function ApproachExtra({ a, speaker, onTor, onEditSpeaker }: { a: Approach; speaker?: Speaker; onTor: () => void; onEditSpeaker: () => void }) {
  const dir = useDirectory();
  const ev = useQuery<Ev[]>((s) => s.from("os_workflow_events").select("id, at, actor_person_id, action, from_status, to_status, note").eq("entity_type", "speaker_approach").eq("entity_id", a.id).order("at", { ascending: false }), [a.id]);
  return (
    <div className="space-y-3 text-sm">
      {speaker && <p className={muted}>{[speaker.position, speaker.organization].filter(Boolean).join(", ") || "No position recorded"}{speaker.linkedin_url && <> · <a className={linkCls} href={speaker.linkedin_url} target="_blank" rel="noopener noreferrer">LinkedIn</a></>} · <button type="button" className={linkCls} onClick={onEditSpeaker}>Edit speaker</button></p>}
      <div className="flex gap-2">{a.tor_url ? <a className={btn} href={a.tor_url} target="_blank" rel="noopener noreferrer">Open TOR</a> : null}<button type="button" className={btn} onClick={onTor}><FileText size={14} aria-hidden="true" />{a.tor_url ? "Generate a new TOR" : "Generate TOR"}</button></div>
      <div><p className="font-medium">History</p>
        <ul className="mt-1 space-y-0.5 text-xs">{(ev.data ?? []).map((e) => <li key={e.id}>{fmtDateTime(e.at)} · {personLabel(dir?.peopleById ?? new Map(), e.actor_person_id, "System")} · {e.action === "created" ? `created at ${e.to_status}` : `${e.from_status ?? ""} → ${e.to_status ?? ""}`}{e.note ? ` · ${e.note}` : ""}</li>)}</ul>
      </div>
    </div>
  );
}

function TorSheet({ a, speaker, onClose, onDone }: { a: Approach | null; speaker?: Speaker; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [lastId, setLastId] = useState<string | null>(null);
  if ((a?.id ?? null) !== lastId) { setLastId(a?.id ?? null); setV(a ? { session_title: a.session_label ?? a.topic ?? "" } : {}); setErr(null); setPreview(null); }
  const call = async (mode: "preview" | "save") => {
    if (!a) return;
    setBusy(true); setErr(null);
    const r = await fetch("/os/api/speakers/tor", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ approach_id: a.id, inputs: v, mode }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(j.error ?? "Couldn't generate the TOR."); return; }
    if (mode === "preview") setPreview(j.html); else { if (j.url) window.open(j.url, "_blank", "noopener"); onDone(); }
  };
  return (
    <Sheet open={!!a} onClose={onClose} wide title={`TOR · ${speaker?.full_name ?? ""}`}
      footer={<><button type="button" className={btn} onClick={() => call("preview")} disabled={busy}>Preview</button><button type="button" className={btnPrimary} onClick={() => call("save")} disabled={busy}>{busy ? "Creating…" : "Create Google Doc"}</button></>}>
      <div className="space-y-3 text-sm">
        <p className={muted}>The speaker&apos;s name, position, organisation, programme, fee basis and PIC come from the tracker. Anything you leave empty is marked “[to be confirmed]” in the document, so nothing is guessed. The Doc is saved in the IELSco Programs, Events & Products folder (Speaker TOR) and linked here.</p>
        {TOR_FIELDS.map((f) => (
          <Field key={f.key} label={f.label} hint={f.hint}>{(id) => f.textarea
            ? <textarea id={id} rows={3} className={input} value={v[f.key] ?? ""} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />
            : <input id={id} className={input} value={v[f.key] ?? ""} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />}</Field>
        ))}
        <ErrorLine message={err} />
        {preview && <iframe title="TOR preview" className="h-[480px] w-full rounded-lg border border-[#E1E5EB]" sandbox="" srcDoc={preview} />}
      </div>
    </Sheet>
  );
}
