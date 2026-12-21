"use client";

// Weekly update: changes people need to know (strategy, priorities, KPI targets, assignments, timeline, decisions)
// collected during the week and published once by a founder. Managers see published items for managers; everyone
// sees items marked for everyone. Drafts are visible to founders and to the manager who wrote them.
import Link from "next/link";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useOsMe } from "@/components/os/OsProvider";
import { friendlyError, useDirectory, useMyScope, useQuery } from "@/components/os/data";
import { Badge, Empty, ErrorLine, Field, Loading, PageTitle, Section, Select, btn, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { fmtDate, personLabel } from "@/lib/os/meta";
import { weekOf } from "@/lib/os/kpi-plan";
import { cn } from "@/lib/utils";

type Item = { id: string; week_of: string; kind: string; title: string; what_changed: string; why: string | null; who_affected: string | null; divisions: string[];
  audience: "managers" | "everyone"; action_required: string | null; effective_on: string | null; links: { label: string; href: string }[]; related_type: string | null;
  related_id: string | null; status: "draft" | "published" | "withdrawn"; source: "manual" | "auto"; created_by: string | null; published_at: string | null };

const KINDS = [
  { value: "strategy", label: "Strategy" }, { value: "decision", label: "Decision" }, { value: "priority", label: "Priority" }, { value: "project", label: "Project" },
  { value: "kpi_target", label: "KPI target" }, { value: "assignment", label: "Assignment" }, { value: "timeline", label: "Timeline" },
  { value: "responsibility", label: "Responsibility" }, { value: "operations", label: "Operations" },
];
const kindLabel = (k: string) => KINDS.find((x) => x.value === k)?.label ?? k;
const relatedHref = (t: string | null, id: string | null) => !t || !id ? null : t === "kpi" ? `/os/kpis/${id}` : t === "task" ? `/os/tasks/${id}` : t === "project" ? `/os/projects/${id}` : null;
const today = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10); // Jakarta date

export default function UpdatesPage() {
  const params = useSearchParams();
  const { supabase } = useOsMe();
  const dir = useDirectory();
  const { isFounder, isManager, managed } = useMyScope();
  const thisWeek = weekOf(today());
  const items = useQuery<Item[]>((s) => s.from("os_change_items").select("*").order("week_of", { ascending: false }).order("kind").order("id"), []);
  const weeks = Array.from(new Set([thisWeek, ...(items.data ?? []).map((i) => i.week_of)])).sort().reverse();
  const [week, setWeek] = useState(params.get("week") ?? thisWeek);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const blank = { kind: "priority", title: "", what_changed: "", why: "", who_affected: "", division: "", audience: "managers", action_required: "", effective_on: "" };
  const [f, setF] = useState(blank);
  const list = (items.data ?? []).filter((i) => i.week_of === week && i.status !== "withdrawn");
  const drafts = list.filter((i) => i.status === "draft");
  const published = list.filter((i) => i.status === "published");
  const mine = (i: Item) => !managed.size || !i.divisions.length || i.divisions.some((d) => managed.has(d));

  async function add() {
    setErr(null); setOk(null);
    if (f.title.trim().length < 3 || !f.what_changed.trim()) return setErr("Give a title and say what changed.");
    const { error } = await supabase.from("os_change_items").insert({ week_of: week, kind: f.kind, title: f.title.trim(), what_changed: f.what_changed.trim(), why: f.why.trim() || null,
      who_affected: f.who_affected.trim() || null, divisions: f.division ? [f.division] : [], audience: f.audience, action_required: f.action_required.trim() || null,
      effective_on: f.effective_on || null, status: "draft" });
    if (error) return setErr(friendlyError(error.message));
    setF(blank); setOk("Draft added. A founder reviews and publishes the week."); items.reload();
  }
  async function withdraw(id: string) {
    setErr(null);
    const { error } = await supabase.from("os_change_items").update({ status: "withdrawn" }).eq("id", id);
    if (error) return setErr(friendlyError(error.message));
    items.reload();
  }
  async function publish() {
    setErr(null); setOk(null);
    const { data, error } = await supabase.rpc("os_weekly_update_publish", { p_week: week, p_ids: null });
    if (error) return setErr(friendlyError(error.message));
    setOk(`${data ?? 0} change${data === 1 ? "" : "s"} published. Each affected person gets one notification for the week.`); items.reload();
  }

  const Card = ({ i }: { i: Item }) => {
    const rel = relatedHref(i.related_type, i.related_id);
    return (
      <li className={cn(panel, "p-4")} data-testid="os-update-item">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <Badge tone="blue">{kindLabel(i.kind)}</Badge>
          {i.status === "draft" && <Badge tone="amber">Draft</Badge>}
          {i.audience === "everyone" && <Badge tone="teal">Everyone</Badge>}
          {i.divisions.map((d) => <Badge key={d}>{dir?.divisionById.get(d)?.name ?? d}</Badge>)}
          {i.source === "auto" && <span className={cn("text-xs", muted)}>collected automatically</span>}
        </div>
        <p className="font-medium">{i.title}</p>
        <dl className="mt-2 grid gap-1 text-sm">
          <div><dt className="inline font-medium">What changed: </dt><dd className="inline whitespace-pre-line">{i.what_changed}</dd></div>
          {i.why && <div><dt className="inline font-medium">Why: </dt><dd className="inline">{i.why}</dd></div>}
          {i.who_affected && <div><dt className="inline font-medium">Who is affected: </dt><dd className="inline">{i.who_affected}</dd></div>}
          {i.action_required && <div><dt className="inline font-medium">What to do: </dt><dd className="inline">{i.action_required}</dd></div>}
          {i.effective_on && <div><dt className="inline font-medium">From: </dt><dd className="inline">{fmtDate(i.effective_on)}</dd></div>}
        </dl>
        <div className="mt-2 flex flex-wrap gap-3 text-sm">
          {rel && <Link href={rel} className={linkCls}>Open {i.related_id}</Link>}
          {(i.links ?? []).map((l) => <Link key={l.href} href={l.href} className={linkCls}>{l.label}</Link>)}
          {i.status === "draft" && isFounder && <button type="button" className={cn(linkCls, "text-[#A12D2F]")} onClick={() => withdraw(i.id)}>Withdraw</button>}
        </div>
        <p className={cn("mt-2 text-xs", muted)}>{i.id} · added by {personLabel(dir?.peopleById ?? new Map(), i.created_by, "the system")}{i.published_at ? ` · published ${fmtDate(i.published_at)}` : ""}</p>
      </li>
    );
  };

  return (
    <div>
      <PageTitle title="Weekly update" description="What changed this week, why, who it affects and what to do. Collected during the week and published once by a founder, so nobody gets a message per change." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Select ariaLabel="Week" value={week} onChange={setWeek} options={weeks.map((w) => ({ value: w, label: `Week of ${fmtDate(w)}` }))} className="w-56" />
        {isFounder && drafts.length > 0 && <button type="button" className={btnPrimary} onClick={publish}>Publish {drafts.length} draft{drafts.length === 1 ? "" : "s"}</button>}
      </div>
      <ErrorLine message={err ?? items.error} />
      {ok && <p className="mb-3 text-sm text-[#22663F]" role="status">{ok}</p>}
      {items.loading && !items.data ? <Loading /> : (
        <div className="space-y-6">
          {(isFounder || isManager) && drafts.length > 0 && (
            <Section title={`Drafts (${drafts.length})`}><ul className="space-y-3">{drafts.map((i) => <Card key={i.id} i={i} />)}</ul></Section>
          )}
          <Section title={isManager && !isFounder ? "Published: your divisions first" : "Published"}>
            {published.length ? <ul className="space-y-3">{[...published].sort((a, b) => Number(mine(b)) - Number(mine(a))).map((i) => <Card key={i.id} i={i} />)}</ul>
              : <Empty compact title="Nothing published for this week" body={isFounder ? "Check the drafts and publish when ready." : "The founders publish the week's changes, usually on Monday."} />}
          </Section>
          {(isFounder || isManager) && (
            <Section title="Add a change for this week">
              <div className={cn(panel, "grid gap-3 p-4 sm:grid-cols-2")} data-testid="os-update-add">
                <Field label="Type">{(fid) => <select id={fid} className={input} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</select>}</Field>
                <Field label="Division affected">{(fid) => <select id={fid} className={input} value={f.division} onChange={(e) => setF({ ...f, division: e.target.value })}><option value="">All managers</option>{(dir?.divisions ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}</Field>
                <Field label="Title" className="sm:col-span-2">{(fid) => <input id={fid} className={input} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
                <Field label="What changed" className="sm:col-span-2">{(fid) => <textarea id={fid} rows={3} className={input} value={f.what_changed} onChange={(e) => setF({ ...f, what_changed: e.target.value })} />}</Field>
                <Field label="Why">{(fid) => <input id={fid} className={input} value={f.why} onChange={(e) => setF({ ...f, why: e.target.value })} />}</Field>
                <Field label="Who is affected">{(fid) => <input id={fid} className={input} value={f.who_affected} onChange={(e) => setF({ ...f, who_affected: e.target.value })} />}</Field>
                <Field label="What they need to do">{(fid) => <input id={fid} className={input} value={f.action_required} onChange={(e) => setF({ ...f, action_required: e.target.value })} />}</Field>
                <Field label="Effective from">{(fid) => <input id={fid} type="date" className={input} value={f.effective_on} onChange={(e) => setF({ ...f, effective_on: e.target.value })} />}</Field>
                {isFounder && <Field label="Who reads it">{(fid) => <select id={fid} className={input} value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}><option value="managers">Managers</option><option value="everyone">Everyone</option></select>}</Field>}
                <div className="sm:col-span-2"><button type="button" className={btn} onClick={add}>Add draft</button></div>
              </div>
            </Section>
          )}
        </div>
      )}
    </div>
  );
}
