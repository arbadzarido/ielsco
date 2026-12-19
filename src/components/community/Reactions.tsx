"use client";

import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SmilePlus } from "lucide-react";
import { communityApi } from "@/lib/connect/api";
import { REACTION_EMOJI, type Reaction } from "@/lib/connect/types";
import { play } from "@/lib/feedback/sound";
import { focusRing } from "@/components/dashboard/ui";
import { cn } from "@/lib/utils";

const NAMES: Record<string, string> = { "👍": "Thumbs up", "❤️": "Love", "😂": "Funny", "🎉": "Celebrate", "🙌": "Well done", "💡": "Insightful" };

// Six reactions only (checked again in toggle_reaction). The server returns the new counts, so nothing is guessed.
export function ReactionBar({ supabase, kind, target, reactions, onError, compact }: {
  supabase: SupabaseClient; kind: "post" | "chat"; target: string; reactions: Reaction[]; onError?: (m: string) => void; compact?: boolean;
}) {
  const [list, setList] = useState<Reaction[]>(reactions ?? []);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setList(reactions ?? []), [reactions]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const toggle = async (emoji: string) => {
    if (busy) return;
    setBusy(true); setOpen(false);
    try {
      const next = await communityApi.react(supabase, kind, target, emoji);
      if (next.some((r) => r.emoji === emoji && r.mine)) play("tap");
      setList(next);
    } catch (e) { onError?.((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div ref={box} className="relative flex flex-wrap items-center gap-1.5" data-testid="reaction-bar">
      {list.map((r) => (
        <button key={r.emoji} type="button" onClick={() => toggle(r.emoji)} aria-pressed={r.mine} disabled={busy}
          aria-label={`${NAMES[r.emoji] ?? r.emoji}: ${r.count}${r.mine ? ", you reacted" : ""}`}
          className={cn("inline-flex h-7 items-center gap-1 rounded-full border px-2 text-sm", focusRing,
            r.mine ? "border-[#577E90] bg-[#577E90]/10 font-semibold text-[#2F4157]" : "border-[#E3E7ED] bg-white text-[#2F4157]/80 hover:border-[#577E90]")}>
          <span aria-hidden="true">{r.emoji}</span>{r.count}
        </button>
      ))}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Add a reaction"
        className={cn("inline-flex h-7 items-center justify-center rounded-full px-1.5 text-[#2F4157]/55 hover:bg-[#F1F4F7] hover:text-[#2F4157]", focusRing, compact && "opacity-70")}>
        <SmilePlus size={16} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" aria-label="Reactions" className="absolute bottom-9 left-0 z-30 flex gap-1 rounded-full border border-[#E3E7ED] bg-white p-1 shadow-lg">
          {REACTION_EMOJI.map((e) => (
            <button key={e} type="button" role="menuitem" onClick={() => toggle(e)} aria-label={NAMES[e]}
              className={cn("flex h-9 w-9 items-center justify-center rounded-full text-lg hover:bg-[#F1F4F7]", focusRing)}>{e}</button>
          ))}
        </div>
      )}
    </div>
  );
}
