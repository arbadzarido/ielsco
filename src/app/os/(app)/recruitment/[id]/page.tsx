"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ExternalLink, FileText, Lock, Plus, UserCheck, Users } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { useDirectory, useQuery } from "@/components/os/data";
import { LinkedEvents } from "@/components/os/linked-events";
import { PersonSelect } from "@/components/os/pickers";
import { useRecruitmentAccess } from "@/components/os/recruitment-access";
import { Badge, Empty, Field, KeyValue, Loading, PageTitle, Section, Select, btn, btnDanger, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { roleById } from "@/data/careers/divisions";
import { CAMPAIGN_TASKS } from "@/data/careers/recruitment";
import { countryName } from "@/lib/dashboard/countries";
import { fmtDate, fmtDateTime, personLabel } from "@/lib/os/meta";
import { CANDIDATE_COLUMNS, CRITERIA, EVAL_KINDS, RATINGS, RECOMMENDATIONS, TASK_STATUS_LABEL, overallCampaign, type CandidateRow, type Stage } from "@/lib/os/recruitment";
import { INTERVIEW_CRITERIA, FORMAT_LABEL, INTERVIEW_STATUS_LABEL, PHASE1_LABEL, VIDEO_STATUS_LABEL, WHATSAPP_LABEL, formatOf, lifecycleStep, videoStatus } from "@/lib/os/interview-scheduling";
import { RECOMMENDATIONS_V2, ROLE_BY_KEY, RUBRIC, VIDEO_ROLE_QUESTIONS, VIDEO_SECTIONS, caseFor, rolesFor, weightedScore } from "@/lib/os/interview-bank";
import { cn } from "@/lib/utils";
import { DecisionPanel, InterviewAssessment, type AssessEval, type HistoryRow } from "@/components/os/recruitment/InterviewAssessment";
import { reviewFormat, stageConcern, type ReviewCand } from "@/lib/os/interview-review";
import { saveEvaluation } from "@/lib/os/evaluation-save";
import { SIGNED_SECONDS, answerVideoWorker, downloadVideo, playableMime, videoSource, videoWorkerReady } from "@/lib/os/video-stream";

type Pipe = { application_id: string; stage: string; reviewer_person_id: string | null; decision_note: string | null; decided_by: string | null; decided_at: string | null; employee_person_id: string | null; converted_at: string | null };
type Assignment = { id: string; person_id: string; role: string; created_at: string; revoked_at: string | null };
type Evaluation = { id: string; author_person_id: string; kind: string; ratings: Record<string, string>; recommendation: string | null; summary: string | null; interview_feedback: string | null; strengths?: string | null; concerns?: string | null; suggested_division_id?: string | null; interview_format?: string | null; updated_at: string; status?: string | null; submitted_at?: string | null; revision?: number; revision_reason?: string | null; disrupted?: boolean };
type Decision = { final_decision: string | null; final_decision_note: string | null; final_decision_by: string | null; final_decision_at: string | null; final_approved_by: string | null; final_approved_at: string | null; results_published_at: string | null };
type Phase2 = { assigned_division_id: string | null; phase1_status: string; phase1_note: string | null; whatsapp_status: string; availability_submitted_at: string | null; availability_note: string | null; no_slot_works: boolean; interview_status: string; interview_kind: string | null; alt_arrangement: string | null; stage: string; interview_slot: { starts_at: string; meeting_url: string | null } | null; assigned_role: string | null; case_index: number | null; video_url: string | null; video_submitted_at: string | null; interview_format: string | null; video_case: string | null; video_case_revealed_at: string | null; video_review_started_at: string | null; video_deleted_at: string | null; video_upload: { upload_id: string; parts: number; size: number; name: string; mime: string; duration: number } | null };
type Note = { id: string; author_person_id: string; visibility: string; body: string; created_at: string };
type History = { id: number; from_stage: string | null; to_stage: string; actor_person_id: string | null; note: string | null; at: string };
type TaskRow = { id: string; title: string; status: string; owner_person_id: string | null; due_date: string | null };
const TASK_KEYS = CAMPAIGN_TASKS.map((t) => t.key);
const TASK_PRESETS = ["CV screening", "Interview preparation", "Candidate evaluation", "Follow-up with candidate"];
const roleText = (id: string | null) => { const r = roleById(id); return r ? `${r.title} · ${r.divisionTitle}` : "—"; };

// /os/recruitment/[id]: one candidate. The recruitment team sees everything; an assigned interviewer/reviewer sees a
// brief (no contact details or admin notes) and only their own evaluations and notes. All reads go through RLS.
export default function CandidatePage() {
  const { id } = useParams<{ id: string }>();
  const { me, supabase } = useOsMe();
  const access = useRecruitmentAccess();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const team = !!access?.team, edit = !!access?.edit;
  const myId = me.person.id;

  const app = useQuery<CandidateRow | null>(async (s) => {
    if (team) return s.from("career_applications").select(CANDIDATE_COLUMNS).eq("id", id).maybeSingle();
    const r = await s.rpc("os_recruitment_candidate_brief", { p_app: id });
    return { data: (r.data as CandidateRow | null) ?? null, error: r.error };
  }, [id, team]);
  const pipe = useQuery<Pipe | null>((s) => s.from("os_recruitment_candidates").select("application_id, stage, reviewer_person_id, decision_note, decided_by, decided_at, employee_person_id, converted_at").eq("application_id", id).maybeSingle(), [id]);
  const stages = useQuery<Stage[]>((s) => s.from("os_recruitment_stages").select("key, label, sort, applicant_status, is_final, active").order("sort"), []);
  const assignments = useQuery<Assignment[]>((s) => s.from("os_recruitment_assignments").select("id, person_id, role, created_at, revoked_at").eq("application_id", id).is("revoked_at", null), [id]);
  const evals = useQuery<Evaluation[]>((s) => s.from("os_recruitment_evaluations").select("id, application_id, author_person_id, kind, status, ratings, recommendation, summary, interview_feedback, strengths, concerns, suggested_division_id, interview_format, updated_at, submitted_at, revision, revision_reason, disrupted").eq("application_id", id).order("updated_at", { ascending: false }), [id]);
  const notes = useQuery<Note[]>((s) => s.from("os_recruitment_notes").select("id, author_person_id, visibility, body, created_at").eq("application_id", id).order("created_at", { ascending: false }), [id]);
  const history = useQuery<History[]>((s) => (team ? s.from("os_recruitment_stage_history").select("id, from_stage, to_stage, actor_person_id, note, at").eq("application_id", id).order("at", { ascending: false }) : Promise.resolve({ data: [], error: null })), [id, team]);
  const phase2 = useQuery<Phase2 | null>((s) => s.from("os_recruitment_candidates").select("stage, assigned_division_id, phase1_status, phase1_note, whatsapp_status, availability_submitted_at, availability_note, no_slot_works, interview_status, interview_kind, alt_arrangement, assigned_role, case_index, video_url, video_submitted_at, interview_format, video_case, video_case_revealed_at, video_review_started_at, video_deleted_at, video_upload, interview_slot:os_interview_slots(starts_at, meeting_url)").eq("application_id", id).maybeSingle(), [id]);
  const divisionsQ = useQuery<{ id: string; name: string }[]>((s) => s.from("os_divisions").select("id, name").order("id"), []);
  const evalHistory = useQuery<HistoryRow[]>((s) => s.from("os_recruitment_evaluation_history").select("id, evaluation_id, author_person_id, ratings, recommendation, summary, status, revision, revision_reason, disrupted, saved_at").eq("application_id", id).eq("kind", "interview").order("saved_at", { ascending: false }), [id]);
  const decision = useQuery<Decision | null>((s) => s.from("os_recruitment_candidates").select("final_decision, final_decision_note, final_decision_by, final_decision_at, final_approved_by, final_approved_at, results_published_at").eq("application_id", id).maybeSingle(), [id]);
  const decisionHistory = useQuery<{ id: number; action: string; decision: string | null; note: string | null; actor_person_id: string | null; at: string }[]>((s) => s.from("os_recruitment_decision_history").select("id, action, decision, note, actor_person_id, at").eq("application_id", id).order("at", { ascending: false }), [id]);
  const recAdmin = useQuery<boolean>((s) => s.rpc("os_recruitment_admin"), []);
  const tasks = useQuery<TaskRow[]>((s) => s.from("os_tasks").select("id, title, status, owner_person_id, due_date").eq("candidate_id", id).order("created_at", { ascending: false }), [id]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (label: string, p: PromiseLike<{ error: { message: string } | null }>, after?: () => void) => {
    const error = await Promise.resolve(p).then((r) => r.error, (e: unknown) => ({ message: e instanceof Error ? e.message : String(e) }));
    setMsg(error ? { ok: false, text: `${label} was NOT saved. ${error.message}` } : { ok: true, text: `${label}: saved.` });
    if (!error) after?.();
    return error?.message ?? null;
  };

  const stageList = stages.data ?? [];
  const stageLabel = (k: string | null | undefined) => stageList.find((s) => s.key === k)?.label ?? k ?? "—";
  if (!access || (app.loading && !app.data)) return <Loading />;
  const a = app.data;
  if (!a) return <div><PageTitle title="Candidate" crumbs={[{ href: "/os/recruitment", label: "Recruitment" }]} /><Empty title="Candidate not found" body="Either it doesn't exist or it isn't shared with you." /></div>;
  const p = pipe.data;
  // Only people who can read the assessments can tell whether one is missing.
  const concern = recAdmin.data === true && p && phase2.data && decision.data && !evals.loading && !evals.error
    ? stageConcern({ ...phase2.data, ...decision.data, stage: p.stage, application_id: a.id, interview_slot_id: null } as unknown as ReviewCand, (evals.data ?? []).map((e) => ({ ...e, application_id: a.id }))) : null;

  const openFile = async (path: string) => {
    const { data, error } = await supabase.storage.from("career-applications").createSignedUrl(path, 120);
    if (error || !data) return setMsg({ ok: false, text: "You can't open this file, or it isn't there." });
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };
  const setTask = (key: string, value: string) => {
    const next = { ...(a.campaign_tasks ?? {}), [key]: value };
    run("Campaign check", supabase.from("career_applications").update({ campaign_tasks: next, campaign_verification: overallCampaign(next, TASK_KEYS) }).eq("id", a.id), app.reload);
  };

  return (
    <div data-testid="os-candidate">
      <PageTitle title={a.full_name} crumbs={[{ href: "/os/recruitment", label: "Recruitment" }]}
        description={`${roleText(a.role_id)}${a.role_2_id ? `  ·  2nd: ${roleText(a.role_2_id)}` : ""}`}
        actions={<Badge tone={p?.stage === "accepted" ? "green" : p?.stage === "rejected" ? "red" : "blue"}>{stageLabel(p?.stage ?? "new")}</Badge>} />
      {msg && <p role="status" className={cn("mb-4 rounded-lg px-3 py-2 text-sm", msg.ok ? "bg-[#E7F4EC] text-[#22663F]" : "bg-[#FCE9E9] text-[#A12D2F]")}>{msg.text}</p>}
      {!team && <p className={cn("mb-4 flex items-center gap-2 rounded-lg bg-[#F5F7FA] px-3 py-2 text-sm", muted)}><Lock size={14} aria-hidden="true" />You were assigned to evaluate this candidate. You see what the evaluation needs; contact details and the team&apos;s notes stay with the recruitment team.</p>}

      <div className="grid gap-6 xl:grid-cols-[1.15fr_1fr]">
        <div className="space-y-6">
          {concern && (
            <p role="note" className="rounded-lg border border-[#F2D7A6] bg-[#FFFAF0] px-3 py-2 text-sm text-[#865400]" data-testid="os-stage-concern">
              <b>Needs People/HR review.</b> This candidate&apos;s stage is saved as {stageLabel(p?.stage)}{p?.decided_by ? ` (by ${personLabel(people, p.decided_by)}${p.decided_at ? `, ${fmtDateTime(p.decided_at)}` : ""})` : ""}, {concern === "no_evaluation" ? "but no interview evaluation has been submitted" : "but it wasn't approved and published through Decisions & capacity"}. The applicant can already see this stage.
            </p>
          )}
          {edit && p && <StageBox interviewed={!!(phase2.data && reviewFormat(phase2.data))} p={p} stages={stageList} onSave={(patch, label) => run(label, supabase.from("os_recruitment_candidates").update(patch).eq("application_id", a.id), () => { pipe.reload(); history.reload(); })} />}

          {phase2.data && <Phase2Box canDownload={recAdmin.data === true} p={phase2.data} appId={a.id} supabase={supabase} onOpened={phase2.reload} divisions={divisionsQ.data ?? []} edit={edit && team} onSave={(patch) => run("Recruitment", supabase.from("os_recruitment_candidates").update(patch).eq("application_id", a.id), phase2.reload)} />}

          <Section title="Personal information">
            <KeyValue items={[
              { label: "Full name", value: a.full_name },
              ...(team ? [{ label: "Email", value: <a className={linkCls} href={`mailto:${a.email}`}>{a.email}</a> }, { label: "WhatsApp", value: <a className={linkCls} href={`https://wa.me/${(a.whatsapp ?? "").replace(/^\+/, "")}`} target="_blank" rel="noopener noreferrer">{a.whatsapp}</a> }] : []),
              { label: "University", value: a.university },
              { label: "Academic year", value: `Year ${a.academic_year}${a.batch_year ? ` · batch ${a.batch_year}` : ""}` },
              { label: "Lives in", value: a.domicile_city ? `${a.domicile_city}, ${a.domicile_country ? countryName(a.domicile_country) : ""}` : "Not given" },
            ]} />
          </Section>

          <Section title="Application">
            <KeyValue items={[
              { label: "1st choice", value: roleText(a.role_id) }, { label: "2nd choice", value: a.role_2_id ? roleText(a.role_2_id) : "None" },
              { label: "Applied", value: fmtDateTime(a.submitted_at ?? a.created_at) }, { label: "Stage", value: stageLabel(p?.stage ?? "new") },
            ]} />
            <h3 className="mt-4 text-xs font-medium text-[#66768A]">Motivation</h3>
            <p className="mt-1 whitespace-pre-line text-sm text-[#1F2D3D]" data-testid="os-candidate-motivation">{a.motivation || "—"}</p>
          </Section>

          <Section title="Profiles and documents">
            <div className="flex flex-wrap gap-2">
              <a className={btn} href={a.instagram_url} target="_blank" rel="noopener noreferrer">Instagram <ExternalLink size={14} aria-hidden="true" /></a>
              <a className={btn} href={a.linkedin_url} target="_blank" rel="noopener noreferrer">LinkedIn <ExternalLink size={14} aria-hidden="true" /></a>
              <button type="button" className={btn} onClick={() => openFile(a.cv_path)} data-testid="os-candidate-cv"><FileText size={14} aria-hidden="true" />CV (PDF)</button>
              {a.portfolio_path && <button type="button" className={btn} onClick={() => openFile(a.portfolio_path!)}><FileText size={14} aria-hidden="true" />Portfolio (PDF)</button>}
              {a.portfolio_url && <a className={btn} href={a.portfolio_url} target="_blank" rel="noopener noreferrer">Portfolio link <ExternalLink size={14} aria-hidden="true" /></a>}
              {!a.portfolio_path && !a.portfolio_url && <span className={cn("self-center text-sm", muted)}>No portfolio (optional for these roles)</span>}
            </div>
            <p className={cn("mt-2 text-xs", muted)}>Files open through a 2-minute private link. Don&apos;t download or forward them outside the recruitment team.</p>
          </Section>

          <Section title={<span>Campaign verification <Badge tone={overallCampaign(a.campaign_tasks, TASK_KEYS) === "verified" ? "green" : overallCampaign(a.campaign_tasks, TASK_KEYS) === "incomplete" ? "red" : "amber"}>{{ verified: "Verified", incomplete: "Incomplete", pending: "To check" }[overallCampaign(a.campaign_tasks, TASK_KEYS)]}</Badge></span>}>
            <p className={cn("mb-2 text-xs", muted)}>Check each task by hand on <a className={linkCls} href={a.instagram_url} target="_blank" rel="noopener noreferrer">the applicant&apos;s Instagram</a>, then record it. The applicant sees each result.</p>
            <ul className="grid gap-1.5 sm:grid-cols-2" data-testid="os-candidate-campaign">
              {CAMPAIGN_TASKS.map((t) => {
                const v = a.campaign_tasks?.[t.key] ?? "pending";
                return (
                  <li key={t.key} className="flex items-center justify-between gap-2 rounded-lg border border-[#E6E9EE] px-2.5 py-1.5 text-sm">
                    <span className="min-w-0 truncate">{t.title}</span>
                    {edit
                      ? <select aria-label={`${t.title}: verification`} value={v} onChange={(e) => setTask(t.key, e.target.value)} className="rounded-md border border-[#DDE2E8] bg-white px-1.5 py-0.5 text-xs" data-testid={`os-task-${t.key}`}>
                          {Object.entries(TASK_STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        </select>
                      : <Badge tone={v === "verified" ? "green" : v === "not_found" ? "red" : "neutral"}>{TASK_STATUS_LABEL[v]}</Badge>}
                  </li>
                );
              })}
            </ul>
          </Section>

          {team && (
            <Section title="Stage history">
              {(history.data ?? []).length ? (
                <ol className="space-y-2 text-sm" data-testid="os-candidate-history">
                  {history.data!.map((h) => (
                    <li key={h.id} className="flex flex-wrap gap-x-2"><span className={muted}>{fmtDateTime(h.at)}</span><span>{h.from_stage ? `${stageLabel(h.from_stage)} → ` : ""}{stageLabel(h.to_stage)}</span><span className={muted}>by {personLabel(people, h.actor_person_id, "—")}</span>{h.note && <span className="w-full text-xs text-[#3A4B60]">{h.note}</span>}</li>
                  ))}
                </ol>
              ) : <p className={cn("text-sm", muted)}>No stage changes yet.</p>}
            </Section>
          )}
        </div>

        <div className="space-y-6">
          {phase2.data && reviewFormat(phase2.data) && (
            <InterviewAssessment appId={a.id} myId={myId} evals={(evals.data ?? []).filter((e) => e.kind === "interview").map((e) => ({ application_id: a.id, status: "submitted", revision: 0, revision_reason: null, disrupted: false, interview_format: null, suggested_division_id: null, ...e })) as AssessEval[]}
              history={evalHistory.data ?? []} people={people} divisions={divisionsQ.data ?? []} format={reviewFormat(phase2.data)} supabase={supabase}
              run={run} reload={() => { evals.reload(); evalHistory.reload(); }} />
          )}
          {phase2.data && reviewFormat(phase2.data) && (recAdmin.data === true || (evals.data ?? []).some((e) => e.kind === "interview" && e.author_person_id !== myId) || decision.data?.final_decision) && (
            <DecisionPanel appId={a.id} d={decision.data} history={decisionHistory.data ?? []} people={people} isAdmin={recAdmin.data === true} isFounder={me.isAdmin} supabase={supabase} run={run} reload={() => { decision.reload(); decisionHistory.reload(); pipe.reload(); }} />
          )}
          <EvaluationBox interviewElsewhere={!!(phase2.data && reviewFormat(phase2.data))} divisions={divisionsQ.data ?? []} appId={a.id} myId={myId} evals={evals.data ?? []} people={people} showTeam={team} hasPortfolio={!!(a.portfolio_path || a.portfolio_url)}
            onSave={(row, existing) => run("Evaluation", saveEvaluation(supabase, a.id, existing, row), evals.reload)} />

          <Section title="Internal notes">
            <NoteForm onAdd={(body, visibility) => run("Note", supabase.from("os_recruitment_notes").insert({ application_id: a.id, body, visibility }), notes.reload)} team={team} />
            <ul className="mt-3 space-y-2" data-testid="os-candidate-notes">
              {(notes.data ?? []).map((n) => (
                <li key={n.id} className={cn(panel, "p-2.5 text-sm")}>
                  <p className="whitespace-pre-line">{n.body}</p>
                  <p className={cn("mt-1 text-xs", muted)}>{personLabel(people, n.author_person_id)} · {fmtDateTime(n.created_at)} · {n.visibility === "private" ? "Only you" : "Recruitment team"}</p>
                </li>
              ))}
              {!(notes.data ?? []).length && <li className={cn("text-sm", muted)}>No notes yet.</li>}
            </ul>
          </Section>

          {team && (
            <Section title="Reviewers and interviewers">
              <ul className="space-y-1.5 text-sm" data-testid="os-candidate-assignments">
                {(assignments.data ?? []).map((x) => (
                  <li key={x.id} className="flex items-center justify-between gap-2">
                    <span><Users size={14} className="mr-1 inline text-[#66768A]" aria-hidden="true" />{personLabel(people, x.person_id)} <span className={muted}>· {x.role}</span></span>
                    {edit && <button type="button" className={btnDanger} onClick={() => run("Assignment removed", supabase.from("os_recruitment_assignments").update({ revoked_at: new Date().toISOString() }).eq("id", x.id), assignments.reload)}>Remove</button>}
                  </li>
                ))}
                {!(assignments.data ?? []).length && <li className={muted}>Nobody assigned yet.</li>}
              </ul>
              {edit && <AssignForm onAssign={(person_id, role) => run("Assigned", supabase.from("os_recruitment_assignments").insert({ application_id: a.id, person_id, role }), assignments.reload)} />}
            </Section>
          )}

          {(team || (assignments.data ?? []).some((x) => x.person_id === myId)) && (
            <Section title="Interviews">
              <p className={cn("mb-2 text-xs", muted)}>Interviews are Restricted calendar events: only founders, the organiser and invited interviewers see them.</p>
              {edit ? <LinkedEvents type="candidate" id={a.id} company="HQ" defaults={{ title: `Interview: ${a.full_name}`, category: "Meeting", sensitivity: "Restricted" }} />
                : <LinkedEvents type="candidate" id={a.id} company="HQ" />}
            </Section>
          )}

          <Section title="Tasks">
            <ul className="space-y-1.5 text-sm" data-testid="os-candidate-tasks">
              {(tasks.data ?? []).map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2"><Link href={`/os/tasks/${t.id}`} className="truncate hover:underline">{t.title}</Link><span className={cn("shrink-0 text-xs", muted)}>{personLabel(people, t.owner_person_id, "—")} · {t.status}{t.due_date ? ` · ${fmtDate(t.due_date)}` : ""}</span></li>
              ))}
              {!(tasks.data ?? []).length && <li className={muted}>No tasks yet.</li>}
            </ul>
            {edit && <TaskForm name={a.full_name} onCreate={(title, owner, due) => run("Task", supabase.from("os_tasks").insert({ company_code: "HQ", title, owner_person_id: owner, reviewer_person_id: myId, due_date: due || null, candidate_id: a.id, status: "Ready" }), tasks.reload)} />}
          </Section>

          {me.isAdmin && p?.stage === "accepted" && (
            <Section title="Onboarding">
              {p.employee_person_id
                ? <p className="text-sm"><UserCheck size={14} className="mr-1 inline text-[#22663F]" aria-hidden="true" />Person record <Link className={linkCls} href={`/os/people/${p.employee_person_id}`}>{p.employee_person_id}</Link> created {fmtDate(p.converted_at)}. Approve them in Admin after their first Google sign-in.</p>
                : <ConvertForm onConvert={(email, companies, division) => run("Person record", supabase.rpc("os_recruitment_convert", { p_app: a.id, p_google_account: email, p_companies: companies, p_division: division || null }), pipe.reload)} />}
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}

function StageBox({ p, stages, onSave, interviewed }: { interviewed: boolean; p: Pipe; stages: Stage[]; onSave: (patch: Partial<Pipe>, label: string) => void }) {
  const [stage, setStage] = useState(p.stage);
  const [note, setNote] = useState("");
  useEffect(() => setStage(p.stage), [p.stage]);
  const final = stages.find((s) => s.key === stage)?.is_final;
  return (
    <div className={cn(panel, "grid gap-3 p-3 md:grid-cols-[1fr_1fr_auto] md:items-end")} data-testid="os-candidate-stage">
      <Field label="Stage">{(id) => <Select id={id} value={stage} onChange={setStage} options={stages.filter((s) => s.active || s.key === p.stage).map((s) => ({ value: s.key, label: s.label }))} />}</Field>
      <Field label="Reviewer">{(id) => <PersonSelect id={id} value={p.reviewer_person_id ?? ""} onChange={(v) => onSave({ reviewer_person_id: v || null }, "Reviewer")} />}</Field>
      <div className="md:col-span-3">
        <Field label={final ? "Decision note (recorded with the decision)" : "Note for the stage change (optional)"}>{(id) => <input id={id} className={input} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} />}</Field>
      </div>
      <div className="md:col-span-3 flex flex-wrap items-center gap-2">
        <button type="button" className={btnPrimary} disabled={stage === p.stage} onClick={() => { if (final && interviewed && stage !== "withdrawn" && !confirm("The applicant sees this result right away, before results day. Final results normally go through Decisions & capacity (recorded by People/HR, approved and published by a founder). Change the stage anyway?")) return; onSave({ stage, decision_note: note.trim() || null }, "Stage"); setNote(""); }} data-testid="os-candidate-stage-save">Move to {stages.find((s) => s.key === stage)?.label ?? stage}</button>
        {p.decided_at && <span className="text-xs text-[#66768A]">Decision recorded {fmtDateTime(p.decided_at)}{p.decision_note ? `: ${p.decision_note}` : ""}</span>}
      </div>
    </div>
  );
}

function EvaluationBox({ appId, myId, evals: allEvals, people, showTeam, hasPortfolio, onSave, divisions, interviewElsewhere }: {
  divisions: { id: string; name: string }[]; interviewElsewhere: boolean;
  appId: string; myId: string; evals: Evaluation[]; people: Map<string, { full_name: string; short_name: string | null }>; showTeam: boolean; hasPortfolio: boolean;
  onSave: (row: Omit<Evaluation, "id" | "author_person_id" | "updated_at">, existingId: string | null) => void;
}) {
  const [kind, setKind] = useState("screening");
  const evals = interviewElsewhere ? allEvals.filter((e) => e.kind !== "interview") : allEvals;
  const kinds = interviewElsewhere ? EVAL_KINDS.filter((k) => k.value !== "interview") : EVAL_KINDS;
  const mine = evals.find((e) => e.author_person_id === myId && e.kind === kind) ?? null;
  const [ratings, setRatings] = useState<Record<string, string>>({});
  const [rec, setRec] = useState("");
  const [summary, setSummary] = useState("");
  const [feedback, setFeedback] = useState("");
  const [strengths, setStrengths] = useState("");
  const [concerns, setConcerns] = useState("");
  const [suggested, setSuggested] = useState("");
  const interview = kind === "interview";
  const criteria = interview ? RUBRIC.map((c) => ({ key: c.key, label: `${c.label} (${c.weight}%)`, hint: `1 ${c.one} · 3 ${c.three} · 5 ${c.five}` })) : CRITERIA;
  const scale = interview ? ["1", "2", "3", "4", "5"].map((v) => ({ value: v, label: v })) : RATINGS;
  const recs = interview ? RECOMMENDATIONS_V2 : RECOMMENDATIONS;
  const total = interview ? weightedScore(ratings) : null;
  useEffect(() => {
    setRatings(mine?.ratings ?? (hasPortfolio || kind === "interview" ? {} : { portfolio_quality: "not_applicable" }));
    setRec(mine?.recommendation ?? ""); setSummary(mine?.summary ?? ""); setFeedback(mine?.interview_feedback ?? "");
    setStrengths(mine?.strengths ?? ""); setConcerns(mine?.concerns ?? ""); setSuggested(mine?.suggested_division_id ?? "");
  }, [mine, kind, hasPortfolio, appId]);
  const others = useMemo(() => evals.filter((e) => e.author_person_id !== myId), [evals, myId]);
  return (
    <Section title={interviewElsewhere ? "Screening evaluation" : "Evaluation"}>
      <div className="space-y-3" data-testid="os-candidate-evaluation">
        <Field label="Evaluation">{(id) => <Select id={id} value={kind} onChange={setKind} options={kinds} />}</Field>
        <div className="grid gap-2 sm:grid-cols-2">
          {criteria.map((c) => (
            <Field key={c.key} label={c.label} hint={c.hint}>{(id) => <Select id={id} value={ratings[c.key] ?? ""} onChange={(v) => setRatings((r) => { const n = { ...r }; if (v) n[c.key] = v; else delete n[c.key]; return n; })} options={scale} placeholder="Not rated" />}</Field>
          ))}
        </div>
        {interview && <p className="text-xs text-[#66768A]">Score each criterion 1–5. We&apos;re recruiting Associates: judge potential and learning ability, not years of experience or polished English.{total != null ? <b className="ml-1 text-[#1F2D3D]">Weighted score: {total.toFixed(2)} / 5 (a guide, not a decision)</b> : " Weighted score appears when all six are scored."}</p>}
        <Field label={interview ? "Recommended outcome" : "Recommendation"}>{(id) => <Select id={id} value={rec} onChange={setRec} options={recs} placeholder="No recommendation yet" />}</Field>
        {interview && <Field label="Strengths">{(id) => <textarea id={id} className={input} rows={2} maxLength={2000} value={strengths} onChange={(e) => setStrengths(e.target.value)} data-testid="os-eval-strengths" />}</Field>}
        {interview && <Field label="Development areas">{(id) => <textarea id={id} className={input} rows={2} maxLength={2000} value={concerns} onChange={(e) => setConcerns(e.target.value)} data-testid="os-eval-concerns" />}</Field>}
        {interview && <Field label="Suggested division (if different)">{(id) => <Select id={id} value={suggested} onChange={setSuggested} options={divisions.map((d) => ({ value: d.id, label: d.name }))} placeholder="Keep the allocated division" />}</Field>}
        <Field label="Summary">{(id) => <textarea id={id} className={input} rows={3} maxLength={4000} value={summary} onChange={(e) => setSummary(e.target.value)} />}</Field>
        {kind === "interview" && <Field label="Interview notes and observations">{(id) => <textarea id={id} className={input} rows={4} maxLength={6000} value={feedback} onChange={(e) => setFeedback(e.target.value)} data-testid="os-eval-feedback" />}</Field>}
        <div className="flex items-center gap-2">
          <button type="button" className={btnPrimary} onClick={() => onSave({ kind, ratings, recommendation: rec || null, summary: summary.trim() || null, interview_feedback: kind === "interview" ? feedback.trim() || null : null, ...(interview ? { strengths: strengths.trim() || null, concerns: concerns.trim() || null, suggested_division_id: suggested || null } : {}) } as never, mine?.id ?? null)} data-testid="os-eval-save">{mine ? "Update my evaluation" : "Save my evaluation"}</button>
          <span className="text-xs text-[#66768A]">Words, not scores. Nothing is totalled or ranked; decisions are made by the team.</span>
        </div>
      </div>
      {showTeam && others.length > 0 && (
        <div className="mt-5 border-t border-[#E6E9EE] pt-4">
          <h3 className="mb-2 text-xs font-medium text-[#66768A]">From the team</h3>
          <ul className="space-y-2">
            {others.map((e) => (
              <li key={e.id} className={cn(panel, "p-2.5 text-sm")}>
                <p className="font-medium">{personLabel(people, e.author_person_id)} · {EVAL_KINDS.find((k) => k.value === e.kind)?.label}{e.recommendation ? ` · ${[...RECOMMENDATIONS, ...RECOMMENDATIONS_V2].find((r) => r.value === e.recommendation)?.label ?? e.recommendation}` : ""}{e.kind === "interview" && e.interview_format ? ` · ${e.interview_format === "video" ? "video" : e.interview_format === "individual" ? "individual" : "group"} interview` : ""}{e.kind === "interview" && weightedScore(e.ratings) != null ? ` · ${weightedScore(e.ratings)!.toFixed(2)}/5` : ""}</p>
                <p className={cn("mt-1 text-xs", muted)}>{(e.kind === "interview" ? [...RUBRIC, ...INTERVIEW_CRITERIA] : CRITERIA).filter((c) => e.ratings[c.key]).map((c) => `${c.label}: ${RATINGS.find((r) => r.value === e.ratings[c.key])?.label ?? e.ratings[c.key]}`).join(" · ") || "No ratings"}</p>
                {e.strengths && <p className="mt-1 text-xs"><span className="font-medium">Strengths:</span> {e.strengths}</p>}
                {e.concerns && <p className="mt-1 text-xs"><span className="font-medium">Concerns:</span> {e.concerns}</p>}
                {e.suggested_division_id && <p className="mt-1 text-xs"><span className="font-medium">Suggested division:</span> {divisions.find((d) => d.id === e.suggested_division_id)?.name ?? e.suggested_division_id}</p>}
                {e.summary && <p className="mt-1 whitespace-pre-line">{e.summary}</p>}
                {e.interview_feedback && <p className="mt-1 whitespace-pre-line text-[#3A4B60]">{e.interview_feedback}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Section>
  );
}

function NoteForm({ onAdd, team }: { onAdd: (body: string, visibility: string) => void; team: boolean }) {
  const [body, setBody] = useState("");
  const [vis, setVis] = useState(team ? "team" : "private");
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (body.trim()) { onAdd(body.trim(), vis); setBody(""); } }} className="space-y-2">
      <label className="sr-only" htmlFor="note-body">New note</label>
      <textarea id="note-body" className={input} rows={2} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Add a note" data-testid="os-note-body" />
      <div className="flex items-center gap-2">
        <Select ariaLabel="Who can see the note" value={vis} onChange={setVis} options={[...(team ? [{ value: "team", label: "Recruitment team" }] : []), { value: "private", label: "Only me" }]} className="w-48" />
        <button type="submit" className={btn} data-testid="os-note-add"><Plus size={14} aria-hidden="true" />Add note</button>
      </div>
    </form>
  );
}

function AssignForm({ onAssign }: { onAssign: (person: string, role: string) => void }) {
  const [person, setPerson] = useState("");
  const [role, setRole] = useState("interviewer");
  return (
    <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_9rem_auto]">
      <PersonSelect value={person} onChange={setPerson} placeholder="Choose a person" ariaLabel="Person to assign" />
      <Select ariaLabel="Assignment" value={role} onChange={setRole} options={[{ value: "interviewer", label: "Interviewer" }, { value: "reviewer", label: "Reviewer" }]} />
      <button type="button" className={btn} disabled={!person} onClick={() => { onAssign(person, role); setPerson(""); }} data-testid="os-assign">Assign</button>
    </div>
  );
}

function TaskForm({ name, onCreate }: { name: string; onCreate: (title: string, owner: string, due: string) => void }) {
  const [preset, setPreset] = useState(TASK_PRESETS[0]);
  const [owner, setOwner] = useState("");
  const [due, setDue] = useState("");
  return (
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      <Select ariaLabel="Task" value={preset} onChange={setPreset} options={TASK_PRESETS} />
      <PersonSelect value={owner} onChange={setOwner} placeholder="Owner" ariaLabel="Task owner" />
      <input type="date" className={input} value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date" />
      <button type="button" className={btn} disabled={!owner} onClick={() => { onCreate(`${preset}: ${name}`.slice(0, 200), owner, due); setOwner(""); setDue(""); }} data-testid="os-task-create"><Plus size={14} aria-hidden="true" />Create task</button>
      <p className="text-xs text-[#66768A] sm:col-span-2">Recruitment tasks are Restricted: the owner, you (as reviewer) and founders see them.</p>
    </div>
  );
}

function ConvertForm({ onConvert }: { onConvert: (email: string, companies: string[], division: string) => void }) {
  const [email, setEmail] = useState("");
  const [companies, setCompanies] = useState<string[]>(["IEL"]);
  const [division, setDivision] = useState("");
  const dir = useDirectory();
  return (
    <form onSubmit={(e) => { e.preventDefault(); onConvert(email.trim(), companies, division); }} className="space-y-2" data-testid="os-convert">
      <p className="text-sm text-[#3A4B60]">Create their Company OS person record. It starts as <strong>invited</strong>: they get access only after signing in with this Google account and your approval in Admin, like any invitation.</p>
      <input type="email" required className={input} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Work Google email" aria-label="Work Google email" />
      <div className="flex flex-wrap gap-3 text-sm">
        {[["IEL", "IELSco"], ["ELC", "Elco AI"]].map(([c, l]) => (
          <label key={c} className="flex items-center gap-1.5"><input type="checkbox" className="h-4 w-4" checked={companies.includes(c)} onChange={(e) => setCompanies((x) => (e.target.checked ? [...x, c] : x.filter((y) => y !== c)))} />{l}</label>
        ))}
      </div>
      <Select ariaLabel="Division" value={division} onChange={setDivision} options={(dir?.divisions ?? []).map((d) => ({ value: d.id, label: d.name }))} placeholder="No division yet" />
      <button type="submit" className={btnPrimary} disabled={!email || !companies.length}>Create invited person record</button>
    </form>
  );
}

function Phase2Box({ p, appId, supabase, onOpened, divisions, edit, onSave, canDownload }: { canDownload: boolean; p: Phase2; appId: string; supabase: ReturnType<typeof useOsMe>["supabase"]; onOpened: () => void; divisions: { id: string; name: string }[]; edit: boolean; onSave: (patch: Record<string, unknown>) => void }) {
  const div = divisions.find((d) => d.id === p.assigned_division_id)?.name ?? "Not allocated";
  return (
    <Section title="Associate recruitment (phase 2)">
      <div className="grid gap-3 sm:grid-cols-2" data-testid="os-candidate-phase2">
        <Field label="Allocated division">{(id) => edit ? <Select id={id} value={p.assigned_division_id ?? ""} onChange={(v) => onSave({ assigned_division_id: v || null })} placeholder="Not allocated" options={divisions.map((d) => ({ value: d.id, label: d.name }))} /> : <p id={id} className="text-sm">{div}</p>}</Field>
        <Field label="Allocated role">{(id) => edit ? <Select id={id} value={p.assigned_role ?? ""} onChange={(v) => onSave({ assigned_role: v || null })} placeholder="No role" options={rolesFor(p.assigned_division_id).map((r) => ({ value: r.key, label: r.title }))} /> : <p id={id} className="text-sm">{p.assigned_role ? ROLE_BY_KEY[p.assigned_role]?.title : "—"}</p>}</Field>
        <Field label="Step">{(id) => <p id={id} className="text-sm">{lifecycleStep(p)}</p>}</Field>
        <Field label="Founder session (5 Dec)">{(id) => edit ? <Select id={id} value={p.phase1_status} onChange={(v) => onSave({ phase1_status: v })} options={Object.entries(PHASE1_LABEL).map(([value, label]) => ({ value, label }))} /> : <p id={id} className="text-sm">{PHASE1_LABEL[p.phase1_status]}</p>}</Field>
        <Field label="WhatsApp group">{(id) => edit ? <Select id={id} value={p.whatsapp_status} onChange={(v) => onSave({ whatsapp_status: v })} options={Object.entries(WHATSAPP_LABEL).map(([value, label]) => ({ value, label }))} /> : <p id={id} className="text-sm">{WHATSAPP_LABEL[p.whatsapp_status]}</p>}</Field>
        <Field label="Interview">{(id) => <p id={id} className="text-sm">{INTERVIEW_STATUS_LABEL[p.interview_status] ?? p.interview_status}{p.interview_slot ? ` · ${fmtDateTime(p.interview_slot.starts_at)} WIB` : ""}{p.interview_kind ? ` · ${p.interview_kind}` : ""}</p>}</Field>
        <Field label="Availability">{(id) => <p id={id} className="text-sm">{p.availability_submitted_at ? `Submitted ${fmtDateTime(p.availability_submitted_at)}` : "Not submitted"}{p.no_slot_works ? " · none of the times fit" : ""}{p.availability_note ? ` · "${p.availability_note}"` : ""}</p>}</Field>
      </div>
      {(() => { const cs = caseFor(p.assigned_role, p.case_index); return cs ? <div className="mt-3 rounded-lg bg-[#F5F7FA] p-3 text-sm" data-testid="os-candidate-case"><p className="text-xs font-semibold text-[#66768A]">Case card · {cs.label}</p><p className="mt-1">{cs.text}</p></div> : null; })()}
      <p className="mt-2 text-xs text-[#3A4B60]" data-testid="os-candidate-format">Interview format: <b>{FORMAT_LABEL[formatOf(p) ?? "none"]}</b>{formatOf(p) === "video" ? ` · ${VIDEO_STATUS_LABEL[videoStatus(p)]}` : ""}</p>
      {formatOf(p) === "video" && <VideoReview p={p} appId={appId} supabase={supabase} onOpened={onOpened} canDownload={canDownload} />}
      {p.phase1_note && <p className="mt-2 text-xs text-[#3A4B60]">{p.phase1_note}</p>}
      {p.alt_arrangement && <p className="mt-2 text-xs text-[#3A4B60]">Alternative: {p.alt_arrangement}</p>}
      {edit && p.stage !== "withdrawn" && <button type="button" className={cn(btn, "mt-3")} onClick={() => { if (confirm("Record that this candidate has withdrawn? Only do this when they said so explicitly.")) onSave({ stage: "withdrawn", decision_note: "Withdrew (explicitly told us)." }); }}>Record withdrawal</button>}
    </Section>
  );
}

// Secure playback of a submitted video interview: the private parts are read through 10-minute signed links (storage RLS:
// the candidate, the recruitment team and assigned evaluators only). Normally streamed (src/lib/os/video-stream.ts); if
// the browser can't stream it, downloaded in pieces that resume. No public URL exists.
function VideoReview({ p, appId, supabase, onOpened, canDownload }: { canDownload: boolean; p: Phase2; appId: string; supabase: ReturnType<typeof useOsMe>["supabase"]; onOpened: () => void }) {
  const u = p.video_upload;
  const uploadId = u?.upload_id;
  const [src, setSrc] = useState<{ url: string; mode: "stream" | "file" } | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error" | "unplayable">("idle");
  const [progress, setProgress] = useState<number | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const resumeAt = useRef(0);
  const retries = useRef(0);
  const opened = useRef(false);
  const stopAnswering = useRef<(() => void) | null>(null);
  const abort = useRef<AbortController | null>(null);
  const done = useRef(new Map<number, Blob>());
  const source = useMemo(() => (u ? videoSource(appId, u, async (paths) => {
    const { data, error } = await supabase.storage.from("recruitment-videos").createSignedUrls(paths, SIGNED_SECONDS);
    if (error || !data) throw new Error("sign");
    return data.map((d) => d.signedUrl ?? "");
  }) : null),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [appId, uploadId, supabase]);
  useEffect(() => () => { if (src?.mode === "file") URL.revokeObjectURL(src.url); }, [src]);
  useEffect(() => { const pieces = done.current; return () => { stopAnswering.current?.(); abort.current?.abort(); pieces.clear(); }; }, [uploadId]);

  const download = async (): Promise<string | null> => {
    if (!u || !source) return null;
    abort.current?.abort(); abort.current = new AbortController();
    setState("loading");
    try {
      const blobs = await downloadVideo(source, u.size, done.current, setProgress, { signal: abort.current.signal });
      const url = URL.createObjectURL(new Blob(blobs, { type: playableMime(u.mime) }));
      setSrc({ url, mode: "file" }); setState("idle"); setProgress(null);
      return url;
    } catch { if (!abort.current?.signal.aborted) setState("error"); return null; }
  };
  const load = async () => {
    if (!u || !source) return;
    setState("loading"); setProgress(null); retries.current = 0;
    try { await source(); } catch { setState("error"); return; } // no access or no connection: say so at once
    if (done.current.size || !(await videoWorkerReady())) return void download();
    const token = crypto.randomUUID();
    stopAnswering.current?.();
    stopAnswering.current = answerVideoWorker(token, source);
    setSrc({ url: `/os/video-stream/${token}`, mode: "stream" }); setState("idle");
  };
  const onReady = () => {
    const v = video.current;
    if (v && resumeAt.current > 0) { v.currentTime = resumeAt.current; resumeAt.current = 0; }
    if (!opened.current) {
      opened.current = true;
      if (!p.video_review_started_at) void supabase.rpc("os_recruitment_video_opened", { p_app: appId }).then(() => onOpened());
    }
  };
  // A stream that breaks is picked up again where it stopped; if that keeps failing, switch to the resumable download.
  const onError = () => {
    if (src?.mode !== "stream") { setSrc(null); setState("unplayable"); return; }
    resumeAt.current = video.current?.currentTime || resumeAt.current;
    if (opened.current && retries.current < 3) { retries.current += 1; setTimeout(() => video.current?.load(), 1000 * retries.current); return; }
    setSrc(null); void download();
  };
  const roleQ = p.assigned_role ? VIDEO_ROLE_QUESTIONS[p.assigned_role] : null;
  return (
    <div className="mt-3 rounded-lg border border-[#E6E9EE] p-3 text-sm" id="video" data-testid="os-candidate-video">
      <p className="font-semibold">Video interview</p>
      <ol className={cn("mt-1 list-decimal space-y-0.5 pl-5 text-xs", muted)}>{VIDEO_SECTIONS.map((v) => <li key={v.n}>{v.title} ({v.seconds} s){v.n === "3" && roleQ ? `: ${roleQ}` : ""}</li>)}</ol>
      {p.video_case && <div className="mt-2 rounded-lg bg-[#F5F7FA] p-2 text-xs"><b>Case shown to the candidate{p.video_case_revealed_at ? ` (opened ${fmtDateTime(p.video_case_revealed_at)})` : " (not opened yet)"}:</b> {p.video_case}</div>}
      {p.video_submitted_at && u && p.video_deleted_at ? (
        <p className="mt-2 text-xs text-[#3A4B60]" data-testid="os-video-deleted">Submitted {fmtDateTime(p.video_submitted_at)} · {Math.floor(u.duration / 60)}:{String(u.duration % 60).padStart(2, "0")} · {(u.size / 1048576).toFixed(0)} MB. The video file was deleted on {fmtDateTime(p.video_deleted_at)} after the final decisions were published, to free storage. The evaluations, scores and notes on this page are kept.</p>
      ) : p.video_submitted_at && u ? (
        <div className="mt-2 space-y-2">
          <p className="text-xs text-[#3A4B60]">Submitted {fmtDateTime(p.video_submitted_at)} · {Math.floor(u.duration / 60)}:{String(u.duration % 60).padStart(2, "0")} · {(u.size / 1048576).toFixed(0)} MB{p.video_review_started_at ? ` · review started ${fmtDateTime(p.video_review_started_at)}` : ""}</p>
          {src ? <video ref={video} src={src.url} controls playsInline preload="metadata" onLoadedMetadata={onReady} onPlaying={() => { retries.current = 0; }} onError={onError} className="max-h-[420px] w-full rounded-lg bg-black" data-testid="os-video-player" data-mode={src.mode} />
            : <button type="button" className={btnPrimary} onClick={load} disabled={state === "loading"} data-testid="os-video-load">{state === "loading" ? (progress == null ? "Opening video…" : `Loading video… ${Math.floor(progress * 100)}%`) : state === "error" && done.current.size ? "Continue loading" : "Watch video"}</button>}
          {src && canDownload && (src.mode === "file"
            ? <a className={cn(btn, "text-xs")} href={src.url} download={`interview-${appId.slice(0, 8)}.${u.mime === "video/quicktime" ? "mov" : "mp4"}`} data-testid="os-video-download">Download (People/HR only)</a>
            : <button type="button" className={cn(btn, "text-xs")} disabled={state === "loading"} onClick={() => { resumeAt.current = video.current?.currentTime ?? 0; void download(); }} data-testid="os-video-prepare">{state === "loading" ? `Preparing download… ${Math.floor((progress ?? 0) * 100)}%` : "Prepare download (People/HR only)"}</button>)}
          {state === "error" && <p role="alert" className="text-xs text-[#A12D2F]" data-testid="os-video-error">Couldn&apos;t load the video. Check your connection and try again{done.current.size ? "; it continues from what is already loaded" : ""}. If it keeps failing, ask People/HR.</p>}
          {state === "unplayable" && <p role="alert" className="text-xs text-[#A12D2F]">The video loaded, but this browser can&apos;t play its format. Open this page in Chrome, Edge or Safari on another device, or ask People/HR.</p>}
          <p className={cn("text-xs", muted)}>Private: streamed through 10-minute private links, never a public URL. Don&apos;t share or re-upload it. Score it with the interview assessment on this page.</p>
          <p className={cn("text-[11px]", muted)}>Original file: {u.name} · {u.mime || "video"} · {u.parts} part{u.parts === 1 ? "" : "s"}</p>
        </div>
      ) : p.video_submitted_at && p.video_url ? (
        <p className="mt-2 text-xs">Submitted {fmtDateTime(p.video_submitted_at)} as a link: <a className={linkCls} href={p.video_url} target="_blank" rel="noopener noreferrer">open</a></p>
      ) : <p className={cn("mt-2 text-xs", muted)}>Not submitted yet.</p>}
    </div>
  );
}
