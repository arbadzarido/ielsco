"use client";

// Outside guests on one project (migration 20270131000000_company_os_project_guests.sql).
// A guest sees only the projects they hold a live grant on. The database enforces that on every request; these
// components keep guests on those pages and give founders the controls to add and end guest access.
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useOs, useOsMe } from "./OsProvider";
import { friendlyError, invalidateDirectory, useQuery } from "./data";
import { Empty, ErrorLine, Field, Loading, PageTitle, Select, StatusBadge, btn, btnDanger, btnPrimary, input, muted, panel } from "./ui";
import { Watermark } from "./apprentice-gate";
import { fmtDate } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

export function useIsGuest(): boolean {
  const { state } = useOs();
  return state.status === "ready" && state.me.person.org_role === "guest";
}

// Guests use their projects (and the tasks in them), My tasks, My information (the secure personal-data form, which
// writes only their own row) and My account. Anything else would be empty.
const GUEST_PATHS = [/^\/os\/?$/, /^\/os\/projects\/PRJ-[0-9]+\/?$/, /^\/os\/tasks(\/|$)/, /^\/os\/my-info(\/|$)/, /^\/os\/account(\/|$)/];

export function GuestGuard({ children }: { children: ReactNode }) {
  const { state } = useOs();
  const pathname = usePathname();
  if (!(state.status === "ready" && state.me.person.org_role === "guest")) return <>{children}</>;
  const mark = <Watermark label={`${state.me.person.full_name} (${state.me.person.id})`} />;
  if (pathname === "/os" || pathname === "/os/") return <>{mark}<GuestHome /></>;
  if (!GUEST_PATHS.some((r) => r.test(pathname)))
    return <Empty title="Not part of your project" body="As a guest you can open the project you were invited to, its tasks, My information and your account." action={<Link className={btnPrimary} href="/os">Go to my project</Link>} />;
  return <>{mark}{children}</>;
}

type GuestProject = { project_id: string; name: string; status: string; start_date: string | null; due_date: string | null; title: string | null; level: string; expires_at: string | null };

export function GuestHome() {
  const { me } = useOsMe();
  const router = useRouter();
  const projects = useQuery<GuestProject[]>((s) => s.rpc("os_my_guest_projects"), []);
  const only = projects.data?.length === 1 ? projects.data[0].project_id : null;
  useEffect(() => { if (only) router.replace(`/os/projects/${only}`); }, [only, router]);
  if (projects.loading && !projects.data) return <Loading />;
  if (only) return <Loading label="Opening your project…" />;
  return (
    <div>
      <PageTitle title={`Welcome, ${(me.person.short_name || me.person.full_name).split(" ")[0]}`} description="You're a guest in IELSco's Company OS. You can see only the projects below." />
      {projects.data && !projects.data.length
        ? <Empty title="No project is open to you right now" body="Your access may have ended. If that's unexpected, ask the IELSco founder who invited you." />
        : <ul className={cn(panel, "divide-y divide-[#F0F2F5]")} data-testid="os-guest-projects">
            {(projects.data ?? []).map((p) => (
              <li key={p.project_id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <Link href={`/os/projects/${p.project_id}`} className="min-w-0 flex-1 font-medium hover:underline">{p.name}</Link>
                {p.title && <span className={muted}>{p.title}</span>}
                <StatusBadge value={p.status} />
                <span className={cn("text-xs", muted)}>{p.level === "edit" ? "Can edit" : "View only"} · until {fmtDate(p.expires_at)}</span>
              </li>
            ))}
          </ul>}
    </div>
  );
}

type GuestRow = { person_id: string; full_name: string; google_account: string; status: string; title: string | null; level: string | null; expires_at: string | null; signed_in: boolean };

// Founders: who from outside IELSco is on this project, and the controls to add or end it.
export function ProjectGuests({ projectId, onChanged }: { projectId: string; onChanged: () => void }) {
  const { me, supabase } = useOsMe();
  const rows = useQuery<GuestRow[]>((s) => me.isAdmin ? s.rpc("os_project_guests", { p_project: projectId }) : Promise.resolve({ data: [], error: null }), [projectId, me.isAdmin]);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ name: "", email: "", title: "", level: "edit", until: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!me.isAdmin) return null;
  const done = () => { invalidateDirectory(supabase); rows.reload(); onChanged(); };
  async function add() {
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc("os_project_guest_add", { p_project: projectId, p_full_name: f.name, p_google_email: f.email, p_title: f.title, p_level: f.level, p_until: f.until || null });
    setBusy(false);
    if (error) return setErr(friendlyError(error.message));
    setF({ name: "", email: "", title: "", level: "edit", until: "" }); setAdding(false); done();
  }
  async function end(g: GuestRow) {
    const reason = window.prompt(`End ${g.full_name}'s access to this project? Give a reason (kept in the audit log).`);
    if (!reason) return;
    const { error } = await supabase.rpc("os_project_guest_end", { p_project: projectId, p_person: g.person_id, p_reason: reason });
    if (error) setErr(friendlyError(error.message)); else done();
  }
  return (
    <section className={cn(panel, "p-4")} data-testid="os-project-guests">
      <h2 className="text-sm font-semibold">Guests from outside IELSco</h2>
      <p className={cn("mt-1 text-xs", muted)}>They see this project only: its tasks, team names, events and comments. Nothing else in the OS.</p>
      <ul className="mt-2 space-y-2">
        {(rows.data ?? []).map((g) => (
          <li key={g.person_id} className="text-sm">
            <div className="flex items-center gap-2"><span className="flex-1 font-medium">{g.full_name}</span>{g.level && <button type="button" className={btnDanger} onClick={() => end(g)}>End</button>}</div>
            <p className={cn("text-xs", muted)}>{[g.title, g.google_account, g.level ? `${g.level === "edit" ? "can edit" : "view only"} until ${fmtDate(g.expires_at)}` : "no access", g.signed_in ? "has signed in" : "not signed in yet"].filter(Boolean).join(" · ")}</p>
          </li>
        ))}
        {rows.data && !rows.data.length && <li className={cn("text-sm", muted)}>No guests.</li>}
      </ul>
      <ErrorLine message={err} />
      {adding ? (
        <div className="mt-3 space-y-2">
          <Field label="Name">{(id) => <input id={id} className={input} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
          <Field label="Google account" hint="They sign in with Google using exactly this email.">{(id) => <input id={id} type="email" className={input} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />}</Field>
          <Field label="Role on the project">{(id) => <input id={id} className={input} placeholder="Project Manager" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
          <Field label="Access">{(id) => <Select id={id} value={f.level} onChange={(v) => setF({ ...f, level: v })} options={[{ value: "edit", label: "Can add and edit tasks" }, { value: "view", label: "View only" }]} />}</Field>
          <Field label="Access ends" hint="Leave empty for one month after the project deadline.">{(id) => <input id={id} type="date" className={input} value={f.until} onChange={(e) => setF({ ...f, until: e.target.value })} />}</Field>
          <div className="flex gap-2"><button type="button" className={btnPrimary} disabled={busy || !f.name.trim() || !f.email.trim()} onClick={add}>{busy ? "Adding…" : "Add guest"}</button><button type="button" className={btn} onClick={() => setAdding(false)}>Cancel</button></div>
          <p className={cn("text-xs", muted)}>Nothing is emailed. Send them the link to os.ielsco.com yourself.</p>
        </div>
      ) : <button type="button" className={cn(btn, "mt-3")} onClick={() => setAdding(true)}>Add a guest</button>}
    </section>
  );
}
