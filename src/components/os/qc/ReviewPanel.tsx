"use client";

// Review on a task: the open question with its evidence and reviewers, the reviewer's actions, earlier questions, and the
// full history (who completed it and how, every decision, reopening). Reads the same rounds and events as assignments.
import Link from "next/link";
import { useState } from "react";
import { ClipboardCheck, ExternalLink } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { announceDataChanged, useDirectory, useQuery } from "@/components/os/data";
import { Badge, ErrorLine, btn, btnGhost, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { ReviewActions } from "./ReviewActions";
import { EVENT_COLUMNS, REQUEST_COLUMNS, REQUEST_STATUS, eventText, isOverdue, modeLabel, reviewError, reviewerInput, sourceHref, type ReviewEvent, type ReviewRequest, type SourceRef } from "@/lib/os/qc";
import { fmtDateTime, personLabel } from "@/lib/os/meta";
import { kindLabel } from "@/lib/os/submissions";
import { cn } from "@/lib/utils";

type Item = { id: number; submission_id: number; kind: string; url: string | null; file_name: string | null; text_body: string | null };
export interface ReviewTask { id: string; status: string; review_required: boolean; submission_required: boolean }

function Cited({ refs }: { refs: SourceRef[] | null | undefined }) {
  const list = (refs ?? []).filter((x, i, a) => a.findIndex((y) => y.type === x.type && y.id === x.id) === i);
  if (!list.length) return null;
  return <p className={cn("mt-1.5 text-xs", muted)}>Based on {list.map((r, i) => { const h = sourceHref(r); return <span key={`${r.type}${r.id}`}>{i > 0 && ", "}{h ? <Link href={h} className={cn(linkCls, "font-normal")}>{r.id}</Link> : `${r.type} ${r.id}`}</span>; })}</p>;
}
function Evidence({ items }: { items: Item[] }) {
  if (!items.length) return null;
  return (
    <ul className="mt-2 space-y-1">{items.map((i) => (
      <li key={i.id} className="flex items-start gap-2"><span className="shrink-0"><Badge>{kindLabel(i.kind)}</Badge></span>
        {i.url ? <a href={i.url} target="_blank" rel="noopener noreferrer" className={cn(linkCls, "inline-flex min-w-0 items-center gap-1 break-all font-normal")}>{i.file_name ?? i.url}<ExternalLink size={12} className="shrink-0" aria-hidden="true" /></a> : <span className="whitespace-pre-wrap">{i.text_body}</span>}</li>))}
    </ul>
  );
}

export function ReviewPanel({ task, isWorker, onRequest, onChanged }: { task: ReviewTask; isWorker: boolean; onRequest: () => void; onChanged: () => void }) {
  const { supabase, me } = useOsMe();
  const dir = useDirectory();
  const name = (id: string | null) => personLabel(dir?.peopleById ?? new Map(), id, "Company OS");
  const rounds = useQuery<ReviewRequest[]>((s) => s.from("os_task_submissions").select(REQUEST_COLUMNS).eq("task_id", task.id).order("round", { ascending: false }), [task.id, task.status]);
  const ids = (rounds.data ?? []).map((r) => r.id);
  const items = useQuery<Item[]>((s) => s.from("os_task_submission_items").select("id, submission_id, kind, url, file_name, text_body").in("submission_id", ids.length ? ids : [-1]).order("id"), [ids.join()]);
  const events = useQuery<ReviewEvent[]>((s) => s.from("os_task_review_events").select(EVENT_COLUMNS).eq("task_id", task.id).order("id"), [task.id, task.status, ids.join()]);
  const [withdraw, setWithdraw] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const all = rounds.data ?? [], log = events.data ?? [];
  const open = all.find((r) => r.status === "submitted") ?? null;
  const mine = !!open && (isWorker || open.submitter_person_id === me.person.id);
  const canAct = !!open && !mine && (open.reviewers.includes(me.person.id) || me.person.org_role === "founder");
  const closed = ["Done", "Cancelled"].includes(task.status);
  const past = all.filter((r) => r !== open && r.request_kind === "qc");
  const last = [...log].reverse().find((e) => ["completed", "approved"].includes(e.action));
  const evidence = (id: number) => (items.data ?? []).filter((i) => i.submission_id === id);
  const reload = () => { rounds.reload(); items.reload(); events.reload(); onChanged(); };
  async function cancel() {
    setErr(null);
    const { error } = await supabase.rpc("os_task_review_decide", { p_task: task.id, p_decision: "cancel", p_comment: withdraw });
    if (error) return setErr(reviewError(error.message));
    setWithdraw(null); announceDataChanged(); reload();
  }
  if (!rounds.data) return null;

  return (
    <section className={cn(panel, "p-4")} id="review" data-testid="os-review-panel">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold">Review</h2>
        {open ? <Badge tone={isOverdue(open) ? "red" : "violet"}>{isOverdue(open) ? "Review overdue" : "Waiting for review"}</Badge>
          : task.status === "Done" && last ? <Badge tone="green">{last.action === "approved" ? "Accepted after review" : "Done directly"}</Badge>
          : task.review_required && !closed ? <Badge tone="amber">Review required before done</Badge> : null}
      </div>

      {open ? (
        <div className="mt-2 text-sm" data-testid="os-review-open">
          <p className={cn("text-xs", muted)}>{name(open.submitter_person_id)} asked on {fmtDateTime(open.submitted_at)}{open.due_at ? ` · answer due ${fmtDateTime(open.due_at)}` : ""}{open.escalation_level ? " · escalated" : ""}</p>
          {open.question && <p className="mt-2 whitespace-pre-wrap text-base font-medium leading-6" data-testid="os-review-question">{open.question}</p>}
          {open.completed_summary && <p className="mt-2 whitespace-pre-wrap"><span className={muted}>Completed: </span>{open.completed_summary}</p>}
          {open.context && <p className="mt-1 whitespace-pre-wrap"><span className={muted}>Context: </span>{open.context}</p>}
          {open.request_kind === "qc" && <Evidence items={evidence(open.id)} />}
          <Cited refs={open.source_refs} />
          <ul className="mt-3 space-y-1" aria-label="Reviewers" data-testid="os-review-people">
            {reviewerInput(open, log).map((r) => <li key={r.person} className="flex flex-wrap items-center gap-x-2"><span>{name(r.person)}</span>{open.decider_person_id === r.person && <Badge>Decides</Badge>}<span className={cn("text-xs", muted)}>{r.label}{r.comment ? `: ${r.comment}` : ""}</span></li>)}
          </ul>
          {open.reviewers.length > 1 && <p className={cn("mt-1 text-xs", muted)}>{modeLabel(open.review_mode)}.</p>}
          {canAct && <ReviewActions taskId={task.id} request={open} onDone={reload} />}
          {mine && (withdraw === null
            ? <button type="button" className={cn(btnGhost, "mt-2")} onClick={() => setWithdraw("")} data-testid="os-review-withdraw">Withdraw request</button>
            : <div className="mt-3 flex flex-wrap gap-2"><input className={cn(input, "min-w-48 flex-1")} value={withdraw} onChange={(e) => setWithdraw(e.target.value)} placeholder="Why is it no longer needed?" aria-label="Reason for withdrawing" /><button type="button" className={btn} onClick={cancel} disabled={!withdraw.trim()} data-testid="os-review-withdraw-send">Withdraw</button><button type="button" className={btnGhost} onClick={() => setWithdraw(null)}>Keep it</button></div>)}
          <ErrorLine message={err} />
        </div>
      ) : !closed && !task.submission_required && (
        <div className="mt-2 text-sm">
          <p className={muted}>{task.review_required ? "When the work is finished, send it to the reviewer. Only the reviewer can mark it done." : "Finished and sure about it? Set the status to Done. Need feedback, a check or a decision? Ask a specific question."}</p>
          {isWorker && <button type="button" className={cn(btn, "mt-3")} onClick={onRequest} data-testid="os-qc-open"><ClipboardCheck size={15} aria-hidden="true" />Request review</button>}
        </div>
      )}

      {past.length > 0 && (
        <details className="mt-3 text-sm" data-testid="os-review-past">
          <summary className={cn("cursor-pointer text-xs font-medium", muted)}>Earlier questions and answers ({past.length})</summary>
          <ul className="mt-2 divide-y divide-[#F0F2F5]">{past.map((r) => (
            <li key={r.id} className="py-2.5">
              <div className="flex flex-wrap items-center gap-2"><Badge tone={REQUEST_STATUS[r.status]?.tone ?? "neutral"}>{REQUEST_STATUS[r.status]?.label ?? r.status}</Badge><span className={cn("text-xs", muted)}>{name(r.submitter_person_id)} · {fmtDateTime(r.submitted_at)}</span></div>
              <p className="mt-1 whitespace-pre-wrap">{r.question ?? r.completed_summary}</p>
              <Evidence items={evidence(r.id)} />
              {(r.review_comment || r.close_reason) && <p className="mt-1.5 whitespace-pre-wrap"><span className={muted}>{name(r.reviewer_person_id ?? r.submitter_person_id)}: </span>{r.review_comment ?? r.close_reason}</p>}
              <Cited refs={[...(r.source_refs ?? []), ...log.filter((e) => e.submission_id === r.id).flatMap((e) => e.source_refs ?? [])]} />
            </li>))}</ul>
        </details>
      )}
      {log.length > 0 && (
        <details className="mt-2 text-xs" data-testid="os-review-log">
          <summary className={cn("cursor-pointer font-medium", muted)}>History ({log.length})</summary>
          <ul className="mt-1.5 space-y-1">{log.map((e) => <li key={e.id}>{fmtDateTime(e.at)} · {name(e.actor_person_id)} {eventText(e, name)}{e.comment && !e.comment.startsWith("auto:") && e.comment !== "manual" ? `: “${e.comment}”` : ""}</li>)}</ul>
        </details>
      )}
    </section>
  );
}
