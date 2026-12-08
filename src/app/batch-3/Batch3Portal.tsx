"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Award, Briefcase, Check, Download, ExternalLink, Linkedin, Loader2, MessageSquareText, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { MULTI_MAX, QUESTIONS, REQUIRED_IDS, SECTIONS, TEXT_MAX, isAnswered, validateAnswers, type Answers, type Question } from "@/lib/batch3/questions";
import {
  ARRANGEMENTS, AVAILABILITY, CAREER_PATHS, CONSENTS, CURRENCIES, CURRENT_STATUS, EMPTY_PREFS, INDUSTRIES, NO_GUARANTEE, OPPORTUNITIES,
  PERIODS, RELOCATION, isHttpsUrl, isLinkedInUrl, toList, type CareerPrefs, type ConsentKey, type OpportunityKey,
} from "@/lib/batch3/career";
import { verifyUrl, type CertificateData } from "@/lib/batch3/certificate-text";

type Portal = {
  member: { id: string; full_name: string; first_name: string; division: string; role: string; test: boolean };
  feedback: { answers: Answers; version: number; submitted_at: string; updated_at: string } | null;
  career: (Record<string, unknown> & { updated_at: string }) | null;
  linkedin: { profile_url: string; role_text: string; contributions: string; projects: string | null; skills: string[]; achievements: string | null; status: string; updated_at: string } | null;
  certificate: (CertificateData & { revoked: boolean }) | null;
};
type Step = "feedback" | "certificate" | "career" | "linkedin";

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#577E90] focus-visible:ring-offset-2";
const card = "rounded-2xl border border-[#E6E9EE] bg-white";
const btnPrimary = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#2F4157] px-5 text-[15px] font-semibold text-white hover:bg-[#1A2534] disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
const btnSecondary = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#D5DBE3] bg-white px-5 text-[15px] font-semibold text-[#2F4157] hover:border-[#2F4157] disabled:opacity-50 ${focus}`;
const inputCls = `mt-1.5 block w-full rounded-xl border border-[#D5DBE3] bg-white px-3.5 py-2.5 text-[15px] text-[#1A2534] placeholder:text-[#2F4157]/40 hover:border-[#B8C2CF] ${focus}`;
const labelCls = "block text-[15px] font-semibold text-[#1A2534]";
const hintCls = "mt-1 text-[13px] text-[#66768A]";
const heading = "[font-family:var(--font-heading)]";
const TOKEN_KEY = "b3-token";

function friendly(message: string): string {
  if (/not_eligible|42501/.test(message)) return "This link isn't valid any more. Use the link in your email, or sign in with the email IELSco has on file.";
  if (/invalid_answers: (.*)/.test(message)) {
    const ids = message.match(/invalid_answers: (.*)/)?.[1]?.split(",") ?? [];
    const nums = ids.map((id) => Number(id.replace(/\D/g, ""))).filter(Boolean);
    return nums.length ? `Please check question${nums.length > 1 ? "s" : ""} ${nums.join(", ")}.` : "Please check your answers.";
  }
  if (/acknowledgement/.test(message)) return "Please tick the box to confirm you understand there's no guarantee.";
  if (/https/.test(message)) return "Links need to start with https://";
  if (/comp_min/.test(message)) return "The minimum of your range is higher than the maximum.";
  if (/invalid_career/.test(message)) return "Something in the form isn't in the right format. Please check it and try again.";
  if (/profile_url/.test(message)) return "Use your LinkedIn profile link, like https://www.linkedin.com/in/your-name";
  if (/linkedin_already_reviewed/.test(message)) return "The founder has already reviewed this request, so it can't be changed here. Reply to the email if something needs fixing.";
  if (/Failed to fetch|NetworkError/i.test(message)) return "No connection. Your answers are still here: try again in a moment.";
  return "Something went wrong. Your answers are still here: try again in a moment.";
}

export default function Batch3Portal() {
  const params = useSearchParams();
  const supabase = useMemo(() => createClient(), []);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [portal, setPortal] = useState<Portal | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [step, setStep] = useState<Step>("feedback");

  // Keep the token for this tab only, and take it out of the address bar.
  useEffect(() => {
    const fromUrl = params.get("t");
    let t = fromUrl;
    try {
      if (fromUrl) sessionStorage.setItem(TOKEN_KEY, fromUrl);
      else t = sessionStorage.getItem(TOKEN_KEY);
    } catch { /* private mode */ }
    if (fromUrl) window.history.replaceState(null, "", "/batch-3");
    setToken(t);
    setReady(true);
  }, [params]);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("b3_portal", { p_token: token });
    if (error) { setLoadError(friendly(error.message)); return null; }
    setLoadError(null);
    setPortal((data as Portal | null) ?? null);
    return (data as Portal | null) ?? null;
  }, [supabase, token]);

  useEffect(() => {
    if (!ready) return;
    load().then((p) => { if (p?.feedback) setStep("certificate"); setLoaded(true); });
  }, [ready, load]);

  if (!loaded) return <Shell><Spinner /></Shell>;

  return (
    <Shell>
      <PortalBody portal={portal} loadError={loadError} token={token} step={step} setStep={setStep} reload={load} supabase={supabase} />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#1A2534]">
      <header className="border-b border-[#E6E9EE] bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/" className={cn("rounded", focus)} aria-label="IELSco home">
            <Image src="/images/logos/iels_horizontal_navy.png" alt="IELSco" width={112} height={29} priority />
          </Link>
          <Link href="/dashboard" className={cn("inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-[#2F4157] hover:bg-[#EEF1F5]", focus)}>
            <ArrowLeft className="h-4 w-4" aria-hidden /> Dashboard
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-20 pt-6 sm:px-6 sm:pt-10">{children}</main>
    </div>
  );
}

function Spinner() {
  return <div className="flex justify-center py-24" role="status"><Loader2 className="h-6 w-6 animate-spin text-[#577E90]" aria-hidden /><span className="sr-only">Loading…</span></div>;
}

function PortalBody({ portal, loadError, token, step, setStep, reload, supabase }: {
  portal: Portal | null; loadError: string | null; token: string | null; step: Step; setStep: (s: Step) => void;
  reload: () => Promise<Portal | null>; supabase: ReturnType<typeof createClient>;
}) {
  if (loadError) return <Notice title="We couldn't open your page" body={loadError} />;
  if (!portal) {
    return (
      <Notice
        title="This page is for IELSco Batch 3 members"
        body="Open it with the private link in your email from arbadza@ielsco.com. If you're signed in, use the account with the email IELSco has on file."
        action={<Link href="/sign-in" className={btnSecondary}>Sign in</Link>}
      />
    );
  }

  const m = portal.member;
  const steps: { key: Step; label: string; done: boolean; optional?: boolean; locked?: boolean }[] = [
    { key: "feedback", label: "Reflection", done: !!portal.feedback },
    { key: "certificate", label: "Certificate", done: !!portal.certificate, locked: !portal.feedback },
    { key: "career", label: "Career preferences", done: !!portal.career, optional: true },
    { key: "linkedin", label: "LinkedIn", done: !!portal.linkedin && portal.linkedin.status !== "withdrawn", optional: true },
  ];

  return (
    <div className="space-y-6">
      {m.test && <p className="rounded-xl border border-[#F3D19C] bg-[#FFF8EC] px-4 py-2 text-sm text-[#865400]">Test record. Nothing here is real.</p>}
      <section className={cn(card, "p-5 sm:p-8")}>
        <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-[#577E90]">IELSco Batch 3</p>
        <h1 className={cn(heading, "mt-2 text-[28px] font-extrabold leading-tight sm:text-[36px]")}>Reflection &amp; Feedback</h1>
        <div className="mt-5 space-y-3 text-[16px] leading-[1.7] text-[#2F4157]">
          <p>Hi {m.first_name},</p>
          <p>Batch 3 has come to an end. Thank you for the work you did as <strong>{m.role}</strong> in <strong>{m.division}</strong>.</p>
          <p>I know this term didn&apos;t always go the way you expected. IELSco went through a leadership transition, and some of that landed on you. I&apos;d rather hear about it from you than guess.</p>
          <p>The reflection takes about 10–15 minutes. Please be honest. Criticism is welcome, and nothing you write changes your certificate. Once you send it, your Certificate of Completion is ready to download.</p>
          <p>After that there are two optional steps: tell us what work you&apos;re looking for, and ask me for a LinkedIn recommendation if you&apos;d like one.</p>
          <p className="pt-1">Arbadza Rido Adzariyat<br /><span className="text-[#66768A]">Co-Founder &amp; CEO, IELSco</span></p>
        </div>
        <p className="mt-5 flex items-start gap-2 rounded-xl bg-[#F3F6F9] px-3.5 py-3 text-[13px] leading-relaxed text-[#4A5A6E]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#577E90]" aria-hidden />
          Your answers are private. Only the founder and authorised IELSco staff can read them.
        </p>
      </section>

      <nav aria-label="Steps" className="-mx-1 overflow-x-auto px-1">
        <ol className="flex min-w-max gap-2">
          {steps.map((s, i) => (
            <li key={s.key}>
              <button
                type="button" disabled={s.locked} onClick={() => setStep(s.key)} aria-current={step === s.key ? "step" : undefined}
                className={cn("inline-flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold", focus,
                  step === s.key ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#D5DBE3] bg-white text-[#2F4157] hover:border-[#2F4157]",
                  s.locked && "cursor-not-allowed opacity-50")}
              >
                <span className={cn("flex h-5 w-5 items-center justify-center rounded-full text-[11px]",
                  s.done ? "bg-[#2E7D5B] text-white" : step === s.key ? "bg-white/20" : "bg-[#EEF1F5]")}>
                  {s.done ? <Check className="h-3 w-3" aria-hidden /> : i + 1}
                </span>
                {s.label}{s.optional && <span className="font-normal opacity-70">(optional)</span>}
                {s.done && <span className="sr-only">(done)</span>}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      {step === "feedback" && (
        <FeedbackForm portal={portal} token={token} supabase={supabase}
          onSaved={async () => { await reload(); setStep("certificate"); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
      )}
      {step === "certificate" && <CertificateStep portal={portal} onNext={() => setStep("career")} onEdit={() => setStep("feedback")} />}
      {step === "career" && <CareerForm portal={portal} token={token} supabase={supabase} onSaved={async () => { await reload(); }} onNext={() => setStep("linkedin")} />}
      {step === "linkedin" && <LinkedInForm portal={portal} token={token} supabase={supabase} onSaved={async () => { await reload(); }} />}

      <div className="flex flex-col items-center gap-2 pt-4 text-center text-sm text-[#66768A]">
        <Link href="/dashboard" className={cn("inline-flex items-center gap-1.5 rounded font-semibold text-[#2F4157] hover:underline", focus)}>
          <ArrowLeft className="h-4 w-4" aria-hidden /> Back to your IELSco dashboard
        </Link>
        <p>Questions? Reply to the email from arbadza@ielsco.com.</p>
      </div>
    </div>
  );
}

function Notice({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className={cn(card, "p-6 text-center sm:p-10")}>
      <h1 className={cn(heading, "text-2xl font-bold")}>{title}</h1>
      <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-[#4A5A6E]">{body}</p>
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </div>
  );
}

function ErrorText({ message }: { message: string | null }) {
  if (!message) return null;
  return <p role="alert" className="rounded-xl border border-[#F1C9CA] bg-[#FDF2F2] px-4 py-3 text-sm text-[#A12D2F]">{message}</p>;
}

// ---------------------------------------------------------------------------------------------------------------------
// Reflection
// ---------------------------------------------------------------------------------------------------------------------
function FeedbackForm({ portal, token, supabase, onSaved }: { portal: Portal; token: string | null; supabase: ReturnType<typeof createClient>; onSaved: () => Promise<void> }) {
  const draftKey = `b3-draft-${portal.member.id}`;
  const [answers, setAnswers] = useState<Answers>(() => {
    if (portal.feedback) return { ...portal.feedback.answers };
    try { const d = localStorage.getItem(draftKey); if (d) return JSON.parse(d) as Answers; } catch { /* ignore */ }
    return {};
  });
  const [sec, setSec] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flag, setFlag] = useState<string[]>([]);

  useEffect(() => {
    if (portal.feedback) return;
    try { localStorage.setItem(draftKey, JSON.stringify(answers)); } catch { /* ignore */ }
  }, [answers, draftKey, portal.feedback]);

  const section = SECTIONS[sec];
  const requiredDone = REQUIRED_IDS.filter((id) => isAnswered(QUESTIONS.find((q) => q.id === id)!, answers[id])).length;
  const answeredAll = QUESTIONS.filter((q) => isAnswered(q, answers[q.id])).length;
  const set = (id: string, v: Answers[string]) => { setAnswers((a) => ({ ...a, [id]: v })); setFlag((f) => f.filter((x) => x !== id)); };

  const missingHere = section.questions.filter((q) => q.required && !isAnswered(q, answers[q.id])).map((q) => q.id);
  const next = () => {
    if (missingHere.length) { setFlag(missingHere); setError("Please answer the questions marked required."); document.getElementById(missingHere[0])?.focus(); return; }
    setError(null);
    setSec((s) => Math.min(s + 1, SECTIONS.length - 1));
    document.getElementById("reflection-top")?.scrollIntoView({ behavior: "smooth" });
  };

  async function submit() {
    const v = validateAnswers(answers);
    if (!v.ok) {
      const bad = [...v.missing, ...v.invalid];
      setFlag(bad);
      const first = SECTIONS.findIndex((s) => s.questions.some((q) => bad.includes(q.id)));
      if (first >= 0) setSec(first);
      setError(`Please check question${bad.length > 1 ? "s" : ""} ${bad.map((id) => Number(id.slice(1))).join(", ")}.`);
      return;
    }
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.rpc("b3_submit_feedback", { p_token: token, p_answers: v.clean });
    setBusy(false);
    if (e) { setError(friendly(e.message)); return; }
    try { localStorage.removeItem(draftKey); } catch { /* ignore */ }
    await onSaved();
  }

  const last = sec === SECTIONS.length - 1;
  return (
    <section className={cn(card, "p-5 sm:p-8")} aria-labelledby="reflection-title" id="reflection-top">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="reflection-title" className={cn(heading, "text-xl font-bold sm:text-2xl")}>Section {section.key}: {section.title}</h2>
        <span className="text-sm text-[#66768A]">Section {sec + 1} of {SECTIONS.length}</span>
      </div>
      {portal.feedback && (
        <p className="mt-2 text-sm text-[#2E7D5B]">You sent this on {new Date(portal.feedback.submitted_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}. You can edit it and send it again.</p>
      )}
      <div className="mt-4" aria-hidden>
        <div className="h-2 overflow-hidden rounded-full bg-[#EEF1F5]">
          <div className="h-full rounded-full bg-[#2F4157] transition-[width]" style={{ width: `${(answeredAll / QUESTIONS.length) * 100}%` }} />
        </div>
      </div>
      <p className="mt-2 text-[13px] text-[#66768A]" aria-live="polite">{answeredAll} of {QUESTIONS.length} answered · {requiredDone} of {REQUIRED_IDS.length} required</p>
      <p className="mt-4 text-[15px] text-[#4A5A6E]">{section.intro}</p>

      <div className="mt-6 space-y-7">
        {section.questions.map((q) => (
          <QuestionField key={q.id} q={q} value={answers[q.id]} onChange={(v) => set(q.id, v)} flagged={flag.includes(q.id)} role={portal.member.role} />
        ))}
      </div>

      <div className="mt-8 space-y-3">
        <ErrorText message={error} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          <button type="button" className={btnSecondary} onClick={() => { setError(null); setSec((s) => Math.max(0, s - 1)); }} disabled={sec === 0}>
            <ArrowLeft className="h-4 w-4" aria-hidden /> Back
          </button>
          {last ? (
            <button type="button" className={btnPrimary} onClick={submit} disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
              {portal.feedback ? "Save changes" : "Send my reflection"}
            </button>
          ) : (
            <button type="button" className={btnPrimary} onClick={next}>Next section <ArrowRight className="h-4 w-4" aria-hidden /></button>
          )}
        </div>
        {!portal.feedback && <p className="text-center text-[13px] text-[#66768A]">Your answers are saved on this device as you go.</p>}
      </div>
    </section>
  );
}

function QuestionField({ q, value, onChange, flagged, role }: { q: Question; value: Answers[string]; onChange: (v: Answers[string]) => void; flagged: boolean; role: string }) {
  const n = Number(q.id.slice(1));
  const label = q.id === "q02" ? `What did your work as ${role} mostly involve?` : q.label;
  const legend = (
    <span className="flex flex-wrap items-baseline gap-x-2">
      <span className="text-[#66768A]">{n}.</span> <span>{label}</span>
      <span className={cn("text-[12px] font-semibold uppercase tracking-wide", q.required ? "text-[#A12D2F]" : "text-[#66768A]")}>{q.required ? "Required" : "Optional"}</span>
    </span>
  );
  const wrap = cn("rounded-xl", flagged && "outline outline-2 outline-offset-4 outline-[#E56668]");

  if (q.type === "text") {
    const v = typeof value === "string" ? value : "";
    return (
      <div className={wrap}>
        <label htmlFor={q.id} className={labelCls}>{legend}</label>
        {q.hint && <p className={hintCls}>{q.hint}</p>}
        <textarea id={q.id} rows={4} maxLength={TEXT_MAX} value={v} onChange={(e) => onChange(e.target.value)} className={cn(inputCls, "resize-y")} aria-required={q.required} aria-invalid={flagged || undefined} />
        <p className="mt-1 text-right text-[12px] text-[#8593A3]">{v.length}/{TEXT_MAX}</p>
      </div>
    );
  }
  if (q.type === "rating" || q.type === "nps") {
    const vals = q.type === "nps" ? Array.from({ length: 11 }, (_, i) => i) : [1, 2, 3, 4, 5];
    return (
      <fieldset className={wrap} aria-required={q.required}>
        <legend className={labelCls}>{legend}</legend>
        <div className={cn("mt-3 grid gap-1.5", q.type === "nps" ? "grid-cols-6 sm:grid-cols-11" : "grid-cols-5")} role="radiogroup" id={q.id} tabIndex={-1}>
          {vals.map((x) => (
            <button key={x} type="button" role="radio" aria-checked={value === x} onClick={() => onChange(x)}
              className={cn("min-h-11 rounded-xl border text-[15px] font-semibold", focus,
                value === x ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#D5DBE3] bg-white text-[#2F4157] hover:border-[#2F4157]")}>
              {x}
            </button>
          ))}
        </div>
        {q.scale && <div className="mt-1.5 flex justify-between text-[12px] text-[#66768A]"><span>{vals[0]} = {q.scale[0]}</span><span>{vals[vals.length - 1]} = {q.scale[1]}</span></div>}
      </fieldset>
    );
  }
  if (q.type === "choice") {
    return (
      <fieldset className={wrap}>
        <legend className={labelCls}>{legend}</legend>
        <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" id={q.id} tabIndex={-1}>
          {q.options!.map((o) => (
            <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => onChange(value === o ? null : o)}
              className={cn("min-h-11 rounded-full border px-4 text-[14px] font-semibold", focus,
                value === o ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#D5DBE3] bg-white text-[#2F4157] hover:border-[#2F4157]")}>
              {o}
            </button>
          ))}
        </div>
      </fieldset>
    );
  }
  const arr = Array.isArray(value) ? value : [];
  return (
    <fieldset className={wrap}>
      <legend className={labelCls}>{legend}</legend>
      {q.hint && <p className={hintCls}>{q.hint}</p>}
      <div className="mt-3 flex flex-wrap gap-2" id={q.id} tabIndex={-1}>
        {q.options!.map((o) => {
          const on = arr.includes(o);
          const full = !on && arr.length >= MULTI_MAX;
          return (
            <button key={o} type="button" aria-pressed={on} disabled={full} onClick={() => onChange(on ? arr.filter((x) => x !== o) : [...arr, o])}
              className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-[14px] font-semibold disabled:opacity-40", focus,
                on ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#D5DBE3] bg-white text-[#2F4157] hover:border-[#2F4157]")}>
              {on && <Check className="h-3.5 w-3.5" aria-hidden />}{o}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Certificate
// ---------------------------------------------------------------------------------------------------------------------
function CertificateStep({ portal, onNext, onEdit }: { portal: Portal; onNext: () => void; onEdit: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const c = portal.certificate;
  if (!portal.feedback || !c) return <Notice title="Send your reflection first" body="Your certificate is ready as soon as your reflection is sent." />;
  const download = async () => {
    setBusy(true); setError(null);
    try { const { downloadCertificate } = await import("@/lib/batch3/certificate-pdf"); await downloadCertificate(c); }
    catch { setError("The download didn't start. Please try again."); }
    setBusy(false);
  };
  return (
    <section className={cn(card, "p-5 sm:p-8")} aria-labelledby="cert-title">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#E8F3EE] text-[#2E7D5B]"><Award className="h-6 w-6" aria-hidden /></span>
        <div>
          <h2 id="cert-title" className={cn(heading, "text-xl font-bold sm:text-2xl")}>Thank you, {portal.member.first_name}. Your reflection is in.</h2>
          <p className="mt-1 text-[15px] text-[#4A5A6E]">Your Certificate of Completion is ready.</p>
        </div>
      </div>
      <div className="mt-6 rounded-xl border border-[#E6E9EE] bg-[#FAFBFC] p-4 text-[15px]">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div><dt className="text-[12px] font-semibold uppercase tracking-wide text-[#66768A]">Name</dt><dd className="font-semibold">{c.full_name}</dd></div>
          <div><dt className="text-[12px] font-semibold uppercase tracking-wide text-[#66768A]">Role</dt><dd>{c.role} · {c.division}</dd></div>
          <div><dt className="text-[12px] font-semibold uppercase tracking-wide text-[#66768A]">Issued</dt><dd>{new Date(`${c.issued_on}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</dd></div>
          <div><dt className="text-[12px] font-semibold uppercase tracking-wide text-[#66768A]">Certificate ID</dt><dd className="font-mono">{c.id}</dd></div>
        </dl>
        <p className="mt-3 text-[13px] text-[#66768A]">Name, role or division wrong? Reply to the email and we&apos;ll correct it before you share it.</p>
      </div>
      <ErrorText message={error} />
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <button type="button" className={btnPrimary} onClick={download} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />} Download PDF
        </button>
        <a href={verifyUrl(c.id)} target="_blank" rel="noopener" className={btnSecondary}><ExternalLink className="h-4 w-4" aria-hidden /> Verification page</a>
        <button type="button" className={btnSecondary} onClick={onEdit}><MessageSquareText className="h-4 w-4" aria-hidden /> Edit my reflection</button>
      </div>
      <div className="mt-8 border-t border-[#E6E9EE] pt-6">
        <h3 className={cn(heading, "text-lg font-bold")}>What&apos;s next (optional)</h3>
        <p className="mt-1 text-[15px] text-[#4A5A6E]">Tell us what work you want next. We use it to match you with internships, GIF roles and other opportunities when something fits.</p>
        <button type="button" className={cn(btnPrimary, "mt-4")} onClick={onNext}><Briefcase className="h-4 w-4" aria-hidden /> Add my career preferences</button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Career preferences
// ---------------------------------------------------------------------------------------------------------------------
function prefsFrom(c: Portal["career"]): CareerPrefs {
  if (!c) return EMPTY_PREFS;
  const g = <T,>(k: string, d: T) => ((c[k] ?? d) as T);
  return {
    industries: g("industries", []), roles: g("roles", []), career_path: g("career_path", null), work_arrangements: g("work_arrangements", []),
    locations: g("locations", []), countries: g("countries", []), relocation: g("relocation", null),
    open_international: g("open_international", false), open_apac: g("open_apac", false), open_europe: g("open_europe", false),
    comp_currency: g("comp_currency", "IDR"), comp_min: c.comp_min == null ? null : Number(c.comp_min), comp_max: c.comp_max == null ? null : Number(c.comp_max),
    comp_floor: c.comp_floor == null ? null : Number(c.comp_floor), comp_period: g("comp_period", "month"),
    availability: g("availability", null), available_from: g("available_from", null), current_status: g("current_status", null),
    skills: g("skills", []), goal_short: g("goal_short", null), goal_long: g("goal_long", null),
    linkedin_url: g("linkedin_url", null), cv_url: g("cv_url", null), portfolio_url: g("portfolio_url", null), notes: g("notes", null),
    opportunity_interests: g("opportunity_interests", []),
    consents: { contact: !!c.consent_contact_at, share: !!c.consent_share_at, gif: !!c.consent_gif_at, consultation: !!c.consent_consultation_at },
    acknowledged: !!c.acknowledged_at,
  };
}

function Chips({ options, value, onChange, max }: { options: readonly string[]; value: string[]; onChange: (v: string[]) => void; max?: number }) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button key={o} type="button" aria-pressed={on} disabled={!on && !!max && value.length >= max}
            onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}
            className={cn("inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-[14px] font-semibold disabled:opacity-40", focus,
              on ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#D5DBE3] bg-white text-[#2F4157] hover:border-[#2F4157]")}>
            {on && <Check className="h-3.5 w-3.5" aria-hidden />}{o}
          </button>
        );
      })}
    </div>
  );
}

function ListInput({ id, label, hint, value, onChange, max = 10 }: { id: string; label: string; hint?: string; value: string[]; onChange: (v: string[]) => void; max?: number }) {
  const [text, setText] = useState(value.join(", "));
  return (
    <div>
      <label htmlFor={id} className={labelCls}>{label}</label>
      {hint && <p className={hintCls}>{hint}</p>}
      <input id={id} className={inputCls} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => { const l = toList(text, max); onChange(l); setText(l.join(", ")); }} />
    </div>
  );
}

function CareerForm({ portal, token, supabase, onSaved, onNext }: { portal: Portal; token: string | null; supabase: ReturnType<typeof createClient>; onSaved: () => Promise<void>; onNext: () => void }) {
  const [p, setP] = useState<CareerPrefs>(() => prefsFrom(portal.career));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(portal.career ? portal.career.updated_at : null);
  const up = <K extends keyof CareerPrefs>(k: K, v: CareerPrefs[K]) => setP((x) => ({ ...x, [k]: v }));
  const num = (s: string) => (s.trim() === "" ? null : Math.max(0, Number(s.replace(/[^\d.]/g, ""))));

  async function save() {
    setError(null);
    if (!p.acknowledged) { setError("Please tick the box to confirm you understand there's no guarantee."); return; }
    for (const [k, v] of [["LinkedIn", p.linkedin_url], ["CV", p.cv_url], ["Portfolio", p.portfolio_url]] as const) {
      if (!isHttpsUrl(v)) { setError(`${k} link needs to start with https://`); return; }
    }
    if (p.comp_min != null && p.comp_max != null && p.comp_min > p.comp_max) { setError("The minimum of your range is higher than the maximum."); return; }
    setBusy(true);
    const { error: e } = await supabase.rpc("b3_save_career", { p_token: token, p: p });
    setBusy(false);
    if (e) { setError(friendly(e.message)); return; }
    setSaved(new Date().toISOString());
    await onSaved();
  }

  return (
    <section className={cn(card, "p-5 sm:p-8")} aria-labelledby="career-title">
      <h2 id="career-title" className={cn(heading, "text-xl font-bold sm:text-2xl")}>Career preferences</h2>
      <p className="mt-2 text-[15px] text-[#4A5A6E]">Optional. Tell us what you want next so we can match you when something fits. Fill in as much or as little as you like, and update it any time with your link.</p>
      <p className="mt-3 rounded-xl border border-[#F3D19C] bg-[#FFF8EC] px-4 py-3 text-[14px] text-[#6B4A00]">{NO_GUARANTEE}</p>

      <div className="mt-6 space-y-8">
        <Group title="Opportunities you're interested in">
          <div className="grid gap-2">
            {OPPORTUNITIES.map((o) => {
              const on = p.opportunity_interests.includes(o.key);
              return (
                <label key={o.key} className={cn("flex cursor-pointer gap-3 rounded-xl border p-3.5", on ? "border-[#2F4157] bg-[#F3F6F9]" : "border-[#E6E9EE] hover:border-[#B8C2CF]")}>
                  <input type="checkbox" className="mt-1 h-4 w-4 accent-[#2F4157]" checked={on}
                    onChange={() => up("opportunity_interests", on ? p.opportunity_interests.filter((x) => x !== o.key) : [...p.opportunity_interests, o.key as OpportunityKey])} />
                  <span><span className="block text-[15px] font-semibold">{o.title}</span><span className="block text-[13px] text-[#66768A]">{o.body}</span></span>
                </label>
              );
            })}
          </div>
        </Group>

        <Group title="Field and role">
          <div><span className={labelCls}>Industries</span><Chips options={INDUSTRIES} value={p.industries} onChange={(v) => up("industries", v)} /></div>
          <ListInput id="roles" label="Roles you want" hint="Separate with commas, e.g. Marketing analyst, Project coordinator" value={p.roles} onChange={(v) => up("roles", v)} />
          <SelectField id="path" label="Career path" value={p.career_path} options={CAREER_PATHS} onChange={(v) => up("career_path", v)} />
          <ListInput id="skills" label="Your main skills" hint="Separate with commas" value={p.skills} onChange={(v) => up("skills", v)} max={15} />
        </Group>

        <Group title="Where and how">
          <div><span className={labelCls}>Work arrangement</span><Chips options={ARRANGEMENTS} value={p.work_arrangements} onChange={(v) => up("work_arrangements", v)} /></div>
          <ListInput id="locations" label="Preferred cities" hint="e.g. Jakarta, Singapore" value={p.locations} onChange={(v) => up("locations", v)} />
          <ListInput id="countries" label="Preferred countries" value={p.countries} onChange={(v) => up("countries", v)} max={15} />
          <SelectField id="reloc" label="Willing to relocate?" value={p.relocation} options={RELOCATION} onChange={(v) => up("relocation", v)} />
          <div className="space-y-2">
            <span className={labelCls}>Open to work abroad</span>
            {([["open_international", "Anywhere outside Indonesia"], ["open_apac", "Asia-Pacific"], ["open_europe", "Europe"]] as const).map(([k, l]) => (
              <label key={k} className="flex items-center gap-2.5 text-[15px]"><input type="checkbox" className="h-4 w-4 accent-[#2F4157]" checked={p[k]} onChange={(e) => up(k, e.target.checked)} />{l}</label>
            ))}
          </div>
        </Group>

        <Group title="Pay and availability">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SelectField id="cur" label="Currency" value={p.comp_currency} options={CURRENCIES} onChange={(v) => up("comp_currency", v)} />
            <div><label htmlFor="cmin" className={labelCls}>From</label><input id="cmin" inputMode="decimal" className={inputCls} value={p.comp_min ?? ""} onChange={(e) => up("comp_min", num(e.target.value))} /></div>
            <div><label htmlFor="cmax" className={labelCls}>To</label><input id="cmax" inputMode="decimal" className={inputCls} value={p.comp_max ?? ""} onChange={(e) => up("comp_max", num(e.target.value))} /></div>
            <SelectField id="per" label="Per" value={p.comp_period} options={PERIODS} onChange={(v) => up("comp_period", v)} />
          </div>
          <div className="sm:max-w-xs"><label htmlFor="cfloor" className={labelCls}>Lowest you would accept <span className="font-normal text-[#66768A]">(optional)</span></label><input id="cfloor" inputMode="decimal" className={inputCls} value={p.comp_floor ?? ""} onChange={(e) => up("comp_floor", num(e.target.value))} /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField id="avail" label="Available" value={p.availability} options={AVAILABILITY} onChange={(v) => up("availability", v)} />
            <div><label htmlFor="from" className={labelCls}>From date <span className="font-normal text-[#66768A]">(optional)</span></label><input id="from" type="date" className={inputCls} value={p.available_from ?? ""} onChange={(e) => up("available_from", e.target.value || null)} /></div>
          </div>
          <SelectField id="status" label="Current status" value={p.current_status} options={CURRENT_STATUS} onChange={(v) => up("current_status", v)} />
        </Group>

        <Group title="Goals and links">
          <TextField id="gs" label="Goal for the next 12 months" value={p.goal_short} onChange={(v) => up("goal_short", v)} max={1500} />
          <TextField id="gl" label="Where you want to be in 3–5 years" value={p.goal_long} onChange={(v) => up("goal_long", v)} max={1500} />
          {([["linkedin_url", "LinkedIn profile"], ["cv_url", "CV link (Google Drive or similar)"], ["portfolio_url", "Portfolio link"]] as const).map(([k, l]) => (
            <div key={k}><label htmlFor={k} className={labelCls}>{l}</label><input id={k} type="url" placeholder="https://" className={inputCls} value={p[k] ?? ""} onChange={(e) => up(k, e.target.value.trim() || null)} /></div>
          ))}
          <TextField id="notes" label="Anything else we should know" value={p.notes} onChange={(v) => up("notes", v)} max={2000} />
        </Group>

        <Group title="Your permissions">
          <p className="text-[14px] text-[#66768A]">Each one is separate and optional. Untick to withdraw.</p>
          {CONSENTS.map((c) => (
            <label key={c.key} className="flex gap-2.5 text-[15px]"><input type="checkbox" className="mt-1 h-4 w-4 accent-[#2F4157]" checked={p.consents[c.key as ConsentKey]} onChange={(e) => up("consents", { ...p.consents, [c.key]: e.target.checked })} />{c.label}</label>
          ))}
          <label className="flex gap-2.5 rounded-xl border border-[#D5DBE3] p-3 text-[15px] font-semibold">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-[#2F4157]" checked={p.acknowledged} onChange={(e) => up("acknowledged", e.target.checked)} />
            I understand that registering my preferences doesn&apos;t guarantee anything. (Required to save)
          </label>
        </Group>
      </div>

      <div className="mt-8 space-y-3">
        <ErrorText message={error} />
        {saved && !error && <p role="status" className="text-sm text-[#2E7D5B]">Saved {new Date(saved).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}.</p>}
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
          <button type="button" className={btnPrimary} onClick={save} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />} Save preferences</button>
          <button type="button" className={btnSecondary} onClick={onNext}><Linkedin className="h-4 w-4" aria-hidden /> LinkedIn recommendation</button>
        </div>
      </div>
    </section>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return <fieldset className="space-y-4"><legend className={cn(heading, "mb-1 text-[17px] font-bold")}>{title}</legend>{children}</fieldset>;
}
function SelectField({ id, label, value, options, onChange }: { id: string; label: string; value: string | null; options: readonly string[]; onChange: (v: string | null) => void }) {
  return (
    <div>
      <label htmlFor={id} className={labelCls}>{label}</label>
      <select id={id} className={inputCls} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">Choose…</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
}
function TextField({ id, label, value, onChange, max, required }: { id: string; label: string; value: string | null; onChange: (v: string | null) => void; max: number; required?: boolean }) {
  return (
    <div>
      <label htmlFor={id} className={labelCls}>{label}{required && <span className="ml-2 text-[12px] font-semibold uppercase tracking-wide text-[#A12D2F]">Required</span>}</label>
      <textarea id={id} rows={3} maxLength={max} className={cn(inputCls, "resize-y")} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} aria-required={required} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// LinkedIn recommendation
// ---------------------------------------------------------------------------------------------------------------------
function LinkedInForm({ portal, token, supabase, onSaved }: { portal: Portal; token: string | null; supabase: ReturnType<typeof createClient>; onSaved: () => Promise<void> }) {
  const l = portal.linkedin;
  const locked = !!l && ["approved", "rejected", "completed"].includes(l.status);
  const [f, setF] = useState({
    profile_url: l?.profile_url ?? "", role_text: l?.role_text ?? `${portal.member.role}, ${portal.member.division}`,
    contributions: l?.contributions ?? "", projects: l?.projects ?? "", skills: (l?.skills ?? []).join(", "), achievements: l?.achievements ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function send(withdraw = false) {
    setError(null); setDone(null);
    if (!withdraw) {
      if (!isLinkedInUrl(f.profile_url.trim())) { setError("Use your LinkedIn profile link, like https://www.linkedin.com/in/your-name"); return; }
      if (!f.role_text.trim() || !f.contributions.trim()) { setError("Please fill in your role and your main contributions."); return; }
    }
    setBusy(true);
    const payload = withdraw ? { withdraw: true } : { ...f, profile_url: f.profile_url.trim(), skills: toList(f.skills, 15) };
    const { error: e } = await supabase.rpc("b3_request_linkedin", { p_token: token, p: payload });
    setBusy(false);
    if (e) { setError(friendly(e.message)); return; }
    setDone(withdraw ? "Request withdrawn." : "Request sent. The founder will review it.");
    await onSaved();
  }

  const statusText: Record<string, string> = {
    requested: "Waiting for the founder's review.", approved: "Approved. The founder will write it on LinkedIn.",
    rejected: "The founder can't write this one. Reply to the email if you'd like to talk about it.", completed: "Done. Check your LinkedIn profile.", withdrawn: "Withdrawn.",
  };

  return (
    <section className={cn(card, "p-5 sm:p-8")} aria-labelledby="li-title">
      <h2 id="li-title" className={cn(heading, "text-xl font-bold sm:text-2xl")}>LinkedIn recommendation</h2>
      <p className="mt-2 text-[15px] text-[#4A5A6E]">Optional. Ask the founder for a LinkedIn recommendation. The founder reads each request and writes any recommendation personally on LinkedIn. It isn&apos;t automatic, and it can take a few weeks.</p>
      {l && <p className="mt-3 rounded-xl bg-[#F3F6F9] px-4 py-3 text-[14px]"><strong>Status:</strong> {statusText[l.status] ?? l.status}</p>}

      <div className="mt-6 space-y-5">
        <div><label htmlFor="li-url" className={labelCls}>Your LinkedIn profile link <span className="ml-2 text-[12px] font-semibold uppercase tracking-wide text-[#A12D2F]">Required</span></label>
          <input id="li-url" type="url" disabled={locked} placeholder="https://www.linkedin.com/in/your-name" className={inputCls} value={f.profile_url} onChange={(e) => setF({ ...f, profile_url: e.target.value })} /></div>
        <div><label htmlFor="li-role" className={labelCls}>Your role in Batch 3 <span className="ml-2 text-[12px] font-semibold uppercase tracking-wide text-[#A12D2F]">Required</span></label>
          <input id="li-role" disabled={locked} maxLength={160} className={inputCls} value={f.role_text} onChange={(e) => setF({ ...f, role_text: e.target.value })} /></div>
        {([["contributions", "Your main contributions", true], ["projects", "Projects you worked on", false], ["achievements", "Results or achievements", false]] as const).map(([k, label, req]) => (
          <div key={k}><label htmlFor={`li-${k}`} className={labelCls}>{label}{req && <span className="ml-2 text-[12px] font-semibold uppercase tracking-wide text-[#A12D2F]">Required</span>}</label>
            <textarea id={`li-${k}`} disabled={locked} rows={3} maxLength={3000} className={cn(inputCls, "resize-y")} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>
        ))}
        <div><label htmlFor="li-skills" className={labelCls}>Skills to mention</label><p className={hintCls}>Separate with commas</p>
          <input id="li-skills" disabled={locked} className={inputCls} value={f.skills} onChange={(e) => setF({ ...f, skills: e.target.value })} /></div>
      </div>
      <div className="mt-8 space-y-3">
        <ErrorText message={error} />
        {done && <p role="status" className="text-sm text-[#2E7D5B]">{done}</p>}
        {!locked && (
          <div className="flex flex-col gap-3 sm:flex-row">
            <button type="button" className={btnPrimary} onClick={() => send(false)} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Linkedin className="h-4 w-4" aria-hidden />} {l && l.status === "requested" ? "Update request" : "Send request"}</button>
            {l?.status === "requested" && <button type="button" className={btnSecondary} onClick={() => send(true)} disabled={busy}>Withdraw request</button>}
          </div>
        )}
      </div>
    </section>
  );
}
