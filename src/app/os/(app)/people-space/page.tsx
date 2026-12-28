"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useViewer } from "@/components/os/apprentice-gate";
import { useOsMe } from "@/components/os/OsProvider";
import { PeopleSpaceTabs } from "@/components/os/peoples-space";
import { Badge, Loading, PageTitle, muted, panel, ring } from "@/components/os/ui";
import { todayJakarta } from "@/lib/os/meta";
import { FRAME_LETTERS, frameProgress, monthLabel, monthStart, psTabsFor } from "@/lib/os/peoples-space";
import { cn } from "@/lib/utils";

const BLURB: Record<string, string> = {
  frame: "Monthly anonymous 360 review. Review the people you work closely with; see what others think of you in My performance.",
  kpis: "KPIs for each person, set by their manager at the end of the month for the month ahead.",
  apprentice: "Trainings, assignments and attendance with proof, approved by the manager. Tracks the percentage done.",
  performance: "Your monthly workload, delivery and scorecard, and your IELS FRAME results.",
  cc: "Coffee & Conversations: regular 1-on-1s between managers and their team.",
  recruitment: "Ask People for a new position, a replacement or more people for your division.",
  reviews: "Review cycles: self-assessment, manager assessment and development plan.",
};

// /os/people-space: every HR programme in one place, with what is due for me now.
export default function PeopleSpaceHome() {
  const viewer = useViewer();
  const { supabase } = useOsMe();
  const month = todayJakarta().slice(0, 7);
  const [frame, setFrame] = useState<{ done: number; total: number } | null>(null);
  useEffect(() => {
    Promise.resolve(supabase.rpc("os_frame_my_list", { p_month: monthStart(month) })).then((r) => setFrame(frameProgress((r.data as { submitted_at: string | null }[]) ?? []))).catch(() => {});
  }, [supabase, month]);
  if (!viewer) return <Loading />;
  const tabs = psTabsFor(viewer).filter((t) => t.key !== "home");
  return (
    <div className="pb-16">
      <PeopleSpaceTabs />
      <PageTitle title="People's Space" description="All HR programmes in one place." />
      {frame && frame.total > 0 && frame.done < frame.total && (
        <Link href="/os/people-space/frame" className={cn(panel, ring, "mb-4 flex items-center gap-3 border-[#F2D7A6] bg-[#FFF8EB] p-3 text-sm")} data-testid="os-ps-frame-due">
          <Badge tone="amber">Due</Badge><span>Don&apos;t forget your {monthLabel(month)} FRAME: {frame.done} of {frame.total} reviews done.</span>
        </Link>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tabs.map((t) => (
          <Link key={t.key} href={t.href} className={cn(panel, ring, "block p-4 hover:border-[#C9D2DC]")} data-testid={`os-ps-card-${t.key}`}>
            <p className="font-semibold">{t.label}</p>
            <p className={cn("mt-1 text-sm", muted)}>{BLURB[t.key]}</p>
            {t.key === "frame" && <p className="mt-2 text-xs font-medium tracking-wide text-[#577E90]">{FRAME_LETTERS.map((l) => l.word).join(" · ")}</p>}
          </Link>
        ))}
      </div>
    </div>
  );
}
