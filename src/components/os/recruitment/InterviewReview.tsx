"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Search, Video, Users } from "lucide-react";
import { Badge, Empty, Select, input, linkCls, muted, panel } from "@/components/os/ui";
import { ROLE_BY_KEY, recommendationLabel, decisionLabel } from "@/lib/os/interview-bank";
import {
  ASSESSMENT_LABEL, SUBMISSION_LABEL, assessmentStatus, consolidate, reviewFormat, reviewerIds, submissionStatus,
  type ReviewCand, type ReviewEval,
} from "@/lib/os/interview-review";
import { fmtDateTime, personLabel } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Person = { full_name: string; short_name: string | null };
type Row = {
  id: string; name: string; division: string; divisionId: string | null; role: string; roleKey: string | null; format: "group" | "video";
  submission: string; submissionKey: string; submittedAt: string | null; reviewers: string[]; reviewerIds: string[];
  assessment: string; assessmentKey: string; recommendation: string | null; recKey: string | null; score: number | null; decision: string; decisionKey: string;
};
type SortKey = "name" | "division" | "role" | "submission" | "submittedAt" | "reviewer" | "assessment" | "recommendation" | "decision";

// Company OS → Recruitment → Interviews → Interview review. Every candidate the signed-in person may assess (RLS: their
// division, or every division for People/HR and founders), in two lists: live group interviews and video submissions.
export function InterviewReview({ cands, evals, appName, divName, people, slotManager, divisionManagers, myId }: {
  cands: ReviewCand[]; evals: ReviewEval[]; appName: (id: string) => string; divName: (id: string | null) => string;
  people: Map<string, Person>; slotManager: (slot: string | null) => string | null; divisionManagers: (division: string | null) => string[]; myId: string;
}) {
  const [section, setSection] = useState<"video" | "group">("video");
  const [q, setQ] = useState("");
  const [f, setF] = useState({ division: "", role: "", submission: "", assessment: "", recommendation: "", reviewer: "" });
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "submittedAt", dir: -1 });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v, ...(k === "division" ? { role: "" } : {}) }));

  const rows: Row[] = useMemo(() => cands.filter((c) => c.stage !== "withdrawn" && reviewFormat(c)).map((c) => {
    const format = reviewFormat(c)!;
    const sub = submissionStatus(c, evals), ass = assessmentStatus(c, evals, myId), cons = consolidate(evals, c.application_id);
    const rIds = reviewerIds(c, slotManager, divisionManagers);
    return {
      id: c.application_id, name: appName(c.application_id), division: divName(c.assigned_division_id), divisionId: c.assigned_division_id,
      role: c.assigned_role ? ROLE_BY_KEY[c.assigned_role]?.title ?? c.assigned_role : "—", roleKey: c.assigned_role, format,
      submission: SUBMISSION_LABEL[sub], submissionKey: sub, submittedAt: format === "video" ? c.video_submitted_at : null,
      reviewers: rIds.map((id) => personLabel(people, id, "—")), reviewerIds: rIds, assessment: ASSESSMENT_LABEL[ass], assessmentKey: ass,
      recommendation: cons.recommendation ? `${recommendationLabel(cons.recommendation)}${cons.split ? " (split)" : ""}` : null, recKey: cons.recommendation,
      score: cons.score, decision: decisionLabel(c.final_decision), decisionKey: c.final_decision ?? "pending",
    };
  }), [cands, evals, myId, appName, divName, people, slotManager, divisionManagers]);

  const inSection = rows.filter((r) => r.format === section);
  const options = (pick: (r: Row) => [string, string] | null) => [...new Map(inSection.map(pick).filter((x): x is [string, string] => !!x && !!x[0])).entries()].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  const shown = inSection.filter((r) =>
    (!f.division || r.divisionId === f.division) && (!f.role || r.roleKey === f.role) && (!f.submission || r.submissionKey === f.submission)
    && (!f.assessment || r.assessmentKey === f.assessment) && (!f.recommendation || (f.recommendation === "none" ? !r.recKey : r.recKey === f.recommendation))
    && (!f.reviewer || r.reviewerIds.includes(f.reviewer)) && (!q.trim() || r.name.toLowerCase().includes(q.trim().toLowerCase())));
  const val = (r: Row, k: SortKey) => (k === "reviewer" ? r.reviewers.join(", ") : k === "recommendation" ? r.recommendation ?? "" : (r[k] ?? "") as string);
  shown.sort((a, b) => sort.dir * String(val(a, sort.key)).localeCompare(String(val(b, sort.key))) || a.name.localeCompare(b.name));
  const Th = ({ k, children, className }: { k: SortKey; children: string; className?: string }) => (
    <th className={cn("py-2 pr-3 font-medium", className)} aria-sort={sort.key === k ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button type="button" className="inline-flex items-center gap-1 hover:text-[#1F2D3D]" onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (s.dir === 1 ? -1 : 1) : 1 }))}>
        {children}{sort.key === k && (sort.dir === 1 ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" />)}
      </button>
    </th>
  );
  const counts = { video: rows.filter((r) => r.format === "video").length, group: rows.filter((r) => r.format === "group").length };
  const todo = inSection.filter((r) => r.assessmentKey !== "completed" && (r.format === "group" ? ["interviewed", "confirmed"].includes(r.submissionKey) : r.submissionKey !== "not_submitted")).length;

  return (
    <div className="space-y-4" data-testid="os-interview-review">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Interview type">
        {([["video", "Video Interview Submissions", Video], ["group", "Live Group Interviews", Users]] as const).map(([k, label, Icon]) => (
          <button key={k} type="button" role="tab" aria-selected={section === k} onClick={() => { setSection(k); setF((x) => ({ ...x, submission: "" })); }} data-testid={`os-review-section-${k}`}
            className={cn("inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium", section === k ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#DDE2E8] bg-white text-[#1F2D3D] hover:border-[#577E90]")}>
            <Icon size={15} aria-hidden="true" />{label}<span className={cn("rounded-full px-1.5 text-xs", section === k ? "bg-white/20" : "bg-[#F0F2F5]")}>{counts[k]}</span>
          </button>
        ))}
      </div>
      <p className={cn("text-sm", muted)}>
        {section === "video"
          ? "Open a candidate to watch their video privately and score it with the shared rubric. Videos stream through short-lived private links; there is no public URL."
          : "Score every candidate of a group session individually, right after the session, with the same rubric. One evaluation per candidate, never one score for the group."}
        {todo > 0 && <b className="ml-1 text-[#865400]">{todo} waiting for an assessment.</b>}
      </p>

      <div className={cn(panel, "grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-4")} data-testid="os-review-filters">
        <label className="relative sm:col-span-2 lg:col-span-4"><span className="sr-only">Search candidates</span>
          <Search size={15} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8593A3]" />
          <input className={cn(input, "pl-9")} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" data-testid="os-review-search" />
        </label>
        <Select ariaLabel="Division" value={f.division} onChange={set("division")} placeholder="All divisions" options={options((r) => [r.divisionId ?? "", r.division])} />
        <Select ariaLabel="Role" value={f.role} onChange={set("role")} placeholder="All roles" options={options((r) => (!f.division || r.divisionId === f.division ? [r.roleKey ?? "", r.role] : null))} />
        <Select ariaLabel={section === "video" ? "Submission status" : "Interview status"} value={f.submission} onChange={set("submission")} placeholder={section === "video" ? "Any submission status" : "Any interview status"} options={options((r) => [r.submissionKey, r.submission])} />
        <Select ariaLabel="Assessment status" value={f.assessment} onChange={set("assessment")} placeholder="Any assessment status" options={Object.entries(ASSESSMENT_LABEL).map(([value, label]) => ({ value, label }))} />
        <Select ariaLabel="Recommendation" value={f.recommendation} onChange={set("recommendation")} placeholder="Any recommendation" options={[{ value: "strongly_recommended", label: "Strong Yes" }, { value: "recommended", label: "Yes" }, { value: "further_consideration", label: "Hold / Waitlist" }, { value: "not_recommended", label: "No" }, { value: "none", label: "No recommendation yet" }]} />
        <Select ariaLabel="Reviewer" value={f.reviewer} onChange={set("reviewer")} placeholder="Any reviewer" options={[...new Set(inSection.flatMap((r) => r.reviewerIds))].map((id) => ({ value: id, label: personLabel(people, id, id) })).sort((a, b) => a.label.localeCompare(b.label))} />
        {Object.values(f).some(Boolean) || q ? <button type="button" className={cn(linkCls, "self-center text-left text-sm")} onClick={() => { setF({ division: "", role: "", submission: "", assessment: "", recommendation: "", reviewer: "" }); setQ(""); }}>Clear filters</button> : null}
      </div>

      {shown.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] text-sm" data-testid="os-review-table">
            <caption className="sr-only">{section === "video" ? "Video interview submissions" : "Live group interviews"}</caption>
            <thead><tr className={cn("text-left text-xs", muted)}>
              <Th k="name">Candidate</Th><Th k="division">Division</Th><Th k="role">Role</Th>
              <th className="py-2 pr-3 font-medium">Format</th>
              <Th k="submission">{section === "video" ? "Submission" : "Interview"}</Th>{section === "video" && <Th k="submittedAt">Submitted at</Th>}
              <Th k="reviewer">Reviewer</Th><Th k="assessment">Assessment</Th><Th k="recommendation">Recommendation</Th><Th k="decision">Final decision</Th>
            </tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="border-t border-[#EEF1F5] align-top" data-testid="os-review-row">
                  <td className="py-2 pr-3"><Link className={cn(linkCls, "font-medium")} href={`/os/recruitment/${r.id}#review`}>{r.name}</Link></td>
                  <td className="pr-3">{r.division}</td><td className="pr-3">{r.role}</td>
                  <td className="pr-3">{r.format === "video" ? "Video" : "Group"}</td>
                  <td className="pr-3"><Badge tone={["reviewed", "interviewed"].includes(r.submissionKey) ? "green" : ["submitted", "under_review", "confirmed"].includes(r.submissionKey) ? "blue" : r.submissionKey === "missed" ? "red" : "neutral"}>{r.submission}</Badge></td>
                  {section === "video" && <td className="pr-3 text-xs">{r.submittedAt ? fmtDateTime(r.submittedAt) : "—"}</td>}
                  <td className="pr-3 text-xs">{r.reviewers.join(", ") || "—"}</td>
                  <td className="pr-3"><Badge tone={r.assessmentKey === "completed" ? "green" : r.assessmentKey === "in_progress" ? "amber" : "neutral"}>{r.assessment}</Badge></td>
                  <td className="pr-3 text-xs">{r.recommendation ?? <span className={muted}>—</span>}{r.score != null && <span className={cn("block", muted)}>{r.score.toFixed(2)} / 5</span>}</td>
                  <td className="pr-3 text-xs">{r.decision}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty title="No candidates match" body={inSection.length ? "Change or clear the filters." : section === "video" ? "Nobody in your divisions chose the video interview." : "Nobody in your divisions is in a live interview."} />}
      <p className={cn("text-xs", muted)}>Recommendation and score combine all submitted reviews (a split shows the more cautious view). Drafts stay private to their author until submitted. Candidates never see recommendations, scores or notes.</p>
    </div>
  );
}
