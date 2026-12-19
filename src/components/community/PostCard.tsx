"use client";

import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Bell, BellOff, Hash, MessageSquare, Pin } from "lucide-react";
import { Avatar } from "@/components/dashboard/Avatar";
import { ACCENTS, btnPrimary, cardGloss, focusRing } from "@/components/dashboard/ui";
import { SafetyMenu, when } from "@/components/connect/shared";
import { communityApi } from "@/lib/connect/api";
import type { CircleReply, FeedPost } from "@/lib/connect/types";
import { play } from "@/lib/feedback/sound";
import { track } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { ReactionBar } from "./Reactions";
import { IdentityChips } from "./Identity";
import { LinkPreview } from "./LinkPreview";
import { MemberLink, MentionLink } from "./MemberLink";
import { MentionInput, activeMentions, type Mention } from "./MentionInput";

// Bold the @Name of people who were mentioned (plain text otherwise; nothing is rendered as HTML). A mention of someone
// taking part in the thread (`people`: the author and repliers) opens their profile card.
type Who = { id: string; display_name: string };
/** Text with @mentions turned into profile-card links (no HTML is rendered from the text). */
export function MentionText({ text, people = [], circle, tone = "text-[#2F6E8C]" }: { text: string; people?: Who[]; circle?: string; tone?: string }) {
  const parts = text.split(/(@[\p{L}\p{N}._-]+(?: [\p{Lu}][\p{L}\p{N}._-]*)?)/u);
  const find = (tag: string) => {
    const t = tag.slice(1).toLowerCase();
    return people.find((w) => w.display_name.toLowerCase() === t) ?? (t.includes(" ") ? undefined : people.find((w) => w.display_name.toLowerCase().split(" ")[0] === t));
  };
  return <>{parts.map((p, i) => {
    if (!p.startsWith("@")) return p;
    const who = find(p);
    if (who) return <MemberLink key={i} id={who.id} className={cn("font-semibold hover:underline", tone)}>{p}</MemberLink>;
    return circle ? <MentionLink key={i} circle={circle} tag={p} className={cn("font-semibold", tone)} /> : <span key={i} className={cn("font-semibold", tone)}>{p}</span>;
  })}</>;
}

export function Body({ text, people = [], circle }: { text: string; people?: Who[]; circle?: string }) {
  return <p className="whitespace-pre-line break-words text-base leading-relaxed"><MentionText text={text} people={people} circle={circle} /></p>;
}

function Reply({ supabase, r, people, circle, onRemoved, onError }: { supabase: SupabaseClient; r: CircleReply; people: Who[]; circle: string; onRemoved: () => void; onError: (m: string) => void }) {
  const remove = async () => {
    if (!window.confirm("Remove this reply?")) return;
    try { await communityApi.remove(supabase, r.id); onRemoved(); } catch (e) { onError((e as Error).message); }
  };
  return (
    <li className="flex items-start gap-2.5" data-testid="feed-reply">
      <MemberLink id={r.author.id} label={r.author.display_name} className="shrink-0 rounded-full"><Avatar name={r.author.display_name} url={r.author.avatar_url} size={28} /></MemberLink>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm"><MemberLink id={r.author.id} className="font-semibold hover:underline" testId="reply-author">{r.author.display_name}</MemberLink><IdentityChips roles={r.author.roles} tier={r.author.tier} max={1} /> <span className="text-[#2F4157]/55">· {when(r.created_at)}</span>
          {r.mine && <> · <button type="button" onClick={remove} className={cn("text-[#2F4157]/55 hover:text-[#B4383A] hover:underline", focusRing)}>Remove</button></>}</p>
        <Body text={r.body} people={people} circle={circle} />
        <ReactionBar supabase={supabase} kind="post" target={r.id} reactions={r.reactions ?? []} onError={onError} compact />
      </div>
    </li>
  );
}

export function ReplyComposer({ supabase, post, onSent }: { supabase: SupabaseClient; post: FeedPost; onSent: () => void }) {
  const [body, setBody] = useState("");
  const [picked, setPicked] = useState<Mention[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true); setError(null);
    try {
      await communityApi.post(supabase, { circle: post.circle.id, body, parent: post.id, mentions: activeMentions(body, picked) });
      play("message"); track("circle_posted", { reply: true });
      setBody(""); setPicked([]); onSent();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="flex items-end gap-2">
      <MentionInput supabase={supabase} circle={post.circle.id} value={body} onChange={setBody} picked={picked} onPick={setPicked} rows={1}
        placeholder={`Reply to ${post.author.display_name}`} label={`Reply to ${post.author.display_name}`} className="min-h-[44px] resize-none" testId="reply-input" />
      <button type="submit" disabled={busy || !body.trim()} className={cn(btnPrimary, "shrink-0 px-4 py-2 text-sm")}>{busy ? "…" : "Reply"}</button>
      {error && <p role="alert" className="text-sm text-[#B4383A]">{error}</p>}
    </form>
  );
}

// One discussion. In the feed it shows the two latest replies; "View thread" loads all of them.
export function PostCard({ supabase, post: initial, onChange, showCircle = true, footer }: {
  supabase: SupabaseClient; post: FeedPost; onChange: () => void; showCircle?: boolean; footer?: ReactNode;
}) {
  const [post, setPost] = useState(initial);
  const [thread, setThread] = useState<CircleReply[] | null>(null);
  const [replying, setReplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const a = ACCENTS[post.circle.color] ?? ACCENTS.teal;
  const count = thread ? thread.length : post.reply_count ?? post.replies?.length ?? 0;
  const shown = thread ?? post.replies ?? post.latest_replies ?? [];
  const people: Who[] = [post.author, ...shown.map((r) => r.author)];

  const loadThread = async () => {
    try { const t = await communityApi.thread(supabase, post.id); if (t) { setThread(t.replies ?? []); setPost({ ...post, ...t, reply_count: t.replies?.length ?? 0 }); } }
    catch (e) { setError((e as Error).message); }
  };
  const follow = async () => {
    try { const on = await communityApi.follow(supabase, post.id, !post.following); setPost({ ...post, following: on }); } catch (e) { setError((e as Error).message); }
  };
  const remove = async () => {
    if (!window.confirm("Remove this post and its replies?")) return;
    try { await communityApi.remove(supabase, post.id); onChange(); } catch (e) { setError((e as Error).message); }
  };

  return (
    <li data-testid="feed-post" className={cn(cardGloss, "space-y-3 p-5", post.is_prompt && cn("border-2", a.ring))}>
      {(showCircle || post.is_prompt) && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {post.is_prompt && <span className={cn("inline-flex items-center gap-1 font-semibold", a.text)}><Pin size={14} aria-hidden="true" /> From the IELS team</span>}
          {showCircle && <Link href={`/dashboard/circles/${post.circle.id}`} className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-semibold", a.soft, a.text, focusRing)}>{post.circle.name}</Link>}
          {showCircle && post.channel && <Link href={`/dashboard/circles/${post.circle.id}?channel=${post.channel.slug}`} className={cn("inline-flex items-center gap-0.5 text-[#2F4157]/60 hover:underline", focusRing)}><Hash size={13} aria-hidden="true" />{post.channel.slug}</Link>}
        </div>
      )}
      <div className="flex items-start gap-3">
        <MemberLink id={post.author.id} label={post.author.display_name} className="shrink-0 rounded-full"><Avatar name={post.author.display_name} url={post.author.avatar_url} size={40} /></MemberLink>
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-sm"><MemberLink id={post.author.id} className="font-semibold hover:underline" testId="post-author">{post.author.display_name}</MemberLink><IdentityChips roles={post.author.roles} tier={post.author.tier} /> <span className="text-[#2F4157]/55">· {when(post.created_at)}</span></p>
          <Body text={post.body} people={people} circle={post.circle.id} />
          {post.link_path && <LinkPreview supabase={supabase} path={post.link_path} />}
        </div>
        {post.mine ? (
          <button type="button" onClick={remove} className={cn("text-sm text-[#2F4157]/55 hover:text-[#B4383A]", focusRing)}>Remove</button>
        ) : <SafetyMenu supabase={supabase} person={post.author} context="circle" contextId={post.id} onBlocked={onChange} />}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pl-[52px]">
        <ReactionBar supabase={supabase} kind="post" target={post.id} reactions={post.reactions} onError={setError} />
        <button type="button" onClick={() => setReplying((r) => !r)} className={cn("inline-flex items-center gap-1.5 text-sm font-semibold text-[#577E90] hover:underline", focusRing)} data-testid="reply-toggle">
          <MessageSquare size={15} aria-hidden="true" />{count ? `${count} repl${count === 1 ? "y" : "ies"}` : "Reply"}
        </button>
        <button type="button" onClick={follow} aria-pressed={post.following} className={cn("inline-flex items-center gap-1.5 text-sm text-[#2F4157]/60 hover:text-[#2F4157]", focusRing)}>
          {post.following ? <><BellOff size={15} aria-hidden="true" /> Following</> : <><Bell size={15} aria-hidden="true" /> Follow</>}
        </button>
        {footer}
      </div>
      {(shown.length > 0 || replying) && (
        <div className="space-y-3 border-l-2 border-[#E3E7ED] pl-4 sm:ml-[52px]">
          {!thread && count > shown.length && <button type="button" onClick={loadThread} className={cn("text-sm font-semibold text-[#577E90] hover:underline", focusRing)}>View all {count} replies</button>}
          {shown.length > 0 && <ul className="space-y-3">{shown.map((r) => <Reply key={r.id} supabase={supabase} r={r} people={people} circle={post.circle.id} onError={setError} onRemoved={() => (thread ? loadThread() : onChange())} />)}</ul>}
          {replying && <ReplyComposer supabase={supabase} post={post} onSent={() => { setReplying(false); void loadThread(); }} />}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-[#B4383A]">{error}</p>}
    </li>
  );
}
