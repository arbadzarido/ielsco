"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Bell, CalendarPlus, Send, Trash2, Wand2 } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { useDirectory, useQuery } from "@/components/os/data";
import { useRecruitmentAccess } from "@/components/os/recruitment-access";
import { Badge, Empty, ErrorLine, Field, Loading, PageTitle, Section, Select, Stat, Tabs, btn, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { RECRUITMENT } from "@/data/careers/recruitment";
import { INTERVIEW_STATUS_LABEL, MAX_GROUP, PHASE1_LABEL, SESSION_MINUTES, UNPLACED_LABEL, WHATSAPP_LABEL, FORMAT_LABEL, VIDEO_STATUS_LABEL, caseIndices, formatOf, lifecycleStep, proposeSchedule, videoStatus, sessionsNeeded, type SchedSlot } from "@/lib/os/interview-scheduling";
import { GENERAL_QUESTIONS, ROLES, ROLE_BY_KEY, RUBRIC, SESSION_PLAN, VIDEO_ROLE_QUESTIONS, VIDEO_SECTIONS, caseFor, rolesFor } from "@/lib/os/interview-bank";
import { fmtDateTime, personLabel } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Cand = {
  application_id: string; stage: string; assigned_division_id: string | null; phase1_status: string; phase1_note: string | null;
  whatsapp_status: string; availability_submitted_at: string | null; availability_note: string | null; no_slot_works: boolean;
  interview_slot_id: string | null; interview_status: string; interview_kind: string | null; alt_arrangement: string | null; comms: Record<string, { at?: string; subject?: string; result?: string }>;
  assigned_role: string | null; case_index: number | null; video_case: string | null; video_url: string | null; video_submitted_at: string | null;
  interview_format: string | null; video_case_revealed_at: string | null; video_review_started_at: string | null; video_upload: { size: number; duration: number } | null;
};
type App = { id: string; full_name: string; email: string };
type Slot = SchedSlot & { role_label: string | null; timezone: string; kind: string; notes: string | null; meeting_url: string | null; published_at: string | null };
type Vote = { application_id: string; slot_id: string };
type Ev = { application_id: string; author_person_id: string; kind: string; recommendation: string | null };
type Onb = { application_id: string; profile: boolean; directory_public: boolean; connect_public: boolean; connections: number };
type Div = { id: string; name: string };

const TABS = [{ key: "overview", label: "Overview" }, { key: "availability", label: "Interview times" }, { key: "schedule", label: "Schedule" }, { key: "candidates", label: "Candidates" }, { key: "kit", label: "Interview kit" }];
const roleTitle = (k: string | null | undefined) => (k ? ROLE_BY_KEY[k]?.title ?? k : "—");

// /os/recruitment/interviews: Associate recruitment phase 2. People (recruitment admins) see every division; a
// division manager sees and edits only their own division's times, schedule and candidates. Reads use the person's
// own session (RLS); evaluations of other divisions are not readable for managers.
export default function InterviewsPage() {
  const params = useSearchParams();
  const tab = TABS.some((t) => t.key === params.get("tab")) ? params.get("tab")! : "overview";
  const { me, supabase } = useOsMe();
  const access = useRecruitmentAccess();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const team = !!access?.team;

  const admin = useQuery<boolean>((s) => (team ? s.rpc("os_recruitment_admin") : Promise.resolve({ data: false, error: null })), [team]);
  const myDivs = useQuery<string[]>((s) => s.rpc("os_recruitment_my_divisions"), []);
  const divs = useQuery<Div[]>((s) => s.from("os_divisions").select("id, name").order("id"), []);
  const cands = useQuery<Cand[]>((s) => (team ? s.from("os_recruitment_candidates").select("application_id, stage, assigned_division_id, phase1_status, phase1_note, whatsapp_status, availability_submitted_at, availability_note, no_slot_works, interview_slot_id, interview_status, interview_kind, alt_arrangement, comms, assigned_role, case_index, video_case, video_url, video_submitted_at, interview_format, video_case_revealed_at, video_review_started_at, video_upload").limit(2000) : Promise.resolve({ data: [], error: null })), [team]);
  const apps = useQuery<App[]>((s) => (team ? s.from("career_applications").select("id, full_name, email").eq("cohort", RECRUITMENT.cohort).limit(2000) : Promise.resolve({ data: [], error: null })), [team]);
  const slots = useQuery<Slot[]>((s) => (team ? s.from("os_interview_slots").select("id, division_id, role_key, role_label, starts_at, duration_minutes, timezone, max_candidates, kind, notes, meeting_url, status, manager_person_id, published_at").eq("cohort", RECRUITMENT.cohort).order("starts_at") : Promise.resolve({ data: [], error: null })), [team]);
  const votes = useQuery<Vote[]>((s) => (team ? s.from("os_interview_votes").select("application_id, slot_id").limit(5000) : Promise.resolve({ data: [], error: null })), [team]);
  const evals = useQuery<Ev[]>((s) => (team ? s.from("os_recruitment_evaluations").select("application_id, author_person_id, kind, recommendation").eq("kind", "interview").limit(3000) : Promise.resolve({ data: [], error: null })), [team]);
  const onb = useQuery<Onb[]>((s) => (team ? s.rpc("os_recruitment_onboarding") : Promise.resolve({ data: [], error: null })), [team]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const isAdmin = admin.data === true;
  const mine = useMemo(() => myDivs.data ?? [], [myDivs.data]);
  const visibleDiv = (d: string | null) => isAdmin || (!!d && mine.includes(d));
  const appById = useMemo(() => new Map((apps.data ?? []).map((a) => [a.id, a])), [apps.data]);
  const divName = (id: string | null) => (divs.data ?? []).find((d) => d.id === id)?.name ?? "—";
  const shortlisted = (cands.data ?? []).filter((c) => c.stage === "interview" || c.stage === "final_evaluation" || c.stage === "accepted" || (c.stage === "withdrawn" && c.assigned_division_id));
  const scoped = shortlisted.filter((c) => visibleDiv(c.assigned_division_id));
  const scopedSlots = (slots.data ?? []).filter((s) => visibleDiv(s.division_id));
  const votesBy = useMemo(() => { const m = new Map<string, string[]>(); for (const v of votes.data ?? []) m.set(v.application_id, [...(m.get(v.application_id) ?? []), v.slot_id]); return m; }, [votes.data]);
  const reloadAll = () => { cands.reload(); slots.reload(); votes.reload(); evals.reload(); };
  const run = async (label: string, p: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await p; setMsg(error ? { ok: false, text: `${label}: ${error.message}` } : { ok: true, text: `${label}: done.` }); if (!error) reloadAll(); return !error;
  };

  if (!access || admin.loading || myDivs.loading) return <Loading />;
  if (!team) return <div><PageTitle title="Interviews" crumbs={[{ href: "/os/recruitment", label: "Recruitment" }]} /><Empty title="No recruitment access" body="Interview scheduling is for the recruitment team: founders, People and division managers." /></div>;
  if (!isAdmin && !mine.length) return <div><PageTitle title="Interviews" crumbs={[{ href: "/os/recruitment", label: "Recruitment" }]} /><Empty title="No division to interview for" body="Interview scheduling is run by division managers and the People team." /></div>;

  return (
    <div data-testid="os-interviews">
      <PageTitle title="Associate interviews" crumbs={[{ href: "/os/recruitment", label: "Recruitment" }]}
        description={isAdmin ? `People view: all divisions. Phase 1 ${RECRUITMENT.phase1.label}; interviews ${RECRUITMENT.interviewsLabel}; applicants choose slots until ${RECRUITMENT.availabilityDeadlineLabel}; results ${RECRUITMENT.resultsLabel}.` : `Your division${mine.length > 1 ? "s" : ""}: ${mine.map(divName).join(", ")}. Add your interview times, review the proposed groups, then interview and evaluate.`}
        actions={isAdmin ? <button type="button" className={btn} onClick={() => run("Managers asked for availability", supabase.rpc("os_recruitment_request_availability"))} data-testid="os-interviews-request"><Bell size={14} aria-hidden="true" />Ask managers for times</button> : undefined} />
      {msg && <p role="status" className={cn("mb-4 rounded-lg px-3 py-2 text-sm", msg.ok ? "bg-[#E7F4EC] text-[#22663F]" : "bg-[#FCE9E9] text-[#A12D2F]")}>{msg.text}</p>}
      <ErrorLine message={cands.error || slots.error || votes.error} />
      <Tabs label="Interview sections" current={tab} hrefFor={(k) => `/os/recruitment/interviews?tab=${k}`} tabs={TABS.map((t) => ({ ...t, count: t.key === "candidates" ? scoped.length : t.key === "availability" ? scopedSlots.length : undefined }))} />

      {tab === "overview" && <Overview cands={scoped} slots={scopedSlots} votesBy={votesBy} evals={evals.data ?? []} onb={onb.data ?? []} divName={divName} all={cands.data ?? []} isAdmin={isAdmin} />}
      {tab === "availability" && <Availability slots={scopedSlots} divs={(divs.data ?? []).filter((d) => isAdmin ? shortlisted.some((c) => c.assigned_division_id === d.id) || mine.includes(d.id) : mine.includes(d.id))} myId={me.person.id} people={people} votes={votes.data ?? []} run={run} supabase={supabase} />}
      {tab === "schedule" && <Schedule cands={scoped.filter((c) => c.stage === "interview")} slots={scopedSlots} votesBy={votesBy} appById={appById} divName={divName} run={run} supabase={supabase} />}
      {tab === "kit" && <Kit roles={isAdmin ? ROLES : ROLES.filter((r) => mine.includes(r.division))} />}
      {tab === "candidates" && <Candidates cands={scoped} appById={appById} divName={divName} slots={scopedSlots} votesBy={votesBy} evals={evals.data ?? []} onb={onb.data ?? []} isAdmin={isAdmin} run={run} supabase={supabase} people={people} />}
    </div>
  );
}

function Overview({ cands, slots, votesBy, evals, onb, divName, all, isAdmin }: { cands: Cand[]; slots: Slot[]; votesBy: Map<string, string[]>; evals: Ev[]; onb: Onb[]; divName: (id: string | null) => string; all: Cand[]; isAdmin: boolean }) {
  const active = cands.filter((c) => c.stage !== "withdrawn");
  const n = (f: (c: Cand) => boolean) => active.filter(f).length;
  const evaluated = new Set(evals.map((e) => e.application_id));
  const onbBy = new Map(onb.map((o) => [o.application_id, o]));
  const divisions = [...new Set(active.map((c) => c.assigned_division_id))].sort();
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {isAdmin && <Stat label="Applications" value={all.length} hint={`${all.filter((c) => c.stage === "rejected").length} not selected`} />}
        <Stat label="Shortlisted" value={active.length} hint={`${cands.filter((c) => c.stage === "withdrawn").length} withdrawn`} />
        <Stat label="Founder session (5 Dec)" value={`${n((c) => c.phase1_status === "confirmed" || c.phase1_status === "attended")} confirmed`} hint={`${n((c) => c.phase1_status === "cannot_attend")} can't attend · ${n((c) => c.phase1_status === "unknown")} no reply`} />
        <Stat label="WhatsApp group" value={`${n((c) => c.whatsapp_status === "joined")} verified`} hint={`${n((c) => c.whatsapp_status === "not_joined")} not joined · ${n((c) => c.whatsapp_status === "unknown")} not verified`} tone={n((c) => c.whatsapp_status !== "joined") ? "amber" : undefined} />
        <Stat label="Manager times" value={slots.filter((s) => s.status !== "cancelled").length} hint={`${new Set(slots.filter((s) => s.status !== "cancelled").map((s) => s.division_id)).size} of ${divisions.length} divisions`} />
        <Stat label="Applicant availability" value={`${n((c) => !!c.availability_submitted_at)} of ${active.length}`} hint={`${n((c) => c.no_slot_works)} need an alternative`} />
        <Stat label="Interview format" value={`${n((c) => formatOf(c) === "group")} group · ${n((c) => formatOf(c) === "video")} video`} hint={`${n((c) => !formatOf(c))} not chosen · ${n((c) => !!c.video_submitted_at)} videos submitted`} tone={n((c) => !formatOf(c)) ? "amber" : undefined} />
        <Stat label="Interviews" value={`${n((c) => c.interview_status === "confirmed")} scheduled`} hint={`${n((c) => c.interview_status === "proposed")} proposed · ${n((c) => c.interview_status === "completed")} completed`} />
        <Stat label="Evaluations" value={`${active.filter((c) => evaluated.has(c.application_id)).length} of ${n((c) => c.interview_status === "completed" || evaluated.has(c.application_id))}`} hint={`Decisions: ${n((c) => c.stage === "accepted")} selected`} />
      </div>
      <Section title="By division">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-sm">
            <thead><tr className={cn("text-left text-xs", muted)}><th className="py-2 pr-3">Division</th><th className="pr-3">Shortlisted</th><th className="pr-3">Sessions needed (max 6)</th><th className="pr-3">Session confirmed</th><th className="pr-3">Times added</th><th className="pr-3">Chose slots</th><th className="pr-3">Group · video · none</th><th className="pr-3">Videos in</th><th className="pr-3">Scheduled</th><th className="pr-3">Evaluated</th><th>Pass public</th></tr></thead>
            <tbody>
              {divisions.map((d) => {
                const cs = active.filter((c) => c.assigned_division_id === d);
                return (
                  <tr key={d ?? "none"} className="border-t border-[#EEF1F5]">
                    <td className="py-2 pr-3 font-medium">{divName(d)}</td><td className="pr-3">{cs.length}</td>
                    <td className="pr-3">{sessionsNeeded(cs.length)}{(() => { const added = slots.filter((s) => s.division_id === d && s.status !== "cancelled" && s.kind === "group").length; const short = sessionsNeeded(cs.length) - added; return short > 0 ? <span className="block text-xs text-[#9A6A00]">add {short} more time{short === 1 ? "" : "s"}</span> : null; })()}</td>
                    <td className="pr-3">{cs.filter((c) => c.phase1_status === "confirmed" || c.phase1_status === "attended").length}</td>
                    <td className="pr-3">{slots.filter((s) => s.division_id === d && s.status !== "cancelled").length}</td>
                    <td className="pr-3">{cs.filter((c) => c.availability_submitted_at || (votesBy.get(c.application_id)?.length ?? 0) > 0).length}</td>
                    <td className="pr-3">{cs.filter((c) => formatOf(c) === "group").length} · {cs.filter((c) => formatOf(c) === "video").length} · {cs.filter((c) => !formatOf(c)).length}</td>
                    <td className="pr-3">{cs.filter((c) => !!c.video_submitted_at).length}</td>
                    <td className="pr-3">{cs.filter((c) => c.interview_status === "confirmed").length}</td>
                    <td className="pr-3">{cs.filter((c) => evaluated.has(c.application_id)).length}</td>
                    <td>{cs.filter((c) => { const o = onbBy.get(c.application_id); return o && (o.directory_public || o.connect_public); }).length}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>
      <Guides isAdmin={isAdmin} />
      <Section title="Timeline">
        <ol className="grid gap-2 text-sm sm:grid-cols-2">
          {RECRUITMENT.timeline.slice(2).map(([d, t]) => <li key={t} className={cn(panel, "p-2.5")}><span className={cn("block text-xs", muted)}>{d}</span>{t}</li>)}
        </ol>
      </Section>
    </div>
  );
}

// The recruitment guides: the People guide and gap analysis are for recruitment admins, the manager guide for the
// team; the files sit in the private recruitment-docs bucket and open through a short signed link.
const GUIDES = [
  { path: "internal/IELSco-People-Manager-Recruitment-Guide.pdf", label: "People Manager Recruitment Operations Guide", admin: true },
  { path: "internal/IELSco-Recruitment-Gap-Analysis.pdf", label: "Recruitment gap analysis (internal)", admin: true },
  { path: "team/IELSco-Group-Interview-Manager-Guide.pdf", label: "Group Interview & Manager Operations Guide", admin: false },
];
function Guides({ isAdmin }: { isAdmin: boolean }) {
  const { supabase } = useOsMe();
  const [err, setErr] = useState<string | null>(null);
  const open = async (path: string) => {
    const { data, error } = await supabase.storage.from("recruitment-docs").createSignedUrl(path, 300);
    if (error || !data) return setErr("You can't open this guide.");
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };
  return (
    <Section title="Guides">
      <div className="flex flex-wrap gap-2" data-testid="os-recruitment-guides">
        {GUIDES.filter((g) => isAdmin || !g.admin).map((g) => <button key={g.path} type="button" className={btn} onClick={() => open(g.path)}>{g.label}</button>)}
        <a className={btn} href={RECRUITMENT.applicantGuideUrl} target="_blank" rel="noopener noreferrer">Applicant guide (public)</a>
      </div>
      <ErrorLine message={err} />
    </Section>
  );
}

function Availability({ slots, divs, myId, people, votes, run, supabase }: {
  slots: Slot[]; divs: Div[]; myId: string; people: Map<string, { full_name: string; short_name: string | null }>; votes: Vote[];
  run: (l: string, p: PromiseLike<{ error: { message: string } | null }>) => Promise<boolean>; supabase: ReturnType<typeof useOsMe>["supabase"];
}) {
  const [f, setF] = useState({ division_id: divs[0]?.id ?? "", date: "2026-12-08", time: "19:00", timezone: "Asia/Jakarta", duration: String(SESSION_MINUTES), max: String(MAX_GROUP), kind: "group", role_key: "", notes: "", meeting_url: "" });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const startsAt = () => {
    // The date and time are in the chosen timezone; WIB (+07), WITA (+08), WIT (+09) and UTC are supported.
    const off: Record<string, string> = { "Asia/Jakarta": "+07:00", "Asia/Makassar": "+08:00", "Asia/Jayapura": "+09:00", "UTC": "+00:00", "Asia/Kuala_Lumpur": "+08:00", "Asia/Singapore": "+08:00" };
    return `${f.date}T${f.time}:00${off[f.timezone] ?? "+07:00"}`;
  };
  const add = () => run("Interview time added", supabase.from("os_interview_slots").insert({
    division_id: f.division_id, starts_at: startsAt(), timezone: f.timezone, duration_minutes: Number(f.duration), max_candidates: Number(f.max),
    kind: f.kind, role_key: f.role_key || null, role_label: f.role_key ? roleTitle(f.role_key) : null, notes: f.notes.trim() || null, meeting_url: f.meeting_url.trim() || null, manager_person_id: myId,
  }));
  const count = (id: string) => votes.filter((v) => v.slot_id === id).length;
  return (
    <div className="space-y-6">
      <Section title="Add a time you can interview">
        <div className="grid gap-3 md:grid-cols-4" data-testid="os-slot-form">
          <Field label="Division">{(id) => <Select id={id} value={f.division_id} onChange={set("division_id")} options={divs.map((d) => ({ value: d.id, label: d.name }))} />}</Field>
          <Field label="Date">{(id) => <input id={id} type="date" className={input} value={f.date} min="2026-12-05" onChange={(e) => set("date")(e.target.value)} />}</Field>
          <Field label="Start time">{(id) => <input id={id} type="time" className={input} value={f.time} onChange={(e) => set("time")(e.target.value)} />}</Field>
          <Field label="Timezone">{(id) => <Select id={id} value={f.timezone} onChange={set("timezone")} options={[{ value: "Asia/Jakarta", label: "WIB (UTC+7)" }, { value: "Asia/Makassar", label: "WITA (UTC+8)" }, { value: "Asia/Jayapura", label: "WIT (UTC+9)" }, { value: "Asia/Kuala_Lumpur", label: "Malaysia (UTC+8)" }, { value: "UTC", label: "UTC" }]} />}</Field>
          <Field label="Length (minutes)">{(id) => <input id={id} type="number" min={15} max={f.kind === "group" ? SESSION_MINUTES : 240} className={input} value={f.duration} onChange={(e) => set("duration")(e.target.value)} />}</Field>
          <Field label="Max candidates">{(id) => <input id={id} type="number" min={1} max={MAX_GROUP} className={input} value={f.max} onChange={(e) => set("max")(e.target.value)} />}</Field>
          <Field label="Format">{(id) => <Select id={id} value={f.kind} onChange={set("kind")} options={[{ value: "group", label: "Group interview" }, { value: "individual", label: "Individual interview" }, { value: "video", label: "Video interview" }]} />}</Field>
          <Field label="Role (optional)">{(id) => <Select id={id} value={f.role_key} onChange={set("role_key")} placeholder="Any role in this division" options={rolesFor(f.division_id).map((r) => ({ value: r.key, label: r.title }))} />}</Field>
          <Field label="Meeting link (optional)" className="md:col-span-2">{(id) => <input id={id} className={input} value={f.meeting_url} onChange={(e) => set("meeting_url")(e.target.value)} placeholder="https://… (can be added later)" />}</Field>
          <Field label="Notes (optional)" className="md:col-span-2">{(id) => <input id={id} className={input} value={f.notes} maxLength={1000} onChange={(e) => set("notes")(e.target.value)} />}</Field>
        </div>
        {(Number(f.max) > MAX_GROUP || (f.kind === "group" && Number(f.duration) > SESSION_MINUTES)) && <p className="mt-2 text-xs text-[#A12D2F]">Group interviews are at most {SESSION_MINUTES} minutes and {MAX_GROUP} candidates.</p>}
        <button type="button" className={cn(btnPrimary, "mt-3")} disabled={!f.division_id || !f.date || !f.time || Number(f.max) > MAX_GROUP || (f.kind === "group" && Number(f.duration) > SESSION_MINUTES)} onClick={add} data-testid="os-slot-add"><CalendarPlus size={14} aria-hidden="true" />Add time</button>
        <p className={cn("mt-2 text-xs", muted)}>Add every time you could run a {SESSION_MINUTES}-minute group interview ({RECRUITMENT.interviewsLabel}), all in WIB unless you pick another timezone. One time = one session of up to {MAX_GROUP} candidates, so add at least as many times as the Overview says your division needs. Applicants only see times for their own division (and role, if you set one), never who else picked them.</p>
      </Section>
      <Section title={`Times (${slots.length})`}>
        {!slots.length ? <Empty compact title="No times yet" body="Add the first time above." /> : (
          <ul className="space-y-2" data-testid="os-slot-list">
            {slots.map((s) => (
              <li key={s.id} className={cn(panel, "flex flex-wrap items-center justify-between gap-2 p-3 text-sm")}>
                <div>
                  <p className="font-medium">{fmtDateTime(s.starts_at)} WIB · {s.duration_minutes} min · {s.kind}{s.role_label ? ` · ${s.role_label}` : ""}</p>
                  <p className={cn("text-xs", muted)}>{personLabel(people, s.manager_person_id)} · up to {s.max_candidates} · {count(s.id)} applicant{count(s.id) === 1 ? "" : "s"} available{s.meeting_url ? " · link set" : ""}{s.notes ? ` · ${s.notes}` : ""}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={s.status === "confirmed" ? "green" : s.status === "cancelled" ? "red" : "blue"}>{s.status === "open" ? "Open for votes" : s.status}</Badge>
                  {s.status !== "cancelled" && <MeetingLink slot={s} run={run} supabase={supabase} />}
                  {s.status !== "cancelled" && <button type="button" className={btn} onClick={() => run("Time cancelled", supabase.from("os_interview_slots").update({ status: "cancelled" }).eq("id", s.id))}><Trash2 size={14} aria-hidden="true" />Cancel</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

function MeetingLink({ slot, run, supabase }: { slot: Slot; run: (l: string, p: PromiseLike<{ error: { message: string } | null }>) => Promise<boolean>; supabase: ReturnType<typeof useOsMe>["supabase"] }) {
  const [v, setV] = useState(slot.meeting_url ?? "");
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" className={btn} onClick={() => setOpen(true)}>{slot.meeting_url ? "Edit link" : "Add link"}</button>;
  return (
    <span className="flex items-center gap-1">
      <input className={cn(input, "w-56")} value={v} onChange={(e) => setV(e.target.value)} placeholder="https://…" aria-label="Meeting link" />
      <button type="button" className={btn} onClick={async () => { if (await run("Link saved", supabase.from("os_interview_slots").update({ meeting_url: v.trim() || null }).eq("id", slot.id))) setOpen(false); }}>Save</button>
    </span>
  );
}

function Schedule({ cands, slots, votesBy, appById, divName, run, supabase }: {
  cands: Cand[]; slots: Slot[]; votesBy: Map<string, string[]>; appById: Map<string, App>; divName: (id: string | null) => string;
  run: (l: string, p: PromiseLike<{ error: { message: string } | null }>) => Promise<boolean>; supabase: ReturnType<typeof useOsMe>["supabase"];
}) {
  const proposal = useMemo(() => proposeSchedule(slots, cands.filter((c) => formatOf(c) !== "video").map((c) => ({
    id: c.application_id, division_id: c.assigned_division_id, votes: votesBy.get(c.application_id) ?? [],
    confirmed_slot_id: c.interview_status === "confirmed" ? c.interview_slot_id : null, role: c.assigned_role,
  }))), [slots, cands, votesBy]);
  const slotOf = { ...proposal.kept, ...proposal.assignments };
  const cases = caseIndices(slotOf, (id) => cands.find((c) => c.application_id === id)?.assigned_role);
  const name = (id: string) => appById.get(id)?.full_name ?? id.slice(0, 8);
  const bySlot = new Map<string, string[]>();
  for (const [cid, sid] of Object.entries({ ...proposal.kept, ...proposal.assignments })) bySlot.set(sid, [...(bySlot.get(sid) ?? []), cid]);
  const used = slots.filter((s) => bySlot.has(s.id));

  const saveProposal = async () => {
    for (const [cid, sid] of Object.entries(proposal.assignments)) {
      const c = cands.find((x) => x.application_id === cid);
      if (c?.interview_slot_id === sid && c.interview_status === "proposed" && c.case_index === cases[cid]) continue;
      if (!(await run("Proposal", supabase.from("os_recruitment_candidates").update({ interview_slot_id: sid, interview_status: "proposed", case_index: cases[cid] ?? 0 }).eq("application_id", cid)))) return;
    }
    for (const s of used) if (s.status === "open") await run("Proposal", supabase.from("os_interview_slots").update({ status: "proposed" }).eq("id", s.id));
  };
  const publish = async () => {
    for (const s of slots.filter((x) => x.status === "proposed")) {
      const inSlot = cands.filter((c) => c.interview_slot_id === s.id && c.interview_status === "proposed");
      if (!inSlot.length) continue;
      if (!(await run("Published", supabase.from("os_interview_slots").update({ status: "confirmed" }).eq("id", s.id)))) return;
      for (const c of inSlot) await run("Published", supabase.from("os_recruitment_candidates").update({ interview_status: "confirmed" }).eq("application_id", c.application_id));
    }
  };
  const proposedCount = cands.filter((c) => c.interview_status === "proposed").length;

  return (
    <div className="space-y-6" data-testid="os-schedule">
      <Section title="Proposed groups" action={<div className="flex gap-2">
        <button type="button" className={btn} onClick={saveProposal} disabled={!Object.keys(proposal.assignments).length} data-testid="os-schedule-save"><Wand2 size={14} aria-hidden="true" />Save proposal</button>
        <button type="button" className={btnPrimary} onClick={publish} disabled={!proposedCount} data-testid="os-schedule-publish"><Send size={14} aria-hidden="true" />Publish {proposedCount ? `(${proposedCount})` : ""}</button>
      </div>}>
        <p className={cn("mb-3 text-sm", muted)}>Built from the times managers added and the slots applicants ticked: the slot most candidates can attend first, never above its group size, one interview per candidate, and no interviewer in two overlapping slots. Review it, save it as a proposal, check the manager can make it, then publish. Publishing shows the time in each applicant&apos;s dashboard.</p>
        {!used.length ? <Empty compact title="Nothing to propose yet" body="Managers need to add times and applicants need to choose slots." /> : (
          <ul className="grid gap-3 md:grid-cols-2">
            {used.map((s) => (
              <li key={s.id} className={cn(panel, "p-3 text-sm")}>
                <p className="font-medium">{divName(s.division_id)} · {fmtDateTime(s.starts_at)} WIB <Badge tone={s.status === "confirmed" ? "green" : "blue"}>{s.status}</Badge></p>
                <p className={cn("text-xs", muted)}>{bySlot.get(s.id)!.length} of {Math.min(s.max_candidates, MAX_GROUP)} · {s.kind} · {s.duration_minutes} min{s.role_label ? ` · ${s.role_label}` : ""}</p>
                <ol className="mt-2 list-decimal space-y-1 pl-5">{bySlot.get(s.id)!.map((cid) => { const c = cands.find((x) => x.application_id === cid); const cs = caseFor(c?.assigned_role, proposal.kept[cid] ? c?.case_index : cases[cid]); return <li key={cid}><Link className={linkCls} href={`/os/recruitment/${cid}`}>{name(cid)}</Link>{proposal.kept[cid] ? " (confirmed)" : ""}<span className={cn("block text-xs", muted)}>{roleTitle(c?.assigned_role)}{cs ? ` · ${cs.label.split(" · ")[1]}` : ""}</span></li>; })}</ol>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title={`Need an alternative or still waiting (${proposal.unplaced.length})`}>
        {!proposal.unplaced.length ? <p className={cn("text-sm", muted)}>Everyone has a place.</p> : (
          <ul className="space-y-2">
            {proposal.unplaced.map((u) => <AltRow key={u.id} cand={cands.find((c) => c.application_id === u.id)!} label={`${name(u.id)} · ${divName(cands.find((c) => c.application_id === u.id)?.assigned_division_id ?? null)}`} reason={UNPLACED_LABEL[u.reason]} run={run} supabase={supabase} />)}
          </ul>
        )}
        <p className={cn("mt-2 text-xs", muted)}>Nobody is rejected because their schedule doesn&apos;t match. Record an individual or video interview here, then add a time for it under Interview times.</p>
      </Section>
    </div>
  );
}

function AltRow({ cand, label, reason, run, supabase }: { cand: Cand; label: string; reason: string; run: (l: string, p: PromiseLike<{ error: { message: string } | null }>) => Promise<boolean>; supabase: ReturnType<typeof useOsMe>["supabase"] }) {
  const [kind, setKind] = useState(cand.interview_kind ?? "individual");
  const [text, setText] = useState(cand.alt_arrangement ?? "");
  return (
    <li className={cn(panel, "grid gap-2 p-3 text-sm md:grid-cols-[1.2fr_160px_1.5fr_auto] md:items-center")}>
      <div><Link className={linkCls} href={`/os/recruitment/${cand.application_id}`}>{label}</Link><p className={cn("text-xs", muted)}>{reason}{cand.availability_note ? ` · "${cand.availability_note}"` : ""}</p></div>
      <Select ariaLabel="Alternative format" value={kind} onChange={setKind} options={[{ value: "individual", label: "Individual" }, { value: "video", label: "Video" }, { value: "group", label: "Later group" }]} />
      <input className={input} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="What was agreed (shown to the applicant)" aria-label="Alternative arrangement" />
      <button type="button" className={btn} onClick={() => { const cs = caseFor(cand.assigned_role, cand.case_index); run("Alternative saved", supabase.from("os_recruitment_candidates").update({ interview_kind: kind, ...(kind === "video" ? { interview_format: "video" } : {}), alt_arrangement: text.trim() || (kind === "video" ? "Video interview: record and submit it in your dashboard." : null), video_case: kind === "video" && cs ? cs.text : null }).eq("application_id", cand.application_id)); }}>Save</button>
    </li>
  );
}

function Candidates({ cands, appById, divName, slots, votesBy, evals, onb, isAdmin, run, supabase, people }: {
  cands: Cand[]; appById: Map<string, App>; divName: (id: string | null) => string; slots: Slot[]; votesBy: Map<string, string[]>; evals: Ev[]; onb: Onb[]; isAdmin: boolean;
  run: (l: string, p: PromiseLike<{ error: { message: string } | null }>) => Promise<boolean>; supabase: ReturnType<typeof useOsMe>["supabase"]; people: Map<string, { full_name: string; short_name: string | null }>;
}) {
  const [div, setDiv] = useState("");
  const onbBy = new Map(onb.map((o) => [o.application_id, o]));
  const slotBy = new Map(slots.map((s) => [s.id, s]));
  const divisions = [...new Set(cands.map((c) => c.assigned_division_id).filter(Boolean))] as string[];
  const rows = cands.filter((c) => !div || c.assigned_division_id === div)
    .sort((a, b) => (appById.get(a.application_id)?.full_name ?? "").localeCompare(appById.get(b.application_id)?.full_name ?? ""));
  const upd = (id: string, patch: Partial<Cand>) => run("Updated", supabase.from("os_recruitment_candidates").update(patch).eq("application_id", id));
  return (
    <Section title={`Shortlisted candidates (${rows.length})`} action={<Select ariaLabel="Division" value={div} onChange={setDiv} placeholder="All divisions" options={divisions.map((d) => ({ value: d, label: divName(d) }))} className="w-48" />}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] text-sm" data-testid="os-interview-candidates">
          <thead><tr className={cn("text-left text-xs", muted)}><th className="py-2 pr-3">Candidate</th><th className="pr-3">Division · role</th><th className="pr-3">Step</th><th className="pr-3">Founder session</th><th className="pr-3">WhatsApp</th><th className="pr-3">Slots</th><th className="pr-3">Interview</th><th className="pr-3">Evaluation</th><th>Elco-Pass</th></tr></thead>
          <tbody>
            {rows.map((c) => {
              const a = appById.get(c.application_id); const o = onbBy.get(c.application_id); const s = c.interview_slot_id ? slotBy.get(c.interview_slot_id) : null;
              const ev = evals.filter((e) => e.application_id === c.application_id);
              return (
                <tr key={c.application_id} className="border-t border-[#EEF1F5] align-top">
                  <td className="py-2 pr-3"><Link className={linkCls} href={`/os/recruitment/${c.application_id}`}>{a?.full_name ?? "—"}</Link>{isAdmin && <span className={cn("block text-xs", muted)}>{a?.email}</span>}{c.phase1_note && <span className={cn("block max-w-[220px] text-xs", muted)}>{c.phase1_note}</span>}</td>
                  <td className="pr-3">{divName(c.assigned_division_id)}<Select ariaLabel="Allocated role" value={c.assigned_role ?? ""} onChange={(v) => upd(c.application_id, { assigned_role: v || null })} placeholder="No role" options={rolesFor(c.assigned_division_id).map((r) => ({ value: r.key, label: r.title }))} className="mt-1 w-48" /></td>
                  <td className="pr-3">{lifecycleStep(c)}</td>
                  <td className="pr-3"><Select ariaLabel="Founder session" value={c.phase1_status} onChange={(v) => upd(c.application_id, { phase1_status: v })} options={Object.entries(PHASE1_LABEL).map(([value, label]) => ({ value, label }))} className="w-36" /></td>
                  <td className="pr-3"><Select ariaLabel="WhatsApp group" value={c.whatsapp_status} onChange={(v) => upd(c.application_id, { whatsapp_status: v })} options={Object.entries(WHATSAPP_LABEL).map(([value, label]) => ({ value, label }))} className="w-32" /></td>
                  <td className="pr-3">{c.no_slot_works ? <Badge tone="amber">None fit</Badge> : `${votesBy.get(c.application_id)?.length ?? 0}`}</td>
                  <td className="pr-3">{INTERVIEW_STATUS_LABEL[c.interview_status] ?? c.interview_status}{s ? <span className={cn("block text-xs", muted)}>{fmtDateTime(s.starts_at)}</span> : null}{c.alt_arrangement ? <span className={cn("block text-xs", muted)}>{c.interview_kind}: {c.alt_arrangement}</span> : null}<span className="block text-xs font-medium" data-testid="os-cand-format">{FORMAT_LABEL[formatOf(c) ?? "none"]}</span>{formatOf(c) === "video" ? <span className={cn("block text-xs", c.video_submitted_at ? "text-[#22663F]" : muted)}>{c.video_submitted_at ? <Link className={linkCls} href={`/os/recruitment/${c.application_id}#video`}>{VIDEO_STATUS_LABEL[videoStatus(c, ev.some((e) => e.kind === "interview" && !!e.recommendation))]}</Link> : VIDEO_STATUS_LABEL[videoStatus(c)]}</span> : null}
                    {(c.interview_status === "confirmed") && <button type="button" className={cn(btn, "mt-1 min-h-7 px-2 text-xs")} onClick={() => upd(c.application_id, { interview_status: "completed" })}>Mark done</button>}</td>
                  <td className="pr-3">{ev.length ? ev.map((e) => <span key={e.author_person_id} className="block text-xs">{personLabel(people, e.author_person_id)}: {({ strongly_recommended: "Strongly recommended", recommended: "Recommended", further_consideration: "Further consideration", not_recommended: "Not recommended", advance: "Recommend", hold: "Maybe", decline: "Don't recommend" } as Record<string, string>)[e.recommendation ?? ""] ?? "draft"}</span>) : <span className={muted}>Pending</span>}</td>
                  <td>{o ? `${[o.profile, o.directory_public || o.connect_public, o.connections > 0].filter(Boolean).length + 1}/4` : <span className={muted}>no account</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className={cn("mt-2 text-xs", muted)}>Founder session and WhatsApp are recorded by hand (from email replies and the group&apos;s member list): &ldquo;Not verified&rdquo; means nobody has checked yet, not that they haven&apos;t joined. Missing the founder session never changes the stage.</p>
    </Section>
  );
}

// The interview kit managers use in every session: the 45-minute plan, the rules, the question banks, the case cards,
// the rubric and the video alternative. The same content is in the manager PDF guide.
function Kit({ roles }: { roles: typeof ROLES }) {
  return (
    <div className="space-y-6" data-testid="os-interview-kit">
      <Section title={`${SESSION_MINUTES}-minute group session (max ${MAX_GROUP} candidates)`}>
        <ol className="space-y-1.5 text-sm">{SESSION_PLAN.map(([t, a, d]) => <li key={t} className="grid gap-1 sm:grid-cols-[110px_200px_1fr]"><span className="font-mono text-xs text-[#3A4B60]">{t}</span><span className="font-medium">{a}</span><span className={muted}>{d}</span></li>)}</ol>
      </Section>
      <Section title="Rules (read them out at the start)">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li><b>60 seconds per answer</b>, with a visible timer. At 60 seconds: &ldquo;Thank you. I&apos;ll have to stop you there so we can give everyone equal time.&rdquo;</li>
          <li><b>No follow-up questions, hints or coaching.</b> Incomplete answers are noted in the evaluation.</li>
          <li><b>Equal opportunity:</b> same number of questions, comparable difficulty, a question about each person&apos;s allocated role.</li>
          <li><b>Individual case cards:</b> every candidate gets their own case; nobody answers someone else&apos;s.</li>
          <li><b>No public evaluation:</b> never say who did better; evaluate privately on the candidate page within 24 hours.</li>
          <li>Candidates: on time, real name in Zoom, microphone muted when not speaking, camera on if possible. Technical problems are never held against them: note it and arrange a fair alternative.</li>
        </ul>
      </Section>
      <Section title="General questions (all roles)">
        <ul className="space-y-2 text-sm">{GENERAL_QUESTIONS.map((q) => <li key={q.text}><Badge tone="neutral">{q.area}</Badge> {q.text}<span className={cn("block text-xs", muted)}>Look for: {q.look}</span></li>)}</ul>
      </Section>
      {roles.map((r) => (
        <Section key={r.key} title={r.title} id={`role-${r.key}`}>
          <p className={cn("mb-2 text-sm", muted)}>{r.summary}</p>
          <ol className="list-decimal space-y-2 pl-5 text-sm">{r.questions.map((q) => <li key={q.text}><Badge tone="neutral">{q.area}</Badge> {q.text}<span className={cn("block text-xs", muted)}>Look for: {q.look}</span></li>)}</ol>
          <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-[#66768A]">Case cards (one per candidate)</h3>
          <ul className="mt-1 grid gap-2 md:grid-cols-2">{r.cases.map((c, i) => <li key={c} className={cn(panel, "p-2.5 text-sm")}><span className="font-semibold">Case {String.fromCharCode(65 + i)}.</span> {c}</li>)}</ul>
        </Section>
      ))}
      <Section title="Scoring rubric (1–5 per criterion)">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead><tr className={cn("text-left text-xs", muted)}><th className="py-2 pr-3">Criterion</th><th className="pr-3">Weight</th><th className="pr-3">1</th><th className="pr-3">3</th><th>5</th></tr></thead>
            <tbody>{RUBRIC.map((c) => <tr key={c.key} className="border-t border-[#EEF1F5] align-top"><td className="py-2 pr-3 font-medium">{c.label}</td><td className="pr-3">{c.weight}%</td><td className="pr-3">{c.one}</td><td className="pr-3">{c.three}</td><td>{c.five}</td></tr>)}</tbody>
          </table>
        </div>
        <p className={cn("mt-2 text-xs", muted)}>Judge potential and learning ability, not years of experience or polish of English: is their communication enough for the role?</p>
      </Section>
      <Section title="Video interview (equal format, up to 7 minutes)">
        <ol className="list-decimal space-y-1 pl-5 text-sm">{VIDEO_SECTIONS.map((v) => <li key={v.n}><b>{v.title}</b> <span className={muted}>({v.seconds} s)</span>. {v.n === "3" ? "Their role question (below)." : v.n === "4" ? "Their own case study, shown only to them." : v.prompt}</li>)}</ol>
        <p className={cn("mt-2 text-xs", muted)}>Candidates choose the video format themselves in their dashboard (or you set it under Schedule → Need an alternative → Video). Opening their case fixes the format as video. They upload privately (MP4/MOV, max 7 minutes, 250 MB); watch it on the candidate&apos;s page and score it with the same rubric. Several takes and simple cuts are allowed; don&apos;t reward production polish.</p>
        <ul className="mt-2 space-y-1 text-sm">{Object.entries(VIDEO_ROLE_QUESTIONS).map(([k, q]) => <li key={k}><b>{ROLE_BY_KEY[k]?.title ?? k}:</b> {q}</li>)}</ul>
      </Section>
    </div>
  );
}
