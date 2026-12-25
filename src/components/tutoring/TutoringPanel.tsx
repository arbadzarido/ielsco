import Link from "next/link";
import { ArrowRight, ArrowUpRight, Bot, UserRound } from "lucide-react";
import { body, btnPrimary, btnSecondary, card, h3 } from "@/components/site/ui";
import { cn } from "@/lib/utils";
import { elcoHref } from "@/lib/elco";
import { ELCOURSE_FULL_NAME, ONE_SUMMARY, pkg } from "@/components/courses/products";
import { ELCO_TEST_PREP_TEXT } from "./links";

// Public explainer: Elco AI for learning and test prep, Elcourse for live classes and one-to-one
// sessions. Used on the Programs hub.
export function TutoringPanel({ refId, className }: { refId: string; className?: string }) {
  return (
    <div className={cn("grid gap-5 md:grid-cols-2", className)} data-testid="learn-two-ways">
      <div className={cn(card, "flex flex-col p-7")}>
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#EEF2F7] text-[#2F4157]"><Bot size={20} aria-hidden="true" /></span>
        <h3 className={cn(h3, "mt-5 text-[22px]")}>Learn and practise with Elco AI</h3>
        <p className={cn(body, "mt-2 flex-1 text-[15px]")}>
          Elco AI is the primary place to learn and practise English: courses, learning tools and test preparation, any time.
          Test prep that is live: {ELCO_TEST_PREP_TEXT}
        </p>
        <a href={elcoHref(refId)} target="_blank" rel="noopener noreferrer" className={cn(btnPrimary, "mt-6 self-start")}>Access Elco AI <ArrowUpRight size={18} aria-hidden="true" /></a>
      </div>
      <div className={cn(card, "flex flex-col p-7")}>
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#EEF2F7] text-[#2F4157]"><UserRound size={20} aria-hidden="true" /></span>
        <h3 className={cn(h3, "mt-5 text-[22px]")}>{ELCOURSE_FULL_NAME}</h3>
        <p className={cn(body, "mt-2 flex-1 text-[15px]")}>
          Need a person to correct, coach and keep you accountable? Join live online classes at your level, from {pkg("collective").price} a month.
          For one-to-one help, Elcourse One gives you {ONE_SUMMARY}.
        </p>
        <Link href="/products/courses" className={cn(btnSecondary, "mt-6 self-start")}>See Elcourse <ArrowRight size={18} aria-hidden="true" /></Link>
      </div>
    </div>
  );
}
