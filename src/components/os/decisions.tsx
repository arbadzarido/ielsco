"use client";

// Decision Center (/os/decisions). One list of every open company and programme decision, decisions found in tasks
// and finance records that have no record yet, and the decision memory. A decision page shows its context, the
// options as a multiple choice with the recommendation marked, what each option changes across the OS (with today's
// values beside the new ones), and the answer step. The database function os_decision_decide decides who may answer,
// refuses financial changes without explicit confirmation, and applies every change in one transaction.
import Link from "next/link";
import { useMemo, useState } from "react";
import { useOsMe } from "@/components/os/OsProvider";
import { useDirectory, useQuery, friendlyError } from "@/components/os/data";
import { Empty, ErrorLine, Field, KeyValue, Loading, PageTitle, Section, Select, Sheet, Tabs, btn, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { ToneBadge } from "@/components/os/programme";
import { fmtDate, fmtDateTime, personLabel, type Tone } from "@/lib/os/meta";
import {
  DUE_LABEL, MEMORY_STATUSES, MODULE_LABEL, NO_FILTERS, OPEN_STATUSES, changesRecords, describeImpact, dueBucket, filterInbox, impactsFor, kindOf,
  needsConfirmation, noteRequired, optionsFor, rankInbox, showValue, statusLabel, type DecisionOption, type Filters, type Impact, type InboxRow,
} from "@/lib/os/decisions";
import { cn } from "@/lib/utils";

const STATUS_TONE: Record<string, Tone> = {
  Pending: "amber", Proposed: "amber", "Under Review": "blue", Approved: "teal", Implemented: "green", Rejected: "neutral", Superseded: "neutral",
};
const PRIORITY_TONE: Record<string, Tone> = { "P1 Critical": "red", "P2 High": "amber", "P3 Normal": "neutral", "P4 Low": "neutral" };
const KIND_LABEL: Record<string, string> = { approve: "Approve", alternative: "Alternative", analysis: "More analysis", reject: "Reject" };
const SOURCE_LABEL: Record<string, string> = {
  task: "Task", programme_decision: "Programme register", document: "Document", budget: "Budget", plan_item: "Finance plan", product: "Product price",
  request: "Request", meeting: "Meeting", manual: "Recorded here",
};

export type DecisionRow = {
  id: string; company_code: string; division_id: string | null; project_id: string | null; decision: string; rationale: string | null; changes: string | null;
  decided_by: string | null; decided_on: string | null; status: string; source_link: string | null; sensitivity: string; created_at: string; created_by: string | null;
  title: string | null; question: string | null; background: string | null; why_needed: string | null; implications: string | null; discussion: string | null;
  options: DecisionOption[]; recommended_option: string | null; recommendation: string | null; priority: string | null; due_date: string | null;
  owner_person_id: string | null; proposed_by: string | null; approver: string; source_kind: string | null; source_ref: string | null; final_option: string | null;
  decided_at: string | null; effective_on: string | null; implementation_status: string; supersedes_id: string | null; superseded_by_id: string | null; announcement: string | null;
};
type EventRow = { id: number; action: string; option_key: string | null; note: string | null; status_from: string | null; status_to: string | null; payload: Record<string, unknown> | null; person_id: string | null; at: string };
type Candidate = { source_kind: string; source_ref: string; title: string; detail: string; owner_person_id: string | null; division_id: string | null; project_id: string | null; due_date: string | null; priority: string | null; href: string; reason: string };
type ProjectLite = { id: string; name: string };

const sourceHref = (kind: string | null, ref: string | null, link: string | null) =>
  kind === "task" && ref ? `/os/tasks/${ref}` : link && link.startsWith("/") ? link : link && /^https:\/\//.test(link) ? link : null;

// ── List ───────────────────────────────────────────────────────────────────────────────────────────────────────────

export function DecisionCenter({ tab }: { tab: string }) {
  const { me } = useOsMe();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const leader = me.person.org_role === "founder" || me.person.org_role === "manager" || me.divisions.some((d) => d.is_manager);
  const inbox = useQuery<InboxRow[]>((s) => s.from("os_decision_inbox").select("*"), []);
  const candidates = useQuery<Candidate[]>((s) => leader ? s.rpc("os_decision_candidates") : Promise.resolve({ data: [], error: null }), [leader]);
  const projects = useQuery<ProjectLite[]>((s) => s.from("os_projects").select("id, name").order("name"), []);
  const projectName = useMemo(() => new Map((projects.data ?? []).map((p) => [p.id, p.name])), [projects.data]);
  const [f, setF] = useState<Filters>(NO_FILTERS);
  const set = (k: keyof Filters) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const rows = useMemo(() => filterInbox(inbox.data ?? [], f).sort((a, b) => rankInbox(a, b)), [inbox.data, f]);
  const [creating, setCreating] = useState(false);

  const owners = [...new Set((inbox.data ?? []).map((r) => r.owner_person_id).filter(Boolean) as string[])];
  const projectIds = [...new Set((inbox.data ?? []).map((r) => r.project_id).filter(Boolean) as string[])];
  const overdue = (inbox.data ?? []).filter((r) => dueBucket(r.due_date) === "overdue").length;

  return (
    <div data-testid="os-decisions">
      <PageTitle title="Decision Center"
        description="Every open company decision in one place. Choose an option and the OS updates the records it changes, tells the people affected, and keeps the decision and its reasons in the decision memory."
        actions={leader ? <button type="button" className={btnPrimary} onClick={() => setCreating(true)}>Record a decision</button> : undefined} />
      <Tabs label="Decision Center" current={tab} hrefFor={(k) => `/os/decisions?tab=${k}`} tabs={[
        { key: "open", label: "Open decisions", count: inbox.data?.length },
        ...(leader ? [{ key: "found", label: "Found in tasks and finance", count: candidates.data?.length }] : []),
        { key: "memory", label: "Decision memory" },
      ]} />

      {tab === "open" && (
        <>
          <p className={cn("mb-3 text-sm", muted)}>{(inbox.data ?? []).length} open{overdue ? `, ${overdue} past their deadline` : ""}. Programme decisions (GIF, Step Up) open in their own register, which updates the programme facts.</p>
          <div className="mb-4 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <input aria-label="Search decisions" className={input} placeholder="Search" value={f.q} onChange={(e) => set("q")(e.target.value)} />
            <Select ariaLabel="Department" value={f.division} onChange={set("division")} placeholder="All departments" options={(dir?.divisions ?? []).map((d) => ({ value: d.id, label: d.name }))} />
            <Select ariaLabel="Project" value={f.project} onChange={set("project")} placeholder="All projects" options={projectIds.map((id) => ({ value: id, label: projectName.get(id) ?? id }))} />
            <Select ariaLabel="Priority" value={f.priority} onChange={set("priority")} placeholder="Any priority" options={["P1 Critical", "P2 High", "P3 Normal", "P4 Low"]} />
            <Select ariaLabel="Responsible person" value={f.owner} onChange={set("owner")} placeholder="Anyone responsible" options={owners.map((id) => ({ value: id, label: personLabel(people, id) }))} />
            <Select ariaLabel="Deadline" value={f.due} onChange={set("due")} placeholder="Any deadline" options={(["overdue", "week", "month", "later", "none"] as const).map((k) => ({ value: k, label: DUE_LABEL[k] }))} />
            <Select ariaLabel="Status" value={f.status} onChange={set("status")} placeholder="Pending and under review" options={[...OPEN_STATUSES]} />
            <Select ariaLabel="Company" value={f.company} onChange={set("company")} placeholder="All companies" options={[{ value: "HQ", label: "HQ (both)" }, { value: "IEL", label: "IELSco" }, { value: "ELC", label: "Elco" }]} />
            <Select ariaLabel="Register" value={f.kind} onChange={set("kind")} placeholder="All registers" options={[{ value: "company", label: "Company decisions" }, { value: "programme", label: "Programme decisions" }]} />
            {JSON.stringify(f) !== JSON.stringify(NO_FILTERS) && <button type="button" className={btn} onClick={() => setF(NO_FILTERS)}>Clear filters</button>}
          </div>
          <ErrorLine message={inbox.error} />
          {inbox.loading && !inbox.data ? <Loading /> : rows.length === 0 ? <Empty title="No open decisions match" body="Change the filters, or record a decision." /> : (
            <ul className="space-y-2" data-testid="os-decision-list">
              {rows.map((r) => {
                const due = dueBucket(r.due_date);
                return (
                  <li key={`${r.kind}:${r.ref}`}>
                    <Link href={r.href} className={cn(panel, "block p-3 hover:bg-[#FAFBFC]")}>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="min-w-0 font-medium text-[#1F2D3D]">{r.title}</p>
                        <span className="flex shrink-0 flex-wrap gap-1">
                          <ToneBadge tone={PRIORITY_TONE[r.priority]}>{r.priority}</ToneBadge>
                          <ToneBadge tone={STATUS_TONE[r.status]}>{r.status}</ToneBadge>
                          {r.structured && r.recommended_option && <ToneBadge tone="blue">Recommendation {r.recommended_option}</ToneBadge>}
                        </span>
                      </div>
                      {r.question && r.question !== r.title && <p className={cn("mt-1 line-clamp-2 text-sm", muted)}>{r.question}</p>}
                      <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#66768A]">
                        <span>{r.ref}</span>
                        <span>{r.kind === "programme" ? "Programme register" : SOURCE_LABEL[r.source_kind ?? ""] ?? "Company decision"}{r.source_ref && r.source_ref !== r.ref ? ` · ${r.source_ref}` : ""}</span>
                        {r.division_id && <span>{dir?.divisionById.get(r.division_id)?.name ?? r.division_id}</span>}
                        {r.project_id && <span>{projectName.get(r.project_id) ?? r.project_id}</span>}
                        <span>Responsible: {personLabel(people, r.owner_person_id, "not named")}</span>
                        {r.due_date && <span className={cn(due === "overdue" && "font-medium text-[#A12D2F]")}>Deadline {fmtDate(r.due_date)}{due === "overdue" ? " (overdue)" : ""}</span>}
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {tab === "found" && leader && <Candidates rows={candidates.data ?? []} loading={candidates.loading} error={candidates.error} onCaptured={() => { candidates.reload(); inbox.reload(); }} />}
      {tab === "memory" && <Memory projectName={projectName} />}
      {creating && <RecordSheet onClose={() => setCreating(false)} projects={projects.data ?? []} />}
    </div>
  );
}

function Candidates({ rows, loading, error, onCaptured }: { rows: Candidate[]; loading: boolean; error: string | null; onCaptured: () => void }) {
  const { supabase } = useOsMe();
  const people = useDirectory()?.peopleById ?? new Map();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  async function capture(c: Candidate) {
    setBusy(c.source_ref); setErr(null);
    const r = await supabase.rpc("os_decision_capture", { p_kind: c.source_kind, p_ref: c.source_ref });
    setBusy(null);
    if (r.error) return setErr(friendlyError(r.error.message));
    onCaptured();
    window.location.assign(`/os/decisions/${r.data}`);
  }
  return (
    <>
      <p className={cn("mb-3 text-sm", muted)}>Open tasks that ask for a decision or are blocked waiting for one, budgets waiting for approval and prices that are only proposed. None of them has a decision record yet. Capturing one creates the record once; approving it later closes the task.</p>
      <ErrorLine message={error || err} />
      {loading && !rows.length ? <Loading /> : rows.length === 0 ? <Empty title="Nothing found" body="Every decision the OS can see already has a record." /> : (
        <ul className="space-y-2">
          {rows.map((c) => (
            <li key={`${c.source_kind}:${c.source_ref}`} className={cn(panel, "flex flex-wrap items-start justify-between gap-3 p-3")}>
              <div className="min-w-0">
                <p className="font-medium">{c.title}</p>
                <p className={cn("mt-0.5 text-xs", muted)}>{SOURCE_LABEL[c.source_kind] ?? c.source_kind} {c.source_ref} · {c.reason} · Responsible: {personLabel(people, c.owner_person_id, "not named")}{c.due_date ? ` · Due ${fmtDate(c.due_date)}` : ""}</p>
                {c.detail && <p className={cn("mt-1 line-clamp-2 text-sm", muted)}>{c.detail}</p>}
              </div>
              <span className="flex shrink-0 gap-2">
                <Link href={c.href} className={btn}>Open source</Link>
                <button type="button" className={btnPrimary} disabled={busy === c.source_ref} onClick={() => capture(c)}>{busy === c.source_ref ? "Capturing…" : "Capture as decision"}</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Memory({ projectName }: { projectName: Map<string, string> }) {
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [division, setDivision] = useState("");
  const list = useQuery<DecisionRow[]>((s) => {
    let x = s.from("os_decisions").select("*").in("status", status ? [status] : [...MEMORY_STATUSES]).order("decided_on", { ascending: false, nullsFirst: false }).order("id", { ascending: false }).limit(300);
    if (division) x = x.eq("division_id", division);
    if (q.trim()) x = x.or(`decision.ilike.%${q.trim().replace(/[%,()]/g, " ")}%,title.ilike.%${q.trim().replace(/[%,()]/g, " ")}%,id.ilike.%${q.trim().replace(/[%,()]/g, " ")}%`);
    return x;
  }, [q, status, division]);
  return (
    <>
      <p className={cn("mb-3 text-sm", muted)}>What the company decided, why, when and by whom. A changed decision is never overwritten: the new decision supersedes it and both stay here.</p>
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <input aria-label="Search the decision memory" className={input} placeholder="Search decisions" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select ariaLabel="Status" value={status} onChange={setStatus} placeholder="All decided" options={[...MEMORY_STATUSES]} />
        <Select ariaLabel="Department" value={division} onChange={setDivision} placeholder="All departments" options={(dir?.divisions ?? []).map((d) => ({ value: d.id, label: d.name }))} />
      </div>
      <ErrorLine message={list.error} />
      {list.loading && !list.data ? <Loading /> : !(list.data ?? []).length ? <Empty title="No decisions match" /> : (
        <ul className="space-y-2" data-testid="os-decision-memory">
          {(list.data ?? []).map((d) => (
            <li key={d.id}>
              <Link href={`/os/decisions/${d.id}`} className={cn(panel, "block p-3 hover:bg-[#FAFBFC]")}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 font-medium">{d.title ?? d.decision.slice(0, 160)}</p>
                  <ToneBadge tone={STATUS_TONE[d.status]}>{statusLabel(d.status)}</ToneBadge>
                </div>
                {d.title && <p className={cn("mt-1 line-clamp-2 text-sm", muted)}>{d.decision}</p>}
                <p className="mt-1.5 flex flex-wrap gap-x-3 text-xs text-[#66768A]">
                  <span>{d.id}</span>
                  {d.decided_on && <span>Decided {fmtDate(d.decided_on)}{d.decided_by ? ` by ${personLabel(people, d.decided_by)}` : ""}</span>}
                  {d.project_id && <span>{projectName.get(d.project_id) ?? d.project_id}</span>}
                  {d.superseded_by_id && <span>Replaced by {d.superseded_by_id}</span>}
                  {d.supersedes_id && <span>Replaces {d.supersedes_id}</span>}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// ── Recording a decision ───────────────────────────────────────────────────────────────────────────────────────────

const BLANK_OPTIONS: DecisionOption[] = [
  { key: "A", kind: "approve", label: "" }, { key: "B", kind: "alternative", label: "" },
  { key: "C", kind: "analysis", label: "Request further analysis" }, { key: "D", kind: "reject", label: "Reject the proposal" },
];

function RecordSheet({ onClose, projects }: { onClose: () => void; projects: ProjectLite[] }) {
  const { supabase, me } = useOsMe();
  const dir = useDirectory();
  const [v, setV] = useState({ title: "", question: "", background: "", why_needed: "", implications: "", company_code: "HQ", division_id: "", project_id: "",
    priority: "P2 High", due_date: "", owner_person_id: me.person.id, recommended_option: "A", recommendation: "", approver: "founders" });
  const [opts, setOpts] = useState<DecisionOption[]>(BLANK_OPTIONS);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const up = (k: keyof typeof v) => (x: string) => setV((s) => ({ ...s, [k]: x }));
  const setOpt = (i: number, k: keyof DecisionOption, x: string) => setOpts((o) => o.map((y, j) => (j === i ? { ...y, [k]: x } : y)));
  async function save() {
    setBusy(true); setErr(null);
    const options = opts.filter((o) => o.label.trim()).map((o) => ({ ...o, label: o.label.trim() }));
    const payload = { ...v, title: v.title.trim(), decision: v.title.trim(), options, division_id: v.division_id || null, project_id: v.project_id || null, due_date: v.due_date || null, source_kind: "manual" };
    const r = await supabase.rpc("os_decision_save", { p_id: null, p: payload });
    setBusy(false);
    if (r.error) return setErr(friendlyError(r.error.message));
    window.location.assign(`/os/decisions/${r.data}`);
  }
  return (
    <Sheet open onClose={onClose} title="Record a decision" wide footer={<>
      <button type="button" className={btn} onClick={onClose}>Cancel</button>
      <button type="button" className={btnPrimary} disabled={busy || v.title.trim().length < 3 || !opts.some((o) => o.label.trim())} onClick={save}>{busy ? "Saving…" : "Save as pending"}</button>
    </>}>
      <div className="space-y-3">
        <ErrorLine message={err} />
        <p className={cn("text-sm", muted)}>Write options from the actual proposal and company data. What each option changes in the OS is mapped on the decision page after saving.</p>
        <Field label="Decision title">{(id) => <input id={id} className={input} value={v.title} onChange={(e) => up("title")(e.target.value)} />}</Field>
        <Field label="The question">{(id) => <textarea id={id} rows={2} className={input} value={v.question} onChange={(e) => up("question")(e.target.value)} />}</Field>
        <Field label="Background and context">{(id) => <textarea id={id} rows={3} className={input} value={v.background} onChange={(e) => up("background")(e.target.value)} />}</Field>
        <Field label="Why it is needed now">{(id) => <textarea id={id} rows={2} className={input} value={v.why_needed} onChange={(e) => up("why_needed")(e.target.value)} />}</Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Company">{(id) => <Select id={id} value={v.company_code} onChange={up("company_code")} options={[{ value: "HQ", label: "HQ (both)" }, { value: "IEL", label: "IELSco" }, { value: "ELC", label: "Elco" }]} />}</Field>
          <Field label="Department">{(id) => <Select id={id} value={v.division_id} onChange={up("division_id")} placeholder="Company-wide" options={(dir?.divisions ?? []).map((d) => ({ value: d.id, label: d.name }))} />}</Field>
          <Field label="Project">{(id) => <Select id={id} value={v.project_id} onChange={up("project_id")} placeholder="None" options={projects.map((p) => ({ value: p.id, label: p.name }))} />}</Field>
          <Field label="Priority">{(id) => <Select id={id} value={v.priority} onChange={up("priority")} options={["P1 Critical", "P2 High", "P3 Normal", "P4 Low"]} />}</Field>
          <Field label="Deadline">{(id) => <input id={id} type="date" className={input} value={v.due_date} onChange={(e) => up("due_date")(e.target.value)} />}</Field>
          <Field label="Responsible person">{(id) => <Select id={id} value={v.owner_person_id} onChange={up("owner_person_id")} options={(dir?.people ?? []).filter((p) => p.status === "active").map((p) => ({ value: p.id, label: p.full_name }))} />}</Field>
          {me.person.org_role === "founder" && <Field label="Who approves">{(id) => <Select id={id} value={v.approver} onChange={up("approver")} options={[{ value: "founders", label: "Founders" }, { value: "division_lead", label: "Founders or the department manager" }]} />}</Field>}
        </div>
        <Section title="Options">
          <div className="space-y-2">
            {opts.map((o, i) => (
              <div key={o.key} className={cn(panel, "grid gap-2 p-2 sm:grid-cols-[3rem_9rem_1fr]")}>
                <span className="pt-2 text-sm font-semibold">{o.key}.</span>
                <Select ariaLabel={`Option ${o.key} type`} value={o.kind ?? "approve"} onChange={(x) => setOpt(i, "kind", x)} options={Object.entries(KIND_LABEL).map(([value, label]) => ({ value, label }))} />
                <input aria-label={`Option ${o.key}`} className={input} placeholder="What this option decides" value={o.label} onChange={(e) => setOpt(i, "label", e.target.value)} />
                {changesRecords(o) && <>
                  <span />
                  <input aria-label={`Option ${o.key} financial implications`} className={cn(input, "sm:col-span-2")} placeholder="Financial implications" value={o.financial ?? ""} onChange={(e) => setOpt(i, "financial", e.target.value)} />
                  <span />
                  <input aria-label={`Option ${o.key} operational implications`} className={cn(input, "sm:col-span-2")} placeholder="Operational implications" value={o.operational ?? ""} onChange={(e) => setOpt(i, "operational", e.target.value)} />
                </>}
              </div>
            ))}
          </div>
        </Section>
        <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
          <Field label="Recommended">{(id) => <Select id={id} value={v.recommended_option} onChange={up("recommended_option")} options={opts.filter((o) => o.label.trim()).map((o) => o.key)} />}</Field>
          <Field label="Why it is recommended">{(id) => <textarea id={id} rows={2} className={input} value={v.recommendation} onChange={(e) => up("recommendation")(e.target.value)} />}</Field>
        </div>
      </div>
    </Sheet>
  );
}

// ── One decision ───────────────────────────────────────────────────────────────────────────────────────────────────

export function DecisionPage({ id }: { id: string }) {
  const { supabase } = useOsMe();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const dec = useQuery<DecisionRow | null>((s) => s.from("os_decisions").select("*").eq("id", id).maybeSingle(), [id]);
  const events = useQuery<EventRow[]>((s) => s.from("os_decision_events").select("*").eq("decision_id", id).order("at", { ascending: false }), [id]);
  const rights = useQuery<{ decide: boolean; prepare: boolean }>(async (s) => {
    const [a, b] = await Promise.all([s.rpc("os_decision_can_decide", { p_id: id }), s.rpc("os_decision_can_prepare", { p_id: id })]);
    return { data: { decide: a.data === true, prepare: b.data === true }, error: a.error ?? b.error };
  }, [id]);
  const d = dec.data;
  const options = useMemo(() => (d ? optionsFor(d.options, d.decision) : []), [d]);
  const open = !!d && ["Proposed", "Under Review"].includes(d.status);
  const [choice, setChoice] = useState<string>("");
  const selected = choice || (open ? d?.recommended_option ?? "" : d?.final_option ?? "");
  const stored = useQuery<(Impact & { status: string; previous_value: unknown; applied_value: unknown; task_id: string | null; result_note: string | null })[]>(
    (s) => s.from("os_decision_impacts").select("*").eq("decision_id", id).order("sort").order("id"), [id, d?.status]);
  const [note, setNote] = useState("");
  const [effective, setEffective] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [revising, setRevising] = useState(false);

  if (dec.loading && !d) return <Loading />;
  if (!d) return <Empty title="Decision not found" body="It doesn't exist, or you don't have access to it." action={<Link href="/os/decisions" className={btn}>Back to the Decision Center</Link>} />;

  const opt = options.find((o) => o.key === selected);
  const need = noteRequired(opt, d.recommended_option);
  const source = sourceHref(d.source_kind, d.source_ref, d.source_link);

  return (
    <div className="max-w-5xl" data-testid="os-decision">
      <PageTitle title={d.title ?? d.decision.slice(0, 200)} crumbs={[{ href: "/os/decisions", label: "Decision Center" }, { href: `/os/decisions?tab=${open ? "open" : "memory"}`, label: open ? "Open decisions" : "Decision memory" }]}
        description={<span className="flex flex-wrap items-center gap-2">
          <span>{d.id}</span><ToneBadge tone={STATUS_TONE[d.status]}>{statusLabel(d.status)}</ToneBadge>
          {d.priority && <ToneBadge tone={PRIORITY_TONE[d.priority]}>{d.priority}</ToneBadge>}
          {d.due_date && open && <span>Deadline {fmtDate(d.due_date)}</span>}
          <span>Responsible {personLabel(people, d.owner_person_id, "not named")}</span>
          <span>Approves: {d.approver === "founders" ? "founders" : "founders or the department manager"}</span>
        </span>} />

      {!open && (
        <div className={cn("mb-6 rounded-xl border p-3 text-sm", d.status === "Rejected" || d.status === "Superseded" ? "border-[#E1E5EB] bg-[#F7F8FA]" : "border-[#BFE3CC] bg-[#F3FAF5]")}>
          <p className="font-semibold">{statusLabel(d.status)}{d.decided_at ? ` on ${fmtDateTime(d.decided_at)}` : d.decided_on ? ` on ${fmtDate(d.decided_on)}` : ""}{d.decided_by ? ` by ${personLabel(people, d.decided_by)}` : ""}</p>
          <p className="mt-1">{d.decision}</p>
          {d.rationale && <p className={cn("mt-1", muted)}>Why: {d.rationale}</p>}
          {d.effective_on && <p className={cn("mt-1", muted)}>Takes effect {fmtDate(d.effective_on)}. Implementation: {d.implementation_status.replace("_", " ")}.</p>}
          {d.superseded_by_id && <p className="mt-1">Replaced by <Link className={linkCls} href={`/os/decisions/${d.superseded_by_id}`}>{d.superseded_by_id}</Link>.</p>}
          {d.supersedes_id && <p className="mt-1">Replaces <Link className={linkCls} href={`/os/decisions/${d.supersedes_id}`}>{d.supersedes_id}</Link>.</p>}
          {rights.data?.decide && ["Approved", "Implemented", "Rejected"].includes(d.status) && d.source_kind !== "programme_decision" && (
            <button type="button" className={cn(btn, "mt-2")} onClick={() => setRevising(true)}>Revise this decision</button>
          )}
        </div>
      )}

      <div className="space-y-6">
        <Section title="Context">
          <div className={cn(panel, "p-3")}>
            <KeyValue items={[
              { label: "The question", value: d.question }, { label: "Background", value: d.background }, { label: "Why it is needed", value: d.why_needed },
              { label: "Implications", value: d.implications }, { label: "Relevant discussion", value: d.discussion },
              { label: "Proposed by", value: d.proposed_by ? personLabel(people, d.proposed_by) : null },
              { label: "Source", value: d.source_kind ? <span>{SOURCE_LABEL[d.source_kind] ?? d.source_kind}{d.source_ref ? ` ${d.source_ref}` : ""}{source && <> · <a className={linkCls} href={source} target={source.startsWith("http") ? "_blank" : undefined} rel="noreferrer">open</a></>}</span> : (d.source_link ? <a className={linkCls} href={d.source_link} target="_blank" rel="noreferrer">Source document</a> : null) },
              { label: "Department", value: d.division_id ? dir?.divisionById.get(d.division_id)?.name ?? d.division_id : "Company-wide" },
              { label: "Project", value: d.project_id ? <Link className={linkCls} href={`/os/projects/${d.project_id}`}>{d.project_id}</Link> : null },
            ].filter((i) => i.value)} />
          </div>
        </Section>

        <Section title={open ? "Choose an option" : "Options"}>
          <fieldset className="grid gap-3 md:grid-cols-2" disabled={!open || !rights.data?.decide}>
            <legend className="sr-only">Options</legend>
            {options.map((o) => (
              <OptionCard key={o.key} o={o} id={id} recommended={o.key === d.recommended_option} chosen={!open && o.key === d.final_option}
                selected={o.key === selected} onSelect={() => { setChoice(o.key); setConfirming(false); setErr(null); }} />
            ))}
          </fieldset>
          {d.recommendation && <p className={cn(panel, "mt-3 p-3 text-sm")}><span className="font-semibold">Why {d.recommended_option ?? "this"} is recommended: </span>{d.recommendation}</p>}
        </Section>

        {open && rights.data?.decide && opt && (
          <AnswerPanel d={d} opt={opt} need={need} note={note} setNote={setNote} effective={effective} setEffective={setEffective}
            confirming={confirming} setConfirming={setConfirming} busy={busy} err={err} result={result}
            onSubmit={async (confirm) => {
              setBusy(true); setErr(null); setResult(null);
              const r = await supabase.rpc("os_decision_decide", { p_id: id, p_action: "choose", p_option: opt.key, p_note: note.trim() || null, p_confirm: confirm, p_effective: effective || null });
              setBusy(false);
              if (r.error) { setErr(r.error.message); return; }
              const x = r.data as { status: string; applied?: number; tasks?: number; notified?: number };
              setResult(`Saved: ${x.status}.${x.applied !== undefined ? ` ${x.applied} record(s) updated, ${x.tasks ?? 0} follow-up task(s) created, ${x.notified ?? 0} people notified.` : ""}`);
              setNote(""); setConfirming(false); setChoice(""); dec.reload(); events.reload(); stored.reload();
            }} />
        )}
        {open && !rights.data?.decide && <p className={cn("text-sm", muted)}>{d.approver === "founders" ? "Founders make this decision." : "Founders or the department manager make this decision."} You can comment below{rights.data?.prepare ? " and map what it changes" : ""}.</p>}

        <ImpactMap d={d} rows={stored.data ?? []} canEdit={open && !!rights.data?.prepare} options={options} onChanged={() => { stored.reload(); }} />

        {d.announcement && (
          <Section title="Announcement sent to the people affected">
            <pre className={cn(panel, "whitespace-pre-wrap p-3 font-sans text-sm")}>{d.announcement}</pre>
          </Section>
        )}

        <History events={events.data ?? []} id={id} onComment={() => events.reload()} />
      </div>
      {revising && <ReviseSheet id={id} onClose={() => setRevising(false)} />}
    </div>
  );
}

function OptionCard({ o, id, recommended, chosen, selected, onSelect }: { o: DecisionOption; id: string; recommended: boolean; chosen: boolean; selected: boolean; onSelect: () => void }) {
  const preview = useQuery<Impact[]>((s) => changesRecords(o) ? s.rpc("os_decision_preview", { p_id: id, p_option: o.key }) : Promise.resolve({ data: [], error: null }), [id, o.key]);
  const impacts = preview.data ?? [];
  const rows = [["Financial", o.financial], ["Operational", o.operational], ["Budget and projections", o.budget]].filter(([, v]) => v);
  return (
    <label className={cn(panel, "relative block cursor-pointer p-3 has-[:disabled]:cursor-default", selected && "border-[#2F4157] ring-1 ring-[#2F4157]", recommended && !selected && "border-[#9FB8C6]")}>
      <span className="flex items-start gap-2">
        <input type="radio" name="decision-option" className="mt-1" checked={selected} onChange={onSelect} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-start justify-between gap-2">
            <span className="text-sm font-semibold">{o.key}. {o.label}</span>
            <span className="flex gap-1">{recommended && <ToneBadge tone="blue">Recommended</ToneBadge>}{chosen && <ToneBadge tone="green">Chosen</ToneBadge>}</span>
          </span>
          {o.summary && <span className="mt-1 block text-sm">{o.summary}</span>}
          {rows.length > 0 && <span className="mt-2 block space-y-1 text-sm">{rows.map(([k, v]) => <span key={k} className="block"><span className="font-medium">{k}: </span><span className="text-[#3A4B60]">{v}</span></span>)}</span>}
          {changesRecords(o) && (
            <span className={cn("mt-2 block text-xs", muted)}>
              {impacts.length ? <>Updates {impacts.filter((i) => i.mode === "auto").length} record(s) and creates {impacts.filter((i) => i.mode === "task" || ["followup", "kpi"].includes(i.module)).length} follow-up task(s){impacts.some((i) => i.financial) ? ", including financial records" : ""}.</> : "Records the decision; no other record is mapped to change."}
            </span>
          )}
        </span>
      </span>
    </label>
  );
}

function AnswerPanel({ d, opt, need, note, setNote, effective, setEffective, confirming, setConfirming, busy, err, result, onSubmit }: {
  d: DecisionRow; opt: DecisionOption; need: string | null; note: string; setNote: (v: string) => void; effective: string; setEffective: (v: string) => void;
  confirming: boolean; setConfirming: (v: boolean) => void; busy: boolean; err: string | null; result: string | null; onSubmit: (confirm: boolean) => void;
}) {
  const preview = useQuery<Impact[]>((s) => changesRecords(opt) ? s.rpc("os_decision_preview", { p_id: d.id, p_option: opt.key }) : Promise.resolve({ data: [], error: null }), [d.id, opt.key]);
  const impacts = impactsFor(preview.data ?? [], opt.key);
  const confirmNeeded = needsConfirmation(impacts, opt);
  const stale = impacts.filter((i) => i.stale);
  const missing = !!need && note.trim().length < 3;
  const verb = kindOf(opt) === "analysis" ? "Request further analysis" : kindOf(opt) === "reject" ? "Reject" : `Approve option ${opt.key}`;
  return (
    <Section title="Your decision">
      <div className={cn(panel, "space-y-3 p-3")} data-testid="os-decision-answer">
        <ErrorLine message={err} />
        {result && <p role="status" className="rounded-lg bg-[#E7F4EC] px-3 py-2 text-sm text-[#22663F]">{result}</p>}
        <p className="text-sm">You chose <span className="font-semibold">{opt.key}. {opt.label}</span>{opt.key === d.recommended_option ? " (the recommendation)" : ""}.</p>
        <Field label={need ? "Reason" : "Reason or note (optional)"} hint={need ?? "Saved in the decision memory with your answer."}>
          {(id) => <textarea id={id} rows={2} className={input} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
        {changesRecords(opt) && <Field label="Takes effect on" hint="Leave empty for today.">{(id) => <input id={id} type="date" className={cn(input, "max-w-xs")} value={effective} onChange={(e) => setEffective(e.target.value)} />}</Field>}
        {changesRecords(opt) && impacts.length > 0 && (
          <div>
            <p className="mb-1 text-xs font-medium text-[#3A4B60]">What approving this changes</p>
            <ul className="space-y-1 text-sm">{impacts.map((i) => <li key={i.id} className={cn(i.stale && "text-[#A12D2F]")}>• {describeImpact(i)}{i.stale ? " (the record changed since this was proposed)" : ""}</li>)}</ul>
          </div>
        )}
        {stale.some((i) => i.financial) && <p className="text-sm text-[#A12D2F]">A financial record changed after this proposal was written. The decision will be refused until the impact map is updated.</p>}
        {!confirming ? (
          <button type="button" className={btnPrimary} disabled={busy || missing} onClick={() => (confirmNeeded ? setConfirming(true) : onSubmit(false))}>{busy ? "Saving…" : verb}</button>
        ) : (
          <div className="rounded-lg border border-[#F2D9A8] bg-[#FFF8EB] p-3 text-sm">
            <p className="font-semibold">Confirm the financial changes</p>
            <p className="mt-1">This updates {impacts.filter((i) => i.financial).length} financial record(s) listed above. The 12-month plan and margins recalculate from them. Every change is applied together or not at all, and the previous values are kept.</p>
            <div className="mt-2 flex gap-2">
              <button type="button" className={btn} onClick={() => setConfirming(false)}>Back</button>
              <button type="button" className={btnPrimary} disabled={busy} onClick={() => onSubmit(true)}>{busy ? "Applying…" : `Confirm and ${verb.toLowerCase()}`}</button>
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}

type StoredImpact = Impact & { status: string; previous_value: unknown; applied_value: unknown; task_id: string | null; result_note: string | null };

function ImpactMap({ d, rows, canEdit, options, onChanged }: { d: DecisionRow; rows: StoredImpact[]; canEdit: boolean; options: DecisionOption[]; onChanged: () => void }) {
  const { supabase } = useOsMe();
  const people = useDirectory()?.peopleById ?? new Map();
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const byModule = rows.reduce<Record<string, StoredImpact[]>>((m, r) => { (m[r.module] ??= []).push(r); return m; }, {});
  return (
    <Section title="Impact map" action={canEdit ? <button type="button" className={btn} onClick={() => setAdding(true)}>Add an affected record</button> : undefined}>
      <p className={cn("mb-2 text-sm", muted)}>Every record this decision changes once approved. Changes marked automatic are applied in the same step as the decision; the others become follow-up tasks for the person named, so nothing is left out of date silently.</p>
      <ErrorLine message={err} />
      {!rows.length ? <Empty compact title="No records mapped" body={canEdit ? "Add the documents, finance records, tasks and timeline items this decision changes." : "This decision changes no other record."} /> : (
        <div className="space-y-3">
          {Object.entries(byModule).map(([m, list]) => (
            <div key={m} className={panel}>
              <p className="border-b border-[#F0F2F5] px-3 py-1.5 text-xs font-semibold text-[#3A4B60]">{MODULE_LABEL[m] ?? m}</p>
              <ul className="divide-y divide-[#F0F2F5] text-sm">
                {list.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-start justify-between gap-2 px-3 py-2">
                    <span className="min-w-0">
                      <span className="font-medium">{i.label}</span>
                      <span className={cn("block text-xs", muted)}>
                        {i.target_ref ?? "New task"}{i.field ? ` · ${i.field}` : ""}{i.option_key ? ` · only if option ${i.option_key}` : ""}
                        {i.mode === "task" || ["followup", "kpi"].includes(i.module) ? ` · follow-up for ${personLabel(people, i.task_owner ?? d.owner_person_id, "the owner")}` : " · automatic"}
                        {i.status === "applied" && i.op === "set" && ` · ${showValue(i.field, i.previous_value)} → ${showValue(i.field, i.applied_value)}`}
                        {i.status === "planned" && i.op === "set" && i.new_value !== undefined && i.new_value !== null && ` · new value ${showValue(i.field, i.new_value)}`}
                        {i.result_note ? ` · ${i.result_note}` : ""}
                      </span>
                      {i.task_id && <Link className={cn(linkCls, "text-xs")} href={`/os/tasks/${i.task_id}`}>Follow-up {i.task_id}</Link>}
                    </span>
                    <span className="flex items-center gap-2">
                      <ToneBadge tone={i.status === "applied" ? "green" : i.status === "task_created" ? "blue" : i.status === "failed" ? "red" : "neutral"}>{i.status.replace("_", " ")}</ToneBadge>
                      {canEdit && i.status === "planned" && <button type="button" className={cn(btn, "min-h-8 px-2 text-xs")} onClick={async () => {
                        const r = await supabase.rpc("os_decision_remove_impact", { p_impact: i.id }); if (r.error) setErr(friendlyError(r.error.message)); else onChanged();
                      }}>Remove</button>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {adding && <ImpactSheet id={d.id} options={options} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); onChanged(); }} />}
    </Section>
  );
}

const MODULE_FIELDS: Record<string, { field: string; op: "set" | "append" | "flag"; label: string }[]> = {
  finance_product: [{ field: "variable_cost", op: "set", label: "Variable cost per unit" }, { field: "group_cost", op: "set", label: "Group cost" }, { field: "price", op: "set", label: "Price" },
    { field: "recommended_price", op: "set", label: "Recommended price" }, { field: "cost_basis", op: "set", label: "Cost basis" }, { field: "cost_evidence", op: "set", label: "Cost evidence" }, { field: "notes", op: "append", label: "Add a note" }],
  finance_plan_item: [{ field: "amount", op: "set", label: "Amount" }, { field: "status", op: "set", label: "Status" }, { field: "basis", op: "set", label: "Basis" }, { field: "notes", op: "append", label: "Add a note" }],
  finance_budget: [{ field: "notes", op: "append", label: "Add a note (amounts change only by a new approval)" }],
  task: [{ field: "status", op: "set", label: "Status" }, { field: "blocker", op: "set", label: "Blocker" }, { field: "due_date", op: "set", label: "Deadline" }, { field: "description", op: "append", label: "Add a note" }],
  timeline: [{ field: "status", op: "set", label: "Status" }, { field: "due_date", op: "set", label: "Deadline" }, { field: "description", op: "append", label: "Add a note" }],
  document: [{ field: "drift_findings", op: "flag", label: "Mark out of date (owner updates the text)" }],
};
const NUMERIC = new Set(["variable_cost", "group_cost", "price", "recommended_price", "amount"]);

function ImpactSheet({ id, options, onClose, onSaved }: { id: string; options: DecisionOption[]; onClose: () => void; onSaved: () => void }) {
  const { supabase, me } = useOsMe();
  const dir = useDirectory();
  const [m, setM] = useState("task");
  const [ref, setRef] = useState("");
  const [field, setField] = useState("status");
  const [val, setVal] = useState("");
  const [label, setLabel] = useState("");
  const [opt, setOpt] = useState("");
  const [owner, setOwner] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const follow = m === "followup" || m === "kpi";
  const fields = MODULE_FIELDS[m] ?? [];
  const spec = fields.find((x) => x.field === field) ?? fields[0];
  const canFinance = me.person.org_role === "founder";
  async function save() {
    setErr(null);
    const value = spec && NUMERIC.has(spec.field) ? Number(val) : val === "" && spec?.field === "blocker" ? null : val;
    const p = follow ? { module: m, mode: "task", label, task_title: label, task_owner: owner || null, option_key: opt || null, target_ref: ref || null }
      : { module: m, target_ref: ref.trim(), field: spec?.field, op: spec?.op, new_value: value, label, option_key: opt || null };
    const r = await supabase.rpc("os_decision_add_impact", { p_id: id, p });
    if (r.error) return setErr(friendlyError(r.error.message));
    onSaved();
  }
  return (
    <Sheet open onClose={onClose} title="Add an affected record" footer={<>
      <button type="button" className={btn} onClick={onClose}>Cancel</button>
      <button type="button" className={btnPrimary} disabled={label.trim().length < 3 || (!follow && !ref.trim())} onClick={save}>Add</button>
    </>}>
      <div className="space-y-3">
        <ErrorLine message={err} />
        <Field label="Module">{(i) => <Select id={i} value={m} onChange={(x) => { setM(x); setField(MODULE_FIELDS[x]?.[0]?.field ?? ""); }}
          options={Object.entries(MODULE_LABEL).filter(([k]) => canFinance || !k.startsWith("finance_")).map(([value, l]) => ({ value, label: l }))} />}</Field>
        {!follow && <Field label="Record id" hint="For example FPR-0003, TSK-0283, DOC-0194, TL-123, BUD-0005.">{(i) => <input id={i} className={input} value={ref} onChange={(e) => setRef(e.target.value)} />}</Field>}
        {!follow && fields.length > 0 && <Field label="What changes">{(i) => <Select id={i} value={spec?.field ?? ""} onChange={setField} options={fields.map((x) => ({ value: x.field, label: x.label }))} />}</Field>}
        {!follow && spec && <Field label={spec.op === "set" ? "New value" : "Note"} hint={spec.field === "status" ? "Use the record's own status words, for example Done." : undefined}>{(i) => <input id={i} className={input} inputMode={NUMERIC.has(spec.field) ? "numeric" : undefined} value={val} onChange={(e) => setVal(e.target.value)} />}</Field>}
        {follow && <Field label="Responsible for the follow-up">{(i) => <Select id={i} value={owner} onChange={setOwner} placeholder="The decision owner" options={(dir?.people ?? []).filter((p) => p.status === "active").map((p) => ({ value: p.id, label: p.full_name }))} />}</Field>}
        <Field label={follow ? "What must be updated" : "Description"}>{(i) => <input id={i} className={input} value={label} onChange={(e) => setLabel(e.target.value)} />}</Field>
        <Field label="Applies when" hint="Most changes apply only for one option.">{(i) => <Select id={i} value={opt} onChange={setOpt} placeholder="Any approving option" options={options.filter(changesRecords).map((o) => ({ value: o.key, label: `Option ${o.key}` }))} />}</Field>
      </div>
    </Sheet>
  );
}

const ACTION_LABEL: Record<string, string> = {
  captured: "captured from the source", created: "recorded", review_started: "started the review", analysis_requested: "asked for more analysis", approved: "approved",
  rejected: "rejected", comment: "commented", implemented: "implemented", superseded: "superseded", revised: "opened a revision", impact_applied: "updated a record",
  impact_task: "created a follow-up task", impact_skipped: "skipped a change", notified: "notified people", linked: "linked",
};

function History({ events, id, onComment }: { events: EventRow[]; id: string; onComment: () => void }) {
  const { supabase } = useOsMe();
  const people = useDirectory()?.peopleById ?? new Map();
  const [c, setC] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <Section title="History">
      <div className="mb-3 flex gap-2">
        <input aria-label="Comment" className={input} placeholder="Add a comment to the history" value={c} onChange={(e) => setC(e.target.value)} />
        <button type="button" className={btn} disabled={c.trim().length < 2} onClick={async () => {
          const r = await supabase.rpc("os_decision_decide", { p_id: id, p_action: "comment", p_note: c.trim() });
          if (r.error) setErr(friendlyError(r.error.message)); else { setC(""); onComment(); }
        }}>Comment</button>
      </div>
      <ErrorLine message={err} />
      <ul className="space-y-2 text-sm">
        {events.map((e) => (
          <li key={e.id} className={cn(panel, "px-3 py-2")}>
            <p><span className="font-medium">{personLabel(people, e.person_id, "The OS")}</span> {ACTION_LABEL[e.action] ?? e.action}{e.option_key ? ` (option ${e.option_key})` : ""}{e.status_from && e.status_to && e.status_from !== e.status_to ? ` · ${statusLabel(e.status_from)} → ${statusLabel(e.status_to)}` : ""}</p>
            {e.note && <p className={muted}>{e.note}</p>}
            <p className="text-xs text-[#8593A3]">{fmtDateTime(e.at)}</p>
          </li>
        ))}
        {!events.length && <li className={muted}>No history yet.</li>}
      </ul>
    </Section>
  );
}

function ReviseSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { supabase } = useOsMe();
  const [why, setWhy] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <Sheet open onClose={onClose} title="Revise this decision" footer={<>
      <button type="button" className={btn} onClick={onClose}>Cancel</button>
      <button type="button" className={btnPrimary} disabled={why.trim().length < 3} onClick={async () => {
        const r = await supabase.rpc("os_decision_revise", { p_id: id, p_reason: why.trim() });
        if (r.error) return setErr(friendlyError(r.error.message));
        window.location.assign(`/os/decisions/${r.data}`);
      }}>Open a revision</button>
    </>}>
      <div className="space-y-3">
        <ErrorLine message={err} />
        <p className="text-sm">A revision is a new pending decision with the same options and impact map, based on today&apos;s values. This decision stays in the memory, marked as replaced, with everything it changed.</p>
        <Field label="Why it is being revised">{(i) => <textarea id={i} rows={3} className={input} value={why} onChange={(e) => setWhy(e.target.value)} />}</Field>
      </div>
    </Sheet>
  );
}
