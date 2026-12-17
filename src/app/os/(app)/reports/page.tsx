"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { CommunityDistribution, FollowerCounts, MonthlyReport, PerformanceQueue, TargetsPanel } from "@/components/os/growth-reporting";
import { PillarsSection } from "@/components/os/content-workflow";
import { Loading, PageTitle, Tabs } from "@/components/os/ui";

const TABS = [
  { key: "performance", label: "7-day reports" }, { key: "monthly", label: "Growth monthly report" }, { key: "marketing", label: "Marketing monthly analysis" },
  { key: "followers", label: "Followers" }, { key: "distribution", label: "Community distribution" }, { key: "pillars", label: "Content pillars" }, { key: "targets", label: "Targets" },
];

// /os/reports: the Marketing ↔ Growth shared performance data in one place.
function ReportsInner() {
  const t = useSearchParams().get("tab") ?? "performance";
  const tab = TABS.some((x) => x.key === t) ? t : "performance";
  return (
    <div data-testid="os-reports">
      <PageTitle title="Content performance" description="7-day reports, monthly reports, follower growth, community distribution and targets, shared by Marketing and Growth." />
      <Tabs label="Report" current={tab} hrefFor={(k) => `/os/reports?tab=${k}`} tabs={TABS} />
      {tab === "performance" && <PerformanceQueue statuses={["awaiting_report", "report_submitted", "reviewed", "insights_shared"]} />}
      {tab === "monthly" && <MonthlyReport division="DIV-03" />}
      {tab === "marketing" && <MonthlyReport division="DIV-10" />}
      {tab === "followers" && <FollowerCounts />}
      {tab === "distribution" && <CommunityDistribution />}
      {tab === "pillars" && <PillarsSection />}
      {tab === "targets" && <TargetsPanel />}
    </div>
  );
}
export default function ReportsPage() { return <Suspense fallback={<Loading />}><ReportsInner /></Suspense>; }
