"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Loader2 } from "lucide-react";
import { DashboardPage, type DashboardCtx } from "@/components/dashboard/DashboardPage";
import { ErrorState, LoadingState, Notice, PageHeader } from "@/components/dashboard/PageStates";
import { btnPrimary, btnSecondary, card, inputClass, labelClass } from "@/components/dashboard/ui";
import { cn } from "@/lib/utils";
import {
  AVAILABILITY, CONFIDENCE, COUNTRIES, DURATIONS, EDUCATION, ENGLISH_LEVELS, INDUSTRIES, ROLES, STEPUP_DASHBOARD, STEPUP_PATH, WORK_MODES,
  GUARANTEE_TERMS_PATH, earlyBirdActive, earlyBirdPrice, idr, type StepUpCohort, type StepUpPackage,
} from "@/lib/stepup/content";

// Step Up registration (PRD §Registration): 6 short steps, saved to the server after each one (stepup_save_registration),
// so the learner can leave and resume. Submitting records consent (stepup_submit_registration). The price is computed by
// the server when the order is created; this page only shows it.
type Answers = Record<string, string | string[]>;
type Reg = { id: string; status: string; current_step: number; answers: Answers; package_code: string | null };

const STEPS = ["About you", "Education", "English", "Career goals", "Preferences", "Package & consent"];

export default function StepUpRegisterPage() {
  return <DashboardPage>{(ctx) => <Suspense fallback={<LoadingState />}><Register ctx={ctx} /></Suspense>}</DashboardPage>;
}

function Register({ ctx }: { ctx: DashboardCtx }) {
  const { supabase, user, profile } = ctx;
  const router = useRouter();
  const params = useSearchParams();
  const [state, setState] = useState<"loading" | "closed" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [cohort, setCohort] = useState<StepUpCohort | null>(null);
  const [packages, setPackages] = useState<StepUpPackage[]>([]);
  const [reg, setReg] = useState<Reg | null>(null);
  const [a, setA] = useState<Answers>({});
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [consent, setConsent] = useState({ terms: false, data: false, comms: false, matching: true, marketing: false });

  useEffect(() => {
    let live = true;
    (async () => {
      const { data: s } = await supabase.from("stepup_settings").select("registration_open, current_cohort_id").eq("id", true).maybeSingle();
      const [{ data: c }, { data: p }] = await Promise.all([
        s?.current_cohort_id ? supabase.from("stepup_cohorts").select("*").eq("id", s.current_cohort_id).maybeSingle() : Promise.resolve({ data: null }),
        supabase.from("stepup_packages").select("code, name, tagline, price_idr, benefits, elco_pro_months, sort").eq("active", true).order("sort"),
      ]);
      if (!live) return;
      if (!c) { setState("closed"); return; }
      const { data: r } = await supabase.from("stepup_registrations").select("id, status, current_step, answers, package_code").eq("user_id", user.id).eq("cohort_id", c.id).maybeSingle();
      if (!live) return;
      // Closed registration: an existing registration can still be finished; staff can preview the form.
      if (!s?.registration_open && !r) {
        const { data: staff } = await supabase.rpc("stepup_staff", { p_level: "view" });
        if (!live) return;
        if (!staff) { setState("closed"); return; }
      }
      if (r && !["draft", "submitted"].includes(r.status)) { router.replace(STEPUP_DASHBOARD); return; }
      setCohort(c as StepUpCohort);
      setPackages((p ?? []) as StepUpPackage[]);
      const answers: Answers = { full_name: profile.display_name ?? "", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, country: "Indonesia", ...(r?.answers ?? {}) };
      const pick = params.get("package");
      if (pick && ["starter", "professional", "elite", "guarantee"].includes(pick)) answers.package = pick;
      else if (r?.package_code) answers.package = r.package_code;
      setA(answers);
      setReg(r as Reg | null);
      setStep(Math.min(Math.max(r?.current_step ?? 1, 1), 6));
      setState("ready");
    })().catch((e) => { if (live) { setError((e as Error).message); setState("error"); } });
    return () => { live = false; };
  }, [supabase, user.id, profile.display_name, params, router]);

  const set = (k: string, v: string | string[]) => setA((x) => ({ ...x, [k]: v }));
  const str = (k: string) => (typeof a[k] === "string" ? (a[k] as string) : "");
  const list = (k: string) => (Array.isArray(a[k]) ? (a[k] as string[]) : []);
  const toggle = (k: string, v: string, max = 5) => { const l = list(k); set(k, l.includes(v) ? l.filter((x) => x !== v) : l.length >= max ? l : [...l, v]); };

  const problem = useMemo(() => {
    if (step === 1) {
      if (str("full_name").trim().length < 2) return "Enter your full name.";
      if (!/^\+?[0-9][0-9 \-]{7,18}$/.test(str("whatsapp").trim())) return "Enter a WhatsApp number with country code, e.g. +62 812 3456 7890.";
      if (!str("country")) return "Choose your country.";
    }
    if (step === 2 && !str("education_status")) return "Choose your education status.";
    if (step === 3 && !str("english_level")) return "Choose the description closest to your English.";
    if (step === 4 && list("industries").length === 0) return "Choose at least one industry.";
    if (step === 5 && !str("work_mode")) return "Choose a work mode.";
    if (step === 6) {
      if (!str("package")) return "Choose a package.";
      if (!consent.terms || !consent.data || !consent.comms) return "Please accept the three required items.";
    }
    return "";
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, a, consent]);

  async function save(next: number) {
    if (!cohort) return;
    setBusy(true); setMsg("");
    const { data, error } = await supabase.rpc("stepup_save_registration", { p_cohort: cohort.id, p_step: Math.min(next, 6), p_answers: a });
    setBusy(false);
    if (error) { setMsg(error.message.includes("registration_closed") ? "Registration is closed right now." : "Couldn't save. Check your connection and try again."); return false; }
    setReg(data as Reg);
    return true;
  }

  async function next() {
    if (problem) { setMsg(problem); return; }
    if (await save(step + 1)) { setStep((s) => Math.min(s + 1, 6)); window.scrollTo({ top: 0, behavior: "smooth" }); }
  }

  async function submit() {
    if (problem) { setMsg(problem); return; }
    if (!(await save(6)) || !reg) return;
    setBusy(true);
    const { error } = await supabase.rpc("stepup_submit_registration", {
      p_id: reg.id, p_package: str("package"), p_terms: consent.terms, p_data: consent.data, p_comms: consent.comms, p_matching: consent.matching, p_marketing: consent.marketing,
    });
    setBusy(false);
    if (error) {
      const field = /invalid: (\w+)/.exec(error.message)?.[1];
      setMsg(field ? `Please check: ${field.replace(/_/g, " ")}.` : "Couldn't submit your registration. Please try again.");
      return;
    }
    router.push(`${STEPUP_DASHBOARD}?registered=1`);
  }

  if (state === "loading") return <LoadingState />;
  if (state === "error") return <ErrorState message={error} onRetry={() => window.location.reload()} />;
  if (state === "closed") {
    return (
      <div className="iels-page iels-page--form">
        <PageHeader title="Step Up registration" />
        <Notice testId="stepup-reg-closed">Registration isn&apos;t open yet. <Link href={`${STEPUP_PATH}#notify`} className="font-semibold underline">Get notified</Link> when it opens.</Notice>
      </div>
    );
  }
  const eb = earlyBirdActive(cohort);

  return (
    <div className="iels-page iels-page--form" data-testid="stepup-register">
      <PageHeader title="Register for Step Up" description={cohort ? `${cohort.name} · your answers save after every step` : undefined} />
      <ol className="mb-6 grid grid-cols-6 gap-1.5" aria-label="Registration steps">
        {STEPS.map((s, i) => (
          <li key={s} className="min-w-0">
            <span className={cn("block h-1.5 rounded-full", i + 1 <= step ? "bg-[#2F4157]" : "bg-[#E3E7ED]")} />
            <span className={cn("mt-1.5 hidden truncate text-sm sm:block", i + 1 === step ? "font-semibold text-[#2F4157]" : "text-[#2F4157]/55")} aria-current={i + 1 === step ? "step" : undefined}>{s}</span>
          </li>
        ))}
      </ol>

      <div className={cn(card, "space-y-6 p-5 md:p-7")}>
        <h2 className="text-2xl font-bold">Step {step} of 6 · {STEPS[step - 1]}</h2>
        {step === 1 && (
          <>
            <Field label="Full name"><input className={inputClass} value={str("full_name")} onChange={(e) => set("full_name", e.target.value)} autoComplete="name" maxLength={120} /></Field>
            <Field label="WhatsApp number" hint="With country code. We use it for programme reminders only."><input className={inputClass} value={str("whatsapp")} onChange={(e) => set("whatsapp", e.target.value)} inputMode="tel" autoComplete="tel" placeholder="+62 812 3456 7890" maxLength={22} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Country"><input className={inputClass} value={str("country")} onChange={(e) => set("country", e.target.value)} autoComplete="country-name" maxLength={60} /></Field>
              <Field label="City"><input className={inputClass} value={str("city")} onChange={(e) => set("city", e.target.value)} autoComplete="address-level2" maxLength={80} /></Field>
            </div>
            <Field label="Time zone" hint="Session times are shown in this zone."><input className={inputClass} value={str("timezone")} onChange={(e) => set("timezone", e.target.value)} maxLength={60} /></Field>
          </>
        )}
        {step === 2 && (
          <>
            <Choice label="Education status" options={EDUCATION} value={str("education_status")} onChange={(v) => set("education_status", v)} />
            <Field label="University or institution (optional)"><input className={inputClass} value={str("institution")} onChange={(e) => set("institution", e.target.value)} maxLength={160} /></Field>
            <Field label="Major or field of study (optional)"><input className={inputClass} value={str("major")} onChange={(e) => set("major", e.target.value)} maxLength={120} /></Field>
          </>
        )}
        {step === 3 && (
          <>
            <fieldset>
              <legend className={labelClass}>Which sounds most like your English?</legend>
              <div className="grid gap-2">
                {ENGLISH_LEVELS.map(([v, d]) => <Radio key={v} name="english_level" checked={str("english_level") === v} onChange={() => set("english_level", v)} label={d} />)}
              </div>
            </fieldset>
            <Choice label="How do you feel about speaking English in an interview?" options={CONFIDENCE} value={str("confidence")} onChange={(v) => set("confidence", v)} />
            <Field label="Have you taken an English test? (optional)" hint="For example IELTS 6.0 or TOEFL ITP 520."><input className={inputClass} value={str("english_test")} onChange={(e) => set("english_test", e.target.value)} maxLength={80} /></Field>
          </>
        )}
        {step === 4 && (
          <>
            <Multi label="Industries you're interested in (up to 3)" options={INDUSTRIES} values={list("industries")} onToggle={(v) => toggle("industries", v, 3)} />
            <Multi label="Roles you'd like (up to 3)" options={ROLES} values={list("roles")} onToggle={(v) => toggle("roles", v, 3)} />
            <Field label="Your career goal in one or two sentences (optional)"><textarea className={cn(inputClass, "min-h-[96px]")} value={str("career_goal")} onChange={(e) => set("career_goal", e.target.value)} maxLength={600} /></Field>
          </>
        )}
        {step === 5 && (
          <>
            <fieldset>
              <legend className={labelClass}>Work mode</legend>
              <div className="flex flex-wrap gap-2">{WORK_MODES.map(([v, l]) => <Pill key={v} on={str("work_mode") === v} onClick={() => set("work_mode", v)}>{l}</Pill>)}</div>
            </fieldset>
            <Multi label="Countries you'd consider (up to 4)" options={COUNTRIES} values={list("countries")} onToggle={(v) => toggle("countries", v, 4)} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Choice label="Availability" options={AVAILABILITY} value={str("availability")} onChange={(v) => set("availability", v)} />
              <Choice label="Internship length" options={DURATIONS} value={str("duration")} onChange={(v) => set("duration", v)} />
            </div>
            <Field label="Earliest start date (optional)"><input type="date" className={inputClass} value={str("start_date")} onChange={(e) => set("start_date", e.target.value)} /></Field>
            <Field label="LinkedIn profile (optional)"><input className={inputClass} value={str("linkedin")} onChange={(e) => set("linkedin", e.target.value)} placeholder="https://www.linkedin.com/in/…" maxLength={200} /></Field>
          </>
        )}
        {step === 6 && (
          <>
            <fieldset>
              <legend className={labelClass}>Package</legend>
              <div className="grid gap-3">
                {packages.map((p) => (
                  <label key={p.code} className={cn("flex cursor-pointer gap-3 rounded-xl border p-4", p.code === "guarantee" ? "order-first border-2 border-[#C98A1B] bg-[#FFF8EA]" : str("package") === p.code ? "border-[#2F4157] bg-[#F6F8FB]" : "border-[#E3E7ED]")} data-testid={`stepup-pick-${p.code}`}>
                    <input type="radio" name="package" className="mt-1.5" checked={str("package") === p.code} onChange={() => { set("package", p.code); setConsent((c) => ({ ...c, terms: false })); }} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-lg font-bold">{p.name}{p.code === "guarantee" && <span className="ml-2 rounded-full bg-[#1A2534] px-2.5 py-0.5 align-middle text-xs font-semibold text-[#FFD27A]">Internship guarantee*</span>}</span>
                        <span className="text-lg font-bold">{eb && cohort ? <>{idr(earlyBirdPrice(p.price_idr, cohort.early_bird_percent))} <s className="text-base font-normal text-[#2F4157]/50">{idr(p.price_idr)}</s></> : idr(p.price_idr)}</span>
                      </span>
                      <span className="mt-1 block text-base text-[#2F4157]/70">{p.benefits.slice(0, 4).join(" · ")}</span>
                    </span>
                  </label>
                ))}
              </div>
              {packages.some((p) => p.code === "guarantee") && <p className="mt-2 text-xs text-[#2F4157]/60">*For top performers. <Link href={GUARANTEE_TERMS_PATH} target="_blank" className="underline">Terms apply</Link>.</p>}
              <p className="mt-2 text-sm text-[#2F4157]/60">The final price is confirmed when you start the payment{eb ? ", including the early-bird discount while it lasts" : ""}.</p>
            </fieldset>
            <fieldset className="space-y-3">
              <legend className={labelClass}>Agreements</legend>
              <Check2 checked={consent.terms} onChange={(v) => setConsent((c) => ({ ...c, terms: v }))} required>
                I accept the <Link href="/terms-of-service" target="_blank" className="font-semibold underline">IELSco terms</Link> {str("package") === "guarantee"
                  ? <>and the <Link href={GUARANTEE_TERMS_PATH} target="_blank" className="font-semibold underline">Guarantee Track terms</Link>, including which fee is refundable and when.</>
                  : <>and understand Step Up does not guarantee an internship, job or salary.</>}
              </Check2>
              <Check2 checked={consent.data} onChange={(v) => setConsent((c) => ({ ...c, data: v }))} required>
                IELSco may use my answers to run the programme, as described in the <Link href="/privacy-policy" target="_blank" className="font-semibold underline">privacy policy</Link>.
              </Check2>
              <Check2 checked={consent.comms} onChange={(v) => setConsent((c) => ({ ...c, comms: v }))} required>I agree to receive programme messages by email and WhatsApp.</Check2>
              <Check2 checked={consent.matching} onChange={(v) => setConsent((c) => ({ ...c, matching: v }))}>Use my profile to match me with opportunities. Nothing is shared with an employer without my permission for that application.</Check2>
              <Check2 checked={consent.marketing} onChange={(v) => setConsent((c) => ({ ...c, marketing: v }))}>Send me news about other IELSco programmes (optional).</Check2>
            </fieldset>
          </>
        )}

        {msg && <p className="rounded-xl bg-[#FDECEC] px-4 py-3 text-base text-[#9B2C2C]" role="alert">{msg}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E3E7ED] pt-5">
          {step > 1 ? <button type="button" className={btnSecondary} onClick={() => setStep((s) => s - 1)} disabled={busy}><ArrowLeft size={16} /> Back</button> : <Link href={STEPUP_PATH} className={btnSecondary}>About Step Up</Link>}
          {step < 6
            ? <button type="button" className={btnPrimary} onClick={next} disabled={busy} data-testid="stepup-next">{busy ? <Loader2 className="animate-spin" size={16} /> : null} Save and continue <ArrowRight size={16} /></button>
            : <button type="button" className={btnPrimary} onClick={submit} disabled={busy} data-testid="stepup-submit">{busy ? <Loader2 className="animate-spin" size={16} /> : <Check size={16} />} Submit registration</button>}
        </div>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="block"><span className={labelClass}>{label}</span>{children}{hint && <span className="mt-1.5 block text-sm text-[#2F4157]/60">{hint}</span>}</label>;
}
function Choice({ label, options, value, onChange }: { label: string; options: readonly string[]; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block"><span className={labelClass}>{label}</span>
      <select className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}><option value="">Choose…</option>{options.map((o) => <option key={o}>{o}</option>)}</select>
    </label>
  );
}
function Radio({ name, checked, onChange, label }: { name: string; checked: boolean; onChange: () => void; label: string }) {
  return <label className={cn("flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-base", checked ? "border-[#2F4157] bg-[#F6F8FB]" : "border-[#E3E7ED]")}><input type="radio" name={name} checked={checked} onChange={onChange} />{label}</label>;
}
function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className={cn("rounded-full border px-4 py-2 text-base", on ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#E3E7ED] bg-white text-[#2F4157]")}>{children}</button>;
}
function Multi({ label, options, values, onToggle }: { label: string; options: readonly string[]; values: string[]; onToggle: (v: string) => void }) {
  return <fieldset><legend className={labelClass}>{label}</legend><div className="flex flex-wrap gap-2">{options.map((o) => <Pill key={o} on={values.includes(o)} onClick={() => onToggle(o)}>{o}</Pill>)}</div></fieldset>;
}
function Check2({ checked, onChange, required, children }: { checked: boolean; onChange: (v: boolean) => void; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer gap-3 text-base text-[#2F4157]">
      <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}{required && <span className="text-[#9B2C2C]"> *</span>}</span>
    </label>
  );
}
