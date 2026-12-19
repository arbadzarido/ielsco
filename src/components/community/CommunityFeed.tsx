"use client";

import { EcosystemRail } from "./EcosystemRail";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, AtSign, Bell, Briefcase, CornerDownRight, Megaphone, MessageSquareText, Users } from "lucide-react";
import type { DashboardCtx } from "@/components/dashboard/DashboardPage";
import { Avatar } from "@/components/dashboard/Avatar";
import { EmptyState, Notice } from "@/components/dashboard/PageStates";
import { ACCENTS, btnPrimary, btnSecondary, cardGloss, focusRing } from "@/components/dashboard/ui";
import { ElcoMascot } from "@/components/elco/ElcoMascot";
import { ConnectFrame, LoadGate, useLoad, when } from "@/components/connect/shared";
import { useStoryAdmin } from "@/components/dashboard/stories-admin/useStoryAdmin";
import { circlesApi, communityApi } from "@/lib/connect/api";
import type { Circle, CommunityNotification, CommunityPrefs, FeedPost } from "@/lib/connect/types";
import { cn } from "@/lib/utils";
import { Composer } from "./Composer";
import { PostCard } from "./PostCard";

const PAGE = 20;
const chip = (on: boolean) => cn("inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold", focusRing,
  on ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#E3E7ED] bg-white text-[#2F4157]/75 hover:border-[#577E90]");

/** Posts of the feed, paged by time. Shared by the feed and the Circle page. */
export function useFeed(ctx: DashboardCtx, q: { circle?: string | null; channel?: string | null; sort: "new" | "active"; announcements?: boolean }) {
  const { supabase } = ctx;
  const [posts, setPosts] = useState<FeedPost[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = `${q.circle ?? ""}|${q.channel ?? ""}|${q.sort}|${q.announcements ? 1 : 0}`;
  const load = useCallback(async (append = false, current: FeedPost[] = []) => {
    try {
      const last = current.at(-1);
      const before = append && last ? (q.sort === "active" ? last.last_activity_at ?? last.created_at : last.created_at) : null;
      const page = await communityApi.feed(supabase, { circle: q.circle, channel: q.channel, sort: q.sort, announcements: q.announcements, before, limit: PAGE });
      setPosts(append ? [...current, ...page.filter((p) => !current.some((c) => c.id === p.id))] : page);
      setMore(page.length === PAGE); setError(null);
    } catch (e) { setError((e as Error).message); if (!append) setPosts([]); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, key]);
  useEffect(() => { setPosts(null); void load(); }, [load]);
  return { posts, more, error, reload: () => load(), loadMore: () => load(true, posts ?? []) };
}

export function FeedList({ ctx, feed, showCircle = true, empty }: { ctx: DashboardCtx; feed: ReturnType<typeof useFeed>; showCircle?: boolean; empty: React.ReactNode }) {
  if (feed.posts === null) return <p className="text-base text-[#2F4157]/60" role="status">Loading discussions…</p>;
  return (
    <>
      {feed.error && <Notice testId="feed-error">{feed.error}</Notice>}
      {feed.posts.length === 0 && !feed.error ? empty : (
        <ul className="space-y-3" data-testid="feed-list">{feed.posts.map((p) => <PostCard key={`${p.id}-${p.reply_count}-${p.reactions.length}`} supabase={ctx.supabase} post={p} onChange={feed.reload} showCircle={showCircle} />)}</ul>
      )}
      {feed.more && <button type="button" onClick={feed.loadMore} className={cn(btnSecondary, "w-full")}>Load more</button>}
    </>
  );
}

const ALERT_CATEGORIES: [string, string][] = [
  ["scholarship", "Scholarships"], ["fellowship", "Fellowships"], ["internship", "Internships"], ["exchange", "Exchange programmes"],
  ["competition", "Competitions"], ["conference", "Conferences"], ["volunteering", "Volunteering"], ["program", "Programmes"],
];

function Notifications({ ctx }: { ctx: DashboardCtx }) {
  const { supabase } = ctx;
  const router = useRouter();
  const data = useLoad(() => communityApi.notifications(supabase, 50), [supabase]);
  const [prefs, setPrefs] = useState<CommunityPrefs | null>(null);
  useEffect(() => { communityApi.prefs(supabase).then(setPrefs).catch(() => setPrefs(null)); }, [supabase]);
  const open = async (n: CommunityNotification) => {
    if (!n.read_at) await communityApi.readNotifications(supabase, n.id).catch(() => null);
    router.push(n.opportunity ? `/opportunities/${n.opportunity.slug}` : n.post_id ? `/dashboard/community/post/${n.post_id}` : `/dashboard/circles/${n.circle.id}?view=chat${n.channel ? `&channelId=${n.channel.id}` : ""}`);
  };
  const what = (n: CommunityNotification) => {
    const who = n.actor?.display_name ?? "Someone";
    const more = n.count > 1 ? ` (${n.count})` : "";
    if (n.reason === "mention") return `${who} mentioned you${more}`;
    if (n.reason === "reply") return `${who} replied to your post${more}`;
    if (n.reason === "opportunity") return n.count > 1 ? `${n.count} new opportunities for you` : "New opportunity for you";
    return `${who} replied in a discussion you follow${more}`;
  };
  const savePrefs = async (next: CommunityPrefs) => { setPrefs(next); try { setPrefs(await communityApi.setPrefs(supabase, next)); } catch { /* keep the optimistic value */ } };
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold">Mentions & replies</h2>
          <button type="button" onClick={async () => { await communityApi.readNotifications(supabase); await data.reload(); }} className={cn(btnSecondary, "px-4 py-2 text-sm")}>Mark all read</button>
        </div>
        <LoadGate state={data.state} onRetry={data.reload} />
        {data.state.s === "ready" && (data.state.data.length === 0 ? (
          <EmptyState pose="relaxed" title="You're all caught up" body="When someone mentions you or replies to your posts, it shows up here." />
        ) : (
          <ul className="space-y-2" data-testid="community-notifications">
            {data.state.data.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => open(n)} className={cn(cardGloss, "flex w-full items-start gap-3 p-4 text-left hover:border-[#577E90]", focusRing, !n.read_at && "border-[#577E90]/50 bg-[#F4F8FA]")}>
                  {n.reason === "opportunity" ? <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E8F0F6] text-[#2F5D7C]"><Briefcase size={18} aria-hidden="true" /></span> : n.actor ? <Avatar name={n.actor.display_name} url={n.actor.avatar_url} size={36} /> : <span className="h-9 w-9 rounded-full bg-[#F1F4F7]" />}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-sm font-semibold">{n.reason === "opportunity" ? <Briefcase size={14} aria-hidden="true" /> : n.reason === "mention" ? <AtSign size={14} aria-hidden="true" /> : <CornerDownRight size={14} aria-hidden="true" />}{what(n)}{!n.read_at && <span className="sr-only">(unread)</span>}</span>
                    {n.opportunity ? <span className="mt-0.5 block truncate text-sm text-[#2F4157]/70">{n.count > 1 ? "Latest: " : ""}{n.opportunity.title} · {n.opportunity.organizer}</span>
                      : n.snippet && <span className="mt-0.5 block truncate text-sm text-[#2F4157]/70">“{n.snippet}”</span>}
                    <span className="mt-0.5 block text-xs text-[#2F4157]/55">{n.circle.name}{n.channel ? ` · #${n.channel.name}` : ""} · {when(n.created_at)}</span>
                  </span>
                  {!n.read_at && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-[#577E90]" aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ul>
        ))}
      </section>
      <aside className={cn(cardGloss, "h-fit space-y-3 p-5")} data-testid="community-prefs">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Bell size={18} aria-hidden="true" /> Notify me about</h2>
        {prefs ? ([["notify_mentions", "Mentions of me"], ["notify_replies", "Replies to my posts"], ["notify_following", "New replies in discussions I follow"]] as const).map(([k, label]) => (
          <label key={k} className="flex items-center justify-between gap-3 text-base">{label}
            <input type="checkbox" className="h-5 w-5" checked={prefs[k]} onChange={(e) => savePrefs({ ...prefs, [k]: e.target.checked })} />
          </label>
        )) : <p className="text-sm text-[#2F4157]/60">Loading…</p>}
        <p className="text-sm text-[#2F4157]/60">Reactions never send notifications. People you block can&apos;t notify you.</p>
        {prefs && (
          <fieldset className="space-y-2 border-t border-[#E3E7ED] pt-3" data-testid="opportunity-alerts">
            <legend className="text-base font-bold">New opportunities</legend>
            <p className="text-sm text-[#2F4157]/60">Get one alert when IELSco publishes these. Off by default.</p>
            {ALERT_CATEGORIES.map(([k, label]) => (
              <label key={k} className="flex items-center justify-between gap-3 text-base">{label}
                <input type="checkbox" className="h-5 w-5" checked={(prefs.opportunity_alerts ?? []).includes(k)} onChange={async (e) => {
                  const cur = prefs.opportunity_alerts ?? [];
                  const next = e.target.checked ? [...cur, k] : cur.filter((c) => c !== k);
                  setPrefs({ ...prefs, opportunity_alerts: next });
                  try { setPrefs(await communityApi.setOpportunityAlerts(supabase, next)); } catch { /* keep the optimistic value */ }
                }} />
              </label>
            ))}
          </fieldset>
        )}
      </aside>
    </div>
  );
}

export function CommunityFeed(ctx: DashboardCtx) {
  const { supabase } = ctx;
  const params = useSearchParams();
  const router = useRouter();
  const view = params?.get("view") === "notifications" ? "notifications" : "feed";
  const [circle, setCircle] = useState<string | null>(params?.get("circle") ?? null);
  const [sort, setSort] = useState<"new" | "active">("active");
  const [announcements, setAnnouncements] = useState(false);
  const circles = useLoad(() => circlesApi.list(supabase), [supabase]);
  const summary = useLoad(() => communityApi.summary(supabase), [supabase]);
  const { isAdmin } = useStoryAdmin();
  const feed = useFeed(ctx, { circle, sort, announcements });

  const list: Circle[] = circles.state.s === "ready" ? circles.state.data : [];
  const readable = list.filter((c) => c.is_member || c.visibility === "open" || isAdmin);
  const s = summary.state.s === "ready" ? summary.state.data : null;
  const setView = (v: "feed" | "notifications") => router.replace(v === "feed" ? "/dashboard/community" : "/dashboard/community?view=notifications", { scroll: false });

  return (
    <ConnectFrame title="Community" description="Conversations across IELSco Circles: questions, wins, opportunities and cross-cultural exchange. Live calls happen on Discord; everything you want to keep lives here.">
      <div role="tablist" aria-label="Community views" className="inline-flex gap-1 rounded-full border border-[#E3E7ED] bg-white p-1">
        {([["feed", "Feed", MessageSquareText, 0], ["notifications", "Mentions & replies", AtSign, s?.notifications ?? 0]] as const).map(([k, label, Icon, n]) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} data-testid={`community-tab-${k}`}
            className={cn("inline-flex min-h-[40px] items-center gap-2 rounded-full px-4 text-sm font-semibold", focusRing, view === k ? "bg-[#2F4157] text-white" : "text-[#2F4157]/70 hover:bg-[#F1F4F7]")}>
            <Icon size={16} aria-hidden="true" />{label}
            {n > 0 && <span className={cn("rounded-full px-1.5 text-xs", view === k ? "bg-white text-[#2F4157]" : "bg-[#577E90] text-white")}>{n}<span className="sr-only"> unread</span></span>}
          </button>
        ))}
      </div>

      {view === "notifications" ? <Notifications ctx={ctx} /> : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4">
            {s && !s.ready ? (
              <Notice testId="feed-passport">Finish your Elco-Pass (display name, community guidelines and the 18+ confirmation) to post, reply and react. You can read everything already. <Link href="/dashboard/connect/passport" className="font-semibold underline">Open Elco-Pass</Link></Notice>
            ) : readable.length > 0 && (
              <section id="compose" className={cn(cardGloss, "scroll-mt-24 p-5")}>
                <h2 className="mb-3 text-lg font-bold">Start a discussion</h2>
                <Composer key={params?.get("compose") ? `${params.get("circle")}-${params.get("link")}` : "default"} supabase={supabase} circles={readable} canPin={isAdmin}
                  initial={params?.get("compose") ? (params.get("text") ?? "").slice(0, 400) : ""}
                  initialCircle={params?.get("compose") ? params.get("circle") ?? undefined : undefined}
                  initialChannelSlug={params?.get("compose") ? params.get("channel") ?? undefined : undefined}
                  initialLink={params?.get("compose") ? params.get("link") ?? undefined : undefined}
                  onPosted={() => { setSort("new"); void feed.reload(); if (params?.get("compose")) router.replace("/dashboard/community", { scroll: false }); }} />
              </section>
            )}
            <div className="flex flex-wrap items-center gap-2" aria-label="Filter the feed">
              <button type="button" aria-pressed={circle === null} onClick={() => setCircle(null)} className={chip(circle === null)}>All Circles</button>
              {readable.map((c) => <button key={c.id} type="button" aria-pressed={circle === c.id} onClick={() => setCircle(c.id)} className={chip(circle === c.id)} data-testid={`feed-filter-${c.id}`}>{c.name}</button>)}
              <span className="mx-1 hidden h-6 w-px bg-[#E3E7ED] sm:block" aria-hidden="true" />
              <button type="button" aria-pressed={announcements} onClick={() => setAnnouncements((a) => !a)} className={chip(announcements)}><Megaphone size={14} aria-hidden="true" /> Announcements</button>
              <label className="ml-auto flex items-center gap-2 text-sm text-[#2F4157]/70">Sort
                <select value={sort} onChange={(e) => setSort(e.target.value as "new" | "active")} className="rounded-lg border border-[#E3E7ED] bg-white px-2 py-1.5 text-sm" data-testid="feed-sort">
                  <option value="active">Active discussions</option><option value="new">Newest</option>
                </select>
              </label>
            </div>
            <FeedList ctx={ctx} feed={feed} empty={
              <div className={cn(cardGloss, "flex flex-col items-center gap-3 p-8 text-center")} data-testid="feed-empty">
                <ElcoMascot mood="wave" size={84} />
                <h2 className="text-lg font-bold">{announcements ? "No announcements yet" : "Be the first to start a discussion"}</h2>
                <p className="max-w-md text-base text-[#2F4157]/70">Ask a question, share a scholarship you found, or tell the community what you&apos;re working on this week.</p>
              </div>
            } />
          </div>
          <aside className="space-y-4">
            <section className={cn(cardGloss, "space-y-3 p-5")} data-testid="feed-circles">
              <h2 className="flex items-center gap-2 text-lg font-bold"><Users size={18} aria-hidden="true" /> Circles</h2>
              <LoadGate state={circles.state} onRetry={circles.reload} />
              <ul className="space-y-1">
                {list.map((c) => {
                  const a = ACCENTS[c.color] ?? ACCENTS.teal;
                  return (
                    <li key={c.id}>
                      <Link href={`/dashboard/circles/${c.id}`} className={cn("flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-[#F7F9FB]", focusRing)}>
                        <span className={cn("h-8 w-1.5 shrink-0 rounded-full", a.strong)} aria-hidden="true" />
                        <span className="min-w-0 flex-1"><span className="block font-semibold">{c.name}</span><span className="block text-xs text-[#2F4157]/60">{c.members} member{c.members === 1 ? "" : "s"}{c.programme ? " · Programme" : c.is_member ? " · Joined" : c.visibility === "open" ? " · Open" : ""}</span></span>
                        {!!c.unread && <span className="rounded-full bg-[#577E90] px-2 py-0.5 text-xs font-semibold text-white">{c.unread}<span className="sr-only"> unread</span></span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <Link href="/dashboard/circles" className={cn("text-sm font-semibold text-[#577E90] hover:underline", focusRing)}>Discover communities</Link>
            </section>
            <EcosystemRail supabase={supabase} />
            <section className={cn(cardGloss, "space-y-2 p-5")}>
              <h2 className="text-lg font-bold">Live on Discord</h2>
              <p className="text-base text-[#2F4157]/70">Voice hangouts, study sessions and the IELS Circle speaking club happen in the IELS Discord. Discussions, opportunities and anything worth keeping stay here.</p>
              <Link href="/dashboard/circle" className={cn(btnSecondary, "px-4 py-2 text-sm")}>IELS Circle & Discord</Link>
            </section>
          </aside>
        </div>
      )}
    </ConnectFrame>
  );
}

// One discussion on its own page (from notifications and shared links).
export function CommunityThread(ctx: DashboardCtx & { id: string }) {
  const { supabase, id } = ctx;
  const data = useLoad(() => communityApi.thread(supabase, id), [supabase, id]);
  return (
    <ConnectFrame title="Discussion" actions={<Link href="/dashboard/community" className={cn(btnSecondary, "px-4 py-2 text-sm")}><ArrowLeft size={16} aria-hidden="true" /> Community</Link>}>
      <LoadGate state={data.state} onRetry={data.reload} />
      {data.state.s === "ready" && (data.state.data ? (
        <ul className="max-w-3xl"><PostCard supabase={supabase} post={{ ...data.state.data, reply_count: data.state.data.replies?.length ?? 0 }} onChange={data.reload} /></ul>
      ) : <EmptyState title="This discussion isn't available" body="It may have been removed, or it's in a Circle you haven't joined." action={<Link href="/dashboard/community" className={btnPrimary}>Back to Community</Link>} />)}
    </ConnectFrame>
  );
}
