"use client";

import { use } from "react";
import { ProgrammeDecisionPage } from "@/components/os/ProgrammeDecisionPage";

export default function GifDecisionPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  return <ProgrammeDecisionPage code={code} base="/os/gif" label="GIF Summer 2027" />;
}
