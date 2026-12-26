"use client";

import { useCallback, useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { Watermark } from "@/components/os/apprentice-gate";
import { useOsMe } from "@/components/os/OsProvider";
import { Badge, Empty, ErrorLine, Field, KeyValue, Loading, PageTitle, RowList, Select, Sheet, btn, btnDanger, btnPrimary, input, muted, panel } from "@/components/os/ui";
import { fmtDate, fmtDateTime } from "@/lib/os/meta";
import {
  PARTICIPANT_ACK_INTRO, PARTICIPANT_ACK_VERSION, PARTICIPANT_PROGRAMMES, PARTICIPANT_PURPOSES, PARTICIPANT_STATEMENTS, REVEALS_PER_DAY,
  signatureMatches, type StatementKey,
} from "@/lib/os/participant-data";
import { cn } from "@/lib/utils";

type Level = "founder" | "manager" | "needs_ack" | "off" | "none";
type Status = { level: Level; enabled: boolean; ack_version: string; ack: { accepted_at: string; expires_at: string; version: string } | null; reveals_left: number | null };
type Row = {
  id: string; code: string | null; name: string; email: string | null; phone: string | null; city: string | null; institution: string | null;
  occupation: string | null; english_level: string | null; joined: string; marketing_ok: boolean; minor: boolean;
  programmes: { events: number; course: boolean; stepup: boolean; gif: boolean; member: boolean };
};
type Page = { total: number; rows: Row[]; limit: number; offset: number };
type Oversight = {
  config: { enabled: boolean; changed_at: string | null; changed_by: string | null; note: string | null };
  managers: { person_id: string; name: string; ack: { version: string; accepted_at: string; expires_at: string; typed_name: string } | null; reveals_24h: number; rows_24h: number }[];
  alerts: { actor_person_id: string; reveals: number; rows_listed: number }[];
  recent: { at: string; actor_person_id: string; action: string; user_id: string | null; rows_returned: number | null; query: string | null; purpose: string | null; note: string | null }[];
};

// /os/participants: the IELSco / Elco participant database for founders and managers. Every rule (who, the signed
// statement, masking, the reveal cap, under-18s, logging) is enforced in the database functions this page calls;
// the page only shows their answers. No export, no copy button, no bulk view of contact details.
export default function ParticipantsPage() {
  const { me, supabase } = useOsMe();
  const [status, setStatus] = useState<Status | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const loadStatus = useCallback(async () => {
    const { data, error } = await supabase.rpc("os_participant_access_status");
    if (error) setErr(error.message); else setStatus(data as Status);
  }, [supabase]);
  useEffect(() => { loadStatus(); }, [loadStatus]);

  if (!status) return err ? <ErrorLine message={err} /> : <Loading />;
  const title = <PageTitle title="Participants" description={<span className="inline-flex items-center gap-1.5"><Lock size={13} aria-hidden="true" />Personal data of IELSco and Elco participants. Confidential under UU PDP No. 27/2022. Every search and reveal is recorded.</span>} />;

  if (status.level === "none") return <div>{title}<Empty title="Participant data is for founders and managers" body="Associates and Apprentices don't have access. If your work needs a participant's details, ask your division manager. Founders need two-step verification switched on." /></div>;
  if (status.level === "off") return <div>{title}<Empty title="Participant data isn't open yet" body="A founder opens participant data for managers after the access rules are approved. You'll be asked to sign a confidentiality statement first." /></div>;
  if (status.level === "needs_ack") return <div>{title}<Statement fullName={me.person.full_name} renewing={!!status.ack} onSigned={loadStatus} /></div>;

  return (
    <div data-testid="os-participants">
      <Watermark label={`${me.person.full_name} (${me.person.id})`} />
      {title}
      {status.level === "founder" && <FounderPanel onChange={loadStatus} />}
      {status.level === "manager" && status.ack && (
        <p className={cn("mb-3 text-xs", muted)}>You signed the data statement on {fmtDate(status.ack.accepted_at)} (renew by {fmtDate(status.ack.expires_at)}). {status.reveals_left ?? REVEALS_PER_DAY} of {REVEALS_PER_DAY} reveals left in the last 24 hours.</p>
      )}
      <Directory founder={status.level === "founder"} onReveal={loadStatus} />
    </div>
  );
}

function Statement({ fullName, renewing, onSigned }: { fullName: string; renewing: boolean; onSigned: () => void }) {
  const { supabase } = useOsMe();
  const [checks, setChecks] = useState<Record<StatementKey, boolean>>({ purpose_only: false, no_sharing: false, no_copying: false, report_incidents: false, law_and_agreement: false });
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ready = Object.values(checks).every(Boolean) && signatureMatches(typed, fullName);
  const sign = async () => {
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc("os_participant_ack_accept", { p_version: PARTICIPANT_ACK_VERSION, p_typed_name: typed, p_statements: checks, p_user_agent: navigator.userAgent.slice(0, 300) });
    setBusy(false);
    if (error) setErr(error.message); else onSigned();
  };
  return (
    <div className={cn(panel, "max-w-3xl space-y-4 p-5")} data-testid="os-participant-statement">
      <div>
        <h2 className="text-base font-semibold">Pernyataan Kerahasiaan Data Peserta · Participant Data Confidentiality Statement</h2>
        <p className={cn("text-xs", muted)}>Version {PARTICIPANT_ACK_VERSION}. {renewing ? "The statement changed or your signature expired, so please sign again." : "Sign once before your first use; it is renewed every 12 months."}</p>
      </div>
      <p className="text-sm">{PARTICIPANT_ACK_INTRO.id}</p>
      <p className={cn("text-sm italic", muted)}>{PARTICIPANT_ACK_INTRO.en}</p>
      <ol className="space-y-3">
        {PARTICIPANT_STATEMENTS.map((s, i) => (
          <li key={s.key} className="rounded-lg border border-[#E1E5EB] p-3">
            <label className="flex gap-3 text-sm">
              <input type="checkbox" className="mt-1" checked={checks[s.key]} onChange={(e) => setChecks((c) => ({ ...c, [s.key]: e.target.checked }))} />
              <span><span className="font-medium">{i + 1}. </span>{s.id}<span className={cn("mt-1 block italic", muted)}>{s.en}</span></span>
            </label>
          </li>
        ))}
      </ol>
      <Field label={`Type your full name to sign: ${fullName}`}>{(id) => <input id={id} className={cn(input, "max-w-md")} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />}</Field>
      <ErrorLine message={err} />
      <div className="flex items-center gap-3">
        <button type="button" className={btnPrimary} disabled={!ready || busy} onClick={sign}>Sign and open participant data</button>
        <span className={cn("text-xs", muted)}>Your signature, the time and your browser are recorded. Founders can see who has signed.</span>
      </div>
    </div>
  );
}

function Directory({ founder, onReveal }: { founder: boolean; onReveal: () => void }) {
  const { supabase } = useOsMe();
  const [q, setQ] = useState("");
  const [applied, setApplied] = useState("");
  const [prog, setProg] = useState("");
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<Page | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<Row | null>(null);

  useEffect(() => {
    let live = true;
    supabase.rpc("os_participants_list", { p_query: applied, p_programme: prog, p_limit: 25, p_offset: offset }).then(({ data, error }) => {
      if (!live) return;
      if (error) setErr(error.message); else { setErr(null); setPage(data as Page); }
    });
    return () => { live = false; };
  }, [supabase, applied, prog, offset]);

  const tags = (r: Row) => [r.programmes.gif && "GIF", r.programmes.stepup && "Step Up", r.programmes.course && "Elcourse", r.programmes.member && "Member", r.programmes.events > 0 && `${r.programmes.events} event${r.programmes.events > 1 ? "s" : ""}`].filter(Boolean) as string[];
  return (
    <div>
      <form className="mb-3 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); setOffset(0); setApplied(q.trim()); }}>
        <input className={cn(input, "max-w-xs")} placeholder={founder ? "Name, code, institution, city or email" : "Name, code, institution or city"} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search participants" />
        <Select ariaLabel="Programme" className="max-w-[220px]" value={prog} onChange={(v) => { setOffset(0); setProg(v); }} options={PARTICIPANT_PROGRAMMES.map((p) => ({ value: p.value, label: p.label }))} />
        <button type="submit" className={btn}>Search</button>
        {page && <span className={cn("text-sm", muted)}>{page.total} participant{page.total === 1 ? "" : "s"}</span>}
      </form>
      <ErrorLine message={err} />
      {!page ? <Loading /> : (
        <>
          <RowList rows={page.rows} rowKey={(r) => r.id} testId="os-participants-list" empty={<Empty compact title="No participants match" />}
            columns={[
              { key: "n", label: "Name", primary: true, render: (r) => <button type="button" className="text-left font-medium hover:underline" onClick={() => setOpen(r)}>{r.name}{r.minor && <Badge tone="amber" className="ml-2">Under 18</Badge>}</button> },
              { key: "c", label: "Contact", render: (r) => <span className={muted}>{[r.email, r.phone].filter(Boolean).join(" · ") || "—"}</span> },
              { key: "i", label: "Institution / city", hideOnMobile: true, render: (r) => [r.institution, r.city].filter(Boolean).join(" · ") || "—" },
              { key: "p", label: "Programmes", render: (r) => <span className="flex flex-wrap gap-1">{tags(r).map((t) => <Badge key={t} tone="blue">{t}</Badge>)}{!tags(r).length && "—"}</span> },
              { key: "j", label: "Joined", hideOnMobile: true, className: "w-28", render: (r) => fmtDate(r.joined) },
            ]} />
          <div className="mt-3 flex items-center gap-2">
            <button type="button" className={btn} disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - page.limit))}>Previous</button>
            <button type="button" className={btn} disabled={offset + page.limit >= page.total} onClick={() => setOffset(offset + page.limit)}>Next</button>
            <span className={cn("text-xs", muted)}>{page.total ? `${offset + 1}–${Math.min(offset + page.limit, page.total)}` : ""}</span>
          </div>
        </>
      )}
      <Reveal row={open} founder={founder} onClose={() => setOpen(null)} onDone={onReveal} />
    </div>
  );
}

function Reveal({ row, founder, onClose, onDone }: { row: Row | null; founder: boolean; onClose: () => void; onDone: () => void }) {
  const { supabase } = useOsMe();
  const [purpose, setPurpose] = useState("");
  const [note, setNote] = useState("");
  const [shown, setShown] = useState<{ email: string | null; phone: string | null } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setPurpose(""); setNote(""); setShown(null); setErr(null); }, [row?.id]);
  if (!row) return null;
  const reveal = async () => {
    setErr(null);
    const { data, error } = await supabase.rpc("os_participant_reveal", { p_user: row.id, p_purpose: purpose, p_note: note || null });
    if (error) setErr(error.message); else { setShown(data as { email: string | null; phone: string | null }); onDone(); }
  };
  return (
    <Sheet open onClose={onClose} title={row.name} footer={<button type="button" className={btn} onClick={onClose}>Close</button>}>
      <div className="space-y-4 text-sm">
        <KeyValue items={[
          { label: "Participant code", value: row.code ?? "—" }, { label: "Institution", value: row.institution ?? "—" }, { label: "Occupation", value: row.occupation ?? "—" },
          { label: "City", value: row.city ?? "—" }, { label: "English level", value: row.english_level ?? "—" }, { label: "Joined", value: fmtDate(row.joined) },
          { label: "Marketing messages", value: row.marketing_ok ? "Agreed" : "Not agreed: don't send promotions" },
        ]} />
        <div className="rounded-lg border border-[#E1E5EB] p-3">
          <p className="mb-2 font-medium">Contact details</p>
          {shown ? (
            <KeyValue items={[{ label: "Email", value: shown.email ?? "—" }, { label: "WhatsApp / phone", value: shown.phone ?? "—" }]} />
          ) : row.minor && !founder ? (
            <p className={muted}>This participant is under 18. Only a founder can see their contact details; ask a founder to contact them or their parent or guardian.</p>
          ) : (
            <div className="space-y-2">
              <p className={muted}>{[row.email, row.phone].filter(Boolean).join(" · ") || "No contact details"}</p>
              <Select ariaLabel="Purpose" value={purpose} onChange={setPurpose} placeholder="Why do you need them?" options={PARTICIPANT_PURPOSES.map((p) => ({ value: p.value, label: p.label }))} />
              {purpose === "other" && <input className={input} placeholder="Describe the purpose in a sentence" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />}
              <button type="button" className={btn} disabled={!purpose} onClick={reveal} data-testid="os-participant-reveal">Reveal (recorded)</button>
            </div>
          )}
          <ErrorLine message={err} />
        </div>
        <p className={cn("text-xs", muted)}>Use these details only for the purpose you chose. Don&apos;t copy them into personal chats, spreadsheets or devices.</p>
      </div>
    </Sheet>
  );
}

function FounderPanel({ onChange }: { onChange: () => void }) {
  const { supabase } = useOsMe();
  const [o, setO] = useState<Oversight | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showLog, setShowLog] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("os_participant_oversight");
    if (error) setErr(error.message); else setO(data as Oversight);
  }, [supabase]);
  useEffect(() => { load(); }, [load]);
  if (!o) return err ? <ErrorLine message={err} /> : null;
  const names = new Map(o.managers.map((m) => [m.person_id, m.name]));
  const toggle = async () => {
    const note = window.prompt(o.config.enabled ? "Why are you closing participant data for managers?" : "Note for the record (for example: approved by both founders on 27 Dec)") ?? "";
    if (!note.trim()) return;
    const { error } = await supabase.rpc("os_participant_access_set", { p_enabled: !o.config.enabled, p_note: note });
    if (error) setErr(error.message); else { load(); onChange(); }
  };
  const revoke = async (id: string, name: string) => {
    const reason = window.prompt(`Withdraw ${name}'s participant data access? They will need to sign again. Reason:`) ?? "";
    if (!reason.trim()) return;
    const { error } = await supabase.rpc("os_participant_ack_revoke", { p_person: id, p_reason: reason });
    if (error) setErr(error.message); else load();
  };
  return (
    <div className={cn(panel, "mb-5 space-y-3 p-4 text-sm")} data-testid="os-participants-founder">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-semibold">Manager access</span>
        <Badge tone={o.config.enabled ? "green" : "neutral"}>{o.config.enabled ? "Open to managers who signed" : "Closed: founders only"}</Badge>
        <button type="button" className={o.config.enabled ? btnDanger : btnPrimary} onClick={toggle}>{o.config.enabled ? "Close for managers" : "Open for managers"}</button>
        {o.config.changed_at && <span className={cn("text-xs", muted)}>Last changed {fmtDateTime(o.config.changed_at)}{o.config.note ? `: ${o.config.note}` : ""}</span>}
      </div>
      <ErrorLine message={err} />
      {o.alerts.length > 0 && (
        <p className="rounded-lg border border-[#F1C9CA] bg-[#FDF2F2] px-3 py-2 text-[#A12D2F]">
          Unusual volume in the last 24 hours: {o.alerts.map((a) => `${names.get(a.actor_person_id) ?? a.actor_person_id} (${a.reveals} reveals, ${a.rows_listed} rows listed)`).join("; ")}
        </p>
      )}
      <ul className="divide-y divide-[#EEF1F5]">
        {o.managers.map((m) => (
          <li key={m.person_id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="font-medium">{m.name}</span>
            {m.ack ? <Badge tone="green">Signed {fmtDate(m.ack.accepted_at)}</Badge> : <Badge>Not signed</Badge>}
            <span className={cn("text-xs", muted)}>{m.reveals_24h} reveals · {m.rows_24h} rows in 24 h</span>
            {m.ack && <button type="button" className={cn(btn, "ml-auto")} onClick={() => revoke(m.person_id, m.name)}>Withdraw</button>}
          </li>
        ))}
      </ul>
      <button type="button" className={btn} onClick={() => setShowLog(!showLog)}>{showLog ? "Hide" : "Show"} access log (last 100)</button>
      {showLog && (
        <ul className="max-h-80 space-y-1 overflow-y-auto text-xs">
          {o.recent.map((l, i) => (
            <li key={i}><span className={muted}>{fmtDateTime(l.at)}</span> · {names.get(l.actor_person_id) ?? l.actor_person_id} · {l.action}
              {l.query ? ` "${l.query}"` : ""}{l.purpose ? ` · ${l.purpose}` : ""}{l.rows_returned != null ? ` · ${l.rows_returned} rows` : ""}{l.note ? ` · ${l.note}` : ""}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
