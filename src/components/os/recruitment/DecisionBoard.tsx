"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Badge, Empty, Section, Select, btn, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { FINAL_DECISIONS, ROLES, ROLE_BY_KEY, decisionLabel, recommendationLabel } from "@/lib/os/interview-bank";
import { CAPACITY_FLAG_LABEL, capacityRows, consolidate, pipelineStep, reviewFormat, stageConcern, submittedEvals, type ReviewCand, type ReviewEval } from "@/lib/os/interview-review";
import { fmtDateTime, personLabel } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Cap = { role_key: string; division_id: string; target_min: number; target_max: number; note?: string | null };
type Run = (label: string, p: PromiseLike<{ error: { message: string } | null }>) => Promise<boolean>;
export type DecisionCand = ReviewCand & { final_decision_note?: string | null; final_decision_by?: string | null; final_decision_at?: string | null; final_approved_by?: string | null };

// Company OS → Recruitment → Interviews → Decisions: role capacity and the consolidated, like-for-like comparison of the
// candidates in one role. Managers recommend; People/HR record the final decision; a founder approves and publishes.
export function DecisionBoard({ cands, evals, caps, appName, divName, people, isAdmin, isFounder, run, supabase }: {
  cands: DecisionCand[]; evals: ReviewEval[]; caps: Cap[]; appName: (id: string) => string; divName: (id: string | null) => string;
  people: Map<string, { full_name: string; short_name: string | null }>; isAdmin: boolean; isFounder: boolean; run: Run; supabase: SupabaseClient;
}) {
  const visibleDivs = useMemo(() => new Set(cands.map((c) => c.assigned_division_id).filter(Boolean)), [cands]);
  const rows = capacityRows(caps.filter((c) => isAdmin || visibleDivs.has(c.division_id)), cands, evals);
  const [role, setRole] = useState<string>("");
  const roleKey = role || rows.find((r) => r.shortlisted > 0)?.role_key || rows[0]?.role_key || "";
  const inRole = cands.filter((c) => c.assigned_role === roleKey && c.stage !== "withdrawn")
    .map((c) => ({ c, cons: consolidate(evals, c.application_id), subs: submittedEvals(evals, c.application_id) }))
    .sort((a, b) => (b.cons.score ?? -1) - (a.cons.score ?? -1) || appName(a.c.application_id).localeCompare(appName(b.c.application_id)));
  const cap = rows.find((r) => r.role_key === roleKey);
  const concerns = isAdmin ? cands.map((c) => ({ c, why: stageConcern(c, evals) })).filter((x) => x.why) : [];
  const ready = cands.filter((c) => c.final_decision && c.final_approved_at && !c.results_published_at);

  return (
    <div className="space-y-6" data-testid="os-decisions">
      {concerns.length > 0 && (
        <div className="rounded-lg border border-[#F2D7A6] bg-[#FFFAF0] p-3 text-sm text-[#865400]" data-testid="os-stage-concerns">
          <p><b>Needs People/HR review ({concerns.length}).</b> These final stages were set directly on the candidate page, not approved and published here. Applicants can already see them.</p>
          <ul className="mt-1 list-disc pl-5">{concerns.map(({ c, why }) => <li key={c.application_id}><Link className={linkCls} href={`/os/recruitment/${c.application_id}#review`}>{appName(c.application_id)}</Link>: {c.stage}{why === "no_evaluation" ? ", no submitted interview evaluation" : ", evaluation submitted"}</li>)}</ul>
        </div>
      )}
      <Section title="Role capacity">
        <p className={cn("mb-2 text-sm", muted)}>Targets, not quotas: don&apos;t accept someone unsuitable to reach a minimum. If too many strong candidates apply, prioritise role fit, complementary skills, commitment and team balance, and use the waitlist. Gaps are flagged for People/HR and the founders.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-sm" data-testid="os-capacity-table">
            <thead><tr className={cn("text-left text-xs", muted)}>
              <th className="py-2 pr-3">Division</th><th className="pr-3">Role</th><th className="pr-3">Target min</th><th className="pr-3">Target max</th>
              <th className="pr-3">Shortlisted</th><th className="pr-3">Assessed</th><th className="pr-3">Recommended</th><th className="pr-3">Selected</th><th className="pr-3">Waitlisted</th><th className="pr-3">Remaining</th><th>Status</th>
            </tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.role_key} className={cn("border-t border-[#EEF1F5] align-top", r.role_key === roleKey && "bg-[#F5F7FA]")}>
                <td className="py-2 pr-3">{divName(r.division_id)}</td>
                <td className="pr-3"><button type="button" className={linkCls} onClick={() => setRole(r.role_key)}>{ROLE_BY_KEY[r.role_key]?.title ?? r.role_key}</button>{r.note && <span className={cn("block text-xs", muted)}>{r.note}</span>}</td>
                <td className="pr-3 tabular-nums">{isAdmin ? <CapEdit key={`${r.target_min}-${r.target_max}`} r={r} run={run} supabase={supabase} field="min" /> : r.target_min}</td>
                <td className="pr-3 tabular-nums">{isAdmin ? <CapEdit key={`${r.target_min}-${r.target_max}`} r={r} run={run} supabase={supabase} field="max" /> : r.target_max}</td>
                <td className="pr-3 tabular-nums">{r.shortlisted}</td><td className="pr-3 tabular-nums">{r.assessed}</td><td className="pr-3 tabular-nums">{r.recommended}</td>
                <td className="pr-3 tabular-nums font-semibold">{r.selected}</td><td className="pr-3 tabular-nums">{r.waitlisted}</td><td className="pr-3 tabular-nums">{r.remaining}</td>
                <td><Badge tone={r.flag === "below_min" ? "amber" : r.flag === "over_max" ? "red" : r.flag === "ok" ? "green" : "neutral"}>{CAPACITY_FLAG_LABEL[r.flag]}</Badge></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {isAdmin && <p className={cn("mt-2 text-xs", muted)}>People/HR and founders can change a role&apos;s target (press Enter to save). Default: 2–4 per role, Creative 5–6.</p>}
      </Section>

      <Section title="Compare candidates in a role" id="compare">
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <label className="min-w-[260px] text-xs font-medium text-[#3A4B60]">Role
            <Select className="mt-1" value={roleKey} onChange={setRole} ariaLabel="Role to compare" options={ROLES.filter((r) => rows.some((x) => x.role_key === r.key)).map((r) => ({ value: r.key, label: `${r.title} · ${divName(r.division)}` }))} />
          </label>
          {cap && <p className="text-sm">Target {cap.target_min}–{cap.target_max} · selected <b>{cap.selected}</b> · remaining {cap.remaining}</p>}
        </div>
        {inRole.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-sm" data-testid="os-compare-table">
              <thead><tr className={cn("text-left text-xs", muted)}>
                <th className="py-2 pr-3">Candidate</th><th className="pr-3">Format</th><th className="pr-3">Score</th><th className="pr-3">Manager recommendation</th>
                <th className="pr-3">Key strengths</th><th className="pr-3">Development areas</th><th className="pr-3">Step</th><th className="min-w-[260px]">Final decision</th>
              </tr></thead>
              <tbody>{inRole.map(({ c, cons, subs }) => (
                <tr key={c.application_id} className="border-t border-[#EEF1F5] align-top" data-testid="os-compare-row">
                  <td className="py-2 pr-3"><Link className={cn(linkCls, "font-medium")} href={`/os/recruitment/${c.application_id}#review`}>{appName(c.application_id)}</Link></td>
                  <td className="pr-3">{reviewFormat(c) === "video" ? "Video" : reviewFormat(c) === "group" ? "Group" : "—"}</td>
                  <td className="pr-3 tabular-nums">{cons.score != null ? `${cons.score.toFixed(2)} / 5` : "—"}<span className={cn("block text-xs", muted)}>{cons.reviews} review{cons.reviews === 1 ? "" : "s"}</span></td>
                  <td className="pr-3">{cons.recommendation ? recommendationLabel(cons.recommendation) : <span className={muted}>Not assessed</span>}{cons.split && <span className="block text-xs text-[#865400]">Split: {cons.recommendations.map((r) => recommendationLabel(r)).join(" / ")}</span>}</td>
                  <td className="max-w-[220px] pr-3 text-xs">{subs.map((e) => e.strengths).filter(Boolean).join(" · ") || "—"}</td>
                  <td className="max-w-[220px] pr-3 text-xs">{subs.map((e) => e.concerns).filter(Boolean).join(" · ") || "—"}</td>
                  <td className="pr-3 text-xs">{pipelineStep(c, evals)}</td>
                  <td><DecisionCell key={`${c.final_decision}|${c.final_approved_at}|${c.final_decision_note}|${c.results_published_at}`} c={c} isAdmin={isAdmin} isFounder={isFounder} run={run} supabase={supabase} people={people} /></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <Empty title="No candidates in this role" body="Choose another role." />}
        <p className={cn("mt-2 text-xs", muted)}>Compare on the same six criteria, not impressions. The score is a guide; the recommendation and its reasons matter more. Every change is kept in the decision history on the candidate&apos;s page.</p>
      </Section>

      {isFounder && (
        <Section title="Publish results">
          <div className={cn(panel, "p-3 text-sm")} data-testid="os-publish">
            <p>{ready.length} approved decision{ready.length === 1 ? "" : "s"} not yet published. Publishing moves each candidate to Accepted, Waitlisted or Rejected, which applicants see in their dashboard. Results are due {`Wednesday 16 December 2026`}.</p>
            <button type="button" className={cn(btnPrimary, "mt-2")} disabled={!ready.length}
              onClick={() => { if (confirm(`Publish ${ready.length} result(s) to applicants now? This can't be undone from here.`)) run("Results published", supabase.rpc("os_recruitment_publish_results", { p_apps: ready.map((c) => c.application_id) })); }}>Publish {ready.length} approved result{ready.length === 1 ? "" : "s"}</button>
          </div>
        </Section>
      )}
    </div>
  );
}

function CapEdit({ r, field, run, supabase }: { r: Cap; field: "min" | "max"; run: Run; supabase: SupabaseClient }) {
  const [v, setV] = useState(String(field === "min" ? r.target_min : r.target_max));
  const save = () => {
    const n = Number(v);
    if (!Number.isInteger(n) || n === (field === "min" ? r.target_min : r.target_max)) return;
    run("Capacity", supabase.rpc("os_recruitment_set_capacity", { p_role: r.role_key, p_min: field === "min" ? n : r.target_min, p_max: field === "max" ? n : r.target_max, p_note: r.note ?? null }));
  };
  return <input type="number" min={0} max={50} aria-label={`${ROLE_BY_KEY[r.role_key]?.title ?? r.role_key}: target ${field}imum`} className={cn(input, "w-16 px-2")} value={v}
    onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") save(); }} />;
}

function DecisionCell({ c, isAdmin, isFounder, run, supabase, people }: { c: DecisionCand; isAdmin: boolean; isFounder: boolean; run: Run; supabase: SupabaseClient; people: Map<string, { full_name: string; short_name: string | null }> }) {
  const [d, setD] = useState(c.final_decision ?? "");
  const [note, setNote] = useState(c.final_decision_note ?? "");
  const locked = !!c.results_published_at;
  const status = c.results_published_at ? <Badge tone="green">Published {fmtDateTime(c.results_published_at)}</Badge>
    : c.final_approved_at ? <Badge tone="green">Approved by {personLabel(people, c.final_approved_by ?? null, "a founder")}</Badge>
    : c.final_decision ? <Badge tone="amber">Awaiting founder approval</Badge> : null;
  if (!isAdmin) return <div className="text-xs"><p className="font-medium">{decisionLabel(c.final_decision)}</p>{status}</div>;
  return (
    <div className="space-y-1.5 text-xs" data-testid="os-decision-cell">
      <Select ariaLabel="Final decision" value={d} onChange={setD} disabled={locked} placeholder="Pending" options={FINAL_DECISIONS.map((x) => ({ value: x.value, label: x.label }))} />
      {(d !== (c.final_decision ?? "") || d === "waitlist" || d === "not_selected") && !locked && (
        <input className={cn(input, "text-xs")} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} aria-label="Reason" placeholder={d === "advance" ? "Note (optional)" : "Short reason (required)"} />
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {!locked && (d !== (c.final_decision ?? "") || note !== (c.final_decision_note ?? "")) && (
          <button type="button" className={btn} onClick={() => run("Decision", supabase.rpc("os_recruitment_set_decision", { p_app: c.application_id, p_decision: d || null, p_note: note || null }))}>Save decision</button>
        )}
        {isFounder && !locked && c.final_decision && d === c.final_decision && (
          <button type="button" className={c.final_approved_at ? btn : btnPrimary} onClick={() => run(c.final_approved_at ? "Approval withdrawn" : "Approved", supabase.rpc("os_recruitment_approve_decision", { p_app: c.application_id, p_approve: !c.final_approved_at }))}>{c.final_approved_at ? "Withdraw approval" : "Approve"}</button>
        )}
        {status}
      </div>
    </div>
  );
}
