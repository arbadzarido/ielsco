// Monthly manager report and open-task reminders (20270130000000) on a real, EMPTY PostgreSQL database with minimal
// stand-ins for the Supabase roles, os_people, the access helpers and the tables the report reads. Fake people only.
// Not part of `npm test`:
//   PGURL=postgres://postgres@localhost:5433/postgres node tests/db/company-os-manager-reports.pg.mjs supabase/migrations
import pg from "pg";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [dir = "supabase/migrations"] = process.argv.slice(2);
const client = new pg.Client({ connectionString: process.env.PGURL });
await client.connect();
let pass = 0, fail = 0;
const ok = (n) => { pass++; console.log("PASS", n); };
const bad = (n, w) => { fail++; console.log("FAIL", n, "->", w); };
const eq = (n, got, want) => (JSON.stringify(got) === JSON.stringify(want) ? ok(n) : bad(n, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`));

const P = { founder: "PPL-9001", mgr: "PPL-9002", mgr2: "PPL-9003", assoc: "PPL-9004", founder2: "PPL-9005", gone: "PPL-9006" };

await client.query(`
  drop schema if exists public cascade; create schema public;
  drop schema if exists os_private cascade; create schema os_private;
  do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
  do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
  do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
  grant usage on schema public, os_private to anon, authenticated, service_role;
  create table public.os_people (id text primary key, full_name text not null, org_role text not null, status text not null);
  create function public.os_current_person() returns text language sql stable as $f$ select nullif(current_setting('test.person', true), '') $f$;
  create function public.os_is_founder() returns boolean language sql stable security definer set search_path = '' as $f$
    select current_setting('test.aal', true) = 'aal2' and exists (select 1 from public.os_people where id = public.os_current_person() and org_role = 'founder' and status = 'active') $f$;
  create function public.os_caller_is_privileged() returns boolean language sql stable set search_path = '' as $f$
    select coalesce(nullif(current_setting('role', true), 'none'), session_user::text) not in ('authenticated', 'anon') $f$;
  create table public.os_person_divisions (person_id text, division_id text, is_manager boolean not null default false);
  create table public.os_tasks (id text primary key, title text not null, owner_person_id text, division_id text, status text not null,
    due_date date, completed_at timestamptz, blocker text, review_state text, proposal_state text not null default 'approved');
  create table public.os_task_submissions (id bigint generated always as identity primary key, task_id text, submitter_person_id text,
    submitted_at timestamptz, status text, reviewer_person_id text, reviewed_at timestamptz);
  create table public.os_documents (id text primary key, owner_person_id text, created_at timestamptz);
  create table public.os_recruitment_evaluations (id serial primary key, author_person_id text, created_at timestamptz);
  create table public.os_login_events (id serial primary key, person_id text, success boolean, at timestamptz);
  create table public.os_scorecards (person_id text, month date, status text, overall numeric);
  create table public.os_notifications (id bigint generated always as identity primary key, person_id text not null, kind text not null
    check (kind = any (array['task_assigned', 'scorecard'])), entity_type text not null check (entity_type = any (array['task', 'scorecard'])),
    entity_id text not null, title text not null, body text, actor_person_id text, dedupe_key text not null unique, created_at timestamptz default now(), read_at timestamptz);

  insert into public.os_people values ('${P.founder}', 'Test Founder', 'founder', 'active'), ('${P.founder2}', 'Old Founder', 'founder', 'offboarded'),
    ('${P.mgr}', 'Test Manager', 'manager', 'active'), ('${P.mgr2}', 'Second Manager', 'manager', 'onboarding'),
    ('${P.assoc}', 'Test Associate', 'member', 'active'), ('${P.gone}', 'Former Manager', 'manager', 'offboarded');
  insert into public.os_person_divisions values ('${P.mgr}', 'DIV-A', true), ('${P.assoc}', 'DIV-A', false), ('${P.mgr2}', 'DIV-B', true);
  insert into public.os_tasks (id, title, owner_person_id, division_id, status, due_date, completed_at, blocker, review_state, proposal_state) values
    ('TSK-0001', 'On time', '${P.mgr}', 'DIV-A', 'Done', '2026-11-10', '2026-11-09T05:00:00Z', null, 'approved', 'approved'),
    ('TSK-0002', 'Late', '${P.mgr}', 'DIV-A', 'Done', '2026-11-15', '2026-11-20T05:00:00Z', null, null, 'approved'),
    ('TSK-0003', 'Still open', '${P.mgr}', 'DIV-A', 'In Progress', '2026-11-20', null, null, null, 'approved'),
    ('TSK-0004', 'Stuck', '${P.mgr}', 'DIV-A', 'Blocked', '2026-11-25', null, 'Waiting on partner', null, 'approved'),
    ('TSK-0005', 'Dropped', '${P.mgr}', 'DIV-A', 'Cancelled', '2026-11-12', null, null, null, 'approved'),
    ('TSK-0006', 'Proposal', '${P.mgr}', 'DIV-A', 'Backlog', '2026-11-12', null, null, null, 'proposed'),
    ('TSK-0007', 'Next month', '${P.mgr}', 'DIV-A', 'Ready', '2026-12-05', null, null, null, 'approved'),
    ('TSK-0008', 'In review', '${P.mgr}', 'DIV-A', 'In Review', '2026-11-28', null, null, 'submitted', 'approved'),
    ('TSK-0009', 'No deadline', '${P.mgr}', 'DIV-A', 'Backlog', null, null, null, null, 'approved'),
    ('TSK-0010', 'Team open', '${P.assoc}', 'DIV-A', 'In Progress', '2026-11-05', null, null, null, 'approved'),
    ('TSK-0011', 'Team done', '${P.assoc}', 'DIV-A', 'Done', '2026-11-06', '2026-11-06T03:00:00Z', null, null, 'approved'),
    -- done at 23:30 WIB on the 30th (16:30 UTC) is November; 18:00 UTC on the 30th is 1 December in Jakarta
    ('TSK-0012', 'Late night', '${P.mgr}', 'DIV-A', 'Done', null, '2026-11-30T16:30:00Z', null, null, 'approved'),
    ('TSK-0013', 'December in Jakarta', '${P.mgr}', 'DIV-A', 'Done', null, '2026-11-30T18:00:00Z', null, null, 'approved');
  insert into public.os_task_submissions (task_id, submitter_person_id, submitted_at, status, reviewer_person_id, reviewed_at) values
    ('TSK-0001', '${P.mgr}', '2026-11-08T05:00:00Z', 'approved', '${P.founder}', '2026-11-09T05:00:00Z'),
    ('TSK-0002', '${P.mgr}', '2026-11-14T05:00:00Z', 'revision_requested', '${P.founder}', '2026-11-15T05:00:00Z'),
    ('TSK-0011', '${P.assoc}', '2026-11-05T05:00:00Z', 'approved', '${P.mgr}', '2026-11-06T02:00:00Z');
  insert into public.os_documents values ('DOC-1', '${P.mgr}', '2026-11-11T05:00:00Z'), ('DOC-2', '${P.mgr}', '2026-10-11T05:00:00Z');
  insert into public.os_recruitment_evaluations (author_person_id, created_at) values ('${P.mgr}', '2026-11-03T05:00:00Z'), ('${P.mgr}', '2026-11-04T05:00:00Z');
  insert into public.os_login_events (person_id, success, at) values ('${P.mgr}', true, '2026-11-02T01:00:00Z'), ('${P.mgr}', true, '2026-11-02T09:00:00Z'),
    ('${P.mgr}', true, '2026-11-03T01:00:00Z'), ('${P.mgr}', false, '2026-11-04T01:00:00Z'), ('${P.mgr}', true, '2026-11-30T18:00:00Z');
  insert into public.os_scorecards values ('${P.mgr}', '2026-11-01', 'finalised', 78);
`);

const mig = readFileSync(join(dir, "20270130000000_company_os_manager_monthly_reports.sql"), "utf8");
await client.query(mig);
await client.query(mig); // idempotent
ok("migration applies twice");

const as = async (who, aal, fn) => {
  await client.query("begin");
  try {
    await client.query(`select set_config('test.person', $1, true), set_config('test.aal', $2, true)`, [who ?? "", aal]);
    await client.query("set local role authenticated");
    return await fn();
  } finally { await client.query("rollback"); }
};
const asCommit = async (who, aal, fn) => {
  await client.query("begin");
  try {
    await client.query(`select set_config('test.person', $1, true), set_config('test.aal', $2, true)`, [who ?? "", aal]);
    await client.query("set local role authenticated");
    const r = await fn();
    await client.query("commit");
    return r;
  } catch (e) { await client.query("rollback"); throw e; }
};
const refused = async (name, fn, code = "42501") => {
  try { await fn(); bad(name, "was allowed"); } catch (e) { e.code === code ? ok(name) : bad(name, `${e.code} ${e.message}`); }
};

// ── Compiling ──
await refused("a manager cannot compile", () => as(P.mgr, "aal1", () => client.query("select public.os_manager_reports_compile('2026-11-01')")));
await refused("an associate cannot compile", () => as(P.assoc, "aal1", () => client.query("select public.os_manager_reports_compile('2026-11-01')")));
await refused("a founder without two-step verification cannot compile", () => as(P.founder, "aal1", () => client.query("select public.os_manager_reports_compile('2026-11-01')")));
await refused("a future month cannot be compiled", () => as(P.founder, "aal2", () => client.query("select public.os_manager_reports_compile((date_trunc('month', now()) + interval '2 months')::date)")), "22023");

const n = await asCommit(P.founder, "aal2", async () => (await client.query("select public.os_manager_reports_compile('2026-11-17') n")).rows[0].n);
eq("founder compiles every active or onboarding manager, not offboarded ones", n, 2);

const row = (await client.query(`select * from public.os_manager_reports where person_id = '${P.mgr}' and month = '2026-11-01'`)).rows[0];
const m = row.metrics;
eq("divisions managed", row.divisions, ["DIV-A"]);
eq("compiled_by is the founder", row.compiled_by, P.founder);
eq("as_of is the month end for a past month", m.as_of, "2026-11-30");
eq("tasks due: approved, not cancelled, due in November", m.tasks_due, 5); // 1, 2, 3, 4, 8 (5 is cancelled, 6 is a proposal)
eq("tasks done in the month (Jakarta time)", m.tasks_done, 3);
eq("done on time (no deadline counts as on time)", m.tasks_done_on_time, 2);
eq("open tasks due by month end", m.open_due, 3);
eq("overdue excludes work waiting for review", m.overdue, 2);
eq("blocked", m.blocked, 1);
eq("open without a deadline", m.no_deadline_open, 1);
eq("submissions / approved / revision", [m.submissions, m.submissions_approved, m.submissions_revision], [2, 1, 1]);
eq("reviews decided for others", m.reviews_decided, 1);
eq("documents created in the month", m.documents, 1);
eq("recruitment evaluations", m.recruitment_evaluations, 2);
eq("login days: distinct Jakarta days, successful only", m.login_days, 2);
eq("team: due / done / overdue", [m.team_tasks_due, m.team_tasks_done, m.team_overdue], [2, 1, 1]);
eq("scorecard is linked", [m.scorecard_status, Number(m.scorecard_overall)], ["finalised", 78]);
eq("open-task snapshot: due by month end, open, approved", row.open_tasks.map((t) => t.id), ["TSK-0003", "TSK-0004", "TSK-0008"]);
eq("snapshot keeps the blocker", row.open_tasks.find((t) => t.id === "TSK-0004").blocker, "Waiting on partner");

// ── Who can read and write ──
eq("a manager sees no report rows, not even their own", await as(P.mgr, "aal1", async () => (await client.query("select count(*)::int c from public.os_manager_reports")).rows[0].c), 0);
eq("an associate sees no report rows", await as(P.assoc, "aal1", async () => (await client.query("select count(*)::int c from public.os_manager_reports")).rows[0].c), 0);
eq("a founder without two-step verification sees nothing", await as(P.founder, "aal1", async () => (await client.query("select count(*)::int c from public.os_manager_reports")).rows[0].c), 0);
eq("a founder sees every manager", await as(P.founder, "aal2", async () => (await client.query("select count(*)::int c from public.os_manager_reports")).rows[0].c), 2);
eq("a manager cannot write an assessment", await as(P.mgr, "aal1", async () => (await client.query(`update public.os_manager_reports set founder_assessment = 'mine' where person_id = '${P.mgr}'`)).rowCount), 0);
await refused("a founder cannot edit the compiled figures", () => as(P.founder, "aal2", () => client.query(`update public.os_manager_reports set metrics = '{}' where person_id = '${P.mgr}'`)));
await refused("a founder cannot set who assessed", () => as(P.founder, "aal2", () => client.query(`update public.os_manager_reports set assessed_by = '${P.mgr}' where person_id = '${P.mgr}'`)));
await refused("rating is 1 to 5", () => as(P.founder, "aal2", () => client.query(`update public.os_manager_reports set founder_rating = 7 where person_id = '${P.mgr}'`)), "23514");

await asCommit(P.founder, "aal2", () => client.query(`update public.os_manager_reports set founder_assessment = 'Strong recruitment month; close the open tasks.', founder_rating = 4 where person_id = '${P.mgr}' and month = '2026-11-01'`));
const a = (await client.query(`select founder_assessment, founder_rating, assessed_by, assessed_at from public.os_manager_reports where person_id = '${P.mgr}' and month = '2026-11-01'`)).rows[0];
eq("assessment saved with who and when", [a.founder_rating, a.assessed_by, !!a.assessed_at], [4, P.founder, true]);

// Recompiling refreshes figures and keeps the assessment.
await client.query(`update public.os_tasks set status = 'Done', completed_at = '2026-11-21T05:00:00Z' where id = 'TSK-0003'`);
await asCommit(P.founder, "aal2", () => client.query("select public.os_manager_reports_compile('2026-11-01')"));
const r2 = (await client.query(`select metrics, open_tasks, founder_assessment from public.os_manager_reports where person_id = '${P.mgr}' and month = '2026-11-01'`)).rows[0];
eq("recompile refreshes figures", [r2.metrics.tasks_done, r2.open_tasks.length], [4, 2]);
eq("recompile keeps the founders' assessment", r2.founder_assessment, "Strong recruitment month; close the open tasks.");

// Closing freezes the month.
await asCommit(P.founder, "aal2", () => client.query(`update public.os_manager_reports set closed_at = '2000-01-01' where person_id = '${P.mgr}' and month = '2026-11-01'`));
const c1 = (await client.query(`select closed_at, closed_by from public.os_manager_reports where person_id = '${P.mgr}' and month = '2026-11-01'`)).rows[0];
eq("closing records who and the real time", [c1.closed_by, c1.closed_at.getFullYear() > 2020], [P.founder, true]);
await client.query(`update public.os_tasks set status = 'Done', completed_at = '2026-11-22T05:00:00Z' where id = 'TSK-0004'`);
const n3 = await asCommit(P.founder, "aal2", async () => (await client.query("select public.os_manager_reports_compile('2026-11-01') n")).rows[0].n);
eq("a closed month is not recompiled", n3, 1);
eq("closed figures stay frozen", (await client.query(`select metrics->>'tasks_done' d from public.os_manager_reports where person_id = '${P.mgr}' and month = '2026-11-01'`)).rows[0].d, "4");
await asCommit(P.founder, "aal2", () => client.query(`update public.os_manager_reports set closed_at = null where person_id = '${P.mgr}' and month = '2026-11-01'`));
eq("reopening clears closed_by", (await client.query(`select closed_by from public.os_manager_reports where person_id = '${P.mgr}' and month = '2026-11-01'`)).rows[0].closed_by, null);
// Put TSK-0003/4 back so the reminders below have open work.
await client.query(`update public.os_tasks set status = 'In Progress', completed_at = null where id in ('TSK-0003', 'TSK-0004')`);

// ── Reminders ──
await refused("staff cannot run the reminder sweep", () => as(P.founder, "aal2", () => client.query("select public.os_manager_reminders_sweep('2026-11-23')")));
const sweep = async (d) => {
  await client.query("begin"); await client.query("set local role service_role");
  const r = (await client.query(`select public.os_manager_reminders_sweep('${d}') n`)).rows[0].n;
  await client.query("commit"); return r;
};
eq("Monday: one weekly reminder for the manager with open work", await sweep("2026-11-23"), 1);
eq("running it again sends nothing new", await sweep("2026-11-23"), 0);
const wk = (await client.query(`select person_id, kind, entity_type, title from public.os_notifications where dedupe_key like 'mgrweek:%'`)).rows;
eq("weekly reminder goes to the manager", wk.map((x) => [x.person_id, x.kind, x.entity_type]), [[P.mgr, "task_reminder", "manager_report"]]);
eq("weekly title counts overdue and due soon", wk[0].title, "Open tasks this week: 1 overdue, 2 due in 7 days");
eq("a Tuesday sends no weekly reminder", await sweep("2026-11-24"), 0);
eq("month end: one reminder before the report", await sweep("2026-11-29"), 1);
eq("month end runs once per month", await sweep("2026-11-30"), 1); // the 30th is a Monday: only the weekly one is new
const me = (await client.query(`select title from public.os_notifications where dedupe_key like 'mgrmonth:%'`)).rows;
eq("month-end title", me.map((x) => x.title), ["November closes on 30 November: 3 open task(s)"]);
eq("1 December: active founders hear that November is compiled", await sweep("2026-12-01"), 1);
const fr = (await client.query(`select person_id, title from public.os_notifications where kind = 'manager_report'`)).rows;
eq("only the active founder is told", fr.map((x) => [x.person_id, x.title]), [[P.founder, "Manager report for November 2026 is compiled"]]);
eq("founders are told once", await sweep("2026-12-02"), 0);
eq("offboarded managers get nothing", (await client.query(`select count(*)::int c from public.os_notifications where person_id = '${P.gone}'`)).rows[0].c, 0);
const k = (await client.query(`select pg_get_constraintdef(oid) d from pg_constraint where conname = 'os_notifications_kind_check'`)).rows[0].d;
eq("existing notification kinds are kept after applying twice", ["task_assigned", "scorecard", "task_reminder", "manager_report"].every((x) => new RegExp(`[{,]${x}[,}]`).test(k)), true);
const e = (await client.query(`select pg_get_constraintdef(oid) d from pg_constraint where conname = 'os_notifications_entity_type_check'`)).rows[0].d;
eq("existing entity types are kept after applying twice", ["task", "scorecard", "manager_report"].every((x) => new RegExp(`[{,]${x}[,}]`).test(e)), true);

console.log(`\n${pass} passed, ${fail} failed`);
await client.end();
process.exit(fail ? 1 : 0);
