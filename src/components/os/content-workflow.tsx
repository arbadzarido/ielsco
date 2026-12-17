"use client";

// The shared content record and its views: Marketing's pillars, the content request (brief, Drive folder, Creative's
// rounds of files, final archive, publication proof), Growth's distribution planner (slots from pillar frequency,
// gaps, conflicts) and partner/creator distribution asks. One content request is one record; the calendar item,
// Creative's queue and Growth's distribution all point at it.
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { CheckCircle2, ExternalLink, FolderOpen, Loader2, Plus, Upload } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { announceDataChanged, useDirectory, useQuery } from "@/components/os/data";
import { useDefaultCompany } from "@/components/os/pickers";
import { RecordSheet } from "@/components/os/records";
import { Badge, ErrorLine, Section, Select, StatusBadge, btn, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { addDays, fmtDate, fmtDateTime, personLabel, todayJakarta } from "@/lib/os/meta";
import { DISTRIBUTION_KINDS, DISTRIBUTION_STATUSES, checkPlan, suggestSlots, type PlanPillar } from "@/lib/os/content";
import { MAX_FILE_BYTES } from "@/lib/os/submissions";
import { cn } from "@/lib/utils";

export type Pillar = PlanPillar & { description: string | null; version: number; effective_from: string | null; archived_at: string | null; source_note: string | null; company_code: string; objective: string | null; audience: string | null; formats: string[]; project_ids: string[]; active: boolean; sort: number; division_id: string; sensitivity: string; owner_person_id: string | null };
export function usePillars() {
  return useQuery<Pillar[]>((s) => s.from("os_content_pillars").select("*").order("brand").order("sort"), []);
}
function useProjects() {
  const p = useQuery<{ id: string; name: string; status: string; portfolio_rank: number | null }[]>((s) => s.from("os_projects").select("id, name, status, portfolio_rank").order("portfolio_rank", { ascending: true, nullsFirst: false }).order("name"), []);
  return (p.data ?? []).filter((x) => !["Completed", "Cancelled"].includes(x.status)).map((x) => ({ value: x.id, label: x.name }));
}

// ── Pillars (Marketing) ─────────────────────────────────────────────────────────────────────────────────────────
export function PillarsSection() {
  const pillars = usePillars();
  const projects = useProjects();
  const company = useDefaultCompany();
  const [open, setOpen] = useState<Pillar | null>(null);
  const [creating, setCreating] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const { supabase } = useOsMe();
  const [err, setErr] = useState<string | null>(null);
  const archive = async (p: Pillar, back: boolean) => {
    setErr(null);
    const { error } = await supabase.from("os_content_pillars").update(back ? { archived_at: null, archived_by: null, active: true } : { archived_at: new Date().toISOString(), active: false }).eq("id", p.id);
    if (error) setErr(error.message); else { setOpen(null); pillars.reload(); }
  };
  const fields = [
    { key: "brand", label: "Brand", kind: "select" as const, options: ["IELSco", "Elco AI"], required: true },
    { key: "code", label: "Code", hint: "Short, e.g. A, B, GIF-1" , required: true }, { key: "name", label: "Pillar", required: true },
    { key: "objective", label: "Objective", kind: "textarea" as const }, { key: "description", label: "Description / what belongs here", kind: "textarea" as const },
    { key: "audience", label: "Target audience" }, { key: "effective_from", label: "Effective from", kind: "date" as const, hint: "When this version of the pillar applies. Content keeps the version it was planned under." },
    { key: "source_note", label: "Source", hint: "e.g. Acha's content analysis (draft), Dec 2026" },
    { key: "frequency_per_week", label: "Posts per week", hint: "Used by the Growth planner; empty = not planned yet" },
    { key: "active", label: "Active", kind: "checkbox" as const },
    { key: "sensitivity", label: "Sensitivity", kind: "select" as const, options: ["Internal", "Confidential"], required: true },
  ];
  return (
    <Section title="Content pillars" action={<div className="flex gap-2"><label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />Show archived</label><button type="button" className={btn} onClick={() => setCreating(true)} data-testid="os-new-pillar"><Plus size={14} aria-hidden="true" />Pillar</button></div>}>
      <ErrorLine message={pillars.error ?? err} />
      <div className="overflow-x-auto rounded-xl border border-[#E6E9EE] bg-white" data-testid="os-pillars">
        <table className="w-full min-w-[760px] border-collapse text-[13px]">
          <thead><tr>{["Brand", "Pillar", "Objective", "Formats", "Platforms", "Per week", "Projects", "Version"].map((h) => <th key={h} className="border-b border-[#DDE2E8] bg-[#F7F8FA] px-2.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-[#66768A]">{h}</th>)}</tr></thead>
          <tbody>
            {(pillars.data ?? []).filter((p) => showArchived || (p.active && !p.archived_at)).map((p) => (
              <tr key={p.id} className="align-top hover:bg-[#FAFBFC]">
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5">{p.brand}</td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5"><button type="button" className={cn(linkCls, "text-left font-normal")} onClick={() => setOpen(p)}>{p.code} · {p.name}</button></td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5 text-xs">{p.objective ?? "—"}</td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5 text-xs">{p.formats.join(", ") || "—"}</td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5 text-xs">{p.platforms.join(", ") || "—"}</td>
                <td className={cn("border-b border-[#EEF1F5] px-2.5 py-1.5 tabular-nums", p.frequency_per_week == null && "text-[#865400]")}>{p.frequency_per_week ?? "Set"}</td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5 text-xs">{p.project_ids.map((id) => projects.find((x) => x.value === id)?.label ?? id).join(", ") || "All"}</td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5 text-xs">v{p.version ?? 1}{p.effective_from ? ` · from ${fmtDate(p.effective_from, { year: false })}` : ""}{p.archived_at ? " · archived" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={cn("mt-1.5 text-xs", muted)}>Pillars are not final until Marketing confirms them. Editing a pillar&apos;s name, objective or description creates a new version; content keeps the version it was planned under. Archive a pillar instead of deleting it so past content and reports stay intact.</p>
      <RecordSheet open={creating || !!open} title={open ? `${open.brand} ${open.code}` : "New pillar"} table="os_content_pillars" record={open as unknown as Record<string, unknown> | null} fields={fields}
        defaults={{ company_code: company, division_id: "DIV-10", brand: "IELSco", active: true, sensitivity: "Internal" }}
        extra={open ? <button type="button" className={btn} onClick={() => archive(open, !!open.archived_at)}>{open.archived_at ? "Restore pillar" : "Archive pillar"}</button> : undefined}
        onClose={() => { setCreating(false); setOpen(null); }} onSaved={() => { setCreating(false); setOpen(null); pillars.reload(); }} />
    </Section>
  );
}

// ── Content request panel (request page) ────────────────────────────────────────────────────────────────────────
type ContentRow = { request_id: string; project_id: string | null; pillar_id: number | null; platform: string | null; content_type: string | null; publish_date: string | null; deliverables: string | null; caption: string | null; figma_url: string | null; campaign_item_id: string | null; drive_folder_id: string | null; drive_folder_url: string | null; drive_folder_name: string | null; brief_doc_url: string | null };
type FileRow = { id: number; round: number; url: string; file_name: string; size_bytes: number | null; uploaded_by: string | null; uploaded_at: string; is_final: boolean };
type ItemLite = { id: string; title: string; status: string; planned_publish_date: string | null; published_link: string | null; actual_publish_date: string | null; channel: string | null };

export function ContentRequestPanel({ requestId, status, revisionRounds, canWork, onChanged }: { requestId: string; status: string; revisionRounds: number; canWork: boolean; onChanged: () => void }) {
  const { supabase } = useOsMe();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const content = useQuery<ContentRow | null>((s) => s.from("os_content_requests").select("*").eq("request_id", requestId).maybeSingle(), [requestId]);
  const files = useQuery<FileRow[]>((s) => s.from("os_request_files").select("id, round, url, file_name, size_bytes, uploaded_by, uploaded_at, is_final").eq("request_id", requestId).order("round", { ascending: false }).order("id"), [requestId]);
  const pillars = usePillars();
  const projects = useProjects();
  const item = useQuery<ItemLite | null>((s) => content.data?.campaign_item_id ? s.from("os_campaign_items").select("id, title, status, planned_publish_date, published_link, actual_publish_date, channel").eq("id", content.data.campaign_item_id).maybeSingle() : Promise.resolve({ data: null, error: null }), [content.data?.campaign_item_id]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const c = content.data;
  const round = revisionRounds + 1;
  const rounds = useMemo(() => [...new Set((files.data ?? []).map((f) => f.round))].sort((a, b) => b - a), [files.data]);
  const pillar = (pillars.data ?? []).find((p) => p.id === c?.pillar_id);

  async function ensureFolder() {
    setErr(null); setBusy("folder");
    const res = await fetch(`/os/api/requests/${requestId}/content`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
    const j = await res?.json().catch(() => null) as { error?: string; drive?: string } | null;
    setBusy(null);
    if (!res?.ok) setErr(j?.error ?? "The Drive folder couldn't be created.");
    else if (j?.drive === "unavailable") setErr("Google Drive isn't connected yet.");
    content.reload();
  }
  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setErr(null);
    for (const f of Array.from(list)) {
      if (f.size > MAX_FILE_BYTES) { setErr(`${f.name} is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB: put it in the Drive folder directly.`); continue; }
      setMsg(`Uploading ${f.name} to Round ${round}…`);
      const body = new FormData(); body.append("file", f);
      const res = await fetch(`/os/api/requests/${requestId}/files`, { method: "POST", body }).catch(() => null);
      const j = await res?.json().catch(() => null) as { error?: string } | null;
      if (!res?.ok) setErr(j?.error ?? `${f.name} failed to upload.`);
    }
    setMsg(null); if (ref.current) ref.current.value = "";
    files.reload(); announceDataChanged();
  }
  async function markPublished(link: string) {
    if (!c?.campaign_item_id || !/^https:\/\//.test(link)) { setErr("Paste the published post's link (https://…)."); return; }
    setErr(null);
    const { error } = await supabase.from("os_campaign_items").update({ status: "Published", published_link: link, actual_publish_date: todayJakarta() }).eq("id", c.campaign_item_id);
    if (error) setErr("Only Growth or Marketing can mark it published."); else { item.reload(); onChanged(); announceDataChanged(); }
  }

  return (
    <section className={cn(panel, "p-4")} data-testid="os-content-request">
      <div className="mb-3 flex flex-wrap items-center gap-2"><h2 className="text-sm font-semibold">Content</h2>
        {c?.drive_folder_url ? <a href={c.drive_folder_url} target="_blank" rel="noopener noreferrer" className={cn(btn, "min-h-8")} data-testid="os-content-folder"><FolderOpen size={14} aria-hidden="true" />Drive folder</a>
          : <button type="button" className={cn(btn, "min-h-8")} disabled={busy === "folder"} onClick={ensureFolder} data-testid="os-content-make-folder">{busy === "folder" ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <FolderOpen size={14} aria-hidden="true" />}Create the Drive folder</button>}
        {c?.brief_doc_url && <a href={c.brief_doc_url} target="_blank" rel="noopener noreferrer" className={cn(linkCls, "inline-flex items-center gap-1 text-sm font-normal")}>Brief document<ExternalLink size={12} aria-hidden="true" /></a>}
      </div>
      {c?.drive_folder_name && <p className={cn("mb-2 break-all font-mono text-[11px]", muted)}>{c.drive_folder_name}</p>}
      <dl className="mb-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm md:grid-cols-4">
        {[["Project", projects.find((p) => p.value === c?.project_id)?.label ?? "—"], ["Pillar", pillar ? `${pillar.brand} ${pillar.code} · ${pillar.name}` : "—"], ["Platform", c?.platform ?? "—"], ["Type", c?.content_type ?? "—"],
          ["Publish date", c?.publish_date ? fmtDate(c.publish_date) : "—"], ["Deliverables", c?.deliverables ?? "—"], ["Figma", c?.figma_url ? "Linked" : "—"], ["Calendar item", item.data ? `${item.data.id} · ${item.data.status}` : "—"]].map(([k, v]) => (
          <div key={k} className="min-w-0"><dt className={cn("text-xs", muted)}>{k}</dt><dd className="truncate" title={String(v)}>{k === "Figma" && c?.figma_url ? <a href={c.figma_url} target="_blank" rel="noopener noreferrer" className={linkCls}>Open</a> : v}</dd></div>
        ))}
      </dl>
      {c?.caption && <div className="mb-3 rounded-lg bg-[#F7F8FA] p-3 text-sm"><p className={cn("text-xs", muted)}>Caption / copy</p><p className="whitespace-pre-wrap">{c.caption}</p></div>}
      <ErrorLine message={err} />

      {canWork && ["accepted", "in_progress"].includes(status) && (
        <div className="mb-3">
          <input ref={ref} id={`rq-${requestId}`} type="file" multiple className="sr-only" onChange={(e) => upload(e.target.files)} data-testid="os-content-upload" />
          <label htmlFor={`rq-${requestId}`} className={cn(btnPrimary, "cursor-pointer", !c?.drive_folder_id && "pointer-events-none opacity-50")}><Upload size={14} aria-hidden="true" />Upload deliverables (Round {round})</label>
          <span className={cn("ml-2 text-xs", muted)}>{msg ?? `PNG, JPG, PDF, MP4, Figma… up to ${MAX_FILE_BYTES / 1024 / 1024} MB each, saved to the request folder. Then choose Deliver below.`}</span>
        </div>
      )}

      {rounds.length > 0 ? (
        <div className="space-y-2" data-testid="os-content-files">
          {rounds.map((rd) => {
            const fs = (files.data ?? []).filter((f) => f.round === rd);
            const final = fs.some((f) => f.is_final);
            return (
              <div key={rd} className={cn("rounded-lg border p-2.5", final ? "border-[#BFE3CB] bg-[#F3FBF5]" : "border-[#EEF1F5]")}>
                <p className="mb-1 flex items-center gap-2 text-sm font-medium">Round {rd}{final && <Badge tone="green"><CheckCircle2 size={12} aria-hidden="true" /> Final</Badge>}{rd < round && !final && <Badge>Revised</Badge>}<span className={cn("text-xs font-normal", muted)}>{fs.length} file{fs.length === 1 ? "" : "s"}</span></p>
                <ul className="grid gap-1 text-sm md:grid-cols-2">
                  {fs.map((f) => <li key={f.id} className="flex min-w-0 items-center gap-2"><a href={f.url} target="_blank" rel="noopener noreferrer" className={cn(linkCls, "truncate font-normal")}>{f.file_name}</a><span className={cn("shrink-0 text-[11px]", muted)}>{personLabel(people, f.uploaded_by)} · {fmtDateTime(f.uploaded_at)}</span></li>)}
                </ul>
              </div>
            );
          })}
        </div>
      ) : <p className={cn("text-sm", muted)}>No deliverables uploaded yet.</p>}

      {item.data && (
        <div className="mt-3 rounded-lg border border-[#EEF1F5] p-3 text-sm" data-testid="os-content-publication">
          <p className="font-medium">Publication</p>
          {item.data.published_link ? <p>Published {item.data.actual_publish_date ? fmtDate(item.data.actual_publish_date) : ""} · <a href={item.data.published_link} target="_blank" rel="noopener noreferrer" className={linkCls}>proof</a></p>
            : <PublishForm onSave={markPublished} planned={item.data.planned_publish_date} />}
        </div>
      )}
    </section>
  );
}
function PublishForm({ onSave, planned }: { onSave: (l: string) => void; planned: string | null }) {
  const [l, setL] = useState("");
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2"><span className={cn("text-xs", muted)}>Planned {planned ? fmtDate(planned) : "—"}.</span>
      <input value={l} onChange={(e) => setL(e.target.value)} placeholder="Published post link (proof)" className={cn(input, "w-72")} />
      <button type="button" className={btn} onClick={() => onSave(l.trim())}>Mark published</button></div>
  );
}

const nextMonth = (m: string) => { const [y, mo] = m.split("-").map(Number); return mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, "0")}-01`; };

// ── Distribution planner (Growth) ───────────────────────────────────────────────────────────────────────────────
type CalRow = { id: string; title: string; status: string; planned_publish_date: string | null; channel: string | null; request_id: string | null; published_link: string | null; owner_person_id: string | null; related_project_id: string | null };
export function DistributionPlanner() {
  const { supabase } = useOsMe();
  const pillars = usePillars();
  const [month, setMonth] = useState(() => { const t = todayJakarta(); return t.slice(8) > "20" ? addDays(t, 15).slice(0, 7) : t.slice(0, 7); });
  const [brand, setBrand] = useState("IELSco");
  const items = useQuery<CalRow[]>((s) => s.from("os_campaign_items").select("id, title, status, planned_publish_date, channel, request_id, published_link, owner_person_id, related_project_id").gte("planned_publish_date", `${month}-01`).lt("planned_publish_date", nextMonth(month)).order("planned_publish_date"), [month]);
  const links = useQuery<{ request_id: string; pillar_id: number | null; campaign_item_id: string | null; platform: string | null }[]>((s) => s.from("os_content_requests").select("request_id, pillar_id, campaign_item_id, platform"), [month]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ps = (pillars.data ?? []).filter((p) => p.active && p.brand === brand);
  const pillarOf = useMemo(() => new Map((links.data ?? []).filter((l) => l.campaign_item_id).map((l) => [l.campaign_item_id!, l])), [links.data]);
  const planned = (items.data ?? []).map((i) => ({ date: i.planned_publish_date ?? "", platform: i.channel ?? pillarOf.get(i.id)?.platform ?? null, pillar_id: pillarOf.get(i.id)?.pillar_id ?? null, status: i.status }));
  const check = checkPlan(month, ps, planned);
  const slots = suggestSlots(month, ps);
  const noFreq = ps.filter((p) => p.frequency_per_week == null);

  async function createFromSlots() {
    if (!slots.length) return;
    if (!confirm(`Create ${slots.length} planned calendar items for ${month} (${brand})? You can edit or cancel any of them.`)) return;
    setBusy(true); setErr(null);
    const { error } = await supabase.from("os_campaign_items").insert(slots.map((s) => ({ company_code: brand === "Elco AI" ? "ELC" : "IEL", division_id: "DIV-03", title: `${s.pillar} (${s.platform})`, channel: s.platform, planned_publish_date: s.date, status: "Idea", campaign: `${brand} ${month}` })));
    setBusy(false);
    if (error) setErr("You can't create calendar items here."); else { items.reload(); announceDataChanged(); }
  }

  return (
    <Section title="Distribution planner" action={<div className="flex gap-2"><input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className={cn(input, "w-40 min-h-9")} aria-label="Month" /><Select ariaLabel="Brand" value={brand} onChange={setBrand} options={["IELSco", "Elco AI"]} className="min-h-9 w-auto" /></div>}>
      <div className={cn(panel, "space-y-3 p-3 text-sm")} data-testid="os-distribution-planner">
        <p>{(items.data ?? []).length} items planned in {month}. {ps.length} active {brand} pillars.</p>
        {noFreq.length > 0 && <p className="rounded-lg bg-[#FDF6CC] px-3 py-1.5 text-[#6B5200]">Marketing hasn&apos;t set a weekly frequency for: {noFreq.map((p) => `${p.code} · ${p.name}`).join(", ")}. The planner can&apos;t suggest slots for them yet.</p>}
        <div className="grid gap-3 md:grid-cols-2">
          <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[#66768A]">Gaps (below weekly frequency)</p>
            {check.gaps.length ? <ul className="space-y-0.5">{check.gaps.slice(0, 12).map((g, i) => <li key={i} className="text-[#865400]">{g.week}: {g.pillar} · {g.planned}/{g.expected}</li>)}</ul> : <p className={muted}>No gaps.</p>}</div>
          <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[#66768A]">Conflicts (more than 2 a day on one platform)</p>
            {check.conflicts.length ? <ul className="space-y-0.5">{check.conflicts.map((c, i) => <li key={i} className="text-[#A12D2F]">{fmtDate(c.date)} · {c.platform}: {c.count} items</li>)}</ul> : <p className={muted}>No conflicts.</p>}
            {check.unplanned > 0 && <p className={cn("mt-1 text-xs", muted)}>{check.unplanned} item(s) have no pillar yet (not linked to a brief).</p>}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btn} disabled={!slots.length || busy} onClick={createFromSlots} data-testid="os-planner-create">Create {slots.length} suggested slots</button>
          <span className={cn("text-xs", muted)}>Slots spread each pillar&apos;s weekly frequency over the week and its platforms. They start as Idea; Marketing turns each into a brief.</span>
        </div>
        <ErrorLine message={err} />
      </div>
    </Section>
  );
}

// ── Partner and creator distribution (Growth) ───────────────────────────────────────────────────────────────────
type Dist = { id: number; company_code: string; division_id: string; campaign_item_id: string | null; partnership_id: string | null; creator_id: number | null; partner_name: string | null; kind: string; requested_content: string | null; requested_date: string | null; status: string; owner_person_id: string | null; confirmed_on: string | null; proof_url: string | null; notes: string | null; sensitivity: string };
export function PartnerDistributions() {
  const dir = useDirectory();
  const company = useDefaultCompany();
  const rows = useQuery<Dist[]>((s) => s.from("os_partner_distributions").select("*").order("requested_date", { nullsFirst: false }), []);
  const opps = useQuery<{ id: string; organisation: string; partner_category: string | null }[]>((s) => s.from("os_partnerships").select("id, organisation, partner_category").order("organisation"), []);
  const items = useQuery<{ id: string; title: string; planned_publish_date: string | null }[]>((s) => s.from("os_campaign_items").select("id, title, planned_publish_date").gte("planned_publish_date", addDays(todayJakarta(), -30)).order("planned_publish_date").limit(300), []);
  const [open, setOpen] = useState<Dist | null>(null);
  const [creating, setCreating] = useState(false);
  const oppName = new Map((opps.data ?? []).map((o) => [o.id, o.organisation]));
  const fields = [
    { key: "kind", label: "Type", kind: "select" as const, options: DISTRIBUTION_KINDS.map((k) => ({ value: k.value, label: k.label })), required: true },
    { key: "partnership_id", label: "Partner (from Partnerships)", kind: "select" as const, options: (opps.data ?? []).map((o) => ({ value: o.id, label: o.organisation })) },
    { key: "partner_name", label: "Or partner / creator name" },
    { key: "campaign_item_id", label: "Content (calendar item)", kind: "select" as const, options: (items.data ?? []).map((i) => ({ value: i.id, label: `${i.planned_publish_date ?? "—"} · ${i.title}` })) },
    { key: "requested_content", label: "What we ask them to publish", kind: "textarea" as const }, { key: "requested_date", label: "Requested date", kind: "date" as const },
    { key: "status", label: "Status", kind: "select" as const, options: DISTRIBUTION_STATUSES, required: true, hint: "Published needs the proof link" },
    { key: "confirmed_on", label: "Availability confirmed on", kind: "date" as const }, { key: "owner_person_id", label: "PIC", kind: "person" as const },
    { key: "proof_url", label: "Proof (published link, https://…)" }, { key: "notes", label: "Notes", kind: "textarea" as const },
    { key: "sensitivity", label: "Sensitivity", kind: "select" as const, options: ["Internal", "Confidential"], required: true },
  ];
  return (
    <Section title="Partner and creator distribution" action={<button type="button" className={btn} onClick={() => setCreating(true)} data-testid="os-new-distribution"><Plus size={14} aria-hidden="true" />Distribution ask</button>}>
      <div className="overflow-x-auto rounded-xl border border-[#E6E9EE] bg-white" data-testid="os-distributions">
        <table className="w-full min-w-[820px] border-collapse text-[13px]">
          <thead><tr>{["Partner", "Type", "Content", "Requested", "Status", "PIC", "Proof"].map((h) => <th key={h} className="border-b border-[#DDE2E8] bg-[#F7F8FA] px-2.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-[#66768A]">{h}</th>)}</tr></thead>
          <tbody>
            {(rows.data ?? []).map((d) => (
              <tr key={d.id} className="hover:bg-[#FAFBFC]">
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5"><button type="button" className={cn(linkCls, "text-left font-normal")} onClick={() => setOpen(d)}>{d.partnership_id ? oppName.get(d.partnership_id) ?? d.partnership_id : d.partner_name ?? "—"}</button></td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5">{DISTRIBUTION_KINDS.find((k) => k.value === d.kind)?.label ?? d.kind}</td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5 text-xs">{(items.data ?? []).find((i) => i.id === d.campaign_item_id)?.title ?? d.requested_content ?? "—"}</td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5 tabular-nums">{fmtDate(d.requested_date)}</td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5"><StatusBadge value={d.status[0].toUpperCase() + d.status.slice(1)} /></td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5">{personLabel(dir?.peopleById ?? new Map(), d.owner_person_id)}</td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5">{d.proof_url ? <a href={d.proof_url} target="_blank" rel="noopener noreferrer" className={linkCls}>Open</a> : "—"}</td>
              </tr>
            ))}
            {!(rows.data ?? []).length && <tr><td colSpan={7} className={cn("px-3 py-5 text-center text-sm", muted)}>No distribution asks yet: Media Partner stories, collaboration posts, KOL and UGC posts go here.</td></tr>}
          </tbody>
        </table>
      </div>
      <RecordSheet open={creating || !!open} title={open ? "Distribution ask" : "New distribution ask"} table="os_partner_distributions" record={open as unknown as Record<string, unknown> | null} fields={fields}
        defaults={{ company_code: company, division_id: "DIV-03", kind: "story", status: "requested", sensitivity: "Internal" }}
        onClose={() => { setCreating(false); setOpen(null); }} onSaved={() => { setCreating(false); setOpen(null); rows.reload(); }} />
    </Section>
  );
}

/** A compact link from any list to the content request. */
export function RequestLink({ id }: { id: string | null }) {
  return id ? <Link href={`/os/requests/${id}`} className={cn(linkCls, "font-normal")}>{id}</Link> : <span className={muted}>—</span>;
}
