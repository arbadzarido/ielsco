"use client";

// /os/step-up: the Step Up operations workspace (Company OS PRJ-0043). Public pages live on www.ielsco.com/step-up; all
// administration is here. Access: founders, and people with a project grant on PRJ-0043 (view or edit). Mentors see
// only their assigned participants (Postgres RLS, stepup_* policies). Settings switches are founder-only. Nothing here
// uses a service key: every read and write runs as the signed-in person.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Download, Plus } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { useDirectory, useQuery } from "@/components/os/data";
import { Badge, Empty, ErrorLine, Field, KeyValue, Loading, PageTitle, RowList, Section, Select, Sheet, Stat, Tabs, btn, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { DECISION_COLS, OPEN_DECISION, ToneBadge, rankDecisions, useProgramme, useProgrammeRights, type Decision, type Fact } from "@/components/os/programme";
import { fmtDate, fmtDateTime, personLabel } from "@/lib/os/meta";
import { cn } from "@/lib/utils";
import { APP_STATUS, APP_STATUSES, READINESS, REG_STATUS, SESSION_KINDS, VERIFICATION, idr, type StepUpCohort } from "@/lib/stepup/content";

const TABS = [
  { key: "overview", label: "Overview" }, { key: "decisions", label: "Decisions" }, { key: "participants", label: "Participants" },
  { key: "programme", label: "Programme" }, { key: "opportunities", label: "Opportunities" }, { key: "applications", label: "Applications" },
  { key: "risks", label: "Risks & facts" }, { key: "finance", label: "Payments" }, { key: "settings", label: "Settings" },
];
type Rights = { edit: boolean; approve: boolean; founder: boolean; projectId: string };
type Reg = {
  id: string; user_id: string; cohort_id: string; status: string; package_code: string | null; current_step: number; full_name: string | null; email: string | null;
  whatsapp: string | null; country: string | null; city: string | null; timezone: string | null; education_status: string | null; institution: string | null; english_level: string | null;
  industries: string[]; roles: string[]; countries: string[]; work_mode: string | null; answers: Record<string, unknown>; mentor_person_id: string | null; readiness_status: string;
  elco_grant_status: string; submitted_at: string | null; paid_at: string | null; created_at: string; matching_consent_at: string | null; marketing_opt_in: boolean;
};
type Order = { order_id: string; registration_id: string; package_code: string; amount_idr: number; list_price_idr: number; early_bird: boolean; environment: string; status: string; invoice_no: string; receipt_no: string | null; payment_type: string | null; paid_at: string | null; created_at: string; needs_review: boolean; review_reason: string | null };
type Session = { id: string; cohort_id: string; week: number; kind: string; title: string; description: string | null; starts_at: string; ends_at: string; host_name: string | null; packages: string[]; meeting_url: string | null; recording_url: string | null; status: string };
type Assignment = { id: string; cohort_id: string; week: number; title: string; instructions: string | null; due_at: string | null; packages: string[]; sort: number };
type Opp = { id: string; title: string; organisation: string; industry: string | null; location: string | null; work_mode: string | null; compensation: string | null; duration: string | null; deadline: string | null; apply_url: string | null; source_url?: string | null; verification: string; verified_on: string | null; status: string; description: string | null };
type App = { id: string; registration_id: string; opportunity_id: string; status: string; interview_at: string | null; staff_note: string | null; participant_note: string | null; updated_at: string };

export default function StepUpWorkspace() {
  const params = useSearchParams();
  const { me } = useOsMe();
  const tab = TABS.some((t) => t.key === params.get("tab")) ? params.get("tab")! : "overview";
  const prog = useProgramme("SU");
  const pr = useProgrammeRights(prog.data?.project_id);
  const staff = useQuery<boolean>((s) => s.rpc("stepup_staff", { p_level: "edit" }), []);
  const settings = useQuery<{ offer_public: boolean; registration_open: boolean; checkout_open: boolean; current_cohort_id: string | null }>((s) => s.from("stepup_settings").select("offer_public, registration_open, checkout_open, current_cohort_id").eq("id", true).maybeSingle(), []);
  if (prog.loading && !prog.data) return <Loading />;
  if (!prog.data) return <Empty title="Step Up isn't available to you" body={prog.error ?? "The Step Up workspace is visible to the programme team. Ask a founder for access to project PRJ-0043."} />;
  const p = prog.data;
  const r: Rights = { edit: Boolean(staff.data) || pr.edit, approve: pr.approve, founder: me.person.org_role === "founder", projectId: p.project_id };
  const s = settings.data;
  return (
    <div>
      <PageTitle title="Step Up · English for Careers & Internship Readiness" crumbs={[{ href: `/os/projects/${p.project_id}`, label: `Project ${p.project_id}` }]}
        description={<>Public page: <a className={linkCls} href="https://www.ielsco.com/step-up" target="_blank" rel="noreferrer">ielsco.com/step-up</a> · Offer {s?.offer_public ? "published" : "hidden"} · Registration {s?.registration_open ? "open" : "closed"} · Payment {s?.checkout_open ? "open" : "closed"}. Only decisions marked Decided are settled.</>} />
      <Tabs label="Step Up workspace" current={tab} hrefFor={(k) => `/os/step-up${k === "overview" ? "" : `?tab=${k}`}`} tabs={TABS} />
      {tab === "overview" && <Overview r={r} cohortId={s?.current_cohort_id ?? null} />}
      {tab === "decisions" && <Decisions r={r} />}
      {tab === "participants" && <Participants r={r} />}
      {tab === "programme" && <Programme r={r} cohortId={s?.current_cohort_id ?? null} />}
      {tab === "opportunities" && <Opportunities r={r} />}
      {tab === "applications" && <Applications r={r} />}
      {tab === "risks" && <RisksFacts r={r} />}
      {tab === "finance" && <Finance r={r} />}
      {tab === "settings" && <Settings r={r} reload={settings.reload} settings={s ?? null} />}
    </div>
  );
}

function useRegs() {
  return useQuery<Reg[]>((s) => s.from("stepup_registrations").select("*").order("created_at", { ascending: false }), []);
}

// ── Overview ───────────────────────────────────────────────────────────────────────────────────────────────────────
function Overview({ r, cohortId }: { r: Rights; cohortId: string | null }) {
  const regs = useRegs();
  const orders = useQuery<Order[]>((s) => s.from("stepup_orders").select("order_id, registration_id, package_code, amount_idr, list_price_idr, early_bird, environment, status, invoice_no, receipt_no, payment_type, paid_at, created_at, needs_review, review_reason"), []);
  const cohort = useQuery<StepUpCohort | null>((s) => cohortId ? s.from("stepup_cohorts").select("*").eq("id", cohortId).maybeSingle() : Promise.resolve({ data: null, error: null }), [cohortId]);
  const decs = useQuery<Decision[]>((s) => s.from("os_programme_decisions").select(DECISION_COLS).eq("project_id", r.projectId), [r.projectId]);
  const apps = useQuery<App[]>((s) => s.from("stepup_applications").select("id, registration_id, opportunity_id, status, interview_at, staff_note, participant_note, updated_at"), []);
  const list = (regs.data ?? []).filter((x) => !cohortId || x.cohort_id === cohortId);
  const paid = list.filter((x) => ["paid", "completed"].includes(x.status));
  const prodPaid = (orders.data ?? []).filter((o) => o.status === "paid" && o.environment === "production");
  const revenue = prodPaid.reduce((a, o) => a + o.amount_idr, 0);
  const by = (k: string) => paid.filter((x) => x.package_code === k).length;
  const c = cohort.data;
  const openDecs = (decs.data ?? []).filter((d) => OPEN_DECISION(d.status)).sort(rankDecisions);
  const appCount = (st: string[]) => (apps.data ?? []).filter((a) => st.includes(a.status)).length;
  return (
    <div className="space-y-6">
      <ErrorLine message={regs.error ?? orders.error} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Registrations (all states)" value={list.length} hint={`${list.filter((x) => x.status === "draft").length} in progress · ${list.filter((x) => x.status === "submitted").length} awaiting payment`} />
        <Stat label="Paid participants" value={paid.length} hint={c ? `capacity ${c.capacity} · run if ≥ ${(c as StepUpCohort & { min_to_run?: number }).min_to_run ?? 20}` : undefined} tone={c && paid.length < ((c as StepUpCohort & { min_to_run?: number }).min_to_run ?? 20) ? "amber" : undefined} />
        <Stat label="Package mix" value={`${by("starter")} / ${by("professional")} / ${by("elite")}`} hint={`Starter / Professional / Elite${c ? ` · Elite cap ${c.elite_cap}` : ""}`} />
        <Stat label="Revenue (production, gross)" value={idr(revenue)} hint={`${prodPaid.length} paid orders · before Midtrans fees`} />
      </div>
      <div className="grid gap-3 md:grid-cols-4">
        <Stat label="Career Ready" value={paid.filter((x) => x.readiness_status === "career_ready").length} />
        <Stat label="Applications sent" value={appCount(["applied", "shortlisted", "interview_scheduled", "interview_completed", "offer_received", "offer_accepted", "internship_started", "internship_completed", "not_selected"])} />
        <Stat label="Interviews" value={appCount(["interview_scheduled", "interview_completed"])} />
        <Stat label="Offers / started" value={`${appCount(["offer_received", "offer_accepted"])} / ${appCount(["internship_started", "internship_completed"])}`} hint="Self-reported or staff-recorded" />
      </div>
      {c && (
        <Section title="Current cohort">
          <KeyValue items={[
            { label: "Cohort", value: `${c.name} (${c.code}) · ${c.status}` },
            { label: "Programme dates", value: `${fmtDate(c.starts_on)} – ${fmtDate(c.ends_on)}` },
            { label: "Registration", value: `${c.registration_opens_at ? fmtDateTime(c.registration_opens_at) : "not set"} – ${c.registration_closes_at ? fmtDateTime(c.registration_closes_at) : "not set"}` },
            { label: "Early bird", value: c.early_bird_ends_at ? `${c.early_bird_percent}% until ${fmtDateTime(c.early_bird_ends_at)}` : "none" },
          ]} />
        </Section>
      )}
      <Section title={`Open decisions (${openDecs.length})`}>
        {openDecs.length === 0 ? <Empty title="No open decisions" compact /> : (
          <ul className="space-y-2">{openDecs.slice(0, 6).map((d) => (
            <li key={d.code} className="flex flex-wrap items-center gap-2 text-sm"><ToneBadge value={d.priority} /><Link className={linkCls} href={`/os/step-up/decisions/${d.code}`}>{d.code} · {d.title}</Link><span className={muted}>{d.suggested_deadline ? `by ${fmtDate(d.suggested_deadline)}` : ""}</span></li>
          ))}</ul>
        )}
      </Section>
      {!r.edit && <p className={cn("text-sm", muted)}>You have read access. Programme editors and founders can change records.</p>}
    </div>
  );
}

// ── Decisions ──────────────────────────────────────────────────────────────────────────────────────────────────────
function Decisions({ r }: { r: Rights }) {
  const decs = useQuery<Decision[]>((s) => s.from("os_programme_decisions").select(DECISION_COLS).eq("project_id", r.projectId), [r.projectId]);
  const [view, setView] = useState("open");
  const rows = (decs.data ?? []).filter((d) => view === "all" || (view === "open" ? OPEN_DECISION(d.status) : !OPEN_DECISION(d.status))).sort(rankDecisions);
  return (
    <div>
      <p className={cn("mb-4 max-w-3xl text-sm", muted)}>Founder decisions for Step Up. Open one to approve the recommendation, choose another option or write a different answer. Proposals made by the team or by Claude stay Pending until a founder decides.</p>
      <div className="mb-4 md:w-56"><Select ariaLabel="Show" value={view} onChange={setView} options={[{ value: "open", label: "Open" }, { value: "closed", label: "Decided or not applicable" }, { value: "all", label: "All" }]} /></div>
      <ErrorLine message={decs.error} />
      {decs.loading && !decs.data ? <Loading /> : (
        <RowList rows={rows} rowKey={(d) => d.code} rowHref={(d) => `/os/step-up/decisions/${d.code}`} testId="stepup-decisions" empty={<Empty title="No decisions" compact />}
          columns={[
            { key: "t", label: "Decision", primary: true, className: "w-[46%]", render: (d) => d.title },
            { key: "c", label: "ID", className: "w-28", render: (d) => <span className="text-xs text-[#66768A]">{d.code}</span> },
            { key: "p", label: "Priority", className: "w-24", render: (d) => <ToneBadge value={d.priority} /> },
            { key: "s", label: "Status", className: "w-44", render: (d) => <ToneBadge value={d.status} /> },
            { key: "d", label: "By", className: "w-28", render: (d) => <span className="text-xs">{OPEN_DECISION(d.status) ? fmtDate(d.suggested_deadline) : fmtDate(d.decided_on)}</span> },
          ]} />
      )}
    </div>
  );
}

// ── Participants ───────────────────────────────────────────────────────────────────────────────────────────────────
function Participants({ r }: { r: Rights }) {
  const regs = useRegs();
  const people = useDirectory()?.peopleById ?? new Map();
  const [status, setStatus] = useState("");
  const [pkg, setPkg] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Reg | null>(null);
  const rows = (regs.data ?? []).filter((x) => (!status || x.status === status) && (!pkg || x.package_code === pkg)
    && (!q || `${x.full_name} ${x.email} ${x.institution} ${x.industries.join(" ")}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-2 md:flex md:flex-wrap">
        <input className={cn(input, "md:w-64")} placeholder="Search name, email, industry" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search participants" />
        <Select ariaLabel="Status" value={status} onChange={setStatus} options={Object.entries(REG_STATUS).map(([value, label]) => ({ value, label }))} placeholder="Any status" className="md:w-56" />
        <Select ariaLabel="Package" value={pkg} onChange={setPkg} options={["starter", "professional", "elite"]} placeholder="Any package" className="md:w-40" />
        {r.founder && <button type="button" className={btn} onClick={() => downloadCsv(rows)}><Download size={16} aria-hidden="true" /> CSV</button>}
      </div>
      <ErrorLine message={regs.error} />
      {regs.loading && !regs.data ? <Loading /> : (
        <RowList rows={rows} rowKey={(x) => x.id} testId="stepup-participants" empty={<Empty title="No participants yet" body="Registrations appear here as soon as someone starts the form." compact />}
          columns={[
            { key: "n", label: "Name", primary: true, className: "w-[26%]", render: (x) => <button type="button" className="text-left font-medium hover:underline" onClick={() => setOpen(x)}>{x.full_name || x.email || "(no name yet)"}</button> },
            { key: "s", label: "Status", className: "w-40", render: (x) => <Badge tone={x.status === "paid" ? "green" : x.status === "submitted" ? "amber" : "neutral"}>{REG_STATUS[x.status] ?? x.status}</Badge> },
            { key: "p", label: "Package", className: "w-28", render: (x) => <span className="text-xs capitalize">{x.package_code ?? "—"}</span> },
            { key: "e", label: "English", className: "w-20", render: (x) => <span className="text-xs">{x.english_level ?? "—"}</span> },
            { key: "i", label: "Industries", className: "w-[22%]", hideOnMobile: true, render: (x) => <span className="text-xs">{x.industries.join(", ") || "—"}</span> },
            { key: "m", label: "Mentor", className: "w-28", hideOnMobile: true, render: (x) => <span className="text-xs">{x.mentor_person_id ? personLabel(people, x.mentor_person_id) : "—"}</span> },
            { key: "r", label: "Readiness", className: "w-32", render: (x) => <span className="text-xs">{READINESS[x.readiness_status]}</span> },
          ]} />
      )}
      {open && <ParticipantSheet reg={open} r={r} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); regs.reload(); }} />}
    </div>
  );
}

function ParticipantSheet({ reg, r, onClose, onSaved }: { reg: Reg; r: Rights; onClose: () => void; onSaved: () => void }) {
  const { supabase, me } = useOsMe();
  const dir = useDirectory();
  const notes = useQuery<{ id: number; author_person: string | null; note: string; created_at: string }[]>((s) => s.from("stepup_notes").select("*").eq("registration_id", reg.id).order("created_at", { ascending: false }), [reg.id]);
  const [mentor, setMentor] = useState(reg.mentor_person_id ?? "");
  const [ready, setReady] = useState(reg.readiness_status);
  const [elco, setElco] = useState(reg.elco_grant_status);
  const [status, setStatus] = useState(reg.status);
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const a = reg.answers as Record<string, string | string[]>;
  async function save() {
    setBusy(true); setErr(null);
    const patch: Record<string, unknown> = { readiness_status: ready, updated_at: new Date().toISOString() };
    if (r.edit) Object.assign(patch, { mentor_person_id: mentor || null, elco_grant_status: elco, status });
    const { error } = await supabase.from("stepup_registrations").update(patch).eq("id", reg.id);
    if (!error && note.trim()) {
      const n = await supabase.from("stepup_notes").insert({ registration_id: reg.id, note: note.trim(), author_person: me.person.id });
      if (n.error) { setErr(n.error.message); setBusy(false); return; }
    }
    setBusy(false);
    if (error) setErr(/not_paid/.test(error.message) ? "Only paid participants can be marked completed." : /not_allowed/.test(error.message) ? "Mentors can only change the readiness assessment." : error.message);
    else onSaved();
  }
  const people = (dir?.people ?? []).filter((p) => p.status === "active");
  return (
    <Sheet open onClose={onClose} title={reg.full_name || reg.email || "Participant"} wide
      footer={<><button type="button" className={btn} onClick={onClose}>Close</button><button type="button" className={btnPrimary} onClick={save} disabled={busy}>Save</button></>}>
      <div className="space-y-5">
        <KeyValue items={[
          { label: "Email / WhatsApp", value: `${reg.email ?? "—"} · ${reg.whatsapp ?? "—"}` },
          { label: "Location", value: `${reg.city ?? ""} ${reg.country ?? ""} · ${reg.timezone ?? ""}` },
          { label: "Education", value: `${reg.education_status ?? "—"}${reg.institution ? ` · ${reg.institution}` : ""}${a.major ? ` · ${a.major}` : ""}` },
          { label: "English", value: `${reg.english_level ?? "—"}${a.confidence ? ` · ${a.confidence}` : ""}${a.english_test ? ` · ${a.english_test}` : ""}` },
          { label: "Industries / roles", value: `${reg.industries.join(", ") || "—"} / ${reg.roles.join(", ") || "—"}` },
          { label: "Preferences", value: `${reg.work_mode ?? "—"} · ${reg.countries.join(", ") || "any country"} · ${a.availability ?? ""} · ${a.duration ?? ""}` },
          { label: "Career goal", value: (a.career_goal as string) || "—" },
          { label: "LinkedIn", value: a.linkedin ? <a className={linkCls} href={String(a.linkedin)} target="_blank" rel="noreferrer noopener">{String(a.linkedin)}</a> : "—" },
          { label: "Consent", value: `matching ${reg.matching_consent_at ? "yes" : "no"} · marketing ${reg.marketing_opt_in ? "yes" : "no"}` },
          { label: "Dates", value: `started ${fmtDate(reg.created_at)} · submitted ${fmtDate(reg.submitted_at)} · paid ${fmtDate(reg.paid_at)}` },
        ]} />
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Career readiness">{(id) => <Select id={id} value={ready} onChange={setReady} options={Object.entries(READINESS).map(([value, label]) => ({ value, label }))} />}</Field>
          {r.edit && <Field label="Mentor">{(id) => <Select id={id} value={mentor} onChange={setMentor} placeholder="No mentor" options={people.map((p) => ({ value: p.id, label: p.full_name }))} />}</Field>}
          {r.edit && <Field label="Elco Pro access" hint="Mark Granted only after the grant is done in Elco.">{(id) => <Select id={id} value={elco} onChange={setElco} options={[{ value: "not_included", label: "Not included" }, { value: "pending", label: "Pending" }, { value: "granted", label: "Granted" }]} />}</Field>}
          {r.edit && <Field label="Status" hint="Paid comes only from a verified payment.">{(id) => <Select id={id} value={status} onChange={setStatus} options={Object.entries(REG_STATUS).filter(([k]) => k !== "paid" || reg.status === "paid").map(([value, label]) => ({ value, label }))} />}</Field>}
        </div>
        <Field label="Add a note (team only)">{(id) => <textarea id={id} className={cn(input, "min-h-[80px]")} value={note} onChange={(e) => setNote(e.target.value)} maxLength={4000} />}</Field>
        <ErrorLine message={err} />
        <ul className="space-y-2">{(notes.data ?? []).map((n) => <li key={n.id} className={cn(panel, "p-3 text-sm")}><span className={muted}>{fmtDateTime(n.created_at)} · {n.author_person ?? ""}</span><p className="mt-1 whitespace-pre-line">{n.note}</p></li>)}</ul>
      </div>
    </Sheet>
  );
}

function downloadCsv(rows: Reg[]) {
  const cols: (keyof Reg)[] = ["full_name", "email", "whatsapp", "country", "city", "status", "package_code", "english_level", "education_status", "institution", "work_mode", "readiness_status", "submitted_at", "paid_at"];
  const esc = (v: unknown) => { const s = Array.isArray(v) ? v.join("; ") : v == null ? "" : String(v); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s; };
  const csv = [[...cols, "industries", "roles"].join(","), ...rows.map((x) => [...cols.map((c) => esc(x[c])), esc(x.industries), esc(x.roles)].join(","))].join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: `step-up-participants-${new Date().toISOString().slice(0, 10)}.csv` });
  link.click(); URL.revokeObjectURL(url);
}

// ── Programme: sessions and tasks ──────────────────────────────────────────────────────────────────────────────────
function Programme({ r, cohortId }: { r: Rights; cohortId: string | null }) {
  const { supabase } = useOsMe();
  const sessions = useQuery<Session[]>((s) => cohortId ? s.from("stepup_sessions").select("*").eq("cohort_id", cohortId).order("starts_at") : Promise.resolve({ data: [], error: null }), [cohortId]);
  const tasks = useQuery<Assignment[]>((s) => cohortId ? s.from("stepup_assignments").select("*").eq("cohort_id", cohortId).order("week").order("sort") : Promise.resolve({ data: [], error: null }), [cohortId]);
  const [sheet, setSheet] = useState<"session" | "task" | null>(null);
  const [f, setF] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  if (!cohortId) return <Empty title="No current cohort" body="A founder sets the current cohort in Settings." />;
  async function create() {
    setErr(null);
    const pk = (f.packages || "starter,professional,elite").split(",").map((x) => x.trim()).filter(Boolean);
    const res = sheet === "session"
      ? await supabase.from("stepup_sessions").insert({ cohort_id: cohortId, week: Number(f.week || 1), kind: f.kind || "core", title: f.title, description: f.description || null, starts_at: new Date(f.starts_at).toISOString(), ends_at: new Date(f.ends_at).toISOString(), host_name: f.host_name || null, meeting_url: f.meeting_url || null, packages: pk })
      : await supabase.from("stepup_assignments").insert({ cohort_id: cohortId, week: Number(f.week || 1), title: f.title, instructions: f.instructions || null, due_at: f.due_at ? new Date(f.due_at).toISOString() : null, packages: pk });
    if (res.error) { setErr(res.error.message); return; }
    setSheet(null); setF({}); sessions.reload(); tasks.reload();
  }
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <div className="space-y-6">
      <p className={cn("max-w-3xl text-sm", muted)}>Times are entered in your browser&apos;s time zone and shown to each participant in theirs. Packages: who sees the item (comma-separated: starter, professional, elite).</p>
      <Section title="Sessions" action={r.edit && <button type="button" className={btnPrimary} onClick={() => { setSheet("session"); setF({ week: "1", kind: "core" }); }}><Plus size={16} aria-hidden="true" /> Session</button>}>
        <ErrorLine message={sessions.error} />
        <RowList rows={sessions.data ?? []} rowKey={(x) => x.id} empty={<Empty title="No sessions yet" compact />}
          columns={[
            { key: "w", label: "Week", className: "w-16", render: (x) => x.week },
            { key: "t", label: "Session", primary: true, className: "w-[34%]", render: (x) => x.title },
            { key: "k", label: "Type", className: "w-32", render: (x) => <span className="text-xs">{SESSION_KINDS[x.kind]}</span> },
            { key: "d", label: "Starts", className: "w-40", render: (x) => <span className="text-xs">{fmtDateTime(x.starts_at)}</span> },
            { key: "p", label: "Packages", className: "w-40", hideOnMobile: true, render: (x) => <span className="text-xs">{x.packages.join(", ")}</span> },
            { key: "s", label: "Status", className: "w-24", render: (x) => <span className="text-xs">{x.status}</span> },
          ]} />
      </Section>
      <Section title="Tasks" action={r.edit && <button type="button" className={btnPrimary} onClick={() => { setSheet("task"); setF({ week: "1" }); }}><Plus size={16} aria-hidden="true" /> Task</button>}>
        <ErrorLine message={tasks.error} />
        <RowList rows={tasks.data ?? []} rowKey={(x) => x.id} empty={<Empty title="No tasks yet" compact />}
          columns={[
            { key: "w", label: "Week", className: "w-16", render: (x) => x.week },
            { key: "t", label: "Task", primary: true, className: "w-[44%]", render: (x) => x.title },
            { key: "d", label: "Due", className: "w-40", render: (x) => <span className="text-xs">{x.due_at ? fmtDateTime(x.due_at) : "—"}</span> },
            { key: "p", label: "Packages", className: "w-40", render: (x) => <span className="text-xs">{x.packages.join(", ")}</span> },
          ]} />
      </Section>
      <Sheet open={!!sheet} onClose={() => setSheet(null)} title={sheet === "session" ? "New session" : "New task"}
        footer={<><button type="button" className={btn} onClick={() => setSheet(null)}>Cancel</button><button type="button" className={btnPrimary} onClick={create} disabled={!f.title || (sheet === "session" && (!f.starts_at || !f.ends_at))}>Create</button></>}>
        <div className="space-y-3">
          <Field label="Title">{(id) => <input id={id} className={input} value={f.title ?? ""} onChange={set("title")} maxLength={160} />}</Field>
          <Field label="Week (1–4)">{(id) => <input id={id} type="number" min={1} max={4} className={input} value={f.week ?? "1"} onChange={set("week")} />}</Field>
          {sheet === "session" ? (<>
            <Field label="Type">{(id) => <Select id={id} value={f.kind ?? "core"} onChange={(v) => setF((x) => ({ ...x, kind: v }))} options={Object.entries(SESSION_KINDS).map(([value, label]) => ({ value, label }))} />}</Field>
            <Field label="Starts">{(id) => <input id={id} type="datetime-local" className={input} value={f.starts_at ?? ""} onChange={set("starts_at")} />}</Field>
            <Field label="Ends">{(id) => <input id={id} type="datetime-local" className={input} value={f.ends_at ?? ""} onChange={set("ends_at")} />}</Field>
            <Field label="Host">{(id) => <input id={id} className={input} value={f.host_name ?? ""} onChange={set("host_name")} />}</Field>
            <Field label="Meeting link (https://)">{(id) => <input id={id} className={input} value={f.meeting_url ?? ""} onChange={set("meeting_url")} />}</Field>
            <Field label="Description">{(id) => <textarea id={id} className={cn(input, "min-h-[70px]")} value={f.description ?? ""} onChange={set("description")} />}</Field>
          </>) : (<>
            <Field label="Instructions">{(id) => <textarea id={id} className={cn(input, "min-h-[90px]")} value={f.instructions ?? ""} onChange={set("instructions")} />}</Field>
            <Field label="Due">{(id) => <input id={id} type="datetime-local" className={input} value={f.due_at ?? ""} onChange={set("due_at")} />}</Field>
          </>)}
          <Field label="Packages">{(id) => <input id={id} className={input} value={f.packages ?? "starter,professional,elite"} onChange={set("packages")} />}</Field>
          <ErrorLine message={err} />
        </div>
      </Sheet>
    </div>
  );
}

// ── Opportunities ──────────────────────────────────────────────────────────────────────────────────────────────────
function Opportunities({ r }: { r: Rights }) {
  const { supabase } = useOsMe();
  const opps = useQuery<Opp[]>((s) => s.from("stepup_opportunities").select("*").order("created_at", { ascending: false }), []);
  const [edit, setEdit] = useState<Partial<Opp> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    if (!edit) return;
    setErr(null);
    const row = { title: edit.title, organisation: edit.organisation, industry: edit.industry || null, location: edit.location || null, work_mode: edit.work_mode || null,
      compensation: edit.compensation || null, duration: edit.duration || null, deadline: edit.deadline || null, apply_url: edit.apply_url || null, description: edit.description || null,
      verification: edit.verification || "lead", verified_on: edit.verified_on || null, status: edit.status || "draft", updated_at: new Date().toISOString() };
    const res = edit.id ? await supabase.from("stepup_opportunities").update(row).eq("id", edit.id) : await supabase.from("stepup_opportunities").insert(row);
    if (res.error) { setErr(res.error.message); return; }
    setEdit(null); opps.reload();
  }
  const s = (k: keyof Opp) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setEdit((x) => ({ ...x, [k]: e.target.value }));
  return (
    <div>
      <p className={cn("mb-4 max-w-3xl text-sm", muted)}>Participants see only <strong>Confirmed partner</strong> and <strong>Verified public vacancy</strong> entries with status Open. Leads, external listings and the internal pipeline stay internal. Verify a public vacancy on the employer&apos;s own site and record the date.</p>
      {r.edit && <button type="button" className={cn(btnPrimary, "mb-4")} onClick={() => setEdit({ verification: "lead", status: "draft" })}><Plus size={16} aria-hidden="true" /> Opportunity</button>}
      <ErrorLine message={opps.error} />
      <RowList rows={opps.data ?? []} rowKey={(x) => x.id} testId="stepup-opps" empty={<Empty title="No opportunities yet" body="TSK-0390 (proposed): 10 verified opportunities before registration opens." compact />}
        columns={[
          { key: "t", label: "Role", primary: true, className: "w-[30%]", render: (x) => r.edit ? <button type="button" className="text-left font-medium hover:underline" onClick={() => setEdit(x)}>{x.title}</button> : x.title },
          { key: "o", label: "Organisation", className: "w-[22%]", render: (x) => x.organisation },
          { key: "v", label: "Verification", className: "w-44", render: (x) => <Badge tone={["confirmed_partner", "verified_public"].includes(x.verification) ? "green" : "neutral"}>{VERIFICATION[x.verification]}</Badge> },
          { key: "s", label: "Status", className: "w-24", render: (x) => <span className="text-xs">{x.status}</span> },
          { key: "d", label: "Deadline", className: "w-28", render: (x) => <span className="text-xs">{fmtDate(x.deadline)}</span> },
        ]} />
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit opportunity" : "New opportunity"} wide
        footer={<><button type="button" className={btn} onClick={() => setEdit(null)}>Cancel</button><button type="button" className={btnPrimary} onClick={save} disabled={!edit?.title || !edit?.organisation}>Save</button></>}>
        {edit && (
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Role title">{(id) => <input id={id} className={input} value={edit.title ?? ""} onChange={s("title")} />}</Field>
            <Field label="Organisation">{(id) => <input id={id} className={input} value={edit.organisation ?? ""} onChange={s("organisation")} />}</Field>
            <Field label="Verification">{(id) => <Select id={id} value={edit.verification ?? "lead"} onChange={(v) => setEdit((x) => ({ ...x, verification: v }))} options={Object.entries(VERIFICATION).map(([value, label]) => ({ value, label }))} />}</Field>
            <Field label="Verified on">{(id) => <input id={id} type="date" className={input} value={edit.verified_on ?? ""} onChange={s("verified_on")} />}</Field>
            <Field label="Status">{(id) => <Select id={id} value={edit.status ?? "draft"} onChange={(v) => setEdit((x) => ({ ...x, status: v }))} options={["draft", "open", "closed"]} />}</Field>
            <Field label="Deadline">{(id) => <input id={id} type="date" className={input} value={edit.deadline ?? ""} onChange={s("deadline")} />}</Field>
            <Field label="Industry">{(id) => <input id={id} className={input} value={edit.industry ?? ""} onChange={s("industry")} />}</Field>
            <Field label="Location">{(id) => <input id={id} className={input} value={edit.location ?? ""} onChange={s("location")} />}</Field>
            <Field label="Work mode">{(id) => <Select id={id} value={edit.work_mode ?? ""} onChange={(v) => setEdit((x) => ({ ...x, work_mode: v }))} placeholder="—" options={["remote", "hybrid", "onsite"]} />}</Field>
            <Field label="Compensation (as stated by employer)">{(id) => <input id={id} className={input} value={edit.compensation ?? ""} onChange={s("compensation")} />}</Field>
            <Field label="Duration">{(id) => <input id={id} className={input} value={edit.duration ?? ""} onChange={s("duration")} />}</Field>
            <Field label="Apply link (https://)">{(id) => <input id={id} className={input} value={edit.apply_url ?? ""} onChange={s("apply_url")} />}</Field>
            <div className="md:col-span-2"><Field label="Description">{(id) => <textarea id={id} className={cn(input, "min-h-[90px]")} value={edit.description ?? ""} onChange={s("description")} />}</Field></div>
            <div className="md:col-span-2"><ErrorLine message={err} /></div>
          </div>
        )}
      </Sheet>
    </div>
  );
}

// ── Applications pipeline ──────────────────────────────────────────────────────────────────────────────────────────
function Applications({ r }: { r: Rights }) {
  const { supabase } = useOsMe();
  const apps = useQuery<App[]>((s) => s.from("stepup_applications").select("id, registration_id, opportunity_id, status, interview_at, staff_note, participant_note, updated_at").order("updated_at", { ascending: false }), []);
  const regs = useRegs();
  const opps = useQuery<Opp[]>((s) => s.from("stepup_opportunities").select("id, title, organisation, verification, status"), []);
  const [err, setErr] = useState<string | null>(null);
  const [stage, setStage] = useState("");
  const name = useMemo(() => new Map((regs.data ?? []).map((x) => [x.id, x.full_name || x.email || "—"])), [regs.data]);
  const opp = useMemo(() => new Map((opps.data ?? []).map((x) => [x.id, `${x.title} · ${x.organisation}`])), [opps.data]);
  const counts = APP_STATUSES.map((st) => ({ st, n: (apps.data ?? []).filter((a) => a.status === st).length }));
  async function move(id: string, status: string) {
    setErr(null);
    const { error } = await supabase.from("stepup_applications").update({ status }).eq("id", id);
    if (error) setErr(error.message); else apps.reload();
  }
  const rows = (apps.data ?? []).filter((a) => !stage || a.status === stage);
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">{counts.filter((c) => c.n > 0).map((c) => <button key={c.st} type="button" onClick={() => setStage(stage === c.st ? "" : c.st)} className={cn(btn, stage === c.st && "border-[#2F4157]")}>{APP_STATUS[c.st]} · {c.n}</button>)}</div>
      <ErrorLine message={err ?? apps.error} />
      <RowList rows={rows} rowKey={(a) => a.id} testId="stepup-apps" empty={<Empty title="No applications yet" body="Participants save and track opportunities from their dashboard; staff can move them through the stages here." compact />}
        columns={[
          { key: "n", label: "Participant", primary: true, className: "w-[22%]", render: (a) => name.get(a.registration_id) ?? "—" },
          { key: "o", label: "Opportunity", className: "w-[34%]", render: (a) => opp.get(a.opportunity_id) ?? "—" },
          { key: "s", label: "Stage", className: "w-52", render: (a) => r.edit ? <Select ariaLabel="Stage" value={a.status} onChange={(v) => move(a.id, v)} options={APP_STATUSES.map((v) => ({ value: v, label: APP_STATUS[v] }))} /> : APP_STATUS[a.status] },
          { key: "u", label: "Updated", className: "w-28", render: (a) => <span className="text-xs">{fmtDate(a.updated_at)}</span> },
        ]} />
    </div>
  );
}

// ── Risks and facts ────────────────────────────────────────────────────────────────────────────────────────────────
function RisksFacts({ r }: { r: Rights }) {
  const risks = useQuery<{ code: string; title: string; rating: number; likelihood: number; impact: number; status: string; mitigation: string | null; decide_before: string | null }[]>((s) => s.from("os_programme_risks").select("code, title, rating, likelihood, impact, status, mitigation, decide_before").eq("project_id", r.projectId).order("rating", { ascending: false }), [r.projectId]);
  const facts = useQuery<Fact[]>((s) => s.from("os_programme_facts").select("*").eq("project_id", r.projectId).order("sort"), [r.projectId]);
  const docs = useQuery<{ id: string; title: string; status: string; drive_url: string | null }[]>((s) => s.from("os_document_links").select("os_documents(id, title, status, drive_url)").eq("entity_type", "project").eq("entity_id", r.projectId)
    .then((x) => ({ data: ((x.data ?? []) as unknown as { os_documents: { id: string; title: string; status: string; drive_url: string | null } | null }[]).map((y) => y.os_documents).filter(Boolean) as { id: string; title: string; status: string; drive_url: string | null }[], error: x.error })), [r.projectId]);
  return (
    <div className="space-y-6">
      <Section title="Risks">
        <ErrorLine message={risks.error} />
        <RowList rows={risks.data ?? []} rowKey={(x) => x.code} columns={[
          { key: "t", label: "Risk", primary: true, className: "w-[40%]", render: (x) => <span className="whitespace-normal">{x.code} · {x.title}</span> },
          { key: "r", label: "Rating", className: "w-24", render: (x) => <ToneBadge tone={x.rating >= 15 ? "red" : x.rating >= 8 ? "amber" : "neutral"}>{x.rating}</ToneBadge> },
          { key: "m", label: "Mitigation", className: "w-[40%]", hideOnMobile: true, render: (x) => <span className="whitespace-normal text-xs">{x.mitigation ?? "—"}</span> },
          { key: "s", label: "Status", className: "w-24", render: (x) => <span className="text-xs">{x.status}</span> },
        ]} />
      </Section>
      <Section title="Programme facts">
        <ErrorLine message={facts.error} />
        <RowList rows={facts.data ?? []} rowKey={(x) => x.key} columns={[
          { key: "l", label: "Fact", primary: true, className: "w-[34%]", render: (x) => x.label },
          { key: "v", label: "Value", className: "w-[36%]", render: (x) => <span className="whitespace-normal">{x.value}{x.unit ? ` ${x.unit}` : ""}</span> },
          { key: "s", label: "Status", className: "w-28", render: (x) => <ToneBadge value={x.status} /> },
        ]} />
      </Section>
      <Section title="Documents">
        <ul className="space-y-1 text-sm">{(docs.data ?? []).map((d) => <li key={d.id}>{d.drive_url ? <a className={linkCls} href={d.drive_url} target="_blank" rel="noreferrer">{d.id} · {d.title}</a> : `${d.id} · ${d.title}`} <span className={muted}>({d.status})</span></li>)}</ul>
        <p className={cn("mt-2 text-sm", muted)}>All documents: <Link className={linkCls} href={`/os/projects/${r.projectId}`}>project {r.projectId}</Link>.</p>
      </Section>
    </div>
  );
}

// ── Payments ───────────────────────────────────────────────────────────────────────────────────────────────────────
function Finance({ r }: { r: Rights }) {
  const orders = useQuery<Order[]>((s) => s.from("stepup_orders").select("order_id, registration_id, package_code, amount_idr, list_price_idr, early_bird, environment, status, invoice_no, receipt_no, payment_type, paid_at, created_at, needs_review, review_reason").order("created_at", { ascending: false }), []);
  const list = orders.data ?? [];
  const prod = list.filter((o) => o.environment === "production");
  const sum = (st: string[]) => prod.filter((o) => st.includes(o.status)).reduce((a, o) => a + o.amount_idr, 0);
  return (
    <div className="space-y-5">
      <p className={cn("max-w-3xl text-sm", muted)}>Orders are created and confirmed only by the server: the price comes from the database, the result from Midtrans (signature-checked and re-read), and a daily job reconciles anything missed. Refunds are done in the Midtrans dashboard and arrive here automatically. Financial model: Company OS DOC-0165.</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Paid (gross)" value={idr(sum(["paid"]))} />
        <Stat label="Refunded" value={idr(sum(["refunded", "partially_refunded"]))} />
        <Stat label="Waiting for payment" value={prod.filter((o) => o.status === "pending").length} />
        <Stat label="Needs review" value={list.filter((o) => o.needs_review).length} tone={list.some((o) => o.needs_review) ? "red" : undefined} />
      </div>
      <ErrorLine message={orders.error} />
      <RowList rows={list} rowKey={(o) => o.order_id} testId="stepup-orders" empty={<Empty title="No orders yet" compact />}
        columns={[
          { key: "i", label: "Invoice", primary: true, className: "w-40", render: (o) => o.invoice_no },
          { key: "p", label: "Package", className: "w-28", render: (o) => <span className="capitalize">{o.package_code}</span> },
          { key: "a", label: "Amount", className: "w-32", render: (o) => `${idr(o.amount_idr)}${o.early_bird ? " (EB)" : ""}` },
          { key: "s", label: "Status", className: "w-32", render: (o) => <Badge tone={o.status === "paid" ? "green" : o.needs_review ? "red" : "neutral"}>{o.status}{o.needs_review ? " · review" : ""}</Badge> },
          { key: "e", label: "Env", className: "w-24", hideOnMobile: true, render: (o) => <span className="text-xs">{o.environment}</span> },
          { key: "d", label: "Created", className: "w-32", render: (o) => <span className="text-xs">{fmtDateTime(o.created_at)}</span> },
        ]} />
      {!r.founder && <p className={cn("text-sm", muted)}>Read-only for the programme team.</p>}
    </div>
  );
}

// ── Settings (founders) ────────────────────────────────────────────────────────────────────────────────────────────
function Settings({ r, settings, reload }: { r: Rights; settings: { offer_public: boolean; registration_open: boolean; checkout_open: boolean; current_cohort_id: string | null } | null; reload: () => void }) {
  const { supabase, me } = useOsMe();
  const cohorts = useQuery<(StepUpCohort & { min_to_run: number })[]>((s) => s.from("stepup_cohorts").select("*").order("starts_on"), []);
  const packages = useQuery<{ code: string; name: string; price_idr: number; elco_pro_months: number; active: boolean }[]>((s) => s.from("stepup_packages").select("code, name, price_idr, elco_pro_months, active").order("sort"), []);
  const [err, setErr] = useState<string | null>(null);
  async function flip(key: "offer_public" | "registration_open" | "checkout_open", value: boolean) {
    const words = { offer_public: "show packages and prices on the public page", registration_open: "open registration", checkout_open: "open payment (real money, production Midtrans)" }[key];
    if (value && !window.confirm(`This will ${words}. Only do this once the related decisions (SU-DEC-004 to SU-DEC-010) are approved and the go/no-go checklist is complete. Continue?`)) return;
    setErr(null);
    const { error } = await supabase.from("stepup_settings").update({ [key]: value, updated_at: new Date().toISOString(), updated_by: me.person.id }).eq("id", true);
    if (error) setErr(error.message); else reload();
  }
  async function cohortStatus(id: string, status: string) {
    setErr(null);
    const { error } = await supabase.from("stepup_cohorts").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) setErr(error.message); else cohorts.reload();
  }
  return (
    <div className="space-y-6">
      <Section title="Launch switches">
        {!r.founder && <p className={cn("mb-3 text-sm", muted)}>Only founders can change these.</p>}
        <ul className="space-y-3">
          {([
            ["offer_public", "Public offer", "Packages, prices, early bird and cohort dates on ielsco.com/step-up"],
            ["registration_open", "Registration", "New people can start the registration form"],
            ["checkout_open", "Payment", "Registered people can pay with Midtrans (production)"],
          ] as const).map(([k, label, hint]) => (
            <li key={k} className={cn(panel, "flex flex-wrap items-center justify-between gap-3 p-3")} data-testid={`stepup-switch-${k}`}>
              <div><p className="font-semibold">{label}: {settings?.[k] ? "ON" : "off"}</p><p className={cn("text-sm", muted)}>{hint}</p></div>
              {r.founder && <button type="button" className={settings?.[k] ? btn : btnPrimary} onClick={() => flip(k, !settings?.[k])}>{settings?.[k] ? "Turn off" : "Turn on"}</button>}
            </li>
          ))}
        </ul>
        <ErrorLine message={err} />
      </Section>
      <Section title="Cohorts">
        <RowList rows={cohorts.data ?? []} rowKey={(c) => c.id} columns={[
          { key: "n", label: "Cohort", primary: true, className: "w-[30%]", render: (c) => `${c.name} (${c.code})${c.id === settings?.current_cohort_id ? " · current" : ""}` },
          { key: "d", label: "Dates", className: "w-52", render: (c) => <span className="text-xs">{fmtDate(c.starts_on)} – {fmtDate(c.ends_on)}</span> },
          { key: "c", label: "Capacity", className: "w-36", render: (c) => <span className="text-xs">{c.capacity} · Elite {c.elite_cap} · min {c.min_to_run}</span> },
          { key: "s", label: "Status", className: "w-40", render: (c) => r.edit ? <Select ariaLabel="Cohort status" value={c.status} onChange={(v) => cohortStatus(c.id, v)} options={["draft", "open", "closed", "running", "completed", "cancelled"]} /> : c.status },
        ]} />
      </Section>
      <Section title="Packages (proposed prices, SU-DEC-004)">
        <RowList rows={packages.data ?? []} rowKey={(x) => x.code} columns={[
          { key: "n", label: "Package", primary: true, className: "w-[30%]", render: (x) => x.name },
          { key: "p", label: "Standard price", className: "w-36", render: (x) => idr(x.price_idr) },
          { key: "e", label: "Elco Pro", className: "w-28", render: (x) => `${x.elco_pro_months} month${x.elco_pro_months === 1 ? "" : "s"}` },
          { key: "a", label: "Active", className: "w-20", render: (x) => (x.active ? "yes" : "no") },
        ]} />
        <p className={cn("mt-2 text-sm", muted)}>Prices change in the database through a reviewed change after the Founder decides SU-DEC-004; the public page and checkout read them from there.</p>
      </Section>
    </div>
  );
}
