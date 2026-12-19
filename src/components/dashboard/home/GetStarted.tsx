"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowRight, BriefcaseBusiness, Check, IdCard, MessagesSquare, Mic, UsersRound, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cardGloss, focusRing } from "../ui";
import { connectApi } from "@/lib/connect/api";
import type { MyRecords } from "@/lib/me/records";
import { track } from "@/lib/analytics";
import { cn } from "@/lib/utils";

// Get started (IA redesign follow-up, 19 Dec 2026). Baseline 21 Nov–18 Dec 2026 (DOC-0173 §9): 6 of 157 new members set
// up an Elco-Pass within 7 days, and nobody posted or saved an opportunity. So Home starts with the five first steps
// that unlock the rest of IELSco, each checked from the member's own records (nothing self-reported). Hidden once all
// are done, or when the member dismisses it on this device.
const KEY = "iels.getstarted.hidden";
type Step = { id: string; done: boolean; title: string; body: string; href: string; cta: string; icon: LucideIcon };

export function GetStarted({ supabase, records }: { supabase: SupabaseClient; records: MyRecords | null }) {
  const [pass, setPass] = useState<boolean | null>(null);
  const [outgoing, setOutgoing] = useState(0);
  const [hidden, setHidden] = useState(true);
  useEffect(() => { setHidden(window.localStorage.getItem(KEY) === "1"); }, []);
  useEffect(() => {
    connectApi.summary(supabase).then((s) => { setPass(!!s?.ready); setOutgoing(s?.outgoing ?? 0); }).catch(() => setPass(null));
  }, [supabase]);
  if (!records || pass === null || hidden) return null;

  const steps: Step[] = [
    { id: "pass", done: pass, icon: IdCard, title: "Set up your Elco-Pass", body: "Your profile across IELSco and Elco. It lets members find you and lets you post.", href: "/dashboard/connect/passport", cta: "Set up" },
    { id: "space", done: records.circlesJoined.length > 0, icon: MessagesSquare, title: "Say hello in a space", body: "Introduce yourself in #general of Global Growth or Cross-Cultural Connections.", href: "/dashboard/circles/global-growth?channel=general", cta: "Open #general" },
    { id: "opportunity", done: records.tracked.length > 0, icon: BriefcaseBusiness, title: "Track one opportunity", body: "Save a scholarship, exchange or job abroad and keep its deadline in My tracker.", href: "/dashboard/discover/opportunities", cta: "Browse" },
    { id: "people", done: records.connections > 0 || outgoing > 0, icon: UsersRound, title: "Connect with a member", body: "Find someone with the same goal or language and send an intro.", href: "/dashboard/connect/discover", cta: "Find people" },
    { id: "speak", done: records.activities.some((a) => a.kind === "circle_session"), icon: Mic, title: "Join a speaking session", body: "IELS Circle meets every Wednesday and Saturday. Free for members.", href: "/dashboard/circle", cta: "See sessions" },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const next = steps.find((s) => !s.done)!;
  const hide = () => { window.localStorage.setItem(KEY, "1"); setHidden(true); track("cta_click", { cta: "home_getstarted_hide", done }); };

  return (
    <section aria-labelledby="getstarted-heading" className={cn(cardGloss, "rounded-3xl p-5 md:p-6")} data-testid="home-get-started">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="getstarted-heading" className="text-xl font-bold text-[#1A2534]">Get started</h2>
          <p className="text-sm text-[#2F4157]/65">{done} of {steps.length} done. Next: {next.title.toLowerCase()}.</p>
        </div>
        <button type="button" onClick={hide} aria-label="Hide Get started" className={cn("flex h-9 w-9 items-center justify-center rounded-full text-[#6B7A8F] hover:bg-[#F1F4F8]", focusRing)}><X size={18} aria-hidden="true" /></button>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#EEF1F5]" aria-hidden="true"><div className="h-full rounded-full bg-[#577E90]" style={{ width: `${(done / steps.length) * 100}%` }} /></div>
      <ol className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-5">
        {steps.map((s) => (
          <li key={s.id}>
            <Link href={s.href} onClick={() => track("cta_click", { cta: `home_getstarted_${s.id}` })} aria-label={`${s.title}${s.done ? " (done)" : ""}`}
              className={cn("flex h-full gap-2 rounded-2xl border p-4 transition-colors", s.done ? "flex-row items-center py-2.5 md:flex-col md:items-start md:py-4" : "flex-col", focusRing,
                s.done ? "border-transparent bg-[#F6F8FA] text-[#6B7A8F]" : s.id === next.id ? "border-[#577E90] bg-white" : "border-[#E3E7ED] bg-white hover:border-[#577E90]")}>
              <span className={cn("flex shrink-0 items-center justify-center rounded-xl", s.done ? "h-7 w-7 md:h-9 md:w-9" : "h-9 w-9", s.done ? "bg-[#DFF1EC] text-[#0B6E64]" : "bg-[#EEF3F6] text-[#2F4157]")}>
                {s.done ? <Check size={18} aria-hidden="true" /> : <s.icon size={18} aria-hidden="true" />}
              </span>
              <span className={cn("text-[15px] font-semibold", s.done ? "line-through decoration-[#9AA6B5]" : "text-[#1A2534]")}>{s.title}</span>
              {!s.done && <span className="text-[13px] leading-snug text-[#2F4157]/70">{s.body}</span>}
              {!s.done && <span className="mt-auto inline-flex items-center gap-1 pt-1 text-[13px] font-semibold text-[#577E90]">{s.cta} <ArrowRight size={14} aria-hidden="true" /></span>}
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
