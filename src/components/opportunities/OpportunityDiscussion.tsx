"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { MessagesSquare } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getUserOnce } from "@/lib/supabase/getUser";
import { communityApi } from "@/lib/connect/api";
import type { LinkDiscussions } from "@/lib/connect/types";
import { discussOpportunityHref } from "@/lib/community/compose";
import { card, h3, textLink } from "@/components/site/ui";
import { cn } from "@/lib/utils";

// Community discussions that link this opportunity (the canonical page). Signed-out visitors are invited to sign in.
export default function OpportunityDiscussion({ slug, category }: { slug: string; category: string }) {
  const supabase = useMemo(() => createClient(), []);
  const [state, setState] = useState<{ signedIn: boolean; data: LinkDiscussions | null } | null>(null);
  const path = `/opportunities/${slug}`;

  useEffect(() => {
    let alive = true;
    getUserOnce(supabase).then(async ({ data }) => {
      if (!data.user) { if (alive) setState({ signedIn: false, data: null }); return; }
      const d = await communityApi.linkDiscussions(supabase, path).catch(() => null);
      if (alive) setState({ signedIn: true, data: d });
    });
    return () => { alive = false; };
  }, [supabase, path]);

  const discuss = discussOpportunityHref(slug, category);
  const count = state?.data?.count ?? 0;
  return (
    <section className={cn(card, "p-6")} data-testid="opportunity-discussion" aria-labelledby="opp-discussion-title">
      <h2 id="opp-discussion-title" className={cn(h3, "flex items-center gap-2")}><MessagesSquare size={20} aria-hidden="true" /> Discuss with the community</h2>
      {!state ? <p className="mt-3 text-[15px] text-[#2F4157]/60">Loading…</p> : !state.signedIn ? (
        <p className="mt-3 text-[15px] text-[#2F4157]/75">Ask questions and prepare with other applicants in the Opportunities Circle. <Link href={`/sign-in?next=${encodeURIComponent(path)}`} className={textLink}>Sign in to join</Link></p>
      ) : (
        <>
          <p className="mt-3 text-[15px] text-[#2F4157]/75">{count === 0 ? "No discussions yet. Start one to find people applying too." : `${count} discussion${count === 1 ? "" : "s"} about this opportunity.`}</p>
          {count > 0 && (
            <ul className="mt-3 space-y-3">
              {state.data!.posts.map((p) => (
                <li key={p.id}>
                  <Link href={`/dashboard/community/post/${p.id}`} className="block rounded-xl border border-[#E6E9EE] p-3 hover:bg-[#F8FAFC]">
                    <span className="block text-sm font-semibold">{p.author.display_name}{p.channel ? <span className="font-normal text-[#2F4157]/55"> in #{p.channel}</span> : null}</span>
                    <span className="mt-1 block text-[15px] text-[#2F4157]/80">{p.snippet}</span>
                    <span className="mt-1 block text-xs text-[#2F4157]/55">{p.replies} {p.replies === 1 ? "reply" : "replies"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href={discuss} className={cn(textLink, "mt-4")} data-testid="opportunity-discuss">Start a discussion</Link>
        </>
      )}
    </section>
  );
}
