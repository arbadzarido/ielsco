"use client";

// What a reviewer can do with an open request: accept, request a revision, answer, escalate, cancel. Used on the task
// page for questions and for submitted assignments. Everything goes through os_task_review_decide.
import { useState } from "react";
import { CheckCircle2, CornerUpRight, MessageSquareText, RotateCcw } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { announceDataChanged } from "@/components/os/data";
import { PersonSelect } from "@/components/os/pickers";
import { ErrorLine, Select, btn, btnDanger, btnGhost, btnPrimary, input, muted } from "@/components/os/ui";
import { SourcePicker } from "./SourcesPanel";
import { reviewError, type Decision, type ReviewRequest, type SourceRef } from "@/lib/os/qc";
import { cn } from "@/lib/utils";

type More = "answer" | "escalate" | "cancel";
const MORE: { key: More; label: string }[] = [{ key: "answer", label: "Only answer" }, { key: "escalate", label: "Escalate" }, { key: "cancel", label: "Cancel review" }];

export function ReviewActions({ taskId, request, onDone }: { taskId: string; request: ReviewRequest; onDone: () => void }) {
  const { supabase, me } = useOsMe();
  const [comment, setComment] = useState("");
  const [more, setMore] = useState<More | null>(null);
  const [to, setTo] = useState("founders");
  const [person, setPerson] = useState("");
  const [both, setBoth] = useState("any");
  const [sources, setSources] = useState<SourceRef[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const everyone = request.review_mode === "all" && request.reviewers.length > 1;
  const inputOnly = everyone || (request.review_mode === "decider" && request.decider_person_id !== me.person.id);

  async function decide(d: Decision, o: { keepOpen?: boolean; reviewers?: string[]; mode?: string } = {}) {
    setErr(null); setBusy(true);
    const { error } = await supabase.rpc("os_task_review_decide", {
      p_task: taskId, p_decision: d, p_comment: comment.trim() || null, p_reviewers: o.reviewers ?? null, p_keep_open: !!o.keepOpen, p_mode: o.mode ?? null, p_sources: sources,
    });
    setBusy(false);
    if (error) return setErr(reviewError(error.message));
    setComment(""); setMore(null); setSources([]); announceDataChanged(); onDone();
  }

  return (
    <div className="mt-4 space-y-2.5 rounded-lg border border-[#C9D5E2] bg-[#F7FAFD] p-3" data-testid="os-review-form">
      <p className="text-sm font-medium">Your review</p>
      {inputOnly && <p className={cn("text-xs", muted)}>{everyone ? "Everyone tagged gives input. The task is done when all of you accept; one revision request sends it back." : "You give input; the named decision-maker decides."}</p>}
      <textarea rows={3} maxLength={5000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Your answer or feedback" aria-label="Your answer or feedback" className={input} data-testid="os-review-comment" />
      <SourcePicker taskId={taskId} value={sources} onChange={setSources} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btnPrimary} disabled={busy} onClick={() => decide("accept")} data-testid="os-review-approve"><CheckCircle2 size={15} aria-hidden="true" />{inputOnly ? "Accept" : "Accept and mark done"}</button>
        <button type="button" className={btn} disabled={busy} onClick={() => decide("revise")} data-testid="os-review-revise"><RotateCcw size={14} aria-hidden="true" />Request revision</button>
        {MORE.map((m) => <button key={m.key} type="button" className={cn(btnGhost, more === m.key && "bg-[#E6ECF2]")} aria-expanded={more === m.key} onClick={() => setMore(more === m.key ? null : m.key)} data-testid={`os-review-${m.key}`}>{m.label}</button>)}
      </div>
      {more === "answer" && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btn} disabled={busy} onClick={() => decide("clarify")} data-testid="os-review-answer-back"><MessageSquareText size={14} aria-hidden="true" />Answer and hand back</button>
          <button type="button" className={btn} disabled={busy} onClick={() => decide("clarify", { keepOpen: true })} data-testid="os-review-answer-open">Answer, keep it in review</button>
        </div>
      )}
      {more === "escalate" && (
        <div className="flex flex-wrap items-center gap-2">
          <Select ariaLabel="Escalate to" value={to} onChange={setTo} options={[{ value: "founders", label: "The founders" }, { value: "person", label: "Someone else" }]} className="w-40" />
          {to === "person" ? <div className="w-48"><PersonSelect ariaLabel="New reviewer" value={person} onChange={setPerson} placeholder="Choose a person" reviewers /></div>
            : <Select ariaLabel="Who decides?" value={both} onChange={setBoth} options={[{ value: "any", label: "Either can decide" }, { value: "all", label: "Both must give input" }]} className="w-48" />}
          <button type="button" className={btn} disabled={busy || (to === "person" && !person)} onClick={() => decide("escalate", { reviewers: to === "person" ? [person] : ["founders"], mode: to === "person" ? "any" : both })} data-testid="os-review-escalate-send"><CornerUpRight size={14} aria-hidden="true" />Escalate</button>
          <span className={cn("w-full text-xs", muted)}>Write above why it needs someone else. The question and the discussion go with it.</span>
        </div>
      )}
      {more === "cancel" && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btnDanger} disabled={busy} onClick={() => decide("cancel")} data-testid="os-review-cancel-send">Cancel this review</button>
          <span className={cn("text-xs", muted)}>Only when the review isn&apos;t needed or isn&apos;t valid. Write the reason above.</span>
        </div>
      )}
      <ErrorLine message={err} />
    </div>
  );
}
