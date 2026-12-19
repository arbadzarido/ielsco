"use client";

import { use } from "react";
import { ProgrammeDecisionPage } from "@/components/os/ProgrammeDecisionPage";

export default function StepUpDecisionPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  return <ProgrammeDecisionPage code={code} base="/os/step-up" label="Step Up" />;
}
