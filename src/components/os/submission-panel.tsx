"use client";

// Proof of work on a task: what must be submitted, the lifecycle (Assigned → Started → Under review → Revision
// requested → Approved), the submit form (links, uploads, explanation), every round with its review, and the
// reviewer's approve / request revision / pass to a Director actions. All writes go through os_task_start,
// os_task_submit and os_task_review, which check every rule again.
import { useMemo, useRef, useState } from "react";
import { CheckCircle2, ExternalLink, FilePlus2, Link2, Loader2, Play, Send, Upload, X } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { announceDataChanged, useDirectory, useQuery } from "@/components/os/data";
import { PersonSelect } from "@/components/os/pickers";
import { Badge, ErrorLine, btn, btnGhost, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { fmtDateTime, personLabel } from "@/lib/os/meta";
import { FILE_KINDS, MAX_FILE_BYTES, checkSubmission, kindLabel, lifecycle, linkKind, type DraftItem } from "@/lib/os/submissions";
import { cn } from "@/lib/utils";

export const SUBMISSION_COLUMNS = "id, kind, template_key, submission_required, submission_types, submission_min_files, drive_link_required, evidence_required, review_required, review_chain, review_step, review_state, started_at, submitted_at, approved_at, submission_note, owner_person_id, reviewer_person_id, status, title";
export interface SubTask {
  id: string; kind: string; template_key: string | null; submission_required: boolean; submission_types: string[]; submission_min_files: number;
  drive_link_required: boolean; evidence_required: boolean; review_required: boolean; review_chain: string[]; review_step: number; review_state: string;
  started_at: string | null; submitted_at: string | null; approved_at: string | null; submission_note: string | null; owner_person_id: string | null;
  reviewer_person_id: string | null; status: string; title: string;
}
type Submission = { id: number; round: number; submitter_person_id: string; submitted_at: string; note: string | null; status: string; reviewer_person_id: string | null; reviewed_at: string | null; review_comment: string | null };
type Item = { id: number; submission_id: number; kind: string; url: string | null; file_name: string | null; text_body: string | null; size_bytes: number | null };
type Event = { id: number; at: string; actor_person_id: string | null; action: string; next_person_id: string | null; comment: string | null };

const STAGES = ["Assigned", "Started", "Under review", "Approved"];
const TONE: Record<string, "neutral" | "blue" | "teal" | "violet" | "amber" | "green" | "red"> = {
  Assigned: "neutral", Started: "teal", "Under review": "violet", "Revision requested": "amber", Approved: "green", Completed: "green", Cancelled: "neutral",
};
const SUB_TONE: Record<string, "neutral" | "violet" | "green" | "amber"> = { submitted: "violet", approved: "green", revision_requested: "amber", superseded: "neutral" };
const SUB_LABEL: Record<string, string> = { submitted: "Waiting for review", approved: "Approved", revision_requested: "Revision requested", superseded: "Replaced" };

export function SubmissionPanel({ taskId, onChanged }: { taskId: string; onChanged?: () => void }) {
  const { supabase, me } = useOsMe();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const task = useQuery<SubTask | null>((s) => s.from("os_tasks").select(SUBMISSION_COLUMNS).eq("id", taskId).maybeSingle(), [taskId]);
  const assignees = useQuery<{ person_id: string }[]>((s) => s.from("os_task_assignees").select("person_id").eq("task_id", taskId), [taskId]);
  const subs = useQuery<Submission[]>((s) => s.from("os_task_submissions").select("id, round, submitter_person_id, submitted_at, note, status, reviewer_person_id, reviewed_at, review_comment").eq("task_id", taskId).order("round", { ascending: false }), [taskId]);
  const subIds = (subs.data ?? []).map((s) => s.id);
  const items = useQuery<Item[]>((s) => s.from("os_task_submission_items").select("id, submission_id, kind, url, file_name, text_body, size_bytes").in("submission_id", subIds.length ? subIds : [-1]).order("id"), [subIds.join()]);
  const events = useQuery<Event[]>((s) => s.from("os_task_review_events").select("id, at, actor_person_id, action, next_person_id, comment").eq("task_id", taskId).order("at"), [taskId]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftItem[]>([]);
  const [link, setLink] = useState("");
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [comment, setComment] = useState("");
  const [next, setNext] = useState("");
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const t = task.data;
  const reload = () => { task.reload(); subs.reload(); items.reload(); events.reload(); onChanged?.(); announceDataChanged(); };
  const isWorker = !!t && (t.owner_person_id === me.person.id || (assignees.data ?? []).some((a) => a.person_id === me.person.id));
  const reviewer = t ? (t.review_chain[t.review_step] ?? (t.review_step === 0 ? t.reviewer_person_id : null)) : null;
  const canReview = !!t && t.review_state === "submitted" && (reviewer === me.person.id || me.isAdmin) && (t.owner_person_id !== me.person.id || me.isAdmin);
  const stage = t ? lifecycle(t) : "Assigned";
  const rules = useMemo(() => ({ types: t?.submission_types ?? [], minFiles: t?.submission_min_files ?? 0, driveLink: !!t?.drive_link_required, evidence: !!t?.evidence_required }), [t]);
  const acceptsFiles = !rules.types.length || rules.types.some((k) => FILE_KINDS.includes(k as never));
  const acceptsText = !rules.types.length || rules.types.includes("text");
  const open = !!t && !["Done", "Cancelled"].includes(t.status);
  const canSubmit = isWorker && open && t?.review_state !== "submitted";

  if (task.loading && !t) return null;
  if (!t) return null;
  if (!t.submission_required && !(subs.data ?? []).length) return null;

  async function call(name: string, fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setErr(null); setBusy(name);
    const { error } = await fn();
    setBusy(null);
    if (error) { setErr(error.message.replace(/^.*?: /, "")); return false; }
    reload(); return true;
  }
  function addLink() {
    const u = link.trim();
    if (!/^https:\/\//.test(u)) { setErr("Paste a link that starts with https://"); return; }
    setDraft((d) => [...d, { kind: linkKind(u), url: u }]); setLink(""); setErr(null);
  }
  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setErr(null);
    for (const f of Array.from(files)) {
      if (f.size > MAX_FILE_BYTES) { setErr(`${f.name} is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB. Put it in Google Drive and add the link instead.`); continue; }
      setUploadMsg(`Uploading ${f.name} to Google Drive…`);
      const body = new FormData(); body.append("files", f);
      const res = await fetch(`/os/api/tasks/${taskId}/files`, { method: "POST", body }).catch(() => null);
      const json = await res?.json().catch(() => null) as { items?: DraftItem[]; error?: string } | null;
      if (!res?.ok || !json?.items) { setErr(json?.error ?? "The upload failed. Try again, or share a Drive link."); continue; }
      setDraft((d) => [...d, ...json.items!]);
    }
    setUploadMsg(null);
    if (fileRef.current) fileRef.current.value = "";
    task.reload();
  }
  async function reportDoc() {
    setErr(null); setBusy("doc");
    const res = await fetch(`/os/api/tasks/${taskId}/report-doc`, { method: "POST" }).catch(() => null);
    const json = await res?.json().catch(() => null) as { url?: string; error?: string } | null;
    setBusy(null);
    if (!res?.ok || !json?.url) { setErr(json?.error ?? "The document couldn't be created."); return; }
    window.open(json.url, "_blank", "noopener");
    setDraft((d) => d.some((x) => x.url === json.url) ? d : [...d, { kind: "gdoc", url: json.url! }]);
    reload();
  }
  async function submit() {
    const all = [...draft, ...(text.trim() ? [{ kind: "text" as const, text: text.trim() }] : [])];
    const problem = checkSubmission(all, rules);
    if (problem) { setErr(problem); return; }
    const ok = await call("submit", () => supabase.rpc("os_task_submit", { p_task: taskId, p_items: all, p_note: note.trim() || null }));
    if (ok) { setDraft([]); setText(""); setNote(""); }
  }

  const itemsBySub = (id: number) => (items.data ?? []).filter((i) => i.submission_id === id);
  return (
    <section className={cn(panel, "p-4")} data-testid="os-submission-panel">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold">Submission and review</h2>
        <Badge tone={TONE[stage] ?? "neutral"}>{stage}</Badge>
        {t.kind !== "task" && <Badge>{t.kind === "report" ? "Report" : "Assignment"}</Badge>}
      </div>
      <ol className="mb-4 flex flex-wrap items-center gap-1 text-xs" aria-label="Progress">
        {STAGES.map((s, i) => {
          const reached = STAGES.indexOf(stage === "Revision requested" ? "Started" : stage === "Completed" ? "Approved" : stage) >= i;
          return <li key={s} className={cn("rounded-full px-2 py-0.5", reached ? "bg-[#2F4157] text-white" : "bg-[#EEF1F5] text-[#66768A]")}>{s}</li>;
        })}
      </ol>
      {t.submission_required && (
        <div className="mb-4 rounded-lg bg-[#F7F8FA] p-3 text-sm">
          <p className="font-medium">What to submit</p>
          {t.submission_note && <p className="mt-0.5">{t.submission_note}</p>}
          <p className={cn("mt-1 text-xs", muted)}>
            {t.submission_types.length ? `Accepted: ${t.submission_types.map(kindLabel).join(", ")}.` : "Any link, file or explanation."}
            {t.drive_link_required && " A Google Drive link is required."}{t.submission_min_files > 0 && ` At least ${t.submission_min_files} file(s).`}
            {t.evidence_required && " Supporting evidence is required."}{t.review_required ? ` Reviewed by ${personLabel(people, reviewer ?? t.reviewer_person_id, "the reviewer")}.` : " No review step: it is complete when submitted."}
          </p>
        </div>
      )}
      <ErrorLine message={err} />

      {isWorker && open && !t.started_at && t.status !== "In Progress" && (
        <button type="button" className={cn(btn, "mb-3")} disabled={!!busy} onClick={() => call("start", () => supabase.rpc("os_task_start", { p_task: taskId }))} data-testid="os-task-start"><Play size={14} aria-hidden="true" />Start</button>
      )}

      {canSubmit && t.submission_required && (
        <div className="space-y-3" data-testid="os-submit-form">
          {t.template_key && (
            <button type="button" className={btnPrimary} disabled={busy === "doc"} onClick={reportDoc} data-testid="os-report-doc">
              {busy === "doc" ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <FilePlus2 size={15} aria-hidden="true" />}Create my report document
            </button>
          )}
          <div className="flex gap-2">
            <label className="relative flex-1"><span className="sr-only">Link</span>
              <Link2 size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8593A3]" aria-hidden="true" />
              <input value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLink(); } }} placeholder="Paste a Google Doc, Sheet, Drive folder or other link" className={cn(input, "pl-8")} data-testid="os-submit-link" />
            </label>
            <button type="button" className={btn} onClick={addLink}>Add link</button>
          </div>
          {acceptsFiles && (
            <div>
              <input ref={fileRef} type="file" multiple className="sr-only" id={`up-${taskId}`} onChange={(e) => upload(e.target.files)} data-testid="os-submit-files" />
              <label htmlFor={`up-${taskId}`} className={cn(btn, "cursor-pointer")}><Upload size={14} aria-hidden="true" />Upload files</label>
              <span className={cn("ml-2 text-xs", muted)}>{uploadMsg ?? `Saved to Google Drive · up to ${MAX_FILE_BYTES / 1024 / 1024} MB each`}</span>
            </div>
          )}
          {acceptsText && <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Written explanation (optional unless it is the only thing to submit)" className={input} />}
          {draft.length > 0 && (
            <ul className="space-y-1 text-sm" data-testid="os-submit-draft">
              {draft.map((d, i) => (
                <li key={i} className="flex items-center gap-2"><Badge>{kindLabel(d.kind)}</Badge><a href={d.url} target="_blank" rel="noopener noreferrer" className={cn(linkCls, "min-w-0 flex-1 truncate font-normal")}>{d.file_name ?? d.url}</a>
                  <button type="button" className={btnGhost} aria-label="Remove" onClick={() => setDraft((x) => x.filter((_, j) => j !== i))}><X size={14} aria-hidden="true" /></button></li>
              ))}
            </ul>
          )}
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for the reviewer (optional)" className={input} />
          <button type="button" className={btnPrimary} disabled={busy === "submit" || !!uploadMsg} onClick={submit} data-testid="os-submit-send"><Send size={15} aria-hidden="true" />Submit work</button>
        </div>
      )}

      {canReview && (
        <div className="mt-4 space-y-2 rounded-lg border border-[#E1E5EB] p-3" data-testid="os-review-form">
          <p className="text-sm font-medium">Your review</p>
          <textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Comment (required to request a revision)" className={input} />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btnPrimary} disabled={!!busy} onClick={async () => { if (await call("approve", () => supabase.rpc("os_task_review", { p_task: taskId, p_decision: "approve", p_comment: comment || null, p_next: null }))) setComment(""); }} data-testid="os-review-approve"><CheckCircle2 size={15} aria-hidden="true" />Approve</button>
            <button type="button" className={btn} disabled={!!busy} onClick={async () => { if (await call("revise", () => supabase.rpc("os_task_review", { p_task: taskId, p_decision: "revise", p_comment: comment, p_next: null }))) setComment(""); }} data-testid="os-review-revise">Request revision</button>
            <span className={cn("text-xs", muted)}>or pass to</span>
            <div className="w-40"><PersonSelect ariaLabel="Next reviewer" value={next} onChange={setNext} placeholder="Director or manager" /></div>
            <button type="button" className={btn} disabled={!next || !!busy} onClick={async () => { if (await call("escalate", () => supabase.rpc("os_task_review", { p_task: taskId, p_decision: "approve", p_comment: comment || null, p_next: next }))) { setComment(""); setNext(""); } }}>Approve and pass on</button>
          </div>
        </div>
      )}

      {(subs.data ?? []).length > 0 && (
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#66768A]">Submissions</h3>
          <ul className="space-y-3" data-testid="os-submission-history">
            {(subs.data ?? []).map((s) => (
              <li key={s.id} className="rounded-lg border border-[#EEF1F5] p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2"><span className="font-medium">Round {s.round}</span><Badge tone={SUB_TONE[s.status] ?? "neutral"}>{SUB_LABEL[s.status] ?? s.status}</Badge>
                  <span className={cn("text-xs", muted)}>{personLabel(people, s.submitter_person_id)} · {fmtDateTime(s.submitted_at)}</span></div>
                {s.note && <p className="mt-1">{s.note}</p>}
                <ul className="mt-1.5 space-y-1">
                  {itemsBySub(s.id).map((i) => (
                    <li key={i.id} className="flex items-start gap-2">
                      <span className="shrink-0"><Badge>{kindLabel(i.kind)}</Badge></span>
                      {i.url ? <a href={i.url} target="_blank" rel="noopener noreferrer" className={cn(linkCls, "inline-flex min-w-0 items-center gap-1 truncate font-normal")}>{i.file_name ?? i.url}<ExternalLink size={12} aria-hidden="true" /></a> : <p className="whitespace-pre-wrap">{i.text_body}</p>}
                    </li>
                  ))}
                </ul>
                {s.reviewed_at && <p className={cn("mt-1.5 text-xs", s.status === "revision_requested" ? "text-[#865400]" : muted)}>{SUB_LABEL[s.status]} by {personLabel(people, s.reviewer_person_id)} · {fmtDateTime(s.reviewed_at)}{s.review_comment ? `: ${s.review_comment}` : ""}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {(events.data ?? []).length > 0 && (
        <details className="mt-3 text-xs">
          <summary className={cn("cursor-pointer", muted)}>Activity ({events.data!.length})</summary>
          <ul className="mt-1.5 space-y-0.5">
            {events.data!.map((e) => <li key={e.id}>{fmtDateTime(e.at)} · {personLabel(people, e.actor_person_id)} · {e.action.replace("_", " ")}{e.next_person_id ? ` → ${personLabel(people, e.next_person_id)}` : ""}{e.comment && !e.comment.startsWith("auto:") && e.comment !== "manual" ? `: ${e.comment}` : e.comment?.startsWith("auto:") ? " (detected automatically)" : ""}</li>)}
          </ul>
        </details>
      )}
    </section>
  );
}
