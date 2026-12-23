"use client";

// Content workflow UI: the tracker row model, the new-brief sheet and the detail view (brief form → Marketing review
// → Creative assignment → production and direct-to-Drive uploads → delivery review → Growth scheduling and
// publication proof), with the full history. Every step calls os_content_act, which checks who may do it.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { CheckCircle2, ExternalLink, FolderOpen, Loader2, Plus, Upload } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { announceDataChanged, friendlyError, useDirectory, useQuery } from "@/components/os/data";
import { DIV, PersonSelect } from "@/components/os/pickers";
import { usePillars } from "@/components/os/content-workflow";
import { Badge, ErrorLine, Field, Section, Select, Sheet, btn, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { addDays, fmtDate, fmtDateTime, personLabel, todayJakarta } from "@/lib/os/meta";
import { type ChannelRow, PLATFORMS } from "@/lib/os/content";
import { ContentChannels } from "@/components/os/content-channels";
import { ContentResults } from "@/components/os/content-results";
import { cn } from "@/lib/utils";

export const STAGES: Record<string, { label: string; tone: "neutral" | "blue" | "teal" | "violet" | "amber" | "green" | "red" }> = {
  draft: { label: "Draft", tone: "neutral" }, brief_review: { label: "Pending Marketing review", tone: "violet" }, brief_revision: { label: "Brief revision required", tone: "amber" },
  brief_approved: { label: "Brief approved", tone: "blue" }, assigned: { label: "Assigned to Creative", tone: "blue" }, in_production: { label: "In production", tone: "teal" },
  delivery_review: { label: "Delivery in review", tone: "violet" }, delivery_revision: { label: "Delivery revision required", tone: "amber" },
  final_approved: { label: "Final approved", tone: "green" }, scheduled: { label: "Scheduled", tone: "teal" }, published: { label: "Published", tone: "green" },
  on_hold: { label: "On hold", tone: "amber" }, rejected: { label: "Rejected", tone: "red" }, cancelled: { label: "Cancelled", tone: "neutral" },
};
export const STAGE_ORDER = ["draft", "brief_review", "brief_revision", "brief_approved", "assigned", "in_production", "delivery_review", "delivery_revision", "final_approved", "scheduled", "published", "on_hold", "rejected", "cancelled"];
export const FORMATS = ["Carousel", "Reel/TikTok (one master video)", "Reel only", "TikTok only", "Single image", "Story", "Article", "Other"];

function useProjectOptions() {
  const p = useQuery<{ id: string; name: string; status: string; portfolio_rank: number | null }[]>((s) => s.from("os_projects").select("id, name, status, portfolio_rank").order("portfolio_rank", { ascending: true, nullsFirst: false }).order("name"), []);
  return (p.data ?? []).filter((x) => !["Completed", "Cancelled"].includes(x.status)).map((x) => ({ value: x.id, label: x.name }));
}
const errText = (m: string) => (/^(Only|The |This |Fill|Give|Say|Set|Choose|Approve|Upload|Add|Nothing|You|It |Already)/.test(m) ? m : friendlyError(m));

export function NewContentSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { supabase } = useOsMe();
  const router = useRouter();
  const pillars = usePillars();
  const projects = useProjectOptions();
  const [f, setF] = useState<Record<string, string>>({ company: "IEL" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function create() {
    setErr(null); setBusy(true);
    const { data, error } = await supabase.rpc("os_content_create", { p_company: f.company, p_title: f.title ?? "", p: { project_id: f.project ?? "", pillar_id: f.pillar ?? "", channel: f.platform ?? "", format: f.format ?? "", publish_date: f.date ?? "", campaign: f.campaign ?? "", writer: f.writer ?? "" } });
    setBusy(false);
    if (error) { setErr(errText(error.message)); return; }
    announceDataChanged(); onClose(); router.push(`/os/content/${data}`);
  }
  return (
    <Sheet open={open} onClose={onClose} title="New content brief" footer={<div className="flex justify-end gap-2"><button type="button" className={btn} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} disabled={busy} onClick={create} data-testid="os-content-create">Create draft</button></div>}>
      <div className="grid gap-3 sm:grid-cols-2" data-testid="os-content-new">
        <Field label="Working title" className="sm:col-span-2" hint="Short internal name, e.g. “Circle: why practice speaking weekly”">{(id) => <input id={id} className={input} value={f.title ?? ""} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <Field label="Brand">{(id) => <Select id={id} value={f.company} onChange={(v) => setF({ ...f, company: v })} options={[{ value: "IEL", label: "IELSco" }, { value: "ELC", label: "Elco AI" }, { value: "HQ", label: "Joint (Collab)" }]} />}</Field>
        <Field label="Project">{(id) => <Select id={id} value={f.project ?? ""} onChange={(v) => setF({ ...f, project: v })} options={projects} placeholder="Choose" />}</Field>
        <Field label="Campaign (optional)">{(id) => <input id={id} className={input} value={f.campaign ?? ""} onChange={(e) => setF({ ...f, campaign: e.target.value })} placeholder="e.g. GIF Super Early Bird" />}</Field>
        <Field label="Content pillar">{(id) => <Select id={id} value={f.pillar ?? ""} onChange={(v) => setF({ ...f, pillar: v })} placeholder="Choose" options={(pillars.data ?? []).filter((p) => p.active).map((p) => ({ value: String(p.id), label: `${p.brand} ${p.code} · ${p.name}` }))} />}</Field>
        <Field label="Platform">{(id) => <Select id={id} value={f.platform ?? ""} onChange={(v) => setF({ ...f, platform: v })} placeholder="Choose" options={PLATFORMS} />}</Field>
        <Field label="Format">{(id) => <Select id={id} value={f.format ?? ""} onChange={(v) => setF({ ...f, format: v })} placeholder="Choose" options={FORMATS} />}</Field>
        <Field label="Proposed publication date">{(id) => <input id={id} type="date" className={input} value={f.date ?? ""} min={todayJakarta()} onChange={(e) => setF({ ...f, date: e.target.value })} />}</Field>
        <Field label="Writer / PIC (default: you)">{(id) => <PersonSelect id={id} value={f.writer ?? ""} onChange={(v) => setF({ ...f, writer: v })} placeholder="Me" divisions={[DIV.MARKETING]} />}</Field>
      </div>
      <ErrorLine message={err} />
      <p className={cn("mt-2 text-xs", muted)}>The draft opens next: fill the brief, then submit it for the Marketing Manager&apos;s review. Nothing goes to Creative before approval.</p>
    </Sheet>
  );
}

// ── Detail ─────────────────────────────────────────────────────────────────────────────────────────────────────────
type Item = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Version = { id: number; version: number; submitted_by: string | null; submitted_at: string; decision: string | null; decided_by: string | null; decided_at: string | null; comment: string | null; doc_url: string | null };
type Ev = { id: number; at: string; actor_person_id: string | null; action: string; from_stage: string | null; to_stage: string | null; round: number | null; comment: string | null };
type File = { id: number; kind: string; round: number; url: string; file_name: string; size_bytes: number | null; uploaded_by: string | null; uploaded_at: string; is_final: boolean; note: string | null };

const BRIEF_FIELDS: { key: string; label: string; hint?: string; area?: boolean; required?: boolean }[] = [
  { key: "objective", label: "Content objective", hint: "Awareness · Engagement · Conversion: one primary, and why", required: true },
  { key: "audience", label: "Target audience", hint: "The segment and the situation they're in right now", required: true },
  { key: "key_message", label: "Key message", hint: "The one thing they should remember", required: true },
  { key: "hook", label: "Hook", hint: "Slide 1 headline or the first 1–3 seconds" },
  { key: "copy_direction", label: "Caption or copy direction", hint: "Slide-by-slide copy or the video script; exact where you can", area: true },
  { key: "visual_direction", label: "Visual direction", hint: "Layout, images, colour, emphasis", area: true },
  { key: "reference_links", label: "References (optional)", hint: "Links to patterns to study; never copy another brand's assets", area: true },
  { key: "required_assets", label: "Required assets", hint: "Photos (with consent), logos (with permission), captures, B-roll", area: true },
  { key: "call_to_action", label: "CTA", hint: "One CTA matched to the objective. Never “Learn more”.", required: true },
  { key: "caption", label: "Caption (draft)", area: true },
  { key: "account_handles", label: "Account(s)", hint: "e.g. @iels.co" },
];

export function ContentDetail({ id }: { id: string }) {
  const { supabase } = useOsMe();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const item = useQuery<Item | null>((s) => s.from("os_campaign_items").select("*").eq("id", id).maybeSingle(), [id]);
  const roles = useQuery<string[] | null>((s) => s.rpc("os_content_role", { p_item: id }) as unknown as PromiseLike<{ data: string[] | null; error: { message: string } | null }>, [id]);
  const versions = useQuery<Version[]>((s) => s.from("os_content_brief_versions").select("id, version, submitted_by, submitted_at, decision, decided_by, decided_at, comment, doc_url").eq("item_id", id).order("version", { ascending: false }), [id]);
  const events = useQuery<Ev[]>((s) => s.from("os_content_events").select("*").eq("item_id", id).order("at"), [id]);
  const files = useQuery<File[]>((s) => s.from("os_content_files").select("id, kind, round, url, file_name, size_bytes, uploaded_by, uploaded_at, is_final, note").eq("item_id", id).order("round", { ascending: false }).order("id"), [id]);
  const pillars = usePillars();
  const projects = useProjectOptions();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [comment, setComment] = useState("");
  const [creative, setCreative] = useState(""); const [due, setDue] = useState(addDays(todayJakarta(), 3));
  const [growth, setGrowth] = useState(""); const [pubDate, setPubDate] = useState(""); const [pubUrl, setPubUrl] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const c = item.data;
  const r = roles.data ?? [];
  const has = (x: string) => r.includes(x);
  const reload = () => { item.reload(); versions.reload(); events.reload(); files.reload(); announceDataChanged(); };
  const stage = (c?.workflow_stage as string) ?? "";
  const editable = has("marketing") && ["draft", "brief_revision"].includes(stage);
  const v = (k: string) => (k in draft ? draft[k] : ((c?.[k] as string | null) ?? ""));
  const rounds = useMemo(() => [...new Set((files.data ?? []).filter((f) => f.kind === "delivery").map((f) => f.round))].sort((a, b) => b - a), [files.data]);

  if (item.loading && !c) return <p className={muted}>Loading…</p>;
  if (!c) return <p>Content not found, or you don&apos;t have access to it.</p>;
  if (!c.workflow_stage) return <p className="text-sm">This calendar item was created before the review workflow. <Link href={`/os/campaigns?open=${c.id}`} className={linkCls}>Open it in Campaigns</Link>.</p>;

  async function act(action: string, p: Record<string, unknown> = {}, needComment = false) {
    if (needComment && !comment.trim()) { setErr("Write a comment first."); return false; }
    setErr(null); setBusy(action);
    const { error } = await supabase.rpc("os_content_act", { p_item: id, p_action: action, p_comment: comment.trim() || null, p });
    setBusy(null);
    if (error) { setErr(errText(error.message)); return false; }
    setComment(""); reload(); return true;
  }
  async function saveDraft() {
    setErr(null); setBusy("save");
    const patch: Record<string, unknown> = { ...draft };
    for (const k of ["pillar_id"]) if (k in patch) patch[k] = patch[k] ? Number(patch[k]) : null;
    for (const k of Object.keys(patch)) if (patch[k] === "") patch[k] = null;
    const { error } = Object.keys(patch).length ? await supabase.from("os_campaign_items").update(patch).eq("id", id) : { error: null };
    setBusy(null);
    if (error) { setErr(errText(error.message)); return false; }
    setDraft({}); reload(); return true;
  }
  async function submitBrief() {
    if (!(await saveDraft())) return;
    setBusy("submit");
    const res = await fetch(`/os/api/content/${id}/brief-doc`, { method: "POST" }).catch(() => null);
    const j = await res?.json().catch(() => null) as { url?: string; error?: string } | null;
    if (!res?.ok || !j?.url) { setBusy(null); setErr(j?.error ?? "The brief document couldn't be created in Drive."); return; }
    await act("submit_brief", { doc_url: j.url });
  }
  async function upload(kind: string, list: FileList | null) {
    if (!list?.length) return;
    setErr(null);
    for (const f of Array.from(list)) {
      setProgress(`Preparing ${f.name}…`);
      const s = await fetch(`/os/api/content/${id}/upload-session`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: f.name, mime: f.type, size: f.size, kind }) }).catch(() => null);
      const sj = await s?.json().catch(() => null) as { uploadUrl?: string; folderId?: string; round?: number; error?: string } | null;
      if (!s?.ok || !sj?.uploadUrl) { setErr(sj?.error ?? `${f.name}: the upload couldn't start.`); continue; }
      const fileId = await new Promise<string | null>((resolve) => {
        const x = new XMLHttpRequest();
        x.open("PUT", sj.uploadUrl!);
        x.upload.onprogress = (e) => { if (e.lengthComputable) setProgress(`Uploading ${f.name}: ${Math.round((e.loaded / e.total) * 100)}%`); };
        x.onload = () => { try { resolve(x.status < 300 ? (JSON.parse(x.responseText).id as string) : null); } catch { resolve(null); } };
        x.onerror = () => resolve(null);
        x.send(f);
      });
      if (!fileId) { setErr(`${f.name}: Google Drive didn't accept the upload. Try again.`); continue; }
      const done = await fetch(`/os/api/content/${id}/upload-complete`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fileId, folderId: sj.folderId, kind, round: sj.round }) }).catch(() => null);
      if (!done?.ok) { const dj = await done?.json().catch(() => null) as { error?: string } | null; setErr(dj?.error ?? `${f.name} was uploaded but couldn't be recorded.`); }
    }
    setProgress(null); files.reload(); item.reload();
  }

  const s = STAGES[stage] ?? { label: stage, tone: "neutral" as const };
  const pillar = (pillars.data ?? []).find((p) => p.id === c.pillar_id);
  const usedRevisions = Math.max(0, (c.delivery_round ?? 0) - 1);
  const Uploader = ({ kind, label }: { kind: string; label: string }) => {
    const ref = useRef<HTMLInputElement>(null);
    return (
      <span>
        <input ref={ref} id={`up-${kind}`} type="file" multiple className="sr-only" onChange={(e) => { upload(kind, e.target.files); if (ref.current) ref.current.value = ""; }} data-testid={`os-content-upload-${kind}`} />
        <label htmlFor={`up-${kind}`} className={cn(kind === "delivery" ? btnPrimary : btn, "cursor-pointer")}><Upload size={14} aria-hidden="true" />{label}</label>
      </span>
    );
  };

  return (
    <div className="space-y-5" data-testid="os-content-detail">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={cn("text-xs", muted)}><Link href="/os/content" className="hover:underline">Content</Link> / {c.id}</p>
          <h1 className="text-xl font-semibold tracking-tight">{c.title}</h1>
          <p className={cn("text-sm", muted)}>{c.company_code === "ELC" ? "Elco AI" : c.company_code === "HQ" ? "Joint" : "IELSco"} · {projects.find((p) => p.value === c.related_project_id)?.label ?? "No project"} · {pillar ? `${pillar.brand} ${pillar.code} · ${pillar.name}` : "No pillar"} · {c.channel ?? "—"} · {c.format ?? "—"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={s.tone}>{s.label}</Badge>
          {c.drive_folder_url && <a href={c.drive_folder_url} target="_blank" rel="noopener noreferrer" className={btn}><FolderOpen size={14} aria-hidden="true" />Drive folder</a>}
          {c.brief_doc_url && <a href={c.brief_doc_url} target="_blank" rel="noopener noreferrer" className={btn}><ExternalLink size={14} aria-hidden="true" />Brief v{c.brief_version}</a>}
        </div>
      </header>
      <dl className={cn(panel, "grid grid-cols-2 gap-x-4 gap-y-2 p-4 text-sm md:grid-cols-4")}>
        {[["Marketing PIC", personLabel(people, c.creator_person_id)], ["Marketing reviewer", personLabel(people, c.reviewer_person_id, "Marketing Manager")], ["Creative PIC", personLabel(people, c.creative_person_id, "Not assigned")],
          ["Growth PIC", personLabel(people, c.growth_person_id, "Not assigned")], ["Creative deadline", fmtDate(c.creative_due)], ["Publication date", fmtDate(c.planned_publish_date)],
          ["Brief version", c.brief_version ? `v${c.brief_version}` : "Not submitted"], ["Delivery round", c.delivery_round ? `${c.delivery_round} (revisions ${usedRevisions}/${c.revision_limit})` : "—"]].map(([k, val]) => (
          <div key={k}><dt className={cn("text-xs", muted)}>{k}</dt><dd className="font-medium">{val}</dd></div>
        ))}
      </dl>
      <ErrorLine message={err} />
      {progress && <p className="flex items-center gap-2 text-sm"><Loader2 size={14} className="animate-spin" aria-hidden="true" />{progress}</p>}

      <ContentChannels id={id} plan={(c.channel_plan ?? []) as ChannelRow[]} people={(c.featured_people as string | null) ?? null} canEdit={["founder", "reviewer", "marketing", "growth"].some(has) && !["rejected", "cancelled"].includes(stage)} onSaved={reload} />

      {/* ── Brief ── */}
      <Section title={editable ? "Brief (draft)" : "Brief"}>
        <div className={cn(panel, "grid gap-3 p-4 sm:grid-cols-2")} data-testid="os-content-brief">
          {editable ? (<>
            <Field label="Working title" className="sm:col-span-2">{(fid) => <input id={fid} className={input} value={v("title")} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />}</Field>
            <Field label="Pillar">{(fid) => <Select id={fid} value={String(v("pillar_id") ?? "")} onChange={(x) => setDraft({ ...draft, pillar_id: x })} placeholder="Choose" options={(pillars.data ?? []).filter((p) => p.active).map((p) => ({ value: String(p.id), label: `${p.brand} ${p.code} · ${p.name}` }))} />}</Field>
            <Field label="Platform">{(fid) => <Select id={fid} value={v("channel")} onChange={(x) => setDraft({ ...draft, channel: x })} placeholder="Choose" options={PLATFORMS} />}</Field>
            <Field label="Format">{(fid) => <Select id={fid} value={v("format")} onChange={(x) => setDraft({ ...draft, format: x })} placeholder="Choose" options={FORMATS} />}</Field>
            <Field label="Content type">{(fid) => <Select id={fid} value={v("content_type")} onChange={(x) => setDraft({ ...draft, content_type: x })} placeholder="Choose" options={["Core", "Supporting", "Viral/Relatable", "Product", "Recruitment"] } />}</Field>
            <Field label="Proposed publication date">{(fid) => <input id={fid} type="date" className={input} value={v("planned_publish_date")} onChange={(e) => setDraft({ ...draft, planned_publish_date: e.target.value })} />}</Field>
            {BRIEF_FIELDS.map((b) => (
              <Field key={b.key} label={b.required ? b.label : `${b.label}${b.label.includes("optional") ? "" : " (optional)"}`} hint={b.hint} className={cn(b.area && "sm:col-span-2")}>
                {(fid) => b.area ? <textarea id={fid} rows={4} className={input} value={v(b.key)} onChange={(e) => setDraft({ ...draft, [b.key]: e.target.value })} />
                  : <input id={fid} className={input} value={v(b.key)} onChange={(e) => setDraft({ ...draft, [b.key]: e.target.value })} />}
              </Field>
            ))}
            <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
              <button type="button" className={btn} disabled={!!busy} onClick={saveDraft} data-testid="os-content-save">Save draft</button>
              <button type="button" className={btnPrimary} disabled={!!busy} onClick={submitBrief} data-testid="os-content-submit">{busy === "submit" ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}Submit for Marketing review</button>
              <Uploader kind="reference" label="Add visual references" />
              <span className={cn("text-xs", muted)}>Submitting creates “Brief v{(c.brief_version ?? 0) + 1}.0” in Drive from the TPL-D23 template.</span>
            </div>
          </>) : (
            <dl className="grid gap-3 text-sm sm:col-span-2 sm:grid-cols-2">
              {BRIEF_FIELDS.map((b) => (c[b.key] ? <div key={b.key} className={cn(b.area && "sm:col-span-2")}><dt className={cn("text-xs", muted)}>{b.label.replace(" (optional)", "")}</dt><dd className="whitespace-pre-wrap">{c[b.key]}</dd></div> : null))}
            </dl>
          )}
        </div>
      </Section>

      {/* ── Actions by stage ── */}
      <Section title="Next step">
        <div className={cn(panel, "space-y-3 p-4 text-sm")} data-testid="os-content-actions">
          {stage === "brief_review" && has("reviewer") && (<>
            <p>Review brief v{c.brief_version}. {c.brief_doc_url && <a href={c.brief_doc_url} target="_blank" rel="noopener noreferrer" className={linkCls}>Open the brief</a>}</p>
            <textarea rows={2} className={input} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Comment (required to request a revision or reject)" />
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnPrimary} disabled={!!busy} onClick={() => act("approve_brief")} data-testid="os-content-approve-brief">Approve brief</button>
              <button type="button" className={btn} disabled={!!busy} onClick={() => act("revise_brief", {}, true)} data-testid="os-content-revise-brief">Request revision</button>
              <button type="button" className={btn} disabled={!!busy} onClick={() => act("reject", {}, true)}>Reject</button>
            </div>
          </>)}
          {stage === "brief_review" && !has("reviewer") && <p className={muted}>Waiting for the Marketing Manager to review brief v{c.brief_version}.</p>}
          {["brief_approved", "assigned"].includes(stage) && has("reviewer") && (
            <div className="flex flex-wrap items-end gap-2" data-testid="os-content-assign">
              <Field label="Creative PIC">{(fid) => <PersonSelect id={fid} value={creative || c.creative_person_id || ""} onChange={setCreative} placeholder="Choose" divisions={[DIV.CREATIVE]} />}</Field>
              <Field label="Deadline">{(fid) => <input id={fid} type="date" className={input} value={due} onChange={(e) => setDue(e.target.value)} />}</Field>
              <button type="button" className={btnPrimary} disabled={!!busy} onClick={() => act("assign_creative", { creative: creative || c.creative_person_id, due })} data-testid="os-content-assign-btn">{stage === "assigned" ? "Re-assign" : "Assign to Creative"}</button>
            </div>
          )}
          {["assigned", "in_production", "delivery_revision"].includes(stage) && has("creative") && (<>
            <p>{stage === "delivery_revision" ? `Revision requested: upload round ${c.delivery_round} and submit it.` : `Upload the deliverables for round ${Math.max(1, c.delivery_round)} into Drive, then submit the delivery.`} Due {fmtDate(c.creative_due)}.</p>
            <div className="flex flex-wrap items-center gap-2">
              {stage === "assigned" && <button type="button" className={btn} disabled={!!busy} onClick={() => act("start_production")}>Start production</button>}
              <Uploader kind="delivery" label={`Upload deliverables (round ${Math.max(1, c.delivery_round)})`} />
              <Uploader kind="working" label="Upload working files" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input className={cn(input, "w-72")} defaultValue={c.figma_url ?? ""} placeholder="Figma or working-file link (https://…)" onBlur={async (e) => { const u = e.target.value.trim(); if (u !== (c.figma_url ?? "")) { const { error } = await supabase.from("os_campaign_items").update({ figma_url: u || null }).eq("id", id); if (error) setErr(errText(error.message)); else item.reload(); } }} data-testid="os-content-figma" />
              <textarea rows={1} className={cn(input, "min-w-64 flex-1")} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Production note or reply to Marketing (optional)" />
              <button type="button" className={btnPrimary} disabled={!!busy} onClick={() => act("submit_delivery")} data-testid="os-content-submit-delivery">Submit delivery</button>
            </div>
          </>)}
          {["assigned", "in_production", "delivery_revision"].includes(stage) && !has("creative") && <p className={muted}>With Creative ({personLabel(people, c.creative_person_id)}), due {fmtDate(c.creative_due)}.</p>}
          {stage === "delivery_review" && has("reviewer") && (<>
            <p>Review round {c.delivery_round}. Revisions used: {usedRevisions} of {c.revision_limit}.</p>
            <textarea rows={2} className={input} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Feedback (required to request a revision or reject)" />
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnPrimary} disabled={!!busy} onClick={() => act("approve_delivery")} data-testid="os-content-approve-delivery"><CheckCircle2 size={14} aria-hidden="true" />Accept as final</button>
              <button type="button" className={btn} disabled={!!busy || usedRevisions >= c.revision_limit} onClick={() => act("revise_delivery", {}, true)} data-testid="os-content-revise-delivery">Request revision</button>
              <button type="button" className={btn} disabled={!!busy} onClick={() => act("reject", {}, true)}>Reject</button>
              {usedRevisions >= c.revision_limit && <button type="button" className={btn} disabled={!!busy} onClick={() => act("allow_round")}>Allow one more round</button>}
            </div>
          </>)}
          {stage === "delivery_review" && !has("reviewer") && <p className={muted}>Round {c.delivery_round} is with the Marketing Manager for review.</p>}
          {["final_approved", "scheduled"].includes(stage) && has("growth") && (<>
            {stage === "scheduled" ? <p className="rounded-lg bg-[#EAF4F1] px-3 py-2" data-testid="os-content-scheduled-note"><b>Already scheduled for {fmtDate(c.planned_publish_date)}.</b> It posts by itself, so nobody needs to post it again. After it goes live, add the links under “Where it goes”, then mark it published below.</p>
              : <p>Final content is ready for distribution{c.caption ? " with the approved caption" : ""}.</p>}
            {stage !== "scheduled" && <div className="flex flex-wrap items-end gap-2">
              <Field label="Distribution PIC">{(fid) => <PersonSelect id={fid} value={growth || c.growth_person_id || ""} onChange={setGrowth} placeholder="Choose" divisions={[DIV.GROWTH]} />}</Field>
              <button type="button" className={btn} disabled={!!busy || !growth} onClick={() => act("assign_growth", { growth })}>Assign</button>
              <Field label="Publication date">{(fid) => <input id={fid} type="date" className={input} value={pubDate || c.planned_publish_date || ""} onChange={(e) => setPubDate(e.target.value)} />}</Field>
              <button type="button" className={btn} disabled={!!busy} onClick={() => act("schedule", { date: pubDate || c.planned_publish_date })} data-testid="os-content-schedule">Schedule</button>
            </div>}
            <div className="flex flex-wrap items-center gap-2">
              <input className={cn(input, "w-80")} value={pubUrl} onChange={(e) => setPubUrl(e.target.value)} placeholder="Live post link (https://…)" data-testid="os-content-pub-url" />
              <button type="button" className={btnPrimary} disabled={!!busy} onClick={() => act("publish", { url: pubUrl.trim() })} data-testid="os-content-publish">Mark published</button>
              <Uploader kind="proof" label="Upload proof (screenshot)" />
            </div>
          </>)}
          {stage === "published" && <><p>Published {fmtDate(c.actual_publish_date)} · <a href={c.published_link} target="_blank" rel="noopener noreferrer" className={linkCls}>live post</a>.</p><ContentResults itemId={c.id} publishedOn={c.actual_publish_date ?? null} /></>}
          {["rejected", "cancelled"].includes(stage) && <p className={muted}>{STAGES[stage].label}. The record and its history are kept.</p>}
          {stage === "on_hold" && has("reviewer") && <button type="button" className={btn} onClick={() => act("resume")}>Resume</button>}
          {!["published", "rejected", "cancelled", "on_hold"].includes(stage) && has("reviewer") && (
            <details className="text-xs"><summary className={cn("cursor-pointer", muted)}>More: hold or cancel</summary>
              <div className="mt-2 flex flex-wrap gap-2"><button type="button" className={btn} onClick={() => act("hold")}>Put on hold</button><button type="button" className={btn} onClick={() => act("cancel", {}, true)}>Cancel (comment above)</button></div>
            </details>
          )}
          {editable && <p className={muted}>Finish the brief above and submit it for review.</p>}
        </div>
      </Section>

      {/* ── Files ── */}
      <Section title="Files">
        <div className={cn(panel, "space-y-3 p-4 text-sm")} data-testid="os-content-files">
          {rounds.map((rd) => {
            const fs = (files.data ?? []).filter((f) => f.kind === "delivery" && f.round === rd);
            const final = fs.some((f) => f.is_final);
            return (
              <div key={rd} className={cn("rounded-lg border p-2.5", final ? "border-[#BFE3CB] bg-[#F3FBF5]" : "border-[#EEF1F5]")}>
                <p className="mb-1 flex items-center gap-2 font-medium">Round {rd}{final && <Badge tone="green">Final</Badge>}<span className={cn("text-xs font-normal", muted)}>{fs.length} file(s)</span></p>
                <ul className="grid gap-1 md:grid-cols-2">{fs.map((f) => <li key={f.id} className="flex min-w-0 items-center gap-2"><a href={f.url} target="_blank" rel="noopener noreferrer" className={cn(linkCls, "truncate font-normal")}>{f.file_name}</a><span className={cn("shrink-0 text-[11px]", muted)}>{personLabel(people, f.uploaded_by)} · {fmtDateTime(f.uploaded_at)}</span></li>)}</ul>
              </div>
            );
          })}
          {["brief", "reference", "working", "proof"].map((k) => {
            const fs = (files.data ?? []).filter((f) => f.kind === k);
            if (!fs.length) return null;
            return <div key={k}><p className={cn("mb-1 text-xs font-semibold uppercase tracking-wide", muted)}>{k === "brief" ? "Brief versions" : k === "reference" ? "References" : k === "working" ? "Working files" : "Publication proof"}</p>
              <ul className="space-y-0.5">{fs.map((f) => <li key={f.id}><a href={f.url} target="_blank" rel="noopener noreferrer" className={cn(linkCls, "font-normal")}>{f.file_name}</a> <span className={cn("text-[11px]", muted)}>{fmtDateTime(f.uploaded_at)}</span></li>)}</ul></div>;
          })}
          {c.figma_url && <p>Figma / working link: <a href={c.figma_url} target="_blank" rel="noopener noreferrer" className={linkCls}>open</a></p>}
          {!(files.data ?? []).length && <p className={muted}>No files yet.</p>}
        </div>
      </Section>

      {/* ── History ── */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Brief versions">
          <ul className={cn(panel, "divide-y divide-[#EEF1F5] text-sm")} data-testid="os-content-versions">
            {(versions.data ?? []).map((x) => (
              <li key={x.id} className="px-3 py-2">
                <p className="flex flex-wrap items-center gap-2"><span className="font-medium">v{x.version}</span>{x.doc_url && <a href={x.doc_url} target="_blank" rel="noopener noreferrer" className={linkCls}>Doc</a>}
                  <Badge tone={x.decision === "approved" ? "green" : x.decision === "revision_requested" ? "amber" : x.decision === "rejected" ? "red" : "violet"}>{x.decision ? x.decision.replace("_", " ") : "in review"}</Badge>
                  <span className={cn("text-xs", muted)}>{personLabel(people, x.submitted_by)} · {fmtDateTime(x.submitted_at)}</span></p>
                {x.comment && <p className="mt-0.5 text-xs">{personLabel(people, x.decided_by)}: {x.comment}</p>}
              </li>
            ))}
            {!(versions.data ?? []).length && <li className={cn("px-3 py-2", muted)}>Not submitted yet.</li>}
          </ul>
        </Section>
        <Section title="History">
          <ul className={cn(panel, "max-h-96 divide-y divide-[#EEF1F5] overflow-y-auto text-sm")} data-testid="os-content-history">
            {(events.data ?? []).map((e) => (
              <li key={e.id} className="px-3 py-1.5"><span className={cn("text-xs", muted)}>{fmtDateTime(e.at)} · {personLabel(people, e.actor_person_id)}</span>
                <p>{e.action.replace(/_/g, " ")}{e.to_stage && e.to_stage !== e.from_stage ? ` → ${STAGES[e.to_stage]?.label ?? e.to_stage}` : ""}{e.round ? (/brief/.test(e.action) ? ` · brief v${e.round}` : ` · round ${e.round}`) : ""}{e.comment ? `: ${e.comment.replace(/(PPL-\d{4})/g, (id) => people.get(id)?.short_name || people.get(id)?.full_name || id)}` : ""}</p></li>
            ))}
          </ul>
        </Section>
      </div>
      {has("reviewer") && !["published", "rejected", "cancelled"].includes(stage) && (
        <p className={cn("text-xs", muted)}>Revision rounds for Creative: {c.revision_limit} (default 2). <button type="button" className={linkCls} onClick={() => act("allow_round")}>Allow one more</button></p>
      )}
    </div>
  );
}

export function NewContentButton() {
  const [open, setOpen] = useState(false);
  return <><button type="button" className={btnPrimary} onClick={() => setOpen(true)} data-testid="os-content-new-btn"><Plus size={15} aria-hidden="true" />New content brief</button><NewContentSheet open={open} onClose={() => setOpen(false)} /></>;
}
