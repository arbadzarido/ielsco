"use client";

// Small, non-blocking confirmations of automatic tracking ("You've started: …", "You've submitted: …"). They come from
// os_notifications rows of kind 'tracked' (one per task and event, de-duplicated in the database), appear once at the
// top centre, never take focus, disappear after a few seconds and are then marked read. The full history stays in
// Notifications.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, X } from "lucide-react";
import { useOs } from "./OsProvider";
import { DATA_CHANGED } from "./data";

type Note = { id: number; title: string; entity_id: string; created_at: string };
const SHOW_MS = 5000;

export function TrackingToasts() {
  const { state } = useOs();
  return state.status === "ready" ? <Toasts /> : null;
}

function Toasts() {
  const { supabase } = useOs();
  const [shown, setShown] = useState<Note[]>([]);
  const seen = useRef(new Set<number>());

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 15 * 60_000).toISOString();
    const { data } = await supabase.from("os_notifications").select("id, title, entity_id, created_at").eq("kind", "tracked").is("read_at", null).gte("created_at", since).order("created_at").limit(5);
    const fresh = ((data ?? []) as Note[]).filter((n) => !seen.current.has(n.id));
    if (!fresh.length) return;
    fresh.forEach((n) => seen.current.add(n.id));
    setShown((s) => [...s, ...fresh].slice(-3));
    await supabase.from("os_notifications").update({ read_at: new Date().toISOString() }).in("id", fresh.map((n) => n.id));
    fresh.forEach((n) => setTimeout(() => setShown((s) => s.filter((x) => x.id !== n.id)), SHOW_MS));
  }, [supabase]);

  useEffect(() => {
    load();
    const t = setInterval(load, 20_000);
    // Right after the person's own action (a submit, an upload, a new record) the change event fires: check at once,
    // and once more shortly after, since the database writes the note in the same transaction.
    const on = () => { load(); setTimeout(load, 1500); };
    window.addEventListener(DATA_CHANGED, on);
    return () => { clearInterval(t); window.removeEventListener(DATA_CHANGED, on); };
  }, [load]);

  if (!shown.length) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-3" aria-live="polite" data-testid="os-tracking-toasts">
      {shown.map((n) => (
        <div key={n.id} role="status" className="pointer-events-auto flex max-w-md items-center gap-2 rounded-full border border-[#CFE7DD] bg-white px-4 py-2 text-sm text-[#1F2D3D] shadow-lg">
          <CheckCircle2 size={16} className="shrink-0 text-[#22683A]" aria-hidden="true" />
          <Link href={`/os/tasks/${n.entity_id}`} className="min-w-0 truncate hover:underline">{n.title}</Link>
          <button type="button" aria-label="Dismiss" className="shrink-0 rounded-full p-0.5 text-[#66768A] hover:bg-[#F1F3F6]" onClick={() => setShown((s) => s.filter((x) => x.id !== n.id))}><X size={14} aria-hidden="true" /></button>
        </div>
      ))}
    </div>
  );
}
