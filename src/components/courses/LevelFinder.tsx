"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, ClipboardCheck } from "lucide-react";
import { btnPrimary, btnSecondary, focusRing } from "@/components/site/ui";
import { cn } from "@/lib/utils";
import { LEVELS, LEVEL_NAME, LEVEL_SELF_CHECK, transition, transitionFor, type Level } from "./cefr";

// "Which sounds like you?": a no-test way to find a starting level, with the placement check one tap away.
export function LevelFinder() {
  const [pick, setPick] = useState<Level | null>(null);
  const t = pick ? transition(transitionFor(pick)) : null;
  return (
    <div className="rounded-[24px] border border-[#E6E9EE] bg-white p-5 sm:p-8" data-testid="level-finder">
      <h3 className="text-[22px] font-bold text-[#1A2534]">Which one sounds like you?</h3>
      <p className="mt-1 text-[15px] text-[#2F4157]/70">Pick the closest. You can change it later, and your tutor checks it in your first classes.</p>
      <div className="mt-5 grid gap-2.5" role="radiogroup" aria-label="Your English today">
        {LEVELS.map((l) => (
          <button key={l} type="button" role="radio" aria-checked={pick === l} onClick={() => setPick(l)} data-testid={`self-${l}`}
            className={cn("flex items-start gap-4 rounded-[16px] border p-4 text-left transition-colors", focusRing,
              pick === l ? "border-[#2F4157] bg-[#F4F6F9]" : "border-[#E6E9EE] hover:border-[#C9D1DC]")}>
            <span className={cn("mt-0.5 flex h-9 w-12 shrink-0 items-center justify-center rounded-full text-[14px] font-bold", pick === l ? "bg-[#2F4157] text-white" : "bg-[#EEF2F7] text-[#2F4157]")}>{l}</span>
            <span className="text-[15px] leading-snug text-[#2F4157]">{LEVEL_SELF_CHECK[l]}</span>
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {t && pick && (
          <div className="mt-5 rounded-[16px] bg-[#F4F6F9] p-5" data-testid="level-result">
            <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-[#577E90]">Your starting point: {pick} · {LEVEL_NAME[pick]}</p>
            <p className="mt-1 text-[20px] font-bold text-[#1A2534]">Join {t.label}: {t.title.toLowerCase()}</p>
            <p className="mt-1 text-[15px] text-[#2F4157]/75">{pick === "C1" ? "At C1 you join our top transition to refine accuracy, nuance and academic or professional English." : t.to}</p>
            <Link href={`/products/courses/register?level=${pick}`} className={cn(btnPrimary, "mt-4")} data-testid="level-register">Register for {t.label} <ArrowRight size={18} aria-hidden="true" /></Link>
          </div>
        )}
      </div>
      <div className="mt-5 flex flex-col gap-3 border-t border-[#E6E9EE] pt-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[15px] text-[#2F4157]/80">Not sure? Take the free placement check: 20 questions, about 8 minutes.</p>
        <Link href="/products/courses/register?placement=1" className={btnSecondary} data-testid="placement-cta"><ClipboardCheck size={18} aria-hidden="true" /> Take the placement check</Link>
      </div>
    </div>
  );
}
