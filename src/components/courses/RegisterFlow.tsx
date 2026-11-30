"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, CalendarDays, Check, ClipboardCheck, CreditCard, Lock, Users } from "lucide-react";
import { btnAccent, btnPrimary, btnSecondary, card, fieldInput, fieldLabel, focusRing } from "@/components/site/ui";
import { cn } from "@/lib/utils";
import { idr } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { groupsFor, payOnline, useCourseConfig, type Cohort } from "@/components/ielscourse/checkout";
import { PACKAGES, PUBLIC_SESSIONS_PER_MONTH, monthContents, pkg, type ProductId } from "./products";
import { LEVELS, LEVEL_NAME, LEVEL_SELF_CHECK, TRANSITIONS, transition, transitionFor, type Level, type Transition } from "./cefr";
import { Placement } from "./Placement";
import type { PlacementResult } from "./placementQuestions";

// IELScourse registration: Level → Goals → Package & class → Your details → Order summary → Midtrans.
// The draft is kept in this browser (localStorage) so a learner who signs in or creates an account mid-way comes back to
// the same step; it is cleared once the registration is saved. Nothing here decides a price: the summary shows the plan
// price from the server and checkout charges what Postgres says.

const KEY = "ielscourse-registration-draft-v1";
const PURPOSES = [["study", "Study / Academic"], ["work", "Work / Career"], ["daily", "Daily communication"], ["personal", "Personal development"], ["other", "Other"]] as const;
const SKILLS = [["speaking", "Speaking"], ["listening", "Listening"], ["reading", "Reading"], ["writing", "Writing"], ["grammar", "Grammar"], ["overall", "Overall English"]] as const;
const STEPS = ["Your level", "Your goal", "Package & class", "Your details", "Summary"];

type Purpose = (typeof PURPOSES)[number][0];
type Skill = (typeof SKILLS)[number][0];
interface Draft {
  step: number; level: Level | "unsure" | null; placement: { level: Level; score: number } | null; transition: Transition | null;
  purpose: Purpose | null; purposeOther: string; skill: Skill | null; product: ProductId | null; cohortId: string | null; schedule: string;
  fullName: string; email: string; whatsapp: string;
}
const EMPTY: Draft = { step: 0, level: null, placement: null, transition: null, purpose: null, purposeOther: "", skill: null, product: null, cohortId: null, schedule: "", fullName: "", email: "", whatsapp: "" };
const day = (d: string) => new Date(d.length === 10 ? `${d}T00:00:00Z` : d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const WA_RE = /^\+?[0-9][0-9 ()-]{6,22}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function Choice({ checked, onClick, children, testId }: { checked: boolean; onClick: () => void; children: React.ReactNode; testId?: string }) {
  return (
    <button type="button" role="radio" aria-checked={checked} onClick={onClick} data-testid={testId}
      className={cn("flex w-full items-start gap-3 rounded-[14px] border p-4 text-left text-[15px] transition-colors", focusRing,
        checked ? "border-[#2F4157] bg-[#F4F6F9]" : "border-[#E6E9EE] bg-white hover:border-[#C9D1DC]")}>
      <span className={cn("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border", checked ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#C9D1DC]")}>{checked && <Check size={12} aria-hidden="true" />}</span>
      <span className="flex-1">{children}</span>
    </button>
  );
}

export function RegisterFlow() {
  const params = useSearchParams();
  const { cfg } = useCourseConfig();
  const [d, setD] = useState<Draft>(EMPTY);
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [placing, setPlacing] = useState(false);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<null | "waitlisted" | "registered">(null);

  // Restore a draft (resume after sign-in), then apply ?package= / ?level= / ?placement=1 from the page that sent them here.
  useEffect(() => {
    let draft = EMPTY;
    try { const raw = localStorage.getItem(KEY); if (raw) draft = { ...EMPTY, ...JSON.parse(raw) }; } catch { /* ignore */ }
    if (params.get("resume") !== "1") draft = { ...draft, step: 0 };
    const p = params.get("package"), l = params.get("level");
    if (p && ["collective", "studio", "one"].includes(p)) draft = { ...draft, product: p as ProductId, cohortId: draft.product === p ? draft.cohortId : null };
    if (l && (LEVELS as string[]).includes(l)) draft = { ...draft, level: l as Level, transition: transitionFor(l as Level) };
    if (params.get("placement") === "1") { draft = { ...draft, level: "unsure" }; setPlacing(true); }
    setD(draft);
    setReady(true);
    const sb = createClient();
    sb.auth.getUser().then(async ({ data }) => {
      const u = data.user;
      setSignedIn(!!u);
      if (!u) return;
      const { data: prof } = await sb.from("users").select("full_name, phone").eq("id", u.id).maybeSingle();
      setD((x) => ({ ...x, email: x.email || u.email || "", fullName: x.fullName || prof?.full_name || "", whatsapp: x.whatsapp || prof?.phone || "" }));
    }).catch(() => setSignedIn(false));
  }, [params]);
  useEffect(() => { if (ready && !done) try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage full or blocked */ } }, [d, ready, done]);

  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  const go = (step: number) => { set({ step }); setErr(""); window.scrollTo({ top: 0, behavior: "smooth" }); };

  const groups = useMemo(() => {
    if (!cfg || !d.product) return { match: [] as Cohort[], other: [] as Cohort[] };
    const all = groupsFor(cfg.cohorts, d.product).filter((c) => c.seats_left > 0);
    return { match: all.filter((c) => c.level === d.transition), other: all.filter((c) => c.level !== d.transition) };
  }, [cfg, d.product, d.transition]);
  const cohort = cfg?.cohorts.find((c) => c.id === d.cohortId) ?? null;
  const plan = cfg?.plans.find((p) => p.product === d.product);
  const priceIdr = plan?.price_idr ?? (d.product ? pkg(d.product).priceIdr : 0);
  const online = !!cfg?.checkout.enabled;

  const valid = [
    !!d.level && !!d.transition,
    !!d.purpose && !!d.skill && (d.purpose !== "other" || d.purposeOther.trim().length > 1),
    !!d.product && (!!d.cohortId || d.schedule.trim().length > 2),
    d.fullName.trim().length > 1 && EMAIL_RE.test(d.email.trim()) && WA_RE.test(d.whatsapp.trim()),
  ];

  async function submit() {
    setBusy(true); setErr("");
    try {
      const waitlist = !cohort;
      const r = await fetch("/api/ielscourse/registrations", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: d.fullName.trim(), email: d.email.trim(), whatsapp: d.whatsapp.trim(), current_level: d.level,
          placement_level: d.placement?.level ?? null, placement_score: d.placement?.score ?? null, transition: d.transition,
          purpose: d.purpose, purpose_other: d.purpose === "other" ? d.purposeOther.trim() : null, main_skill: d.skill, package: d.product,
          preferred_schedule: d.schedule.trim() || null, waitlist,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || "Couldn't save your registration. Please try again.");
      if (waitlist || !online) {
        localStorage.removeItem(KEY);
        setDone(waitlist ? "waitlisted" : "registered");
        setBusy(false);
        return;
      }
      localStorage.removeItem(KEY);
      await payOnline({ product: d.product!, cohort_id: cohort!.id, registration_id: j.registration.id });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  if (!ready) return <div className="min-h-[60vh]" aria-busy="true" />;
  if (done) {
    return (
      <div className={cn(card, "mx-auto max-w-[640px] p-7 text-center sm:p-10")} data-testid={`register-done-${done}`} role="status">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#E7F3EC] text-[#2D7A58]"><Check size={28} aria-hidden="true" /></span>
        <h2 className="mt-5 text-[28px] font-extrabold text-[#1A2534]">{done === "waitlisted" ? "You're on the waiting list" : "Registration received"}</h2>
        <p className="mt-3 text-[16px] text-[#2F4157]/80">
          {done === "waitlisted"
            ? `We'll message you on WhatsApp when a ${transition(d.transition!).label} class for ${pkg(d.product!).name} opens. You pay nothing until then.`
            : "Online payment is opening soon. The IELSco team will confirm your class and payment with you on WhatsApp."}
        </p>
        <Link href="/dashboard/courses" className={cn(btnPrimary, "mt-7")}>Go to My Courses</Link>
      </div>
    );
  }

  const t = d.transition ? transition(d.transition) : null;
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_320px]" data-testid="register-flow">
      <div>
        <ol className="flex flex-wrap gap-x-5 gap-y-2 text-[14px]" aria-label="Registration steps">
          {STEPS.map((s, i) => (
            <li key={s} className={cn("flex items-center gap-2", i === d.step ? "font-semibold text-[#1A2534]" : i < d.step ? "text-[#2D7A58]" : "text-[#2F4157]/50")} aria-current={i === d.step ? "step" : undefined}>
              <span className={cn("flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-bold", i === d.step ? "bg-[#2F4157] text-white" : i < d.step ? "bg-[#E7F3EC] text-[#2D7A58]" : "bg-[#EEF2F7]")}>{i < d.step ? <Check size={12} aria-hidden="true" /> : i + 1}</span>{s}
            </li>
          ))}
        </ol>

        <div className="mt-8">
          {d.step === 0 && (
            <section aria-labelledby="s0">
              <h2 id="s0" className="text-[26px] font-extrabold text-[#1A2534]">What is your English level now?</h2>
              <p className="mt-2 text-[16px] text-[#2F4157]/75">Choose the description closest to you. Not sure? Take the placement check.</p>
              {placing ? (
                <div className="mt-6"><Placement onCancel={() => { setPlacing(false); set({ level: null }); }} onDone={(r: PlacementResult) => {
                  setPlacing(false); set({ level: "unsure", placement: { level: r.level, score: r.score }, transition: transitionFor(r.level) });
                }} /></div>
              ) : (
                <>
                  <div className="mt-6 grid gap-2.5" role="radiogroup" aria-label="Current English level">
                    {LEVELS.map((l) => (
                      <Choice key={l} checked={d.level === l} onClick={() => set({ level: l, placement: null, transition: transitionFor(l) })} testId={`level-${l}`}>
                        <span className="font-semibold text-[#1A2534]">{l} · {LEVEL_NAME[l]}</span><span className="mt-0.5 block text-[#2F4157]/75">{LEVEL_SELF_CHECK[l]}</span>
                      </Choice>
                    ))}
                    <Choice checked={d.level === "unsure"} onClick={() => { set({ level: "unsure", transition: d.placement ? d.transition : null }); }} testId="level-unsure">
                      <span className="font-semibold text-[#1A2534]">Not sure yet</span><span className="mt-0.5 block text-[#2F4157]/75">Take a short placement check, or choose a class level yourself.</span>
                    </Choice>
                  </div>
                  {d.level === "unsure" && (
                    <div className="mt-5 rounded-[16px] bg-[#F4F6F9] p-5">
                      {d.placement ? (
                        <p className="text-[16px]" data-testid="placement-result">Placement check: <strong>{d.placement.level} · {LEVEL_NAME[d.placement.level]}</strong> ({d.placement.score}% correct). We recommend <strong>{transition(transitionFor(d.placement.level)).label}</strong>.</p>
                      ) : <p className="text-[16px]">20 questions, about 8 minutes. You get a recommended class level straight away.</p>}
                      <button type="button" className={cn(btnSecondary, "mt-4")} onClick={() => setPlacing(true)} data-testid="start-placement"><ClipboardCheck size={18} aria-hidden="true" /> {d.placement ? "Retake the check" : "Take the placement check"}</button>
                      <p className="mt-5 text-[15px] font-semibold text-[#1A2534]">{d.placement ? "Or choose a different class level:" : "Or choose a class level yourself:"}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {TRANSITIONS.map((x) => <button key={x.id} type="button" onClick={() => set({ transition: x.id })} aria-pressed={d.transition === x.id} className={cn("rounded-full border px-4 py-2 text-[14px] font-semibold", focusRing, d.transition === x.id ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#D5DBE3] bg-white")}>{x.label}</button>)}
                      </div>
                    </div>
                  )}
                  {t && <p className="mt-5 text-[16px] text-[#2F4157]" data-testid="chosen-transition">Your class level: <strong>{t.label}</strong>, {t.title.toLowerCase()}.</p>}
                </>
              )}
            </section>
          )}

          {d.step === 1 && (
            <section aria-labelledby="s1">
              <h2 id="s1" className="text-[26px] font-extrabold text-[#1A2534]">What do you want English for?</h2>
              <p className="mt-2 text-[16px] text-[#2F4157]/75">Everyone follows the same CEFR classes. Your tutor uses this to shape feedback and examples.</p>
              <fieldset className="mt-6"><legend className={fieldLabel}>Main purpose</legend>
                <div className="mt-2 grid gap-2.5 sm:grid-cols-2" role="radiogroup">
                  {PURPOSES.map(([k, v]) => <Choice key={k} checked={d.purpose === k} onClick={() => set({ purpose: k })} testId={`purpose-${k}`}>{v}</Choice>)}
                </div>
                {d.purpose === "other" && <label className="mt-3 block"><span className={fieldLabel}>Tell us more</span><input className={fieldInput} value={d.purposeOther} maxLength={200} onChange={(e) => set({ purposeOther: e.target.value })} /></label>}
              </fieldset>
              <fieldset className="mt-8"><legend className={fieldLabel}>The skill you most want to improve</legend>
                <div className="mt-2 grid gap-2.5 sm:grid-cols-3" role="radiogroup">
                  {SKILLS.map(([k, v]) => <Choice key={k} checked={d.skill === k} onClick={() => set({ skill: k })} testId={`skill-${k}`}>{v}</Choice>)}
                </div>
              </fieldset>
            </section>
          )}

          {d.step === 2 && (
            <section aria-labelledby="s2">
              <h2 id="s2" className="text-[26px] font-extrabold text-[#1A2534]">Choose your package and class</h2>
              <p className="mt-2 text-[16px] text-[#2F4157]/75">All packages include {PUBLIC_SESSIONS_PER_MONTH} public group class sessions a month. Studio and One add 4 more.</p>
              <div className="mt-6 grid gap-3 md:grid-cols-3" role="radiogroup" aria-label="Package">
                {PACKAGES.map((p) => (
                  <Choice key={p.id} checked={d.product === p.id} onClick={() => set({ product: p.id, cohortId: null })} testId={`pick-${p.id}`}>
                    <span className="block text-[13px] font-bold uppercase tracking-[0.12em] text-[#E56668]">{p.name}</span>
                    <span className="block font-semibold text-[#1A2534]">{p.kind}</span>
                    <span className="mt-1 block text-[20px] font-extrabold text-[#1A2534]">{p.price}<span className="text-[13px] font-normal text-[#2F4157]/70"> /month</span></span>
                    <span className="mt-1 block text-[13px] text-[#2F4157]/75">{monthContents(p.id)}</span>
                  </Choice>
                ))}
              </div>
              {d.product && cfg && (
                <div className="mt-8">
                  <h3 className="text-[19px] font-bold text-[#1A2534]">{d.product === "studio" ? "Choose your small group" : "Choose your class"} for {t?.label}</h3>
                  {groups.match.length + groups.other.length > 0 ? (
                    <div className="mt-3 grid gap-2.5" role="radiogroup" aria-label="Class group">
                      {[...groups.match, ...groups.other].map((c) => (
                        <Choice key={c.id} checked={d.cohortId === c.id} onClick={() => set({ cohortId: c.id })} testId={`group-${c.id}`}>
                          <span className="flex flex-wrap items-center gap-2 font-semibold text-[#1A2534]">{c.name}
                            <span className="rounded-full bg-[#EEF2F7] px-2.5 py-0.5 text-[12px] font-semibold text-[#2F4157]">{c.level ? c.level.replace("-", " → ") : "Mixed level"}</span>
                            {c.level !== d.transition && <span className="text-[12px] font-normal text-[#A63D40]">Not your level</span>}
                          </span>
                          {c.public_class && <span className="mt-1 flex items-center gap-1.5 text-[#2F4157]/80"><CalendarDays size={14} aria-hidden="true" /> Public class: {c.public_class.schedule_text}</span>}
                          <span className="mt-1 flex items-center gap-1.5 text-[#2F4157]/80"><CalendarDays size={14} aria-hidden="true" /> {c.public_class ? "Small group: " : ""}{c.schedule_text}{c.starts_on ? ` · starts ${day(c.starts_on)}` : ""}</span>
                          <span className="mt-1 flex items-center gap-1.5 text-[13px] text-[#2F4157]/65"><Users size={14} aria-hidden="true" /> {c.seats_left} {c.seats_left === 1 ? "seat" : "seats"} left{c.tutor_name ? ` · Tutor ${c.tutor_name}` : ""}</span>
                        </Choice>
                      ))}
                      <Choice checked={d.cohortId === null && d.schedule.length > 0} onClick={() => set({ cohortId: null })} testId="group-none">None of these times work: add me to the waiting list</Choice>
                    </div>
                  ) : (
                    <p className="mt-3 rounded-[14px] bg-[#F4F6F9] p-4 text-[15px] text-[#2F4157]" data-testid="no-groups">
                      No {pkg(d.product).name} class for {t?.label} is open right now. Register anyway: we&apos;ll add you to the waiting list and message you when one opens. You pay nothing until then.
                    </p>
                  )}
                  <label className="mt-5 block">
                    <span className={fieldLabel}>{d.product === "one" ? "Preferred times for your private sessions" : "Preferred learning schedule"}{d.cohortId ? " (optional)" : ""}</span>
                    <input className={fieldInput} value={d.schedule} maxLength={300} onChange={(e) => set({ schedule: e.target.value })} placeholder="e.g. weekday evenings after 19:00 WIB, Saturday mornings" data-testid="schedule" />
                  </label>
                </div>
              )}
            </section>
          )}

          {d.step === 3 && (
            <section aria-labelledby="s3">
              <h2 id="s3" className="text-[26px] font-extrabold text-[#1A2534]">Your details</h2>
              <p className="mt-2 text-[16px] text-[#2F4157]/75">We use these for your receipt and to send class details on WhatsApp.</p>
              <div className="mt-6 grid gap-5">
                <label><span className={fieldLabel}>Full name</span><input className={fieldInput} autoComplete="name" value={d.fullName} maxLength={120} onChange={(e) => set({ fullName: e.target.value })} data-testid="full-name" /></label>
                <label><span className={fieldLabel}>Email address</span><input className={fieldInput} type="email" autoComplete="email" value={d.email} maxLength={254} onChange={(e) => set({ email: e.target.value })} data-testid="email" /></label>
                <label><span className={fieldLabel}>WhatsApp number</span><input className={fieldInput} type="tel" autoComplete="tel" inputMode="tel" value={d.whatsapp} maxLength={24} onChange={(e) => set({ whatsapp: e.target.value })} placeholder="+62 812 3456 7890" data-testid="whatsapp" />
                  {d.whatsapp && !WA_RE.test(d.whatsapp.trim()) && <span className="mt-1 block text-[14px] text-[#B42318]">Use digits only, with your country code, e.g. +62 812 3456 7890.</span>}</label>
              </div>
              {signedIn === false && (
                <div className="mt-6 rounded-[16px] border border-[#E6E9EE] bg-[#F8FAFC] p-5" data-testid="auth-gate">
                  <p className="flex items-center gap-2 text-[16px] font-semibold text-[#1A2534]"><Lock size={16} aria-hidden="true" /> Sign in to continue</p>
                  <p className="mt-1 text-[15px] text-[#2F4157]/75">Your class, receipts and Elco AI live in your free IELSco account. Your answers are saved; you come straight back here.</p>
                  <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                    <Link className={btnPrimary} href={`/sign-up?next=${encodeURIComponent("/products/courses/register?resume=1")}`} onClick={() => set({ step: 3 })}>Create a free account</Link>
                    <Link className={btnSecondary} href={`/sign-in?next=${encodeURIComponent("/products/courses/register?resume=1")}`} onClick={() => set({ step: 3 })}>I have an account</Link>
                  </div>
                </div>
              )}
            </section>
          )}

          {d.step === 4 && d.product && t && (
            <section aria-labelledby="s4" data-testid="order-summary">
              <h2 id="s4" className="text-[26px] font-extrabold text-[#1A2534]">{cohort ? "Order summary" : "Check your registration"}</h2>
              <dl className="mt-6 divide-y divide-[#E6E9EE] rounded-[20px] border border-[#E6E9EE] bg-white">
                {([
                  ["Package", `${pkg(d.product).name} · ${pkg(d.product).kind}`],
                  ["Each month", monthContents(d.product)],
                  ["Class level", `${t.label} · ${t.title}`],
                  ...(cohort ? [[d.product === "studio" ? "Small group" : "Class", `${cohort.name}`] as [string, string],
                    ...(cohort.public_class ? [["Public class schedule", cohort.public_class.schedule_text ?? ""] as [string, string]] : []),
                    [d.product === "studio" ? "Small group schedule" : "Class schedule", `${cohort.schedule_text}${cohort.starts_on ? ` · starts ${day(cohort.starts_on)}` : ""}`] as [string, string]]
                    : [["Class", "Waiting list: we'll offer you the next open class"] as [string, string]]),
                  ...(d.product === "one" ? [["Private sessions", "4 a month, at times you agree with your mentor"] as [string, string]] : []),
                  ["Also included", d.product === "one" ? "1 month of Elco AI · IELS Circle" : "Elco AI while your month is active · IELS Circle"],
                  ["Goal", `${PURPOSES.find(([k]) => k === d.purpose)?.[1]}${d.purpose === "other" ? `: ${d.purposeOther}` : ""} · ${SKILLS.find(([k]) => k === d.skill)?.[1]}`],
                  ["Contact", `${d.fullName} · ${d.email} · ${d.whatsapp}`],
                ] as [string, string][]).map(([k, v]) => (
                  <div key={k} className="grid gap-1 px-5 py-3.5 sm:grid-cols-[180px_1fr]"><dt className="text-[14px] font-semibold text-[#577E90]">{k}</dt><dd className="text-[15px] text-[#1A2534]">{v}</dd></div>
                ))}
                <div className="flex items-baseline justify-between gap-4 bg-[#F8FAFC] px-5 py-4">
                  <dt className="text-[16px] font-bold">{cohort ? "Total for 1 month" : "Due today"}</dt>
                  <dd className="text-[26px] font-extrabold" data-testid="summary-total">{cohort ? idr(priceIdr) : idr(0)}</dd>
                </div>
              </dl>
              <ul className="mt-5 space-y-2 text-[14px] text-[#2F4157]/75">
                {cohort ? <>
                  <li>Your seat is held for 60 minutes while you pay. Your month starts once Midtrans confirms the payment.</li>
                  <li>Renew each month from My Courses. There is no automatic charge.</li>
                </> : <li>You&apos;ll be added to the waiting list for {pkg(d.product).name} {t.label}. Nothing is charged until you choose an open class.</li>}
              </ul>
              {cohort && online && (
                <label className="mt-5 flex items-start gap-2.5 text-[15px]"><input type="checkbox" className="mt-1 h-4 w-4 accent-[#2F4157]" checked={agree} onChange={(e) => setAgree(e.target.checked)} data-testid="agree" />
                  <span>I&apos;ve checked the schedule and understand this is a payment for one month of IELScourse {pkg(d.product).name}.</span></label>
              )}
              {err && <p role="alert" className="mt-4 rounded-[12px] bg-[#FDECEC] p-3 text-[15px] text-[#B42318]">{err}</p>}
              <div className="mt-6">
                {cohort && online ? (
                  <button type="button" className={btnAccent} disabled={!agree || busy} onClick={submit} data-testid="pay">
                    <CreditCard size={18} aria-hidden="true" /> {busy ? "Opening payment…" : `Pay ${idr(priceIdr)} with Midtrans`}
                  </button>
                ) : (
                  <button type="button" className={btnPrimary} disabled={busy} onClick={submit} data-testid="submit-registration">
                    {busy ? "Saving…" : cohort ? "Send registration" : "Join the waiting list"}
                  </button>
                )}
              </div>
            </section>
          )}
        </div>

        {d.step < 4 && (
          <div className="mt-10 flex items-center justify-between gap-3 border-t border-[#E6E9EE] pt-6">
            <button type="button" className={btnSecondary} onClick={() => go(d.step - 1)} disabled={d.step === 0}><ArrowLeft size={18} aria-hidden="true" /> Back</button>
            {!(d.step === 0 && placing) && (
              <button type="button" className={btnPrimary} data-testid="next" disabled={!valid[d.step] || (d.step === 3 && !signedIn)} onClick={() => go(d.step + 1)}>
                {d.step === 3 ? "Review" : "Continue"} <ArrowRight size={18} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
        {d.step === 4 && <button type="button" className={cn(btnSecondary, "mt-6")} onClick={() => go(3)}><ArrowLeft size={18} aria-hidden="true" /> Edit details</button>}
      </div>

      <aside className="h-max rounded-[20px] border border-[#E6E9EE] bg-[#F8FAFC] p-5 lg:sticky lg:top-24" aria-label="Your choices">
        <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-[#577E90]">Your choices</p>
        <dl className="mt-3 space-y-3 text-[15px]">
          <div><dt className="text-[#2F4157]/60">Level</dt><dd className="font-semibold">{t ? t.label : "Not chosen yet"}</dd></div>
          <div><dt className="text-[#2F4157]/60">Package</dt><dd className="font-semibold">{d.product ? `${pkg(d.product).name} · ${idr(priceIdr)}/month` : "Not chosen yet"}</dd></div>
          {d.product && <div><dt className="text-[#2F4157]/60">Each month</dt><dd>{monthContents(d.product)}</dd></div>}
          {cohort && <div><dt className="text-[#2F4157]/60">Class</dt><dd>{cohort.name}</dd></div>}
        </dl>
        <Link href="/products/courses#packages" className="mt-4 inline-block text-[14px] font-semibold underline underline-offset-4">Compare packages</Link>
      </aside>
    </div>
  );
}
