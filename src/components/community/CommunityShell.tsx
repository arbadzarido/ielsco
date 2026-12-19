"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AtSign, Compass, Hash, Headphones, Lock, Newspaper } from "lucide-react";
import { focusRing } from "@/components/dashboard/ui";
import { useHeaderCounts } from "@/components/dashboard/useHeaderCounts";
import { circlesApi, communityApi } from "@/lib/connect/api";
import type { Circle, CircleChannel } from "@/lib/connect/types";
import { cn } from "@/lib/utils";

// Community workspace (IA redesign 19 Dec 2026, docs/product/IA-REDESIGN-2026-12.md §4/§6). Discord-style: a rail with
// the feed, mentions and every space with its #channels (unread counts), the content in the middle, and an optional
// context panel on wide screens. Full height; no stacked page header. Below lg the rail becomes a space switcher and
// a sideways #channel bar so phones get the same structure without a second sidebar.
type Space = Circle & { channels: CircleChannel[] };
let cache: { at: number; spaces: Space[] } | null = null;
const TTL = 20_000;

export function invalidateCommunityRail() { cache = null; }

function useSpaces(supabase: SupabaseClient) {
  const [spaces, setSpaces] = useState<Space[] | null>(cache?.spaces ?? null);
  useEffect(() => {
    let live = true;
    if (cache && Date.now() - cache.at < TTL) { setSpaces(cache.spaces); return; }
    (async () => {
      const list = await circlesApi.list(supabase).catch(() => [] as Circle[]);
      const withChannels = await Promise.all(list.map(async (c) => ({
        ...c, channels: c.is_member || c.visibility === "open" ? await communityApi.channels(supabase, c.id).catch(() => []) : [],
      })));
      cache = { at: Date.now(), spaces: withChannels };
      if (live) setSpaces(withChannels);
    })();
    return () => { live = false; };
  }, [supabase]);
  return spaces;
}

export function CommunityShell({ supabase, children, aside, testId }: { supabase: SupabaseClient; children: ReactNode; aside?: ReactNode; testId?: string }) {
  const path = usePathname() ?? "";
  const params = useSearchParams();
  const spaces = useSpaces(supabase);
  const { community } = useHeaderCounts();
  const view = params?.get("view");
  const circleId = path.match(/^\/dashboard\/circles\/([^/]+)/)?.[1] ?? null;
  const channelParam = params?.get("channelId") ?? null;
  const channelSlug = params?.get("channel") ?? null;
  const current = spaces?.find((s) => s.id === circleId) ?? null;
  const currentChannel = current ? (current.channels.find((c) => c.id === channelParam || c.slug === channelSlug) ?? current.channels[0] ?? null) : null;
  const open = (spaces ?? []).filter((s) => !s.programme);
  const switcher = useRef<HTMLDivElement>(null);
  useEffect(() => {
    switcher.current?.querySelectorAll<HTMLElement>("[aria-current='page']").forEach((el) => el.scrollIntoView({ block: "nearest", inline: "center" }));
  }, [spaces, circleId, currentChannel?.id, view]);
  const programme = (spaces ?? []).filter((s) => s.programme);

  const row = (active: boolean) => cn("flex min-h-[34px] items-center gap-[8px] rounded-[8px] px-[8px] text-[14px] transition-colors", focusRing,
    active ? "bg-[#2F4157]/[0.09] font-semibold text-[#1A2534]" : "text-[#4A5B70] hover:bg-[#2F4157]/[0.05] hover:text-[#1A2534]");
  const spaceBlock = (s: Space) => {
    const readable = s.is_member || s.visibility === "open";
    return (
      <li key={s.id} className="mt-[10px]">
        <Link href={`/dashboard/circles/${s.id}`} className={cn("flex items-center justify-between gap-[6px] rounded-[6px] px-[8px] py-[4px] text-[12px] font-bold uppercase tracking-[0.06em]", focusRing,
          circleId === s.id ? "text-[#1A2534]" : "text-[#6B7A8F] hover:text-[#1A2534]")} title={s.tagline ?? undefined}>
          <span className="truncate">{s.name}</span>{!readable && <Lock size={12} aria-label="Members only" />}
        </Link>
        {readable && (
          <ul className="mt-[2px] space-y-[1px]">
            {s.channels.map((ch) => {
              const active = circleId === s.id && currentChannel?.id === ch.id;
              return (
                <li key={ch.id}>
                  <Link href={`/dashboard/circles/${s.id}?channel=${ch.slug}`} aria-current={active ? "page" : undefined} title={ch.topic ?? ch.name}
                    className={cn(row(active), ch.unread > 0 && !active && "font-semibold text-[#1A2534]")} data-testid={`rail-channel-${s.id}-${ch.slug}`}>
                    <Hash size={15} className="shrink-0 text-[#8A97A8]" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{ch.slug}</span>
                    {ch.unread > 0 && <span className="rounded-full bg-[#C04C4E] px-[6px] text-[11px] font-semibold text-white">{ch.unread}<span className="sr-only"> unread</span></span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div data-own-frame data-testid={testId} className="flex min-h-[calc(100vh-0px)] w-full">
      <aside aria-label="Community spaces" data-testid="community-rail"
        className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r border-[#E3E7ED] bg-[#F6F8FA] lg:flex">
        <div className="border-b border-[#E3E7ED] px-[16px] py-[14px]">
          <p className="font-heading text-[17px] font-bold text-[#1A2534]">Community</p>
          <p className="text-[12px] text-[#6B7A8F]">Discussions live here. Voice on Discord.</p>
        </div>
        <nav className="min-h-0 flex-1 overflow-y-auto px-[10px] py-[10px]" aria-label="Community">
          <ul className="space-y-[1px]">
            <li><Link href="/dashboard/community" aria-current={path === "/dashboard/community" && view !== "notifications" ? "page" : undefined} className={row(path === "/dashboard/community" && view !== "notifications")} data-testid="rail-feed"><Newspaper size={16} aria-hidden="true" /> Feed</Link></li>
            <li><Link href="/dashboard/community?view=notifications" aria-current={view === "notifications" ? "page" : undefined} className={row(view === "notifications")} data-testid="rail-mentions">
              <AtSign size={16} aria-hidden="true" /> <span className="flex-1">Mentions &amp; replies</span>
              {community > 0 && <span className="rounded-full bg-[#577E90] px-[6px] text-[11px] font-semibold text-white">{community}</span>}</Link></li>
            <li><Link href="/dashboard/circles" aria-current={path === "/dashboard/circles" ? "page" : undefined} className={row(path === "/dashboard/circles")}><Compass size={16} aria-hidden="true" /> Browse spaces</Link></li>
          </ul>
          {spaces === null ? <p className="px-[8px] py-[12px] text-[13px] text-[#6B7A8F]">Loading spaces…</p> : (
            <>
              <ul>{open.map(spaceBlock)}</ul>
              {programme.length > 0 && (<>
                <p className="mt-[16px] px-[8px] text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8A97A8]">Programme spaces</p>
                <ul>{programme.map(spaceBlock)}</ul>
              </>)}
            </>
          )}
        </nav>
        <Link href="/dashboard/circle" className={cn("m-[10px] flex items-center gap-[10px] rounded-[10px] bg-white px-[12px] py-[10px] text-[13px] text-[#4A5B70] ring-1 ring-[#E3E7ED] hover:text-[#1A2534]", focusRing)}>
          <Headphones size={16} aria-hidden="true" /> <span><span className="block font-semibold text-[#1A2534]">Live sessions</span>IELS Circle and Discord voice</span>
        </Link>
      </aside>

      <div className="flex min-w-0 flex-1">
        <main className="min-w-0 flex-1">
          {/* Phones and tablets: space switcher + channel bar instead of the rail. */}
          <div ref={switcher} className="border-b border-[#E3E7ED] bg-white px-[16px] py-[10px] lg:hidden" data-testid="community-switcher">
            <div className="flex gap-[6px] overflow-x-auto [scrollbar-width:none]">
              <Link href="/dashboard/community" aria-current={path === "/dashboard/community" && view !== "notifications" ? "page" : undefined} className={cn("shrink-0 rounded-full px-[12px] py-[6px] text-[13px] font-semibold", path === "/dashboard/community" && view !== "notifications" ? "bg-[#2F4157] text-white" : "bg-[#F1F4F8] text-[#2F4157]")}>Feed</Link>
              <Link href="/dashboard/community?view=notifications" className={cn("shrink-0 rounded-full px-[12px] py-[6px] text-[13px] font-semibold", view === "notifications" ? "bg-[#2F4157] text-white" : "bg-[#F1F4F8] text-[#2F4157]")}>Mentions{community > 0 ? ` (${community})` : ""}</Link>
              {(spaces ?? []).map((s) => (
                <Link key={s.id} href={`/dashboard/circles/${s.id}`} aria-current={circleId === s.id ? "page" : undefined} className={cn("shrink-0 rounded-full px-[12px] py-[6px] text-[13px] font-semibold", circleId === s.id ? "bg-[#2F4157] text-white" : "bg-[#F1F4F8] text-[#2F4157]")}>{s.name}</Link>
              ))}
              <Link href="/dashboard/circles" className="shrink-0 rounded-full px-[12px] py-[6px] text-[13px] font-semibold text-[#577E90]">Browse</Link>
            </div>
            {current && current.channels.length > 1 && (
              <div className="mt-[8px] flex gap-[4px] overflow-x-auto [scrollbar-width:none]" aria-label="Channels">
                {current.channels.map((ch) => (
                  <Link key={ch.id} href={`/dashboard/circles/${current.id}?channel=${ch.slug}`} aria-current={currentChannel?.id === ch.id ? "page" : undefined}
                    className={cn("flex shrink-0 items-center gap-[3px] rounded-[8px] px-[8px] py-[4px] text-[13px]", currentChannel?.id === ch.id ? "bg-[#E8EEF3] font-semibold text-[#1A2534]" : "text-[#4A5B70]")}>
                    <Hash size={13} aria-hidden="true" />{ch.slug}{ch.unread > 0 && <span className="ml-[2px] h-[7px] w-[7px] rounded-full bg-[#C04C4E]" aria-label="unread" />}
                  </Link>
                ))}
              </div>
            )}
          </div>
          <div className="mx-auto w-full max-w-[72rem] px-[16px] py-[20px] md:px-[24px] lg:px-[32px] lg:py-[24px]">{children}</div>
        </main>
        {aside && <aside className="sticky top-0 hidden h-screen w-[320px] shrink-0 space-y-[20px] overflow-y-auto border-l border-[#E3E7ED] bg-white px-[20px] py-[24px] xl:block" aria-label="About">{aside}</aside>}
      </div>
    </div>
  );
}
