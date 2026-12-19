"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Avatar } from "@/components/dashboard/Avatar";
import { communityApi } from "@/lib/connect/api";
import { inputClass } from "@/components/dashboard/ui";
import { cn } from "@/lib/utils";

export type Mention = { id: string; display_name: string };

/** People still mentioned in the text: a mention counts only while "@Name" is still in the body. */
export const activeMentions = (body: string, picked: Mention[]) =>
  [...new Map(picked.filter((m) => body.includes(`@${m.display_name}`)).map((m) => [m.id, m])).values()].slice(0, 5).map((m) => m.id);

// Textarea with @mention autocomplete. Suggestions come from community_mention_search (Circle members and your
// connections only, never across a block). Arrow keys + Enter/Tab pick; Escape closes.
export function MentionInput({ supabase, circle, value, onChange, picked, onPick, placeholder, rows = 3, maxLength = 2000, onSubmitKey, label, className, testId }: {
  supabase: SupabaseClient; circle: string | null; value: string; onChange: (v: string) => void; picked: Mention[]; onPick: (m: Mention[]) => void;
  placeholder: string; rows?: number; maxLength?: number; onSubmitKey?: () => void; label: string; className?: string; testId?: string;
}) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [query, setQuery] = useState<{ q: string; start: number } | null>(null);
  const [options, setOptions] = useState<{ id: string; display_name: string; avatar_url: string | null }[]>([]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!query || !circle) { setOptions([]); return; }
    let live = true;
    const t = setTimeout(() => {
      communityApi.mentionSearch(supabase, circle, query.q).then((r) => { if (live) { setOptions(r); setActive(0); } }).catch(() => live && setOptions([]));
    }, 150);
    return () => { live = false; clearTimeout(t); };
  }, [query, circle, supabase]);

  const detect = (text: string, caret: number) => {
    const before = text.slice(0, caret);
    const m = /(^|\s)@([\p{L}\p{N}._-]{0,30})$/u.exec(before);
    setQuery(m ? { q: m[2], start: caret - m[2].length - 1 } : null);
  };
  const choose = (o: { id: string; display_name: string }) => {
    if (!query) return;
    const caret = ref.current?.selectionStart ?? value.length;
    const next = `${value.slice(0, query.start)}@${o.display_name} ${value.slice(caret)}`;
    onChange(next);
    onPick([...picked.filter((p) => p.id !== o.id), { id: o.id, display_name: o.display_name }]);
    setQuery(null); setOptions([]);
    requestAnimationFrame(() => { const pos = query.start + o.display_name.length + 2; ref.current?.focus(); ref.current?.setSelectionRange(pos, pos); });
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (options.length && query) {
      if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % options.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + options.length) % options.length); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); choose(options[active]); return; }
      if (e.key === "Escape") { setQuery(null); return; }
    }
    if (onSubmitKey && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onSubmitKey(); }
  };

  const listId = `${id}-mentions`;
  return (
    <div className="relative flex-1">
      <label htmlFor={id} className="sr-only">{label}</label>
      <textarea id={id} ref={ref} rows={rows} maxLength={maxLength} value={value} placeholder={placeholder} data-testid={testId}
        role="combobox" aria-expanded={options.length > 0 && !!query} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={options.length && query ? `${listId}-${active}` : undefined}
        onChange={(e) => { onChange(e.target.value); detect(e.target.value, e.target.selectionStart); }}
        onKeyDown={onKey} onBlur={() => setTimeout(() => setQuery(null), 150)}
        className={cn(inputClass, className)} />
      {query && options.length > 0 && (
        <ul id={listId} role="listbox" aria-label="Mention someone" className="absolute bottom-full left-0 z-30 mb-1 max-h-64 w-72 overflow-y-auto rounded-xl border border-[#E3E7ED] bg-white p-1 shadow-lg">
          {options.map((o, i) => (
            <li key={o.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); choose(o); }}
              className={cn("flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm", i === active ? "bg-[#F1F4F7]" : "hover:bg-[#F7F9FB]")}>
              <Avatar name={o.display_name} url={o.avatar_url} size={24} />{o.display_name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
