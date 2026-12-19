"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Hash, MessageCircle, Newspaper, Send, Users } from "lucide-react";
import type { DashboardCtx } from "@/components/dashboard/DashboardPage";
import { Avatar } from "@/components/dashboard/Avatar";
import { EmptyState, Notice } from "@/components/dashboard/PageStates";
import { ACCENTS, btnPrimary, btnSecondary, cardGloss, focusRing } from "@/components/dashboard/ui";
import { ElcoMascot } from "@/components/elco/ElcoMascot";
import { circlesApi, communityApi, connectApi } from "@/lib/connect/api";
import type { Circle, CircleChannel, CircleChatMessage } from "@/lib/connect/types";
import { play } from "@/lib/feedback/sound";
import { Composer } from "@/components/community/Composer";
import { FeedList, useFeed } from "@/components/community/CommunityFeed";
import { MentionInput, activeMentions, type Mention } from "@/components/community/MentionInput";
import { ReactionBar } from "@/components/community/Reactions";
import { IdentityChips } from "@/components/community/Identity";
import { track } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { RoomCard } from "./RoomsView";
import { useStoryAdmin } from "@/components/dashboard/stories-admin/useStoryAdmin";
import { ConnectFrame, LoadGate, SafetyMenu, useLoad, when } from "./shared";

const activity = (c: Circle) => (c.posts_7d ? `${c.posts_7d} post${c.posts_7d === 1 ? "" : "s"} this week` : c.last_post_at ? `Last post ${when(c.last_post_at)}` : "No posts yet");

export function CircleCard({ circle, footer }: { circle: Circle; footer?: React.ReactNode }) {
  const a = ACCENTS[circle.color];
  return (
    <article data-testid={`circle-card-${circle.id}`} className={cn(cardGloss, "flex h-full flex-col overflow-hidden")}>
      <div className={cn("h-2", a.strong)} aria-hidden="true" />
      <div className={cn("flex flex-1 flex-col gap-3 bg-gradient-to-b p-5", a.gradient)}>
        <div className="flex items-start gap-3">
          <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", a.soft, a.text)}><Users size={22} aria-hidden="true" /></span>
          <div className="min-w-0">
            <h3 className="text-lg font-bold leading-snug"><Link href={`/dashboard/circles/${circle.id}`} className={cn("hover:underline", focusRing)}>{circle.name}</Link></h3>
            {circle.tagline && <p className="text-base text-[#2F4157]/70">{circle.tagline}</p>}
          </div>
        </div>
        <p className="text-sm text-[#2F4157]/60">{circle.members} member{circle.members === 1 ? "" : "s"} · {activity(circle)}{circle.is_member && <span className={cn("ml-2 font-semibold", a.text)}>· You&apos;re in</span>}</p>
        {footer && <div className="mt-auto flex flex-wrap gap-2 pt-1">{footer}</div>}
      </div>
    </article>
  );
}

export function CirclesView({ supabase }: DashboardCtx) {
  const data = useLoad(() => circlesApi.list(supabase), [supabase]);
  return (
    <ConnectFrame title="Circles" description="Small groups around shared goals, managed by the IELS team. Open Circles can be read by every member; join to get unread counts and post in its channels.">
      <LoadGate state={data.state} onRetry={data.reload} label="Loading Circles…" />
      {data.state.s === "ready" && (data.state.data.length === 0 ? (
        <EmptyState title="No Circles yet" body="The IELS team will open the first Circles soon." />
      ) : (
        <div data-testid="circles-grid" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.state.data.map((c) => (
            <CircleCard key={c.id} circle={c} footer={<Link href={`/dashboard/circles/${c.id}`} className={btnPrimary}>{c.is_member ? "Open Circle" : c.visibility === "open" ? "Read & join" : "View & join"} <ArrowRight size={16} /></Link>} />
          ))}
        </div>
      ))}
      <section className={cn(cardGloss, "flex flex-col gap-4 p-6 sm:flex-row sm:items-center")}>
        <ElcoMascot mood="relaxed" size={88} />
        <div className="flex-1">
          <h2 className="text-xl font-bold">Looking for the IELS Circle sessions?</h2>
          <p className="text-base text-[#2F4157]/70">The weekly IELS Circle sessions, check-ins and Discord live on their own page.</p>
        </div>
        <Link href="/dashboard/circle" className={btnSecondary}>IELS Circle sessions</Link>
      </section>
    </ConnectFrame>
  );
}

// Lightweight group chat for one channel of a Circle: short messages, newest at the bottom. Polls every 8 s while the
// tab is visible (no realtime channel: the database functions decide who may read, so polling keeps one access path).
// Programme Circles follow the programme's own records, so there is no Join or Leave.
const PROGRAMME_NOTE: Record<string, string> = {
  gif: "You're here because you hold a confirmed GIF delegate place. Official programme information stays in your GIF workspace.",
  stepup: "You're here as a Step Up participant or graduate. Programme details stay on your Step Up page.",
  elcourse: "You're here while your Elcourse membership is active. Class materials and tutor announcements stay in your classroom.",
};

function CircleChat({ ctx, circle, channel }: { ctx: DashboardCtx; circle: Circle; channel: CircleChannel | null }) {
  const { supabase } = ctx;
  const [msgs, setMsgs] = useState<CircleChatMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<Mention[]>([]);
  const [sending, setSending] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const last = useRef<string | null>(null);
  const stick = useRef(true);
  const channelId = channel?.id ?? null;

  const merge = useCallback((incoming: CircleChatMessage[], replace = false) => {
    setMsgs((cur) => {
      const base = replace || !cur ? [] : cur;
      const seen = new Set(base.map((m) => m.id));
      const next = [...base, ...incoming.filter((m) => !seen.has(m.id))].slice(-200);
      last.current = next.at(-1)?.created_at ?? last.current;
      return next;
    });
  }, []);
  const refresh = useCallback(async (full = false) => {
    try { merge(await circlesApi.chat(supabase, circle.id, full ? null : last.current, channelId), full); setError(null); }
    catch (e) { setError((e as Error).message); }
  }, [supabase, circle.id, channelId, merge]);

  useEffect(() => {
    last.current = null; setMsgs(null);
    void refresh(true);
    const t = setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 8000);
    return () => clearInterval(t);
  }, [refresh]);
  useEffect(() => {
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [msgs]);

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true); setError(null);
    try {
      await circlesApi.sendChat(supabase, circle.id, body, channelId, activeMentions(body, picked));
      setText(""); setPicked([]); stick.current = true; play("message"); track("circle_chat_sent", { circle: circle.id }); await refresh();
    } catch (err) { setError((err as Error).message); } finally { setSending(false); }
  };
  const remove = async (id: string) => {
    if (!window.confirm("Remove this message?")) return;
    try { await circlesApi.removeChat(supabase, id); setMsgs((cur) => cur?.filter((m) => m.id !== id) ?? cur); } catch (e) { setError((e as Error).message); }
  };

  return (
    <section className={cn(cardGloss, "flex flex-col overflow-hidden p-0")} data-testid="circle-chat">
      <header className="flex items-center justify-between gap-3 border-b border-[#E3E7ED] px-5 py-3">
        <div>
          <h2 className="text-lg font-bold">{channel ? `#${channel.name} chat` : "Circle chat"}</h2>
          <p className="text-sm text-[#2F4157]/60">Quick messages in {circle.name}. Be kind; the IELS team reviews reports.</p>
        </div>
      </header>
      <ol ref={list} aria-live="polite" aria-label={`${circle.name} chat messages`} className="h-[min(56vh,520px)] space-y-3 overflow-y-auto px-5 py-4"
        onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
        {msgs === null ? (
          <li className="text-base text-[#2F4157]/60">Loading messages…</li>
        ) : msgs.length === 0 ? (
          <li className="flex flex-col items-center gap-3 py-10 text-center" data-testid="circle-chat-empty">
            <ElcoMascot mood="wave" size={72} />
            <p className="max-w-sm text-base text-[#2F4157]/70">No messages yet. Say hi, share what you&apos;re practising this week, or ask who&apos;s free for a call.</p>
          </li>
        ) : msgs.map((m) => (
          <li key={m.id} data-testid="circle-chat-message" className={cn("group flex items-start gap-2.5", m.mine && "flex-row-reverse")}>
            {!m.mine && <Avatar name={m.author.display_name} url={m.author.avatar_url} size={30} />}
            <div className={cn("max-w-[78%] min-w-0 space-y-1", m.mine && "flex flex-col items-end text-right")}>
              {!m.mine && <p className="text-xs"><Link href={`/dashboard/connect/people/${m.author.id}`} className="font-semibold hover:underline">{m.author.display_name}</Link><IdentityChips roles={m.author.roles} tier={m.author.tier} max={1} /> <span className="text-[#2F4157]/50">· {when(m.created_at)}</span></p>}
              <p className={cn("inline-block whitespace-pre-line break-words rounded-2xl px-3.5 py-2 text-left text-base", m.mine ? "rounded-tr-md bg-[#2F4157] text-white" : "rounded-tl-md bg-[#F1F4F7]")}>{m.body}</p>
              <ReactionBar supabase={supabase} kind="chat" target={m.id} reactions={m.reactions ?? []} onError={setError} compact />
              {m.mine && <p className="text-xs text-[#2F4157]/50">{when(m.created_at)} · <button type="button" onClick={() => remove(m.id)} className={cn("hover:text-[#B4383A] hover:underline", focusRing)}>Remove</button></p>}
            </div>
            {!m.mine && <SafetyMenu supabase={supabase} person={m.author} context="circle_chat" contextId={m.id} onBlocked={() => void refresh(true)} />}
          </li>
        ))}
      </ol>
      {error && <div className="px-5 pb-2"><Notice testId="circle-chat-error">{error}</Notice></div>}
      <form onSubmit={send} className="flex items-end gap-2 border-t border-[#E3E7ED] p-3">
        <MentionInput supabase={supabase} circle={circle.id} value={text} onChange={setText} picked={picked} onPick={setPicked} rows={1} maxLength={500}
          onSubmitKey={() => void send()} placeholder="Write a message (@ to mention)" label={`Message ${circle.name}`} className="max-h-32 min-h-[46px] resize-none" testId="circle-chat-input" />
        <button type="submit" disabled={sending || !text.trim()} className={cn(btnPrimary, "shrink-0 px-4")} aria-label="Send message" data-testid="circle-chat-send"><Send size={18} aria-hidden="true" /></button>
      </form>
    </section>
  );
}

function ChannelBar({ channels, active, onPick }: { channels: CircleChannel[]; active: string | null; onPick: (c: CircleChannel) => void }) {
  return (
    <nav aria-label="Channels" className="-mx-1 overflow-x-auto px-1 pb-1">
      <ul className="flex gap-1.5" data-testid="circle-channels">
        {channels.map((c) => {
          const on = c.id === active;
          return (
            <li key={c.id} className="shrink-0">
              <button type="button" onClick={() => onPick(c)} aria-current={on ? "page" : undefined} title={c.topic ?? undefined} data-testid={`channel-${c.slug}`}
                className={cn("inline-flex min-h-[38px] items-center gap-1 rounded-xl border px-3 text-sm font-semibold", focusRing,
                  on ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#E3E7ED] bg-white text-[#2F4157]/80 hover:border-[#577E90]")}>
                <Hash size={14} aria-hidden="true" />{c.name}
                {c.unread > 0 && !on && <span className="ml-1 rounded-full bg-[#577E90] px-1.5 text-xs text-white">{c.unread}<span className="sr-only"> unread</span></span>}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function CircleDiscussion({ ctx, circle, channel, channels, canPin, draft, autoJoin, onPosted }: {
  ctx: DashboardCtx; circle: Circle; channel: CircleChannel | null; channels: CircleChannel[]; canPin: boolean; draft?: string; autoJoin: boolean; onPosted: () => void;
}) {
  const feed = useFeed(ctx, { circle: circle.id, channel: channel?.id ?? null, sort: "new" });
  return (
    <>
      <section className={cn(cardGloss, "p-5")}>
        <h2 className="mb-1 text-lg font-bold">{channel ? `Post in #${channel.name}` : "Start a conversation"}</h2>
        {channel?.topic && <p className="mb-3 text-sm text-[#2F4157]/60">{channel.topic}</p>}
        <Composer supabase={ctx.supabase} circle={circle.id} channel={channel?.id ?? null} channels={channels} initial={draft} canPin={canPin} autoJoinNote={autoJoin}
          onPosted={() => { void feed.reload(); onPosted(); }} />
      </section>
      <FeedList ctx={ctx} feed={feed} showCircle={false} empty={
        <div className={cn(cardGloss, "flex items-center gap-4 p-6")} data-testid="circle-empty">
          <ElcoMascot mood="neutral" size={72} />
          <p className="text-base text-[#2F4157]/70">No posts in {channel ? `#${channel.name}` : "this Circle"} yet. Say hello and tell the Circle what you&apos;re working on.</p>
        </div>
      } />
    </>
  );
}

export function CircleDetail(ctx: DashboardCtx & { id: string; draft?: string }) {
  const { supabase, id } = ctx;
  const params = useSearchParams();
  const { isAdmin } = useStoryAdmin();
  const data = useLoad(async () => {
    const circle = (await circlesApi.list(supabase)).find((c) => c.id === id) ?? null;
    if (!circle) return { circle: null, channels: [] as CircleChannel[], rooms: [] };
    const [channels, rooms] = await Promise.all([
      communityApi.channels(supabase, id).catch(() => [] as CircleChannel[]),
      connectApi.rooms(supabase, "discover", { limit: 50 }).then((r) => r.filter((x) => circle.room_categories.includes(x.category)).slice(0, 3)).catch(() => []),
    ]);
    return { circle, channels, rooms };
  }, [supabase, id]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"discussion" | "chat">(params?.get("view") === "chat" ? "chat" : "discussion");
  const [picked, setPicked] = useState<string | null>(null);

  const channels = data.state.s === "ready" ? data.state.data.channels : [];
  const wanted = params?.get("channelId") ?? channels.find((c) => c.slug === params?.get("channel"))?.id ?? null;
  const channel = channels.find((c) => c.id === (picked ?? wanted)) ?? channels[0] ?? null;
  const isMember = data.state.s === "ready" && !!data.state.data.circle?.is_member;

  // Opening a channel marks it read (members only: unread counts are for joined Circles).
  useEffect(() => {
    if (!channel || !isMember) return;
    void communityApi.markRead(supabase, channel.id).catch(() => null);
  }, [supabase, channel, isMember, view]);

  const membership = async (join: boolean) => {
    setBusy(true); setError(null);
    try {
      if (join) { await circlesApi.join(supabase, id); track("circle_joined", { circle: id }); } else await circlesApi.leave(supabase, id);
      await data.reload();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const title = data.state.s === "ready" && data.state.data.circle ? data.state.data.circle.name : "Circle";
  return (
    <ConnectFrame title={title} description={data.state.s === "ready" ? data.state.data.circle?.tagline ?? undefined : undefined}>
      <LoadGate state={data.state} onRetry={data.reload} />
      {data.state.s === "ready" && !data.state.data.circle && <EmptyState title="This Circle isn't available" body="It may have been archived." action={<Link href="/dashboard/circles" className={btnPrimary}>All Circles</Link>} />}
      {data.state.s === "ready" && data.state.data.circle && (() => {
        const { circle, rooms } = data.state.data;
        const a = ACCENTS[circle.color];
        const readable = circle.is_member || circle.visibility === "open" || isAdmin;
        return (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-4">
              {readable ? (
                <>
                  <ChannelBar channels={channels} active={channel?.id ?? null} onPick={(c) => setPicked(c.id)} />
                  <div role="tablist" aria-label="Circle views" className="inline-flex gap-1 rounded-full border border-[#E3E7ED] bg-white p-1">
                    {([["discussion", "Discussion", Newspaper], ["chat", "Chat", MessageCircle]] as const).map(([k, label, Icon]) => (
                      <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} data-testid={`circle-tab-${k}`}
                        className={cn("inline-flex min-h-[40px] items-center gap-2 rounded-full px-4 text-sm font-semibold", focusRing, view === k ? "bg-[#2F4157] text-white" : "text-[#2F4157]/70 hover:bg-[#F1F4F7]")}>
                        <Icon size={16} aria-hidden="true" />{label}
                      </button>
                    ))}
                  </div>
                  {view === "chat"
                    ? <CircleChat key={channel?.id ?? "general"} ctx={ctx} circle={circle} channel={channel} />
                    : <CircleDiscussion key={channel?.id ?? "general"} ctx={ctx} circle={circle} channel={channel} channels={channels} canPin={isAdmin} draft={ctx.draft}
                        autoJoin={!circle.is_member && !isAdmin} onPosted={() => { if (!circle.is_member) void data.reload(); }} />}
                </>
              ) : (
                <section className={cn(cardGloss, "flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center")} data-testid="circle-join-panel">
                  <ElcoMascot mood="wave" size={88} />
                  <div className="flex-1">
                    <h2 className="text-xl font-bold">Join to read, post and chat</h2>
                    <p className="text-base text-[#2F4157]/70">The discussion and chat are visible to members of this Circle only. You can leave anytime.</p>
                  </div>
                  <button type="button" disabled={busy} onClick={() => membership(true)} className={btnPrimary} data-testid="circle-join">Join Circle</button>
                </section>
              )}
              {error && <Notice testId="circle-error">{error} {/Passport/.test(error) && <Link href="/dashboard/connect/passport" className="font-semibold underline">Open Passport</Link>}</Notice>}
            </div>
            <aside className="space-y-4">
              <section className={cn(cardGloss, "space-y-3 overflow-hidden p-0")}>
                <div className={cn("h-2", a.strong)} aria-hidden="true" />
                <div className="space-y-3 px-5 pb-5">
                  <h2 className="text-lg font-bold">About</h2>
                  {circle.description && <p className="text-base text-[#2F4157]/75">{circle.description}</p>}
                  <p className="text-sm text-[#2F4157]/60">{circle.members} member{circle.members === 1 ? "" : "s"} · {activity(circle)}{circle.programme ? " · Programme members only" : circle.visibility === "open" ? " · Open to all members" : " · Members only"}</p>
                  {circle.programme
                    ? <p className="text-sm text-[#2F4157]/70" data-testid="circle-programme-note">{PROGRAMME_NOTE[circle.programme]}</p>
                    : circle.is_member
                    ? <button type="button" disabled={busy} onClick={() => membership(false)} className={cn(btnSecondary, "px-4 py-2 text-sm")}>Leave Circle</button>
                    : readable && <button type="button" disabled={busy} onClick={() => membership(true)} className={cn(btnPrimary, "px-4 py-2 text-sm")} data-testid="circle-join">Join Circle</button>}
                </div>
              </section>
              <section className="space-y-3">
                <h2 className="text-lg font-bold">Related upcoming rooms</h2>
                {rooms.length === 0 ? (
                  <p className="text-base text-[#2F4157]/60">No related rooms scheduled. <Link href="/dashboard/connect/rooms/new" className="font-semibold underline">Host one</Link></p>
                ) : rooms.map((r) => <RoomCard key={r.id} room={r} />)}
              </section>
            </aside>
          </div>
        );
      })()}
    </ConnectFrame>
  );
}
