"use client";

// Request review: a short form with one required field, the question. Reviewers are suggested from the task and the
// reporting line (os_qc_reviewers); evidence is a pasted link or an upload. Sent through os_task_request_review.
import { useEffect, useRef, useState } from "react";
import { Upload, X } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { announceDataChanged, useDirectory, useQuery } from "@/components/os/data";
import { PersonSelect } from "@/components/os/pickers";
import { Badge, ErrorLine, Field, Select, Sheet, btn, btnGhost, btnPrimary, input, muted } from "@/components/os/ui";
import { SourcePicker } from "./SourcesPanel";
import { QUESTION_EXAMPLES, REVIEW_MODES, questionProblem, reviewError, type ReviewMode, type SourceRef } from "@/lib/os/qc";
import { MAX_FILE_BYTES, linkKind, type DraftItem } from "@/lib/os/submissions";
import { personLabel } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Candidate = { person_id: string; name: string; reason: string; suggested: boolean; is_founder: boolean };

export function ReviewRequestSheet({ taskId, title, mandatory, open, onClose, onSent }: {
  taskId: string; title: string; mandatory: boolean; open: boolean; onClose: () => void; onSent: () => void;
}) {
  const { supabase } = useOsMe();
  const dir = useDirectory();
  const cands = useQuery<Candidate[]>((s) => (open ? s.rpc("os_qc_reviewers", { p_task: taskId }) : Promise.resolve({ data: [], error: null })), [taskId, open]);
  const [q, setQ] = useState("");
  const [done, setDone] = useState("");
  const [context, setContext] = useState("");
  const [link, setLink] = useState("");
  const [items, setItems] = useState<DraftItem[]>([]);
  const [people, setPeople] = useState<string[] | null>(null); // null = the suggestion
  const [mode, setMode] = useState<ReviewMode>("any");
  const [decider, setDecider] = useState("");
  const [sources, setSources] = useState<SourceRef[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) setErr(null); }, [open]);

  const list = cands.data ?? [];
  const chosen = people ?? list.filter((c) => c.suggested).map((c) => c.person_id);
  const founders = list.filter((c) => c.is_founder).map((c) => c.person_id);
  const nameOf = (id: string) => list.find((c) => c.person_id === id)?.name ?? personLabel(dir?.peopleById ?? new Map(), id, id);
  const toggle = (id: string, on: boolean) => setPeople(on ? [...new Set([...chosen, id])] : chosen.filter((x) => x !== id));

  async function upload(files: FileList | null) {
    setErr(null);
    for (const f of Array.from(files ?? [])) {
      if (f.size > MAX_FILE_BYTES) { setErr(`${f.name} is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB. Put it in Google Drive and add the link instead.`); continue; }
      setBusy(`Uploading ${f.name}…`);
      const body = new FormData(); body.append("files", f);
      const res = await fetch(`/os/api/tasks/${taskId}/files`, { method: "POST", body }).catch(() => null);
      const json = await res?.json().catch(() => null) as { items?: DraftItem[]; error?: string } | null;
      if (!res?.ok || !json?.items) setErr(json?.error ?? "The upload failed. Try again, or share a Drive link."); else setItems((x) => [...x, ...json.items!]);
    }
    setBusy(null);
    if (file.current) file.current.value = "";
  }
  async function send() {
    const problem = mandatory && !q.trim() ? (done.trim() ? null : "Say what you completed, or ask the reviewer a question.") : questionProblem(q);
    if (problem) return setErr(problem);
    if (!chosen.length) return setErr("Choose who should review this.");
    if (mode === "decider" && chosen.length > 1 && !chosen.includes(decider)) return setErr("Choose who decides.");
    const u = link.trim();
    if (u && !/^https:\/\//.test(u)) return setErr("Paste a link that starts with https://");
    const many = chosen.length > 1;
    setErr(null); setBusy("Sending…");
    const { error } = await supabase.rpc("os_task_request_review", {
      p_task: taskId, p_question: q.trim() || null, p_completed: done.trim() || null, p_context: context.trim() || null, p_reviewers: people ? chosen : null,
      p_mode: many ? mode : "any", p_decider: many && mode === "decider" ? decider : null, p_items: u ? [...items, { kind: linkKind(u), url: u }] : items, p_sources: sources,
    });
    setBusy(null);
    if (error) return setErr(reviewError(error.message));
    setQ(""); setDone(""); setContext(""); setLink(""); setItems([]); setPeople(null); setMode("any"); setDecider(""); setSources([]);
    announceDataChanged(); onSent();
  }

  return (
    <Sheet open={open} onClose={onClose} title="Request review"
      footer={<><button type="button" className={btn} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} onClick={send} disabled={!!busy} data-testid="os-qc-send">{busy ?? "Send request"}</button></>}>
      <div className="space-y-4" data-testid="os-qc-form">
        <p className="rounded-lg bg-[#F3F6F9] px-3 py-2 text-sm text-[#3A4B60]">{mandatory
          ? <>“{title}” needs a review before it is done. The reviewer accepts it or sends it back.</>
          : <>Sure that “{title}” is complete? Set it to Done; nobody has to approve it. Ask for a review when you need feedback, a check or a decision.</>}</p>
        <Field label="Question for the reviewer" hint={mandatory ? "What should they check or decide? You can leave this empty if you say what you completed." : "What should they check or decide?"}>{(id) =>
          <textarea id={id} rows={3} maxLength={2000} className={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={QUESTION_EXAMPLES[0]} data-testid="os-qc-question" />}</Field>
        {!q.trim() && (
          <ul className="-mt-2 space-y-0.5" aria-label="Example questions">{QUESTION_EXAMPLES.slice(1).map((x) =>
            <li key={x}><button type="button" onClick={() => setQ(x)} className="rounded px-1 py-1 text-left text-xs text-[#4B6C7E] underline-offset-2 hover:underline">{x}</button></li>)}</ul>
        )}
        <Field label="What have you completed?">{(id) => <textarea id={id} rows={2} maxLength={3000} className={input} value={done} onChange={(e) => setDone(e.target.value)} placeholder="One or two sentences" data-testid="os-qc-completed" />}</Field>
        <div>
          <Field label="Deliverable or evidence">{(id) => <input id={id} type="url" className={input} value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste a Google Doc, Drive or other link" data-testid="os-qc-link" />}</Field>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input ref={file} type="file" multiple className="sr-only" id={`qc-up-${taskId}`} onChange={(e) => upload(e.target.files)} />
            <label htmlFor={`qc-up-${taskId}`} className={cn(btn, "cursor-pointer")}><Upload size={14} aria-hidden="true" />Upload a file</label>
            {/^https:\/\/\S+/.test(link.trim()) && <button type="button" className={btnGhost} onClick={() => { setItems((x) => [...x, { kind: linkKind(link.trim()), url: link.trim() }]); setLink(""); }}>Add another link</button>}
          </div>
          {items.length > 0 && <ul className="mt-2 space-y-1 text-sm">{items.map((d, i) => (
            <li key={i} className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate">{d.file_name ?? d.url}</span><button type="button" className={btnGhost} aria-label={`Remove ${d.file_name ?? d.url}`} onClick={() => setItems((x) => x.filter((_, j) => j !== i))}><X size={14} aria-hidden="true" /></button></li>))}</ul>}
        </div>
        <fieldset data-testid="os-qc-reviewers">
          <legend className="mb-1.5 text-xs font-medium text-[#3A4B60]">Who should review it?</legend>
          <ul className="space-y-1.5 text-sm">
            {list.map((c) => (
              <li key={c.person_id}><label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={chosen.includes(c.person_id)} onChange={(e) => toggle(c.person_id, e.target.checked)} />
                <span>{c.name} <span className={cn("text-xs", muted)}>{c.reason}</span>{c.suggested && <span className="ml-1.5"><Badge>Suggested</Badge></span>}</span></label></li>
            ))}
            {chosen.filter((id) => !list.some((c) => c.person_id === id)).map((id) => (
              <li key={id}><label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked onChange={() => toggle(id, false)} />{nameOf(id)}</label></li>
            ))}
          </ul>
          {cands.loading && <p className={cn("text-xs", muted)}>Finding the right reviewer…</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {founders.length > 1 && !founders.every((f) => chosen.includes(f)) && <button type="button" className={btn} onClick={() => setPeople(founders)} data-testid="os-qc-founders">Ask both founders</button>}
            <div className="w-56"><PersonSelect ariaLabel="Someone else" value="" onChange={(v) => { if (v) toggle(v, true); }} placeholder="Someone else" reviewers /></div>
          </div>
          {chosen.length > 1 && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Select ariaLabel="How is it decided?" value={mode} onChange={(v) => setMode(v as ReviewMode)} options={REVIEW_MODES} />
              {mode === "decider" && <Select ariaLabel="Who decides?" value={decider} onChange={setDecider} placeholder="Who decides?" options={chosen.map((id) => ({ value: id, label: nameOf(id) }))} />}
            </div>
          )}
        </fieldset>
        <SourcePicker taskId={taskId} value={sources} onChange={setSources} />
        <details className="text-sm"><summary className={cn("cursor-pointer text-xs font-medium", muted)}>Add context (optional)</summary>
          <textarea rows={2} maxLength={3000} className={cn(input, "mt-2")} value={context} onChange={(e) => setContext(e.target.value)} placeholder="Blockers, assumptions or decisions the reviewer should know" aria-label="Context" /></details>
        <ErrorLine message={err} />
      </div>
    </Sheet>
  );
}
