// Decision Center logic with no database or React: option defaults, filters, deadline buckets and how impact values
// are shown. The database (20270125000000_company_os_decision_center.sql) is the authority on who may answer and what
// changes; this only shapes what the page shows.

export type OptionKind = "approve" | "alternative" | "analysis" | "reject";
export type DecisionOption = {
  key: string; label: string; kind?: OptionKind; summary?: string | null;
  financial?: string | null; operational?: string | null; budget?: string | null;
};
export type InboxRow = {
  kind: "company" | "programme"; ref: string; decision_id: string | null; title: string; question: string | null; status: string;
  priority: string; due_date: string | null; owner_person_id: string | null; proposed_by: string | null; company_code: string;
  division_id: string | null; project_id: string | null; source_kind: string | null; source_ref: string | null;
  recommended_option: string | null; structured: boolean; href: string; sensitivity: string; created_at: string;
};
export type Impact = {
  id: number; module: string; target_ref: string | null; field: string | null; op: "set" | "append" | "flag"; label: string;
  mode: "auto" | "task"; financial: boolean; option_key: string | null; task_title: string | null; task_owner: string | null;
  inform: string[]; auto_ok: boolean; current: { value?: unknown; title?: string | null; missing?: boolean } | null;
  new_value: unknown; expected_value: unknown; stale: boolean;
};
export type Filters = { q: string; company: string; division: string; project: string; priority: string; owner: string; due: string; status: string; kind: string };
export const NO_FILTERS: Filters = { q: "", company: "", division: "", project: "", priority: "", owner: "", due: "", status: "", kind: "" };

export const OPEN_STATUSES = ["Pending", "Under Review"] as const;
export const MEMORY_STATUSES = ["Approved", "Implemented", "Rejected", "Superseded"] as const;
/** The database keeps the older word "Proposed"; the page says Pending. */
export const statusLabel = (s: string) => (s === "Proposed" ? "Pending" : s);

export const PRIORITY_RANK: Record<string, number> = { "P1 Critical": 0, "P2 High": 1, "P3 Normal": 2, "P4 Low": 3 };

/** Same rule as os_decision_options: a written proposal without options can be approved, sent back, or rejected. */
export function optionsFor(options: DecisionOption[] | null | undefined, proposal: string): DecisionOption[] {
  if (options && options.length) return options;
  return [
    { key: "A", kind: "approve", label: "Approve as proposed", summary: proposal },
    { key: "B", kind: "analysis", label: "Request further analysis", summary: "Back to the owner with the questions you write; the decision stays open as Under Review." },
    { key: "C", kind: "reject", label: "Reject the proposal", summary: "Closes the decision as Rejected; nothing else changes." },
  ];
}

export const kindOf = (o: DecisionOption): OptionKind => o.kind ?? "approve";
export const changesRecords = (o: DecisionOption) => ["approve", "alternative"].includes(kindOf(o));

/** What the person must write before the answer is accepted (mirrors the database checks). */
export function noteRequired(o: DecisionOption | undefined, recommended: string | null): string | null {
  if (!o) return null;
  const k = kindOf(o);
  if (k === "analysis") return "Say what further analysis is needed";
  if (k === "reject") return "Say why the proposal is rejected";
  if (recommended && o.key !== recommended) return "Say why you chose a different option from the recommendation";
  return null;
}

export function impactsFor(impacts: Impact[], option: string | null): Impact[] {
  return impacts.filter((i) => i.option_key === null || i.option_key === option);
}

export function todayISO(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10); // Asia/Jakarta, no DST
}
function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
export type DueBucket = "overdue" | "week" | "month" | "later" | "none";
export function dueBucket(due: string | null, today = todayISO()): DueBucket {
  if (!due) return "none";
  if (due < today) return "overdue";
  if (due <= addDays(today, 7)) return "week";
  if (due <= addDays(today, 31)) return "month";
  return "later";
}
export const DUE_LABEL: Record<DueBucket, string> = { overdue: "Overdue", week: "Due within 7 days", month: "Due within a month", later: "Due later", none: "No deadline" };

export function filterInbox(rows: InboxRow[], f: Filters, today = todayISO()): InboxRow[] {
  const q = f.q.trim().toLowerCase();
  return rows.filter((r) =>
    (!q || `${r.ref} ${r.title} ${r.question ?? ""} ${r.source_ref ?? ""}`.toLowerCase().includes(q))
    && (!f.company || r.company_code === f.company)
    && (!f.division || r.division_id === f.division)
    && (!f.project || r.project_id === f.project)
    && (!f.priority || r.priority === f.priority)
    && (!f.owner || r.owner_person_id === f.owner)
    && (!f.status || r.status === f.status)
    && (!f.kind || r.kind === f.kind)
    && (!f.due || dueBucket(r.due_date, today) === f.due));
}

export function rankInbox(a: InboxRow, b: InboxRow, today = todayISO()): number {
  const od = Number(dueBucket(b.due_date, today) === "overdue") - Number(dueBucket(a.due_date, today) === "overdue");
  return od || (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9)
    || (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || a.ref.localeCompare(b.ref);
}

export const MODULE_LABEL: Record<string, string> = {
  finance_product: "Finance · products and unit costs", finance_plan_item: "Finance · plan line", finance_budget: "Finance · budget",
  task: "Task", timeline: "Timeline", document: "Document", kpi: "KPI", followup: "Follow-up task",
};
const MONEY_FIELDS = new Set(["variable_cost", "group_cost", "price", "recommended_price", "amount"]);

/** Show an impact value: money as rupiah, text as is, empty as a dash. */
export function showValue(field: string | null, v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "number" && field && MONEY_FIELDS.has(field)) return `Rp${Math.round(v).toLocaleString("en-US")}`;
  if (typeof v === "number") return v.toLocaleString("en-US");
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}

/** One line per impact for the confirmation step: "Group cost Rp400,000 → Rp600,000". */
export function describeImpact(i: Impact): string {
  if (i.mode === "task" || ["followup", "kpi"].includes(i.module)) return `Follow-up task: ${i.task_title ?? i.label}`;
  if (i.op === "flag") return `${i.label} (marked out of date)`;
  if (i.op === "append") return `${i.label} (note added)`;
  if (i.financial && i.new_value === null && i.current === null) return `${i.label} (financial; values visible to Finance and founders)`;
  return `${i.label}: ${showValue(i.field, i.current?.value)} → ${showValue(i.field, i.new_value)}`;
}

/** The step the decide call will refuse without: confirmation when a financial record changes. */
export function needsConfirmation(impacts: Impact[], option: DecisionOption | undefined): boolean {
  return !!option && changesRecords(option) && impactsFor(impacts, option.key).some((i) => i.financial);
}
