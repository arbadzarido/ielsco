"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { btnPrimary, btnSecondary, focusRing } from "@/components/site/ui";
import { cn } from "@/lib/utils";
import { PLACEMENT_QUESTIONS, scorePlacement, type PlacementResult } from "./placementQuestions";

// Stable per-question option order (so the right answer isn't always in the same position), independent of render.
function order(id: string, n: number) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { h = (h * 1103515245 + 12345) >>> 0; const j = h % (i + 1); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return idx;
}

export function Placement({ onDone, onCancel }: { onDone: (r: PlacementResult) => void; onCancel: () => void }) {
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const q = PLACEMENT_QUESTIONS[i];
  const opts = useMemo(() => order(q.id, q.options.length), [q.id, q.options.length]);
  const last = i === PLACEMENT_QUESTIONS.length - 1;
  const chosen = answers[q.id];
  return (
    <div className="rounded-[20px] border border-[#E6E9EE] bg-white p-5 sm:p-7" data-testid="placement">
      <div className="flex items-center justify-between gap-4 text-[14px] text-[#2F4157]/70">
        <span>Question {i + 1} of {PLACEMENT_QUESTIONS.length}</span>
        <button type="button" onClick={onCancel} className={cn("font-semibold underline underline-offset-4", focusRing)}>Choose my level instead</button>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#EEF2F7]" aria-hidden="true">
        <div className="h-full rounded-full bg-[#2F4157] transition-[width]" style={{ width: `${((i + (chosen !== undefined ? 1 : 0)) / PLACEMENT_QUESTIONS.length) * 100}%` }} />
      </div>
      <fieldset className="mt-6">
        <legend className="text-[19px] font-bold text-[#1A2534]">
          {q.context && <span className="mb-3 block rounded-[12px] bg-[#F4F6F9] p-4 text-[16px] font-normal italic text-[#2F4157]">{q.context}</span>}
          {q.prompt}
        </legend>
        <div className="mt-4 grid gap-2.5">
          {opts.map((o) => (
            <label key={o} className={cn("flex cursor-pointer items-center gap-3 rounded-[14px] border p-4 text-[16px]", chosen === o ? "border-[#2F4157] bg-[#F4F6F9]" : "border-[#E6E9EE] hover:border-[#C9D1DC]")}>
              <input type="radio" name={q.id} className="h-4 w-4 accent-[#2F4157]" checked={chosen === o} onChange={() => setAnswers({ ...answers, [q.id]: o })} />
              {q.options[o]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-6 flex items-center justify-between gap-3">
        <button type="button" className={btnSecondary} disabled={i === 0} onClick={() => setI(i - 1)}><ArrowLeft size={18} aria-hidden="true" /> Back</button>
        <button type="button" className={btnPrimary} disabled={chosen === undefined} data-testid="placement-next"
          onClick={() => (last ? onDone(scorePlacement(answers)) : setI(i + 1))}>
          {last ? "See my level" : "Next"} <ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>
      <p className="mt-4 text-[13px] text-[#2F4157]/60">A quick estimate to choose your starting class, not a certificate. Your tutor confirms your level.</p>
    </div>
  );
}
