"use client";

import { use } from "react";
import { ContentDetail } from "@/components/os/content-flow";

export default function ContentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <ContentDetail id={id} />;
}
