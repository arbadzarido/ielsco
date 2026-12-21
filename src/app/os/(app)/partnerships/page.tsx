"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { useDirectory, useQuery } from "@/components/os/data";
import { EntityFeed } from "@/components/os/feed";
import { LinkedDocuments } from "@/components/os/linked-docs";
import { useDefaultCompany } from "@/components/os/pickers";
import { LinkedEvents } from "@/components/os/linked-events";
import { RecordSheet } from "@/components/os/records";
import { TableExport, type ExportColumn } from "@/components/os/table-export";
import { Empty, ErrorLine, Loading, PageTitle, RowList, Select, Tabs, btnPrimary, input, muted, panel } from "@/components/os/ui";
import { EVIDENCE_STATUSES, SENSITIVITIES, WORKSPACES, companyName, fmtDate, personLabel, relativeDue } from "@/lib/os/meta";
import { cn } from "@/lib/utils";
import { PARTNER_CATEGORIES, partnerCategoryLabel } from "@/lib/os/org";
import { CHANNELS, EMAIL_STATUS, LIFECYCLE, PIPELINE_VIEWS, isOpenStage, lifecycleOf, pipelineView } from "@/lib/os/partnerships";
import { STREAMS, streamsLabel } from "@/lib/os/streams";
import { PartnershipLifecycle } from "@/components/os/partnership-lifecycle";
import { StageSelect } from "@/components/os/stage-select";

type Opp = { id: string; company_code: string; division_id: string | null; opportunity_type: string | null; organisation: string; contact: string | null; source: string | null;
  stage: string; evidence_status: string | null; owner_person_id: string | null; estimated_value: number | null; value_basis: string | null; probability: number | null;
  next_action: string | null; follow_up_date: string | null; related_project_id: string | null; outcome: string | null; closed_on: string | null; notes: string | null; sensitivity: string; partner_category: string | null;
  lifecycle_stage: string; streams: string[]; country: string | null; website: string | null; rationale: string | null; contact_name: string | null; contact_role: string | null; contact_department: string | null;
  contact_linkedin: string | null; contact_email: string | null; contact_email_status: string; contact_phone: string | null; channel: string | null; collaboration_concept: string | null; we_offer: string | null; we_need: string | null;
  strategy: string | null; snd: string | null; source_links: string | null; research_notes: string | null; readiness: Record<string, unknown>; last_contacted_on: string | null; drive_folder_url: string | null };
const COLS = "id, company_code, division_id, partner_category, opportunity_type, organisation, contact, source, stage, evidence_status, owner_person_id, estimated_value, value_basis, probability, next_action, follow_up_date, related_project_id, outcome, closed_on, notes, sensitivity, lifecycle_stage, streams, country, website, rationale, contact_name, contact_role, contact_department, contact_linkedin, contact_email, contact_email_status, contact_phone, channel, collaboration_concept, we_offer, we_need, strategy, snd, source_links, research_notes, readiness, last_contacted_on, drive_folder_url";
const OPEN = (s: string) => isOpenStage(s);

export default function PartnershipsPage() {
  const params = useSearchParams();
  const view = params.get("view") === "pipeline" ? "pipeline" : params.get("view") === "category" ? "category" : "list";
  const dir = useDirectory();
  const defCompany = useDefaultCompany();
  const opps = useQuery<Opp[]>((s) => s.from("os_partnerships").select(COLS).order("follow_up_date", { nullsFirst: false }), []);
  const [q, setQ] = useState("");
  const [company, setCompany] = useState("");
  const [stage, setStage] = useState("");
  const [category, setCategory] = useState(params.get("category") ?? "");
  const [project, setProject] = useState(params.get("project") ?? "");
  const [stream, setStream] = useState(params.get("stream")?.toUpperCase() ?? "");
  const [country, setCountry] = useState(params.get("country") ?? "");
  const [preset, setPreset] = useState(params.get("preset") ?? "");
  const presetView = pipelineView(preset);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  const projects = useQuery<{ id: string; name: string; status: string }[]>((s) => s.from("os_projects").select("id, name, status").order("name"), []);
  const projectName = new Map((projects.data ?? []).map((p) => [p.id, p.name]));
  const projectOptions = (projects.data ?? []).filter((p) => !["Completed", "Cancelled"].includes(p.status)).map((p) => ({ value: p.id, label: p.name }));
  const [showClosed, setShowClosed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(params.get("open"));
  const all = opps.data ?? [];
  const countryOptions = [...new Set(all.map((o) => o.country?.trim()).filter((c): c is string => !!c))].sort().map((c) => ({ value: c, label: c }));
  const rows = all.filter((o) => (showClosed || OPEN(o.lifecycle_stage) || presetView?.key === "confirmed") && (!presetView || presetView.match(o, today)) && (!country || (o.country ?? "").trim() === country) && (!company || o.company_code === company) && (!stage || o.lifecycle_stage === stage) && (!stream || (o.streams ?? []).includes(stream))
    && (!category || (o.partner_category ?? "none") === category) && (!project || (o.related_project_id ?? "none") === project)
    && (!q || `${o.id} ${o.organisation} ${o.contact ?? ""} ${o.contact_name ?? ""} ${o.country ?? ""} ${o.opportunity_type ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const editing = all.find((o) => o.id === openId) ?? null;
  const people = dir?.peopleById ?? new Map();

  const fields = [
    { key: "organisation", label: "Organisation", required: true },
    { key: "partner_category", label: "Partnership category", kind: "select" as const, options: PARTNER_CATEGORIES, hint: "Media, Corporate, Academic, Community or Recruitment" },
    { key: "related_project_id", label: "Project", kind: "select" as const, options: projectOptions },
    { key: "opportunity_type", label: "Type", hint: "Sponsor, venue, school, media, institution…" },
    { key: "country", label: "Country" }, { key: "website", label: "Website", hint: "Official site (https://…)" },
    { key: "rationale", label: "Why this partner", kind: "textarea" as const, hint: "The opportunity and why it fits" },
    { key: "contact_name", label: "Contact person", hint: "Only a name found on an official page or given by them. Leave blank if unknown." },
    { key: "contact_role", label: "Contact role" }, { key: "contact_department", label: "Department / office" },
    { key: "contact_email", label: "Professional email", hint: "Never guessed. Personal emails are not stored." },
    { key: "contact_email_status", label: "Email status", kind: "select" as const, options: EMAIL_STATUS, required: true },
    { key: "contact_linkedin", label: "LinkedIn (https://)" }, { key: "contact_phone", label: "Office phone" },
    { key: "channel", label: "Recommended channel", kind: "select" as const, options: CHANNELS },
    { key: "collaboration_concept", label: "Collaboration concept", kind: "textarea" as const },
    { key: "we_offer", label: "What we offer", kind: "textarea" as const }, { key: "we_need", label: "What we need", kind: "textarea" as const },
    { key: "strategy", label: "Strategy", kind: "textarea" as const }, { key: "snd", label: "SND", kind: "textarea" as const, hint: "As the Business team uses it" },
    { key: "next_action", label: "Next action", hint: "The very next step" },
    { key: "follow_up_date", label: "Follow up on", kind: "date" as const },
    { key: "owner_person_id", label: "PIC", kind: "person" as const }, { key: "division_id", label: "Division", kind: "division" as const },
    { key: "evidence_status", label: "Evidence", kind: "select" as const, options: EVIDENCE_STATUSES, hint: "How firm it is. Only 5 is confirmed in writing." },
    { key: "source_links", label: "Sources", kind: "textarea" as const, hint: "Links where each fact was found" },
    { key: "research_notes", label: "Research notes", kind: "textarea" as const, hint: "Including what is still unknown" },
    { key: "contact", label: "Contact (old field)" }, { key: "source", label: "Source" },
    { key: "estimated_value", label: "Estimated value (IDR)", hint: "Only with a basis below." }, { key: "value_basis", label: "Value basis" },
    { key: "outcome", label: "Outcome" }, { key: "closed_on", label: "Closed on", kind: "date" as const },
    { key: "notes", label: "Notes", kind: "textarea" as const }, { key: "sensitivity", label: "Sensitivity", kind: "select" as const, options: SENSITIVITIES, required: true },
  ];

  const label = (list: readonly { value: string; label: string }[], v: string | null) => (v ? list.find((x) => x.value === v)?.label ?? v : "");
  const exportCols: ExportColumn<Opp>[] = [
    { label: "ID", value: (o) => o.id }, { label: "Organisation", value: (o) => o.organisation },
    { label: "Category", value: (o) => (o.partner_category ? partnerCategoryLabel(o.partner_category) : "") }, { label: "Type", value: (o) => o.opportunity_type },
    { label: "Country", value: (o) => o.country }, { label: "Website", value: (o) => o.website },
    { label: "Contact person", value: (o) => o.contact_name }, { label: "Contact role", value: (o) => o.contact_role }, { label: "Department", value: (o) => o.contact_department },
    { label: "Email", value: (o) => o.contact_email, email: true }, { label: "Email status", value: (o) => label(EMAIL_STATUS, o.contact_email_status) },
    { label: "Phone", value: (o) => o.contact_phone }, { label: "LinkedIn", value: (o) => o.contact_linkedin }, { label: "Channel", value: (o) => label(CHANNELS, o.channel) },
    { label: "Stage", value: (o) => lifecycleOf(o.lifecycle_stage).label }, { label: "Project", value: (o) => (o.related_project_id ? projectName.get(o.related_project_id) ?? o.related_project_id : "") },
    { label: "Stream", value: (o) => streamsLabel(o.streams) }, { label: "Company", value: (o) => companyName(o.company_code) },
    { label: "PIC", value: (o) => (o.owner_person_id ? personLabel(people, o.owner_person_id, "") : "") },
    { label: "Next action", value: (o) => o.next_action }, { label: "Follow up on", value: (o) => o.follow_up_date }, { label: "Last contacted", value: (o) => o.last_contacted_on },
  ];

  return (
    <div>
      <PageTitle title="Partnerships" description="Business division pipeline in five categories: media, corporate, academic, community and recruitment. Confidential by default; visible to Business, owners and founders. Communication history is in each record's comments."
        actions={<button type="button" className={btnPrimary} onClick={() => setCreating(true)} data-testid="os-new-opp"><Plus size={16} aria-hidden="true" />Opportunity</button>} />
      <Tabs label="Partnership views" current={view} hrefFor={(k) => `/os/partnerships${k === "list" ? "" : `?view=${k}`}`} tabs={[{ key: "list", label: "List" }, { key: "category", label: "By category" }, { key: "pipeline", label: "Pipeline" }]} />
      <div className="mb-4 grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center">
        <label className="relative col-span-2 md:w-64">
          <span className="sr-only">Search opportunities</span>
          <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8593A3]" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search organisations" className={cn(input, "pl-8")} />
        </label>
        <Select ariaLabel="Saved view" value={preset} onChange={setPreset} options={PIPELINE_VIEWS.map((v) => ({ value: v.key, label: v.label }))} placeholder="All partnerships" className="col-span-2 md:w-72" />
        <Select ariaLabel="Country" value={country} onChange={setCountry} options={countryOptions} placeholder="All countries" className="md:w-44" />
        <Select ariaLabel="Company" value={company} onChange={setCompany} options={WORKSPACES.map((w) => ({ value: w.code, label: w.name }))} placeholder="All companies" className="md:w-36" />
        <Select ariaLabel="Category" value={category} onChange={setCategory} options={[...PARTNER_CATEGORIES, { value: "none", label: "Uncategorised" }]} placeholder="All categories" className="md:w-52" />
        <Select ariaLabel="Project" value={project} onChange={setProject} options={[...projectOptions, { value: "none", label: "No project" }]} placeholder="All projects" className="md:w-52" />
        <Select ariaLabel="Stream" value={stream} onChange={setStream} options={STREAMS.map((x) => ({ value: x.code, label: x.name }))} placeholder="All streams" className="md:w-36" />
        {view !== "pipeline" && <Select ariaLabel="Stage" value={stage} onChange={setStage} options={LIFECYCLE.map((x) => ({ value: x.value, label: x.label }))} placeholder="Any stage" className="md:w-52" />}
        <label className="col-span-2 flex min-h-10 items-center gap-2 text-sm text-[#3A4B60]"><input type="checkbox" className="h-4 w-4" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />Show completed, declined and lost</label>
      </div>
      {opps.data && <TableExport rows={rows} columns={exportCols} name="partnerships" className="mb-3" testId="os-opp-export" />}
      <ErrorLine message={opps.error} />
      {opps.loading && !opps.data ? <Loading /> : view === "category" ? (
        <div className="space-y-4" data-testid="os-opp-categories">
          {[...PARTNER_CATEGORIES.map((c) => c.value as string), "none"].map((c) => { const col = rows.filter((o) => (o.partner_category ?? "none") === c); return (
            <section key={c} className={cn(panel, "p-3")}>
              <h2 className="mb-2 flex items-center justify-between text-sm font-semibold">{c === "none" ? "Uncategorised" : partnerCategoryLabel(c)}<span className="font-normal text-[#66768A]">{col.length}</span></h2>
              {col.length ? <ul className="divide-y divide-[#EEF1F5]">{col.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center gap-x-3 py-1.5 text-sm"><button type="button" className="min-w-0 flex-1 truncate text-left font-medium hover:underline" onClick={() => setOpenId(o.id)}>{o.organisation}</button>
                  <span className="text-xs text-[#66768A]">{o.related_project_id ? projectName.get(o.related_project_id) ?? o.related_project_id : "No project"}</span><span className="w-40"><StageSelect table="os_partnerships" column="lifecycle_stage" id={o.id} value={o.lifecycle_stage} options={LIFECYCLE} tone={lifecycleOf(o.lifecycle_stage).tone} onChanged={() => opps.reload()} /></span><span className="w-24 text-xs">{personLabel(people, o.owner_person_id)}</span><span className="w-24 text-xs">{fmtDate(o.follow_up_date)}</span></li>
              ))}</ul> : <p className={cn("text-xs", muted)}>None.</p>}
            </section>); })}
        </div>
      ) : view === "list" ? (
        <RowList testId="os-opp-list" rows={rows} rowKey={(o) => o.id}
          empty={<Empty title={all.length ? "No opportunities match" : "No opportunities you can see"} body={all.length ? "Clear the filters." : "Add the first partner conversation. Record only what's confirmed; evidence levels keep guesses apart from facts."} />}
          columns={[
            { key: "o", label: "Organisation", primary: true, render: (o) => <button type="button" className="block w-full truncate text-left font-medium hover:underline" title={o.organisation} onClick={() => setOpenId(o.id)}>{o.organisation}</button> },
            { key: "k", label: "Category", className: "w-36", render: (o) => <span className="block truncate text-xs">{partnerCategoryLabel(o.partner_category)}</span> },
            { key: "p", label: "Project", className: "w-44", hideOnMobile: true, render: (o) => <span className="block truncate text-xs text-[#66768A]" title={o.related_project_id ? projectName.get(o.related_project_id) ?? o.related_project_id : undefined}>{o.related_project_id ? projectName.get(o.related_project_id) ?? o.related_project_id : "—"}</span> },
            { key: "s", label: "Stage", className: "w-40", render: (o) => <StageSelect table="os_partnerships" column="lifecycle_stage" id={o.id} value={o.lifecycle_stage} options={LIFECYCLE} tone={lifecycleOf(o.lifecycle_stage).tone} onChanged={() => opps.reload()} testId={`os-opp-stage-${o.id}`} /> },
            { key: "e", label: "Contact", className: "w-36", hideOnMobile: true, render: (o) => <span className="block truncate text-xs text-[#66768A]" title={o.contact_email ?? o.contact_name ?? undefined}>{o.contact_name || o.contact_email || (o.website ? "Office route only" : "Not researched")}</span> },
            { key: "w", label: "Owner", className: "w-24", render: (o) => personLabel(people, o.owner_person_id) },
            { key: "n", label: "Follow up", className: "w-28", render: (o) => { const r = OPEN(o.lifecycle_stage) ? relativeDue(o.follow_up_date) : null; return <span className={cn("text-xs", r?.overdue && "font-medium text-[#A12D2F]")}>{r?.overdue ? r.label : fmtDate(o.follow_up_date)}</span>; } },
            { key: "c", label: "Stream", className: "w-24", hideOnMobile: true, render: (o) => <span className="block truncate text-xs text-[#66768A]" title={companyName(o.company_code)}>{streamsLabel(o.streams)}</span> },
          ]} />
      ) : (
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0" data-testid="os-opp-pipeline">
          <div className="flex min-w-max gap-3">
            {LIFECYCLE.filter((x) => showClosed || OPEN(x.value)).map(({ value: s, label: sl }) => {
              const col = rows.filter((o) => o.lifecycle_stage === s);
              return (
                <section key={s} className="w-64 shrink-0 rounded-xl bg-[#F5F7FA] p-2">
                  <h2 className="mb-2 flex items-center justify-between px-1 text-xs font-semibold text-[#3A4B60]">{sl}<span className="font-normal text-[#66768A]">{col.length}</span></h2>
                  <ul className="space-y-2">
                    {col.map((o) => (
                      <li key={o.id}><button type="button" onClick={() => setOpenId(o.id)} className={cn(panel, "block w-full p-2.5 text-left text-sm hover:border-[#C9D1DB]")}>
                        <p className="font-medium">{o.organisation}</p>
                        <p className={cn("mt-0.5 text-xs", muted)}>{personLabel(people, o.owner_person_id)}{o.follow_up_date ? ` · ${fmtDate(o.follow_up_date)}` : ""}</p>
                      </button></li>
                    ))}
                    {!col.length && <li className={cn("px-1 text-xs", muted)}>None</li>}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>
      )}
      <RecordSheet open={creating || !!editing} title={editing ? `${editing.id} ${editing.organisation}` : "New opportunity"} table="os_partnerships" record={editing}
        defaults={{ company_code: defCompany, sensitivity: "Confidential", division_id: "DIV-06", contact_email_status: "unknown" }} fields={fields}
        extra={editing ? <div className="space-y-4"><PartnershipLifecycle opp={editing} onChanged={() => opps.reload()} /><div><h3 className="mb-2 text-sm font-semibold">Meetings and events</h3><LinkedEvents type="partnership" id={editing.id} company={editing.company_code} defaults={{ category: "Partnership" }} /></div><div><h3 className="mb-2 text-sm font-semibold">Documents</h3><LinkedDocuments type="partnership" id={editing.id} /></div><EntityFeed type="partnership" id={editing.id} /></div> : undefined}
        onClose={() => { setCreating(false); setOpenId(null); }} onSaved={() => { setCreating(false); setOpenId(null); opps.reload(); }} />
    </div>
  );
}
