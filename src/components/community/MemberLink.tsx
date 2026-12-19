"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, MessageCircle, UserPlus, X } from "lucide-react";
import { Avatar } from "@/components/dashboard/Avatar";
import { btnPrimary, btnSecondary, focusRing } from "@/components/dashboard/ui";
import { createClient } from "@/lib/supabase/client";
import { communityApi, connectApi } from "@/lib/connect/api";
import { labels } from "@/lib/connect/options";
import { badgeIcon } from "./Identity";
import type { MemberPreview } from "@/lib/connect/types";
import { cn } from "@/lib/utils";
import { track } from "@/lib/analytics";

// One-click member previews (IA redesign 19 Dec 2026, docs/product/IA-REDESIGN-2026-12.md §7). Any name or avatar
// wrapped in <MemberLink> opens a card: a popover next to it on desktop, a bottom sheet on phones. Data comes from
// member_preview(), which applies the member's own privacy choices server-side: everyone with an Elco-Pass shows a
// basic community card; Passport details only when they opted into Discover or are connected to you.
// It is still a real link: Ctrl/Cmd-click, middle-click and no-JS open the full profile page.
const cache = new Map<string, { at: number; data: MemberPreview | null }>();
const TTL = 60_000;
export const profileHref = (id: string) => `/dashboard/connect/people/${id}`;

export function MemberLink({ id, children, className, label, testId }: { id: string; children: ReactNode; className?: string; label?: string; testId?: string }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLAnchorElement>(null);
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    setOpen(true);
    track("member_card_opened", { via: "name" });
  };
  return (
    <>
      <Link ref={anchor} href={profileHref(id)} onClick={onClick} aria-haspopup="dialog" aria-expanded={open} aria-label={label} data-testid={testId}
        className={cn("rounded-sm", focusRing, className)}>{children}</Link>
      {open && <MemberCard id={id} anchor={anchor} onClose={() => { setOpen(false); anchor.current?.focus({ preventScroll: true }); }} />}
    </>
  );
}

// An @mention: the post only stores the text, so the name is looked up when clicked, through community_mention_search
// (members of the space, or your connections; never blocked members). Unresolved names say so instead of guessing.
export function MentionLink({ circle, tag, className }: { circle: string; tag: string; className?: string }) {
  const [state, setState] = useState<{ id: string | null } | null>(null);
  const anchor = useRef<HTMLButtonElement>(null);
  const open = async () => {
    const name = tag.slice(1).toLowerCase();
    const list = await communityApi.mentionSearch(createClient(), circle, name).catch(() => []);
    const hit = list.find((p) => p.display_name.toLowerCase() === name) ?? (list.length === 1 && list[0].display_name.toLowerCase().startsWith(name) ? list[0] : null);
    setState({ id: hit?.id ?? null });
    track("member_card_opened", { via: "mention", matched: !!hit });
  };
  return (
    <>
      <button ref={anchor} type="button" onClick={open} aria-haspopup="dialog" aria-expanded={!!state} className={cn("rounded-sm hover:underline", focusRing, className)}>{tag}</button>
      {state && <MemberCard id={state.id} anchor={anchor} onClose={() => { setState(null); anchor.current?.focus({ preventScroll: true }); }} />}
    </>
  );
}

function MemberCard({ id, anchor, onClose }: { id: string | null; anchor: React.RefObject<HTMLElement | null>; onClose: () => void }) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<MemberPreview | null | undefined>(() => { if (!id) return null; const c = cache.get(id); return c && Date.now() - c.at < TTL ? c.data : undefined; });
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    if (data !== undefined || !id) return;
    let live = true;
    connectApi.preview(createClient(), id).then((d) => { cache.set(id, { at: Date.now(), data: d }); if (live) setData(d); })
      .catch(() => { if (live) setData(null); });
    return () => { live = false; };
  }, [id, data]);

  const place = useCallback(() => {
    const phone = window.innerWidth < 768;
    setSheet(phone);
    const a = anchor.current?.getBoundingClientRect();
    if (phone || !a) { setPos(null); return; }
    const w = 336, h = panel.current?.offsetHeight ?? 280, gap = 8;
    const left = Math.min(Math.max(12, a.left), window.innerWidth - w - 12);
    const below = a.bottom + gap + h < window.innerHeight;
    setPos({ left, top: below ? a.bottom + gap : Math.max(12, a.top - gap - h) });
  }, [anchor]);
  useLayoutEffect(() => { place(); }, [place, data]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const onDown = (e: PointerEvent) => { if (!panel.current?.contains(e.target as Node) && !anchor.current?.contains(e.target as Node)) onClose(); };
    const onScroll = () => { if (window.innerWidth >= 768) onClose(); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("resize", onClose);
    window.addEventListener("scroll", onScroll, true);
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>("a[href], button")?.focus({ preventScroll: true }));
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); window.removeEventListener("resize", onClose); window.removeEventListener("scroll", onScroll, true); };
  }, [onClose, anchor]);

  const p = data ?? null;
  const roles = p?.identity?.roles ?? [];
  const badges = p?.identity?.badges ?? [];
  const since = p?.member_since ? new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" }).format(new Date(p.member_since)) : null;
  const card = p?.card ?? null;
  const facts = card ? [card.role_status, card.origin_country ?? card.country].filter(Boolean).join(" · ") : "";

  const body = (
    <div ref={panel} role="dialog" aria-modal={sheet || undefined} aria-labelledby={titleId} data-testid="member-card"
      style={!sheet && pos ? { top: pos.top, left: pos.left } : undefined}
      className={cn("z-[80] bg-white font-sans text-[#2F4157]",
        sheet ? "fixed inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-[24px] px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-3 shadow-[0_-12px_40px_rgba(26,37,52,0.25)]"
              : cn("fixed w-[336px] rounded-[16px] border border-[#E3E7ED] p-4 shadow-[0_16px_40px_rgba(26,37,52,0.18)]", !pos && "invisible left-0 top-0"))}>
      {sheet && <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#D5DCE5]" aria-hidden="true" />}
      <button type="button" onClick={onClose} aria-label="Close" className={cn("absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-[#6B7A8F] hover:bg-[#F1F4F8]", focusRing)}><X size={16} aria-hidden="true" /></button>
      {data === undefined ? (
        <div className="flex items-center gap-3 py-2" aria-busy="true"><span className="h-14 w-14 animate-pulse rounded-full bg-[#EEF1F5]" /><span className="h-4 w-32 animate-pulse rounded bg-[#EEF1F5]" /><span id={titleId} className="sr-only">Loading profile</span></div>
      ) : !p ? (
        <div className="py-2 pr-8"><p id={titleId} className="font-semibold text-[#1A2534]">Profile not available</p><p className="text-sm text-[#2F4157]/70">{id ? "This member hasn't set up their Elco-Pass yet, or their profile isn't available to you." : "We couldn't match this name to a member of this space."}</p></div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-start gap-3 pr-8">
            <Avatar name={p.display_name} url={p.avatar_url} size={56} className="shrink-0 bg-[#304156] text-white" />
            <div className="min-w-0">
              <p id={titleId} className="line-clamp-2 font-heading text-[17px] font-bold leading-snug text-[#1A2534]">{p.display_name}{p.me && <span className="ml-1 text-sm font-normal text-[#6B7A8F]">(you)</span>}</p>
              {facts && <p className="truncate text-sm text-[#2F4157]/75">{facts}</p>}
              {since && <p className="flex items-center gap-1 text-xs text-[#6B7A8F]"><CalendarDays size={12} aria-hidden="true" /> Member since {since}{p.posts > 0 ? ` · ${p.posts} post${p.posts === 1 ? "" : "s"}` : ""}</p>}
            </div>
          </div>
          {(roles.length > 0 || badges.length > 0) && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Roles and badges">
              {roles.map((r) => <li key={r.code} className="rounded-full bg-[#2F4157] px-2 py-0.5 text-xs font-semibold text-white">{r.title}</li>)}
              {badges.slice(0, 4).map((b) => { const I = badgeIcon(b.icon); return <li key={b.code} title={b.description} className="inline-flex items-center gap-1 rounded-full bg-[#EEF3F6] px-2 py-0.5 text-xs font-semibold text-[#3E6475]"><I size={12} aria-hidden="true" />{b.title}</li>; })}
            </ul>
          )}
          {card?.bio && <p className="line-clamp-3 text-sm text-[#2F4157]/85">{card.bio}</p>}
          {card && (card.languages_spoken.length > 0 || card.topics.length > 0) && (
            <dl className="space-y-1 text-sm">
              {card.languages_spoken.length > 0 && <div className="flex gap-2"><dt className="w-16 shrink-0 text-[#6B7A8F]">Speaks</dt><dd className="min-w-0 truncate">{labels("language", card.languages_spoken).join(", ")}</dd></div>}
              {card.topics.length > 0 && <div className="flex gap-2"><dt className="w-16 shrink-0 text-[#6B7A8F]">Into</dt><dd className="min-w-0 truncate">{labels("topic", card.topics).join(", ")}</dd></div>}
            </dl>
          )}
          {!p.full && !p.me && <p className="rounded-lg bg-[#F6F8FA] px-3 py-2 text-xs text-[#4A5B70]">Their Elco-Pass details are private. Connect to see more.</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <Link href={profileHref(p.id)} onClick={onClose} className={cn(btnSecondary, "px-3 py-1.5 text-sm")} data-testid="member-card-profile">View profile</Link>
            {!p.me && p.relation === "connected" && <Link href={`/dashboard/connect/messages/${p.id}`} onClick={onClose} className={cn(btnPrimary, "px-3 py-1.5 text-sm")}><MessageCircle size={15} aria-hidden="true" /> Message</Link>}
            {!p.me && !p.relation && p.full && <Link href={profileHref(p.id)} onClick={onClose} className={cn(btnPrimary, "px-3 py-1.5 text-sm")}><UserPlus size={15} aria-hidden="true" /> Connect</Link>}
            {!p.me && p.relation === "request_sent" && <span className="self-center text-sm text-[#6B7A8F]">Request sent</span>}
            {!p.me && p.relation === "request_received" && <Link href="/dashboard/connect/requests" onClick={onClose} className={cn(btnPrimary, "px-3 py-1.5 text-sm")}>Answer request</Link>}
            {p.me && <Link href="/dashboard/connect/passport" onClick={onClose} className={cn(btnPrimary, "px-3 py-1.5 text-sm")}>Edit my Elco-Pass</Link>}
          </div>
        </div>
      )}
    </div>
  );
  return createPortal(<>{sheet && <div className="fixed inset-0 z-[79] bg-[#1A2534]/40" aria-hidden="true" onClick={onClose} />}{body}</>, document.body);
}
