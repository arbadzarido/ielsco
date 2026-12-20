"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowRight, ArrowUpRight, BookOpen, CalendarClock, CreditCard, GraduationCap, Megaphone, MessageSquareText, Receipt, Sparkles, Users } from "lucide-react";
import { DashboardPage } from "@/components/dashboard/DashboardPage";
import { ErrorState, LoadingState, Notice, PageHeader } from "@/components/dashboard/PageStates";
import { btnPrimary, btnSecondary, card, tag } from "@/components/dashboard/ui";
import { useLocalFormat } from "@/components/time/TimeZoneProvider";
import { cn } from "@/lib/utils";
import { idr } from "@/lib/format";
import { elcoHref } from "@/lib/elco";
import { PACKAGES, monthContents, pkg, type ProductId } from "@/components/courses/products";
import { transition, type Transition } from "@/components/courses/cefr";
import { PACKAGE_LABEL } from "@/lib/tutoring/client";
import { useTutoringRole } from "@/components/tutoring/dashboard/useStaff";
import { ORDER_STATUS, payOnline, useCourseConfig } from "@/components/ielscourse/checkout";
import { SlotCalendar, slotKey } from "@/components/booking/SlotCalendar";
import { useViewerZone } from "@/components/time/TimeZoneProvider";

type Membership = { id: string; product: ProductId; cohort_id: string; order_id: string; period_start: string; period_end: string; status: string; tutoring_enrolment_id: string | null; registration_id: string | null };
type Entitlement = { membership_id: string; kind: "circle" | "elco_ai"; status: string; ends_at: string };
type CohortRow = { id: string; product: "collective" | "studio"; name: string; schedule_text: string | null; meeting_url: string | null; starts_on: string | null; tutor_name: string | null; status: string; level: Transition | null; public_cohort_id: string | null };
type OrderRow = { order_id: string; product: ProductId; item_name: string; amount_idr: number; status: string; invoice_no: string; receipt_no: string | null; created_at: string; paid_at: string | null };
type Enrolment = { id: string; package_code: keyof typeof PACKAGE_LABEL; status: string; sessions_total: number; sessions_completed: number };
type Registration = { id: string; full_name: string; transition: Transition; purpose: string; main_skill: string; package: ProductId; status: string; current_level: string; placement_level: string | null; created_at: string };
type Session = { id: string; cohort_id: string; starts_at: string; ends_at: string; topic: string | null; meeting_url: string | null; status: string };
type Material = { id: string; cohort_id: string; title: string; url: string; note: string | null; created_at: string };
type Announcement = { id: string; cohort_id: string; title: string; body: string; created_at: string };
type Note = { id: string; note: string; created_at: string };

const PURPOSE: Record<string, string> = { study: "Study / Academic", work: "Work / Career", daily: "Daily communication", personal: "Personal development", other: "Other" };
const SKILL: Record<string, string> = { speaking: "Speaking", listening: "Listening", reading: "Reading", writing: "Writing", grammar: "Grammar", overall: "Overall English" };

// Elcourse "My Courses": the learner's personal English space. Profile, this month's progress, schedule (public class,
// semi-private group, private sessions), resources, Elco AI and IELS Circle, package and payments. All reads go through
// RLS; all purchases go through /api/ielscourse/checkout, and nothing here is unlocked before a payment is confirmed.
export default function CoursesPage() {
  return (
    <DashboardPage>
      {({ supabase, profile }) => <Suspense fallback={<LoadingState />}><Hub supabase={supabase} name={profile.display_name || "there"} /></Suspense>}
    </DashboardPage>
  );
}

interface Data {
  memberships: Membership[]; ents: Entitlement[]; cohorts: CohortRow[]; orders: OrderRow[]; enrolments: Enrolment[]; regs: Registration[];
  waitlist: { product: string; level: string | null }[]; sessions: Session[]; materials: Material[]; news: Announcement[];
  att: { session_id: string; status: string }[]; notes: Note[];
}

function Hub({ supabase, name }: { supabase: SupabaseClient; name: string }) {
  const fmt = useLocalFormat();
  const join = useSearchParams().get("join");
  const { cfg } = useCourseConfig();
  const role = useTutoringRole(supabase);
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const [m, e, o, t, w, r] = await Promise.all([
      supabase.from("course_memberships").select("id, product, cohort_id, order_id, period_start, period_end, status, tutoring_enrolment_id, registration_id").order("period_end", { ascending: false }),
      supabase.from("course_entitlements").select("membership_id, kind, status, ends_at"),
      supabase.from("course_payment_orders").select("order_id, product, item_name, amount_idr, status, invoice_no, receipt_no, created_at, paid_at").order("created_at", { ascending: false }).limit(30),
      supabase.from("tutoring_enrolments").select("id, package_code, status, sessions_total, sessions_completed").neq("status", "cancelled").order("created_at", { ascending: false }),
      supabase.from("course_waitlist").select("product, level").eq("status", "waiting"),
      supabase.from("course_registrations").select("id, full_name, transition, purpose, main_skill, package, status, current_level, placement_level, created_at").order("created_at", { ascending: false }).limit(5),
    ]);
    const firstErr = m.error || e.error || o.error || t.error;
    if (firstErr) { setErr(/course_/.test(firstErr.message) ? "My Courses isn't switched on in this environment yet." : firstErr.message); return; }
    const own = [...new Set((m.data ?? []).map((x) => x.cohort_id))];
    const c1 = own.length ? await supabase.from("course_cohorts").select("id, product, name, schedule_text, meeting_url, starts_on, tutor_name, status, level, public_cohort_id").in("id", own) : { data: [] };
    // A semi-private group's public class (readable to its members through course_cohorts_read_linked).
    const pubIds = (c1.data ?? []).map((c) => c.public_cohort_id).filter((x): x is string => !!x && !own.includes(x));
    const c2 = pubIds.length ? await supabase.from("course_cohorts").select("id, product, name, schedule_text, meeting_url, starts_on, tutor_name, status, level, public_cohort_id").in("id", pubIds) : { data: [] };
    const ids = [...own, ...pubIds];
    const [s, mat, an, at, n] = ids.length ? await Promise.all([
      supabase.from("course_class_sessions").select("id, cohort_id, starts_at, ends_at, topic, meeting_url, status").in("cohort_id", ids).order("starts_at"),
      supabase.from("course_materials").select("id, cohort_id, title, url, note, created_at").in("cohort_id", ids).order("created_at", { ascending: false }),
      supabase.from("course_announcements").select("id, cohort_id, title, body, created_at").in("cohort_id", ids).order("created_at", { ascending: false }).limit(5),
      supabase.from("course_attendance").select("session_id, status"),
      supabase.from("course_progress_notes").select("id, note, created_at").order("created_at", { ascending: false }).limit(5),
    ]) : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }];
    setData({
      memberships: (m.data ?? []) as Membership[], ents: (e.data ?? []) as Entitlement[], orders: (o.data ?? []) as OrderRow[], enrolments: (t.data ?? []) as Enrolment[],
      cohorts: [...(c1.data ?? []), ...(c2.data ?? [])] as CohortRow[], waitlist: (w.data ?? []) as Data["waitlist"], regs: (r.error ? [] : r.data ?? []) as Registration[],
      sessions: (s.data ?? []) as Session[], materials: (mat.data ?? []) as Material[], news: (an.data ?? []) as Announcement[], att: (at.data ?? []) as Data["att"], notes: (n.data ?? []) as Note[],
    });
  }, [supabase]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (join && data) document.getElementById("package")?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [join, data]);

  const view = useMemo(() => {
    if (!data) return null;
    const now = Date.now();
    // Current package: the active period that covers today (or the next one to start), most valuable package first.
    const live = data.memberships.filter((m) => m.status === "active" && new Date(m.period_end).getTime() > now - 3 * 864e5);
    const rank: Record<ProductId, number> = { one: 3, studio: 2, collective: 1 };
    const current = [...live].sort((a, b) => rank[b.product] - rank[a.product] || +new Date(a.period_start) - +new Date(b.period_start))[0] ?? null;
    const paidUntil = current ? live.filter((m) => m.product === current.product).reduce((x, m) => (m.period_end > x ? m.period_end : x), current.period_end) : null;
    const cohort = current ? data.cohorts.find((c) => c.id === current.cohort_id) ?? null : null;
    const publicClass = cohort?.product === "studio" ? data.cohorts.find((c) => c.id === cohort.public_cohort_id) ?? null : cohort;
    // A learner can hold Studio alongside another package (e.g. after an upgrade): always show their small group.
    const studioM = live.find((m) => m.product === "studio");
    const smallGroup = cohort?.product === "studio" ? cohort : studioM ? data.cohorts.find((c) => c.id === studioM.cohort_id) ?? null : null;
    const reg = data.regs.find((r) => r.id === current?.registration_id) ?? data.regs[0] ?? null;
    const enrolment = current?.tutoring_enrolment_id ? data.enrolments.find((e) => e.id === current.tutoring_enrolment_id) ?? null : null;
    const ents = current ? data.ents.filter((x) => x.membership_id === current.id) : [];
    const inPeriod = (s: Session) => current && s.starts_at >= current.period_start && s.starts_at < (paidUntil ?? current.period_end);
    const held = data.sessions.filter((s) => s.status === "held" && new Date(s.ends_at).getTime() <= now && inPeriod(s));
    const attended = held.filter((s) => data.att.some((a) => a.session_id === s.id && (a.status === "present" || a.status === "late"))).length;
    const upcoming = data.sessions.filter((s) => s.status !== "cancelled" && new Date(s.ends_at).getTime() > now).slice(0, 6);
    const activeNow = current ? new Date(current.period_start).getTime() <= now && new Date(current.period_end).getTime() > now : false;
    const renewSoon = !!paidUntil && new Date(paidUntil).getTime() - now < 10 * 864e5;
    const legacy = data.enrolments.filter((e) => e.package_code !== "one_monthly");
    // Private sessions never expire: remaining = every paid One month's unused sessions.
    const monthly = data.enrolments.filter((e) => e.package_code === "one_monthly" && e.status === "active");
    const privateLeft = monthly.reduce((n, e) => n + Math.max(0, e.sessions_total - e.sessions_completed), 0);
    return { privateLeft, current, paidUntil, cohort, publicClass, smallGroup, reg, enrolment, ents, held, attended, upcoming, activeNow, renewSoon, legacy };
  }, [data]);

  if (err) return <ErrorState message={err} onRetry={() => { setErr(""); void load(); }} />;
  if (!data || !cfg || !view) return <LoadingState />;
  const { privateLeft, current, paidUntil, publicClass, smallGroup, reg, enrolment, ents, held, attended, upcoming, activeNow, renewSoon, legacy } = view;
  const groupName = (id: string) => (id === smallGroup?.id ? "Small group" : "Public class");
  const elco = ents.find((x) => x.kind === "elco_ai")?.status;
  const circle = ents.find((x) => x.kind === "circle")?.status;
  const t = reg ? transition(reg.transition) : publicClass?.level ? transition(publicClass.level) : null;

  return (
    <>
      <PageHeader title={`Hi ${name.split(" ")[0]}, here's your English`} description="Your classes, progress and learning tools in one place." />
      {role?.staff && <p className="mt-2 text-base">You teach Elcourse groups. <Link className="font-semibold underline" href="/dashboard/courses/teach">Open Teach</Link></p>}
      {!cfg.checkout.enabled && <Notice testId="checkout-closed">Online payment is opening soon. Until then, the team confirms classes and payments on WhatsApp.</Notice>}

      {!current ? (
        <section className={cn(card, "mt-6 p-6 sm:p-8")} data-testid="courses-empty">
          {reg && reg.status === "waitlisted" ? (
            <>
              <p className={tag}>Waiting list</p>
              <h2 className="mt-3 text-2xl font-bold">You&apos;re on the list for {pkg(reg.package).name} · {transition(reg.transition).label}</h2>
              <p className="mt-2 text-base text-[#2F4157]/80">We&apos;ll message you on WhatsApp when a class opens. You pay nothing until you choose it.</p>
              <Link className={cn(btnSecondary, "mt-5")} href={`/products/courses/register?package=${reg.package}&level=${reg.transition.split("-")[0]}`}>See open classes</Link>
            </>
          ) : (
            <>
              <h2 className="text-2xl font-bold">Start learning with Elcourse</h2>
              <p className="mt-1 text-sm font-semibold uppercase tracking-wide text-[#577E90]">Elcourse: Live English Classes (A1–C1)</p>
              <p className="mt-2 max-w-[640px] text-base text-[#2F4157]/80">Live classes by CEFR level, Elco AI for daily practice and the IELS Circle community. Find your level and register in a few minutes.</p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link className={btnPrimary} href="/products/courses/register" data-testid="start-register">Register <ArrowRight size={16} aria-hidden="true" /></Link>
                <Link className={btnSecondary} href="/products/courses#packages">Compare packages</Link>
              </div>
            </>
          )}
        </section>
      ) : (
        <>
          {/* Profile + this month */}
          <section className="mt-6 grid gap-4 lg:grid-cols-[1.1fr_1fr]" aria-label="Your learning">
            <article className={cn(card, "p-5 sm:p-6")} data-testid="learner-profile">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-wide text-[#577E90]">Elcourse {pkg(current.product).name}</p>
                  <h2 className="mt-1 text-2xl font-bold">{t ? `${t.label} · ${t.title}` : "Your class"}</h2>
                </div>
                <span className={tag} data-testid="enrolment-status">{activeNow ? "Active" : new Date(current.period_start).getTime() > Date.now() ? "Starts soon" : "Renewal due"}</span>
              </div>
              <dl className="mt-5 grid gap-x-6 gap-y-3 text-base sm:grid-cols-2">
                <div><dt className="text-sm text-[#2F4157]/60">Each month</dt><dd className="font-medium">{monthContents(current.product)}</dd></div>
                <div><dt className="text-sm text-[#2F4157]/60">Paid until</dt><dd className="font-medium">{fmt.date(paidUntil!)}</dd></div>
                {reg && <div><dt className="text-sm text-[#2F4157]/60">Goal</dt><dd className="font-medium">{PURPOSE[reg.purpose] ?? reg.purpose} · {SKILL[reg.main_skill] ?? reg.main_skill}</dd></div>}
                {reg && <div><dt className="text-sm text-[#2F4157]/60">Starting level</dt><dd className="font-medium">{reg.current_level === "unsure" ? (reg.placement_level ? `${reg.placement_level} (placement check)` : "Chosen by class") : reg.current_level}</dd></div>}
              </dl>
            </article>
            <article className={cn(card, "p-5 sm:p-6")} data-testid="progress">
              <h2 className="text-lg font-bold">This month so far</h2>
              <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                <div className="rounded-xl bg-[#F4F6F9] p-3"><p className="text-3xl font-extrabold">{attended}</p><p className="text-sm text-[#2F4157]/70">attended</p></div>
                <div className="rounded-xl bg-[#F4F6F9] p-3"><p className="text-3xl font-extrabold">{held.length}</p><p className="text-sm text-[#2F4157]/70">classes held</p></div>
                <div className="rounded-xl bg-[#F4F6F9] p-3"><p className="text-3xl font-extrabold">{current.product === "one" ? privateLeft : upcoming.length}</p><p className="text-sm text-[#2F4157]/70">{current.product === "one" ? "private sessions left" : "coming up"}</p></div>
              </div>
              {held.length > 0 && <p className="mt-3 text-sm text-[#2F4157]/75">Attendance {Math.round((attended / held.length) * 100)}%. Regular attendance is the biggest predictor of progress.</p>}
              {upcoming[0] && <p className="mt-3 flex items-center gap-2 text-base"><CalendarClock size={16} aria-hidden="true" /> Next: <strong>{fmt.dateTime(upcoming[0].starts_at)}</strong>{upcoming[0].topic ? ` · ${upcoming[0].topic}` : ""}</p>}
            </article>
          </section>

          {/* Schedule */}
          <section className={cn(card, "mt-4 p-5 sm:p-6")} aria-label="Class schedule" data-testid="schedule">
            <h2 className="text-lg font-bold">Class schedule</h2>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {publicClass && <GroupCard label="Public group class · 8 a month" c={publicClass} activeNow={activeNow} />}
              {smallGroup && <GroupCard label="Semi-private group · 4 a month" c={smallGroup} activeNow={activeNow} />}
              {current.product === "one" && (
                <div className="rounded-xl border border-[#E3E7ED] p-4" data-testid="private-sessions">
                  <p className="text-sm font-semibold text-[#577E90]">Private 1-on-1 · 4 a month</p>
                  {enrolment ? <>
                    <p className="mt-1 font-semibold">{privateLeft} private {privateLeft === 1 ? "session" : "sessions"} left to book</p>
                    <p className="mt-1 text-sm text-[#2F4157]/75">Unused sessions stay bookable until you use them. Propose times; your mentor confirms. Your roadmap and feedback are in your tutoring workspace.</p>
                    <Link className={cn(btnSecondary, "mt-3")} href="/dashboard/tutoring">Book private sessions</Link>
                  </> : <p className="mt-1 text-sm text-[#2F4157]/75">Your mentor is being assigned. The team will message you shortly.</p>}
                </div>
              )}
            </div>
            {smallGroup && <StudioAvailability supabase={supabase} groupId={smallGroup.id}
              classTimes={data.sessions.filter((s) => s.cohort_id === publicClass?.id && s.status !== "cancelled").map((s) => slotKey(s.starts_at))} />}
            {upcoming.length > 0 ? (
              <ul className="mt-5 divide-y divide-[#E3E7ED]">
                {upcoming.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-base">
                    <span><span className="font-medium">{fmt.dateTime(s.starts_at)}</span> · {groupName(s.cohort_id)}{s.topic ? ` · ${s.topic}` : ""}</span>
                    {s.meeting_url && activeNow && <a className="text-sm font-semibold underline" href={s.meeting_url} target="_blank" rel="noopener noreferrer">Join <ArrowUpRight size={12} className="inline" aria-hidden="true" /></a>}
                  </li>
                ))}
              </ul>
            ) : <p className="mt-4 text-sm text-[#2F4157]/70">Your tutor posts session dates here. Your class times are above.</p>}
          </section>

          {/* Resources + feedback */}
          <section className="mt-4 grid gap-4 lg:grid-cols-2" aria-label="Learning resources">
            <article className={cn(card, "p-5 sm:p-6")} data-testid="resources">
              <h2 className="flex items-center gap-2 text-lg font-bold"><BookOpen size={18} aria-hidden="true" /> Materials</h2>
              {data.materials.length ? <ul className="mt-3 space-y-2">{data.materials.slice(0, 8).map((m) => <li key={m.id}><a className="font-medium underline" href={m.url} target="_blank" rel="noopener noreferrer">{m.title}</a><span className="text-sm text-[#2F4157]/60"> · {groupName(m.cohort_id)}</span>{m.note ? <span className="block text-sm text-[#2F4157]/70">{m.note}</span> : null}</li>)}</ul>
                : <p className="mt-2 text-sm text-[#2F4157]/70">Slides, worksheets and recordings your tutor shares appear here.</p>}
              {data.news.length > 0 && <>
                <h3 className="mt-5 flex items-center gap-2 font-bold"><Megaphone size={16} aria-hidden="true" /> Announcements</h3>
                <ul className="mt-2 space-y-2">{data.news.map((a) => <li key={a.id}><p className="font-medium">{a.title} <span className="text-sm font-normal text-[#2F4157]/60">· {fmt.date(a.created_at)}</span></p><p className="text-sm text-[#2F4157]/80">{a.body}</p></li>)}</ul>
              </>}
            </article>
            <article className={cn(card, "p-5 sm:p-6")}>
              <h2 className="flex items-center gap-2 text-lg font-bold"><MessageSquareText size={18} aria-hidden="true" /> Feedback from your tutor</h2>
              {data.notes.length ? <ul className="mt-3 space-y-3">{data.notes.map((n) => <li key={n.id} className="text-base"><span className="block text-sm text-[#2F4157]/60">{fmt.date(n.created_at)}</span>{n.note}</li>)}</ul>
                : <p className="mt-2 text-sm text-[#2F4157]/70">Your tutor&apos;s progress notes appear here after your first classes.</p>}
            </article>
          </section>

          {/* Community & AI */}
          <section className="mt-4 grid gap-4 md:grid-cols-2" aria-label="Community and AI">
            <article className={cn(card, "flex flex-col p-5 sm:p-6")} data-testid="elco-access">
              <h2 className="flex items-center gap-2 text-lg font-bold"><Sparkles size={18} aria-hidden="true" /> Elco AI</h2>
              <p className="mt-2 flex-1 text-base text-[#2F4157]/80">{elco === "granted" ? `Active until ${fmt.date(ents.find((x) => x.kind === "elco_ai")!.ends_at)}. Practise speaking, writing and grammar between classes.` : elco === "pending_activation" ? "Being activated by the IELSco team. You'll be notified when it's ready." : "Not active for this period."}</p>
              <a className={cn(btnSecondary, "mt-4 self-start")} href={elcoHref("my-courses")} target="_blank" rel="noopener noreferrer">Open Elco AI <ArrowUpRight size={16} aria-hidden="true" /></a>
            </article>
            <article className={cn(card, "flex flex-col p-5 sm:p-6")} data-testid="circle-access">
              <h2 className="flex items-center gap-2 text-lg font-bold"><Users size={18} aria-hidden="true" /> IELS Circle</h2>
              <p className="mt-2 flex-1 text-base text-[#2F4157]/80">{circle === "active" ? "Included this month. Join community sessions to speak with other learners." : "Not active for this period."}</p>
              <Link className={cn(btnSecondary, "mt-4 self-start")} href="/dashboard/circle">Go to IELS Circle</Link>
            </article>
          </section>
        </>
      )}

      {/* Legacy One packages (bought before the monthly One) */}
      {legacy.map((e) => (
        <article key={e.id} className={cn(card, "mt-4 p-5")} data-testid="legacy-one">
          <p className="text-sm font-semibold uppercase tracking-wide text-[#577E90]">Elcourse One · {PACKAGE_LABEL[e.package_code]} package</p>
          <p className="mt-1 text-base">{e.status === "pending_payment" ? "Waiting for your first payment." : e.status === "active" ? `${e.sessions_completed} of ${e.sessions_total} sessions completed.` : e.status === "payment_review" ? "A payment needs attention." : "Completed."}</p>
          <Link className={cn(btnSecondary, "mt-3")} href="/dashboard/tutoring"><GraduationCap size={16} aria-hidden="true" /> Open tutoring workspace</Link>
        </article>
      ))}

      {/* Package & payment */}
      <section id="package" className={cn(card, "mt-4 scroll-mt-24 p-5 sm:p-6")} aria-label="Package and payments" data-testid="course-payments">
        <h2 className="text-lg font-bold">Package &amp; payments</h2>
        {current && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F4F6F9] p-4">
            <div>
              <p className="font-semibold">{pkg(current.product).name} · {idr(cfg.plans.find((p) => p.product === current.product)?.price_idr ?? pkg(current.product).priceIdr)} a month</p>
              <p className="text-sm text-[#2F4157]/75">Paid until {fmt.date(paidUntil!)}. {renewSoon ? "Renew now to keep your seat; the next month starts when this one ends." : "We'll remind you here before it ends. No automatic charge."}</p>
            </div>
            {renewSoon && cfg.checkout.enabled && <PayButton label={`Renew 1 month · ${idr(cfg.plans.find((p) => p.product === current.product)?.price_idr ?? 0)}`} body={{ product: current.product, cohort_id: current.cohort_id }} />}
          </div>
        )}
        {current && current.product !== "one" && (
          <div className="mt-4" data-testid="upgrade">
            <p className="text-base font-semibold">Want more support?</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {PACKAGES.filter((p) => p.priceIdr > pkg(current.product).priceIdr).map((p) => (
                <Link key={p.id} href={`/products/courses/register?package=${p.id}${t ? `&level=${t.id.split("-")[0]}` : ""}`} className="rounded-xl border border-[#E3E7ED] p-4 hover:border-[#577E90]">
                  <p className="font-semibold">{p.name} · {p.price}/month</p><p className="text-sm text-[#2F4157]/75">Same public classes + {p.extra?.label} {p.extra?.detail}</p>
                </Link>
              ))}
            </div>
            <p className="mt-2 text-sm text-[#2F4157]/65">A new package starts once its payment is confirmed. Message the team if you want your current month adjusted.</p>
          </div>
        )}
        <h3 className="mt-6 font-bold">Payment history</h3>
        {data.orders.length === 0 ? <p className="mt-2 text-base text-[#2F4157]/70">No payments yet.</p> : (
          <ul className="mt-2 divide-y divide-[#E3E7ED]">
            {data.orders.map((o) => (
              <li key={o.order_id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div><p className="font-semibold">{o.item_name} · {idr(Number(o.amount_idr))}</p>
                  <p className="text-sm text-[#2F4157]/70">{o.invoice_no} · {fmt.date(o.created_at)} · {ORDER_STATUS[o.status] ?? o.status}</p></div>
                <div className="flex gap-2">
                  {o.status === "pending" && <Link className={btnSecondary} href={`/dashboard/courses/return?order_id=${o.order_id}`}>Check status</Link>}
                  <Link className={btnSecondary} href={`/dashboard/courses/invoice/${o.order_id}`}><Receipt size={16} aria-hidden="true" /> {o.receipt_no ? "Receipt" : "Invoice"}</Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function GroupCard({ label, c, activeNow }: { label: string; c: CohortRow; activeNow: boolean }) {
  return (
    <div className="rounded-xl border border-[#E3E7ED] p-4">
      <p className="text-sm font-semibold text-[#577E90]">{label}</p>
      <p className="mt-1 font-semibold">{c.name}</p>
      {c.schedule_text && <p className="mt-1 flex items-center gap-2 text-base"><CalendarClock size={15} aria-hidden="true" /> {c.schedule_text}</p>}
      {c.tutor_name && <p className="mt-1 text-sm text-[#2F4157]/75">Tutor: {c.tutor_name}</p>}
      {c.meeting_url && activeNow && <a className={cn(btnPrimary, "mt-3")} href={c.meeting_url} target="_blank" rel="noopener noreferrer">Join class <ArrowUpRight size={16} aria-hidden="true" /></a>}
    </div>
  );
}

function PayButton({ label, body }: { label: string; body: Parameters<typeof payOnline>[0] }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <span className="inline-flex flex-col gap-1">
      <button className={btnPrimary} disabled={busy} onClick={async () => {
        setBusy(true); setErr("");
        try { await payOnline(body); } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't start the payment."); setBusy(false); }
      }}><CreditCard size={16} aria-hidden="true" /> {busy ? "Opening payment…" : label}</button>
      {err && <span role="alert" className="text-sm text-[#B42318]">{err}</span>}
    </span>
  );
}

// Studio: semi-private sessions follow the group's availability. Each member marks the hours they can do; the tutor books
// the group's 4 sessions a month where most members can come (Teach page). Public class hours are greyed out.
function StudioAvailability({ supabase, groupId, classTimes }: { supabase: SupabaseClient; groupId: string; classTimes: string[] }) {
  const zone = useViewerZone();
  const [picked, setPicked] = useState<string[] | null>(null);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void supabase.from("course_group_availability").select("slots, note").eq("cohort_id", groupId).maybeSingle()
      .then(({ data }) => { setPicked(((data?.slots as string[] | undefined) ?? []).map(slotKey)); setNote(data?.note ?? ""); });
  }, [supabase, groupId]);
  const blocked = new Map<string, string>(classTimes.map((t) => [t, "Public class"]));
  if (!picked) return null;
  return (
    <div className="mt-5 rounded-xl border border-[#E3E7ED] p-4" data-testid="studio-availability">
      <p className="font-semibold">When can you do your semi-private sessions?</p>
      <p className="mt-1 text-sm text-[#2F4157]/75">Mark every hour that works for you in the next 2 weeks. Your tutor books the group&apos;s sessions at the times most of you can make, and they appear in your schedule.</p>
      <div className="mt-3"><SlotCalendar zone={zone} picked={picked} max={40} onToggle={(iso) => { setMsg(""); setPicked((p) => (p!.includes(iso) ? p!.filter((x) => x !== iso) : [...p!, iso])); }} blocked={blocked} testId="studio-calendar" /></div>
      <label className="mt-3 block"><span className="text-sm font-semibold">Anything your tutor should know? (optional)</span>
        <input className="mt-1 w-full rounded-xl border border-[#E3E7ED] px-3 py-2 text-base" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="e.g. weekdays after 19:00 only" /></label>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className={btnPrimary} disabled={busy} data-testid="save-availability" onClick={async () => {
          setBusy(true); setMsg("");
          const { error } = await supabase.rpc("course_set_availability", { p_cohort: groupId, p_slots: picked, p_note: note || null });
          setBusy(false); setMsg(error ? "Couldn't save your times. Please try again." : `Saved ${picked.length} ${picked.length === 1 ? "hour" : "hours"}. Your tutor has been told.`);
        }}>{busy ? "Saving…" : "Save my times"}</button>
        {msg && <span role="status" className="text-sm">{msg}</span>}
      </div>
    </div>
  );
}
