"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowUpRight, Briefcase } from "lucide-react";
import { focusRing } from "@/components/dashboard/ui";
import { linkLabel, opportunitySlug } from "@/lib/community/links";
import { cn } from "@/lib/utils";

type Opp = { slug: string; title: string; organizer: string; deadline: string | null; funding: string; status: string };
// One request per slug per page view, shared by every card (the canonical opportunities row; public, published only).
const cache = new Map<string, Promise<Opp | null>>();
const loadOpp = (s: SupabaseClient, slug: string) => {
  if (!cache.has(slug)) cache.set(slug, Promise.resolve(s.from("opportunities").select("slug, title, organizer, deadline, funding, status").eq("slug", slug).maybeSingle())
    .then(({ data }) => (data as Opp | null) ?? null).catch(() => null));
  return cache.get(slug)!;
};
const FUNDING: Record<string, string> = { fully_funded: "Fully funded", partially_funded: "Partially funded", self_funded: "Self-funded", free: "Free" };
const fmt = (d: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" }).format(new Date(`${d}T00:00:00`));

/** The IELSco page a post links to. Opportunity links show live details from the original listing. */
export function LinkPreview({ supabase, path }: { supabase: SupabaseClient; path: string }) {
  const slug = opportunitySlug(path);
  const [opp, setOpp] = useState<Opp | null>(null);
  useEffect(() => { let live = true; if (slug) loadOpp(supabase, slug).then((o) => live && setOpp(o)); return () => { live = false; }; }, [supabase, slug]);
  const closed = opp?.deadline ? new Date(`${opp.deadline}T23:59:59`) < new Date() : false;
  return (
    <Link href={path} className={cn("flex items-center justify-between gap-3 rounded-xl border border-[#E3E7ED] bg-[#F8FAFB] px-4 py-3 hover:border-[#577E90]", focusRing)} data-testid="post-link">
      {opp ? (
        <span className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#E8F0F6] text-[#2F5D7C]"><Briefcase size={18} aria-hidden="true" /></span>
          <span className="min-w-0">
            <span className="block text-xs font-semibold uppercase tracking-wide text-[#577E90]">Opportunity</span>
            <span className="block truncate font-semibold">{opp.title}</span>
            <span className="block truncate text-sm text-[#2F4157]/70">{[opp.organizer, FUNDING[opp.funding], opp.deadline ? (closed ? "Closed" : `Deadline ${fmt(opp.deadline)}`) : null].filter(Boolean).join(" · ")}</span>
          </span>
        </span>
      ) : (
        <span className="min-w-0"><span className="block text-xs font-semibold uppercase tracking-wide text-[#577E90]">{linkLabel(path)}</span><span className="block truncate text-sm text-[#2F4157]/75">ielsco.com{path}</span></span>
      )}
      <ArrowUpRight size={18} className="shrink-0 text-[#2F4157]/50" aria-hidden="true" />
    </Link>
  );
}
