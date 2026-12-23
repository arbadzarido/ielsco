"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useOsMe } from "@/components/os/OsProvider";
import { useDirectory, useQuery } from "@/components/os/data";
import { NewContentButton, STAGES, STAGE_ORDER } from "@/components/os/content-flow";
import { usePillars } from "@/components/os/content-workflow";
import { Badge, ErrorLine, Loading, PageTitle, Select, Stat, Tabs, input, linkCls, muted } from "@/components/os/ui";
import { fmtDate, personLabel, todayJakarta } from "@/lib/os/meta";
import { type ChannelRow, PLATFORMS } from "@/lib/os/content";
import { ChannelSummary } from "@/components/os/content-channels";
import { cn } from "@/lib/utils";

// The content tracker: one row per content item in the review workflow (os_content_tracker), from brief to proof of
// publication. Same records as the calendar, Creative's queue and Growth's distribution.
type Row = { id: string; title: string; company_code: string; project_id: string | null; campaign: string | null; pillar_id: number | null; channel: string | null; format: string | null;
  workflow_stage: string; creator_person_id: string | null; reviewer_person_id: string | null; creative_person_id: string | null; growth_person_id: string | null;
  creative_due: string | null; planned_publish_date: string | null; published_link: string | null; brief_version: number; delivery_round: number; brief_doc_url: string | null;
  drive_folder_url: string | null; next_action: string; latest_file_url: string | null; stage_changed_at: string | null; channel_plan: ChannelRow[] | null; publish_at: string | null };
const VIEWS = [{ key: "active", label: "Active" }, { key: "mine", label: "Needs my action" }, { key: "review", label: "In review" }, { key: "creative", label: "Creative queue" }, { key: "growth", label: "Publishing" }, { key: "all", label: "All" }];

export default function ContentTrackerPage() {
  const params = useSearchParams();
  const view = VIEWS.some((v) => v.key === params.get("view")) ? params.get("view")! : "active";
  const { me } = useOsMe();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const pillars = usePillars();
  const rows = useQuery<Row[]>((s) => s.from("os_content_tracker").select("*").order("planned_publish_date", { nullsFirst: false }).limit(1000), []);
  const projects = useQuery<{ id: string; name: string }[]>((s) => s.from("os_projects").select("id, name"), []);
  const pname = new Map((projects.data ?? []).map((p) => [p.id, p.name]));
  const [f, setF] = useState<Record<string, string>>({});
  const today = todayJakarta();
  const me_ = me.person.id;
  const all = useMemo(() => rows.data ?? [], [rows.data]);
  const live = (r: Row) => (r.publish_at ? Date.parse(r.publish_at) <= Date.now() : !!r.planned_publish_date && r.planned_publish_date < today);
  const mine = (r: Row) => (["draft", "brief_revision"].includes(r.workflow_stage) && r.creator_person_id === me_) || (["brief_review", "delivery_review", "brief_approved"].includes(r.workflow_stage) && (r.reviewer_person_id === me_))
    || (["assigned", "in_production", "delivery_revision"].includes(r.workflow_stage) && r.creative_person_id === me_) || ((r.workflow_stage === "final_approved" || (r.workflow_stage === "scheduled" && live(r))) && r.growth_person_id === me_);
  const list = all.filter((r) => {
    if (view === "active" && ["published", "rejected", "cancelled"].includes(r.workflow_stage)) return false;
    if (view === "mine" && !mine(r)) return false;
    if (view === "review" && !["brief_review", "delivery_review"].includes(r.workflow_stage)) return false;
    if (view === "creative" && !["assigned", "in_production", "delivery_revision", "delivery_review"].includes(r.workflow_stage)) return false;
    if (view === "growth" && !["final_approved", "scheduled"].includes(r.workflow_stage)) return false;
    if (f.project && r.project_id !== f.project) return false;
    if (f.stage && r.workflow_stage !== f.stage) return false;
    if (f.platform && r.channel !== f.platform && !(r.channel_plan ?? []).some((x) => x.channel === f.platform && x.status !== "skipped")) return false;
    if (f.pic && ![r.creator_person_id, r.reviewer_person_id, r.creative_person_id, r.growth_person_id].includes(f.pic)) return false;
    if (f.brand && r.company_code !== f.brand) return false;
    if (f.q && !`${r.id} ${r.title}`.toLowerCase().includes(f.q.toLowerCase())) return false;
    return true;
  });
  const count = (st: string[]) => all.filter((r) => st.includes(r.workflow_stage)).length;
  const late = (r: Row) => (r.creative_due && r.creative_due < today && ["assigned", "in_production", "delivery_revision"].includes(r.workflow_stage)) || (r.planned_publish_date && r.planned_publish_date < today && !["published", "rejected", "cancelled"].includes(r.workflow_stage));
  const staff = (dir?.people ?? []).filter((p) => p.status === "active" && p.org_role !== "guest");

  return (
    <div>
      <PageTitle title="Content" description="Every piece of content from brief to published post: Marketing brief and review, Creative production and review, Growth distribution and proof. One record each, shared with the calendar." actions={<NewContentButton />} />
      <Tabs label="Content views" tabs={VIEWS} current={view} hrefFor={(k) => `/os/content?view=${k}`} />
      <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-7">
        <Stat label="Draft or revising brief" value={count(["draft", "brief_revision"])} />
        <Stat label="Brief in review" value={count(["brief_review"])} tone={count(["brief_review"]) ? "amber" : undefined} />
        <Stat label="With Creative" value={count(["brief_approved", "assigned", "in_production", "delivery_revision"])} />
        <Stat label="Delivery in review" value={count(["delivery_review"])} tone={count(["delivery_review"]) ? "amber" : undefined} />
        <Stat label="Ready to schedule" value={count(["final_approved"])} />
        <Stat label="Scheduled" value={count(["scheduled"])} />
        <Stat label="Published" value={count(["published"])} />
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        <input value={f.q ?? ""} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Search" aria-label="Search content" className={cn(input, "w-48")} />
        <Select ariaLabel="Brand" value={f.brand ?? ""} onChange={(v) => setF({ ...f, brand: v })} placeholder="All brands" className="w-auto" options={[{ value: "IEL", label: "IELSco" }, { value: "ELC", label: "Elco AI" }, { value: "HQ", label: "Joint" }]} />
        <Select ariaLabel="Project" value={f.project ?? ""} onChange={(v) => setF({ ...f, project: v })} placeholder="All projects" className="w-auto" options={(projects.data ?? []).map((p) => ({ value: p.id, label: p.name }))} />
        <Select ariaLabel="Stage" value={f.stage ?? ""} onChange={(v) => setF({ ...f, stage: v })} placeholder="Any stage" className="w-auto" options={STAGE_ORDER.map((s) => ({ value: s, label: STAGES[s].label }))} />
        <Select ariaLabel="Platform" value={f.platform ?? ""} onChange={(v) => setF({ ...f, platform: v })} placeholder="Any platform" className="w-auto" options={PLATFORMS} />
        <Select ariaLabel="PIC" value={f.pic ?? ""} onChange={(v) => setF({ ...f, pic: v })} placeholder="Any PIC" className="w-auto" options={staff.map((p) => ({ value: p.id, label: p.short_name || p.full_name }))} />
      </div>
      <ErrorLine message={rows.error} />
      {rows.loading && !rows.data ? <Loading /> : (
        <div className="overflow-x-auto rounded-xl border border-[#E6E9EE] bg-white" data-testid="os-content-tracker">
          <table className="w-full min-w-[1420px] border-collapse text-[13px]">
            <thead><tr>{["Content", "Project / pillar", "Stage", "Marketing", "Reviewer", "Creative", "Growth", "Creative due", "Publish", "Where", "Next action", "Links"].map((h) => (
              <th key={h} className="border-b border-[#DDE2E8] bg-[#F7F8FA] px-2.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-[#66768A]">{h}</th>))}</tr></thead>
            <tbody>
              {list.map((r) => {
                const st = STAGES[r.workflow_stage] ?? { label: r.workflow_stage, tone: "neutral" as const };
                const pl = (pillars.data ?? []).find((p) => p.id === r.pillar_id);
                return (
                  <tr key={r.id} className={cn("align-top hover:bg-[#FAFBFC]", late(r) && "bg-[#FFF8F8]")} data-testid="os-content-row">
                    <td className="border-b border-[#EEF1F5] px-2.5 py-2"><Link href={`/os/content/${r.id}`} className={cn(linkCls, "font-medium")}>{r.title}</Link><span className={cn("block text-[11px]", muted)}>{r.id} · {r.channel ?? "—"} · {r.format ?? "—"}</span></td>
                    <td className="border-b border-[#EEF1F5] px-2.5 py-2 text-xs">{r.project_id ? pname.get(r.project_id) ?? r.project_id : "—"}<span className={cn("block", muted)}>{pl ? `${pl.code} · ${pl.name}` : "No pillar"}</span></td>
                    <td className="border-b border-[#EEF1F5] px-2.5 py-2"><Badge tone={st.tone}>{st.label}</Badge>{r.delivery_round > 0 && <span className={cn("block text-[11px]", muted)}>round {r.delivery_round}</span>}</td>
                    <td className="border-b border-[#EEF1F5] px-2.5 py-2">{personLabel(people, r.creator_person_id)}</td>
                    <td className="border-b border-[#EEF1F5] px-2.5 py-2">{personLabel(people, r.reviewer_person_id, "—")}</td>
                    <td className="border-b border-[#EEF1F5] px-2.5 py-2">{personLabel(people, r.creative_person_id, "—")}</td>
                    <td className="border-b border-[#EEF1F5] px-2.5 py-2">{personLabel(people, r.growth_person_id, "—")}</td>
                    <td className={cn("border-b border-[#EEF1F5] px-2.5 py-2 tabular-nums", r.creative_due && r.creative_due < today && "font-medium text-[#A12D2F]")}>{fmtDate(r.creative_due)}</td>
                    <td className="border-b border-[#EEF1F5] px-2.5 py-2 tabular-nums">{fmtDate(r.planned_publish_date)}</td>
                    <td className="border-b border-[#EEF1F5] px-2.5 py-2 text-xs"><ChannelSummary plan={r.channel_plan} /></td>
                    <td className="border-b border-[#EEF1F5] px-2.5 py-2 text-xs">{r.next_action}</td>
                    <td className="border-b border-[#EEF1F5] px-2.5 py-2 text-xs">
                      {r.brief_doc_url && <a href={r.brief_doc_url} target="_blank" rel="noopener noreferrer" className={cn(linkCls, "mr-2")}>Brief v{r.brief_version}</a>}
                      {r.latest_file_url && <a href={r.latest_file_url} target="_blank" rel="noopener noreferrer" className={cn(linkCls, "mr-2")}>Latest file</a>}
                      {r.published_link && <a href={r.published_link} target="_blank" rel="noopener noreferrer" className={linkCls}>Live</a>}
                    </td>
                  </tr>
                );
              })}
              {!list.length && <tr><td colSpan={12} className={cn("px-3 py-8 text-center text-sm", muted)}>No content here. Marketing starts with “New content brief”.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
