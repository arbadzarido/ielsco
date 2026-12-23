"use client";

import { useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { Badge, ErrorLine, Field, Section, Select, btn, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { ACCOUNTS, CHANNEL_STATUSES, type ChannelRow, cleanPlan, planProblem } from "@/lib/os/content";
import { fmtDateTime } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

const TONE = { planned: "neutral", scheduled: "teal", posted: "green", skipped: "neutral" } as const;
const LABEL = { planned: "To schedule", scheduled: "Scheduled", posted: "Posted", skipped: "Not used" } as const;
const local = (at: string | null | undefined) => (at ? new Date(Date.parse(at) + 7 * 3_600_000).toISOString().slice(0, 16) : "");

/** Compact summary for the tracker: account, collaborators and state for every channel. */
export function ChannelSummary({ plan }: { plan: ChannelRow[] | null | undefined }) {
  const rows = (plan ?? []).filter((r) => r.status !== "skipped");
  if (!rows.length) return <span className="text-[#A12D2F]">Channels not set</span>;
  return (
    <ul className="space-y-1">
      {rows.map((r, i) => (
        <li key={i} className="flex flex-wrap items-center gap-1">
          <Badge tone={TONE[r.status]}>{LABEL[r.status]}</Badge>
          <span>{r.url ? <a href={r.url} target="_blank" rel="noopener noreferrer" className={linkCls}>{r.channel} {r.account}</a> : <>{r.channel} {r.account}</>}{r.collab?.length ? <span className={muted}> + collab {r.collab.join(", ")}</span> : null}</span>
        </li>
      ))}
    </ul>
  );
}

/** "Where it goes": one row per channel and account, editable by Marketing and Growth. */
export function ContentChannels({ id, plan, people, canEdit, onSaved }: { id: string; plan: ChannelRow[]; people: string | null; canEdit: boolean; onSaved: () => void }) {
  const { supabase } = useOsMe();
  const [draft, setDraft] = useState<ChannelRow[] | null>(null);
  const [who, setWho] = useState(people ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const rows = draft ?? plan;
  const set = (i: number, patch: Partial<ChannelRow>) => setDraft(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  async function save() {
    const clean = cleanPlan(rows);
    const problem = planProblem(clean);
    if (problem) { setErr(problem); return; }
    setErr(null); setBusy(true);
    const { error } = await supabase.rpc("os_content_channels", { p_item: id, p_plan: clean, p_people: who });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setDraft(null); onSaved();
  }

  return (
    <Section title="Where it goes">
      <div className={cn(panel, "space-y-3 p-4 text-sm")} data-testid="os-content-channels">
        <ErrorLine message={err} />
        {!draft && (rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left">
              <thead><tr className={cn("text-xs", muted)}>{["Channel", "Posts from", "Collab with", "Status", "When (WIB)", "Live link"].map((h) => <th key={h} className="py-1 pr-3 font-medium">{h}</th>)}</tr></thead>
              <tbody>{rows.map((r, i) => (
                <tr key={i} className="border-t border-[#EEF1F5] align-top">
                  <td className="py-2 pr-3 font-medium">{r.channel}</td><td className="py-2 pr-3">{r.account}</td><td className="py-2 pr-3">{r.collab?.length ? r.collab.join(", ") : "None"}</td>
                  <td className="py-2 pr-3"><Badge tone={TONE[r.status]}>{LABEL[r.status]}</Badge></td><td className="py-2 pr-3 tabular-nums">{r.at ? fmtDateTime(r.at) : "—"}</td>
                  <td className="py-2">{r.url ? <a href={r.url} target="_blank" rel="noopener noreferrer" className={linkCls}>Open post</a> : <span className={muted}>{r.status === "skipped" ? "—" : "After it goes live"}</span>}</td>
                </tr>))}</tbody>
            </table>
          </div>
        ) : <p className="text-[#A12D2F]">No channel yet. Say which account posts it, and who it is a collab with.</p>)}
        {draft && rows.map((r, i) => (
          <fieldset key={i} className="grid gap-2 border-b border-[#EEF1F5] pb-3 sm:grid-cols-3">
            <legend className="sr-only">Channel {i + 1}</legend>
            <Field label="Channel">{(f) => <Select id={f} value={r.channel} onChange={(x) => set(i, { channel: x, account: ACCOUNTS[x]?.[0] ?? "", collab: [] })} options={Object.keys(ACCOUNTS)} />}</Field>
            <Field label="Posts from">{(f) => <Select id={f} value={r.account} onChange={(x) => set(i, { account: x, collab: (r.collab ?? []).filter((a) => a !== x) })} placeholder="Choose" options={[...new Set([...(ACCOUNTS[r.channel] ?? []), r.account].filter(Boolean))]} />}</Field>
            <Field label="Status">{(f) => <Select id={f} value={r.status} onChange={(x) => set(i, { status: x as ChannelRow["status"] })} options={CHANNEL_STATUSES.map((s) => ({ value: s, label: LABEL[s] }))} />}</Field>
            {r.channel === "Instagram" && <Field label="Collab with" hint="Our accounts or partners, separated by commas">{(f) => <input id={f} className={input} defaultValue={(r.collab ?? []).join(", ")} onBlur={(e) => set(i, { collab: e.target.value.split(",") })} placeholder="@iels.co" />}</Field>}
            <Field label="When (WIB)">{(f) => <input id={f} type="datetime-local" className={input} value={local(r.at)} onChange={(e) => set(i, { at: e.target.value ? `${e.target.value}:00+07:00` : null })} />}</Field>
            <Field label="Live link">{(f) => <input id={f} type="url" className={input} value={r.url ?? ""} onChange={(e) => set(i, { url: e.target.value })} placeholder="https://…" />}</Field>
            <div className="flex items-end"><button type="button" className={btn} onClick={() => setDraft(rows.filter((_, j) => j !== i))}><Trash2 size={14} aria-hidden="true" />Remove</button></div>
          </fieldset>
        ))}
        {draft ? <Field label="Real people shown or tagged" hint="Names, @handles and whether they agreed. Write None if nobody is shown.">{(f) => <input id={f} className={input} maxLength={500} value={who} onChange={(e) => setWho(e.target.value)} />}</Field>
          : <p><span className={muted}>Real people shown or tagged: </span>{people || "Not filled in"}</p>}
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            {draft ? (<>
              <button type="button" className={btn} onClick={() => setDraft([...rows, { channel: "Instagram", account: "@iels.co", collab: [], status: "planned", at: null, url: null }])}><Plus size={14} aria-hidden="true" />Add channel</button>
              <button type="button" className={btnPrimary} disabled={busy} onClick={save} data-testid="os-content-channels-save">{busy && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}Save channels</button>
              <button type="button" className={btn} disabled={busy} onClick={() => { setDraft(null); setErr(null); setWho(people ?? ""); }}>Cancel</button>
            </>) : <button type="button" className={btn} onClick={() => { setWho(people ?? ""); setDraft(plan.length ? plan : [{ channel: "Instagram", account: "@iels.co", collab: [], status: "planned", at: null, url: null }]); }} data-testid="os-content-channels-edit">Edit channels and links</button>}
          </div>
        )}
      </div>
    </Section>
  );
}
