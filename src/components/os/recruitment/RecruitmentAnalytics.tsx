"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@/components/os/data";
import { Section, Select, Stat, muted } from "@/components/os/ui";
import { CATEGORIES, progress, timeline } from "@/lib/os/apprenticeship";
import { RUBRIC } from "@/lib/os/interview-bank";
import { consolidate, reviewFormat, submissionStatus, submittedEvals, type ReviewCand, type ReviewEval } from "@/lib/os/interview-review";
import { personLabel } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Appr = { id: string; division_id: string; status: string; starts_on: string | null; ends_on: string | null };
type ApprItem = { apprenticeship_id: string; category: string; completed_at: string | null };

// People/HR and founder analytics for the 2027 intake: the recruitment funnel, assessment quality and the apprenticeship.
export function RecruitmentAnalytics({ cands, evals, divName, people }: { cands: ReviewCand[]; evals: ReviewEval[]; divName: (id: string | null) => string; people: Map<string, { full_name: string; short_name: string | null }> }) {
  const [division, setDivision] = useState("");
  const [format, setFormat] = useState("");
  const appr = useQuery<Appr[]>((s) => s.from("os_apprenticeships").select("id, division_id, status, starts_on, ends_on"), []);
  const items = useQuery<ApprItem[]>((s) => s.from("os_apprenticeship_items").select("apprenticeship_id, category, completed_at"), []);
  const cs = cands.filter((c) => c.stage !== "withdrawn" && (!division || c.assigned_division_id === division) && (!format || reviewFormat(c) === format));
  const ids = new Set(cs.map((c) => c.application_id));
  const ev = evals.filter((e) => ids.has(e.application_id));
  const cons = cs.map((c) => ({ c, x: consolidate(ev, c.application_id) }));
  const n = (f: (c: ReviewCand) => boolean) => cs.filter(f).length;
  const video = cs.filter((c) => reviewFormat(c) === "video");
  const assessed = cons.filter((r) => r.x.reviews > 0).length;
  const subs = cs.flatMap((c) => submittedEvals(ev, c.application_id));
  const crit = RUBRIC.map((r) => { const v = subs.map((e) => Number(e.ratings[r.key])).filter((x) => x >= 1 && x <= 5); return { ...r, avg: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null }; });
  const divisions = [...new Set(cands.map((c) => c.assigned_division_id).filter(Boolean))] as string[];
  const byDiv = divisions.filter((d) => !division || d === division).map((d) => {
    const rows = cons.filter((r) => r.c.assigned_division_id === d);
    const sc = rows.map((r) => r.x.score).filter((x): x is number => x != null);
    return { d, total: rows.length, assessed: rows.filter((r) => r.x.reviews > 0).length, avg: sc.length ? sc.reduce((a, b) => a + b, 0) / sc.length : null,
      rec: rows.filter((r) => ["strongly_recommended", "recommended"].includes(r.x.recommendation ?? "")).length, selected: rows.filter((r) => r.c.final_decision === "advance").length };
  });
  const reviewers = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of subs) m.set(e.author_person_id, (m.get(e.author_person_id) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [subs]);
  const ap = (appr.data ?? []).filter((a) => !division || a.division_id === division);
  const apItems = (items.data ?? []).filter((i) => ap.some((a) => a.id === i.apprenticeship_id));
  const prs = ap.map((a) => progress(apItems.filter((i) => i.apprenticeship_id === a.id)).percent);
  const overdue = ap.filter((a) => ["active", "in_review"].includes(a.status) && timeline(a.starts_on, a.ends_on)?.overdue).length;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

  return (
    <div className="space-y-6" data-testid="os-analytics">
      <div className="flex flex-wrap gap-2">
        <Select ariaLabel="Division" className="w-56" value={division} onChange={setDivision} placeholder="All divisions" options={divisions.map((d) => ({ value: d, label: divName(d) }))} />
        <Select ariaLabel="Format" className="w-48" value={format} onChange={setFormat} placeholder="All formats" options={[{ value: "video", label: "Video" }, { value: "group", label: "Group" }]} />
      </div>
      <Section title="Recruitment funnel">
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Shortlisted" value={cs.length} />
          <Stat label="Video submitted" value={video.filter((c) => c.video_submitted_at).length} hint={`of ${video.length} on video · ${pct(video.filter((c) => c.video_submitted_at).length, video.length)}`} />
          <Stat label="Group interviewed" value={n((c) => reviewFormat(c) === "group" && submissionStatus(c, ev) === "interviewed")} hint={`of ${n((c) => reviewFormat(c) === "group")} in group`} />
          <Stat label="Assessed" value={assessed} hint={pct(assessed, cs.length)} />
          <Stat label="Recommended" value={cons.filter((r) => ["strongly_recommended", "recommended"].includes(r.x.recommendation ?? "")).length} hint="Strong Yes or Yes" />
          <Stat label="Selected" value={n((c) => c.final_decision === "advance")} hint={`${n((c) => c.final_decision === "waitlist")} waitlisted · ${n((c) => c.final_decision === "not_selected")} not selected`} />
        </div>
        <p className={cn("mt-2 text-xs", muted)}>{n((c) => !!c.final_decision && !c.final_approved_at)} decisions await founder approval · {n((c) => !!c.final_approved_at && !c.results_published_at)} approved, not published · {cons.filter((r) => r.x.split).length} candidates with split recommendations.</p>
      </Section>
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="By division">
          <table className="w-full text-sm"><thead><tr className={cn("text-left text-xs", muted)}><th className="py-1 pr-2">Division</th><th className="pr-2">Shortlisted</th><th className="pr-2">Assessed</th><th className="pr-2">Avg score</th><th className="pr-2">Recommended</th><th>Selected</th></tr></thead>
            <tbody>{byDiv.map((r) => <tr key={r.d} className="border-t border-[#EEF1F5]"><td className="py-1.5 pr-2">{divName(r.d)}</td><td className="pr-2 tabular-nums">{r.total}</td><td className="pr-2 tabular-nums">{r.assessed}</td><td className="pr-2 tabular-nums">{r.avg != null ? r.avg.toFixed(2) : "—"}</td><td className="pr-2 tabular-nums">{r.rec}</td><td className="tabular-nums">{r.selected}</td></tr>)}</tbody>
          </table>
        </Section>
        <Section title="Rubric averages (submitted reviews)">
          <ul className="space-y-2 text-sm">{crit.map((c) => (
            <li key={c.key}><div className="flex justify-between gap-2"><span>{c.label} <span className={muted}>· {c.weight}%</span></span><span className="tabular-nums font-medium">{c.avg != null ? c.avg.toFixed(2) : "—"}</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-[#EEF1F5]"><div className="h-full rounded-full bg-[#577E90]" style={{ width: `${((c.avg ?? 0) / 5) * 100}%` }} /></div></li>
          ))}</ul>
          <p className={cn("mt-2 text-xs", muted)}>{subs.length} submitted reviews. Very low averages on one criterion across a division can mean the question or case needs work, not the candidates.</p>
        </Section>
      </div>
      <Section title="Reviewers">
        {reviewers.length ? <ul className="flex flex-wrap gap-2 text-sm">{reviewers.map(([id, k]) => <li key={id} className="rounded-lg bg-[#F5F7FA] px-2.5 py-1">{personLabel(people, id)} · <b>{k}</b></li>)}</ul> : <p className={cn("text-sm", muted)}>No submitted reviews yet.</p>}
        <p className={cn("mt-2 text-xs", muted)}>{video.filter((c) => c.video_submitted_at && !submittedEvals(ev, c.application_id).length).length} submitted videos still wait for a review.</p>
      </Section>
      <Section title="Apprenticeship">
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Invited" value={ap.length} hint={`${ap.filter((a) => a.status === "invited").length} not accepted yet`} />
          <Stat label="Active" value={ap.filter((a) => ["active", "in_review"].includes(a.status)).length} />
          <Stat label="Avg progress" value={prs.length ? `${Math.round(prs.reduce((a, b) => a + b, 0) / prs.length)}%` : "—"} />
          <Stat label="Past planned end" value={overdue} tone={overdue ? "amber" : undefined} />
          <Stat label="Converted" value={ap.filter((a) => a.status === "converted").length} hint="to Associate" />
          <Stat label="Ended" value={ap.filter((a) => a.status === "ended").length} />
        </div>
        {apItems.length > 0 && <ul className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2">{CATEGORIES.map((c) => { const it = apItems.filter((i) => i.category === c.key); return it.length ? <li key={c.key} className="flex justify-between gap-2"><span>{c.label}</span><span className="tabular-nums">{pct(it.filter((i) => i.completed_at).length, it.length)}</span></li> : null; })}</ul>}
      </Section>
    </div>
  );
}
