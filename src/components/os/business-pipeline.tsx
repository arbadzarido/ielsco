"use client";

// The partnership framework view (Business): seven stages mapped from the existing lifecycle, Active / Nurture / Closed
// status, a 0–20 fit score, the four-touch outreach count, and what is stalled or waiting for a decision. It reads the
// same partnership records as the Partnerships register (no parallel tracker).
import Link from "next/link";
import { useMemo, useState } from "react";
import { useDirectory, useQuery } from "@/components/os/data";
import { RecordSheet } from "@/components/os/records";
import { Badge, ErrorLine, Section, Select, Stat, linkCls, muted } from "@/components/os/ui";
import { fmtDate, personLabel } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Row = { id: string; organisation: string; subdivision: string | null; lifecycle_stage: string; framework_stage: string; pipeline_status: string; owner_person_id: string | null; next_action: string | null; follow_up_date: string | null; last_contacted_on: string | null; nurture_until: string | null; decision_pending: string | null; review_due_on: string | null; fit_score: number | null; touches: number; stalled: boolean; stage_changed_at: string | null; updated_at: string };
export const FRAMEWORK = [
  { key: "1_identify", label: "1 Identify" }, { key: "2_qualify", label: "2 Qualify" }, { key: "3_outreach", label: "3 Outreach" }, { key: "4_discovery", label: "4 Discovery" },
  { key: "5_propose", label: "5 Propose & agree" }, { key: "6_activate", label: "6 Activate" }, { key: "7_review", label: "7 Review & renew" },
];
const fitTone = (n: number | null) => (n == null ? "neutral" : n >= 14 ? "green" : n >= 10 ? "blue" : "amber");
const fitLabel = (n: number | null) => (n == null ? "Not scored" : n >= 14 ? `${n} priority` : n >= 10 ? `${n} standard` : `${n} park`);
const SCORE = [0, 1, 2, 3, 4].map((n) => ({ value: String(n), label: String(n) }));

export function BusinessPipeline() {
  const dir = useDirectory();
  const rows = useQuery<Row[]>((s) => s.from("os_partnership_pipeline").select("*").order("follow_up_date", { nullsFirst: false }), []);
  const [status, setStatus] = useState("active");
  const [stage, setStage] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const rec = useQuery<Record<string, unknown> | null>((s) => open ? s.from("os_partnerships").select("id, fit_mission, fit_audience, fit_value, fit_capacity, fit_risk, pipeline_status, nurture_until, close_reason, decision_pending, review_due_on, next_action, follow_up_date, owner_person_id").eq("id", open).maybeSingle() : Promise.resolve({ data: null, error: null }), [open]);
  const all = useMemo(() => rows.data ?? [], [rows.data]);
  const list = useMemo(() => all.filter((r) => (!status || r.pipeline_status === status) && (!stage || r.framework_stage === stage)), [all, status, stage]);
  const people = dir?.peopleById ?? new Map();
  const month = new Date().toISOString().slice(0, 7);
  return (
    <Section title="Partnership pipeline (framework)" action={<Link href="/os/partnerships" className={linkCls}>Open Partnerships</Link>}>
      <ErrorLine message={rows.error} />
      <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-5">
        <Stat label="Active" value={all.filter((r) => r.pipeline_status === "active").length} />
        <Stat label="Nurture" value={all.filter((r) => r.pipeline_status === "nurture").length} />
        <Stat label="Stalled 14+ days" value={all.filter((r) => r.stalled).length} tone={all.some((r) => r.stalled) ? "amber" : undefined} />
        <Stat label="Decisions pending" value={all.filter((r) => r.decision_pending).length} tone={all.some((r) => r.decision_pending) ? "amber" : undefined} />
        <Stat label="Activated this month" value={all.filter((r) => r.framework_stage === "6_activate" && (r.stage_changed_at ?? "").slice(0, 7) === month).length} />
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {FRAMEWORK.map((f) => {
          const n = all.filter((r) => r.framework_stage === f.key && (!status || r.pipeline_status === status)).length;
          return <button key={f.key} type="button" onClick={() => setStage(stage === f.key ? "" : f.key)} className={cn("rounded-full border px-2.5 py-1 text-xs", stage === f.key ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#DDE2E8] bg-white")}>{f.label} {n}</button>;
        })}
        <Select ariaLabel="Status" value={status} onChange={setStatus} placeholder="All statuses" options={[{ value: "active", label: "Active" }, { value: "nurture", label: "Nurture" }, { value: "closed", label: "Closed" }]} className="min-h-8 w-auto" />
      </div>
      <div className="overflow-x-auto rounded-xl border border-[#E6E9EE] bg-white" data-testid="os-business-pipeline">
        <table className="w-full min-w-[820px] border-collapse text-[13px]">
          <thead><tr>{["Partner", "Stage", "Fit", "Touches", "Owner", "Next action", "Follow-up", "Decision pending"].map((h) => <th key={h} className="border-b border-[#DDE2E8] bg-[#F7F8FA] px-2.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-[#66768A]">{h}</th>)}</tr></thead>
          <tbody>
            {list.slice(0, 200).map((r) => (
              <tr key={r.id} className={cn("align-top hover:bg-[#FAFBFC]", r.stalled && "bg-[#FFF9EE]")}>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5"><button type="button" className={cn(linkCls, "text-left font-normal")} onClick={() => setOpen(r.id)}>{r.organisation}</button></td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5 text-xs">{FRAMEWORK.find((f) => f.key === r.framework_stage)?.label ?? "Closed"}<br /><span className={muted}>{r.lifecycle_stage.replace("_", " ")}</span></td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5"><Badge tone={fitTone(r.fit_score)}>{fitLabel(r.fit_score)}</Badge></td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5 tabular-nums">{r.touches}/4</td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5">{personLabel(people, r.owner_person_id, "—")}</td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5 text-xs">{r.next_action ?? <span className="text-[#A12D2F]">No next step</span>}</td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5 text-xs">{fmtDate(r.follow_up_date, { year: false })}{r.stalled && <Badge tone="amber" className="ml-1">stalled</Badge>}</td>
                <td className="border-b border-[#EEF1F5] px-2.5 py-1.5 text-xs">{r.decision_pending ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={cn("mt-1.5 text-xs", muted)}>Fit score: mission, audience, mutual value, capacity and risk, 0–4 each (14+ priority, 10–13 standard, under 10 park). Touches count the contacts logged on the partner (sequence: day 0, 4, 10, 18). Stage moves stay in the Partnerships register so its readiness checks still apply.</p>
      <RecordSheet open={!!open && !!rec.data} title={all.find((r) => r.id === open)?.organisation ?? "Partner"} table="os_partnerships" record={rec.data}
        fields={[
          { key: "fit_mission", label: "Fit: mission", kind: "select", options: SCORE }, { key: "fit_audience", label: "Fit: audience", kind: "select", options: SCORE },
          { key: "fit_value", label: "Fit: mutual value", kind: "select", options: SCORE }, { key: "fit_capacity", label: "Fit: capacity", kind: "select", options: SCORE },
          { key: "fit_risk", label: "Fit: risk (4 = low risk)", kind: "select", options: SCORE },
          { key: "pipeline_status", label: "Status", kind: "select", required: true, options: [{ value: "active", label: "Active" }, { value: "nurture", label: "Nurture" }, { value: "closed", label: "Closed" }] },
          { key: "nurture_until", label: "Nurture until", kind: "date" }, { key: "close_reason", label: "Close reason" },
          { key: "owner_person_id", label: "Owner", kind: "person" }, { key: "next_action", label: "Next action" }, { key: "follow_up_date", label: "Follow-up", kind: "date" },
          { key: "decision_pending", label: "Decision pending (who decides what)" }, { key: "review_due_on", label: "Review due", kind: "date" },
        ]}
        onClose={() => setOpen(null)} onSaved={() => { setOpen(null); rows.reload(); }} />
    </Section>
  );
}
