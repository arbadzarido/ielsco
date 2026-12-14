"use client";

// One partnership's lifecycle: stage with the readiness checklist, the approved Slides decks (copied into the
// partnership's own folder), versions of proposals / terms / decks / MoU drafts (append-only), the contact and meeting
// history, and the MoU or agreement with its signing status. Every write goes through a guarded table or function.
import { PartnerDeliverables } from "./partner-deliverables";
import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, Circle, ExternalLink, FolderOpen, Loader2 } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { friendlyError, useDirectory, useQuery } from "@/components/os/data";
import { Badge, ErrorLine, Field, Select, btn, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { fmtDate, fmtDateTime, personLabel, todayJakarta } from "@/lib/os/meta";
import { EVENT_KINDS, LIFECYCLE, PARTNER_DECKS, PARTNER_GUIDE, PARTNER_DECK_FOLDER, READINESS_TICKS, VERSION_KINDS, lifecycleOf, readinessGaps, recommendedDeck, stageRank, type ReadinessInput } from "@/lib/os/partnerships";
import { cn } from "@/lib/utils";

export interface LifecycleOpp extends ReadinessInput { id: string; organisation: string; company_code: string; partner_category: string | null; lifecycle_stage: string; drive_folder_url: string | null }
type Event = { id: number; kind: string; occurred_on: string; summary: string; outcome: string | null; next_step: string | null; link: string | null; actor_person_id: string | null; created_at: string };
type Version = { id: number; kind: string; version: number; title: string; url: string | null; summary: string | null; status: string; created_by: string | null; created_at: string };
type Agr = { id: string; kind: string; title: string; number: string | null; status: string; signing_status: string; signed_on: string | null; signed_file_url: string | null };
const VSTATUS: Record<string, "neutral" | "blue" | "amber" | "green" | "red"> = { draft: "neutral", sent: "blue", in_review: "amber", accepted: "green", rejected: "red", superseded: "neutral" };
const SIGN: Record<string, string> = { not_required: "Signing not needed", not_sent: "Not sent for signature", sent: "Sent for signature", partially_signed: "Partly signed", signed: "Signed", declined: "Declined", cancelled: "Cancelled" };

export function PartnershipLifecycle({ opp, onChanged }: { opp: LifecycleOpp; onChanged: () => void }) {
  const { supabase } = useOsMe();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const events = useQuery<Event[]>((s) => s.from("os_partnership_events").select("*").eq("partnership_id", opp.id).order("id", { ascending: false }).limit(200), [opp.id]);
  const versions = useQuery<Version[]>((s) => s.from("os_partnership_versions").select("*").eq("partnership_id", opp.id).order("kind").order("version", { ascending: false }), [opp.id]);
  const agreements = useQuery<Agr[]>((s) => s.from("os_agreements").select("id, kind, title, number, status, signing_status, signed_on, signed_file_url").eq("related_type", "partnership").eq("related_id", opp.id), [opp.id]);
  const rules = useQuery<{ id: string; company_code: string; kind: string; type_code: string; name: string; active: boolean }[]>((s) => s.from("os_number_rules").select("id, company_code, kind, type_code, name, active"), []);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [stage, setStage] = useState(opp.lifecycle_stage);
  const [ev, setEv] = useState({ kind: "contact", occurred_on: todayJakarta(), summary: "", outcome: "", next_step: "", link: "" });
  const [ver, setVer] = useState({ kind: "proposal", title: "", url: "", summary: "" });
  const [deckId, setDeckId] = useState<string>(recommendedDeck(opp.partner_category).id);
  const [deckMsg, setDeckMsg] = useState<{ url?: string; fallback?: string; reason?: string } | null>(null);
  const [mou, setMou] = useState({ kind: "mou", title: `MoU — ${opp.organisation}`, rule: "" });
  const gaps = readinessGaps(opp);
  const reloadAll = () => { events.reload(); versions.reload(); agreements.reload(); onChanged(); };
  const run = async (key: string, fn: () => PromiseLike<{ error: unknown }>) => {
    setBusy(key); setErr(null);
    const { error } = await fn();
    setBusy(null);
    if (error) { setErr(friendlyError((error as { message?: string }).message ?? String(error))); return false; }
    reloadAll(); return true;
  };

  const tick = (k: string, v: boolean) => run("tick", () => supabase.from("os_partnerships").update({ readiness: { ...(opp.readiness ?? {}), [k]: v } }).eq("id", opp.id));
  const move = () => run("stage", () => supabase.from("os_partnerships").update({ lifecycle_stage: stage }).eq("id", opp.id));
  const addEvent = async () => {
    if (await run("event", () => supabase.from("os_partnership_events").insert({ partnership_id: opp.id, kind: ev.kind, occurred_on: ev.occurred_on, summary: ev.summary.trim(), outcome: ev.outcome.trim() || null, next_step: ev.next_step.trim() || null, link: ev.link.trim() || null })))
      setEv({ ...ev, summary: "", outcome: "", next_step: "", link: "" });
  };
  const addVersion = async () => {
    if (await run("version", () => supabase.rpc("os_partnership_add_version", { p_partnership: opp.id, p_kind: ver.kind, p_title: ver.title, p_url: ver.url.trim() || null, p_summary: ver.summary.trim() || null, p_status: "draft" })))
      setVer({ ...ver, title: "", url: "", summary: "" });
  };
  const setVersionStatus = (v: Version, status: string) => {
    const note = status === "accepted" || status === "rejected" ? window.prompt(`Who ${status} it, and how? (e.g. "Ms X by email, 3 Dec")`) : "";
    if (note === null) return;
    void run(`v${v.id}`, () => supabase.rpc("os_partnership_version_status", { p_id: v.id, p_status: status, p_note: note || null }));
  };
  const copyDeck = async () => {
    setBusy("deck"); setErr(null); setDeckMsg(null);
    const res = await fetch(`/os/api/partnerships/${opp.id}/deck`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deckId }) });
    const j = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) { setErr(j.error ?? "Couldn't copy the deck."); return; }
    setDeckMsg(j); reloadAll();
  };
  const draftMou = async () => {
    setBusy("mou"); setErr(null);
    const { data, error } = await supabase.rpc("os_partnership_agreement_draft", { p_partnership: opp.id, p_kind: mou.kind, p_title: mou.title, p_rule: mou.rule || null });
    setBusy(null);
    if (error) { setErr(friendlyError(error.message)); return; }
    reloadAll();
    if (data) window.location.assign(`/os/legal/${data}`);
  };
  const ruleOptions = (rules.data ?? []).filter((r) => r.active && r.company_code === opp.company_code && (mou.kind === "mou" ? r.kind === "memorandum" : r.kind === "agreement"))
    .map((r) => ({ value: r.id, label: `${r.type_code} · ${r.name}` }));
  const st = lifecycleOf(opp.lifecycle_stage);
  const needsReady = stageRank(stage) >= 3 && stageRank(opp.lifecycle_stage) < 3;

  return (
    <div className="space-y-5" data-testid="os-partnership-lifecycle">
      <ErrorLine message={err} />
      <section className={cn(panel, "p-3")}>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">Stage</h3><Badge tone={st.tone}>{st.label}</Badge><span className={cn("text-xs", muted)}>{st.hint}</span>
        </div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <Select ariaLabel="Move to stage" value={stage} onChange={setStage} options={LIFECYCLE.map((s) => ({ value: s.value, label: s.label }))} className="w-56" />
          <button type="button" className={btnPrimary} disabled={stage === opp.lifecycle_stage || busy === "stage" || (needsReady && gaps.length > 0)} onClick={move} data-testid="os-opp-move">Move</button>
        </div>
        <div className="mt-3">
          <p className="text-xs font-semibold text-[#3A4B60]">Ready to approach when all of this is done {gaps.length === 0 && <Badge tone="green">Ready</Badge>}</p>
          <ul className="mt-1 space-y-1 text-sm">
            {READINESS_TICKS.map((t) => { const on = opp.readiness?.[t.key] === true; return (
              <li key={t.key}><button type="button" className="flex items-center gap-2 text-left" onClick={() => tick(t.key, !on)} disabled={busy === "tick"}>
                {on ? <CheckCircle2 size={16} className="text-[#2E7D5B]" aria-hidden="true" /> : <Circle size={16} className="text-[#8593A3]" aria-hidden="true" />}{t.label}</button></li>); })}
          </ul>
          {gaps.filter((g) => !READINESS_TICKS.some((t) => t.label.toLowerCase() === g)).length > 0 && (
            <p className={cn("mt-1 text-xs", muted)}>Still missing in the profile: {gaps.filter((g) => !READINESS_TICKS.some((t) => t.label.toLowerCase() === g)).join(", ")}.</p>)}
        </div>
      </section>

      <section className={cn(panel, "p-3")}>
        <h3 className="text-sm font-semibold">Deck and proposal</h3>
        <p className={cn("mt-0.5 text-xs", muted)}>Copies an approved master into this partnership&apos;s folder; the master is never edited. Start with the <a className={linkCls} href={PARTNER_GUIDE.url} target="_blank" rel="noopener noreferrer">{PARTNER_GUIDE.name}</a>. No GIF-specific pitch deck exists among the masters yet: use School &amp; University or Community and adapt the programme pages.</p>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <Select ariaLabel="Deck master" value={deckId} onChange={setDeckId} options={PARTNER_DECKS.map((d) => ({ value: d.id, label: `${d.name}${d.id === recommendedDeck(opp.partner_category).id ? " (recommended)" : ""}` }))} className="w-72" />
          <button type="button" className={btn} onClick={copyDeck} disabled={busy === "deck"} data-testid="os-opp-copy-deck">{busy === "deck" ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : null}Copy into partnership folder</button>
          <a className={cn(btn, "text-xs")} href={PARTNER_DECK_FOLDER} target="_blank" rel="noopener noreferrer">All masters<ExternalLink size={13} aria-hidden="true" /></a>
          {opp.drive_folder_url && <a className={cn(btn, "text-xs")} href={opp.drive_folder_url} target="_blank" rel="noopener noreferrer"><FolderOpen size={14} aria-hidden="true" />Partnership folder</a>}
        </div>
        {deckMsg?.url && <p className="mt-2 text-sm">Copied: <a className={linkCls} href={deckMsg.url} target="_blank" rel="noopener noreferrer">open the deck</a> (saved as a deck version).</p>}
        {deckMsg?.fallback && <p className="mt-2 text-sm">{deckMsg.reason} <a className={linkCls} href={deckMsg.fallback} target="_blank" rel="noopener noreferrer">Make a copy in Google Slides</a>, then add its link below as a Deck version.</p>}
      </section>

      <section className={cn(panel, "p-3")}>
        <h3 className="text-sm font-semibold">Versions</h3>
        <p className={cn("mt-0.5 text-xs", muted)}>Proposals, terms, decks and drafts are never overwritten: each change is a new version, and the earlier open one is marked superseded.</p>
        <ul className="mt-2 divide-y divide-[#EEF1F5] text-sm" data-testid="os-opp-versions">
          {(versions.data ?? []).map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-2 py-1.5">
              <span className="w-28 text-xs text-[#66768A]">{VERSION_KINDS.find((k) => k.value === v.kind)?.label ?? v.kind} v{v.version}</span>
              {v.url ? <a className={cn(linkCls, "min-w-0 flex-1 truncate")} href={v.url} target="_blank" rel="noopener noreferrer">{v.title}</a> : <span className="min-w-0 flex-1 truncate">{v.title}</span>}
              <Badge tone={VSTATUS[v.status]}>{v.status.replace("_", " ")}</Badge>
              <span className={cn("text-xs", muted)}>{personLabel(people, v.created_by)} · {fmtDate(v.created_at.slice(0, 10))}</span>
              {["draft", "sent", "in_review"].includes(v.status) && (
                <span className="flex gap-1">{(v.status === "draft" ? ["sent"] : ["accepted", "rejected"]).map((s) => <button key={s} type="button" className={cn(btn, "min-h-8 px-2 text-xs")} disabled={busy === `v${v.id}`} onClick={() => setVersionStatus(v, s)}>{s === "sent" ? "Mark sent" : s === "accepted" ? "Accepted" : "Rejected"}</button>)}</span>)}
            </li>
          ))}
          {!versions.data?.length && <li className={cn("py-1.5 text-xs", muted)}>No versions yet.</li>}
        </ul>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[150px_1fr_1fr_auto]">
          <Select ariaLabel="Version kind" value={ver.kind} onChange={(v) => setVer({ ...ver, kind: v })} options={VERSION_KINDS} />
          <input className={input} value={ver.title} onChange={(e) => setVer({ ...ver, title: e.target.value })} placeholder="Title, e.g. GIF × NUS proposal" aria-label="Version title" />
          <input className={input} value={ver.url} onChange={(e) => setVer({ ...ver, url: e.target.value })} placeholder="https:// link to the Doc or Slides" aria-label="Version link" />
          <button type="button" className={btn} disabled={!ver.title.trim() || busy === "version"} onClick={addVersion}>Add version</button>
        </div>
      </section>

      <section className={cn(panel, "p-3")}>
        <h3 className="text-sm font-semibold">MoU / agreement and signing</h3>
        <ul className="mt-1 space-y-1 text-sm">
          {(agreements.data ?? []).map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2"><Link className={linkCls} href={`/os/legal/${a.id}`}>{a.number ?? a.id}</Link><span className="min-w-0 flex-1 truncate">{a.title}</span>
              <Badge tone={a.status === "active" ? "green" : a.status === "under_review" ? "amber" : "neutral"}>{a.status.replace("_", " ")}</Badge>
              <Badge tone={a.signing_status === "signed" ? "green" : a.signing_status === "sent" || a.signing_status === "partially_signed" ? "amber" : "neutral"}>{SIGN[a.signing_status] ?? a.signing_status}</Badge>
              {a.signed_file_url && <a className={cn(linkCls, "text-xs")} href={a.signed_file_url} target="_blank" rel="noopener noreferrer">Signed file</a>}</li>
          ))}
          {!agreements.data?.length && <li className={cn("text-xs", muted)}>None yet. Draft one when terms are agreed; Legal or a signer approves and numbers it, and signing is tracked on its page.</li>}
        </ul>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[150px_1fr_220px_auto]">
          <Select ariaLabel="Agreement type" value={mou.kind} onChange={(v) => setMou({ ...mou, kind: v, rule: "" })} options={[{ value: "mou", label: "MoU" }, { value: "agreement", label: "Partnership agreement" }]} />
          <input className={input} value={mou.title} onChange={(e) => setMou({ ...mou, title: e.target.value })} aria-label="Agreement title" />
          <Select ariaLabel="Numbering rule" value={mou.rule} onChange={(v) => setMou({ ...mou, rule: v })} options={ruleOptions} placeholder="No number" />
          <button type="button" className={btn} disabled={mou.title.trim().length < 3 || busy === "mou"} onClick={draftMou}>Draft</button>
        </div>
      </section>

      <PartnerDeliverables partnershipId={opp.id} ownerId={(opp as { owner_person_id?: string | null }).owner_person_id ?? null} />

      <section className={cn(panel, "p-3")}>
        <h3 className="text-sm font-semibold">Contact and meeting history</h3>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Field label="What">{(id) => <Select id={id} value={ev.kind} onChange={(v) => setEv({ ...ev, kind: v })} options={EVENT_KINDS} />}</Field>
          <Field label="Date">{(id) => <input id={id} type="date" className={input} value={ev.occurred_on} onChange={(e) => setEv({ ...ev, occurred_on: e.target.value })} />}</Field>
          <Field label="Summary" className="sm:col-span-2">{(id) => <textarea id={id} rows={2} className={input} value={ev.summary} onChange={(e) => setEv({ ...ev, summary: e.target.value })} placeholder="Who, which channel, what was said or agreed" />}</Field>
          <Field label="Outcome (optional)">{(id) => <input id={id} className={input} value={ev.outcome} onChange={(e) => setEv({ ...ev, outcome: e.target.value })} />}</Field>
          <Field label="Next step (optional)">{(id) => <input id={id} className={input} value={ev.next_step} onChange={(e) => setEv({ ...ev, next_step: e.target.value })} />}</Field>
          <Field label="Link (optional)" className="sm:col-span-2">{(id) => <input id={id} className={input} value={ev.link} onChange={(e) => setEv({ ...ev, link: e.target.value })} placeholder="https:// email thread, notes or recording" />}</Field>
        </div>
        <button type="button" className={cn(btn, "mt-2")} disabled={!ev.summary.trim() || busy === "event"} onClick={addEvent} data-testid="os-opp-log">Add to history</button>
        <ol className="mt-3 space-y-2 text-sm" data-testid="os-opp-history">
          {(events.data ?? []).map((e) => (
            <li key={e.id} className="border-l-2 border-[#E1E5EB] pl-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#66768A]">{EVENT_KINDS.find((k) => k.value === e.kind)?.label ?? e.kind}</span> <span>{e.summary}</span>
              {e.outcome && <span className="block text-xs">Outcome: {e.outcome}</span>}
              {e.next_step && <span className="block text-xs">Next: {e.next_step}</span>}
              <span className={cn("block text-xs", muted)}>{fmtDate(e.occurred_on)} · {personLabel(people, e.actor_person_id, "System")} · logged {fmtDateTime(e.created_at)}{e.link ? " · " : ""}{e.link && <a className={linkCls} href={e.link} target="_blank" rel="noopener noreferrer">link</a>}</span>
            </li>
          ))}
          {!events.data?.length && <li className={cn("text-xs", muted)}>Nothing logged yet.</li>}
        </ol>
      </section>
    </div>
  );
}
