// Participant data for managers (20270129000000) on a real, EMPTY PostgreSQL database with minimal stand-ins for the
// Supabase roles, os_people, the access helpers and the public member tables. Fake people only. Not part of `npm test`:
//   PGURL=postgres://postgres@localhost:5433/postgres node tests/db/company-os-participant-data.pg.mjs supabase/migrations
import pg from "pg";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [dir = "supabase/migrations"] = process.argv.slice(2);
const client = new pg.Client({ connectionString: process.env.PGURL });
await client.connect();
let pass = 0, fail = 0;
const ok = (n) => { pass++; console.log("PASS", n); };
const bad = (n, w) => { fail++; console.log("FAIL", n, "->", w); };

const P = { founder: "PPL-9001", mgr: "PPL-9002", mgr2: "PPL-9003", assoc: "PPL-9004", appr: "PPL-9005" };
const AAL = { founder: "aal2", mgr: "aal1", mgr2: "aal1", assoc: "aal1", appr: "aal1" };
const ADULT = "aaaaaaaa-0000-0000-0000-000000000001", MINOR = "aaaaaaaa-0000-0000-0000-000000000002";

await client.query(`
  drop schema if exists public cascade; create schema public;
  do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
  do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
  do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
  grant usage on schema public to anon, authenticated, service_role;
  create table public.os_people (id text primary key, full_name text not null, org_role text not null, status text not null);
  create table public.os_audit_log (id bigint generated always as identity primary key, actor_person_id text, action text, target_type text, target_id text, detail jsonb);
  grant insert on public.os_audit_log to authenticated;
  create function public.os_current_person() returns text language sql stable as $f$ select nullif(current_setting('test.person', true), '') $f$;
  create function public.os_is_founder() returns boolean language sql stable security definer set search_path = '' as $f$
    select current_setting('test.aal', true) = 'aal2' and exists (select 1 from public.os_people where id = public.os_current_person() and org_role = 'founder' and status = 'active') $f$;
  create function public.os_is_staff() returns boolean language sql stable security definer set search_path = '' as $f$
    select exists (select 1 from public.os_people where id = public.os_current_person() and org_role not in ('guest', 'apprentice')) $f$;
  create table public.users (id uuid primary key, email text, full_name text, phone text, domicile text, institution_name text, occupation text, english_level text,
    birth_date date, user_id_code text, marketing_opt_in boolean, gender text, created_at timestamptz default now());
  create table public.member_profiles (user_id uuid primary key, city text);
  create table public.event_registrations (user_id uuid);
  create table public.course_registrations (student_id uuid);
  create table public.stepup_registrations (user_id uuid, submitted_at timestamptz);
  create table public.gif_delegates (user_id uuid, passport_number text);
  create table public.membership_periods (user_id uuid, status text, ends_at timestamptz);
  insert into public.os_people values ('${P.founder}', 'Test Founder', 'founder', 'active'), ('${P.mgr}', 'Test  Manager', 'manager', 'active'),
    ('${P.mgr2}', 'Second Manager', 'manager', 'active'), ('${P.assoc}', 'Test Associate', 'member', 'active'), ('${P.appr}', 'Test Apprentice', 'apprentice', 'onboarding');
  insert into public.users (id, email, full_name, phone, domicile, birth_date, user_id_code, gender) values
    ('${ADULT}', 'adult.person@example.test', 'Adult Person', '+62 812 3456 7890', 'Bandung', '2000-01-01', 'IELS-0001', 'female'),
    ('${MINOR}', 'young.person@example.test', 'Young Person', '+62 811 1111 2222', 'Jakarta', (current_date - interval '15 years')::date, 'IELS-0002', 'male');
  insert into public.event_registrations values ('${ADULT}'), ('${ADULT}');
  insert into public.gif_delegates values ('${ADULT}', 'X1234567');
`);
const mig = readFileSync(join(dir, "20270129000000_company_os_participant_data.sql"), "utf8");
await client.query(mig);
await client.query(mig);
ok("migration applies twice");

async function as(who, q, params = []) {
  await client.query("begin");
  try {
    await client.query("set local role authenticated");
    await client.query("select set_config('test.person', $1, true), set_config('test.aal', $2, true)", [P[who] ?? "", AAL[who] ?? "aal1"]);
    const r = await client.query(q, params);
    await client.query("commit");
    return { rows: r.rows };
  } catch (e) { await client.query("rollback"); return { error: e.message }; }
}
const expectError = async (name, who, q, re, params) => { const r = await as(who, q, params); r.error && (!re || re.test(r.error)) ? ok(name) : bad(name, r.error ?? "no error"); };
const expectOk = async (name, who, q, params) => { const r = await as(who, q, params); r.error ? bad(name, r.error) : ok(name); return r; };
const level = async (who) => (await as(who, "select public.os_participant_access_level() l")).rows?.[0]?.l;
const STATEMENTS = JSON.stringify({ purpose_only: true, no_sharing: true, no_copying: true, report_incidents: true, law_and_agreement: true });

// ── Default: off ──
(await level("founder")) === "founder" ? ok("founder has access") : bad("founder level", await level("founder"));
(await level("mgr")) === "off" ? ok("manager is off by default") : bad("manager default", await level("mgr"));
(await level("assoc")) === "none" ? ok("associate has none") : bad("associate", await level("assoc"));
(await level("appr")) === "none" ? ok("apprentice has none") : bad("apprentice", await level("appr"));
await expectError("manager can't list while off", "mgr", "select public.os_participants_list()", /closed/);
await expectError("manager can't switch it on", "mgr", "select public.os_participant_access_set(true, 'please open')", /founders/i);
await expectError("manager can't sign while off", "mgr", "select public.os_participant_ack_accept('2026-12-v1', 'Test Manager', $1)", /founder has opened/, [STATEMENTS]);
await expectError("config table not readable directly", "mgr", "select * from public.os_participant_access_config", /permission/);
await expectError("users table not reachable through this migration", "mgr", "select email from public.users", /permission/);

// ── Founder opens it ──
await expectError("switch needs a note", "founder", "select public.os_participant_access_set(true, '')", /note/);
await expectOk("founder switches it on", "founder", "select public.os_participant_access_set(true, 'Approved by founders on 26 Dec')");
(await level("mgr")) === "needs_ack" ? ok("manager now needs to sign") : bad("needs_ack", await level("mgr"));
await expectError("still can't list before signing", "mgr", "select public.os_participants_list()", /Sign the participant data statement/);
(await level("assoc")) === "none" ? ok("associate still none when on") : bad("associate on", await level("assoc"));
await expectError("associate can't sign", "assoc", "select public.os_participant_ack_accept('2026-12-v1', 'Test Associate', $1)", /Only managers/, [STATEMENTS]);

// ── Signing ──
await expectError("old version refused", "mgr", "select public.os_participant_ack_accept('2025-01-v0', 'Test Manager', $1)", /changed/, [STATEMENTS]);
await expectError("missing statement refused", "mgr", "select public.os_participant_ack_accept('2026-12-v1', 'Test Manager', $1)", /every statement/, [JSON.stringify({ purpose_only: true })]);
await expectError("wrong name refused", "mgr", "select public.os_participant_ack_accept('2026-12-v1', 'Someone Else', $1)", /full name/, [STATEMENTS]);
await expectOk("manager signs (case and spaces ignored)", "mgr", "select public.os_participant_ack_accept('2026-12-v1', ' test manager ', $1, 'UA')", [STATEMENTS]);
(await level("mgr")) === "manager" ? ok("manager has access after signing") : bad("manager after", await level("mgr"));
(await level("mgr2")) === "needs_ack" ? ok("other manager still needs to sign") : bad("mgr2", await level("mgr2"));

// ── List is masked ──
const list = await expectOk("manager lists", "mgr", "select public.os_participants_list('', '', 500, 0) r");
const L = list.rows?.[0]?.r;
if (L) {
  L.limit === 25 ? ok("manager page size capped at 25") : bad("cap", L.limit);
  const adult = L.rows.find((r) => r.id === ADULT), minor = L.rows.find((r) => r.id === MINOR);
  adult?.email === "a•••@example.test" ? ok("email masked") : bad("email mask", adult?.email);
  adult?.phone === "••••••890" ? ok("phone masked") : bad("phone mask", adult?.phone);
  adult?.programmes?.events === 2 && adult?.programmes?.gif === true ? ok("programme summary") : bad("programmes", JSON.stringify(adult?.programmes));
  !("gender" in adult) && !("birth_date" in adult) && !JSON.stringify(L).includes("X1234567") ? ok("no gender, birth date or passport") : bad("leak", JSON.stringify(adult));
  minor?.name === "Y. P." && minor?.minor === true ? ok("minor shown as initials") : bad("minor", JSON.stringify(minor));
}
const byName = await as("mgr", "select public.os_participants_list('Young', '', 25, 0) r");
byName.rows?.[0]?.r?.total === 0 ? ok("manager can't find a minor by name") : bad("minor search", JSON.stringify(byName));
const fl = await as("founder", "select public.os_participants_list('Young', '', 25, 0) r");
fl.rows?.[0]?.r?.rows?.[0]?.name === "Young Person" ? ok("founder sees minor's full name") : bad("founder minor", JSON.stringify(fl));
await expectError("unknown programme refused", "mgr", "select public.os_participants_list('', 'passports')", /Unknown/);

// ── Reveal ──
await expectError("reveal needs a purpose", "mgr", `select public.os_participant_reveal('${ADULT}', '')`, /why/);
await expectError("'other' needs a description", "mgr", `select public.os_participant_reveal('${ADULT}', 'other', 'x')`, /Describe/);
const rv = await expectOk("manager reveals an adult with a purpose", "mgr", `select public.os_participant_reveal('${ADULT}', 'event_logistics') r`);
rv.rows?.[0]?.r?.email === "adult.person@example.test" ? ok("reveal returns the email") : bad("reveal", JSON.stringify(rv));
await expectError("manager can't reveal a minor", "mgr", `select public.os_participant_reveal('${MINOR}', 'participant_support')`, /under 18/);
await expectOk("founder can reveal a minor", "founder", `select public.os_participant_reveal('${MINOR}', 'participant_support')`);
await expectError("associate can't reveal", "assoc", `select public.os_participant_reveal('${ADULT}', 'event_logistics')`, /Not allowed/);
for (let i = 0; i < 24; i++) await as("mgr", `select public.os_participant_reveal('${ADULT}', 'certificate')`);
await expectError("26th reveal in 24 hours refused", "mgr", `select public.os_participant_reveal('${ADULT}', 'certificate')`, /25 participants/);

// ── Logs and oversight ──
const mine = await as("mgr", "select action from public.os_participant_access_log");
mine.rows?.length && mine.rows.every(() => true) ? ok("manager reads own log") : bad("own log", JSON.stringify(mine));
const other = await as("mgr2", "select * from public.os_participant_access_log");
other.rows?.length === 0 ? ok("manager can't read another manager's log") : bad("other log", other.rows?.length);
await expectError("manager can't insert into the log", "mgr", "insert into public.os_participant_access_log (actor_person_id, action) values ('x', 'list')", /permission/);
await expectError("manager can't read oversight", "mgr", "select public.os_participant_oversight()", /Founders/);
const ov = await expectOk("founder reads oversight", "founder", "select public.os_participant_oversight() o");
ov.rows?.[0]?.o?.alerts?.some((a) => a.actor_person_id === P.mgr) ? ok("heavy revealer flagged") : bad("alerts", JSON.stringify(ov.rows?.[0]?.o?.alerts));

// ── Withdraw and close ──
await expectError("manager can't revoke", "mgr", `select public.os_participant_ack_revoke('${P.mgr}', 'testing it')`, /founders/i);
await expectOk("founder withdraws the manager", "founder", `select public.os_participant_ack_revoke('${P.mgr}', 'Left the team')`);
(await level("mgr")) === "needs_ack" ? ok("withdrawn manager must sign again") : bad("after revoke", await level("mgr"));
await expectOk("founder closes it", "founder", "select public.os_participant_access_set(false, 'Closed for review')");
(await level("mgr")) === "off" ? ok("closed for managers") : bad("closed", await level("mgr"));
await expectOk("founder still has access when closed", "founder", "select public.os_participants_list()");
const founderNoMfa = await client.query("begin").then(async () => {
  await client.query("set local role authenticated");
  await client.query("select set_config('test.person', $1, true), set_config('test.aal', 'aal1', true)", [P.founder]);
  const r = await client.query("select public.os_participant_access_level() l"); await client.query("rollback"); return r.rows[0].l;
});
founderNoMfa === "none" ? ok("founder without two-step verification has none") : bad("founder aal1", founderNoMfa);

console.log(`\n${pass} passed, ${fail} failed`);
await client.end();
process.exit(fail ? 1 : 0);
