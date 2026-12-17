"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Circle, ExternalLink, PlayCircle, UserCheck } from "lucide-react";
import { useViewer } from "@/components/os/apprentice-gate";
import { DATA_CHANGED, useDirectory, useQuery } from "@/components/os/data";
import { useOsMe } from "@/components/os/OsProvider";
import { PersonSelect } from "@/components/os/pickers";
import { useTour } from "@/components/os/tour/TourProvider";
import { Badge, Empty, Field, Loading, PageTitle, Section, Select, btn, btnDanger, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { CATEGORIES, COMPANY_INTRO, STATUS_LABEL, categoryLabel, divisionIntro, learningPath, progress, roleIntro, timeline, type Item } from "@/lib/os/apprenticeship";
import { ROLE_BY_KEY } from "@/lib/os/interview-bank";
import { fmtDate, fmtDateTime, personLabel } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Mine = { id: string; status: string; role_key: string | null; role_title: string; division_id: string; division: string; starts_on: string | null; ends_on: string | null; duration_days: number; review_note: string | null;
  manager: { id: string; name: string; short_name: string | null } | null; team: { name: string; manager: boolean }[]; items: Item[] };
type Appr = { id: string; person_id: string; application_id: string | null; division_id: string; role_key: string | null; role_title: string; manager_person_id: string | null; status: string; duration_days: number; starts_on: string | null; ends_on: string | null; invited_at: string; accepted_at: string | null; activated_at: string | null; review_note: string | null; converted_at: string | null; ended_note: string | null };
type Run = (label: string, p: PromiseLike<{ error: { message: string } | null }>) => Promise<boolean>;

// /os/onboarding: an apprentice's onboarding dashboard; for managers and People/HR, the apprentices they look after.
export default function OnboardingPage() {
  const viewer = useViewer();
  if (!viewer) return <Loading />;
  return viewer.apprentice ? <ApprenticeDashboard /> : viewer.manager || viewer.admin ? <TeamView admin={viewer.admin} /> : (
    <div><PageTitle title="Onboarding" /><Empty title="Nothing here for you" body="This page is for apprentices, their managers and People/HR. New to the Company OS? Start the tour from the Help Center." action={<Link className={btnPrimary} href="/os/help">Help Center</Link>} /></div>
  );
}

function useRun(after: () => void) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run: Run = async (label, p) => { const { error } = await p; setMsg(error ? { ok: false, text: `${label}: ${error.message}` } : { ok: true, text: `${label}: saved.` }); if (!error) after(); return !error; };
  const banner = msg && <p role="status" className={cn("mb-4 rounded-lg px-3 py-2 text-sm", msg.ok ? "bg-[#E7F4EC] text-[#22663F]" : "bg-[#FCE9E9] text-[#A12D2F]")}>{msg.text}</p>;
  return { run, banner };
}

function ApprenticeDashboard() {
  const { supabase, me } = useOsMe();
  const { start } = useTour();
  const mine = useQuery<Mine | null>((s) => s.rpc("os_my_apprenticeship"), []);
  const { run, banner } = useRun(mine.reload);
  useEffect(() => { const r = () => mine.reload(); window.addEventListener(DATA_CHANGED, r); return () => window.removeEventListener(DATA_CHANGED, r); }, [mine]);
  if (mine.loading && !mine.data) return <Loading />;
  const m = mine.data;
  if (!m) return <div><PageTitle title="Onboarding" /><Empty title="No apprenticeship found" body="Ask the People division if you expected one." /></div>;
  const pr = progress(m.items);
  const tl = timeline(m.starts_on, m.ends_on);
  const div = divisionIntro(m.division_id);
  const role = roleIntro(m.role_key);
  const path = learningPath(m.division_id);
  return (
    <div data-testid="os-onboarding">
      <PageTitle title={`Welcome, ${me.person.short_name || me.person.full_name.split(" ")[0]}`} description={`Apprentice · ${m.role_title} · ${m.division}${m.manager ? ` · Manager: ${m.manager.short_name || m.manager.name}` : ""}`}
        actions={<Badge tone={m.status === "converted" ? "green" : m.status === "in_review" ? "violet" : "blue"}>{STATUS_LABEL[m.status] ?? m.status}</Badge>} />
      {banner}
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <div className={cn(panel, "p-4")} data-tour="onboarding-progress" data-testid="os-onboarding-progress">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div><p className="text-sm font-semibold">Your progress</p><p className={cn("text-xs", muted)}>{pr.done} of {pr.total} steps confirmed{tl ? ` · day ${tl.day} of ${tl.total}${tl.overdue ? " · past the planned end" : ` · ${tl.left} days left`}` : ""}</p></div>
              <p className="text-3xl font-semibold tabular-nums">{pr.percent}%</p>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#EEF1F5]"><div className="h-full rounded-full bg-[#2F4157] transition-all" style={{ width: `${pr.percent}%` }} /></div>
            <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">{pr.byCategory.map((c) => (
              <li key={c.key} className="flex items-center gap-2 text-sm">{c.done === c.total ? <CheckCircle2 size={15} className="text-[#22663F]" aria-hidden="true" /> : <Circle size={15} className="text-[#A3AFBD]" aria-hidden="true" />}<span className="flex-1">{c.label}</span><span className={cn("text-xs tabular-nums", muted)}>{c.done}/{c.total}</span></li>
            ))}</ul>
            {pr.complete && m.status === "active" && <p className="mt-3 rounded-lg bg-[#E7F4EC] p-2 text-sm text-[#22663F]">Every step is done. Your manager writes the final review, then People/HR decide about your Associate role.</p>}
          </div>

          <Section title="Your checklist">
            <ol className="space-y-3" data-testid="os-onboarding-items">
              {CATEGORIES.flatMap((c) => m.items.filter((i) => i.category === c.key)).map((i) => <ItemCard key={i.id} i={i} active={["active", "in_review"].includes(m.status)} onTour={() => start("apprentice")}
                onConfirm={(text) => run("Step confirmed", supabase.rpc("os_apprenticeship_complete_item", { p_item: i.id, p_reflection: text, p_done: true }))} />)}
            </ol>
          </Section>

          <Section title={<span id="company">About IELSco</span>}>
            <p className="text-sm">{COMPANY_INTRO.mission}</p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">{COMPANY_INTRO.companies.map((c) => <li key={c.name} className="rounded-lg bg-[#F5F7FA] p-3 text-sm"><b>{c.name}</b><span className="block text-[#3A4B60]">{c.text}</span></li>)}</ul>
            <h3 className="mt-4 text-xs font-semibold text-[#66768A]">How we work</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{COMPANY_INTRO.howWeWork.map((x) => <li key={x}>{x}</li>)}</ul>
            <h3 className="mt-4 text-xs font-semibold text-[#66768A]">Values</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{COMPANY_INTRO.values.map((x) => <li key={x}>{x}</li>)}</ul>
          </Section>

          <Section title={<span id="division">Your division: {m.division}</span>}>
            {div && <p className="text-sm">{div.purpose}</p>}
            <h3 className="mt-3 text-xs font-semibold text-[#66768A]">Your team</h3>
            <ul className="mt-1 flex flex-wrap gap-1.5">{m.team.map((t) => <li key={t.name}><Badge tone={t.manager ? "violet" : "neutral"}>{t.name}{t.manager ? " · Manager" : ""}</Badge></li>)}{!m.team.length && <li className={cn("text-sm", muted)}>Your manager will introduce the team.</li>}</ul>
          </Section>

          <Section title={<span id="role">Your role: {m.role_title}</span>}>
            <p className="text-sm">{role?.summary ?? "Your manager will walk you through your role and first-month goals."}</p>
            <h3 className="mt-4 text-xs font-semibold text-[#66768A]">Learning path · {path.focus}</h3>
            <ol className="mt-2 space-y-2" data-testid="os-learning-path">{path.steps.map((s, n) => (
              <li key={s.title} className="flex gap-3 text-sm"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E4E9EF] text-xs font-semibold">{n + 1}</span>
                <span><b>{s.title}</b><span className="block text-[#3A4B60]">{s.detail}</span>{s.href && <Link className={cn(linkCls, "text-xs")} href={s.href}>Open</Link>}</span></li>
            ))}</ol>
          </Section>
        </div>
        <aside className="space-y-4">
          <div className={cn(panel, "p-4 text-sm")}>
            <p className="font-semibold">Your apprenticeship</p>
            <dl className="mt-2 space-y-1.5">
              <div className="flex justify-between gap-2"><dt className={muted}>Role</dt><dd className="text-right">{m.role_title}</dd></div>
              <div className="flex justify-between gap-2"><dt className={muted}>Division</dt><dd className="text-right">{m.division}</dd></div>
              <div className="flex justify-between gap-2"><dt className={muted}>Manager</dt><dd className="text-right">{m.manager ? m.manager.short_name || m.manager.name : "—"}</dd></div>
              <div className="flex justify-between gap-2"><dt className={muted}>Dates</dt><dd className="text-right">{m.starts_on ? `${fmtDate(m.starts_on)} – ${fmtDate(m.ends_on)}` : "Not set"}</dd></div>
            </dl>
          </div>
          <div className={cn(panel, "p-4 text-sm")}>
            <p className="font-semibold">Need help?</p>
            <p className={cn("mt-1", muted)}>Ask your manager first. The Help Center has guides and the SOPs for your work.</p>
            <div className="mt-2 flex flex-wrap gap-2"><Link className={btn} href="/os/help">Help Center</Link><button type="button" className={btn} onClick={() => start("apprentice")}><PlayCircle size={14} aria-hidden="true" />Restart tour</button></div>
          </div>
          {m.review_note && <div className={cn(panel, "p-4 text-sm")}><p className="font-semibold">Manager review</p><p className="mt-1 whitespace-pre-line">{m.review_note}</p></div>}
        </aside>
      </div>
    </div>
  );
}

function ItemCard({ i, active, onConfirm, onTour }: { i: Item; active: boolean; onConfirm: (text: string) => Promise<boolean>; onTour: () => void }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const done = !!i.completed_at;
  return (
    <li className={cn(panel, "p-3", done && "bg-[#FAFCFB]")} data-testid="os-onboarding-item">
      <div className="flex items-start gap-3">
        {done ? <CheckCircle2 size={18} className="mt-0.5 text-[#22663F]" aria-label="Done" /> : <Circle size={18} className="mt-0.5 text-[#A3AFBD]" aria-label="Not done" />}
        <div className="min-w-0 flex-1">
          <p className="text-xs text-[#66768A]">{categoryLabel(i.category)}</p>
          <p className="font-medium">{i.title}</p>
          {i.body && <p className="mt-0.5 text-sm text-[#3A4B60]">{i.body}</p>}
          {i.link && !i.link.includes("tour=") && <Link className={cn(linkCls, "text-sm")} href={i.link}>Open <ExternalLink size={12} className="inline" aria-hidden="true" /></Link>}
          {done && <p className="mt-1 text-xs text-[#22663F]">Confirmed {fmtDateTime(i.completed_at)}{i.reflection ? `: "${i.reflection}"` : ""}</p>}
          {i.manager_note && <p className="mt-1 rounded-md bg-[#F5F7FA] p-2 text-xs"><b>Manager note:</b> {i.manager_note}</p>}
          {!done && active && (i.category === "os_tour" ? (
            <button type="button" className={cn(btnPrimary, "mt-2")} onClick={onTour} data-testid="os-onboarding-tour"><PlayCircle size={14} aria-hidden="true" />Start the tour</button>
          ) : i.confirmed_by === "manager" ? (
            <p className={cn("mt-1 text-xs", muted)}>Your manager confirms this step.</p>
          ) : open ? (
            <div className="mt-2 space-y-2">
              <label className="block text-xs font-medium text-[#3A4B60]" htmlFor={`r-${i.id}`}>In your own words: what did you learn or agree? (one or two sentences)</label>
              <textarea id={`r-${i.id}`} className={input} rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} data-testid="os-onboarding-reflection" />
              <div className="flex gap-2"><button type="button" className={btnPrimary} disabled={text.trim().length < 10} onClick={async () => { if (await onConfirm(text)) setOpen(false); }} data-testid="os-onboarding-confirm">Confirm</button><button type="button" className={btn} onClick={() => setOpen(false)}>Cancel</button></div>
            </div>
          ) : <button type="button" className={cn(btn, "mt-2")} onClick={() => setOpen(true)} data-testid="os-onboarding-open-confirm">I&apos;ve done this</button>)}
        </div>
      </div>
    </li>
  );
}

// ── Managers and People/HR ──────────────────────────────────────────────────────────────────────────────────────────
type Ready = { application_id: string; assigned_division_id: string | null; assigned_role: string | null };
function TeamView({ admin }: { admin: boolean }) {
  const { supabase } = useOsMe();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const search = useSearchParams();
  const router = useRouter();
  const list = useQuery<Appr[]>((s) => s.from("os_apprenticeships").select("id, person_id, application_id, division_id, role_key, role_title, manager_person_id, status, duration_days, starts_on, ends_on, invited_at, accepted_at, activated_at, review_note, converted_at, ended_note").order("invited_at", { ascending: false }), []);
  const items = useQuery<(Item & { apprenticeship_id: string })[]>((s) => s.from("os_apprenticeship_items").select("id, apprenticeship_id, category, title, body, link, confirmed_by, sort, completed_at, completed_by, reflection, manager_note, manager_note_at").order("sort"), []);
  const ready = useQuery<Ready[]>((s) => (admin ? s.from("os_recruitment_candidates").select("application_id, assigned_division_id, assigned_role").eq("final_decision", "advance").not("results_published_at", "is", null).is("employee_person_id", null) : Promise.resolve({ data: [], error: null })), [admin]);
  const apps = useQuery<{ id: string; full_name: string; email: string }[]>((s) => (admin ? s.from("career_applications").select("id, full_name, email").in("id", (ready.data ?? []).map((r) => r.application_id)) : Promise.resolve({ data: [], error: null })), [admin, (ready.data ?? []).length]);
  const reload = () => { list.reload(); items.reload(); ready.reload(); };
  const { run, banner } = useRun(reload);
  const sel = search.get("id");
  const rows = list.data ?? [];
  const current = rows.find((r) => r.id === sel) ?? null;
  const itemsOf = (id: string) => (items.data ?? []).filter((i) => i.apprenticeship_id === id);
  const divName = (id: string) => dir?.divisionById.get(id)?.name ?? id;
  if (list.loading && !list.data) return <Loading />;
  return (
    <div data-testid="os-apprentices">
      <PageTitle title="Apprentices" description={admin ? "People/HR view: every apprenticeship. Invite selected candidates, activate them, follow progress and decide conversions." : "The apprentices you manage: confirm orientation and check-ins, add notes and write the final review."} />
      {banner}
      {admin && (ready.data ?? []).length > 0 && <InviteBox ready={ready.data ?? []} apps={apps.data ?? []} divName={divName} run={run} supabase={supabase} />}
      {current ? <Detail a={current} items={itemsOf(current.id)} people={people} divName={divName} admin={admin} run={run} supabase={supabase} onBack={() => router.push("/os/onboarding")} /> : rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm" data-testid="os-apprentices-table">
            <thead><tr className={cn("text-left text-xs", muted)}><th className="py-2 pr-3">Apprentice</th><th className="pr-3">Role</th><th className="pr-3">Division</th><th className="pr-3">Manager</th><th className="pr-3">Status</th><th className="pr-3">Progress</th><th>Dates</th></tr></thead>
            <tbody>{rows.map((r) => { const pr = progress(itemsOf(r.id)); return (
              <tr key={r.id} className="border-t border-[#EEF1F5]">
                <td className="py-2 pr-3"><Link className={cn(linkCls, "font-medium")} href={`/os/onboarding?id=${r.id}`}>{personLabel(people, r.person_id)}</Link></td>
                <td className="pr-3">{r.role_title}</td><td className="pr-3">{divName(r.division_id)}</td><td className="pr-3">{personLabel(people, r.manager_person_id, "—")}</td>
                <td className="pr-3"><Badge tone={r.status === "converted" ? "green" : r.status === "ended" ? "red" : r.status === "in_review" ? "violet" : r.status === "active" ? "blue" : "amber"}>{STATUS_LABEL[r.status]}</Badge></td>
                <td className="pr-3 tabular-nums">{pr.done}/{pr.total} · {pr.percent}%</td>
                <td className="text-xs">{r.starts_on ? `${fmtDate(r.starts_on)} – ${fmtDate(r.ends_on)}` : "—"}</td>
              </tr>); })}</tbody>
          </table>
        </div>
      ) : <Empty title="No apprentices yet" body={admin ? "Selected candidates appear above once their Advance decision is published." : "Apprentices you manage will appear here."} />}
    </div>
  );
}

function InviteBox({ ready, apps, divName, run, supabase }: { ready: Ready[]; apps: { id: string; full_name: string; email: string }[]; divName: (id: string) => string; run: Run; supabase: ReturnType<typeof useOsMe>["supabase"] }) {
  const [app, setApp] = useState("");
  const a = apps.find((x) => x.id === app);
  const r = ready.find((x) => x.application_id === app);
  const [email, setEmail] = useState("");
  const [manager, setManager] = useState("");
  const [starts, setStarts] = useState("");
  const [days, setDays] = useState("28");
  useEffect(() => { setEmail(a?.email ?? ""); }, [a?.email]);
  return (
    <Section title="Invite selected candidates">
      <div className={cn(panel, "grid gap-3 p-3 md:grid-cols-2")} data-testid="os-apprentice-invite">
        <Field label="Selected candidate">{(id) => <Select id={id} value={app} onChange={setApp} placeholder="Choose a candidate" options={ready.map((x) => ({ value: x.application_id, label: `${apps.find((y) => y.id === x.application_id)?.full_name ?? "Candidate"} · ${x.assigned_role ? ROLE_BY_KEY[x.assigned_role]?.title ?? x.assigned_role : "—"} · ${divName(x.assigned_division_id ?? "")}` }))} />}</Field>
        <Field label="Google account to sign in with" hint="The candidate's Google email; they must sign in with exactly this account.">{(id) => <input id={id} type="email" className={input} value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Field label="Manager">{(id) => <PersonSelect id={id} value={manager} onChange={setManager} placeholder="Choose the manager" />}</Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Start date">{(id) => <input id={id} type="date" className={input} value={starts} onChange={(e) => setStarts(e.target.value)} />}</Field>
          <Field label="Length (days)">{(id) => <input id={id} type="number" min={7} max={120} className={input} value={days} onChange={(e) => setDays(e.target.value)} />}</Field>
        </div>
        <div className="md:col-span-2 flex flex-wrap items-center gap-2">
          <button type="button" className={btnPrimary} disabled={!app || !email || !manager} data-testid="os-apprentice-invite-save"
            onClick={async () => { if (await run("Invited", supabase.rpc("os_apprenticeship_invite", { p_app: app, p_google_account: email, p_manager: manager, p_role_title: r?.assigned_role ? ROLE_BY_KEY[r.assigned_role]?.title ?? null : null, p_starts: starts || null, p_days: Number(days) || 28 }))) setApp(""); }}>Create invitation</button>
          <span className={cn("text-xs", muted)}>Creates a restricted Apprentice record. Nothing is emailed automatically: tell the candidate to sign in at os.ielsco.com with this Google account and accept.</span>
        </div>
      </div>
    </Section>
  );
}

function Detail({ a, items, people, divName, admin, run, supabase, onBack }: { a: Appr; items: (Item & { apprenticeship_id: string })[]; people: Map<string, { full_name: string; short_name: string | null }>; divName: (id: string) => string; admin: boolean; run: Run; supabase: ReturnType<typeof useOsMe>["supabase"]; onBack: () => void }) {
  const pr = progress(items);
  const [review, setReview] = useState(a.review_note ?? "");
  const [endNote, setEndNote] = useState("");
  const [newItem, setNewItem] = useState({ category: "intro_tasks", title: "", confirmed_by: "manager" });
  const [ends, setEnds] = useState(a.ends_on ?? "");
  const [mgr, setMgr] = useState(a.manager_person_id ?? "");
  const open = ["active", "in_review"].includes(a.status);
  const grouped = useMemo(() => CATEGORIES.flatMap((c) => items.filter((i) => i.category === c.key)), [items]);
  return (
    <div className="space-y-6" data-testid="os-apprentice-detail">
      <button type="button" className={btn} onClick={onBack}>← All apprentices</button>
      <div className={cn(panel, "flex flex-wrap items-center gap-4 p-4")}>
        <div className="min-w-0 flex-1"><p className="text-lg font-semibold">{personLabel(people, a.person_id)}</p><p className={cn("text-sm", muted)}>{a.role_title} · {divName(a.division_id)} · Manager {personLabel(people, a.manager_person_id, "—")} · {a.starts_on ? `${fmtDate(a.starts_on)} – ${fmtDate(a.ends_on)}` : "dates not set"}</p></div>
        <Badge tone={a.status === "converted" ? "green" : "blue"}>{STATUS_LABEL[a.status]}</Badge>
        <p className="text-2xl font-semibold tabular-nums">{pr.percent}%</p>
      </div>
      {admin && a.status === "accepted" && <div className={cn(panel, "flex flex-wrap items-center gap-2 p-3 text-sm")}><span className="flex-1">Accepted {fmtDateTime(a.accepted_at)}. Activate to open Apprentice access.</span><button type="button" className={btnPrimary} onClick={() => run("Activated", supabase.rpc("os_apprenticeship_activate", { p_id: a.id }))} data-testid="os-apprentice-activate">Activate</button></div>}
      {a.status === "invited" && <p className={cn(panel, "p-3 text-sm")}>Invited {fmtDateTime(a.invited_at)}. Waiting for them to sign in with their Google account and accept.</p>}

      <Section title="Checklist">
        <ol className="space-y-2">{grouped.map((i) => <ManagerItem key={i.id} i={i} open={open} admin={admin} run={run} supabase={supabase} people={people} />)}</ol>
        {open && (
          <div className="mt-3 grid gap-2 sm:grid-cols-[10rem_1fr_9rem_auto]">
            <Select ariaLabel="Category" value={newItem.category} onChange={(v) => setNewItem((x) => ({ ...x, category: v }))} options={CATEGORIES.map((c) => ({ value: c.key, label: c.label }))} />
            <input className={input} placeholder="Add a requirement" value={newItem.title} maxLength={200} onChange={(e) => setNewItem((x) => ({ ...x, title: e.target.value }))} aria-label="New requirement" />
            <Select ariaLabel="Confirmed by" value={newItem.confirmed_by} onChange={(v) => setNewItem((x) => ({ ...x, confirmed_by: v }))} options={[{ value: "manager", label: "Manager confirms" }, { value: "self", label: "Apprentice confirms" }]} />
            <button type="button" className={btn} disabled={newItem.title.trim().length < 2} onClick={async () => { if (await run("Requirement added", supabase.rpc("os_apprenticeship_add_item", { p_id: a.id, p_category: newItem.category, p_title: newItem.title, p_body: null, p_confirmed_by: newItem.confirmed_by, p_link: null }))) setNewItem((x) => ({ ...x, title: "" })); }}>Add</button>
          </div>
        )}
      </Section>

      <Section title="Final review and decision">
        <div className="space-y-2 text-sm">
          <Field label="Manager review (shared with the apprentice)">{(id) => <textarea id={id} className={input} rows={4} maxLength={4000} value={review} disabled={!open} onChange={(e) => setReview(e.target.value)} data-testid="os-apprentice-review" />}</Field>
          {open && <button type="button" className={btn} disabled={review.trim().length < 10 || review === a.review_note} onClick={() => run("Review", supabase.rpc("os_apprenticeship_review", { p_id: a.id, p_note: review }))}>Save review</button>}
          {open && <UpgradePanel a={a} complete={pr.complete} done={pr.done} total={pr.total} run={run} supabase={supabase} />}
          {a.status === "converted" && <p className="text-[#22663F]">Converted to Associate {fmtDateTime(a.converted_at)}.</p>}
          {a.status === "ended" && <p className="text-[#A12D2F]">Ended: {a.ended_note}</p>}
        </div>
      </Section>

      {admin && !["converted", "ended"].includes(a.status) && (
        <Section title="Settings (People/HR)">
          <div className="grid gap-3 text-sm md:grid-cols-3">
            <Field label="Planned end date">{(id) => <input id={id} type="date" className={input} value={ends} onChange={(e) => setEnds(e.target.value)} />}</Field>
            <Field label="Manager">{(id) => <PersonSelect id={id} value={mgr} onChange={setMgr} />}</Field>
            <div className="flex items-end"><button type="button" className={btn} onClick={() => run("Apprenticeship updated", supabase.rpc("os_apprenticeship_update", { p_id: a.id, p_patch: { ...(ends && ends !== a.ends_on ? { ends_on: ends } : {}), ...(mgr && mgr !== a.manager_person_id ? { manager_person_id: mgr } : {}) } }))}>Save settings</button></div>
            <div className="md:col-span-3 flex flex-wrap items-end gap-2">
              <input className={cn(input, "max-w-md")} placeholder="Reason for ending (internal)" value={endNote} onChange={(e) => setEndNote(e.target.value)} aria-label="Reason for ending" />
              <button type="button" className={btnDanger} disabled={endNote.trim().length < 5} onClick={() => { if (confirm("End this apprenticeship? Their Company OS access closes.")) run("Apprenticeship ended", supabase.rpc("os_apprenticeship_end", { p_id: a.id, p_note: endNote })); }}>End apprenticeship</button>
            </div>
          </div>
        </Section>
      )}
    </div>
  );
}

function ManagerItem({ i, open, admin, run, supabase, people }: { i: Item; open: boolean; admin: boolean; run: Run; supabase: ReturnType<typeof useOsMe>["supabase"]; people: Map<string, { full_name: string; short_name: string | null }> }) {
  const [note, setNote] = useState(i.manager_note ?? "");
  const done = !!i.completed_at;
  return (
    <li className={cn(panel, "p-3 text-sm")} data-testid="os-apprentice-item">
      <div className="flex flex-wrap items-start gap-2">
        {done ? <CheckCircle2 size={16} className="mt-0.5 text-[#22663F]" aria-label="Done" /> : <Circle size={16} className="mt-0.5 text-[#A3AFBD]" aria-label="Not done" />}
        <div className="min-w-0 flex-1">
          <p><span className={cn("text-xs", muted)}>{categoryLabel(i.category)} · {i.confirmed_by === "manager" ? "manager confirms" : "apprentice confirms"}</span><br /><b>{i.title}</b></p>
          {done && <p className="text-xs text-[#22663F]">Done {fmtDateTime(i.completed_at)} by {personLabel(people, i.completed_by ?? null, "—")}{i.reflection ? `: "${i.reflection}"` : ""}</p>}
        </div>
        {open && i.confirmed_by === "manager" && <button type="button" className={done ? btn : btnPrimary} onClick={() => run(done ? "Reopened" : "Confirmed", supabase.rpc("os_apprenticeship_complete_item", { p_item: i.id, p_reflection: null, p_done: !done }))}>{done ? "Reopen" : "Confirm done"}</button>}
        {admin && open && !done && <button type="button" className={btnDanger} onClick={() => { if (confirm("Remove this requirement?")) run("Requirement removed", supabase.rpc("os_apprenticeship_remove_item", { p_item: i.id })); }}>Remove</button>}
      </div>
      {open && (
        <div className="mt-2 flex gap-2">
          <input className={cn(input, "text-xs")} placeholder="Manager note (the apprentice sees it)" value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} aria-label={`Note on ${i.title}`} />
          <button type="button" className={btn} disabled={note === (i.manager_note ?? "")} onClick={() => run("Note", supabase.rpc("os_apprenticeship_note", { p_item: i.id, p_note: note }))}>Save note</button>
        </div>
      )}
      {!open && i.manager_note && <p className="mt-1 text-xs">Note: {i.manager_note}</p>}
    </li>
  );
}

const UPGRADE_CHECKS = [
  { key: "onboarding_completed", label: "Onboarding is completed" },
  { key: "policies_understood", label: "They understand the confidentiality and acceptable-use policies" },
  { key: "division_assigned", label: "They are assigned to a division" },
  { key: "involved_in_work", label: "They are already involved in real work" },
  { key: "ready_for_permissions", label: "They are ready for Associate permissions (create and edit work)" },
];
// Upgrade from Apprentice to Associate: never automatic and never by date. The apprentice's manager, the division
// manager, People/HR or a founder confirms five facts and writes why; the confirmation and who gave it are recorded.
function UpgradePanel({ a, complete, done, total, run, supabase }: { a: Appr; complete: boolean; done: number; total: number; run: Run; supabase: ReturnType<typeof useOsMe>["supabase"] }) {
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [note, setNote] = useState("");
  const all = UPGRADE_CHECKS.every((c) => checks[c.key]);
  return (
    <div className="mt-3 space-y-2 border-t border-[#EEF1F5] pt-3" data-testid="os-apprentice-upgrade">
      <p className="font-medium">Upgrade to Associate</p>
      {!complete && <p className={cn("text-xs", muted)}>Onboarding requirements confirmed so far: {done}/{total}.</p>}
      {UPGRADE_CHECKS.map((c) => <label key={c.key} className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={!!checks[c.key]} onChange={(e) => setChecks({ ...checks, [c.key]: e.target.checked })} />{c.label}</label>)}
      <Field label="Why they are ready (recorded)">{(id) => <textarea id={id} rows={2} className={input} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      <button type="button" className={btnPrimary} disabled={!all || note.trim().length < 10} data-testid="os-apprentice-convert"
        onClick={() => { if (confirm("Upgrade to Associate? They get normal team access in their division (create and edit work). This is recorded with your name.")) run("Upgraded to Associate", supabase.rpc("os_apprenticeship_upgrade", { p_id: a.id, p_checks: checks, p_note: note })); }}><UserCheck size={15} aria-hidden="true" />Upgrade to Associate</button>
    </div>
  );
}
