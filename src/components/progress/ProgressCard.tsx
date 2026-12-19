"use client";

// The member's progress on the dashboard home: level and XP, practice streak, achievements, and a short celebration
// with Elco when something new was earned. Everything is computed in Postgres from real activity
// (supabase/migrations/20270112000000_progress_xp_streaks.sql): this card only reads progress_summary() and marks
// achievements as seen. There is no way to add XP from the browser.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Award, Calendar, Flame, GraduationCap, Mic, Rocket, Sparkles, Star, Target, Users, Volume2, VolumeX, X } from "lucide-react";
import ElcoActor from "@/components/brand/ElcoActorLazy";
import { cardGloss, focusRing } from "@/components/dashboard/ui";
import { cn } from "@/lib/utils";
import { play } from "@/lib/feedback/sound";
import { setSoundEnabled, useFeedbackPrefs } from "@/lib/feedback/preferences";

type Achievement = { code: string; title: string; description: string; icon: string; earned_at: string | null; seen: boolean };
type Summary = {
  xp: number; level: number; level_floor: number; next_level_at: number; streak_current: number; streak_best: number;
  last_active_on: string | null; active_days: number; achievements: Achievement[]; recent: { kind: string; xp: number; at: string }[];
};

const ICONS: Record<string, typeof Award> = { sparkles: Sparkles, mic: Mic, users: Users, target: Target, "graduation-cap": GraduationCap, calendar: Calendar, rocket: Rocket, flame: Flame, star: Star, award: Award };
const KIND: Record<string, string> = {
  circle_checkin: "Circle check-in", circle_post: "Circle post", connection: "New connection", goal_task: "Goal task done",
  class_attended: "Class attended", event_attended: "Event attended", stepup_task: "Step Up task", stepup_session: "Step Up session",
};
export const XP_RULES = [
  ["Check in to an IELS Circle session", 20], ["Attend an IELScourse class", 30], ["Attend an IELSco event", 30],
  ["Submit a Step Up task", 25], ["Attend a Step Up session", 30], ["Make a connection (up to 5 a day)", 10],
  ["Complete a goal task (up to 5 a day)", 10], ["Post in a Circle (up to 3 a day)", 5],
] as const;

export function ProgressCard({ supabase }: { supabase: SupabaseClient }) {
  const [s, setS] = useState<Summary | null>(null);
  const [failed, setFailed] = useState(false);
  const [celebrate, setCelebrate] = useState<Achievement[]>([]);
  const prefs = useFeedbackPrefs();

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("progress_summary");
    if (error || !data) { setFailed(true); return; }
    const sum = data as Summary;
    setS(sum);
    setCelebrate(sum.achievements.filter((a) => a.earned_at && !a.seen));
  }, [supabase]);
  useEffect(() => { void load(); }, [load]);

  if (failed) return null;
  if (!s) return <div className={cn(cardGloss, "h-48 animate-pulse")} aria-hidden="true" />;

  const span = Math.max(1, s.next_level_at - s.level_floor);
  const pct = Math.min(100, Math.round(((s.xp - s.level_floor) / span) * 100));
  const earned = s.achievements.filter((a) => a.earned_at);

  return (
    <section aria-labelledby="progress-heading" className={cn(cardGloss, "p-6 md:p-8")} data-testid="progress-card">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="progress-heading" className="text-2xl font-bold">Your progress</h2>
          <p className="mt-1 text-base text-[#2F4157]/65">Earned by showing up: Circle, classes, events, Step Up and your goals.</p>
        </div>
        <Link href="/dashboard/settings#feedback" className={cn("text-sm font-semibold text-[#577E90] hover:underline", focusRing)}>Sound & motion</Link>
      </div>

      <div className="mt-6 grid gap-5 md:grid-cols-3">
        <div className="rounded-2xl bg-[#F6F8FB] p-5" data-testid="progress-level">
          <p className="flex items-center gap-2 text-sm font-semibold text-[#577E90]"><Star size={16} aria-hidden="true" /> Level {s.level}</p>
          <p className="mt-1 text-3xl font-bold">{s.xp.toLocaleString("en-US")} XP</p>
          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-[#E3E7ED]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`Progress to level ${s.level + 1}`}>
            <div className="h-full rounded-full bg-[#2F4157] transition-[width] duration-700" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-sm text-[#2F4157]/60">{(s.next_level_at - s.xp).toLocaleString("en-US")} XP to level {s.level + 1}</p>
        </div>
        <div className="rounded-2xl bg-[#FFF6EC] p-5" data-testid="progress-streak">
          <p className="flex items-center gap-2 text-sm font-semibold text-[#B4631A]"><Flame size={16} aria-hidden="true" /> Practice streak</p>
          <p className="mt-1 text-3xl font-bold">{s.streak_current} day{s.streak_current === 1 ? "" : "s"}</p>
          <p className="mt-2 text-sm text-[#2F4157]/60">Best: {s.streak_best} · {s.active_days} active day{s.active_days === 1 ? "" : "s"} in total</p>
          <p className="mt-1 text-sm text-[#2F4157]/60">{s.streak_current > 0 ? "Do one thing today to keep it going." : "Join a Circle session or finish a goal task to start one."}</p>
        </div>
        <div className="rounded-2xl bg-[#F3F1FB] p-5" data-testid="progress-achievements">
          <p className="flex items-center gap-2 text-sm font-semibold text-[#5B4BA8]"><Award size={16} aria-hidden="true" /> Achievements</p>
          <p className="mt-1 text-3xl font-bold">{earned.length} <span className="text-lg font-semibold text-[#2F4157]/50">of {s.achievements.length}</span></p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {s.achievements.map((a) => {
              const Icon = ICONS[a.icon] ?? Award;
              return (
                <li key={a.code} title={`${a.title}: ${a.description}`}>
                  <span className={cn("flex h-9 w-9 items-center justify-center rounded-full", a.earned_at ? "bg-[#5B4BA8] text-white" : "bg-white text-[#2F4157]/25")}>
                    <Icon size={16} aria-hidden="true" /><span className="sr-only">{a.title}{a.earned_at ? " (earned)" : " (not yet)"}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {s.recent.length > 0 && (
        <details className="mt-5">
          <summary className="cursor-pointer text-base font-semibold text-[#2F4157]">Recent XP and how to earn it</summary>
          <div className="mt-3 grid gap-5 md:grid-cols-2">
            <ul className="space-y-1.5 text-base">{s.recent.map((r, i) => <li key={i} className="flex justify-between gap-3"><span>{KIND[r.kind] ?? r.kind}</span><span className="font-semibold">+{r.xp}</span></li>)}</ul>
            <XpRules />
          </div>
        </details>
      )}
      {s.recent.length === 0 && <div className="mt-5"><XpRules /></div>}

      {celebrate.length > 0 && (
        <Celebration items={celebrate} sound={prefs.sound} reduced={prefs.reduced}
          onClose={async () => { const codes = celebrate.map((a) => a.code); setCelebrate([]); await supabase.rpc("progress_mark_seen", { p_codes: codes }); }} />
      )}
    </section>
  );
}

function XpRules() {
  return (
    <ul className="space-y-1.5 text-base text-[#2F4157]/75">
      {XP_RULES.map(([t, x]) => <li key={t} className="flex justify-between gap-3"><span>{t}</span><span className="font-semibold text-[#2F4157]">{x} XP</span></li>)}
    </ul>
  );
}

function Celebration({ items, sound, reduced, onClose }: { items: Achievement[]; sound: boolean; reduced: boolean; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const first = items[0];
  const Icon = ICONS[first.icon] ?? Award;
  useEffect(() => {
    closeRef.current?.focus();
    play(first.code.startsWith("level") ? "level" : first.code.startsWith("streak") ? "streak" : "achievement");
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [first.code, onClose]);
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-[#1A2534]/40 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="celebrate-title" data-testid="progress-celebration">
      <div className={cn("relative w-full max-w-md rounded-3xl bg-white p-6 text-center shadow-2xl", !reduced && "motion-pop")}>
        <button ref={closeRef} type="button" onClick={onClose} className={cn("absolute right-4 top-4 rounded-full p-2 text-[#2F4157]/60 hover:bg-[#F1F4F8]", focusRing)} aria-label="Close"><X size={18} /></button>
        <div className="mx-auto flex h-40 items-end justify-center">
          <ElcoActor pose="trophy" act={reduced ? null : "celebrate"} actKey={first.code} alt="Elco celebrating" style={{ height: 150 }} />
        </div>
        <p className="mt-3 flex items-center justify-center gap-2 text-sm font-semibold text-[#5B4BA8]"><Icon size={16} aria-hidden="true" /> New achievement{items.length > 1 ? ` · ${items.length} earned` : ""}</p>
        <h3 id="celebrate-title" className="mt-1 text-2xl font-bold">{first.title}</h3>
        <p className="mt-1 text-base text-[#2F4157]/70">{first.description}</p>
        {items.length > 1 && <p className="mt-2 text-sm text-[#2F4157]/60">Also: {items.slice(1).map((a) => a.title).join(", ")}</p>}
        <div className="mt-5 flex items-center justify-center gap-3">
          <button type="button" onClick={onClose} className="rounded-full bg-[#2F4157] px-5 py-2.5 font-semibold text-white">Nice!</button>
          <button type="button" onClick={() => { setSoundEnabled(!sound); if (!sound) play("tap", true); }} className={cn("rounded-full border border-[#E3E7ED] p-2.5 text-[#2F4157]", focusRing)} aria-label={sound ? "Turn sound off" : "Turn sound on"} aria-pressed={sound}>
            {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
        </div>
      </div>
    </div>
  );
}
