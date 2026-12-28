"use client";

// Goals on a person's profile: what they want to achieve here, in their own words, with progress. Stored in
// os_member_goals (kind "goal"); the database lets the person, their manager, People, managers and founders read and
// write them, and keeps manager feedback to the manager side.
import { useState } from "react";
import { Flag, Plus } from "lucide-react";
import { friendlyError, useQuery } from "./data";
import { useOsMe } from "./OsProvider";
import { Badge, ErrorLine, Field, Section, Select, Sheet, btn, btnGhost, btnPrimary, input, muted } from "./ui";
import { cn } from "@/lib/utils";

type Goal = { id: number; person_id: string; title: string; description: string | null; status: string; progress: number; manager_feedback: string | null };
const STATUS = [{ value: "active", label: "Working on it" }, { value: "achieved", label: "Achieved" }, { value: "partly_achieved", label: "Partly achieved" }, { value: "not_achieved", label: "Not achieved" }, { value: "dropped", label: "Dropped" }];

export function GoalsPanel({ personId, editable, title = "Goals" }: { personId: string; editable: boolean; title?: string }) {
  const { me, supabase } = useOsMe();
  const rows = useQuery<Goal[]>((s) => s.from("os_member_goals").select("id, person_id, title, description, status, progress, manager_feedback").eq("person_id", personId).eq("kind", "goal").order("created_at"), [personId]);
  const [open, setOpen] = useState<Goal | "new" | null>(null);
  const self = personId === me.person.id;
  return (
    <Section title={title} action={editable ? <button type="button" className={btn} onClick={() => setOpen("new")} data-testid="os-goal-add"><Plus size={14} aria-hidden="true" />Add a goal</button> : undefined}>
      <ErrorLine message={rows.error} />
      {!rows.data?.length ? (
        <p className={cn("text-sm", muted)}>{self ? "What do you want to achieve at IELS? Add one to three goals; you can update your progress any time." : "No goals yet."}</p>
      ) : (
        <ul className="divide-y divide-[#EEF1F5] rounded-xl border border-[#E6E9EE] bg-white" data-testid="os-goals-list">
          {rows.data.map((g) => (
            <li key={g.id}>
              <button type="button" disabled={!editable} onClick={() => setOpen(g)} className="flex w-full items-start gap-3 px-3 py-2.5 text-left text-sm enabled:hover:bg-[#F7F8FA]">
                <Flag size={15} className="mt-0.5 shrink-0 text-[#577E90]" aria-hidden="true" />
                <span className="min-w-0 flex-1"><span className="font-medium">{g.title}</span>{g.description && <span className={cn("block text-xs", muted)}>{g.description}</span>}
                  {g.manager_feedback && <span className="block text-xs">Manager: {g.manager_feedback}</span>}</span>
                <span className="text-xs tabular-nums">{g.progress}%</span>
                <Badge tone={g.status === "achieved" ? "green" : g.status === "active" ? "blue" : "neutral"}>{STATUS.find((s) => s.value === g.status)?.label ?? g.status}</Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && <GoalSheet personId={personId} g={open === "new" ? null : open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); rows.reload(); }} supabase={supabase} />}
    </Section>
  );
}

function GoalSheet({ personId, g, onClose, onDone, supabase }: { personId: string; g: Goal | null; onClose: () => void; onDone: () => void; supabase: ReturnType<typeof useOsMe>["supabase"] }) {
  const [f, setF] = useState({ title: g?.title ?? "", description: g?.description ?? "", status: g?.status ?? "active", progress: String(g?.progress ?? 0) });
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    setErr(null);
    const body = { title: f.title.trim(), description: f.description.trim() || null, status: f.status, progress: Math.max(0, Math.min(100, Number(f.progress) || 0)) };
    const { error } = g ? await supabase.from("os_member_goals").update(body).eq("id", g.id) : await supabase.from("os_member_goals").insert({ ...body, person_id: personId, kind: "goal" });
    if (error) setErr(friendlyError(error.message)); else onDone();
  };
  const del = async () => {
    if (!g) return;
    const { error } = await supabase.from("os_member_goals").delete().eq("id", g.id);
    if (error) setErr(friendlyError(error.message)); else onDone();
  };
  return (
    <Sheet open onClose={onClose} title={g ? "Goal" : "New goal"}
      footer={<>{g && <button type="button" className={cn(btnGhost, "mr-auto")} onClick={del}>Remove</button>}<button type="button" className={btn} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} disabled={f.title.trim().length < 3} onClick={save} data-testid="os-goal-save">Save</button></>}>
      <div className="space-y-4">
        <ErrorLine message={err} />
        <Field label="What I want to achieve">{(id) => <input id={id} className={input} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={200} placeholder="Lead a Circle session on my own by March" />}</Field>
        <Field label="How I'll get there (optional)">{(id) => <textarea id={id} rows={3} className={input} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={2000} />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Status">{(id) => <Select id={id} value={f.status} onChange={(v) => setF({ ...f, status: v })} options={STATUS} />}</Field>
          <Field label="Progress (%)">{(id) => <input id={id} type="number" min={0} max={100} className={input} value={f.progress} onChange={(e) => setF({ ...f, progress: e.target.value })} />}</Field>
        </div>
      </div>
    </Sheet>
  );
}
