"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowRight, Briefcase, Compass } from "lucide-react";
import { cardGloss, focusRing } from "@/components/dashboard/ui";
import { discussOpportunityHref } from "@/lib/community/compose";
import { elcoHref } from "@/lib/elco";
import { cn } from "@/lib/utils";

type Opp = { slug: string; title: string; organizer: string; category: string; deadline: string | null };
const fmt = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(`${d}T00:00:00`));

// The rest of IELSco from the feed: newest open opportunities (read from the opportunities listing itself, never
// copied) with a Discuss shortcut, and the programme pages. Nothing here is stored by the community.
export function EcosystemRail({ supabase }: { supabase: SupabaseClient }) {
  const [opps, setOpps] = useState<Opp[] | null>(null);
  useEffect(() => {
    let live = true;
    const today = new Date().toISOString().slice(0, 10);
    Promise.resolve(supabase.from("opportunities").select("slug, title, organizer, category, deadline").eq("status", "published")
      .or(`deadline.is.null,deadline.gte.${today}`).order("created_at", { ascending: false }).limit(3))
      .then(({ data }) => live && setOpps((data as Opp[]) ?? []), () => live && setOpps([]));
    return () => { live = false; };
  }, [supabase]);

  const links: [string, string, string][] = [
    ["/dashboard/gif", "Global Impact Fellowship", "Your GIF workspace and delegate updates"],
    ["/dashboard/step-up", "Step Up", "English for careers and internship readiness"],
    ["/dashboard/courses", "Elcourse", "Classes, materials and your learning plan"],
    [elcoHref("community-rail"), "Elco AI", "Practise speaking before you post or apply"],
  ];
  return (
    <>
      <section className={cn(cardGloss, "space-y-3 p-5")} data-testid="feed-opportunities">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Briefcase size={18} aria-hidden="true" /> New opportunities</h2>
        {opps === null ? <p className="text-sm text-[#2F4157]/60">Loading…</p> : opps.length === 0 ? <p className="text-sm text-[#2F4157]/60">No open listings right now.</p> : (
          <ul className="space-y-3">
            {opps.map((o) => (
              <li key={o.slug} className="space-y-1">
                <Link href={`/opportunities/${o.slug}`} className={cn("block rounded font-semibold hover:underline", focusRing)}>{o.title}</Link>
                <p className="text-xs text-[#2F4157]/60">{o.organizer}{o.deadline ? ` · Deadline ${fmt(o.deadline)}` : ""}</p>
                <Link href={discussOpportunityHref(o.slug, o.category)} className={cn("text-sm font-semibold text-[#577E90] hover:underline", focusRing)}>Discuss</Link>
              </li>
            ))}
          </ul>
        )}
        <Link href="/opportunities" className={cn("inline-flex items-center gap-1 text-sm font-semibold text-[#577E90] hover:underline", focusRing)}>All opportunities <ArrowRight size={14} aria-hidden="true" /></Link>
      </section>
      <section className={cn(cardGloss, "space-y-2 p-5")} data-testid="feed-across-ielsco">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Compass size={18} aria-hidden="true" /> Across IELSco</h2>
        <ul className="space-y-1">
          {links.map(([href, title, sub]) => (
            <li key={title}>
              <Link href={href} className={cn("block rounded-xl px-2 py-2 hover:bg-[#F7F9FB]", focusRing)} {...(href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                <span className="block font-semibold">{title}</span><span className="block text-xs text-[#2F4157]/60">{sub}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
