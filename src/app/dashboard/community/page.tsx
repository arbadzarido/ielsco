"use client";

import { Suspense } from "react";
import { DashboardPage } from "@/components/dashboard/DashboardPage";
import { CommunityFeed } from "@/components/community/CommunityFeed";

export default function Page() {
  return <Suspense><DashboardPage>{(ctx) => <CommunityFeed {...ctx} />}</DashboardPage></Suspense>;
}
