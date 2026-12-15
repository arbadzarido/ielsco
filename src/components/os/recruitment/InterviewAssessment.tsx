"use client";

import { useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AlertTriangle, CheckCircle2, History } from "lucide-react";
import { Badge, Field, Section, Select, btn, btnPrimary, input, muted, panel } from "@/components/os/ui";
import { FINAL_DECISIONS, RECOMMENDATIONS_V2, RUBRIC, SCORE_MEANING, decisionLabel, recommendationLabel, weightedScore } from "@/lib/os/interview-bank";
import { consolidate, disruptedReports, type ReviewEval } from "@/lib/os/interview-review";
import { saveEvaluation } from "@/lib/os/evaluation-save";
import { fmtDateTime, personLabel } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type People = Map<string, { full_name: string; short_name: string | null }>;
export type AssessEval = ReviewEval & { id: string; interview_feedback: string | null; suggested_division_id: string | null; interview_format: string | null; revision: number; revision_reason: string | null; disrupted: boolean; updated_at: string };
export type HistoryRow = { id: number; evaluation_id: string; author_person_id: string; ratings: Record<string, string>; recommendation: string | null; summary: string | null; status: string | null; revision: number | null; revision_reason: string | null; disrupted: boolean | null; saved_at: string };
type Decision = { final_decision: string | null; final_decision_note: string | null; final_decision_by: string | null; final_decision_at: string | null; final_approved_by: string | null; final_approved_at: string | null; results_published_at: string | null };
type DecisionHistory = { id: number; action: string; decision: string | null; note: string | null; actor_person_id: string | null; at: string };
type Run = (label: string, p: PromiseLike<{ error: { message: string } | null }>, after?: () => void) => Promise<string | null>;

// The interview assessment on a candidate's page. One evaluation per reviewer; drafts are private until submitted; a
// submitted evaluation is never overwritten silently: changing it needs a reason and keeps the earlier version.
export function InterviewAssessment({ appId, myId, evals, history, people, divisions, format, supabase, run, reload }: {
  appId: string; myId: string; evals: AssessEval[]; history: HistoryRow[]; people: People; divisions: { id: string; name: string }[];
  format: "group" | "video" | null; supabase: SupabaseClient; run: Run; reload: () => void;
}) {
  const mine = evals.find((e) => e.author_person_id === myId && e.kind === "interview") ?? null;
  const [ratings, setRatings] = useState<Record<string, string>>({});
  const [rec, setRec] = useState("");
  const [strengths, setStrengths] = useState("");
  const [concerns, setConcerns] = useState("");
  const [summary, setSummary] = useState("");
  const [notes, setNotes] = useState("");
  const [suggested, setSuggested] = useState("");
  const [disrupted, setDisrupted] = useState(false);
  const [reason, setReason] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  // Refill the form only when the saved evaluation itself changed. The page re-renders for other reasons (a video
  // loading, a message), and refilling then would erase what the reviewer has typed since the last save.
  const version = mine ? `${mine.id}:${mine.updated_at}` : "";
  useEffect(() => {
    setRatings(mine?.ratings ?? {}); setRec(mine?.recommendation ?? ""); setStrengths(mine?.strengths ?? ""); setConcerns(mine?.concerns ?? "");
    setSummary(mine?.summary ?? ""); setNotes(mine?.interview_feedback ?? ""); setSuggested(mine?.suggested_division_id ?? ""); setDisrupted(!!mine?.disrupted);
    setReason(""); setEditing(false); setFailed(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
  const submitted = mine?.status === "submitted";
  const locked = submitted && !editing;
  const total = weightedScore(ratings);
  const recMeta = RECOMMENDATIONS_V2.find((r) => r.value === rec);
  const scored = RUBRIC.filter((c) => ["1", "2", "3", "4", "5"].includes(ratings[c.key] ?? "")).length;
  const problems = disrupted
    ? (notes.trim().length < 10 ? ["Describe what disrupted the interview (in the notes)."] : [])
    : [scored < 6 && `Score all six criteria (${scored}/6).`, !rec && "Choose a recommendation.", recMeta?.justify && summary.trim().length < 10 && `Add a justification for ${recMeta.short}.`].filter(Boolean) as string[];
  if (submitted && editing && reason.trim().length < 3) problems.push("Say why you are changing a submitted evaluation.");

  const row = (status: "draft" | "submitted") => ({
    kind: "interview", status, ratings: disrupted ? {} : ratings, recommendation: disrupted ? null : rec || null, strengths: strengths.trim() || null, concerns: concerns.trim() || null,
    summary: summary.trim() || null, interview_feedback: notes.trim() || null, suggested_division_id: suggested || null, disrupted,
    ...(submitted ? { revision_reason: reason.trim() } : {}),
  });
  const save = async (status: "draft" | "submitted") => {
    if (saving) return;
    setSaving(true); setFailed(null);
    const label = status === "draft" ? "Draft" : submitted ? "Evaluation revision" : "Evaluation submission";
    setFailed(await run(label, saveEvaluation(supabase, appId, mine?.id ?? null, row(status)), reload));
    setSaving(false);
  };

  const cons = consolidate(evals, appId);
  const others = evals.filter((e) => e.kind === "interview" && e.author_person_id !== myId && (e.status ?? "submitted") === "submitted");
  const disruptions = disruptedReports(evals, appId);

  return (
    <Section title={<span id="review">Interview assessment {submitted ? <Badge tone="green">Submitted{mine!.revision ? ` · revision ${mine!.revision}` : ""}</Badge> : mine ? <Badge tone="amber">Draft</Badge> : <Badge>Not started</Badge>}</span>}>
      <div className="space-y-3" data-testid="os-assessment">
        <p className={cn("text-xs", muted)}>
          {format === "group" ? "Group interview: assess this candidate on their own contributions only, never one score for the group. " : format === "video" ? "Video interview: watch the whole video before scoring. " : ""}
          Recruiting Associates: judge potential and learning ability, not years of experience, accent or polished English. Don&apos;t compare with other candidates while scoring; compare on the Decisions tab afterwards.
        </p>
        <label className="flex items-start gap-2 rounded-lg border border-[#F2D7A6] bg-[#FFFAF0] p-2 text-xs">
          <input type="checkbox" className="mt-0.5 h-4 w-4" checked={disrupted} disabled={locked} onChange={(e) => setDisrupted(e.target.checked)} data-testid="os-assess-disrupted" />
          <span><b>Technical problem or disruption.</b> Tick this if the candidate didn&apos;t get a fair chance to answer (dropped connection, broken video, audio failure). No scores are recorded; describe what happened in the notes and People/HR arranges an alternative assessment. Don&apos;t lower scores for technical problems.</span>
        </label>
        {!disrupted && (
          <div className="space-y-2" data-testid="os-assess-rubric">
            {RUBRIC.map((c) => (
              <fieldset key={c.key} className={cn(panel, "p-2.5")}>
                <legend className="sr-only">{c.label}</legend>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{c.label} <span className={muted}>· {c.weight}%</span></p>
                    <ul className={cn("mt-0.5 list-disc pl-4 text-xs", muted)}>{c.assess.map((a) => <li key={a}>{a}</li>)}</ul>
                    <p className={cn("mt-1 text-[11px]", muted)}>1 {c.one} · 3 {c.three} · 5 {c.five}</p>
                  </div>
                  <div className="flex gap-1" role="radiogroup" aria-label={`${c.label}: score`}>
                    {SCORE_MEANING.map((s) => (
                      <button key={s.value} type="button" role="radio" aria-checked={ratings[c.key] === s.value} title={s.label} disabled={locked}
                        onClick={() => setRatings((r) => ({ ...r, [c.key]: s.value }))} data-testid={`os-score-${c.key}-${s.value}`}
                        className={cn("h-9 w-9 rounded-lg border text-sm font-semibold disabled:opacity-60", ratings[c.key] === s.value ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#DDE2E8] bg-white hover:border-[#577E90]")}>{s.value}</button>
                    ))}
                  </div>
                </div>
              </fieldset>
            ))}
            <p className="text-sm" data-testid="os-assess-score">{total != null ? <>Weighted score: <b>{total.toFixed(2)} / 5</b> <span className={cn("text-xs", muted)}>(a guide; the decision weighs the evidence)</span></> : <span className={muted}>The weighted score appears when all six criteria are scored. 1 = significantly below · 2 = below · 3 = meets basic · 4 = strong · 5 = excellent.</span>}</p>
            <Field label="Recommendation">{(id) => <Select id={id} value={rec} onChange={setRec} disabled={locked} placeholder="Choose a recommendation" options={RECOMMENDATIONS_V2.map((r) => ({ value: r.value, label: `${r.label} · ${r.help}` }))} />}</Field>
          </div>
        )}
        {!disrupted && <Field label="Key strengths">{(id) => <textarea id={id} className={input} rows={2} maxLength={2000} value={strengths} disabled={locked} onChange={(e) => setStrengths(e.target.value)} data-testid="os-eval-strengths" />}</Field>}
        {!disrupted && <Field label="Development areas">{(id) => <textarea id={id} className={input} rows={2} maxLength={2000} value={concerns} disabled={locked} onChange={(e) => setConcerns(e.target.value)} data-testid="os-eval-concerns" />}</Field>}
        {!disrupted && <Field label={recMeta?.justify ? `Justification for ${recMeta.short} (required)` : "Justification / summary"}>{(id) => <textarea id={id} className={input} rows={3} maxLength={4000} value={summary} disabled={locked} onChange={(e) => setSummary(e.target.value)} data-testid="os-eval-summary" />}</Field>}
        <Field label={disrupted ? "What happened (required)" : "Additional notes"}>{(id) => <textarea id={id} className={input} rows={3} maxLength={6000} value={notes} disabled={locked} onChange={(e) => setNotes(e.target.value)} data-testid="os-eval-feedback" />}</Field>
        {!disrupted && <Field label="Suggested division (only if a different one fits better)">{(id) => <Select id={id} value={suggested} onChange={setSuggested} disabled={locked} options={divisions.map((d) => ({ value: d.id, label: d.name }))} placeholder="Keep the allocated division" />}</Field>}
        {submitted && editing && <Field label="Why are you changing your submitted evaluation? (kept in the history)">{(id) => <input id={id} className={input} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="os-eval-reason" />}</Field>}
        {!locked && problems.length > 0 && <ul className="list-disc pl-5 text-xs text-[#865400]" data-testid="os-assess-missing">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        {failed && <p role="alert" className="rounded-lg bg-[#FCE9E9] px-3 py-2 text-sm text-[#A12D2F]" data-testid="os-eval-failed"><b>Not saved.</b> {failed}</p>}
        <div className="flex flex-wrap items-center gap-2">
          {locked ? (
            <>
              <span className="inline-flex items-center gap-1 text-sm text-[#22663F]"><CheckCircle2 size={15} aria-hidden="true" />Submitted {fmtDateTime(mine!.submitted_at ?? mine!.updated_at)}</span>
              <button type="button" className={btn} onClick={() => setEditing(true)} data-testid="os-eval-revise">Revise my evaluation</button>
            </>
          ) : (
            <>
              {!submitted && <button type="button" className={btn} disabled={saving} onClick={() => save("draft")} data-testid="os-eval-draft">Save draft</button>}
              <button type="button" className={btnPrimary} disabled={saving || problems.length > 0} onClick={() => save("submitted")} data-testid="os-eval-submit">{saving ? "Saving…" : submitted ? "Submit revision" : "Submit evaluation"}</button>
              {submitted && <button type="button" className={btn} onClick={() => setEditing(false)}>Cancel</button>}
            </>
          )}
          <span className={cn("text-xs", muted)}>{submitted ? "Submitted evaluations are shared with People/HR and the founders." : "Drafts are visible only to you."} Candidates never see scores, recommendations or notes.</span>
        </div>
      </div>

      <div className="mt-5 border-t border-[#E6E9EE] pt-4" data-testid="os-assess-consolidated">
        <h3 className="text-sm font-semibold">All reviews ({cons.reviews})</h3>
        {cons.reviews > 0 ? (
          <>
            <p className="mt-1 text-sm">Combined: <b>{cons.score != null ? `${cons.score.toFixed(2)} / 5` : "—"}</b> · {recommendationLabel(cons.recommendation) ?? "No recommendation"}{cons.split && <span className="ml-1 text-[#865400]">· reviewers disagree ({cons.recommendations.map((r) => recommendationLabel(r)).join(" / ")}); discuss before deciding</span>}</p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[520px] text-xs">
                <thead><tr className={cn("text-left", muted)}><th className="py-1 pr-2">Criterion</th><th className="pr-2">Average</th>{evals.filter((e) => e.kind === "interview" && (e.status ?? "submitted") === "submitted" && !e.disrupted).map((e) => <th key={e.id} className="pr-2">{personLabel(people, e.author_person_id)}</th>)}</tr></thead>
                <tbody>{RUBRIC.map((c) => (
                  <tr key={c.key} className="border-t border-[#EEF1F5]"><td className="py-1 pr-2">{c.label}</td><td className="pr-2 font-semibold tabular-nums">{cons.perCriterion[c.key] ?? "—"}</td>
                    {evals.filter((e) => e.kind === "interview" && (e.status ?? "submitted") === "submitted" && !e.disrupted).map((e) => <td key={e.id} className="pr-2 tabular-nums">{e.ratings[c.key] ?? "—"}</td>)}</tr>
                ))}</tbody>
              </table>
            </div>
          </>
        ) : <p className={cn("mt-1 text-sm", muted)}>No submitted reviews yet.</p>}
        {disruptions.length > 0 && <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-[#FFFAF0] p-2 text-xs text-[#865400]"><AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" /><span>{disruptions.map((d) => `${personLabel(people, d.author_person_id)} reported a disruption: ${d.interview_feedback ?? ""}`).join(" · ")} Arrange an alternative assessment.</span></p>}
        <ul className="mt-3 space-y-2">
          {others.map((e) => (
            <li key={e.id} className={cn(panel, "p-2.5 text-sm")}>
              <p className="font-medium">{personLabel(people, e.author_person_id)} · {e.disrupted ? "Disruption report" : recommendationLabel(e.recommendation) ?? "—"}{!e.disrupted && weightedScore(e.ratings) != null ? ` · ${weightedScore(e.ratings)!.toFixed(2)}/5` : ""}{e.revision ? ` · revision ${e.revision}` : ""}<span className={cn("ml-1 text-xs font-normal", muted)}>{e.submitted_at ? fmtDateTime(e.submitted_at) : ""}</span></p>
              {e.strengths && <p className="mt-1 text-xs"><span className="font-medium">Strengths:</span> {e.strengths}</p>}
              {e.concerns && <p className="mt-1 text-xs"><span className="font-medium">Development areas:</span> {e.concerns}</p>}
              {e.summary && <p className="mt-1 whitespace-pre-line text-xs"><span className="font-medium">Justification:</span> {e.summary}</p>}
              {e.interview_feedback && <p className="mt-1 whitespace-pre-line text-xs text-[#3A4B60]">{e.interview_feedback}</p>}
              {e.suggested_division_id && <p className="mt-1 text-xs"><span className="font-medium">Suggested division:</span> {divisions.find((d) => d.id === e.suggested_division_id)?.name ?? e.suggested_division_id}</p>}
            </li>
          ))}
        </ul>
        <EvalHistory history={history} people={people} />
      </div>
    </Section>
  );
}

function EvalHistory({ history, people }: { history: HistoryRow[]; people: People }) {
  const rows = history.filter((h) => (h.status ?? "submitted") === "submitted");
  if (!rows.length) return null;
  return (
    <details className="mt-3 text-xs">
      <summary className="inline-flex cursor-pointer items-center gap-1 font-medium"><History size={13} aria-hidden="true" />Review history ({rows.length})</summary>
      <ol className="mt-2 space-y-1" data-testid="os-assess-history">
        {rows.map((h) => (
          <li key={h.id}><span className={muted}>{fmtDateTime(h.saved_at)}</span> · {personLabel(people, h.author_person_id)} · {h.disrupted ? "disruption report" : `${recommendationLabel(h.recommendation) ?? "—"}${weightedScore(h.ratings) != null ? ` (${weightedScore(h.ratings)!.toFixed(2)})` : ""}`}{h.revision ? ` · revision ${h.revision}: ${h.revision_reason ?? ""}` : " · first submission"}</li>
        ))}
      </ol>
    </details>
  );
}

// Final decision for one candidate: People/HR record it, a founder approves, results are published from the Decisions tab.
export function DecisionPanel({ appId, d, history, people, isAdmin, isFounder, supabase, run, reload }: {
  appId: string; d: Decision | null; history: DecisionHistory[]; people: People; isAdmin: boolean; isFounder: boolean; supabase: SupabaseClient; run: Run; reload: () => void;
}) {
  const [decision, setDecision] = useState(d?.final_decision ?? "");
  const [note, setNote] = useState(d?.final_decision_note ?? "");
  useEffect(() => { setDecision(d?.final_decision ?? ""); setNote(d?.final_decision_note ?? ""); }, [d?.final_decision, d?.final_decision_note]);
  const locked = !!d?.results_published_at;
  const changed = decision !== (d?.final_decision ?? "") || note !== (d?.final_decision_note ?? "");
  const needsNote = (decision === "waitlist" || decision === "not_selected") && note.trim().length < 3;
  const labels = useMemo(() => ({ decide: "Decision recorded", clear: "Decision cleared", approve: "Approved", unapprove: "Approval withdrawn", publish: "Published to the applicant" } as Record<string, string>), []);
  return (
    <Section title="Final decision">
      <div className="space-y-2 text-sm" data-testid="os-decision-panel">
        <p>Decision: <b>{decisionLabel(d?.final_decision)}</b>{d?.final_decision_at && <span className={cn("text-xs", muted)}> · {personLabel(people, d.final_decision_by, "—")} · {fmtDateTime(d.final_decision_at)}</span>}</p>
        <p className="text-xs">{d?.results_published_at ? <Badge tone="green">Published {fmtDateTime(d.results_published_at)}</Badge> : d?.final_approved_at ? <Badge tone="green">Approved by {personLabel(people, d.final_approved_by, "a founder")}</Badge> : d?.final_decision ? <Badge tone="amber">Awaiting founder approval</Badge> : <span className={muted}>Managers recommend; People/HR record the decision; a founder approves; results go out together.</span>}</p>
        {isAdmin && !locked && (
          <div className="grid gap-2">
            <Select ariaLabel="Final decision" value={decision} onChange={setDecision} placeholder="Pending" options={FINAL_DECISIONS.map((x) => ({ value: x.value, label: `${x.label} · ${x.help}` }))} />
            <input className={input} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder={decision === "advance" ? "Note (optional, internal)" : "Reason (required, internal)"} aria-label="Decision reason" />
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnPrimary} disabled={!changed || needsNote} onClick={() => run("Decision", supabase.rpc("os_recruitment_set_decision", { p_app: appId, p_decision: decision || null, p_note: note.trim() || null }), reload)} data-testid="os-decision-save">Save decision</button>
              {isFounder && d?.final_decision && !changed && <button type="button" className={btn} onClick={() => run(d.final_approved_at ? "Approval withdrawn" : "Approved", supabase.rpc("os_recruitment_approve_decision", { p_app: appId, p_approve: !d.final_approved_at }), reload)} data-testid="os-decision-approve">{d.final_approved_at ? "Withdraw approval" : "Approve decision"}</button>}
            </div>
          </div>
        )}
        {d?.final_decision_note && <p className="text-xs text-[#3A4B60]">Internal reason: {d.final_decision_note}</p>}
        {history.length > 0 && (
          <details className="text-xs"><summary className="cursor-pointer font-medium">Decision history ({history.length})</summary>
            <ol className="mt-1 space-y-1" data-testid="os-decision-history">{history.map((h) => <li key={h.id}><span className={muted}>{fmtDateTime(h.at)}</span> · {labels[h.action] ?? h.action}{h.decision ? `: ${decisionLabel(h.decision)}` : ""} · {personLabel(people, h.actor_person_id, "—")}{h.note ? ` · ${h.note}` : ""}</li>)}</ol>
          </details>
        )}
      </div>
    </Section>
  );
}
