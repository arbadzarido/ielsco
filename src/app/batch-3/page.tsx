import type { Metadata } from "next";
import { Suspense } from "react";
import Batch3Portal from "./Batch3Portal";

// Private page for IELSco Batch 3 members, reached with the link in their personal email (or by signing in with the
// email IELSco has on file). Never indexed; the link token is not sent to other sites.
export const metadata: Metadata = {
  title: "IELSco Batch 3 — Reflection & Feedback",
  description: "Private page for IELSco Batch 3 members.",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
};

export default function Page() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F7F8FA]" />}>
      <Batch3Portal />
    </Suspense>
  );
}
