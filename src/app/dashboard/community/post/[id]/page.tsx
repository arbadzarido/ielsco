"use client";

import { useParams } from "next/navigation";
import { DashboardPage } from "@/components/dashboard/DashboardPage";
import { CommunityThread } from "@/components/community/CommunityFeed";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <DashboardPage>{(ctx) => <CommunityThread {...ctx} id={id} />}</DashboardPage>;
}
