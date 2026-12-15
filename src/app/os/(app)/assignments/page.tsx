"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useOsMe } from "@/components/os/OsProvider";
import { useDirectory, useMyScope, useQuery } from "@/components/os/data";
import { ErrorLine, Loading, PageTitle } from "@/components/os/ui";
import { PeriodSelector } from "@/components/os/period";
import {
  AssignmentsView, FilterBar, HubTabs, HUB_TABS, MyWorkView, OverviewView, PlanSheet, ReportsView, ReviewsView, legacyView,
  type BoardRow, type Filters, type HubTab, type TaskRowW,
} from "@/components/os/work-hub";
import { todayJakarta, personLabel } from "@/lib/os/meta";
import { mergeSettings, parsePeriod, type Period } from "@/lib/os/work-model";

// Assignments & Reports: one hub with five tabs over one period. Everything lives in the URL (?tab, ?p, filters), so
// a link shows exactly the same view, and history is never lost: any month or week can be opened, or the whole history.
const TASK_FIELDS = "id, title, status, priority, kind, owner_person_id, reviewer_person_id, division_id, project_id, due_date, completed_at, created_at, started_at, approved_at, submitted_at, blocker, review_state, work_category, effort, origin, proposal_state, objective_id, responsibility_id, quality_rating, purpose, created_by, no_deadline_reason";

export default function AssignmentsPage() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const { me } = useOsMe();
  const scope = useMyScope();
  const dir = useDirectory();
  const today = todayJakarta();

  // Old links (?view=sprint …) become the new tab + period.
  const legacy = legacyView(params.get("view"));
  useEffect(() => {
    if (!legacy) return;
    const q = new URLSearchParams(params.toString());
    q.delete("view"); q.set("tab", legacy.tab); if (legacy.p) q.set("p", legacy.p);
    router.replace(`${path}?${q.toString()}`, { scroll: false });
  }, [legacy, params, path, router]);

  const tab: HubTab = (HUB_TABS.some((t) => t.key === params.get("tab")) ? params.get("tab") : legacy?.tab ?? "overview") as HubTab;
  const period: Period = parsePeriod(params.get("p") ?? legacy?.p ?? null, today);
  const filters: Filters = { division: params.get("div") ?? "", person: params.get("who") ?? "", status: params.get("st") ?? "", q: params.get("q") ?? "", all: params.get("all") === "1" };
  const [q, setQ] = useState(filters.q);
  useEffect(() => setQ(params.get("q") ?? ""), [params]);

  const href = (patch: Record<string, string | null>) => {
    const u = new URLSearchParams(params.toString());
    u.delete("view");
    for (const [k, v] of Object.entries(patch)) { if (v == null || v === "") u.delete(k); else u.set(k, v); }
    const s = u.toString();
    return s ? `${path}?${s}` : path;
  };
  const go = (patch: Record<string, string | null>) => router.replace(href(patch), { scroll: false });
  const setFilter = (k: keyof Filters, v: string | boolean) => {
    const key = { division: "div", person: "who", status: "st", q: "q", all: "all" }[k];
    if (k === "q") { setQ(String(v)); return; }
    go({ [key]: typeof v === "boolean" ? (v ? "1" : null) : v });
  };
  // Debounced search so typing doesn't rewrite the URL on every key.
  useEffect(() => { const t = setTimeout(() => { if (q !== (params.get("q") ?? "")) go({ q: q || null }); }, 300); return () => clearTimeout(t); });

  const board = useQuery<BoardRow[]>((s) => s.from("os_assignment_board").select("*").order("due_date", { nullsFirst: false }), []);
  const tasks = useQuery<TaskRowW[]>((s) => s.from("os_tasks").select(TASK_FIELDS).neq("status", "Cancelled").order("due_date", { nullsFirst: false }).limit(5000) as never, []);
  const settingsQ = useQuery<{ weights: Record<string, number>; effort: Record<string, number>; default_target: number; small_work_share: number; review_sla_hours: number } | null>((s) => s.from("os_work_settings").select("weights, effort, default_target, small_work_share, review_sla_hours").maybeSingle() as never, []);
  const month = period.start.slice(0, 7) + "-01";
  const cap = useQuery<{ person_id: string; target_points: number }[]>((s) => s.from("os_work_capacity").select("person_id, target_points").eq("month", month), [month]);
  const members = useQuery<{ person_id: string; division_id: string; is_manager: boolean }[]>((s) => s.from("os_person_divisions").select("person_id, division_id, is_manager"), []);
  const settings = useMemo(() => mergeSettings(settingsQ.data ?? {}), [settingsQ.data]);
  const capacity = useMemo(() => new Map((cap.data ?? []).map((c) => [c.person_id, Number(c.target_points)])), [cap.data]);
  const waiting = useQuery<{ id: number }[]>((s) => s.from("os_task_submissions").select("id").eq("status", "submitted").contains("reviewers", [me.person.id]), [me.person.id]);
  const reload = () => { board.reload(); tasks.reload(); waiting.reload(); };
  const [planDiv, setPlanDiv] = useState<string | null>(null);

  const canSeeOthers = scope.isAdmin || scope.isManager;
  const people = useMemo(() => {
    const ids = new Set<string>();
    for (const m of members.data ?? []) if (scope.isAdmin || scope.managed.has(m.division_id)) ids.add(m.person_id);
    return [...ids].map((id) => ({ id, label: personLabel(dir?.peopleById ?? new Map(), id) })).sort((a, b) => a.label.localeCompare(b.label));
  }, [members.data, scope, dir]);
  const reviewCount = (waiting.data?.length ?? 0)
    + (tasks.data ?? []).filter((t) => t.proposal_state === "proposed" && (scope.isAdmin || (t.division_id && scope.managed.has(t.division_id)))).length;
  const whoForMine = tab === "mine" && filters.person && canSeeOthers ? filters.person : me.person.id;

  const loading = (board.loading && !board.data) || (tasks.loading && !tasks.data);
  return (
    <div className="pb-20">
      <PageTitle title="Assignments and reports" description="Your work and your team's in one place. Pick a month or week; everything below follows it. Status follows real activity: starting, submitting and the reviewer's decision." />
      <HubTabs current={tab} hrefFor={(k) => href({ tab: k === "overview" ? null : k })} counts={{ reviews: reviewCount }} />
      <div className="mb-3">
        <PeriodSelector period={period} today={today} onChange={(k) => go({ p: k })} />
      </div>
      <FilterBar f={{ ...filters, q }} set={setFilter} people={people} showPerson={canSeeOthers} />
      <ErrorLine message={board.error ?? tasks.error} />
      {loading ? <Loading /> : (
        <>
          {tab === "overview" && <OverviewView board={board.data ?? []} tasks={tasks.data ?? []} period={period} today={today} filters={filters} settings={settings} capacity={capacity} members={members.data ?? []} onPlan={setPlanDiv} />}
          {tab === "mine" && <MyWorkView tasks={tasks.data ?? []} period={period} today={today} filters={filters} settings={settings} personId={whoForMine} reload={reload} />}
          {tab === "assignments" && <AssignmentsView board={board.data ?? []} period={period} today={today} filters={filters} />}
          {tab === "reports" && <ReportsView board={board.data ?? []} tasks={tasks.data ?? []} period={period} today={today} filters={filters} reportsAvailable />}
          {tab === "reviews" && <ReviewsView board={board.data ?? []} tasks={tasks.data ?? []} period={period} today={today} filters={filters} reload={reload} />}
        </>
      )}
      <PlanSheet division={planDiv} onClose={() => setPlanDiv(null)} tasks={tasks.data ?? []} period={period} today={today} onCreated={reload} />
    </div>
  );
}
