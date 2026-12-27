"use client";
import { SUBMISSION_KINDS } from "@/lib/os/submissions";

// Create and edit forms for projects and tasks, shown in a side sheet. The database decides what is allowed
// (os_can_create / os_can_edit_*); a refusal is shown in plain words and nothing is saved.
import { useEffect, useState } from "react";
import { friendlyError, useQuery } from "./data";
import { useOsMe } from "./OsProvider";
import { CompanySelect, DivisionSelect, PersonSelect, useDefaultCompany } from "./pickers";
import { useSubdivisions } from "./subdivisions";
import { ErrorLine, Field, Select, Sheet, btn, btnPrimary, input } from "./ui";
import { PRIORITIES, PROJECT_STATUSES, PROJECT_TYPES, SENSITIVITIES, TASK_STATUSES } from "@/lib/os/meta";
import { EFFORTS, PRIORITY_HINT, WORK_CATEGORIES, findDuplicates, missingForTask, type WorkTask } from "@/lib/os/work-model";
import Link from "next/link";

export interface ProjectRow {
  id: string; company_code: string; division_id: string | null; name: string; project_type: string | null; description: string | null;
  definition_of_done: string | null; success_metric: string | null; owner_person_id: string | null; status: string; priority: string;
  start_date: string | null; due_date: string | null; sensitivity: string; next_action: string | null; created_at: string; updated_at: string;
}
export const PROJECT_COLUMNS = "id, company_code, division_id, name, project_type, description, definition_of_done, success_metric, owner_person_id, status, priority, start_date, due_date, sensitivity, next_action, created_at, updated_at";

export interface TaskRow {
  id: string; project_id: string | null; parent_task_id: string | null; company_code: string; division_id: string | null; title: string;
  description: string | null; definition_of_done: string | null; owner_person_id: string | null; reviewer_person_id: string | null;
  status: string; priority: string; due_date: string | null; blocker: string | null; sensitivity: string; completed_at: string | null;
  created_at: string; updated_at: string; sort_order: number;
}
export const TASK_COLUMNS = "id, project_id, parent_task_id, company_code, division_id, title, description, definition_of_done, owner_person_id, reviewer_person_id, status, priority, due_date, blocker, sensitivity, completed_at, created_at, updated_at, sort_order";

const blank = (v: string) => (v.trim() === "" ? null : v.trim());

export function ProjectSheet({ open, onClose, onSaved, project, defaults }: {
  open: boolean; onClose: () => void; onSaved: (id: string) => void; project?: ProjectRow | null; defaults?: { company_code?: string; division_id?: string };
}) {
  const { supabase, me } = useOsMe();
  const defCompany = useDefaultCompany();
  const [f, setF] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setF({
      company_code: project?.company_code ?? defaults?.company_code ?? defCompany, division_id: project?.division_id ?? defaults?.division_id ?? me.divisions[0]?.division_id ?? "",
      name: project?.name ?? "", project_type: project?.project_type ?? "", description: project?.description ?? "",
      definition_of_done: project?.definition_of_done ?? "", success_metric: project?.success_metric ?? "",
      owner_person_id: project?.owner_person_id ?? me.person.id, status: project?.status ?? "Proposed", priority: project?.priority ?? "P3 Normal",
      start_date: project?.start_date ?? "", due_date: project?.due_date ?? "", sensitivity: project?.sensitivity ?? "Internal", next_action: project?.next_action ?? "",
    });
  }, [open, project, defaults?.company_code, defaults?.division_id, defCompany, me]);
  const set = (k: string) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  async function save() {
    if (!f.name?.trim()) return setErr("Give the project a name.");
    if (f.start_date && f.due_date && f.due_date < f.start_date) return setErr("The deadline is before the start date.");
    setBusy(true); setErr(null);
    const row: Record<string, unknown> = {
      division_id: blank(f.division_id), name: f.name.trim(), project_type: blank(f.project_type), description: blank(f.description),
      definition_of_done: blank(f.definition_of_done), success_metric: blank(f.success_metric), owner_person_id: blank(f.owner_person_id),
      status: f.status, priority: f.priority, start_date: blank(f.start_date), due_date: blank(f.due_date), sensitivity: f.sensitivity, next_action: blank(f.next_action),
    };
    const res = project
      ? await supabase.from("os_projects").update(row).eq("id", project.id).select("id").maybeSingle()
      : await supabase.from("os_projects").insert({ ...row, company_code: f.company_code }).select("id").single();
    setBusy(false);
    if (res.error || !res.data) return setErr(res.error ? friendlyError(res.error.message) : "You don't have permission to change this project.");
    onSaved(res.data.id);
  }

  return (
    <Sheet open={open} onClose={onClose} title={project ? `Edit ${project.id}` : "New project"} wide
      footer={<><button type="button" className={btn} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} onClick={save} disabled={busy} data-testid="os-project-save">{busy ? "Saving…" : "Save project"}</button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">{(id) => <input id={id} className={input} value={f.name ?? ""} onChange={(e) => set("name")(e.target.value)} maxLength={200} data-testid="os-project-name" />}</Field>
        {!project && <Field label="Company">{(id) => <CompanySelect id={id} value={f.company_code ?? ""} onChange={set("company_code")} />}</Field>}
        <Field label="Division">{(id) => <DivisionSelect id={id} value={f.division_id ?? ""} onChange={set("division_id")} />}</Field>
        <Field label="Owner">{(id) => <PersonSelect id={id} value={f.owner_person_id ?? ""} onChange={set("owner_person_id")} divisions={[f.division_id]} />}</Field>
        <Field label="Type">{(id) => <Select id={id} value={f.project_type ?? ""} onChange={set("project_type")} options={PROJECT_TYPES} placeholder="—" />}</Field>
        <Field label="Status">{(id) => <Select id={id} value={f.status ?? ""} onChange={set("status")} options={PROJECT_STATUSES} />}</Field>
        <Field label="Priority">{(id) => <Select id={id} value={f.priority ?? ""} onChange={set("priority")} options={PRIORITIES} />}</Field>
        <Field label="Start date">{(id) => <input id={id} type="date" className={input} value={f.start_date ?? ""} onChange={(e) => set("start_date")(e.target.value)} />}</Field>
        <Field label="Deadline">{(id) => <input id={id} type="date" className={input} value={f.due_date ?? ""} onChange={(e) => set("due_date")(e.target.value)} />}</Field>
        <Field label="Sensitivity" hint="Confidential: your division only. Restricted: founders only.">{(id) => <Select id={id} value={f.sensitivity ?? ""} onChange={set("sensitivity")} options={SENSITIVITIES} />}</Field>
        <Field label="Description" className="sm:col-span-2">{(id) => <textarea id={id} rows={3} className={input} value={f.description ?? ""} onChange={(e) => set("description")(e.target.value)} />}</Field>
        <Field label="Definition of done" className="sm:col-span-2">{(id) => <textarea id={id} rows={2} className={input} value={f.definition_of_done ?? ""} onChange={(e) => set("definition_of_done")(e.target.value)} />}</Field>
        <Field label="Success metric">{(id) => <input id={id} className={input} value={f.success_metric ?? ""} onChange={(e) => set("success_metric")(e.target.value)} />}</Field>
        <Field label="Next action">{(id) => <input id={id} className={input} value={f.next_action ?? ""} onChange={(e) => set("next_action")(e.target.value)} />}</Field>
      </div>
      <div className="mt-4"><ErrorLine message={err} /></div>
    </Sheet>
  );
}

export function TaskSheet({ open, onClose, onSaved, task, defaults, intro }: {
  open: boolean; onClose: () => void; onSaved: (id: string) => void; task?: TaskRow | null;
  defaults?: { project_id?: string; parent_task_id?: string; company_code?: string; division_id?: string; owner_person_id?: string;
    title?: string; purpose?: string; expected_outcome?: string; work_category?: string; effort?: string; due_date?: string; objective_id?: string; responsibility_id?: string };
  /** Shown above the form, e.g. "Proposals go to your manager for approval". */
  intro?: string;
}) {
  const { supabase, me } = useOsMe();
  const defCompany = useDefaultCompany();
  const projects = useQuery<{ id: string; name: string; company_code: string }[]>(
    (s) => s.from("os_projects").select("id, name, company_code").not("status", "in", "(Completed,Cancelled)").order("name"), [open]);
  const [f, setF] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dupOk, setDupOk] = useState(false);
  // The one work model: why, what for, how big, linked to what. Objectives and responsibilities the person can see.
  const objectives = useQuery<{ id: string; title: string; division_id: string | null }[]>(
    (s) => s.from("os_objectives").select("id, title, division_id").in("status", ["Draft", "Active"]).order("id"), [open]);
  const resps = useQuery<{ id: number; title: string; division_id: string }[]>(
    (s) => s.from("os_responsibilities").select("id, title, division_id").eq("status", "approved").order("title"), [open]);
  // Open tasks the person can see, for the duplicate check (title, project, owner, deadline, deliverable).
  const openTasks = useQuery<(WorkTask & { definition_of_done: string | null })[]>(
    (s) => (open && !task ? s.from("os_tasks").select("id, title, status, owner_person_id, due_date, completed_at, project_id, definition_of_done").not("status", "in", "(Done,Cancelled)").limit(1000)
      : Promise.resolve({ data: [], error: null })) as never, [open, task]);
  // Subdivisions of the task's division, when it has any; the task's own tag is read here because lists don't load it.
  const subs = useSubdivisions(open ? f.division_id || null : null);
  const activeSubs = (subs.data ?? []).filter((s) => s.active || String(s.id) === f.subdivision_id);
  useEffect(() => {
    if (!open || !task) return;
    let live = true;
    supabase.from("os_tasks").select("subdivision_id").eq("id", task.id).maybeSingle().then(({ data }) => {
      const id = (data as { subdivision_id: number | null } | null)?.subdivision_id;
      if (live && id != null) setF((x) => ({ ...x, subdivision_id: String(id) }));
    });
    return () => { live = false; };
  }, [open, task, supabase]);
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setF({
      subdivision_id: "", title: task?.title ?? "", project_id: task?.project_id ?? defaults?.project_id ?? "", company_code: task?.company_code ?? defaults?.company_code ?? defCompany,
      division_id: task?.division_id ?? defaults?.division_id ?? "", owner_person_id: task?.owner_person_id ?? defaults?.owner_person_id ?? me.person.id,
      reviewer_person_id: task?.reviewer_person_id ?? "", status: task?.status ?? "Backlog", priority: task?.priority ?? "P3 Normal",
      due_date: task?.due_date ?? "", description: task?.description ?? "", definition_of_done: task?.definition_of_done ?? "",
      blocker: task?.blocker ?? "", sensitivity: task?.sensitivity ?? "Internal",
      submission_required: "", submission_types: "", submission_min_files: "0", drive_link_required: "", evidence_required: "", review_required: "", submission_note: "", kind: "task",
      ...(task ? {} : { title: defaults?.title ?? "", due_date: defaults?.due_date ?? "" }),
      purpose: defaults?.purpose ?? "", expected_outcome: defaults?.expected_outcome ?? "", work_category: defaults?.work_category ?? "", effort: defaults?.effort ?? "",
      objective_id: defaults?.objective_id ?? "", responsibility_id: defaults?.responsibility_id ?? "",
    });
    setDupOk(false);
    // Work-model fields are read separately, so the form keeps working where the columns are not there yet.
    if (task) supabase.from("os_tasks").select("*").eq("id", task.id).maybeSingle()
      .then(({ data }) => { const d = data as Record<string, unknown> | null; if (d && "work_category" in d) setF((x) => ({ ...x, wm_loaded: "1", purpose: String(d.purpose ?? ""), expected_outcome: String(d.expected_outcome ?? ""), work_category: String(d.work_category ?? ""), effort: String(d.effort ?? ""), objective_id: String(d.objective_id ?? ""), responsibility_id: d.responsibility_id == null ? "" : String(d.responsibility_id) })); });
    if (task) supabase.from("os_tasks").select("kind, submission_required, submission_types, submission_min_files, drive_link_required, evidence_required, review_required, submission_note").eq("id", task.id).maybeSingle()
      .then(({ data }) => { const d = data as Record<string, unknown> | null; if (d) setF((x) => ({ ...x, proof_loaded: "1", kind: String(d.kind ?? "task"), submission_required: d.submission_required ? "1" : "", submission_types: ((d.submission_types as string[]) ?? []).join(","), submission_min_files: String(d.submission_min_files ?? 0), drive_link_required: d.drive_link_required ? "1" : "", evidence_required: d.evidence_required ? "1" : "", review_required: d.review_required ? "1" : "", submission_note: String(d.submission_note ?? "") })); });
  }, [open, task, defaults?.project_id, defaults?.company_code, defaults?.division_id, defaults?.owner_person_id, defCompany, me, supabase]);
  const set = (k: string) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const isSub = Boolean(task?.parent_task_id ?? defaults?.parent_task_id);
  const linked = f.objective_id || f.project_id || f.responsibility_id || (isSub ? "parent" : "");
  const missing = !task ? missingForTask({ title: f.title, purpose: f.purpose, link: linked || null, outcome: f.expected_outcome || f.definition_of_done, owner: f.owner_person_id, due: f.due_date, noDeadlineReason: null }) : [];
  const dups = !task && (f.title ?? "").trim().length >= 6 ? findDuplicates({ title: f.title, project_id: f.project_id || null, owner_person_id: f.owner_person_id || null, due_date: f.due_date || null, deliverable: f.definition_of_done || null }, openTasks.data ?? []) : [];

  async function save() {
    if (!f.title?.trim()) return setErr("Give the task a title.");
    if (missing.length) return setErr("Fill in what is still needed (listed below) before saving.");
    if (dups.length && !dupOk) return setErr("This looks like work that already exists. Open it and link to it, or tick “This is different work”.");
    setBusy(true); setErr(null);
    const row: Record<string, unknown> = {
      title: f.title.trim(), owner_person_id: blank(f.owner_person_id), reviewer_person_id: blank(f.reviewer_person_id), status: f.status,
      priority: f.priority, due_date: blank(f.due_date), description: blank(f.description), definition_of_done: blank(f.definition_of_done),
      blocker: blank(f.blocker), sensitivity: f.sensitivity, division_id: blank(f.division_id),
    };
    if (!isSub) row.project_id = blank(f.project_id);
    // Work-model fields: on new tasks always, on existing ones only where they were loaded (the columns exist).
    if (!task || f.wm_loaded) Object.assign(row, {
      purpose: blank(f.purpose ?? ""), expected_outcome: blank(f.expected_outcome ?? ""), work_category: blank(f.work_category ?? ""), effort: blank(f.effort ?? ""),
      objective_id: blank(f.objective_id ?? ""),
    });
    if (!task && f.responsibility_id) row.responsibility_id = Number(f.responsibility_id);
    // Proof of work: sent only when it is on, or when it was on before (so turning it off is saved).
    if (task ? f.proof_loaded : f.submission_required || f.review_required) {
      Object.assign(row, {
        kind: f.kind || "task", submission_required: Boolean(f.submission_required), submission_types: (f.submission_types ?? "").split(",").filter(Boolean),
        submission_min_files: Math.max(0, Math.min(50, Number(f.submission_min_files) || 0)), drive_link_required: Boolean(f.drive_link_required),
        evidence_required: Boolean(f.evidence_required), review_required: Boolean(f.review_required), submission_note: blank(f.submission_note ?? ""),
      });
    }
    // Sent only when the division has subdivisions, so nothing changes for divisions without them.
    if (activeSubs.length) row.subdivision_id = activeSubs.some((s) => String(s.id) === f.subdivision_id) ? Number(f.subdivision_id) : null;
    const res = task
      ? await supabase.from("os_tasks").update(row).eq("id", task.id).select("id").maybeSingle()
      : await supabase.from("os_tasks").insert({ ...row, company_code: f.company_code, parent_task_id: defaults?.parent_task_id ?? null }).select("id").single();
    setBusy(false);
    if (res.error || !res.data) return setErr(res.error ? friendlyError(res.error.message) : "You don't have permission to change this task.");
    onSaved(res.data.id);
  }

  return (
    <Sheet open={open} onClose={onClose} title={task ? `Edit ${task.id}` : isSub ? "New subtask" : "New task"}
      footer={<><button type="button" className={btn} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} onClick={save} disabled={busy} data-testid="os-task-save">{busy ? "Saving…" : "Save task"}</button></>}>
      {intro && <p className="mb-3 rounded-lg bg-[#F3F6F9] px-3 py-2 text-sm text-[#3A4B60]">{intro}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Title" className="sm:col-span-2">{(id) => <input id={id} className={input} value={f.title ?? ""} onChange={(e) => set("title")(e.target.value)} maxLength={300} data-testid="os-task-title" />}</Field>
        {!isSub && <Field label="Project" className="sm:col-span-2" hint="A task in a project takes the project's company and access.">{(id) =>
          <Select id={id} value={f.project_id ?? ""} onChange={set("project_id")} placeholder="No project" options={(projects.data ?? []).map((p) => ({ value: p.id, label: `${p.id} · ${p.name}` }))} />}</Field>}
        {!isSub && !f.project_id && !task && <Field label="Company">{(id) => <CompanySelect id={id} value={f.company_code ?? ""} onChange={set("company_code")} />}</Field>}
        {!isSub && !f.project_id && <Field label="Division">{(id) => <DivisionSelect id={id} value={f.division_id ?? ""} onChange={set("division_id")} />}</Field>}
        {activeSubs.length > 0 && <Field label="Subdivision">{(id) => <Select id={id} value={f.subdivision_id ?? ""} onChange={set("subdivision_id")} placeholder="None" options={activeSubs.map((s) => ({ value: String(s.id), label: s.name }))} />}</Field>}
        {dups.length > 0 && (
          <div className="rounded-lg border border-[#F2D7A6] bg-[#FFF8EB] p-3 text-sm sm:col-span-2" role="status" data-testid="os-task-duplicates">
            <p className="font-medium text-[#7A4B00]">Similar work already exists. Link to it instead of creating a copy?</p>
            <ul className="mt-1.5 space-y-1">{dups.map((d) => <li key={d.task.id}><Link href={`/os/tasks/${d.task.id}`} className="font-medium text-[#2F4157] underline-offset-2 hover:underline" target="_blank">{d.task.id} · {d.task.title}</Link> <span className="text-xs text-[#66768A]">({d.reasons.join(", ")})</span></li>)}</ul>
            <label className="mt-2 flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={dupOk} onChange={(e) => setDupOk(e.target.checked)} data-testid="os-task-not-duplicate" />This is different work</label>
          </div>
        )}
        <fieldset className="grid gap-3 rounded-lg border border-[#E6E9EE] p-3 sm:col-span-2 sm:grid-cols-2" data-testid="os-task-work-model">
          <legend className="px-1 text-xs font-semibold text-[#3A4B60]">Why, what for and how big</legend>
          <Field label="Purpose: why this matters" className="sm:col-span-2">{(id) => <input id={id} className={input} value={f.purpose ?? ""} onChange={(e) => set("purpose")(e.target.value)} maxLength={2000} placeholder="e.g. So GIF applicants get answers within 24 hours" data-testid="os-task-purpose" />}</Field>
          <Field label="Expected outcome" className="sm:col-span-2" hint="What exists when it is done. The definition of done below can hold the details.">{(id) => <input id={id} className={input} value={f.expected_outcome ?? ""} onChange={(e) => set("expected_outcome")(e.target.value)} maxLength={2000} data-testid="os-task-outcome" />}</Field>
          <Field label="Linked objective" hint="Or link a project above, or a recurring responsibility.">{(id) => <Select id={id} value={f.objective_id ?? ""} onChange={set("objective_id")} placeholder="No objective" options={(objectives.data ?? []).map((o) => ({ value: o.id, label: `${o.id} · ${o.title}` }))} />}</Field>
          {!task && <Field label="Recurring responsibility">{(id) => <Select id={id} value={f.responsibility_id ?? ""} onChange={set("responsibility_id")} placeholder="None" options={(resps.data ?? []).map((r) => ({ value: String(r.id), label: r.title }))} />}</Field>}
          <Field label="Category" hint={WORK_CATEGORIES.find((c) => c.value === f.work_category)?.hint ?? "Kept separate from priority."}>{(id) => <Select id={id} value={f.work_category ?? ""} onChange={set("work_category")} placeholder="Choose" options={WORK_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))} />}</Field>
          <Field label="Effort" hint={EFFORTS.find((e) => e.value === f.effort)?.hint ?? "XS under an hour … XL a week or more"}>{(id) => <Select id={id} value={f.effort ?? ""} onChange={set("effort")} placeholder="Choose" options={EFFORTS.map((e) => ({ value: e.value, label: `${e.label} · ${e.hint}` }))} />}</Field>
        </fieldset>
        <Field label="Owner">{(id) => <PersonSelect id={id} value={f.owner_person_id ?? ""} onChange={set("owner_person_id")} divisions={[!isSub && !f.project_id ? f.division_id : null]} staffOnly={!f.project_id} />}</Field>
        <Field label="Reviewer" hint="Founders and managers only.">{(id) => <PersonSelect id={id} value={f.reviewer_person_id ?? ""} onChange={set("reviewer_person_id")} placeholder="None" reviewers />}</Field>
        <Field label="Status">{(id) => <Select id={id} value={f.status ?? ""} onChange={set("status")} options={TASK_STATUSES.filter((x) => x !== "In Review" || task?.status === "In Review")} />}</Field>
        <Field label="Priority" hint={PRIORITY_HINT[f.priority ?? ""]}>{(id) => <Select id={id} value={f.priority ?? ""} onChange={set("priority")} options={PRIORITIES} />}</Field>
        <Field label="Due date">{(id) => <input id={id} type="date" className={input} value={f.due_date ?? ""} onChange={(e) => set("due_date")(e.target.value)} data-testid="os-task-due" />}</Field>
        <Field label="Sensitivity">{(id) => <Select id={id} value={f.sensitivity ?? ""} onChange={set("sensitivity")} options={SENSITIVITIES} />}</Field>
        <Field label="Description" className="sm:col-span-2">{(id) => <textarea id={id} rows={3} className={input} value={f.description ?? ""} onChange={(e) => set("description")(e.target.value)} />}</Field>
        <Field label="Definition of done" className="sm:col-span-2">{(id) => <textarea id={id} rows={2} className={input} value={f.definition_of_done ?? ""} onChange={(e) => set("definition_of_done")(e.target.value)} />}</Field>
        <fieldset className="rounded-lg border border-[#E6E9EE] p-3 sm:col-span-2" data-testid="os-task-proof">
          <legend className="px-1 text-xs font-semibold text-[#3A4B60]">Review and proof of work</legend>
          <label className="mb-2 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={Boolean(f.review_required)} onChange={(e) => set("review_required")(e.target.checked ? "1" : "")} data-testid="os-task-review-required" /><span>Needs review before done<span className="block text-xs text-[#66768A]">Only for work that must be checked, such as legal, financial or public material. The reviewer above accepts it.</span></span></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={Boolean(f.submission_required)} onChange={(e) => set("submission_required")(e.target.checked ? "1" : "")} data-testid="os-task-proof-required" />A submission is required before this task can be completed</label>
          {f.submission_required && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <p className="mb-1 text-xs font-medium text-[#66768A]">Accepted (none ticked = anything)</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                  {SUBMISSION_KINDS.map((k) => { const on = (f.submission_types ?? "").split(",").includes(k.value); return (
                    <label key={k.value} className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="h-4 w-4" checked={on} onChange={(e) => { const cur = (f.submission_types ?? "").split(",").filter(Boolean); set("submission_types")((e.target.checked ? [...cur, k.value] : cur.filter((x) => x !== k.value)).join(",")); }} />{k.label}</label>
                  ); })}
                </div>
              </div>
              <Field label="Files expected (minimum)">{(id) => <input id={id} type="number" min={0} max={50} className={input} value={f.submission_min_files ?? "0"} onChange={(e) => set("submission_min_files")(e.target.value)} />}</Field>
              <Field label="Type">{(id) => <Select id={id} value={f.kind ?? "task"} onChange={set("kind")} options={[{ value: "task", label: "Task" }, { value: "assignment", label: "Assignment (tracked on the board)" }, { value: "report", label: "Report (tracked on the board)" }]} />}</Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={Boolean(f.drive_link_required)} onChange={(e) => set("drive_link_required")(e.target.checked ? "1" : "")} />Google Drive link required</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={Boolean(f.evidence_required)} onChange={(e) => set("evidence_required")(e.target.checked ? "1" : "")} />Supporting evidence required</label>
              <Field label="What to submit, in words" className="sm:col-span-2">{(id) => <input id={id} className={input} value={f.submission_note ?? ""} onChange={(e) => set("submission_note")(e.target.value)} placeholder="e.g. 9 PNG slides and one PDF preview, in the request's Drive folder" />}</Field>
            </div>
          )}
        </fieldset>
        {f.status === "Blocked" && <Field label="What is blocking it?" className="sm:col-span-2">{(id) => <input id={id} className={input} value={f.blocker ?? ""} onChange={(e) => set("blocker")(e.target.value)} />}</Field>}
      </div>
      {!task && missing.length > 0 && <p className="mt-3 text-xs text-[#66768A]" data-testid="os-task-missing">Still needed: {missing.join(", ")}.</p>}
      <div className="mt-4"><ErrorLine message={err} /></div>
    </Sheet>
  );
}
