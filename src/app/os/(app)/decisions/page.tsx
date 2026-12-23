"use client";

import { useSearchParams } from "next/navigation";
import { DecisionCenter } from "@/components/os/decisions";

export default function DecisionsPage() {
  const tab = useSearchParams().get("tab") ?? "open";
  return <DecisionCenter tab={["open", "found", "memory"].includes(tab) ? tab : "open"} />;
}
