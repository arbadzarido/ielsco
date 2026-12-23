"use client";

import { use } from "react";
import { DecisionPage } from "@/components/os/decisions";

export default function DecisionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <DecisionPage id={decodeURIComponent(id)} />;
}
