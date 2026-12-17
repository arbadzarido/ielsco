"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ExternalLink, Plus } from "lucide-react";
import { useDirectory, useQuery } from "@/components/os/data";
import { RecordSheet } from "@/components/os/records";
import { Badge, Empty, ErrorLine, Loading, PageTitle, RowList, Stat, Tabs, btn, btnPrimary, input, linkCls, muted } from "@/components/os/ui";
import { fmtDate, personLabel, todayJakarta } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Story = { id: string; title: string | null; status: string; author_name: string | null; slug: string | null; publication_authorized: boolean; published_at: string | null; os_stage: string | null; subject_type: string | null; subject_person_id: string | null; nominated_by: string | null; pic_person_id: string | null; achievement: string | null; materials_url: string | null; interview_status: string | null; consent_status: string; consent_scope: string | null; consent_evidence_url: string | null; editorial_reviewer: string | null; instagram_url: string | null; instagram_published_on: string | null; target_month: string | null; content_item_id: string | null; updated_at: string };
type Opp = { id: string; title: string | null; organizer: string | null; category: string | null; deadline: string | null; status: string; official_url: string | null; audience: string | null; pic_person_id: string | null; announcement_status: string; announced_on: string | null; announcement_url: string | null; content_item_id: string | null; os_notes: string | null };

export const STORY_STAGES = [
  { value: "nominated", label: "Nominated" }, { value: "gathering", label: "Gathering material" }, { value: "interview", label: "Interview" }, { value: "drafting", label: "Drafting" },
  { value: "editorial_review", label: "Editorial review" }, { value: "approved", label: "Approved" }, { value: "published", label: "Published" }, { value: "declined", label: "Declined" },
];
const CONSENT = [{ value: "not_requested", label: "Not requested" }, { value: "requested", label: "Requested" }, { value: "granted", label: "Granted" }, { value: "declined", label: "Declined" }, { value: "withdrawn", label: "Withdrawn" }];
const SITE = "https://www.ielsco.com/dashboard/admin";

// /os/stories: People's member stories and opportunities, on the same records as the website's admin (no copies).
// Stories carry the nomination → consent → editorial → approval → publication workflow; the database refuses to publish
// a story (or attach an Instagram link) without recorded consent. Writing and layout stay in the website editor.
function StoriesInner() {
  const tab = useSearchParams().get("tab") === "opportunities" ? "opportunities" : "stories";
  return (
    <div data-testid="os-stories">
      <PageTitle title="Member stories & opportunities" description="People's editorial pipeline and opportunity announcements, linked to the website records." />
      <Tabs label="Section" current={tab} hrefFor={(k) => `/os/stories?tab=${k}`} tabs={[{ key: "stories", label: "Member stories" }, { key: "opportunities", label: "Opportunities" }]} />
      {tab === "stories" ? <Stories /> : <Opportunities />}
    </div>
  );
}
export default function StoriesPage() { return <Suspense fallback={<Loading />}><StoriesInner /></Suspense>; }

function Stories() {
  const dir = useDirectory();
  const rows = useQuery<Story[]>((s) => s.from("member_stories").select("id, title, status, author_name, slug, publication_authorized, published_at, os_stage, subject_type, subject_person_id, nominated_by, pic_person_id, achievement, materials_url, interview_status, consent_status, consent_scope, consent_evidence_url, editorial_reviewer, instagram_url, instagram_published_on, target_month, content_item_id, updated_at").eq("kind", "story").order("updated_at", { ascending: false }), []);
  const target = useQuery<number | null>((s) => s.rpc("os_target", { p_key: "people_member_stories_monthly", p_scope: "all", p_on: todayJakarta() }), []);
  const [open, setOpen] = useState<Story | "new" | null>(null);
  const [stage, setStage] = useState("");
  if (rows.loading && !rows.data) return <Loading />;
  if (rows.error && !rows.data?.length) return <Empty title="Not shared with you" body="Member stories are managed by People, managers and founders." />;
  const month = todayJakarta().slice(0, 7);
  const publishedThisMonth = (rows.data ?? []).filter((r) => (r.published_at ?? "").slice(0, 7) === month || (r.instagram_published_on ?? "").slice(0, 7) === month).length;
  const list = (rows.data ?? []).filter((r) => !stage || r.os_stage === stage);
  const fields = [
    { key: "title", label: "Working title", required: true }, { key: "author_name", label: "Member featured (as shown publicly)" },
    { key: "subject_type", label: "Who", kind: "select" as const, options: [{ value: "internal", label: "IELSco team member" }, { value: "circle", label: "IELS Circle / community member" }, { value: "external", label: "Alumni / external" }] },
    { key: "subject_person_id", label: "Team member (if internal)", kind: "person" as const }, { key: "nominated_by", label: "Nominated by" },
    { key: "pic_person_id", label: "People PIC", kind: "person" as const }, { key: "achievement", label: "Achievement or story angle", kind: "textarea" as const },
    { key: "os_stage", label: "Stage", kind: "select" as const, required: true, options: STORY_STAGES },
    { key: "interview_status", label: "Interview", kind: "select" as const, options: [{ value: "not_needed", label: "Not needed" }, { value: "to_schedule", label: "To schedule" }, { value: "scheduled", label: "Scheduled" }, { value: "done", label: "Done" }] },
    { key: "materials_url", label: "Materials folder (https://…)" },
    { key: "consent_status", label: "Consent", kind: "select" as const, required: true, options: CONSENT, hint: "Required as Granted before publication on the website or Instagram." },
    { key: "consent_scope", label: "Consent covers", hint: "e.g. website + Instagram, photo and name" }, { key: "consent_evidence_url", label: "Consent evidence (form, email or chat screenshot link)" },
    { key: "editorial_reviewer", label: "Editorial reviewer" }, { key: "target_month", label: "Target month", kind: "date" as const },
    { key: "instagram_url", label: "Instagram post (https://…)" }, { key: "instagram_published_on", label: "Instagram date", kind: "date" as const },
  ];
  const cur = open && open !== "new" ? open : null;
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Published this month" value={`${publishedThisMonth}${target.data != null ? ` / ${target.data}` : ""}`} tone={target.data != null && publishedThisMonth < Number(target.data) ? "amber" : undefined} />
        <Stat label="In the pipeline" value={(rows.data ?? []).filter((r) => r.os_stage && !["published", "declined"].includes(r.os_stage)).length} />
        <Stat label="Waiting for consent" value={(rows.data ?? []).filter((r) => r.consent_status === "requested").length} />
        <Stat label="Published (all time)" value={(rows.data ?? []).filter((r) => r.status === "published").length} />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select className={cn(input, "w-auto")} value={stage} onChange={(e) => setStage(e.target.value)} aria-label="Stage"><option value="">All stages</option>{STORY_STAGES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
        <button type="button" className={btnPrimary} onClick={() => setOpen("new")}><Plus size={15} aria-hidden="true" />Nominate a story</button>
        <a className={btn} href={`${SITE}/stories`} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} aria-hidden="true" />Website editor</a>
      </div>
      <RowList rows={list} rowKey={(r) => r.id} testId="os-stories-list"
        columns={[
          { key: "t", label: "Story", primary: true, render: (r) => <button type="button" className="text-left font-medium hover:underline" onClick={() => setOpen(r)}>{r.title || "(untitled)"}</button> },
          { key: "m", label: "Member", render: (r) => r.author_name || personLabel(dir?.peopleById ?? new Map(), r.subject_person_id, "—") },
          { key: "s", label: "Stage", render: (r) => <Badge tone={r.os_stage === "published" ? "green" : r.os_stage === "declined" ? "red" : "blue"}>{STORY_STAGES.find((s) => s.value === r.os_stage)?.label ?? r.os_stage ?? "—"}</Badge> },
          { key: "c", label: "Consent", render: (r) => <Badge tone={r.consent_status === "granted" ? "green" : ["declined", "withdrawn"].includes(r.consent_status) ? "red" : "amber"}>{CONSENT.find((c) => c.value === r.consent_status)?.label}</Badge> },
          { key: "p", label: "PIC", render: (r) => personLabel(dir?.peopleById ?? new Map(), r.pic_person_id, "—") },
          { key: "l", label: "Links", render: (r) => <span className="flex gap-2">{r.status === "published" && r.slug ? <a className={linkCls} href={`https://www.ielsco.com/stories/${r.slug}`} target="_blank" rel="noopener noreferrer">web</a> : null}{r.instagram_url ? <a className={linkCls} href={r.instagram_url} target="_blank" rel="noopener noreferrer">IG</a> : null}</span> },
        ]} />
      <ErrorLine message={rows.error} />
      <p className={cn("mt-2 text-xs", muted)}>Publishing on the website still happens in the website editor; it refuses to publish without consent recorded here. Nothing is deleted from the website&apos;s story history.</p>
      <RecordSheet open={!!open} title={cur ? cur.title ?? "Story" : "Nominate a story"} table="member_stories" record={cur as unknown as Record<string, unknown> | null} fields={fields}
        defaults={{ kind: "story", status: "draft", os_stage: "nominated", consent_status: "not_requested", section: "member" }}
        onClose={() => setOpen(null)} onSaved={() => { setOpen(null); rows.reload(); }} />
    </>
  );
}

function Opportunities() {
  const dir = useDirectory();
  const rows = useQuery<Opp[]>((s) => s.from("opportunities").select("id, title, organizer, category, deadline, status, official_url, audience, pic_person_id, announcement_status, announced_on, announcement_url, content_item_id, os_notes").order("deadline", { ascending: true, nullsFirst: false }), []);
  const [open, setOpen] = useState<Opp | null>(null);
  if (rows.loading && !rows.data) return <Loading />;
  const fields = [
    { key: "audience", label: "Share with", kind: "select" as const, options: [{ value: "internal", label: "Team" }, { value: "circle", label: "IELS Circle" }, { value: "external", label: "Public" }, { value: "all", label: "Everyone" }] },
    { key: "pic_person_id", label: "PIC", kind: "person" as const },
    { key: "announcement_status", label: "Announcement", kind: "select" as const, required: true, options: [{ value: "not_planned", label: "Not planned" }, { value: "planned", label: "Planned" }, { value: "announced", label: "Announced" }] },
    { key: "announced_on", label: "Announced on", kind: "date" as const }, { key: "announcement_url", label: "Announcement link (https://…)" },
    { key: "content_item_id", label: "Content item (MKT-…)", hint: "Optional, to link the post in the content tracker" }, { key: "os_notes", label: "Notes", kind: "textarea" as const },
  ];
  return (
    <>
      <div className="mb-3 flex gap-2"><a className={btn} href={`${SITE}/opportunities`} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} aria-hidden="true" />Add or edit on the website</a></div>
      <RowList rows={rows.data ?? []} rowKey={(r) => r.id} testId="os-opportunities"
        columns={[
          { key: "t", label: "Opportunity", primary: true, render: (r) => <button type="button" className="text-left font-medium hover:underline" onClick={() => setOpen(r)}>{r.title}</button> },
          { key: "o", label: "Organiser", render: (r) => r.organizer ?? "—" },
          { key: "d", label: "Deadline", render: (r) => fmtDate(r.deadline) },
          { key: "s", label: "Website", render: (r) => <Badge tone={r.status === "published" ? "green" : "neutral"}>{r.status}</Badge> },
          { key: "a", label: "Announcement", render: (r) => <Badge tone={r.announcement_status === "announced" ? "green" : r.announcement_status === "planned" ? "blue" : "neutral"}>{r.announcement_status.replace("_", " ")}</Badge> },
          { key: "p", label: "PIC", render: (r) => personLabel(dir?.peopleById ?? new Map(), r.pic_person_id, "—") },
        ]} />
      <ErrorLine message={rows.error} />
      <RecordSheet open={!!open} title={open?.title ?? "Opportunity"} table="opportunities" record={open as unknown as Record<string, unknown> | null} fields={fields} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); rows.reload(); }} />
    </>
  );
}
