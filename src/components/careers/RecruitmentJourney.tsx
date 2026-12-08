"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CalendarCheck, CheckCircle2, Circle, Clock, ExternalLink, FileText, Lock, Mail, MessageCircle, Upload, Users, Video } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLocalFormat } from "@/components/time/TimeZoneProvider";
import { RECRUITMENT, ROLE_TITLES, STATUS_COPY, VIDEO_MAX_BYTES, VIDEO_MAX_SECONDS, VIDEO_ROLE_QUESTIONS, VIDEO_SECTIONS, VIDEO_TYPES } from "@/data/careers/recruitment";
import { cn } from "@/lib/utils";

// The shortlisted applicant's recruitment journey (Associate recruitment 2027), shown in the Elco-Pass dashboard.
// Reads only public.my_recruitment_journey() (their own record: no evaluations, notes, other applicants or other
// cases). Two equal interview formats (8 Dec 2026): a live group interview (slot voting through
// set_my_interview_availability()) or an individual video interview (set_my_interview_format(), reveal_my_video_case(),
// a private upload to the recruitment-videos bucket in parts, then submit_my_video()).
type Slot = { id: string; starts_at: string; duration_minutes: number; timezone: string; kind: string; role_label: string | null };
type VideoInfo = {
  case: string | null; case_revealed_at: string | null; closes_at: string | null; open: boolean; submitted_at: string | null; url: string | null;
  upload: { upload_id: string; parts: number; size: number; name: string; mime: string; duration: number } | null; under_review: boolean;
};
export type Journey = {
  application_id: string; status: string; stage: string | null; division: { id: string; name: string } | null; role?: string | null;
  format?: { chosen: "group" | "video" | null; chosen_at: string | null; can_choose_group: boolean; can_choose_video: boolean; locked: boolean } | null;
  video?: VideoInfo | null; video_closes_at?: string | null;
  phase1_status: string; whatsapp_status: string;
  availability: { opens_at: string; closes_at: string; open: boolean; submitted_at: string | null; note: string | null; no_slot_works: boolean };
  slots: Slot[]; votes: string[];
  interview: { starts_at: string; duration_minutes: number; timezone: string; kind: string; meeting_url: string | null; status: string; attendance_confirmed_at?: string | null } | null;
  interview_status: string; alt_arrangement: string | null;
  checklist: { account: boolean; profile: boolean; onboarding: boolean; directory_public: boolean; connect_public: boolean; connections: number };
};
type Supa = ReturnType<typeof createClient>;
type Fmt = ReturnType<typeof useLocalFormat>;

const DIVISION_LABEL: Record<string, string> = { Business: "Business (Partnerships)" };
const card = "rounded-[24px] border border-[#E6E9EE] bg-white p-5 sm:p-7";
const h2 = "text-[18px] font-bold text-[#1A2534]";
const sub = "mt-1 text-[14px] leading-relaxed text-[#2F4157]/75";
const btnDark = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-[#2F4157] px-5 text-[14px] font-semibold text-white disabled:opacity-50";
const btnLight = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-[#2F4157] px-5 text-[14px] font-semibold text-[#2F4157] disabled:opacity-50";
const PART = 45 * 1024 * 1024; // the project's per-object limit is 50 MB: upload in parts, rejoined byte for byte for review
const mb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`);
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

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
        <p className="mt-2 max-w-[620px] text-[15px] leading-relaxed text-white/80">{shortlisted && divName ? <>Division: <strong className="text-white" data-testid="recruitment-division">{divName}</strong>{j.role && ROLE_TITLES[j.role] ? <> · Role: <strong className="text-white" data-testid="recruitment-role">{ROLE_TITLES[j.role]}</strong></> : null}. {j.stage === "interview" ? "Choose your interview format below." : copy.text}</> : copy.text}</p>
        {shortlisted && (
          <div className="mt-4 flex flex-wrap gap-2 text-[13px] font-semibold">
            <a href={RECRUITMENT.interviewGuideUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[#2F4157]" data-testid="recruitment-interview-guide"><FileText size={14} aria-hidden="true" />Interview guide (PDF)</a>
            <a href={RECRUITMENT.whatsappGroupUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5"><MessageCircle size={14} aria-hidden="true" />Official WhatsApp group</a>
          </div>
        )}
      </div>

      {shortlisted && (
        <>
          {j.stage === "interview" ? <InterviewSection j={j} fmt={fmt} supabase={supabase} onSaved={load} /> : null}
          {!compact && <Checklist c={j.checklist} />}
          {!compact && <Timeline />}
          {!compact && <Phase1 />}
        </>
      )}
    </section>
  );
}

// ── The interview: two equal formats ────────────────────────────────────────────────────────────────────────────
function InterviewSection({ j, fmt, supabase, onSaved }: { j: Journey; fmt: Fmt; supabase: Supa; onSaved: () => void }) {
  const f = j.format ?? { chosen: null, chosen_at: null, can_choose_group: j.availability.open, can_choose_video: true, locked: false };
  const chosen = f.chosen;
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const role = j.role && ROLE_TITLES[j.role] ? ROLE_TITLES[j.role] : null;
  const videoCloses = j.video_closes_at ?? j.video?.closes_at ?? null;

  const choose = async (format: "group" | "video") => {
    if (format === chosen) return;
    if (format === "video" && j.interview_status === "confirmed" && !confirm("You already have a confirmed group interview. Switch to a video interview and give up that place?")) return;
    setBusy(format); setMsg(null);
    const { error } = await supabase.rpc("set_my_interview_format", { p_format: format });
    setBusy(null);
    if (error) {
      const e = error.message;
      setMsg({ ok: false, text: e.includes("availability_closed") ? "Group slot choice has closed. You can still choose the video interview." : e.includes("format_locked") ? "You've already opened your video case study, so your format is fixed as video." : e.includes("video_closed") ? "The video deadline has passed." : "Couldn't save your choice. Please try again." });
    } else { setMsg({ ok: true, text: format === "group" ? "Group interview selected. Now tick every slot you can attend." : "Video interview selected. Your questions are below." }); onSaved(); }
  };

  const groupDone = j.interview_status === "completed";
  const reminder = !chosen
    ? (j.availability.open
        ? <>Please choose by <strong>{fmt.dateTime(j.availability.closes_at)}</strong>. If none of the group times work for you, choose the video interview.</>
        : <>Group slot choice has closed. You can still do the <strong>video interview</strong> until {videoCloses ? fmt.dateTime(videoCloses) : RECRUITMENT.videoDeadlineLabel}.</>)
    : chosen === "group" && !j.interview && !j.votes.length && !j.availability.open
      ? <>You didn&apos;t tick any group slot before the deadline. Choose the <strong>video interview</strong> instead: it&apos;s assessed exactly the same way.</>
      : chosen === "group" && !j.interview && !j.votes.length
        ? <>You chose a group interview but haven&apos;t ticked any slot yet. Tick every time you can attend before {fmt.dateTime(j.availability.closes_at)}, or choose the video interview if none of them work.</>
        : null;

  return (
    <div className={card} data-testid="recruitment-interview-section" id="interview">
      <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#577E90]">Phase 2 · Your interview</p>
      <h3 className={h2}>Your interview: choose your preferred format</h3>
      <p className="mt-2 rounded-[14px] bg-[#F1F4F8] px-4 py-3 text-[15px] font-semibold leading-relaxed text-[#1A2534]" data-testid="recruitment-equal-note">You have two interview options. Choose the one that works best for you. Both formats are assessed equally.</p>
      <p className={sub}>{role ? <>Your role: <strong className="text-[#1A2534]">{role}</strong>{j.division ? ` · ${DIVISION_LABEL[j.division.name] ?? j.division.name}` : ""}. </> : null}Same questions, same scoring, same chance of being selected. You don&apos;t need to explain your choice.</p>
      <Progress j={j} />
      {reminder && <p className="mt-3 rounded-[14px] border border-[#F0D58A] bg-[#FFF8E6] px-4 py-3 text-[14px] leading-relaxed text-[#5C4A12]" role="note" data-testid="recruitment-reminder">{reminder}</p>}

      <div className="mt-4 grid gap-3 md:grid-cols-2" role="radiogroup" aria-label="Interview format">
        <FormatCard icon={<Users size={20} aria-hidden="true" />} title="Group interview (live, Zoom)" selected={chosen === "group"} testid="recruitment-choose-group"
          points={["A 45-minute session with your division manager and up to 5 other candidates for your role.", "Same structure for everyone; 60 seconds per answer; your own case study.", `Tick your slots by ${RECRUITMENT.availabilityDeadlineLabel}. Interviews ${RECRUITMENT.interviewsLabel}.`]}
          action={chosen === "group" ? "Selected" : "Choose group interview"} disabled={!f.can_choose_group || busy !== null || groupDone}
          note={!f.can_choose_group && chosen !== "group" ? (f.locked ? "Not available: you've opened your video case." : "Group slot choice has closed.") : null}
          onChoose={() => choose("group")} busy={busy === "group"} />
        <FormatCard icon={<Video size={20} aria-hidden="true" />} title="Video interview (recorded)" selected={chosen === "video"} testid="recruitment-choose-video"
          points={["Record your answers to five short parts in one video of up to 7 minutes.", "Your own role question and case study; several takes and simple cuts are fine.", `Upload it here by ${RECRUITMENT.videoDeadlineLabel}.`]}
          action={chosen === "video" ? "Selected" : "Choose video interview"} disabled={!f.can_choose_video || busy !== null || groupDone}
          note={!f.can_choose_video && chosen !== "video" ? "The video deadline has passed." : null}
          onChoose={() => choose("video")} busy={busy === "video"} />
      </div>
      {msg && <p role="status" className={cn("mt-3 text-[14px]", msg.ok ? "text-[#2D7A58]" : "text-[#A23B3D]")}>{msg.text}</p>}

      {chosen === "group" && <GroupPanel j={j} fmt={fmt} supabase={supabase} onSaved={onSaved} onVideo={() => choose("video")} canVideo={f.can_choose_video} />}
      {chosen === "video" && j.video && <VideoPanel j={j} v={j.video} fmt={fmt} supabase={supabase} onSaved={onSaved} />}

      <div className="mt-5 flex flex-col gap-2 border-t border-[#EEF1F5] pt-4 text-[13px] text-[#2F4157]/75 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
        <a href={RECRUITMENT.interviewGuideUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-[#2F4157] underline-offset-2 hover:underline"><FileText size={14} aria-hidden="true" />Interview guide (PDF)</a>
        <a href={`mailto:${RECRUITMENT.supportEmail}`} className="inline-flex items-center gap-1.5 font-semibold text-[#2F4157] underline-offset-2 hover:underline"><Mail size={14} aria-hidden="true" />Questions? {RECRUITMENT.supportEmail}</a>
        <span>Results: {RECRUITMENT.resultsLabel}</span>
      </div>
    </div>
  );
}

function FormatCard({ icon, title, points, action, selected, disabled, note, onChoose, busy, testid }: {
  icon: React.ReactNode; title: string; points: string[]; action: string; selected: boolean; disabled: boolean; note: string | null; onChoose: () => void; busy: boolean; testid: string;
}) {
  return (
    <div className={cn("flex flex-col rounded-[18px] border-2 p-4", selected ? "border-[#2F4157] bg-[#F7F9FB]" : "border-[#E6E9EE]")} role="radio" aria-checked={selected} data-testid={`${testid}-card`}>
      <p className="flex items-center gap-2 text-[16px] font-bold text-[#1A2534]">{icon}{title}{selected && <CheckCircle2 size={18} className="ml-auto text-[#2D7A58]" aria-label="Selected" />}</p>
      <ul className="mt-2 flex-1 space-y-1.5 text-[14px] leading-relaxed text-[#2F4157]/80">{points.map((p) => <li key={p} className="flex gap-2"><span aria-hidden="true">·</span>{p}</li>)}</ul>
      <button type="button" onClick={onChoose} disabled={selected || disabled} className={cn("mt-3", selected ? btnLight : btnDark)} data-testid={testid}>{busy ? "Saving…" : action}</button>
      {note && <p className="mt-1.5 text-[12px] text-[#2F4157]/60">{note}</p>}
    </div>
  );
}

// A simple progress indicator for the chosen route.
function Progress({ j }: { j: Journey }) {
  const chosen = j.format?.chosen ?? null;
  const v = j.video;
  const steps: [string, boolean][] = chosen === "video"
    ? [["Choose format", true], ["Open your questions", !!v?.case_revealed_at], ["Upload your video", !!v?.submitted_at], ["Submitted", !!v?.submitted_at]]
    : chosen === "group"
      ? [["Choose format", true], ["Tick your slots", j.votes.length > 0 || !!j.interview], ["Time confirmed", !!j.interview], ["Interview", j.interview_status === "completed"]]
      : [["Choose format", false], ["Prepare", false], ["Interview", false]];
  return (
    <ol className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-[13px]" aria-label="Progress" data-testid="recruitment-progress">
      {steps.map(([t, done], i) => (
        <li key={t} className={cn("flex items-center gap-1.5", done ? "font-semibold text-[#2D7A58]" : "text-[#2F4157]/60")}>
          {done ? <CheckCircle2 size={16} aria-hidden="true" /> : <span className="flex h-4 w-4 items-center justify-center rounded-full border border-current text-[10px]" aria-hidden="true">{i + 1}</span>}
          {t}<span className="sr-only">{done ? " (done)" : " (to do)"}</span>
        </li>
      ))}
    </ol>
  );
}

// ── Group interview ─────────────────────────────────────────────────────────────────────────────────────────────
function GroupPanel({ j, fmt, supabase, onSaved, onVideo, canVideo }: { j: Journey; fmt: Fmt; supabase: Supa; onSaved: () => void; onVideo: () => void; canVideo: boolean }) {
  const [picked, setPicked] = useState<Set<string>>(new Set(j.votes));
  const [note, setNote] = useState(j.availability.note ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { setPicked(new Set(j.votes)); setNote(j.availability.note ?? ""); }, [j]);

  if (j.interview) {
    const i = j.interview;
    const confirmAttend = async () => {
      setBusy(true); const { error } = await supabase.rpc("confirm_my_interview"); setBusy(false);
      setMsg(error ? { ok: false, text: "Couldn't confirm. Please try again." } : { ok: true, text: "Thank you: your attendance is confirmed." }); if (!error) onSaved();
    };
    return (
      <div className="mt-5 rounded-[18px] border border-[#BFDCCB] bg-[#F3FAF6] p-4 sm:p-5" data-testid="recruitment-interview">
        <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#2D7A58]">Your group interview</p>
        <p className="mt-1 text-[17px] font-bold text-[#1A2534]"><CalendarCheck size={18} className="mr-1.5 inline text-[#2D7A58]" aria-hidden="true" />{fmt.dateTime(i.starts_at)}</p>
        <p className={sub}>{i.kind === "group" ? "Group interview" : "Individual interview"} with your division manager, about {i.duration_minutes} minutes, on Zoom.{i.status === "completed" ? " Completed: thank you!" : ""}</p>
        {i.status !== "completed" && (
          <div className="mt-3 flex flex-wrap gap-2">
            {i.meeting_url && <a href={i.meeting_url} target="_blank" rel="noopener noreferrer" className={btnDark}><Video size={15} aria-hidden="true" />Join the interview<ExternalLink size={13} aria-hidden="true" /></a>}
            {i.attendance_confirmed_at ? <span className="inline-flex min-h-11 items-center gap-1.5 text-[14px] font-semibold text-[#2D7A58]"><CheckCircle2 size={16} aria-hidden="true" />Attendance confirmed</span>
              : <button type="button" className={btnLight} onClick={confirmAttend} disabled={busy} data-testid="recruitment-confirm-attendance">I&apos;ll attend</button>}
          </div>
        )}
        {!i.meeting_url && i.status !== "completed" && <p className={sub}>The Zoom link will appear here and in your email before the interview.</p>}
        {i.status !== "completed" && <p className={sub}>How it works: a short introduction, then questions about your motivation and your role, and your own case study. Every answer has 60 seconds (the interviewer shows a timer) and there are no follow-up questions. Please be on time, use your real name in Zoom and keep your camera on if you can.</p>}
        {msg && <p role="status" className={cn("mt-2 text-[14px]", msg.ok ? "text-[#2D7A58]" : "text-[#A23B3D]")}>{msg.text}</p>}
      </div>
    );
  }

  const closes = j.availability.closes_at;
  const save = async () => {
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc("set_my_interview_availability", { p_slots: [...picked], p_note: note, p_none: false });
    setBusy(false);
    if (error) setMsg({ ok: false, text: error.message.includes("availability_closed") ? "Slot choice has closed. You can still choose the video interview." : "Couldn't save. Please try again." });
    else { setMsg({ ok: true, text: "Saved. You can change it until the deadline. We'll confirm your time here and by email." }); onSaved(); }
  };
  const byDay = new Map<string, Slot[]>();
  for (const s of j.slots) { const k = fmt.date(s.starts_at); byDay.set(k, [...(byDay.get(k) ?? []), s]); }

  return (
    <div className="mt-5" data-testid="recruitment-availability">
      <h4 className="text-[16px] font-bold text-[#1A2534]">Choose your group interview slots</h4>
      <p className={sub}>Tick <strong>every</strong> slot you can attend. We pick the slots that suit the most candidates and your manager, then confirm your time here and by email. Deadline: <strong>{fmt.dateTime(closes)}</strong>.</p>
      {j.interview_status === "proposed" && <p className="mt-3 rounded-[12px] bg-[#F5F7FA] px-3 py-2 text-[14px] text-[#2F4157]">Your interview time is being confirmed. It will appear here once it&apos;s published.</p>}
      {j.alt_arrangement && <p className="mt-3 rounded-[12px] bg-[#FFF8E6] px-3 py-2 text-[14px] text-[#5C4A12]" data-testid="recruitment-alt">Arrangement: {j.alt_arrangement}</p>}
      {!j.slots.length ? (
        <p className="mt-4 flex items-center gap-2 rounded-[14px] bg-[#F7F8FA] px-4 py-3 text-[14px] text-[#2F4157]/80" data-testid="recruitment-no-slots"><Clock size={16} aria-hidden="true" />There are no upcoming group times for your role at the moment. The video interview is always available until {RECRUITMENT.videoDeadlineLabel}.</p>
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
                        onChange={() => { const n = new Set(picked); if (on) n.delete(s.id); else n.add(s.id); setPicked(n); }} />
                      <span className="text-[#1A2534]">{fmt.dateTime(s.starts_at).replace(`${day}, `, "")}<span className="block text-[12px] text-[#2F4157]/60">{s.duration_minutes} min · {s.kind === "group" ? "group" : s.kind}{s.role_label ? ` · ${s.role_label}` : ""}</span></span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <label className="block text-[13px] font-semibold text-[#2F4157]">Anything we should know? (optional)
            <textarea className="mt-1 w-full rounded-[12px] border border-[#D5DBE3] px-3 py-2 text-[14px] font-normal" rows={2} maxLength={500} value={note} disabled={!j.availability.open} onChange={(e) => setNote(e.target.value)} data-testid="recruitment-note" />
          </label>
          {j.availability.open ? (
            <button type="button" onClick={save} disabled={busy || !picked.size} className={btnDark} data-testid="recruitment-save">{busy ? "Saving…" : j.votes.length ? "Update my slots" : "Submit my slots"}</button>
          ) : <p className="text-[14px] text-[#2F4157]/70">Slot choice has closed.</p>}
          {j.availability.submitted_at && <p className="text-[13px] text-[#2F4157]/60">Last saved {fmt.dateTime(j.availability.submitted_at)}.</p>}
        </div>
      )}
      {canVideo && <p className="mt-3 text-[14px] text-[#2F4157]/80">None of these times work for you? <button type="button" onClick={onVideo} className="font-semibold text-[#2F4157] underline underline-offset-2" data-testid="recruitment-switch-video">Choose the video interview instead</button>. It&apos;s assessed exactly the same way.</p>}
      {msg && <p role="status" className={cn("mt-2 text-[14px]", msg.ok ? "text-[#2D7A58]" : "text-[#A23B3D]")}>{msg.text}</p>}
    </div>
  );
}

// ── Video interview ─────────────────────────────────────────────────────────────────────────────────────────────
type Picked = { file: File; duration: number; url: string };
function VideoPanel({ j, v, fmt, supabase, onSaved }: { j: Journey; v: VideoInfo; fmt: Fmt; supabase: Supa; onSaved: () => void }) {
  const roleQ = j.role ? VIDEO_ROLE_QUESTIONS[j.role] : null;
  const [busy, setBusy] = useState<null | "reveal" | "upload" | "submit">(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploaded, setUploaded] = useState<{ id: string; parts: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (picked) URL.revokeObjectURL(picked.url); }, [picked]);

  const status = failed ? "Upload failed" : v.submitted_at ? (v.under_review ? "Under review" : "Submitted") : uploaded ? "Uploaded: ready to submit" : v.case_revealed_at ? "In progress" : "Format selected";

  const reveal = async () => {
    if (!confirm("Open your case study now? After opening it, your interview format is fixed as video (you can't switch back to a group interview).")) return;
    setBusy("reveal"); setMsg(null);
    const { error } = await supabase.rpc("reveal_my_video_case");
    setBusy(null);
    if (error) setMsg({ ok: false, text: error.message.includes("video_closed") ? "The video deadline has passed." : "Couldn't open your case. Please try again." }); else onSaved();
  };

  const choose = (file: File | undefined) => {
    setMsg(null); setFailed(false); setUploaded(null); setProgress(null);
    if (!file) return;
    const type = file.type || (/\.mov$/i.test(file.name) ? "video/quicktime" : /\.m4v$/i.test(file.name) ? "video/x-m4v" : /\.mp4$/i.test(file.name) ? "video/mp4" : "");
    if (!VIDEO_TYPES.includes(type)) { setMsg({ ok: false, text: "Please choose an MP4 or MOV video file." }); return; }
    if (file.size > VIDEO_MAX_BYTES) { setMsg({ ok: false, text: `This file is ${mb(file.size)}. The limit is ${mb(VIDEO_MAX_BYTES)}: export it at 720p or 1080p and try again.` }); return; }
    const url = URL.createObjectURL(file);
    const el = document.createElement("video");
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      const d = el.duration;
      if (!Number.isFinite(d) || d <= 0) { setPicked({ file: new File([file], file.name, { type }), duration: 0, url }); setMsg({ ok: false, text: "We couldn't read this video's length. Please check it plays, or export it again as MP4." }); return; }
      if (d > VIDEO_MAX_SECONDS + 0.5) { URL.revokeObjectURL(url); setMsg({ ok: false, text: `This video is ${mmss(d)} long. The maximum is ${mmss(VIDEO_MAX_SECONDS)}: please trim it and try again.` }); return; }
      setPicked({ file: new File([file], file.name, { type }), duration: d, url });
    };
    el.onerror = () => { setPicked({ file: new File([file], file.name, { type }), duration: 0, url }); setMsg({ ok: false, text: "We couldn't read this video in your browser. Please export it as MP4 and try again." }); };
    el.src = url;
  };

  const upload = async () => {
    if (!picked || !picked.duration) return;
    setBusy("upload"); setMsg(null); setFailed(false); setProgress(0);
    const { data: sess } = await supabase.auth.getSession();
    const token = sess.session?.access_token;
    if (!token) { setBusy(null); setFailed(true); setMsg({ ok: false, text: "Your session has expired. Please sign in again." }); return; }
    const id = crypto.randomUUID();
    const f = picked.file; const parts = Math.max(1, Math.ceil(f.size / PART));
    const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/recruitment-videos/${j.application_id}/${id}`;
    let sent = 0;
    for (let i = 0; i < parts; i++) {
      const blob = f.slice(i * PART, Math.min(f.size, (i + 1) * PART), f.type);
      let ok = false;
      for (let attempt = 0; attempt < 3 && !ok; attempt++) {
        ok = await new Promise<boolean>((resolve) => {
          const x = new XMLHttpRequest();
          x.open("POST", `${base}/part-${String(i).padStart(3, "0")}`);
          x.setRequestHeader("Authorization", `Bearer ${token}`);
          x.setRequestHeader("apikey", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
          x.setRequestHeader("x-upsert", "true");
          x.setRequestHeader("Content-Type", f.type);
          x.upload.onprogress = (e) => { if (e.lengthComputable) setProgress(Math.round(((sent + e.loaded) / f.size) * 100)); };
          x.onload = () => resolve(x.status >= 200 && x.status < 300);
          x.onerror = () => resolve(false);
          x.send(blob);
        });
      }
      if (!ok) { setBusy(null); setFailed(true); setProgress(null); setMsg({ ok: false, text: "The upload didn't finish (connection or file problem). Nothing was submitted. Please try again; if it keeps failing, email careers@ielsco.com." }); return; }
      sent += blob.size; setProgress(Math.round((sent / f.size) * 100));
    }
    setBusy(null); setUploaded({ id, parts });
    setMsg({ ok: true, text: "Uploaded. Check the preview, then press “Submit my video” to finish." });
  };

  const submit = async () => {
    if (!picked || !uploaded) return;
    setBusy("submit"); setMsg(null);
    const { error } = await supabase.rpc("submit_my_video", { p_upload_id: uploaded.id, p_parts: uploaded.parts, p_size: picked.file.size, p_name: picked.file.name, p_mime: picked.file.type, p_duration: Math.round(picked.duration) });
    setBusy(null);
    if (error) { setFailed(true); setMsg({ ok: false, text: error.message.includes("video_closed") ? "The deadline has passed." : error.message.includes("upload_incomplete") ? "Part of the upload is missing. Please upload again." : "Couldn't submit. Please try again." }); return; }
    // Remove the previous submission's parts (best effort; they stay private either way).
    if (v.upload?.upload_id && v.upload.upload_id !== uploaded.id) {
      await supabase.storage.from("recruitment-videos").remove(Array.from({ length: v.upload.parts }, (_, i) => `${j.application_id}/${v.upload!.upload_id}/part-${String(i).padStart(3, "0")}`));
    }
    setPicked(null); setUploaded(null); setProgress(null); setReplacing(false); if (input.current) input.current.value = "";
    setMsg({ ok: true, text: "Your video is submitted. Thank you! You'll find the confirmation below." });
    onSaved();
  };

  const showUploader = v.open && v.case_revealed_at && (!v.submitted_at || replacing);
  return (
    <div className="mt-5 space-y-4" data-testid="recruitment-video">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-[16px] font-bold text-[#1A2534]">Your video interview</h4>
        <span className={cn("rounded-full px-2.5 py-0.5 text-[12px] font-semibold", failed ? "bg-[#FCE9E9] text-[#A23B3D]" : v.submitted_at ? "bg-[#E7F4EC] text-[#22663F]" : "bg-[#EEF1F5] text-[#2F4157]")} data-testid="recruitment-video-status">{status}</span>
      </div>
      <p className={sub}>One video, <strong>up to 7 minutes</strong> in total (5–6 minutes is ideal). Record somewhere quiet with your face and voice clear. Several takes and simple cuts are fine; you don&apos;t need editing, subtitles, music or effects. Answer on your own and honestly. English is preferred: we look at how clearly you explain your ideas, not your accent. Deadline: <strong>{v.closes_at ? fmt.dateTime(v.closes_at) : RECRUITMENT.videoDeadlineLabel}</strong>.</p>

      <ol className="space-y-2" data-testid="recruitment-video-questions">
        {VIDEO_SECTIONS.map((s) => (
          <li key={s.n} className="rounded-[14px] border border-[#E6E9EE] px-3.5 py-2.5 text-[14px]">
            <span className="block font-semibold text-[#1A2534]">Part {s.n}. {s.title} <span className="font-normal text-[#577E90]">(up to {s.seconds >= 120 ? `${s.seconds / 60} minutes` : `${s.seconds} seconds`})</span></span>
            {s.n === "3" ? <span className="block text-[#2F4157]/85" data-testid="recruitment-role-question">{roleQ ?? s.prompt}</span>
              : s.n === "4" ? (
                v.case ? <span className="mt-1 block rounded-[10px] bg-[#F5F7FA] px-3 py-2 text-[#1A2534]" data-testid="recruitment-video-case">{v.case}<span className="mt-1 block text-[12px] text-[#2F4157]/65">Explain how you understand the problem, what you&apos;d prioritise, the actions you&apos;d take and why. There&apos;s no single right answer.</span></span>
                  : <span className="mt-1 block">
                      <span className="block text-[#2F4157]/80">Your own case study for your role. It&apos;s only shown to you. Opening it fixes your format as video.</span>
                      <button type="button" onClick={reveal} disabled={busy !== null || !v.open} className={cn(btnDark, "mt-2")} data-testid="recruitment-reveal-case"><Lock size={14} aria-hidden="true" />{busy === "reveal" ? "Opening…" : "Show my case study"}</button>
                    </span>
              ) : <span className="block text-[#2F4157]/80">{s.prompt}</span>}
          </li>
        ))}
      </ol>

      {v.submitted_at && !replacing && (
        <div className="rounded-[18px] border border-[#BFDCCB] bg-[#F3FAF6] p-4" data-testid="recruitment-video-submitted">
          <p className="flex items-center gap-2 text-[15px] font-bold text-[#22663F]"><CheckCircle2 size={18} aria-hidden="true" />Video submitted {fmt.dateTime(v.submitted_at)}</p>
          {v.upload ? <p className={sub}>{v.upload.name} · {mmss(v.upload.duration)} · {mb(v.upload.size)}. Only the recruitment team can see it.</p> : v.url ? <p className={sub}>Submitted as a private link.</p> : null}
          {v.under_review && <p className={sub}>Your video is being reviewed.</p>}
          {v.open && <button type="button" className={cn(btnLight, "mt-3")} onClick={() => { setReplacing(true); setMsg(null); }} data-testid="recruitment-video-replace">Replace my video</button>}
        </div>
      )}

      {showUploader && (
        <div className="rounded-[18px] border border-dashed border-[#C9D1DB] p-4" data-testid="recruitment-video-upload">
          <p className="font-semibold text-[#1A2534]">{replacing ? "Upload a new video" : "Upload your video"}</p>
          <p className={sub}>MP4 or MOV, up to {mb(VIDEO_MAX_BYTES)} and {mmss(VIDEO_MAX_SECONDS)} long. Keep this page open while it uploads.</p>
          <input ref={input} type="file" accept="video/mp4,video/quicktime,video/x-m4v,.mp4,.mov,.m4v" className="mt-3 block w-full text-[14px] file:mr-3 file:min-h-10 file:rounded-full file:border-0 file:bg-[#2F4157] file:px-4 file:text-white"
            onChange={(e) => choose(e.target.files?.[0])} disabled={busy !== null} data-testid="recruitment-video-file" aria-label="Choose your video file" />
          {picked && (
            <div className="mt-3 space-y-2">
              <video src={picked.url} controls playsInline className="max-h-[320px] w-full rounded-[12px] bg-black" data-testid="recruitment-video-preview" />
              <p className="text-[13px] text-[#2F4157]/70">{picked.file.name} · {picked.duration ? mmss(picked.duration) : "length unknown"} · {mb(picked.file.size)}</p>
            </div>
          )}
          {progress !== null && (
            <div className="mt-3" aria-live="polite">
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EEF1F5]"><div className="h-full rounded-full bg-[#2F4157] transition-all" style={{ width: `${progress}%` }} /></div>
              <p className="mt-1 text-[13px] text-[#2F4157]/70" data-testid="recruitment-video-progress">{uploaded ? "Uploaded 100%" : `Uploading… ${progress}%`}</p>
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {!uploaded && <button type="button" onClick={upload} disabled={!picked?.duration || busy !== null} className={btnDark} data-testid="recruitment-video-upload-btn"><Upload size={15} aria-hidden="true" />{busy === "upload" ? "Uploading…" : failed ? "Try the upload again" : "Upload video"}</button>}
            {uploaded && <button type="button" onClick={submit} disabled={busy !== null} className={btnDark} data-testid="recruitment-video-submit">{busy === "submit" ? "Submitting…" : "Submit my video"}</button>}
            {replacing && <button type="button" onClick={() => { setReplacing(false); setPicked(null); setUploaded(null); setProgress(null); setMsg(null); }} className={btnLight}>Keep my current video</button>}
          </div>
        </div>
      )}
      {!v.open && !v.submitted_at && <p className="text-[14px] text-[#A23B3D]">The video deadline has passed. If something went wrong, email {RECRUITMENT.supportEmail}.</p>}
      {msg && <p role="status" className={cn("text-[14px]", msg.ok ? "text-[#2D7A58]" : "text-[#A23B3D]")} data-testid="recruitment-video-msg">{msg.text}</p>}
    </div>
  );
}

// ── Other cards ─────────────────────────────────────────────────────────────────────────────────────────────────
function Phase1() {
  const past = Date.now() > Date.parse(RECRUITMENT.phase1.startsAt) + 3 * 3600_000;
  return (
    <div className={card} data-testid="recruitment-phase1">
      <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#577E90]">Phase 1</p>
      <h3 className={h2}>{RECRUITMENT.phase1.title}</h3>
      <p className="mt-1 text-[15px] font-semibold text-[#1A2534]">{RECRUITMENT.phase1.label} · {RECRUITMENT.phase1.host}</p>
      <p className={sub}>{past ? "This session has taken place. If you missed it, that's fine: it isn't an interview and doesn't affect your application." : <>Not an interview: an introduction to IELSco and Elco AI, our vision, divisions, culture and what being an Associate means. {RECRUITMENT.phase1.where}</>}</p>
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
