import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import Footer from "@/components/footer";
import { container, eyebrow, siteRoot } from "@/components/site/ui";
import { cn } from "@/lib/utils";
import { pageMetadata } from "@/lib/seo";
import { RegisterFlow } from "@/components/courses/RegisterFlow";

export const metadata: Metadata = {
  ...pageMetadata({
    title: "Register for Elcourse: Live English Classes (A1–C1) | IELSco",
    description: "Find your CEFR level, choose Collective, Studio or One, pick a class and pay securely with Midtrans.",
    path: "/products/courses/register",
  }),
  robots: { index: false, follow: true },
};

export default function RegisterPage() {
  return (
    <div className={cn(siteRoot, "min-h-screen bg-white text-[#1A2534]")}>
      <main className={cn(container, "pb-[80px] pt-[32px] md:pt-[48px]")}>
        <Link href="/products/courses" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#2F4157] hover:text-[#E56668]"><ArrowLeft size={16} aria-hidden="true" /> Elcourse</Link>
        <p className={cn(eyebrow, "mt-6")}>Register</p>
        <h1 className="mt-2 text-[34px] font-extrabold leading-[1.1] tracking-[-0.02em] sm:text-[44px]">Start learning with Elcourse</h1>
        <p className="mt-3 text-[17px] text-[#2F4157]/80">Elcourse: Live English Classes (A1–C1), online classes by IELSco.</p>
        <div className="mt-8"><Suspense fallback={<div className="min-h-[60vh]" />}><RegisterFlow /></Suspense></div>
      </main>
      <Footer />
    </div>
  );
}
