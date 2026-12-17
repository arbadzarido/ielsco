"use client";

import { useState } from "react";
import { useDirectory, useQuery, friendlyError } from "@/components/os/data";
import { useOsMe } from "@/components/os/OsProvider";
import { Badge, Empty, ErrorLine, Field, Loading, PageTitle, Select, Sheet, btn, btnDanger, btnPrimary, input, muted, panel } from "@/components/os/ui";
import { fmtDateTime } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Change = { id: number; at: string; actor_person_id: string | null; table_name: string; row_id: string; op: "insert" | "update" | "delete"; changed_cols: string[]; before: Record<string, unknown> | null; after: Record<string, unknown> | null; keys_only: boolean; sensitivity: string | null; reason: string | null; revert_of: number | null };

export const REGISTER_LABEL: Record<string, string> = {
  os_tasks: "Tasks", os_projects: "Projects", os_campaign_items: "Content", os_campaigns: "Campaigns", os_content_pillars: "Content pillars",
  os_partnerships: "Partnerships", os_events: "Events", os_kpis: "KPIs", os_person_profiles: "People profiles", os_targets: "Targets",
  os_growth_experiments: "Experiments", os_speakers: "Speakers", os_speaker_approaches: "Speaker approaches", os_member_goals: "Member goals",
  os_circle_sessions: "IELS Circle sessions", os_monthly_reports: "Monthly reports", os_follower_counts: "Follower counts",
  os_content_distributions: "Community distribution", os_people_private: "People database (values not stored)",
};
const RISK: Record<string, "low" | "medium" | "high"> = { insert: "high", delete: "medium", update: "low" };
const show = (v: unknown) => v == null ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v);

// /os/history: who changed what, when and why, with before/after values. Founders see everything; managers see all
// records that are not Restricted; everyone else sees their own changes. Founders and managers can revert a change:
// a simple edit is restored directly (with a reason); restoring a deleted record or undoing a creation asks for an
// explicit confirmation and shows what will happen first. Every revert is itself a change in this history.
export default function HistoryPage() {
  const { supabase, me } = useOsMe();
  const dir = useDirectory();
  const [table, setTable] = useState("");
  const [actor, setActor] = useState("");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(100);
  const list = useQuery<Change[]>((s) => {
    let x = s.from("os_change_log").select("*").order("at", { ascending: false }).limit(limit);
    if (table) x = x.eq("table_name", table);
    if (actor) x = x.eq("actor_person_id", actor);
    if (q.trim()) x = x.ilike("row_id", `%${q.trim()}%`);
    return x;
  }, [table, actor, q, limit]);
  const [rev, setRev] = useState<Change | null>(null);
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const leader = me.person.org_role === "founder" || me.person.org_role === "manager" || me.divisions.some((d) => d.is_manager);
  const name = (id: string | null) => (id && dir?.peopleById.get(id)?.full_name) || id || "System";

  const doRevert = async () => {
    if (!rev) return;
    setErr(null);
    const { error } = await supabase.rpc("os_revert_change", { p_id: rev.id, p_reason: reason, p_confirm: confirm });
    if (error) { setErr(/changed again|no longer exists|Already|Say why|Confirm|creation/.test(error.message) ? error.message : friendlyError(error.message)); return; }
    setRev(null); setReason(""); setConfirm(false); list.reload();
  };

  return (
    <div data-testid="os-history">
      <PageTitle title="Change history" description="Every change to work records, with who made it, when, the values before and after, and the reason. Founders and managers can revert a change." />
      <div className="mb-4 grid gap-2 sm:grid-cols-4">
        <Select ariaLabel="Register" value={table} onChange={setTable} placeholder="All registers" options={Object.entries(REGISTER_LABEL).map(([value, label]) => ({ value, label }))} />
        <Select ariaLabel="Who" value={actor} onChange={setActor} placeholder="Anyone" options={(dir?.people ?? []).map((p) => ({ value: p.id, label: p.full_name }))} />
        <input className={input} placeholder="Record id (e.g. MKT-0012)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Record id" />
      </div>
      <ErrorLine message={list.error} />
      {list.loading && !list.data ? <Loading /> : !list.data?.length ? <Empty title="No changes recorded yet" body="Changes appear here from the moment history tracking was switched on." /> : (
        <ul className="space-y-2">
          {list.data.map((c) => (
            <li key={c.id} className={cn(panel, "p-3 text-sm")} data-testid="os-history-row">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={c.op === "delete" ? "red" : c.op === "insert" ? "green" : "blue"}>{c.op === "insert" ? "Created" : c.op === "delete" ? "Deleted" : "Edited"}</Badge>
                <span className="font-medium">{REGISTER_LABEL[c.table_name] ?? c.table_name} · {c.row_id}</span>
                <span className={muted}>by {name(c.actor_person_id)} · {fmtDateTime(c.at)}</span>
                {c.revert_of && <Badge tone="violet">Revert of #{c.revert_of}</Badge>}
                {c.sensitivity && c.sensitivity !== "Internal" && <Badge tone="amber">{c.sensitivity}</Badge>}
                {leader && !c.keys_only && !c.revert_of && <button type="button" className={cn(btn, "ml-auto min-h-8")} onClick={() => { setRev(c); setErr(null); }}>Revert…</button>}
              </div>
              {c.reason && <p className={cn("mt-1", muted)}>Reason: {c.reason}</p>}
              {c.op === "update" && c.changed_cols.length > 0 && (
                <dl className="mt-2 grid gap-1">
                  {c.changed_cols.slice(0, 8).map((k) => (
                    <div key={k} className="grid grid-cols-[160px_1fr] gap-2 text-xs">
                      <dt className={muted}>{k}</dt>
                      <dd className="break-words">{c.keys_only ? "changed (value not stored)" : <><s className="text-[#A12D2F]">{show(c.before?.[k]).slice(0, 200)}</s> → <span className="text-[#22663F]">{show(c.after?.[k]).slice(0, 200)}</span></>}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          ))}
        </ul>
      )}
      {list.data && list.data.length >= limit && <button type="button" className={cn(btn, "mt-3")} onClick={() => setLimit((l) => l + 100)}>Show more</button>}
      <Sheet open={!!rev} onClose={() => setRev(null)} title={rev ? `Revert change #${rev.id}` : "Revert"}
        footer={<><button type="button" className={btn} onClick={() => setRev(null)}>Cancel</button>
          <button type="button" className={rev && RISK[rev.op] !== "low" ? btnDanger : btnPrimary} disabled={reason.trim().length < 3 || (rev?.op !== "update" && !confirm)} onClick={doRevert}>Revert</button></>}>
        {rev && (
          <div className="space-y-3 text-sm">
            <p>{rev.op === "update" ? `This puts back the previous values of ${rev.changed_cols.join(", ")} on ${rev.row_id}. If someone changed those fields again since, the revert stops and tells you.`
              : rev.op === "delete" ? `This restores the deleted record ${rev.row_id} with all the values it had when it was deleted.`
              : `This undoes the creation of ${rev.row_id}: the record is deleted. Its values stay in this history, so it can be restored again.`}</p>
            {rev.op !== "update" && <p className="rounded-lg bg-[#FFF5E5] p-2 text-[#8A5A00]">Higher-impact change: you and the reason are recorded, and the record&apos;s links (tasks, files, comments) may need checking afterwards.</p>}
            <Field label="Why are you reverting?">{(id) => <textarea id={id} rows={3} className={input} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
            {rev.op !== "update" && <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />I understand what this revert does.</label>}
            <ErrorLine message={err} />
          </div>
        )}
      </Sheet>
    </div>
  );
}
