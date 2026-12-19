"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { ArrowRight, BadgeCheck, Briefcase, CalendarClock, CheckCircle2, ClipboardList, ExternalLink, Loader2, Megaphone, Receipt } from "lucide-react";
import ElcoActorLazy from "@/components/brand/ElcoActorLazy";
import { StepUpLanding, type StepUpOffer } from "@/components/stepup/StepUpLanding";
import { siteRoot } from "@/components/site/ui";
import { DashboardPage, type DashboardCtx } from "@/components/dashboard/DashboardPage";
import { ErrorState, LoadingState, Notice } from "@/components/dashboard/PageStates";
import { btnPrimary, btnSecondary, card, inputClass, tag } from "@/components/dashboard/ui";
import { useLocalFormat } from "@/components/time/TimeZoneProvider";
import { loadSnap } from "@/components/dashboard/membership/useMembership";
import { play } from "@/lib/feedback/sound";
import { cn } from "@/lib/utils";
import { elcoHref } from "@/lib/elco";
import {
  APP_STATUS, ORDER_STATUS, READINESS, REG_STATUS, SESSION_KINDS, STEPUP_DASHBOARD, STEPUP_PATH, VERIFICATION, WEEKS, idr, type StepUpCohort, type StepUpPackage,
} from "@/lib/stepup/content";

// The participant's Step Up home: registration and payment state, then (once paid) the four-week programme, tasks,
// curated opportunities and the application tracker. Everything is read through RLS; writes go through RPCs.
type Reg = {
  id: string; cohort_id: string; status: string; package_code: string | null; current_step: number; full_name: string | null; readiness_status: string;
  elco_grant_status: string; checklist: Record<string, boolean>; paid_at: string | null;
};
type Order = { order_id: string; amount_idr: number; list_price_idr: number; early_bird: boolean; status: string; invoice_no: string; receipt_no: string | null; created_at: string; paid_at: string | null };
type Session = { id: string; week: number; kind: string; title: string; starts_at: string; ends_at: string; host_name: string | null; meeting_url: string | null; recording_url: string | null; status: string; packages: string[] };
type Assignment = { id: string; week: number; title: string; instructions: string | null; due_at: string | null; packages: string[] };
type Submission = { assignment_id: string; status: string; feedback: string | null; link_url: string | null; text_answer: string | null };
type Opp = { id: string; title: string; organisation: string; industry: string | null; location: string | null; work_mode: string | null; deadline: string | null; apply_url: string | null; verification: string; description: string | null; compensation: string | null };
type App = { id: string; opportunity_id: string; status: string; interview_at: string | null; participant_note: string | null; updated_at: string };

export default function StepUpDashboard() {
  return <DashboardPage>{(ctx) => <Suspense fallback={<LoadingState />}><Home ctx={ctx} /></Suspense>}</DashboardPage>;
}

function Home({ ctx }: { ctx: DashboardCtx }) {
  const { supabase, user } = ctx;
  const params = useSearchParams();
  const fmt = useLocalFormat();
  const [load, setLoad] = useState<"loading" | "ready" | "error">("loading");
  const [reg, setReg] = useState<Reg | null>(null);
  const [cohort, setCohort] = useState<StepUpCohort | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [subs, setSubs] = useState<Submission[]>([]);
  const [opps, setOpps] = useState<Opp[]>([]);
  const [apps, setApps] = useState<App[]>([]);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [offer, setOffer] = useState<StepUpOffer | null>(null);
  const [pkgs, setPkgs] = useState<StepUpPackage[]>([]);
  const [n, setN] = useState(0);
  const reload = useCallback(() => setN((x) => x + 1), []);

  useEffect(() => {
    let live = true;
    (async () => {
      const { data: regs, error } = await supabase.from("stepup_registrations")
        .select("id, cohort_id, status, package_code, current_step, full_name, readiness_status, elco_grant_status, checklist, paid_at")
        .eq("user_id", user.id).order("created_at", { ascending: false }).limit(1);
      if (error) throw error;
      const r = (regs?.[0] ?? null) as Reg | null;
      const cfg = await fetch("/api/step-up/config", { cache: "no-store" }).then((x) => x.json()).catch(() => ({ checkout_open: false }));
      if (!live) return;
      setReg(r); setCheckoutOpen(Boolean(cfg.checkout_open));
      // The programme story and package names are shown to everyone; prices only once the offer is published.
      const [st, pk, co] = await Promise.all([
        supabase.from("stepup_settings").select("offer_public, registration_open, checkout_open, current_cohort_id").eq("id", true).maybeSingle(),
        supabase.from("stepup_packages").select("code, name, tagline, price_idr, benefits, elco_pro_months, sort").order("sort"),
        supabase.from("stepup_cohorts").select("id, code, name, starts_on, ends_on, registration_opens_at, registration_closes_at, early_bird_ends_at, early_bird_percent, capacity, elite_cap, status").neq("status", "draft"),
      ]);
      if (!live) return;
      const sCfg = st.data ?? { offer_public: false, registration_open: false, checkout_open: false, current_cohort_id: null };
      const packages = (pk.data ?? []) as StepUpPackage[];
      setPkgs(packages);
      setOffer({ cfg: sCfg, packages, cohort: ((co.data ?? []) as StepUpCohort[]).find((c) => c.id === sCfg.current_cohort_id) ?? null });
      if (r) {
        const paid = ["paid", "completed"].includes(r.status);
        const [c, o, s, a, sb, op, ap] = await Promise.all([
          supabase.from("stepup_cohorts").select("*").eq("id", r.cohort_id).maybeSingle(),
          supabase.from("stepup_orders").select("order_id, amount_idr, list_price_idr, early_bird, status, invoice_no, receipt_no, created_at, paid_at").eq("registration_id", r.id).order("created_at", { ascending: false }),
          paid ? supabase.from("stepup_sessions").select("*").eq("cohort_id", r.cohort_id).order("starts_at") : Promise.resolve({ data: [] }),
          paid ? supabase.from("stepup_assignments").select("*").eq("cohort_id", r.cohort_id).order("week").order("sort") : Promise.resolve({ data: [] }),
          paid ? supabase.from("stepup_submissions").select("assignment_id, status, feedback, link_url, text_answer").eq("registration_id", r.id) : Promise.resolve({ data: [] }),
          paid ? supabase.from("stepup_opportunities").select("id, title, organisation, industry, location, work_mode, deadline, apply_url, verification, description, compensation").in("verification", ["confirmed_partner", "verified_public"]).eq("status", "open").order("deadline", { nullsFirst: false }) : Promise.resolve({ data: [] }),
          paid ? supabase.from("stepup_applications").select("id, opportunity_id, status, interview_at, participant_note, updated_at").eq("registration_id", r.id) : Promise.resolve({ data: [] }),
        ]);
        if (!live) return;
        setCohort((c.data ?? null) as StepUpCohort | null);
        setOrders((o.data ?? []) as Order[]);
        setSessions((s.data ?? []) as Session[]);
        setAssignments(((a.data ?? []) as Assignment[]).filter((x) => !r.package_code || x.packages.includes(r.package_code)));
        setSubs((sb.data ?? []) as Submission[]);
        setOpps((op.data ?? []) as Opp[]);
        setApps((ap.data ?? []) as App[]);
      }
      setLoad("ready");
    })().catch(() => { if (live) setLoad("error"); });
    return () => { live = false; };
  }, [supabase, user.id, n]);

  // Back from Midtrans: re-check the order with the server (which asks Midtrans) before showing anything as paid.
  const returned = params.get("order_id");
  useEffect(() => {
    if (!returned) return;
    fetch(`/api/step-up/orders/${encodeURIComponent(returned)}?refresh=1`, { cache: "no-store" }).then(() => reload()).catch(() => undefined);
  }, [returned, reload]);

  if (load === "loading") return <LoadingState />;
  if (load === "error") return <ErrorState message="We couldn't load Step Up." onRetry={reload} />;

  if (!reg) {
    return (
      <div className={cn("iels-page iels-page--wide", siteRoot)} data-testid="stepup-dash-empty">
        {offer ? <StepUpLanding mode="dashboard" offer={offer} /> : <LoadingState />}
      </div>
    );
  }

  const paid = ["paid", "completed"].includes(reg.status);
  const live = orders.find((o) => ["created", "pending"].includes(o.status));
  const paidOrder = orders.find((o) => ["paid", "partially_refunded"].includes(o.status));
  const upcoming = sessions.filter((s) => s.status !== "cancelled" && (!reg.package_code || s.packages.includes(reg.package_code)));
  const nextSession = upcoming.find((s) => Date.parse(s.ends_at) > Date.now());
  const done = new Set(subs.map((s) => s.assignment_id));

  return (
    <div className="iels-page space-y-8" data-testid="stepup-dash">
      <ProgrammeHeader reg={reg} cohort={cohort} pkg={pkgs.find((p) => p.code === reg.package_code) ?? null} fmt={fmt} paid={paid} />
      {params.get("registered") && reg.status === "submitted" && <Notice testId="stepup-registered">Your registration is saved. {checkoutOpen ? "Complete the payment to confirm your place." : "Payment isn't open yet; we'll email you when it is."}</Notice>}

      {reg.status === "draft" && (
        <div className={cn(card, "flex flex-wrap items-center justify-between gap-4 p-5")}>
          <p className="text-lg">Your registration is in progress (step {Math.min(reg.current_step, 6)} of 6).</p>
          <Link href={`${STEPUP_DASHBOARD}/register`} className={btnPrimary}>Continue registration <ArrowRight size={16} /></Link>
        </div>
      )}

      {reg.status === "submitted" && <PayCard reg={reg} live={live} checkoutOpen={checkoutOpen} onDone={reload} />}
      {!paid && <Journey cohort={cohort} preview />}

      {paid && (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <Stat icon={CalendarClock} label="Next session" value={nextSession ? fmt.dateTime(nextSession.starts_at) : "To be announced"} sub={nextSession?.title} />
            <Stat icon={ClipboardList} label="Tasks submitted" value={`${done.size} of ${assignments.length}`} />
            <Stat icon={BadgeCheck} label="Career readiness" value={READINESS[reg.readiness_status] ?? reg.readiness_status} />
          </div>
          {reg.elco_grant_status !== "not_included" && (
            <Notice testId="stepup-elco">{reg.elco_grant_status === "granted" ? <>Your Elco Pro access is active. <a className="font-semibold underline" href={elcoHref("/app")} target="_blank" rel="noreferrer">Open Elco</a></> : "Your Elco Pro access is being set up by the team. It'll appear in Elco under the same email."}</Notice>
          )}
          {cohort?.community_url && <Notice testId="stepup-community">Join the cohort group: <a className="font-semibold underline" href={cohort.community_url} target="_blank" rel="noreferrer">open the community</a>.</Notice>}
          <Journey cohort={cohort} />
          <Announcements cohort={cohort} />
          <Sessions sessions={upcoming} />
          <Tasks assignments={assignments} subs={subs} supabase={supabase} onDone={reload} fmt={fmt} />
          <Opportunities opps={opps} apps={apps} supabase={supabase} onDone={reload} fmt={fmt} />
        </>
      )}

      {(paidOrder || orders.length > 0) && (
        <section className={cn(card, "p-5")} aria-labelledby="pay-h">
          <h2 id="pay-h" className="flex items-center gap-2 text-xl font-bold"><Receipt size={18} /> Payments</h2>
          <ul className="mt-3 divide-y divide-[#E3E7ED]">
            {orders.map((o) => (
              <li key={o.order_id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-base">
                <span>{o.invoice_no} · {fmt.date(o.created_at)}{o.early_bird ? " · early bird" : ""}</span>
                <span className="flex items-center gap-3"><strong>{idr(o.amount_idr)}</strong><span className={tag}>{ORDER_STATUS[o.status] ?? o.status}</span></span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ProgrammeHeader({ reg, cohort, pkg, fmt, paid }: { reg: Reg; cohort: StepUpCohort | null; pkg: StepUpPackage | null; fmt: Fmt; paid: boolean }) {
  const next = reg.status === "draft" ? "Finish your registration" : reg.status === "submitted" ? "Complete your payment to confirm your place"
    : paid ? "Join your next session and submit this week's task" : "We'll email you about the next step";
  return (
    <section className="relative overflow-hidden rounded-[28px] bg-[#2F4157] p-6 text-white md:p-10" aria-labelledby="su-h">
      <div className="relative z-10 max-w-[640px]">
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-white/70">Step Up · English for Careers &amp; Internship Readiness</p>
        <h1 id="su-h" className="mt-3 text-3xl font-bold tracking-tight md:text-4xl">{cohort ? cohort.name : "Your Step Up programme"}</h1>
        <p className="mt-2 text-lg text-white/80">{cohort ? `${fmt.date(cohort.starts_on)} to ${fmt.date(cohort.ends_on)} · online` : "Your cohort and schedule appear here once they're assigned."}</p>
        <dl className="mt-6 flex flex-wrap gap-3 text-base">
          <div className="rounded-full bg-white/12 px-4 py-1.5"><dt className="sr-only">Status</dt><dd data-testid="stepup-status">{REG_STATUS[reg.status] ?? reg.status}</dd></div>
          <div className="rounded-full bg-white/12 px-4 py-1.5"><dt className="sr-only">Package</dt><dd>{pkg ? `${pkg.name} package` : "Package not chosen yet"}</dd></div>
        </dl>
        <p className="mt-6 text-base"><span className="font-semibold">Next step: </span>{next}</p>
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-2 right-4 hidden h-[200px] w-[180px] md:block">
        <ElcoActorLazy pose="professional" alt="" style={{ height: 196 }} />
      </div>
    </section>
  );
}

/** The four weeks, with the current week highlighted once the cohort has dates. */
function Journey({ cohort, preview }: { cohort: StepUpCohort | null; preview?: boolean }) {
  const start = cohort ? Date.parse(`${cohort.starts_on}T00:00:00+07:00`) : NaN;
  const week = Number.isFinite(start) && Date.now() >= start ? Math.min(4, Math.floor((Date.now() - start) / (7 * 864e5)) + 1) : 0;
  return (
    <section aria-labelledby="su-journey">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 id="su-journey" className="text-2xl font-bold">{preview ? "What the four weeks look like" : "Your four-week journey"}</h2>
        <Link href={`${STEPUP_PATH}#journey`} className="text-base font-semibold text-[#577E90] hover:underline">Full programme</Link>
      </div>
      <ol className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {WEEKS.map((w) => {
          const state = week === 0 ? "upcoming" : w.n < week ? "done" : w.n === week ? "now" : "upcoming";
          return (
            <li key={w.n} className={cn(card, "p-5", state === "now" && "border-[#2F4157] shadow-[0_10px_28px_rgba(47,65,87,0.12)]")} data-testid={`stepup-week-${w.n}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold uppercase tracking-[0.1em] text-[#577E90]">Week {w.n}</span>
                {state === "now" && <span className={tag}>This week</span>}
                {state === "done" && <CheckCircle2 size={18} className="text-[#2E6B4F]" aria-label="Done" />}
              </div>
              <h3 className="mt-1 text-lg font-bold leading-snug">{w.title}</h3>
              <p className="mt-3 rounded-xl bg-[#F4F7FA] px-3 py-2 text-sm"><span className="font-semibold">Task: </span>{w.task}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Announcements({ cohort }: { cohort: StepUpCohort | null }) {
  return (
    <section className={cn(card, "flex gap-4 p-5")} aria-labelledby="su-ann">
      <Megaphone size={22} className="mt-0.5 shrink-0 text-[#577E90]" aria-hidden="true" />
      <div>
        <h2 id="su-ann" className="text-lg font-bold">Announcements and materials</h2>
        <p className="mt-1 text-base text-[#2F4157]/75">{cohort?.welcome_note || "The programme team posts announcements, slides and templates here and in your cohort group as each week opens. Session recordings appear under each session."}</p>
      </div>
    </section>
  );
}

function Stat({ icon: Icon, label, value, sub }: { icon: typeof CalendarClock; label: string; value: string; sub?: string }) {
  return (
    <div className={cn(card, "p-5")}>
      <p className="flex items-center gap-2 text-sm font-semibold text-[#577E90]"><Icon size={16} /> {label}</p>
      <p className="mt-2 text-xl font-bold">{value}</p>
      {sub && <p className="mt-1 truncate text-base text-[#2F4157]/65">{sub}</p>}
    </div>
  );
}

function PayCard({ reg, live, checkoutOpen, onDone }: { reg: Reg; live?: Order; checkoutOpen: boolean; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function pay() {
    setBusy(true); setMsg("");
    try {
      const r = await fetch("/api/step-up/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ registration_id: reg.id }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || "Couldn't start the payment.");
      const back = () => { window.location.href = `${STEPUP_DASHBOARD}?order_id=${encodeURIComponent(j.order.order_id)}`; };
      try {
        await loadSnap(j.snap_js, j.client_key);
        window.snap!.pay(j.token, { onSuccess: back, onPending: back, onError: back, onClose: () => { setBusy(false); onDone(); } });
      } catch { window.location.href = j.redirect_url; }
    } catch (e) { setMsg((e as Error).message); setBusy(false); }
  }
  return (
    <div className={cn(card, "p-5")} data-testid="stepup-pay">
      <h2 className="text-xl font-bold">Confirm your place</h2>
      <p className="mt-2 text-base text-[#2F4157]/75">
        Package: <strong className="capitalize">{reg.package_code}</strong>.{" "}
        {checkoutOpen ? "Pay securely with Midtrans (bank transfer, QRIS, e-wallets or cards). Your place is confirmed once Midtrans confirms the payment." : "Payment isn't open yet. Your registration is saved and we'll email you when it opens."}
      </p>
      {live && <p className="mt-2 text-base">Open payment: <strong>{idr(live.amount_idr)}</strong>{live.early_bird ? ` (early bird, was ${idr(live.list_price_idr)})` : ""}.</p>}
      {msg && <p className="mt-3 rounded-xl bg-[#FDECEC] px-4 py-3 text-base text-[#9B2C2C]" role="alert">{msg}</p>}
      <div className="mt-4 flex flex-wrap gap-3">
        {checkoutOpen && <button type="button" className={btnPrimary} onClick={pay} disabled={busy} data-testid="stepup-pay-btn">{busy && <Loader2 className="animate-spin" size={16} />} {live ? "Continue payment" : "Pay now"}</button>}
        <Link href={`${STEPUP_DASHBOARD}/register`} className={btnSecondary}>Edit registration</Link>
      </div>
    </div>
  );
}

type Fmt = ReturnType<typeof useLocalFormat>;

function Sessions({ sessions }: { sessions: Session[] }) {
  const fmt = useLocalFormat();
  return (
    <section className={cn(card, "p-5")} aria-labelledby="ses-h">
      <h2 id="ses-h" className="text-xl font-bold">Programme</h2>
      <p className="mt-1 text-sm text-[#2F4157]/60">Times are shown in {fmt.zone}.</p>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {WEEKS.map((w) => {
          const list = sessions.filter((s) => s.week === w.n);
          return (
            <div key={w.n} className="rounded-xl border border-[#E3E7ED] p-4">
              <p className="text-sm font-bold text-[#577E90]">Week {w.n}</p>
              <p className="text-lg font-semibold">{w.title}</p>
              {list.length === 0 ? <p className="mt-2 text-base text-[#2F4157]/60">Schedule coming soon.</p> : (
                <ul className="mt-2 space-y-2">
                  {list.map((s) => (
                    <li key={s.id} className="text-base">
                      <span className="font-semibold">{s.title}</span> <span className={tag}>{SESSION_KINDS[s.kind] ?? s.kind}</span>
                      <span className="block text-[#2F4157]/70">{fmt.dateTime(s.starts_at)}{s.host_name ? ` · ${s.host_name}` : ""}{s.status === "cancelled" ? " · cancelled" : ""}</span>
                      <span className="flex gap-3">
                        {s.meeting_url && Date.parse(s.ends_at) > Date.now() && <a className="font-semibold text-[#577E90] underline" href={s.meeting_url} target="_blank" rel="noreferrer">Join</a>}
                        {s.recording_url && <a className="font-semibold text-[#577E90] underline" href={s.recording_url} target="_blank" rel="noreferrer">Recording</a>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Tasks({ assignments, subs, supabase, onDone, fmt }: { assignments: Assignment[]; subs: Submission[]; supabase: DashboardCtx["supabase"]; onDone: () => void; fmt: Fmt }) {
  const [open, setOpen] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  async function send(id: string) {
    setMsg("");
    const { error } = await supabase.rpc("stepup_submit_assignment", { p_assignment: id, p_link: link.trim() || null, p_text: text.trim() || null });
    if (error) { setMsg(error.message.includes("link") ? "Links must start with https://" : "Couldn't submit. Add a link or an answer and try again."); return; }
    play("xp"); setOpen(null); setLink(""); setText(""); onDone();
  }
  return (
    <section className={cn(card, "p-5")} aria-labelledby="task-h">
      <h2 id="task-h" className="text-xl font-bold">Tasks</h2>
      {assignments.length === 0 ? <p className="mt-2 text-base text-[#2F4157]/60">Tasks appear here when your cohort starts.</p> : (
        <ul className="mt-3 divide-y divide-[#E3E7ED]">
          {assignments.map((a) => {
            const s = subs.find((x) => x.assignment_id === a.id);
            return (
              <li key={a.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-base"><span className="text-[#577E90]">Week {a.week} · </span><strong>{a.title}</strong>{a.due_at ? ` · due ${fmt.dateTime(a.due_at)}` : ""}</span>
                  {s ? <span className={tag}><CheckCircle2 size={14} className="mr-1" /> {s.status === "reviewed" ? "Reviewed" : s.status === "needs_revision" ? "Needs revision" : "Submitted"}</span>
                    : <button type="button" className="font-semibold text-[#577E90] underline" onClick={() => setOpen(open === a.id ? null : a.id)}>Submit</button>}
                </div>
                {a.instructions && <p className="mt-1 whitespace-pre-line text-base text-[#2F4157]/70">{a.instructions}</p>}
                {s?.feedback && <p className="mt-2 rounded-lg bg-[#F6F8FB] p-3 text-base"><strong>Feedback: </strong>{s.feedback}</p>}
                {(open === a.id || s?.status === "needs_revision") && open === a.id && (
                  <div className="mt-3 space-y-2">
                    <input className={inputClass} placeholder="Link (Google Doc, Drive, video) — https://…" value={link} onChange={(e) => setLink(e.target.value)} maxLength={500} />
                    <textarea className={cn(inputClass, "min-h-[90px]")} placeholder="Or write your answer" value={text} onChange={(e) => setText(e.target.value)} maxLength={6000} />
                    {msg && <p className="text-base text-[#9B2C2C]" role="alert">{msg}</p>}
                    <button type="button" className={btnPrimary} onClick={() => send(a.id)}>Send</button>
                  </div>
                )}
                {s?.status === "needs_revision" && open !== a.id && <button type="button" className="mt-2 font-semibold text-[#577E90] underline" onClick={() => setOpen(a.id)}>Resubmit</button>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const MINE = ["saved", "application_pending", "applied", "withdrawn"] as const;

function Opportunities({ opps, apps, supabase, onDone, fmt }: { opps: Opp[]; apps: App[]; supabase: DashboardCtx["supabase"]; onDone: () => void; fmt: Fmt }) {
  const [msg, setMsg] = useState("");
  async function setStatus(opp: string, status: string) {
    setMsg("");
    const { error } = await supabase.rpc("stepup_my_application", { p_opportunity: opp, p_status: status, p_note: null, p_share: status === "applied" });
    if (error) { setMsg("Couldn't update. Please try again."); return; }
    onDone();
  }
  const byOpp = new Map(apps.map((a) => [a.opportunity_id, a]));
  return (
    <section className={cn(card, "p-5")} aria-labelledby="opp-h">
      <h2 id="opp-h" className="flex items-center gap-2 text-xl font-bold"><Briefcase size={18} /> Opportunities and applications</h2>
      <p className="mt-1 text-base text-[#2F4157]/65">Only confirmed partner roles and vacancies we checked on the employer&apos;s own site. Applying is your decision; employers decide who they hire.</p>
      {msg && <p className="mt-2 text-base text-[#9B2C2C]" role="alert">{msg}</p>}
      {opps.length === 0 ? <p className="mt-3 text-base text-[#2F4157]/60">Opportunities are added during the programme. You&apos;ll see them here.</p> : (
        <ul className="mt-3 grid gap-3 lg:grid-cols-2">
          {opps.map((o) => {
            const a = byOpp.get(o.id);
            return (
              <li key={o.id} className="rounded-xl border border-[#E3E7ED] p-4" data-testid="stepup-opp">
                <p className="text-sm font-semibold text-[#577E90]">{VERIFICATION[o.verification]}</p>
                <p className="text-lg font-bold">{o.title}</p>
                <p className="text-base text-[#2F4157]/75">{o.organisation}{o.location ? ` · ${o.location}` : ""}{o.work_mode ? ` · ${o.work_mode}` : ""}</p>
                {o.compensation && <p className="text-base text-[#2F4157]/75">{o.compensation}</p>}
                {o.deadline && <p className="text-base text-[#2F4157]/75">Deadline {fmt.date(o.deadline)}</p>}
                {o.description && <p className="mt-2 line-clamp-3 text-base text-[#2F4157]/70">{o.description}</p>}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {a && <span className={tag}>{APP_STATUS[a.status] ?? a.status}</span>}
                  {o.apply_url && <a className="inline-flex items-center gap-1 font-semibold text-[#577E90] underline" href={o.apply_url} target="_blank" rel="noreferrer">How to apply <ExternalLink size={14} /></a>}
                  {(!a || (MINE as readonly string[]).includes(a.status)) && (
                    <select className="rounded-lg border border-[#E3E7ED] px-2 py-1 text-base" value={a && (MINE as readonly string[]).includes(a.status) ? a.status : ""} onChange={(e) => e.target.value && setStatus(o.id, e.target.value)} aria-label={`Track ${o.title}`}>
                      <option value="">Track…</option>
                      <option value="saved">Saved</option>
                      <option value="application_pending">Preparing</option>
                      <option value="applied">I applied</option>
                      <option value="withdrawn">Not applying</option>
                    </select>
                  )}
                </div>
                {a?.interview_at && <p className="mt-2 text-base">Interview: {fmt.dateTime(a.interview_at)}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
