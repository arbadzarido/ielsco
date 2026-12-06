"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarCheck, CheckCircle2, Circle, Clock, ExternalLink, FileText, MessageCircle, Video } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLocalFormat } from "@/components/time/TimeZoneProvider";
import { RECRUITMENT, ROLE_TITLES, STATUS_COPY, VIDEO_SECTIONS } from "@/data/careers/recruitment";
import { cn } from "@/lib/utils";

// The shortlisted applicant's recruitment journey (Associate recruitment 2027, phase 2), shown in the Elco-Pass
// dashboard. Reads only public.my_recruitment_journey() (their own record: no evaluations, notes or other
// applicants) and saves availability through public.set_my_interview_availability().
type Slot = { id: string; starts_at: string; duration_minutes: number; timezone: string; kind: string; role_label: string | null };
export type Journey = {
  application_id: string; status: string; stage: string | null; division: { id: string; name: string } | null; role?: string | null;
  video?: { case: string; closes_at: string | null; open: boolean; submitted_at: string | null; url: string | null } | null;
  phase1_status: string; whatsapp_status: string;
  availability: { opens_at: string; closes_at: string; open: boolean; submitted_at: string | null; note: string | null; no_slot_works: boolean };
  slots: Slot[]; votes: string[];
  interview: { starts_at: string; duration_minutes: number; timezone: string; kind: string; meeting_url: string | null; status: string } | null;
  interview_status: string; alt_arrangement: string | null;
  checklist: { account: boolean; profile: boolean; onboarding: boolean; directory_public: boolean; connect_public: boolean; connections: number };
};

const DIVISION_LABEL: Record<string, string> = { Business: "Business (Partnerships)" };
const card = "rounded-[24px] border border-[#E6E9EE] bg-white p-5 sm:p-7";
const h2 = "text-[18px] font-bold text-[#1A2534]";
const sub = "mt-1 text-[14px] leading-relaxed text-[#2F4157]/75";

export function RecruitmentJourney({ compact = false }: { compact?: boolean }) {
  const supabase = useMemo(() => createClient(), []);
  const fmt = useLocalFormat();
  const [j, setJ] = useState<Journey | null | undefined>(undefined);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("my_recruitment_journey");
    if (error) { setErr(error.message.includes("my_recruitment_journey") ? null : error.message); setJ(null); return; }
    setJ((data as Journey | null) ?? null);
  }, [supabase]);
  useEffect(() => { void load(); }, [load]);

  if (j === undefined || !j) return err ? <p className="text-[14px] text-[#A23B3D]">{err}</p> : null;
  const shortlisted = j.stage === "interview" || j.stage === "final_evaluation" || j.stage === "accepted";
  const copy = STATUS_COPY[j.status] ?? STATUS_COPY.submitted;
  const divName = j.division ? DIVISION_LABEL[j.division.name] ?? j.division.name : null;

  return (
    <section className="space-y-4" aria-labelledby="recruitment-h" data-testid="recruitment-journey">
      <div className="overflow-hidden rounded-[24px] bg-[#2F4157] p-6 text-white sm:p-8">
        <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-[#F9E15B]">{RECRUITMENT.cohortName}</p>
        <h2 id="recruitment-h" className="mt-2 text-[24px] font-bold leading-tight sm:text-[30px]">{shortlisted ? "You're shortlisted" : copy.label}</h2>
        <p className="mt-2 max-w-[620px] text-[15px] leading-relaxed text-white/80">{shortlisted && divName ? <>Division: <strong className="text-white" data-testid="recruitment-division">{divName}</strong>{j.role && ROLE_TITLES[j.role] ? <> · Role: <strong className="text-white" data-testid="recruitment-role">{ROLE_TITLES[j.role]}</strong></> : null}. {copy.text}</> : copy.text}</p>
        {shortlisted && (
          <div className="mt-4 flex flex-wrap gap-2 text-[13px] font-semibold">
            <a href={RECRUITMENT.applicantGuideUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[#2F4157]"><FileText size={14} aria-hidden="true" />Recruitment guide (PDF)</a>
            <a href={RECRUITMENT.whatsappGroupUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5"><MessageCircle size={14} aria-hidden="true" />Official WhatsApp group</a>
          </div>
        )}
      </div>

      {shortlisted && (
        <>
          <Phase1 />
          {j.video ? <VideoInterview v={j.video} fmt={fmt} supabase={supabase} onSaved={load} /> : <Availability j={j} fmt={fmt} supabase={supabase} onSaved={load} />}
          {!compact && <Checklist c={j.checklist} />}
          {!compact && <Timeline />}
        </>
      )}
    </section>
  );
}

function Phase1() {
  const past = Date.now() > Date.parse(RECRUITMENT.phase1.startsAt) + 3 * 3600_000;
  return (
    <div className={card} data-testid="recruitment-phase1">
      <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#577E90]">Phase 1</p>
      <h3 className={h2}>{RECRUITMENT.phase1.title}</h3>
      <p className="mt-1 text-[15px] font-semibold text-[#1A2534]">{RECRUITMENT.phase1.label} · {RECRUITMENT.phase1.host}</p>
      <p className={sub}>{past ? "This session has taken place. If you missed it, that's fine: it isn't an interview and doesn't affect your application." : <>Not an interview: an introduction to IELSco and Elco AI, our vision, divisions, culture and what being an Associate means, with time to meet other candidates. {RECRUITMENT.phase1.where}</>}</p>
      {!past && <p className={sub}>Come with a basic understanding of IELSco, Elco AI and your division, a short introduction, what you&apos;d like to contribute and a few questions. Can&apos;t attend? It won&apos;t disqualify you.</p>}
    </div>
  );
}

type Fmt = ReturnType<typeof useLocalFormat>;
function Availability({ j, fmt, supabase, onSaved }: { j: Journey; fmt: Fmt; supabase: ReturnType<typeof createClient>; onSaved: () => void }) {
  const [picked, setPicked] = useState<Set<string>>(new Set(j.votes));
  const [note, setNote] = useState(j.availability.note ?? "");
  const [none, setNone] = useState(j.availability.no_slot_works);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { setPicked(new Set(j.votes)); setNote(j.availability.note ?? ""); setNone(j.availability.no_slot_works); }, [j]);

  if (j.interview) {
    const i = j.interview;
    return (
      <div className={cn(card, "border-[#BFDCCB] bg-[#F3FAF6]")} data-testid="recruitment-interview">
        <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#2D7A58]">Phase 2 · Your interview</p>
        <h3 className={h2}><CalendarCheck size={18} className="mr-1.5 inline text-[#2D7A58]" aria-hidden="true" />{fmt.dateTime(i.starts_at)}</h3>
        <p className={sub}>{i.kind === "group" ? "Group interview" : i.kind === "video" ? "Video interview" : "Individual interview"} with your division manager, about {i.duration_minutes} minutes.{i.status === "completed" ? " Completed: thank you!" : ""}</p>
        {i.meeting_url && i.status !== "completed" && <a href={i.meeting_url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#2F4157] px-4 py-2 text-[14px] font-semibold text-white"><Video size={15} aria-hidden="true" />Join the interview<ExternalLink size={13} aria-hidden="true" /></a>}
        {!i.meeting_url && i.status !== "completed" && <p className={sub}>The meeting link will appear here and in your email before the interview.</p>}
        <p className={sub}>Please be on time, use a stable connection and keep your camera on. We&apos;re recruiting Associates, not senior professionals: it&apos;s a conversation about your motivation, your division and how you work with others.</p>
      </div>
    );
  }

  const closes = j.availability.closes_at;
  const save = async () => {
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc("set_my_interview_availability", { p_slots: [...picked], p_note: note, p_none: none && picked.size === 0 });
    setBusy(false);
    if (error) setMsg({ ok: false, text: error.message.includes("availability_closed") ? "The deadline has passed, so this can't be changed any more. Email careers@ielsco.com if something changed." : "Couldn't save. Please try again." });
    else { setMsg({ ok: true, text: "Saved. You can change it until the deadline." }); onSaved(); }
  };
  const byDay = new Map<string, Slot[]>();
  for (const s of j.slots) { const k = fmt.date(s.starts_at); byDay.set(k, [...(byDay.get(k) ?? []), s]); }

  return (
    <div className={card} data-testid="recruitment-availability">
      <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#577E90]">Phase 2 · {RECRUITMENT.interviewsLabel}</p>
      <h3 className={h2}>Interview availability</h3>
      <p className={sub}>Tick <strong>every</strong> slot you can attend. We pick the slots that suit the most candidates and your manager, then confirm your time here and by email. Deadline: {fmt.dateTime(closes)}.</p>
      {j.interview_status === "proposed" && <p className="mt-3 rounded-[12px] bg-[#F5F7FA] px-3 py-2 text-[14px] text-[#2F4157]">Your interview time is being confirmed. It will appear here once it&apos;s published.</p>}
      {j.alt_arrangement && <p className="mt-3 rounded-[12px] bg-[#FFF8E6] px-3 py-2 text-[14px] text-[#5C4A12]" data-testid="recruitment-alt">Alternative arrangement: {j.alt_arrangement}</p>}
      {!j.slots.length ? (
        <p className="mt-4 flex items-center gap-2 rounded-[14px] bg-[#F7F8FA] px-4 py-3 text-[14px] text-[#2F4157]/80" data-testid="recruitment-no-slots"><Clock size={16} aria-hidden="true" />Your division&apos;s interview times aren&apos;t published yet. We&apos;ll email you as soon as they open (you can choose until {RECRUITMENT.availabilityDeadlineLabel}).</p>
      ) : (
        <div className="mt-4 space-y-3">
          {[...byDay.entries()].map(([day, list]) => (
            <fieldset key={day} disabled={!j.availability.open}>
              <legend className="mb-1.5 text-[13px] font-semibold text-[#577E90]">{day}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {list.map((s) => {
                  const on = picked.has(s.id);
                  return (
                    <label key={s.id} className={cn("flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[14px] border px-3.5 py-2 text-[14px]", on ? "border-[#2F4157] bg-[#F1F4F8]" : "border-[#E6E9EE]")}>
                      <input type="checkbox" className="h-4 w-4 accent-[#2F4157]" checked={on} data-testid="recruitment-slot"
                        onChange={() => { const n = new Set(picked); if (on) n.delete(s.id); else { n.add(s.id); setNone(false); } setPicked(n); }} />
                      <span className="text-[#1A2534]">{fmt.dateTime(s.starts_at).replace(`${day}, `, "")}<span className="block text-[12px] text-[#2F4157]/60">{s.duration_minutes} min · {s.kind === "group" ? "group" : s.kind}{s.role_label ? ` · ${s.role_label}` : ""}</span></span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <label className="flex items-center gap-2 text-[14px] text-[#1A2534]">
            <input type="checkbox" className="h-4 w-4 accent-[#2F4157]" checked={none} disabled={!j.availability.open} onChange={(e) => { setNone(e.target.checked); if (e.target.checked) setPicked(new Set()); }} data-testid="recruitment-none" />
            None of these times work for me (we&apos;ll arrange an individual or video interview)
          </label>
          <label className="block text-[13px] font-semibold text-[#2F4157]">Anything we should know? (optional)
            <textarea className="mt-1 w-full rounded-[12px] border border-[#D5DBE3] px-3 py-2 text-[14px] font-normal" rows={2} maxLength={500} value={note} disabled={!j.availability.open} onChange={(e) => setNote(e.target.value)} data-testid="recruitment-note" />
          </label>
          {j.availability.open ? (
            <button type="button" onClick={save} disabled={busy || (!picked.size && !none)} className="inline-flex min-h-11 items-center rounded-full bg-[#2F4157] px-5 text-[14px] font-semibold text-white disabled:opacity-50" data-testid="recruitment-save">{busy ? "Saving…" : j.availability.submitted_at ? "Update my availability" : "Submit my availability"}</button>
          ) : <p className="text-[14px] text-[#2F4157]/70">Availability is closed.</p>}
          {j.availability.submitted_at && <p className="text-[13px] text-[#2F4157]/60">Last saved {fmt.dateTime(j.availability.submitted_at)}.</p>}
          {msg && <p role="status" className={cn("text-[14px]", msg.ok ? "text-[#2D7A58]" : "text-[#A23B3D]")}>{msg.text}</p>}
        </div>
      )}
    </div>
  );
}

function Checklist({ c }: { c: Journey["checklist"] }) {
  const items: [boolean, string, string, string][] = [
    [c.account, "Activate your IELSco account", "You're signed in with the email you applied with.", "/dashboard/settings"],
    [c.profile, "Complete your profile", "Add your name, where you live and a short bio.", "/dashboard/profile"],
    [c.onboarding, "Finish Elco-Pass setup", "Set your goals so your Elco-Pass is complete.", "/dashboard/onboarding"],
    [c.directory_public || c.connect_public, "Make your Elco-Pass public", "Turn on the public profile (People) or Connect visibility. Only what you choose is shown.", "/dashboard/connect/passport"],
    [c.connections > 0, "Connect with others", "Connect with other applicants and members.", "/dashboard/connect"],
  ];
  const done = items.filter((i) => i[0]).length;
  return (
    <div className={card} data-testid="recruitment-checklist">
      <div className="flex items-center justify-between gap-3"><h3 className={h2}>Onboarding checklist</h3><span className="text-[13px] font-semibold text-[#577E90]">{done} of {items.length}</span></div>
      <p className={sub}>Part of joining is getting to know our ecosystem. Your application, CV and contact details are never shown to others.</p>
      <ul className="mt-3 space-y-2">
        {items.map(([ok, t, d, href]) => (
          <li key={t}>
            <Link href={href} className="flex items-start gap-3 rounded-[14px] border border-[#E6E9EE] px-3.5 py-2.5 hover:border-[#C9D1DB]">
              {ok ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-[#2D7A58]" aria-label="Done" /> : <Circle size={18} className="mt-0.5 shrink-0 text-[#9AA6B4]" aria-label="To do" />}
              <span><span className="block text-[14px] font-semibold text-[#1A2534]">{t}</span><span className="block text-[13px] text-[#2F4157]/65">{d}</span></span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Timeline() {
  return (
    <div className={card} data-testid="recruitment-timeline-dash">
      <h3 className={h2}>Timeline</h3>
      <ol className="relative mt-4 space-y-4 border-l border-[#E6E9EE] pl-6">
        {RECRUITMENT.timeline.slice(2).map(([date, t, d]) => (
          <li key={t} className="relative">
            <span className="absolute -left-[30px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#2F4157]" aria-hidden="true" />
            <p className="text-[12px] font-semibold text-[#577E90]">{date}</p>
            <p className="text-[15px] font-bold text-[#1A2534]">{t}</p>
            <p className="text-[13px] leading-relaxed text-[#2F4157]/70">{d}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

// The asynchronous video interview, when People has arranged one: the five prompts (section 4 is the candidate's own
// case) and a private link submission. Videos are never published.
function VideoInterview({ v, fmt, supabase, onSaved }: { v: NonNullable<Journey["video"]>; fmt: Fmt; supabase: ReturnType<typeof createClient>; onSaved: () => void }) {
  const [url, setUrl] = useState(v.url ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async () => {
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc("set_my_video_interview", { p_url: url });
    setBusy(false);
    if (error) setMsg({ ok: false, text: error.message.includes("video_closed") ? "The deadline has passed. Email careers@ielsco.com." : error.message.includes("invalid_url") ? "Please paste a full link that starts with https://" : "Couldn't save. Please try again." });
    else { setMsg({ ok: true, text: "Submitted. Thank you! You can replace the link until the deadline." }); onSaved(); }
  };
  return (
    <div className={card} data-testid="recruitment-video">
      <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#577E90]">Phase 2 · Video interview</p>
      <h3 className={h2}>Record one video, about 5–7 minutes</h3>
      <p className={sub}>Answer in English, in one take if you like: no editing needed. Record somewhere quiet, with your face and voice clear, and start by saying your name and division.{v.closes_at ? <> Deadline: <strong>{fmt.dateTime(v.closes_at)}</strong>.</> : null}</p>
      <ol className="mt-3 space-y-2">
        {VIDEO_SECTIONS.map(([n, t, d]) => (
          <li key={n} className="rounded-[14px] border border-[#E6E9EE] px-3.5 py-2.5 text-[14px]">
            <span className="block font-semibold text-[#1A2534]">{n}. {t}</span>
            <span className="block text-[#2F4157]/80">{n === "4" ? v.case : d}</span>
          </li>
        ))}
      </ol>
      <p className={sub}>Upload the video to Google Drive, share it only with <strong>careers@ielsco.com</strong> (don&apos;t make it public), then paste the link here.</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input type="url" className="min-h-11 flex-1 rounded-[12px] border border-[#D5DBE3] px-3 text-[14px]" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://drive.google.com/…" disabled={!v.open} aria-label="Video link" data-testid="recruitment-video-url" />
        <button type="button" onClick={save} disabled={busy || !v.open || !url.trim()} className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#2F4157] px-5 text-[14px] font-semibold text-white disabled:opacity-50" data-testid="recruitment-video-save">{busy ? "Saving…" : v.submitted_at ? "Replace link" : "Submit video"}</button>
      </div>
      {v.submitted_at && <p className="mt-2 text-[13px] text-[#2F4157]/60">Submitted {fmt.dateTime(v.submitted_at)}.</p>}
      {msg && <p role="status" className={cn("mt-2 text-[14px]", msg.ok ? "text-[#2D7A58]" : "text-[#A23B3D]")}>{msg.text}</p>}
    </div>
  );
}
