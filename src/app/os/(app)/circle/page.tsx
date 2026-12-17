"use client";

import { useState } from "react";
import { useDirectory, useQuery } from "@/components/os/data";
import { RecordSheet } from "@/components/os/records";
import { Badge, Empty, ErrorLine, KeyValue, Loading, PageTitle, RowList, Select, Stat, linkCls, muted } from "@/components/os/ui";
import { fmtDate, fmtDateTime, personLabel } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Cohort = { id: string; title: string; status: string; starts_on: string | null; capacity: number | null; platform: string | null; concept_doc_url: string | null; registration_url: string | null; owner_person_id: string | null; notes: string | null };
type Session = { id: number; cohort_id: string; week: number; session_no: number; kind: string; week_theme: string | null; title: string; focus: string | null; activity: string | null; starts_at: string | null; duration_min: number; facilitator: string | null; pic_person_id: string | null; ops_person_id: string | null; status: string; comms_status: string; meeting_url: string | null; registrants: number | null; attendees: number | null; feedback_score: number | null; feedback_note: string | null; proposal_note: string | null; version: number; updated_by: string | null; updated_at: string };

// /os/circle: IELS Circle, planned together by People (curriculum, facilitators, community) and Operations (schedule,
// platform, logistics). Each session is one shared record; a save that would overwrite someone else's newer edit is
// refused (version check) instead of silently replacing it. The concept doc stays the source for the programme design.
export default function CirclePage() {
  const dir = useDirectory();
  const cohorts = useQuery<Cohort[]>((s) => s.from("os_circle_cohorts").select("*").order("created_at", { ascending: false }), []);
  const [cohort, setCohort] = useState("");
  const cur = (cohorts.data ?? []).find((c) => c.id === cohort) ?? cohorts.data?.[0];
  const sessions = useQuery<Session[]>((s) => cur ? s.from("os_circle_sessions").select("*").eq("cohort_id", cur.id).order("session_no") : Promise.resolve({ data: [], error: null }), [cur?.id]);
  const [open, setOpen] = useState<Session | null>(null);
  const [editCohort, setEditCohort] = useState(false);
  if (cohorts.loading && !cohorts.data) return <Loading />;
  if (!cur) return <div><PageTitle title="IELS Circle" /><Empty title="No Circle cohort yet" /></div>;
  const people = dir?.peopleById ?? new Map();
  const ss = sessions.data ?? [];
  const fields = [
    { key: "title", label: "Session title", required: true }, { key: "week_theme", label: "Week theme" }, { key: "focus", label: "Focus", kind: "textarea" as const }, { key: "activity", label: "Activity" },
    { key: "starts_at", label: "Starts (date and time, WIB)", hint: "e.g. 2027-01-13T20:00:00+07:00" }, { key: "duration_min", label: "Duration (minutes)" },
    { key: "facilitator", label: "Facilitator / speaker" }, { key: "pic_person_id", label: "People PIC", kind: "person" as const }, { key: "ops_person_id", label: "Operations PIC", kind: "person" as const },
    { key: "status", label: "Status", kind: "select" as const, required: true, options: [{ value: "proposed", label: "Proposed" }, { value: "confirmed", label: "Confirmed" }, { value: "done", label: "Done" }, { value: "cancelled", label: "Cancelled" }] },
    { key: "comms_status", label: "Announcements", kind: "select" as const, required: true, options: [{ value: "not_started", label: "Not started" }, { value: "drafted", label: "Drafted" }, { value: "announced", label: "Announced" }, { value: "reminder_sent", label: "Reminder sent" }] },
    { key: "meeting_url", label: "Meeting link (https://…)" }, { key: "registrants", label: "Registrants" }, { key: "attendees", label: "Attendees" },
    { key: "feedback_score", label: "Feedback score (1–5)" }, { key: "feedback_note", label: "Feedback notes", kind: "textarea" as const }, { key: "proposal_note", label: "Open questions / proposals", kind: "textarea" as const },
    { key: "version", label: "Version (don't change)", hint: "Used to stop two people overwriting each other." },
  ];
  return (
    <div data-testid="os-circle">
      <PageTitle title="IELS Circle" description="Shared programme plan for People and Operations: sessions, owners, schedule, announcements and attendance."
        actions={(cohorts.data?.length ?? 0) > 1 ? <Select ariaLabel="Cohort" value={cur.id} onChange={setCohort} options={(cohorts.data ?? []).map((c) => ({ value: c.id, label: c.title }))} /> : undefined} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Sessions confirmed" value={`${ss.filter((s) => s.status === "confirmed" || s.status === "done").length}/${ss.length}`} />
        <Stat label="Without a facilitator" value={ss.filter((s) => !s.facilitator && s.status !== "cancelled").length} tone={ss.some((s) => !s.facilitator) ? "amber" : undefined} />
        <Stat label="Attendees so far" value={ss.reduce((n, s) => n + (s.attendees ?? 0), 0)} />
        <Stat label="Capacity per session" value={cur.capacity ?? "—"} />
      </div>
      <div className="mb-4 text-sm">
        <KeyValue items={[{ label: "Cohort", value: <button type="button" className={linkCls} onClick={() => setEditCohort(true)}>{cur.title} · {cur.status}</button> }, { label: "Starts", value: fmtDate(cur.starts_on) }, { label: "Platform", value: cur.platform ?? "—" },
          { label: "Owner", value: personLabel(people, cur.owner_person_id, "—") }, { label: "Concept", value: cur.concept_doc_url ? <a className={linkCls} href={cur.concept_doc_url} target="_blank" rel="noopener noreferrer">Concept document</a> : "—" }]} />
      </div>
      <ErrorLine message={sessions.error} />
      <RowList rows={ss} rowKey={(s) => String(s.id)} testId="os-circle-sessions"
        columns={[
          { key: "n", label: "#", className: "w-14", render: (s) => `W${s.week} ${s.kind}` },
          { key: "t", label: "Session", primary: true, render: (s) => <button type="button" className="text-left font-medium hover:underline" onClick={() => setOpen(s)}>{s.title}</button> },
          { key: "w", label: "When", render: (s) => s.starts_at ? fmtDateTime(s.starts_at) : <span className={muted}>Not scheduled</span> },
          { key: "f", label: "Facilitator", render: (s) => s.facilitator ?? "—" },
          { key: "p", label: "People / Ops", render: (s) => `${personLabel(people, s.pic_person_id, "—")} / ${personLabel(people, s.ops_person_id, "—")}` },
          { key: "s", label: "Status", render: (s) => <Badge tone={s.status === "confirmed" || s.status === "done" ? "green" : s.status === "cancelled" ? "red" : "amber"}>{s.status}</Badge> },
          { key: "a", label: "Comms", render: (s) => s.comms_status.replace("_", " ") },
        ]} />
      <p className={cn("mt-2 text-xs", muted)}>Times in the concept are proposals until confirmed. The public Circle page computes its own schedule and is not changed from here.</p>
      <RecordSheet open={!!open} title={open ? `Week ${open.week} · Session ${open.kind}` : "Session"} table="os_circle_sessions" record={open as unknown as Record<string, unknown> | null} fields={fields}
        onClose={() => setOpen(null)} onSaved={() => { setOpen(null); sessions.reload(); }} />
      <RecordSheet open={editCohort} title={cur.title} table="os_circle_cohorts" record={cur as unknown as Record<string, unknown>}
        fields={[{ key: "title", label: "Title", required: true }, { key: "status", label: "Status", kind: "select" as const, required: true, options: ["planning", "open", "running", "completed", "cancelled"] }, { key: "starts_on", label: "Starts", kind: "date" as const },
          { key: "capacity", label: "Capacity" }, { key: "platform", label: "Platform" }, { key: "owner_person_id", label: "Owner", kind: "person" as const }, { key: "concept_doc_url", label: "Concept doc" }, { key: "registration_url", label: "Registration link" }, { key: "notes", label: "Notes", kind: "textarea" as const }]}
        onClose={() => setEditCohort(false)} onSaved={() => { setEditCohort(false); cohorts.reload(); }} />
    </div>
  );
}
