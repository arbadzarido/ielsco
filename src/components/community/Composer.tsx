"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Link2, X } from "lucide-react";
import { btnPrimary, focusRing, inputClass } from "@/components/dashboard/ui";
import { communityApi } from "@/lib/connect/api";
import type { Circle, CircleChannel } from "@/lib/connect/types";
import { play } from "@/lib/feedback/sound";
import { track } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { MentionInput, activeMentions, type Mention } from "./MentionInput";
import { toIelscoPath } from "@/lib/community/links";

// New discussion. With `circles` the member picks the Circle and channel (feed); with a fixed circle/channel it posts
// there (Circle page). Posting in an open Circle joins it; the database checks the Passport, rate limit and link.
export function Composer({ supabase, circles, circle: fixedCircle, channel: fixedChannel, channels: fixedChannels, initial = "", initialCircle, initialChannelSlug, initialLink, canPin, onPosted, autoJoinNote }: {
  supabase: SupabaseClient; circles?: Circle[]; circle?: string; channel?: string | null; channels?: CircleChannel[]; initial?: string; canPin?: boolean;
  /** Deep-link presets (feed only): which Circle and channel to start in, and an IELSco link to attach. */
  initialCircle?: string; initialChannelSlug?: string; initialLink?: string;
  onPosted: () => void; autoJoinNote?: boolean;
}) {
  const [circle, setCircle] = useState(fixedCircle ?? (initialCircle && circles?.some((c) => c.id === initialCircle) ? initialCircle : circles?.[0]?.id) ?? "");
  const [channels, setChannels] = useState<CircleChannel[]>(fixedChannels ?? []);
  const [channel, setChannel] = useState<string | null>(fixedChannel ?? null);
  const [body, setBody] = useState(initial);
  const [picked, setPicked] = useState<Mention[]>([]);
  const [link, setLink] = useState(initialLink ?? "");
  const [showLink, setShowLink] = useState(!!initialLink);
  const [pin, setPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (fixedChannel !== undefined) setChannel(fixedChannel); }, [fixedChannel]);
  useEffect(() => {
    if (fixedChannels || !circle) return;
    let live = true;
    communityApi.channels(supabase, circle).then((c) => {
      if (!live) return;
      setChannels(c);
      setChannel((c.find((x) => x.slug === initialChannelSlug && circle === initialCircle) ?? c[0])?.id ?? null);
    }).catch(() => live && setChannels([]));
    return () => { live = false; };
  }, [supabase, circle, fixedChannels, initialChannelSlug, initialCircle]);

  const linkPath = toIelscoPath(link);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim() || !circle || busy) return;
    if (link.trim() && !linkPath) { setError("Paste a link to an IELSco opportunity, programme, event or story, for example ielsco.com/opportunities/…"); return; }
    setBusy(true); setError(null);
    try {
      await communityApi.post(supabase, { circle, body, channel, mentions: activeMentions(body, picked), link: linkPath, pin });
      play("message"); track("circle_posted", { reply: false, prompt: pin, circle, link: !!linkPath });
      setBody(""); setPicked([]); setLink(""); setShowLink(false); setPin(false);
      onPosted();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-3" data-testid="community-composer">
      {circles && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm font-semibold">Circle
            <select value={circle} onChange={(e) => setCircle(e.target.value)} className={cn(inputClass, "mt-1")} data-testid="composer-circle">
              {circles.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold">Channel
            <select value={channel ?? ""} onChange={(e) => setChannel(e.target.value || null)} className={cn(inputClass, "mt-1")} data-testid="composer-channel">
              {channels.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}
            </select>
          </label>
        </div>
      )}
      <MentionInput supabase={supabase} circle={circle || null} value={body} onChange={setBody} picked={picked} onPick={setPicked} rows={3}
        placeholder="Share a question, tip, win or opportunity. Type @ to mention someone." label="Write a post" testId="composer-body" />
      {showLink && (
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="composer-link">IELSco link</label>
          <input id="composer-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="ielsco.com/opportunities/…" className={inputClass} data-testid="composer-link" />
          <button type="button" onClick={() => { setShowLink(false); setLink(""); }} aria-label="Remove link" className={cn("rounded-full p-2 text-[#2F4157]/60 hover:bg-[#F1F4F7]", focusRing)}><X size={18} /></button>
        </div>
      )}
      {canPin && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} /> Post as an announcement from the IELS team (pinned)</label>}
      {autoJoinNote && <p className="text-sm text-[#2F4157]/60">Posting here joins this Circle. You can leave anytime.</p>}
      {error && <p role="alert" className="text-sm text-[#B4383A]">{error} {/Passport/.test(error) && <Link href="/dashboard/connect/passport" className="font-semibold underline">Open Passport</Link>}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!showLink ? (
          <button type="button" onClick={() => setShowLink(true)} className={cn("inline-flex items-center gap-1.5 text-sm font-semibold text-[#577E90] hover:underline", focusRing)}>
            <Link2 size={16} aria-hidden="true" /> Attach an IELSco opportunity or programme
          </button>
        ) : <span className="text-sm text-[#2F4157]/55">Links point to the original page, so details stay up to date.</span>}
        <button type="submit" disabled={busy || !body.trim() || !circle} className={btnPrimary} data-testid="composer-submit">{busy ? "Posting…" : "Post"}</button>
      </div>
    </form>
  );
}
