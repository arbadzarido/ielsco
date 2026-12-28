"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Lock } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { friendlyError, useDirectory, useMyScope, useQuery } from "@/components/os/data";
import { Badge, Empty, ErrorLine, Loading, PageTitle, Section, Stat, btn, btnGhost, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { personLabel, todayJakarta } from "@/lib/os/meta";
import {
  BAND_LABEL, DEFAULT_READINESS, DIMENSIONS, INSUFFICIENT, MONTH_NAMES, SCORE_WEIGHTS, draftActionPlan, draftScorecard, draftSwot, finalScore,
  mergeSettings, monthPeriod, personLoad, readiness, reviewTurnaround, scoreBand, shiftPeriod, teamDelivery,
  type ActionPlan, type Dimension, type DimensionResult, type Role, type Swot, type WorkTask,
} from "@/lib/os/work-model";
import { ManagerReports } from "@/components/os/manager-reports";
import { PeopleSpaceTabs, rpcError } from "@/components/os/peoples-space";
import { FRAME_MIN_REVIEWS, FRAME_SCALE, FRAME_STATEMENTS } from "@/lib/os/peoples-space";
import { cn } from "@/lib/utils";

// Monthly performance: workload, delivery and the scorecard are shown side by side but never mixed. The OS drafts the
// scorecard from recorded work with evidence and confidence; the manager (a founder, for managers) decides and finalises;
// the person adds a reflection, context or a challenge and acknowledges. Only the person, their manager, founders and the
// People lead can open it (enforced by the database). No ranking, no money.
type Card = {
  id: number; person_id: string; month: string; role: Role; status: string; draft: { dims?: DimensionResult[] }; scores: Partial<Record<Dimension, number | null>>;
  impact_note: string | null; reviewer_summary: string | null; overall: number | null; band: string | null; swot: Partial<Swot>; action_plan: Partial<ActionPlan>;
  open_concern: boolean; self_reflection: string | null; person_context: string | null; challenge_note: string | null; finalised_at: string | null; acknowledged_at: string | null;
};
const TASK_FIELDS = "id, title, status, owner_person_id, division_id, project_id, objective_id, due_date, completed_at, created_at, started_at, approved_at, blocker, review_state, work_category, effort, origin, proposal_state, quality_rating, request_id";
const CONF_TONE = { high: "green", medium: "teal", low: "amber", insufficient: "neutral" } as const;

export default function PerformancePage() {
  const { me } = useOsMe();
  const scope = useMyScope();
  const dir = useDirectory();
  const people = useMemo(() => dir?.peopleById ?? new Map<string, { full_name: string; short_name: string | null; status: string; org_role: string }>(), [dir]);
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const today = todayJakarta();
  const asked = params.get("tab");
  const tab = (asked === "readiness" || asked === "managers") && me.isAdmin ? asked : asked === "frame" ? "frame" : "scorecard";
  const who = params.get("who") || me.person.id;
  const month = /^\d{4}-\d{2}$/.test(params.get("m") ?? "") ? params.get("m")! : shiftPeriod(monthPeriod(today.slice(0, 7)), -1).key;
  const period = monthPeriod(month);
  const set = (patch: Record<string, string | null>) => {
    const u = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) { if (v) u.set(k, v); else u.delete(k); }
    router.replace(`${path}?${u.toString()}`, { scroll: false });
  };

  const members = useQuery<{ person_id: string; division_id: string; is_manager: boolean }[]>((s) => s.from("os_person_divisions").select("person_id, division_id, is_manager"), []);
  const choices = useMemo(() => {
    const ids = new Set<string>([me.person.id]);
    for (const m of members.data ?? []) if (me.isAdmin || scope.managed.has(m.division_id)) ids.add(m.person_id);
    return [...ids].filter((id) => people.get(id)?.status !== "offboarded").map((id) => ({ id, label: personLabel(people, id) })).sort((a, b) => a.label.localeCompare(b.label));
  }, [members.data, me, scope, people]);

  return (
    <div className="pb-20">
      <PeopleSpaceTabs />
      <PageTitle title="Performance" description="Monthly workload, delivery and scorecard. Visible only to the person, their manager, founders and People. Nobody is ranked." />
      <nav aria-label="Performance" className="mb-4 flex flex-wrap gap-2 border-b border-[#E6E9EE] pb-2">
        <Link href={`${path}?who=${who}&m=${month}`} className={cn(btnGhost, tab === "scorecard" && "bg-[#EEF1F5]")} aria-current={tab === "scorecard" ? "page" : undefined}>Scorecard</Link>
        <Link href={`${path}?tab=frame&who=${who}&m=${month}`} className={cn(btnGhost, tab === "frame" && "bg-[#EEF1F5]")} aria-current={tab === "frame" ? "page" : undefined} data-testid="os-frame-results-tab">IELS FRAME</Link>
        {me.isAdmin && <Link href={`${path}?tab=managers&m=${month}`} className={cn(btnGhost, tab === "managers" && "bg-[#EEF1F5]")} aria-current={tab === "managers" ? "page" : undefined} data-testid="os-managers-tab">Managers&apos; monthly report</Link>}
        {me.isAdmin && <Link href={`${path}?tab=readiness&m=${month}`} className={cn(btnGhost, tab === "readiness" && "bg-[#EEF1F5]")} aria-current={tab === "readiness" ? "page" : undefined} data-testid="os-readiness-tab">Reward readiness (simulation)</Link>}
      </nav>
      <div className="mb-4 flex flex-wrap items-center gap-2" data-testid="os-performance-controls">
        <button type="button" className={btnGhost} aria-label="Previous month" onClick={() => set({ m: shiftPeriod(period, -1).key })}><ChevronLeft size={16} aria-hidden="true" /></button>
        <label className="sr-only" htmlFor="os-perf-month">Month</label>
        <select id="os-perf-month" className={cn(input, "w-auto")} value={month} onChange={(e) => set({ m: e.target.value })}>
          {monthsBack(today, month).map((k) => <option key={k} value={k}>{MONTH_NAMES[Number(k.slice(5)) - 1]} {k.slice(0, 4)}</option>)}
        </select>
        <button type="button" className={btnGhost} aria-label="Next month" onClick={() => set({ m: shiftPeriod(period, 1).key })}><ChevronRight size={16} aria-hidden="true" /></button>
        {(tab === "scorecard" || tab === "frame") && choices.length > 1 && (<>
          <label className="sr-only" htmlFor="os-perf-who">Person</label>
          <select id="os-perf-who" className={cn(input, "w-auto")} value={who} onChange={(e) => set({ who: e.target.value })}>{choices.map((c) => <option key={c.id} value={c.id}>{c.id === me.person.id ? `${c.label} (me)` : c.label}</option>)}</select>
        </>)}
      </div>
      {tab === "frame" ? <FrameResults key={`${who}:${month}`} who={who} month={month} /> : tab === "managers" ? <ManagerReports month={month} /> : tab === "readiness" ? <Readiness month={month} /> : <Scorecard key={`${who}:${month}`} who={who} month={month} members={members.data ?? []} />}
    </div>
  );
}

/** Every month from October 2026 to next month, newest first, plus the chosen one if it is outside. */
function monthsBack(today: string, chosen: string): string[] {
  const out: string[] = [];
  const last = shiftPeriod(monthPeriod(today.slice(0, 7)), 1).key;
  for (let p = monthPeriod("2026-10"); p.key <= last; p = shiftPeriod(p, 1)) out.push(p.key);
  if (!out.includes(chosen)) out.push(chosen);
  return out.sort().reverse();
}

function Scorecard({ who, month, members }: { who: string; month: string; members: { person_id: string; division_id: string; is_manager: boolean }[] }) {
  const { me, supabase } = useOsMe();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const today = todayJakarta();
  const period = monthPeriod(month);
  const isSelf = who === me.person.id;
  const subject = people.get(who);
  const role: Role = subject && ["manager", "founder"].includes(subject.org_role) ? "manager" : "associate";
  const tasks = useQuery<(WorkTask & { request_id: string | null })[]>((s) => s.from("os_tasks").select(TASK_FIELDS).neq("status", "Cancelled").limit(5000) as never, []);
  const subs = useQuery<{ task_id: string; reviewer_person_id: string | null; submitted_at: string; reviewed_at: string | null }[]>((s) => s.from("os_task_submissions").select("task_id, reviewer_person_id, submitted_at, reviewed_at").eq("reviewer_person_id", who).gte("submitted_at", `${period.start}T00:00:00+07:00`).lte("submitted_at", `${period.end}T23:59:59+07:00`), [who, month]);
  const settingsQ = useQuery<Record<string, unknown> | null>((s) => s.from("os_work_settings").select("weights, effort, default_target, small_work_share, review_sla_hours").maybeSingle() as never, []);
  const capQ = useQuery<{ target_points: number } | null>((s) => s.from("os_work_capacity").select("target_points").eq("person_id", who).eq("month", period.start).maybeSingle() as never, [who, month]);
  const card = useQuery<Card | null>((s) => s.from("os_scorecards").select("*").eq("person_id", who).eq("month", period.start).maybeSingle() as never, [who, month]);
  const settings = useMemo(() => mergeSettings((settingsQ.data ?? {}) as never), [settingsQ.data]);
  const all = useMemo(() => tasks.data ?? [], [tasks.data]);
  const load = useMemo(() => personLoad(who, all, period, today, capQ.data?.target_points ?? null, settings), [who, all, period, today, capQ.data, settings]);
  const managed = members.filter((m) => m.person_id === who && m.is_manager).map((m) => m.division_id);
  const team = role === "manager" && managed.length ? teamDelivery(who, [...new Set(members.filter((m) => managed.includes(m.division_id) && m.person_id !== who).map((m) => m.person_id))], all, period, today, settings) : null;
  const rv = reviewTurnaround(who, (subs.data ?? []).map((x) => ({ task_id: x.task_id, reviewer_person_id: x.reviewer_person_id, submitted_at: x.submitted_at, decided_at: x.reviewed_at })), Date.now(), settings);
  const helped = all.filter((t) => t.owner_person_id === who && t.status === "Done" && t.request_id && (t.completed_at ?? "").slice(0, 7) === month).length;
  const c = card.data;
  const [impact, setImpact] = useState<string>("");
  const draft = useMemo(() => draftScorecard({ role, load, tasks: all, period, today, team, reviews: { decided: rv.decided, onTimePct: rv.onTimePct, waitingLate: rv.waitingLate }, helpedOthers: helped, managerImpact: impact === "" ? (c?.scores?.impact ?? null) : Number(impact) }),
    [role, load, all, period, today, team, rv.decided, rv.onTimePct, rv.waitingLate, helped, impact, c?.scores?.impact]);
  const swot = useMemo(() => draftSwot(draft.dims, load), [draft.dims, load]);
  const plan = useMemo(() => draftActionPlan(swot, period), [swot, period]);
  const canReview = !isSelf && (me.isAdmin || (role === "associate" && members.some((m) => m.person_id === who && [...new Set(me.divisions.filter((d) => d.is_manager).map((d) => d.division_id))].includes(m.division_id))));
  const [scores, setScores] = useState<Partial<Record<Dimension, string>>>({});
  const [f, setF] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { setScores({}); setF({}); setImpact(""); }, [who, month]);

  const scoreVal = (k: Dimension) => scores[k] ?? (c?.scores?.[k] != null ? String(c.scores[k]) : draft.dims.find((d) => d.key === k)?.score != null ? String(draft.dims.find((d) => d.key === k)!.score) : "");
  const finalScores = Object.fromEntries(DIMENSIONS.map((d) => [d.key, scoreVal(d.key) === "" ? null : Number(scoreVal(d.key))])) as Partial<Record<Dimension, number | null>>;
  const overall = finalScore(finalScores, role);
  const saveReview = async (finalise: boolean) => {
    setErr(null); setMsg(null);
    const body = { role, draft: { dims: draft.dims, overall: draft.overall, partial: draft.partial }, scores: finalScores, impact_note: f.impact_note ?? c?.impact_note ?? null, reviewer_summary: f.reviewer_summary ?? c?.reviewer_summary ?? null,
      overall, band: overall == null ? null : scoreBand(overall), swot, action_plan: plan, open_concern: f.open_concern != null ? f.open_concern === "1" : c?.open_concern ?? false };
    let res = c ? await supabase.from("os_scorecards").update(body).eq("id", c.id) : await supabase.from("os_scorecards").insert({ ...body, person_id: who, month: period.start });
    if (!res.error && finalise) res = await supabase.from("os_scorecards").update({ status: "finalised" }).eq("person_id", who).eq("month", period.start);
    if (res.error) return setErr(friendlyError(res.error.message));
    setMsg(finalise ? "Finalised. The person has been told." : "Saved as a draft."); card.reload();
  };
  const saveSelf = async (ack: boolean) => {
    if (!c) return;
    setErr(null); setMsg(null);
    const patch: Record<string, unknown> = { self_reflection: f.self_reflection ?? c.self_reflection, person_context: f.person_context ?? c.person_context, challenge_note: (f.challenge_note ?? c.challenge_note) || null };
    if (ack) patch.status = "acknowledged";
    const { error } = await supabase.from("os_scorecards").update(patch).eq("id", c.id);
    if (error) return setErr(friendlyError(error.message));
    setMsg(ack ? "Acknowledged." : "Saved."); card.reload();
  };

  if ((tasks.loading && !tasks.data) || (card.loading && !card.data && !card.error)) return <Loading />;
  if (!isSelf && !card.data && card.error) return <ErrorLine message={card.error} />;
  const locked = !!c && c.status !== "draft";
  const shownSwot: Swot = (locked ? (c!.swot as Swot) : swot);
  const shownPlan: ActionPlan = (locked ? (c!.action_plan as ActionPlan) : plan);
  return (
    <div data-testid="os-scorecard">
      <p className={cn("mb-3 flex items-center gap-1.5 text-xs", muted)}><Lock size={12} aria-hidden="true" />Private: {personLabel(people, who)}, their manager, founders and People only.</p>
      <Section title="Workload and delivery">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Planned points" value={`${load.assigned} / ${load.target}`} hint={BAND_LABEL[load.band]} />
          <Stat label="Completed points" value={load.completed} />
          <Stat label="Delivery" value={load.deliveryPct == null ? "—" : `${load.deliveryPct}%`} hint="of what was due" />
          <Stat label="Quality" value={load.qualityPct == null ? "—" : `${load.qualityPct}%`} hint="approval and ratings" />
        </div>
        <p className={cn("mt-2 text-xs", muted)}>Workload is how much was planned, delivery is how much of what was due got done, and the scorecard below is a judgement. They are kept apart on purpose.</p>
      </Section>

      <Section title={`Scorecard · ${MONTH_NAMES[Number(month.slice(5)) - 1]} ${month.slice(0, 4)} · ${role === "manager" ? "Manager" : "Associate"}`} action={c ? <Badge tone={c.status === "draft" ? "neutral" : c.status === "finalised" ? "violet" : "green"}>{c.status === "draft" ? "Draft" : c.status === "finalised" ? "Finalised" : "Acknowledged"}</Badge> : <Badge tone="neutral">Not started</Badge>}>
        {!c && !canReview && <p className={cn("mb-2 text-sm", muted)}>Your {role === "manager" ? "founder" : "manager"} has not started this month&apos;s scorecard. The draft below is what the OS sees in your recorded work.</p>}
        <div className="overflow-hidden rounded-xl border border-[#E6E9EE] bg-white">
          <table className="w-full border-collapse text-[13px]">
            <thead><tr>{["Dimension", "Weight", "OS draft", "Evidence", ...(canReview || locked ? ["Score"] : [])].map((h) => <th key={h} className="border-b border-[#DDE2E8] bg-[#F7F8FA] px-2.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-[#66768A]">{h}</th>)}</tr></thead>
            <tbody>{DIMENSIONS.map((d) => { const r = (locked && c!.draft?.dims ? c!.draft.dims : draft.dims).find((x) => x.key === d.key)!; return (
              <tr key={d.key} className="align-top">
                <td className="border-b border-[#EEF1F5] px-2.5 py-2"><span className="font-medium">{d.label}</span><span className={cn("block text-[11px]", muted)}>{d.hint}</span></td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-2 tabular-nums">{SCORE_WEIGHTS[role][d.key]}%</td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-2"><span className="tabular-nums">{r?.score ?? "—"}</span> <Badge tone={CONF_TONE[r?.confidence ?? "insufficient"]}>{r?.confidence === "insufficient" ? INSUFFICIENT : `${r?.confidence} confidence`}</Badge></td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-2 text-xs">{r?.evidence.length ? <ul className="list-disc pl-4">{r.evidence.map((e) => <li key={e}>{e}</li>)}</ul> : <span className={muted}>No recorded evidence</span>}</td>
                {(canReview || locked) && <td className="border-b border-[#EEF1F5] px-2.5 py-2">{canReview && !locked
                  ? <input type="number" min={0} max={100} className={cn(input, "w-20")} aria-label={`${d.label} score`} value={d.key === "impact" && impact !== "" ? impact : scoreVal(d.key)} onChange={(e) => (d.key === "impact" ? setImpact(e.target.value) : setScores({ ...scores, [d.key]: e.target.value }))} />
                  : <span className="tabular-nums">{c?.scores?.[d.key] ?? "—"}</span>}</td>}
              </tr>); })}</tbody>
          </table>
        </div>
        <p className="mt-2 text-sm" data-testid="os-scorecard-overall">
          {locked ? <>Final score <strong>{c!.overall}</strong> · {c!.band}</> : canReview ? (overall == null ? <span className={muted}>Score every dimension (Impact needs your judgement) to get the final score.</span> : <>Final score <strong>{overall}</strong> · {scoreBand(overall)}</>)
            : <>OS draft {draft.overall ?? "—"}{draft.partial ? " (partial: some dimensions need the manager's judgement, so the draft cannot reach Excellent)" : ""}</>}
        </p>
        <p className={cn("text-xs", muted)}>Bands: under 50 Needs Attention · 50–69 Developing · 70–84 On Track · 85–94 Strong · 95–100 Excellent.</p>
        {canReview && !locked && (
          <div className="mt-3 grid gap-2">
            <textarea rows={2} className={input} placeholder="Impact: what moved an objective or project outcome" aria-label="Impact note" value={f.impact_note ?? c?.impact_note ?? ""} onChange={(e) => setF({ ...f, impact_note: e.target.value })} />
            <textarea rows={3} className={input} placeholder="Summary for the person: what went well, what to change" aria-label="Reviewer summary" value={f.reviewer_summary ?? c?.reviewer_summary ?? ""} onChange={(e) => setF({ ...f, reviewer_summary: e.target.value })} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={(f.open_concern ?? (c?.open_concern ? "1" : "")) === "1"} onChange={(e) => setF({ ...f, open_concern: e.target.checked ? "1" : "" })} />An open concern is being discussed with the person</label>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn} onClick={() => saveReview(false)} data-testid="os-scorecard-save">Save draft</button>
              <button type="button" className={btnPrimary} onClick={() => saveReview(true)} disabled={overall == null || (role === "manager" && !me.isAdmin)} data-testid="os-scorecard-finalise">Finalise</button>
              {role === "manager" && !me.isAdmin && <span className={cn("self-center text-xs", muted)}>A manager&apos;s scorecard is finalised by a founder.</span>}
            </div>
          </div>
        )}
        {c?.reviewer_summary && locked && <p className="mt-3 text-sm"><span className={muted}>Reviewer: </span>{c.reviewer_summary}</p>}
      </Section>

      <Section title="SWOT from evidence">
        <div className="grid gap-3 sm:grid-cols-2" data-testid="os-swot">
          {([["strengths", "Strengths"], ["weaknesses", "Weaknesses"], ["opportunities", "Opportunities"], ["threats", "Threats"]] as const).map(([k, label]) => (
            <div key={k} className={cn(panel, "p-3 text-sm")}>
              <p className="font-semibold">{label}</p>
              <ul className="mt-1 space-y-1.5">{(shownSwot[k] ?? []).map((x, i) => (
                <li key={i}>{x.text} <Badge tone={CONF_TONE[x.confidence]}>{x.confidence === "insufficient" ? "no evidence" : `${x.confidence} confidence`}</Badge>
                  {x.evidence.length > 0 && <span className={cn("block text-xs", muted)}>Evidence: {x.evidence.join("; ")}</span>}
                  {x.improvement && <span className="block text-xs">Next: {x.improvement}</span>}</li>))}</ul>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Action plan">
        <div className={cn(panel, "grid gap-3 p-3 text-sm sm:grid-cols-2")} data-testid="os-action-plan">
          {([["keepDoing", "Keep doing"], ["improve", "Improve"], ["goals", "Goals for next month"], ["support", "Support needed"]] as const).map(([k, label]) => (
            <div key={k}><p className="font-semibold">{label}</p>{(shownPlan[k] ?? []).length ? <ul className="list-disc pl-4">{(shownPlan[k] as string[]).map((x) => <li key={x}>{x}</li>)}</ul> : <p className={muted}>{INSUFFICIENT}</p>}</div>
          ))}
          <p className={cn("text-xs sm:col-span-2", muted)}>Review date: {shownPlan.reviewDate ?? "—"}</p>
        </div>
      </Section>

      {isSelf && (
        <Section title="Your reflection and context">
          {!c ? <p className={cn("text-sm", muted)}>You can add your reflection once your reviewer has started the scorecard.</p> : (
            <div className="grid gap-2" data-testid="os-scorecard-self">
              <textarea rows={3} className={input} placeholder="Your reflection on the month" aria-label="Self-reflection" value={f.self_reflection ?? c.self_reflection ?? ""} onChange={(e) => setF({ ...f, self_reflection: e.target.value })} />
              <textarea rows={2} className={input} placeholder="Context the OS could not see (illness, work outside the OS, dependencies)" aria-label="Context" value={f.person_context ?? c.person_context ?? ""} onChange={(e) => setF({ ...f, person_context: e.target.value })} />
              <textarea rows={2} className={input} placeholder="If you disagree with something, say what and why. Your reviewer is told." aria-label="Challenge" value={f.challenge_note ?? c.challenge_note ?? ""} onChange={(e) => setF({ ...f, challenge_note: e.target.value })} />
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btn} onClick={() => saveSelf(false)} data-testid="os-scorecard-self-save">Save</button>
                {c.status === "finalised" && <button type="button" className={btnPrimary} onClick={() => saveSelf(true)} data-testid="os-scorecard-ack">Acknowledge</button>}
              </div>
            </div>
          )}
        </Section>
      )}
      {!isSelf && c && (c.self_reflection || c.person_context || c.challenge_note) && (
        <Section title="From the person">
          <div className="space-y-1 text-sm">{c.self_reflection && <p><span className={muted}>Reflection: </span>{c.self_reflection}</p>}{c.person_context && <p><span className={muted}>Context: </span>{c.person_context}</p>}{c.challenge_note && <p><span className="font-medium text-[#A12D2F]">Challenge: </span>{c.challenge_note}</p>}</div>
        </Section>
      )}
      <ErrorLine message={err ?? card.error} />
      {msg && <p className="mt-2 text-sm text-[#1F6B5C]" role="status">{msg}</p>}
      <p className={cn("mt-4 text-xs", muted)}><Link className={linkCls} href="/os/help?a=scorecard">How the scorecard works</Link></p>
    </div>
  );
}

function Readiness({ month }: { month: string }) {
  const dir = useDirectory();
  const people = useMemo(() => dir?.peopleById ?? new Map<string, { full_name: string; short_name: string | null }>(), [dir]);
  const cards = useQuery<{ person_id: string; month: string; overall: number | null; status: string; open_concern: boolean }[]>((s) => s.from("os_scorecards").select("person_id, month, overall, status, open_concern").lte("month", `${month}-01`).order("month"), [month]);
  const rows = useMemo(() => {
    const by = new Map<string, { month: string; score: number | null; finalised: boolean; concern: boolean }[]>();
    for (const c of cards.data ?? []) by.set(c.person_id, [...(by.get(c.person_id) ?? []), { month: c.month.slice(0, 7), score: c.overall == null ? null : Number(c.overall), finalised: c.status !== "draft", concern: c.open_concern }]);
    return [...by.entries()].map(([id, h]) => ({ id, r: readiness(h, h.some((x) => x.concern)) })).sort((a, b) => personLabel(people, a.id).localeCompare(personLabel(people, b.id)));
  }, [cards.data, people]);
  if (cards.loading && !cards.data) return <Loading />;
  return (
    <div data-testid="os-readiness">
      <div className="mb-4 rounded-xl border border-[#F2D7A6] bg-[#FFF8EB] p-3 text-sm">
        <strong>Simulation only.</strong> This shows who would meet a readiness rule for recognition if one were adopted. It holds no amounts, makes no promise and is visible to founders only. Rule tested: at least {DEFAULT_READINESS.minMonths} finalised months, average ≥ {DEFAULT_READINESS.minAverage}, last month ≥ {DEFAULT_READINESS.minLastScore}, no open concern.
      </div>
      <ErrorLine message={cards.error} />
      {!rows.length ? <Empty title="No finalised scorecards yet" body="Readiness appears once managers finalise monthly scorecards." /> : (
        <ul className="divide-y divide-[#EEF1F5] rounded-xl border border-[#E6E9EE] bg-white text-sm">
          {rows.map(({ id, r }) => (
            <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
              <span className="flex-1 font-medium">{personLabel(people, id)}</span>
              <span className={cn("text-xs", muted)}>{r.months} finalised month(s) · average {r.average ?? "—"} · last {r.last ?? "—"}</span>
              <Badge tone={r.ready ? "green" : "neutral"}>{r.ready ? "Meets the rule" : "Not yet"}</Badge>
              {!r.ready && <span className={cn("w-full text-xs", muted)}>{r.reasons.join(" · ")}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// IELS FRAME results: averages and comments from everyone who reviewed the person this month, never who wrote what.
function FrameResults({ who, month }: { who: string; month: string }) {
  const { me, supabase } = useOsMe();
  const dir = useDirectory();
  const [r, setR] = useState<{ count: number; min: number; averages?: Record<string, number | null>; overall?: number | null; strengths?: string[]; improve?: string[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    Promise.resolve(supabase.rpc("os_frame_results", { p_person: who, p_month: `${month}-01` })).then(({ data, error }) => { if (!live) return; if (error) setErr(rpcError(error.message)); else setR(data); });
    return () => { live = false; };
  }, [supabase, who, month]);
  if (err) return <ErrorLine message={err} />;
  if (!r) return <Loading />;
  const name = who === me.person.id ? "you" : personLabel(dir?.peopleById ?? new Map(), who);
  return (
    <div data-testid="os-frame-results">
      <p className={cn("mb-3 flex items-center gap-1.5 text-xs", muted)}><Lock size={12} aria-hidden="true" />Anonymous: averages and comments from everyone together. Nobody, founders included, can see who wrote what.</p>
      {r.count < (r.min ?? FRAME_MIN_REVIEWS) ? (
        <Empty title={r.count ? `${r.count} review so far` : "No reviews yet"} body={`Results show once at least ${r.min ?? FRAME_MIN_REVIEWS} people have reviewed ${name} for this month, so nobody can tell who wrote what.`} action={<Link className={btnPrimary} href="/os/people-space/frame">Fill in your FRAME</Link>} />
      ) : (<>
        <Section title={`From ${r.count} people`}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Overall" value={r.overall ?? "—"} hint="out of 5" />
            {FRAME_STATEMENTS.map((s) => <Stat key={s.key} label={s.label} value={r.averages?.[s.key] ?? "—"} hint={r.averages?.[s.key] != null ? FRAME_SCALE[Math.round(Number(r.averages[s.key]))] : undefined} />)}
          </div>
        </Section>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className={cn(panel, "p-3 text-sm")}><p className="mb-1 font-semibold">What people say {name === "you" ? "you do" : "they do"} well</p><ul className="list-disc space-y-1 pl-4">{(r.strengths ?? []).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
          <div className={cn(panel, "p-3 text-sm")}><p className="mb-1 font-semibold">What could be better</p><ul className="list-disc space-y-1 pl-4">{(r.improve ?? []).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
        </div>
      </>)}
    </div>
  );
}
