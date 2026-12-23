"use client";

// Growth and Marketing reporting on one shared data set: the 7-day performance queue, community distribution,
// monthly follower counts, adjustable targets and the monthly report. Every read is the signed-in person's own query
// (RLS); targets are edited by founders and managers only and keep their history (a new row per effective date).
import Link from "next/link";
import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { friendlyError, useDirectory, useQuery } from "@/components/os/data";
import { PERF_STATUS } from "@/components/os/content-results";
import { DIV, PersonSelect } from "@/components/os/pickers";
import { Badge, Empty, ErrorLine, Field, Loading, Section, Select, Stat, btn, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { fmtDate, personLabel, relativeDue, todayJakarta } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

function Table({ head, rows, empty, testId }: { head: string[]; rows: React.ReactNode[][]; empty: string; testId?: string }) {
  if (!rows.length) return <Empty compact title={empty} />;
  return (
    <div className="overflow-x-auto rounded-xl border border-[#E6E9EE] bg-white" data-testid={testId}>
      <table className="w-full min-w-[640px] border-collapse text-[13px]">
        <thead><tr>{head.map((h) => <th key={h} className="border-b border-[#DDE2E8] bg-[#F7F8FA] px-2.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-[#66768A]">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="align-top hover:bg-[#FAFBFC]">{r.map((c, j) => <td key={j} className="border-b border-[#EEF1F5] px-2.5 py-1.5">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

// ── 7-day performance queue ─────────────────────────────────────────────────────────────────────────────────────
type PerfRow = { item_id: string; published_on: string; due_on: string; status: string; below_target: boolean | null; target_likes: number | null };
type ItemLite = { id: string; title: string; channel: string | null; growth_person_id: string | null; published_link: string | null; pillar_id: number | null };
export function PerformanceQueue({ statuses = ["awaiting_report", "report_submitted", "reviewed"] }: { statuses?: string[] }) {
  const dir = useDirectory();
  const perf = useQuery<PerfRow[]>((s) => s.from("os_content_performance").select("item_id, published_on, due_on, status, below_target, target_likes").in("status", statuses).order("due_on"), [statuses.join()]);
  const ids = (perf.data ?? []).map((p) => p.item_id);
  const items = useQuery<ItemLite[]>((s) => ids.length ? s.from("os_campaign_items").select("id, title, channel, growth_person_id, published_link, pillar_id").in("id", ids) : Promise.resolve({ data: [], error: null }), [ids.join()]);
  const byId = new Map((items.data ?? []).map((i) => [i.id, i]));
  const today = todayJakarta();
  return (
    <>
      <ErrorLine message={perf.error} />
      <Table testId="os-perf-queue" empty="Nothing waiting. Published content appears here until its 7-day report is reviewed." head={["Content", "Platform", "Published", "Report due", "Status", "Growth PIC", "Target"]}
        rows={(perf.data ?? []).map((p) => {
          const it = byId.get(p.item_id);
          const due = p.status === "awaiting_report" ? relativeDue(p.due_on, today) : null;
          return [
            <Link key="t" href={`/os/content/${p.item_id}`} className={cn(linkCls, "font-normal")}>{it?.title ?? p.item_id}</Link>, it?.channel ?? "—", fmtDate(p.published_on, { year: false }),
            <span key="d" className={cn("tabular-nums", due?.overdue && "font-medium text-[#A12D2F]")}>{p.status === "awaiting_report" ? (due?.overdue ? due.label : fmtDate(p.due_on, { year: false })) : "—"}</span>,
            <Badge key="s" tone={PERF_STATUS[p.status]?.tone ?? "neutral"}>{PERF_STATUS[p.status]?.label ?? p.status}</Badge>,
            personLabel(dir?.peopleById ?? new Map(), it?.growth_person_id, "—"),
            p.below_target == null ? "—" : p.below_target ? <Badge key="b" tone="amber">Below {p.target_likes}</Badge> : <Badge key="b" tone="green">Met</Badge>,
          ];
        })} />
      <p className={cn("mt-1.5 text-xs", muted)}>Reminders go to the Growth PIC on the due day (08:00 WIB) and to the Growth Manager when a report is 3 days late. A below-target flag is for discussion with context; it doesn&apos;t count against anyone automatically.</p>
    </>
  );
}

// ── Targets ─────────────────────────────────────────────────────────────────────────────────────────────────────
type Target = { id: number; key: string; scope: string; value: number; unit: string | null; effective_from: string; note: string | null; set_by: string | null };
export const TARGET_KEYS = [
  { value: "content_min_likes", label: "Minimum likes per post (7 days)" },
  { value: "follower_growth_monthly", label: "Follower growth per month" },
  { value: "people_member_stories_monthly", label: "Member stories per month" },
];
export function TargetsPanel({ keys }: { keys?: string[] }) {
  const { supabase, me } = useOsMe();
  const dir = useDirectory();
  const rows = useQuery<Target[]>((s) => { const q = s.from("os_targets").select("*").order("key").order("scope").order("effective_from", { ascending: false }); return keys ? q.in("key", keys) : q; }, [keys?.join()]);
  const [f, setF] = useState({ key: keys?.[0] ?? "content_min_likes", scope: "all", value: "", effective_from: todayJakarta(), note: "" });
  const [err, setErr] = useState<string | null>(null);
  const leader = me.person.org_role === "founder" || me.person.org_role === "manager" || me.divisions.some((d) => d.is_manager);
  const save = async () => {
    setErr(null);
    const { error } = await supabase.from("os_targets").insert({ key: f.key, scope: f.scope.trim().toLowerCase() || "all", value: Number(f.value), effective_from: f.effective_from, note: f.note.trim() || null });
    if (error) return setErr(friendlyError(error.message));
    setF({ ...f, value: "", note: "" }); rows.reload();
  };
  return (
    <div className="space-y-3" data-testid="os-targets">
      <Table empty="No targets set yet." head={["Target", "Applies to", "Value", "From", "Set by", "Note"]}
        rows={(rows.data ?? []).map((t) => [TARGET_KEYS.find((k) => k.value === t.key)?.label ?? t.key, t.scope, <b key="v">{t.value}</b>, fmtDate(t.effective_from), personLabel(dir?.peopleById ?? new Map(), t.set_by, "—"), t.note ?? ""])} />
      {leader && (
        <div className={cn(panel, "grid gap-2 p-3 sm:grid-cols-6")}>
          <Select ariaLabel="Target" value={f.key} onChange={(v) => setF({ ...f, key: v })} options={TARGET_KEYS.filter((k) => !keys || keys.includes(k.value))} className="sm:col-span-2" />
          <input className={input} aria-label="Applies to" placeholder="all / instagram / linkedin" value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value })} />
          <input className={input} type="number" min={0} aria-label="Value" placeholder="Value" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} />
          <input className={input} type="date" aria-label="Effective from" value={f.effective_from} onChange={(e) => setF({ ...f, effective_from: e.target.value })} />
          <button type="button" className={btnPrimary} disabled={f.value === ""} onClick={save}>Set target</button>
          <input className={cn(input, "sm:col-span-6")} aria-label="Why" placeholder="Why this target (optional)" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </div>
      )}
      <ErrorLine message={rows.error ?? err} />
      <p className={cn("text-xs", muted)}>A new value starts on its date; earlier months keep the target that applied then. Founders and managers set targets.</p>
    </div>
  );
}

// ── Follower counts ─────────────────────────────────────────────────────────────────────────────────────────────
type Followers = { id: number; platform: string; account_handle: string; month: string; followers: number; source: string; evidence_url: string | null; recorded_by: string | null };
const PLATFORMS = ["instagram", "linkedin", "tiktok", "youtube", "x", "whatsapp_channel", "discord", "other"];
const monthStart = (d = todayJakarta()) => `${d.slice(0, 7)}-01`;
export function FollowerCounts() {
  const { supabase } = useOsMe();
  const rows = useQuery<Followers[]>((s) => s.from("os_follower_counts").select("*").order("month", { ascending: false }).order("platform").limit(120), []);
  const [f, setF] = useState({ platform: "instagram", account_handle: "@iels.co", month: monthStart(), followers: "", evidence_url: "" });
  const [err, setErr] = useState<string | null>(null);
  const prev = useMemo(() => {
    const m = new Map<string, Followers[]>();
    for (const r of rows.data ?? []) { const k = `${r.platform}|${r.account_handle}`; m.set(k, [...(m.get(k) ?? []), r]); }
    return m;
  }, [rows.data]);
  const save = async () => {
    setErr(null);
    const { error } = await supabase.from("os_follower_counts").upsert({ platform: f.platform, account_handle: f.account_handle.trim(), month: `${f.month.slice(0, 7)}-01`, followers: Number(f.followers), evidence_url: f.evidence_url.trim() || null }, { onConflict: "platform,account_handle,month" });
    if (error) return setErr(friendlyError(error.message));
    setF({ ...f, followers: "", evidence_url: "" }); rows.reload();
  };
  return (
    <div className="space-y-3" data-testid="os-followers">
      <Table empty="No follower counts yet. Record each account once a month." head={["Month", "Platform", "Account", "Followers", "Change", "Evidence"]}
        rows={(rows.data ?? []).map((r) => {
          const list = prev.get(`${r.platform}|${r.account_handle}`) ?? [];
          const before = list.find((x) => x.month < r.month);
          const d = before ? r.followers - before.followers : null;
          return [fmtDate(r.month).replace(/^\d+ /, ""), r.platform, r.account_handle, r.followers.toLocaleString("en"), d == null ? "—" : <span key="d" className={d < 0 ? "text-[#A12D2F]" : "text-[#22663F]"}>{d > 0 ? "+" : ""}{d}</span>,
            r.evidence_url ? <a key="e" className={linkCls} href={r.evidence_url} target="_blank" rel="noopener noreferrer">screenshot</a> : "—"];
        })} />
      <div className={cn(panel, "grid gap-2 p-3 sm:grid-cols-6")}>
        <Select ariaLabel="Platform" value={f.platform} onChange={(v) => setF({ ...f, platform: v })} options={PLATFORMS} />
        <input className={input} aria-label="Account" value={f.account_handle} onChange={(e) => setF({ ...f, account_handle: e.target.value })} />
        <input className={input} type="month" aria-label="Month" value={f.month.slice(0, 7)} onChange={(e) => setF({ ...f, month: `${e.target.value}-01` })} />
        <input className={input} type="number" min={0} aria-label="Followers" placeholder="Followers" value={f.followers} onChange={(e) => setF({ ...f, followers: e.target.value })} />
        <input className={input} aria-label="Evidence" placeholder="Screenshot link" value={f.evidence_url} onChange={(e) => setF({ ...f, evidence_url: e.target.value })} />
        <button type="button" className={btnPrimary} disabled={!f.followers} onClick={save}>Save</button>
      </div>
      <ErrorLine message={rows.error ?? err} />
    </div>
  );
}

// ── Community distribution ──────────────────────────────────────────────────────────────────────────────────────
type Channel = { key: string; label: string; kind: string; link: string | null; active: boolean };
type Dist = { id: number; item_id: string | null; campaign_id: string | null; channel_key: string; target_label: string | null; pic_person_id: string | null; status: string; planned_on: string | null; distributed_on: string | null; evidence_url: string | null; note: string | null };
export function CommunityDistribution({ itemId, campaignId }: { itemId?: string; campaignId?: string }) {
  const { supabase } = useOsMe();
  const dir = useDirectory();
  const channels = useQuery<Channel[]>((s) => s.from("os_distribution_channels").select("*").eq("active", true).order("sort"), []);
  const rows = useQuery<Dist[]>((s) => {
    let q = s.from("os_content_distributions").select("*").order("created_at", { ascending: false }).limit(200);
    if (itemId) q = q.eq("item_id", itemId); else if (campaignId) q = q.eq("campaign_id", campaignId);
    return q;
  }, [itemId, campaignId]);
  const [f, setF] = useState({ channel_key: "whatsapp_community", target_label: "", pic_person_id: "", planned_on: "", item_id: itemId ?? "", campaign_id: campaignId ?? "" });
  const [err, setErr] = useState<string | null>(null);
  const run = async (p: PromiseLike<{ error: { message: string } | null }>) => { setErr(null); const { error } = await p; if (error) setErr(friendlyError(error.message)); else rows.reload(); };
  const label = (k: string) => channels.data?.find((c) => c.key === k)?.label ?? k;
  return (
    <div className="space-y-3" data-testid="os-distribution">
      <Table empty="No community distribution planned yet." head={["Content / campaign", "Channel", "Group", "PIC", "Status", "Date", "Evidence"]}
        rows={(rows.data ?? []).map((d) => [
          d.item_id ? <Link key="i" className={cn(linkCls, "font-normal")} href={`/os/content/${d.item_id}`}>{d.item_id}</Link> : d.campaign_id ?? "—", label(d.channel_key), d.target_label ?? "—",
          personLabel(dir?.peopleById ?? new Map(), d.pic_person_id, "—"),
          d.status === "done" ? <Badge key="s" tone="green">Done</Badge> : d.status === "skipped" ? <Badge key="s">Skipped</Badge> : (
            <span key="s" className="flex gap-1">
              <button type="button" className={cn(btn, "min-h-8 px-2")} onClick={() => { const ev = window.prompt("Link to the message or a screenshot (https://…), optional") ?? ""; run(supabase.from("os_content_distributions").update({ status: "done", distributed_on: todayJakarta(), evidence_url: ev.trim() || null, updated_at: new Date().toISOString() }).eq("id", d.id)); }}>Mark done</button>
              <button type="button" className={cn(btn, "min-h-8 px-2")} onClick={() => run(supabase.from("os_content_distributions").update({ status: "skipped", updated_at: new Date().toISOString() }).eq("id", d.id))}>Skip</button>
            </span>),
          fmtDate(d.distributed_on ?? d.planned_on, { year: false }),
          d.evidence_url ? <a key="e" className={linkCls} href={d.evidence_url} target="_blank" rel="noopener noreferrer">evidence</a> : "—",
        ])} />
      <div className={cn(panel, "grid gap-2 p-3 sm:grid-cols-6")}>
        {!itemId && !campaignId && <input className={input} aria-label="Content id" placeholder="Content id (MKT-…)" value={f.item_id} onChange={(e) => setF({ ...f, item_id: e.target.value.trim() })} />}
        <Select ariaLabel="Channel" value={f.channel_key} onChange={(v) => setF({ ...f, channel_key: v })} options={(channels.data ?? []).map((c) => ({ value: c.key, label: c.label }))} />
        <input className={input} aria-label="Group" placeholder="Group / channel name" value={f.target_label} onChange={(e) => setF({ ...f, target_label: e.target.value })} />
        <PersonSelect ariaLabel="PIC" value={f.pic_person_id} onChange={(v) => setF({ ...f, pic_person_id: v })} placeholder="PIC" divisions={[DIV.GROWTH]} />
        <input className={input} type="date" aria-label="Planned on" value={f.planned_on} onChange={(e) => setF({ ...f, planned_on: e.target.value })} />
        <button type="button" className={btnPrimary} disabled={!f.item_id && !f.campaign_id} onClick={() => run(supabase.from("os_content_distributions").insert({ item_id: f.item_id || null, campaign_id: f.campaign_id || null, channel_key: f.channel_key, target_label: f.target_label.trim() || null, pic_person_id: f.pic_person_id || null, planned_on: f.planned_on || null }))}><Plus size={14} aria-hidden="true" />Plan</button>
      </div>
      <ErrorLine message={rows.error ?? channels.error ?? err} />
      <p className={cn("text-xs", muted)}>Which channels a campaign uses is decided per campaign. Founders, managers and Growth can add channels.</p>
    </div>
  );
}

// ── Monthly report (Growth or Marketing) ─────────────────────────────────────────────────────────────────────────
type Summary = { month: string; published: number; reported: number; awaiting_report: number; below_target: number; min_likes_target: number | null; totals: Record<string, number | null>;
  by_platform: { platform: string; posts: number; likes: number | null; reach: number | null; avg_er: number | null }[];
  by_pillar: { pillar: string; posts: number; likes: number | null; avg_likes: number | null; reach: number | null; avg_er: number | null }[];
  by_format: { format: string; posts: number; avg_likes: number | null; avg_er: number | null }[];
  by_campaign: { campaign: string; posts: number; likes: number | null; reach: number | null }[];
  best: { id: string; title: string; channel: string | null; likes: number | null; reach: number | null; er: number | null }[];
  lowest: { id: string; title: string; channel: string | null; likes: number | null; reach: number | null; er: number | null }[];
  followers: { platform: string; account_handle: string; followers: number; growth: number | null; growth_target: number | null }[] };
type Report = { id: number; division_id: string; month: string; status: string; highlights: string | null; learnings: string | null; recommendations: string | null; submitted_by: string | null; submitted_at: string | null; reviewed_by: string | null; reviewed_at: string | null; review_note: string | null };

export function MonthlyReport({ division }: { division: "DIV-03" | "DIV-10" }) {
  const { supabase, me } = useOsMe();
  const dir = useDirectory();
  const [month, setMonth] = useState(monthStart());
  const sum = useQuery<Summary>((s) => s.rpc("os_content_month_summary", { p_month: month }), [month]);
  const rep = useQuery<Report | null>((s) => s.from("os_monthly_reports").select("*").eq("division_id", division).eq("month", month).maybeSingle(), [division, month]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const r = rep.data;
  const val = (k: "highlights" | "learnings" | "recommendations") => draft[k] ?? r?.[k] ?? "";
  const leader = me.person.org_role === "founder" || me.person.org_role === "manager" || me.divisions.some((d) => d.is_manager);
  const save = async (status?: "submitted" | "reviewed") => {
    setErr(null);
    const now = new Date().toISOString();
    const row: Record<string, unknown> = { division_id: division, month, highlights: val("highlights") || null, learnings: val("learnings") || null, recommendations: val("recommendations") || null, metrics: sum.data ?? {},
      best_item_ids: (sum.data?.best ?? []).map((b) => b.id), lowest_item_ids: (sum.data?.lowest ?? []).map((b) => b.id), updated_at: now };
    if (status === "submitted") Object.assign(row, { status, submitted_by: me.person.id, submitted_at: now });
    if (status === "reviewed") Object.assign(row, { status, reviewed_by: me.person.id, reviewed_at: now, review_note: draft.review_note || null });
    const { error } = await supabase.from("os_monthly_reports").upsert(row, { onConflict: "division_id,month" });
    if (error) return setErr(friendlyError(error.message));
    setDraft({}); rep.reload();
  };
  const s = sum.data;
  const n = (x: number | null | undefined) => (x == null ? "—" : Number(x).toLocaleString("en"));
  return (
    <div className="space-y-4" data-testid={`os-monthly-report-${division}`}>
      <div className="flex flex-wrap items-center gap-2">
        <input type="month" className={cn(input, "w-auto")} aria-label="Month" value={month.slice(0, 7)} onChange={(e) => setMonth(`${e.target.value}-01`)} />
        {r && <Badge tone={r.status === "reviewed" ? "green" : r.status === "submitted" ? "blue" : "neutral"}>{r.status}</Badge>}
      </div>
      <ErrorLine message={sum.error ?? rep.error ?? err} />
      {!s ? <Loading /> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label="Published" value={s.published} />
            <Stat label="7-day reports in" value={`${s.reported}/${s.published}`} tone={s.awaiting_report ? "amber" : undefined} />
            <Stat label="Likes" value={n(s.totals?.likes)} />
            <Stat label="Reach" value={n(s.totals?.reach)} />
            <Stat label={`Below ${s.min_likes_target ?? "—"} likes`} value={s.below_target} tone={s.below_target ? "amber" : undefined} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Section title="By platform"><Table empty="No published content this month." head={["Platform", "Posts", "Likes", "Reach", "Avg ER"]} rows={s.by_platform.map((x) => [x.platform, x.posts, n(x.likes), n(x.reach), x.avg_er == null ? "—" : `${x.avg_er}%`])} /></Section>
            <Section title="By content pillar"><Table empty="No pillar data." head={["Pillar", "Posts", "Avg likes", "Reach", "Avg ER"]} rows={s.by_pillar.map((x) => [x.pillar, x.posts, n(x.avg_likes), n(x.reach), x.avg_er == null ? "—" : `${x.avg_er}%`])} /></Section>
            <Section title="Best performing"><Table empty="No 7-day results yet." head={["Content", "Platform", "Likes", "Reach", "ER"]} rows={s.best.map((x) => [<Link key="l" className={cn(linkCls, "font-normal")} href={`/os/content/${x.id}`}>{x.title}</Link>, x.channel ?? "—", n(x.likes), n(x.reach), x.er == null ? "—" : `${x.er}%`])} /></Section>
            <Section title="Lowest performing"><Table empty="No 7-day results yet." head={["Content", "Platform", "Likes", "Reach", "ER"]} rows={s.lowest.map((x) => [<Link key="l" className={cn(linkCls, "font-normal")} href={`/os/content/${x.id}`}>{x.title}</Link>, x.channel ?? "—", n(x.likes), n(x.reach), x.er == null ? "—" : `${x.er}%`])} /></Section>
            <Section title="By campaign"><Table empty="No campaigns." head={["Campaign", "Posts", "Likes", "Reach"]} rows={s.by_campaign.map((x) => [x.campaign, x.posts, n(x.likes), n(x.reach)])} /></Section>
            <Section title="Followers"><Table empty="Record follower counts for this month first." head={["Account", "Followers", "Growth", "Target"]} rows={s.followers.map((x) => [`${x.platform} ${x.account_handle}`, n(x.followers), x.growth == null ? "—" : `${x.growth > 0 ? "+" : ""}${x.growth}`, x.growth_target == null ? "Not set" : n(x.growth_target)])} /></Section>
            <Section title="By format"><Table empty="No data." head={["Format", "Posts", "Avg likes", "Avg ER"]} rows={s.by_format.map((x) => [x.format, x.posts, n(x.avg_likes), x.avg_er == null ? "—" : `${x.avg_er}%`])} /></Section>
          </div>
          <div className={cn(panel, "space-y-3 p-4")}>
            {(["highlights", "learnings", "recommendations"] as const).map((k) => (
              <Field key={k} label={k === "highlights" ? "Highlights and trends" : k === "learnings" ? "Learnings" : "Recommendations for next month"}>
                {(id) => <textarea id={id} rows={3} className={input} value={val(k)} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} disabled={r?.status === "reviewed"} />}
              </Field>
            ))}
            {r?.status === "submitted" && leader && <Field label="Review note">{(id) => <textarea id={id} rows={2} className={input} value={draft.review_note ?? ""} onChange={(e) => setDraft({ ...draft, review_note: e.target.value })} />}</Field>}
            {r?.review_note && <p className="text-sm"><b>Review:</b> {r.review_note} ({personLabel(dir?.peopleById ?? new Map(), r.reviewed_by, "—")})</p>}
            <div className="flex flex-wrap gap-2">
              {r?.status !== "reviewed" && <button type="button" className={btn} onClick={() => save()}>Save draft</button>}
              {(!r || r.status === "draft") && <button type="button" className={btnPrimary} onClick={() => save("submitted")}>Submit report</button>}
              {r?.status === "submitted" && leader && <button type="button" className={btnPrimary} onClick={() => save("reviewed")}>Mark reviewed</button>}
            </div>
            <p className={cn("text-xs", muted)}>Figures come from the 7-day reports and follower counts; Marketing and Growth read the same numbers. Saving stores a snapshot of the figures with the report.</p>
          </div>
        </>
      )}
    </div>
  );
}
