// Associate recruitment phase 2 (20261221000000): interview slots, applicant availability, division-scoped
// assessments and the applicant journey, on PGlite with the OS recruitment fixtures (setup shared with
// os-recruitment.pglite.mjs). Not part of `npm test`. Run next to a PGlite install:
//   node recruitment-interviews.pglite.mjs <repo>/supabase/migrations
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [dir] = process.argv.slice(2);
// What my_recruitment_journey() reads from the member side (the real tables come from the member/connect migrations).
const STUBS = `create table if not exists public.member_profiles (user_id uuid primary key, display_name text, bio text, country text,
  onboarding_completed_at timestamptz, is_public boolean not null default false, connect_discoverable boolean not null default false);
create table if not exists public.connect_connections (user_a uuid, user_b uuid, primary key (user_a, user_b));`;
const U = {
  applicant: "00000000-0000-0000-0000-0000000000b1", // public applicant (no OS record)
  applicant2: "00000000-0000-0000-0000-0000000000b2",
  founder: "00000000-0000-0000-0000-00000000000f",
  manager: "00000000-0000-0000-0000-0000000000a1", // Growth manager, IELSco + Elco
  creative: "00000000-0000-0000-0000-0000000000a2", // Creative member, IELSco
  elco: "00000000-0000-0000-0000-0000000000a3", // Growth member, Elco
  guest: "00000000-0000-0000-0000-0000000000a4",
  outsider: "00000000-0000-0000-0000-0000000000a5", // signed in, no OS record
  offboarded: "00000000-0000-0000-0000-0000000000a6",
  people: "00000000-0000-0000-0000-0000000000a7", // People division manager (recruitment admin)
};
let pass = 0, fail = 0;
const ok = (n) => { pass++; console.log("PASS", n); };
const bad = (n, w) => { fail++; console.log("FAIL", n, "->", w); };

const db = new PGlite({ extensions: { pgcrypto } });
// A minimal Supabase auth schema: users, Google identities, sessions and MFA factors, plus auth.uid() / auth.jwt()
// reading request.jwt.claims the way PostgREST sets it.
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
  create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null, provider text not null,
    identity_data jsonb not null, created_at timestamptz default now());
  create table auth.sessions (id uuid primary key, user_id uuid not null, created_at timestamptz default now(),
    updated_at timestamptz default now(), refreshed_at timestamp);
  create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null, status text not null);
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  insert into auth.users (id, email) values ${Object.entries(U).map(([k, id]) => `('${id}', '${k}@example.test')`).join(", ")};
  create table public.staff_roles (user_id uuid primary key, role text);
  create function public.is_site_admin() returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.staff_roles r where r.user_id = (select auth.uid()) and r.role = 'admin') $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated; grant all on storage.objects to anon, authenticated; grant execute on all functions in schema storage to anon, authenticated;
  insert into auth.identities (user_id, provider, identity_data) values ${Object.entries(U).map(([k, id]) => `('${id}', 'google', '{"email": "${k}@example.test", "email_verified": true}')`).join(", ")};`);
// Every user starts with one live Google session.
const SESS = Object.fromEntries(Object.values(U).map((id) => [id, id.replace(/^00000000/, "5e55a000")]));
await db.exec(`insert into auth.sessions (id, user_id) values ${Object.values(U).map((id) => `('${SESS[id]}', '${id}')`).join(", ")}`);

await db.exec(`update auth.users set email_confirmed_at = now()`);
for (const f of ["20261101000000_career_applications.sql", "20261107000000_company_os_foundation.sql", "20261107010000_company_os_access.sql", "20261108000000_company_os_work.sql", "20261108010000_company_os_kpi_timeline_data.sql", "20261108020000_company_os_drive_connection.sql",
  "20261109000000_company_os_calendar_ai.sql", "20261110000000_company_os_planning.sql", "20261111000000_career_applications_accounts.sql", "20261112000000_career_applications_domicile.sql", "20261112010000_os_recruitment.sql", "20261121000000_os_recruitment_managers.sql", "__stubs__", "20261221000000_recruitment_interviews.sql", "20261222000000_recruitment_group_interviews.sql"]) {
  const sql = f === "__stubs__" ? STUBS : readFileSync(join(dir, f), "utf8");
  await db.exec(sql);
  await db.exec(sql);
}
ok("migrations apply twice");

// Fixtures, as the migration owner. Everyone is on the registry with their Google email; the guest belongs to IELSco
// (a company is required for any access).
await db.exec(`
  insert into public.os_people (id, user_id, full_name, org_role, status, google_account) values
    ('PPL-9001', '${U.founder}', 'Test Founder', 'founder', 'active', 'founder@example.test'),
    ('PPL-9002', '${U.manager}', 'Test Growth Manager', 'manager', 'active', 'manager@example.test'),
    ('PPL-9003', '${U.creative}', 'Test Creative Member', 'member', 'active', 'Creative@Example.test'),
    ('PPL-9004', '${U.elco}', 'Test Elco Growth Member', 'member', 'active', 'elco@example.test'),
    ('PPL-9005', '${U.guest}', 'Test Guest', 'guest', 'active', 'guest@example.test'),
    ('PPL-9006', '${U.offboarded}', 'Test Offboarded', 'member', 'offboarded', 'offboarded@example.test'),
    ('PPL-9008', '${U.people}', 'Test People Manager', 'manager', 'active', 'people@example.test');
  insert into public.os_people (id, full_name, org_role, status) values ('PPL-9007', 'No Account Yet', 'member', 'onboarding');
  insert into public.os_person_companies values
    ('PPL-9001','IEL'),('PPL-9001','ELC'),('PPL-9002','IEL'),('PPL-9002','ELC'),('PPL-9003','IEL'),('PPL-9004','ELC'),('PPL-9005','IEL'),('PPL-9006','IEL'),('PPL-9007','IEL'),('PPL-9008','IEL');
  insert into public.os_person_divisions values
    ('PPL-9002','DIV-03',true),('PPL-9003','DIV-04',false),('PPL-9004','DIV-03',false),('PPL-9006','DIV-04',false),('PPL-9007','DIV-03',false),('PPL-9008','DIV-05',true);`);

// JWT claims for a user: a Google (oauth) sign-in a minute ago, in their own session. Founders have passed MFA.
const nowS = () => Math.floor(Date.now() / 1000);
const claimsFor = (uid, extra = {}) => (uid ? {
  sub: uid, role: "authenticated", session_id: SESS[uid], aal: uid === U.founder ? "aal2" : "aal1",
  amr: [{ method: "oauth", timestamp: nowS() - 60 }], ...extra,
} : {});
async function as(role, uid, q, params = [], extra = {}) {
  await db.exec("begin");
  try {
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claimsFor(uid, extra))]);
    await db.exec(`set local role ${role}`);
    const r = await db.query(q, params); await db.exec("commit"); return r;
  } catch (e) { await db.exec("rollback"); throw e; }
}
const user = (uid, q, params, extra) => as("authenticated", uid, q, params, extra);
const one = async (uid, q, params, extra) => Object.values((await user(uid, q, params, extra)).rows[0])[0];
const t = async (n, fn, check) => { try { const r = await fn(); const w = check?.(r); w ? bad(n, w) : ok(n); } catch (e) { bad(n, e.message); } };
const te = async (n, fn, re) => { try { await fn(); bad(n, "succeeded"); } catch (e) { re.test(e.message) ? ok(`${n} (${e.message.slice(0, 60)})`) : bad(n, e.message); } };
const is = (want) => (got) => (got === want ? null : `got ${JSON.stringify(got)}`);

// ── Applications from the public side (the applicant's own session), window forced open ──
await db.exec(`create or replace function public.career_applications_open() returns boolean language sql stable set search_path = '' as $$ select true $$`);
async function asApplicant(uid, q, params = []) {
  await db.exec("begin");
  try {
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: "authenticated" })]);
    await db.exec("set local role authenticated");
    const r = await db.query(q, params); await db.exec("commit"); return r;
  } catch (e) { await db.exec("rollback"); throw e; }
}
const upload = async (uid, kind) => {
  const name = `applicants/${uid}/${kind}-${Math.random().toString(36).slice(2, 12)}abc.pdf`;
  await asApplicant(uid, `insert into storage.objects (bucket_id, name) values ('career-applications', $1)`, [name]);
  return name;
};
const SUBMIT = `select public.submit_my_career_application($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) id`;
const args = (cv, o = {}) => {
  const v = { name: "Alya Putri", wa: "081234567890", uni: "Universitas Brawijaya", year: 2, batch: 2024, r1: "G4", r2: null, ig: "@alya.putri", li: "linkedin.com/in/alya-putri",
    cv, pfPath: null, pfUrl: null, motivation: "I want to help students across Southeast Asia reach global opportunities.", tasks: true, privacy: true, decl: true, country: "ID", city: "Malang", ...o };
  return [v.name, v.wa, v.uni, v.year, v.batch, v.r1, v.r2, v.ig, v.li, v.cv, v.pfPath, v.pfUrl, v.motivation, v.tasks, v.privacy, v.decl, v.country, v.city];
};

// Domicile and the Creative-only portfolio rule
const cvA = await upload(U.applicant, "cv");
await te("domicile country required", () => asApplicant(U.applicant, SUBMIT, args(cvA, { country: "" })), /invalid: domicile_country/);
await te("domicile city required", () => asApplicant(U.applicant, SUBMIT, args(cvA, { city: " " })), /invalid: domicile_city/);
await te("portfolio required when a Creative role is the 2nd choice", () => asApplicant(U.applicant, SUBMIT, args(cvA, { r2: "K1" })), /invalid: portfolio/);
await te("portfolio required for a Creative 1st choice", () => asApplicant(U.applicant, SUBMIT, args(cvA, { r1: "K2" })), /invalid: portfolio/);
await te("CV still required for everyone", () => asApplicant(U.applicant, SUBMIT, args(null)), /invalid: cv/);
let appA;
await t("non-Creative roles: no portfolio needed", () => asApplicant(U.applicant, SUBMIT, args(cvA)), (r) => { appA = r.rows[0].id; return appA ? null : "no id"; });
await t("domicile stored", () => db.query("select domicile_country, domicile_city, portfolio_url from public.career_applications where id = $1", [appA]), (r) => (r.rows[0].domicile_country === "ID" && r.rows[0].domicile_city === "Malang" && !r.rows[0].portfolio_url ? null : JSON.stringify(r.rows[0])));
const cvB = await upload(U.applicant2, "cv"), pfB = await upload(U.applicant2, "portfolio");
let appB;
await t("Creative + other role with a portfolio PDF", () => asApplicant(U.applicant2, SUBMIT, args(cvB, { name: "Budi Santoso", r1: "O1", r2: "K1", pfPath: pfB, country: "MY", city: "Kuala Lumpur" })), (r) => { appB = r.rows[0].id; return appB ? null : "no id"; });

// ── Phase 2 ────────────────────────────────────────────────────────────────────────────────────────────────────────
// Allocation (as the owner): A → Growth (DIV-03, managed by PPL-9002), B → Creative (DIV-04).
await db.exec(`update public.os_recruitment_candidates set stage = 'interview', assigned_division_id = 'DIV-03' where application_id = '${appA}';
  update public.os_recruitment_candidates set stage = 'interview', assigned_division_id = 'DIV-04' where application_id = '${appB}';
  update public.os_recruitment_settings set availability_opens_at = now() - interval '1 day', availability_closes_at = now() + interval '1 day';
  insert into public.member_profiles (user_id, display_name, bio, country, is_public) values ('${U.applicant}', 'Alya', 'Hi', 'ID', true);`);
await t("withdrawn stage exists", () => db.query(`select applicant_status, is_final from public.os_recruitment_stages where key = 'withdrawn'`), (r) => (r.rows[0]?.applicant_status === "withdrawn" && r.rows[0].is_final ? null : JSON.stringify(r.rows)));

const SLOT = `insert into public.os_interview_slots (division_id, starts_at, max_candidates, manager_person_id) values ($1, now() + interval '3 days', 3, $2) returning id`;
let sGrowth, sCreative, sGrowth2;
await t("a manager adds a time for their own division", () => user(U.manager, SLOT, ["DIV-03", "PPL-9002"]), (r) => { sGrowth = r.rows[0].id; return sGrowth ? null : "no id"; });
await te("…but not for another division", () => user(U.manager, SLOT, ["DIV-04", "PPL-9002"]), /row-level security|violates|must be an active member/);
await te("a member can't add times", () => user(U.creative, SLOT, ["DIV-04", "PPL-9003"]), /row-level security|violates|permission/);
await t("People (recruitment admin) adds a time for any division", () => user(U.people, SLOT, ["DIV-04", "PPL-9003"]), (r) => { sCreative = r.rows[0].id; return sCreative ? null : "no id"; });
await te("the interviewer must belong to the division", () => user(U.people, SLOT, ["DIV-04", "PPL-9004"]), /must be an active member/);
await t("second Growth time", () => user(U.manager, SLOT, ["DIV-03", "PPL-9002"]), (r) => { sGrowth2 = r.rows[0].id; return null; });
await te("bad meeting link is refused", () => user(U.manager, `insert into public.os_interview_slots (division_id, starts_at, manager_person_id, meeting_url) values ('DIV-03', now(), 'PPL-9002', 'zoom.us/x')`), /check constraint|violates/);

const J = async (uid) => (await asApplicant(uid, `select public.my_recruitment_journey() j`)).rows[0].j;
await t("applicant sees their division and only its open slots", () => J(U.applicant), (j) => (j.division?.id === "DIV-03" && j.slots.length === 2 && j.slots.every((s) => [sGrowth, sGrowth2].includes(s.id)) && !("votes" in j && j.votes.length) ? null : JSON.stringify(j)));
await t("journey carries no internal fields", () => J(U.applicant), (j) => (["phase1_note", "comms", "admin_notes", "decision_note", "manager_person_id", "notes"].some((k) => JSON.stringify(j).includes(`"${k}"`)) ? "leak" : null));
await t("checklist reflects the member profile", () => J(U.applicant), (j) => (j.checklist.profile && j.checklist.directory_public && !j.checklist.connect_public ? null : JSON.stringify(j.checklist)));
const SET = `select public.set_my_interview_availability($1::uuid[], $2, $3) r`;
await t("applicant votes for their division's slots", () => asApplicant(U.applicant, SET, [[sGrowth, sGrowth2], "Evenings are best", false]), (r) => (r.rows[0].r.slots === 2 ? null : JSON.stringify(r.rows[0])));
await te("…but can't vote for another division's slot", () => asApplicant(U.applicant, SET, [[sCreative], null, false]), /invalid_slot/);
await t("re-saving replaces the votes", () => asApplicant(U.applicant, SET, [[sGrowth], null, false]), () => null);
await t("votes stored once", () => db.query(`select slot_id from public.os_interview_votes where application_id = $1`, [appA]), (r) => (r.rows.length === 1 && r.rows[0].slot_id === sGrowth ? null : JSON.stringify(r.rows)));
await t("applicants can't read the votes table", () => asApplicant(U.applicant2, `select count(*)::int n from public.os_interview_votes`), (r) => (r.rows[0].n === 0 ? null : `saw ${r.rows[0].n}`));
await te("an applicant who isn't shortlisted can't vote", async () => { await db.exec(`update public.os_recruitment_candidates set stage = 'under_review' where application_id = '${appB}'`); try { await asApplicant(U.applicant2, SET, [[sCreative], null, false]); } finally { await db.exec(`update public.os_recruitment_candidates set stage = 'interview' where application_id = '${appB}'`); } }, /not_shortlisted/);
await asApplicant(U.applicant2, SET, [[], "Only weekends", true]);
await t("\"none of these work\" is recorded", () => db.query(`select no_slot_works, availability_note from public.os_recruitment_candidates where application_id = $1`, [appB]), (r) => (r.rows[0].no_slot_works && r.rows[0].availability_note === "Only weekends" ? null : JSON.stringify(r.rows[0])));
await db.exec(`update public.os_recruitment_settings set availability_closes_at = now() - interval '1 minute'`);
await te("after the deadline nothing changes", () => asApplicant(U.applicant, SET, [[sGrowth2], null, false]), /availability_closed/);
await db.exec(`update public.os_recruitment_settings set availability_closes_at = now() + interval '1 day'`);

// Placement guard and publishing
await te("a candidate can't be placed in another division's slot", () => user(U.people, `update public.os_recruitment_candidates set interview_slot_id = $1, interview_status = 'proposed' where application_id = $2`, [sCreative, appA]), /another division/);
await t("People proposes A in the Growth slot", () => user(U.people, `update public.os_recruitment_candidates set interview_slot_id = $1, interview_status = 'proposed' where application_id = $2 returning interview_kind`, [sGrowth, appA]), (r) => (r.rows[0]?.interview_kind === "group" ? null : JSON.stringify(r.rows)));
await t("publishing confirms the slot and notifies the interviewer once", async () => {
  await user(U.people, `update public.os_interview_slots set status = 'confirmed' where id = $1`, [sGrowth]);
  await user(U.people, `update public.os_interview_slots set notes = 'x' where id = $1`, [sGrowth]);
  await user(U.people, `update public.os_recruitment_candidates set interview_status = 'confirmed' where application_id = $1`, [appA]);
  return db.query(`select (select published_at is not null from public.os_interview_slots where id = $1) p, (select count(*)::int from public.os_notifications where person_id = 'PPL-9002' and kind = 'interview_published') n`, [sGrowth]);
}, (r) => (r.rows[0].p && r.rows[0].n === 1 ? null : JSON.stringify(r.rows[0])));
await t("the applicant sees the confirmed interview", () => J(U.applicant), (j) => (j.interview?.status === "confirmed" && j.interview.kind === "group" ? null : JSON.stringify(j.interview)));
await te("a slot with a placed candidate can't be deleted", () => user(U.people, `delete from public.os_interview_slots where id = $1 returning id`, [sGrowth]).then((r) => { if (!r.rows.length) throw new Error("blocked"); }), /blocked/);

// Division-scoped assessments
await user(U.founder, `insert into public.os_recruitment_evaluations (application_id, kind, recommendation, strengths) values ($1, 'interview', 'advance', 'Clear communicator')`, [appB]);
await user(U.founder, `insert into public.os_recruitment_evaluations (application_id, kind, recommendation) values ($1, 'interview', 'hold')`, [appA]);
await user(U.founder, `insert into public.os_recruitment_notes (application_id, body) values ($1, 'Creative note')`, [appB]);
await t("a manager sees evaluations only for their division's candidates", () => user(U.manager, `select application_id from public.os_recruitment_evaluations`), (r) => (r.rows.length === 1 && r.rows[0].application_id === appA ? null : JSON.stringify(r.rows)));
await t("…and no team notes of other divisions", () => user(U.manager, `select count(*)::int n from public.os_recruitment_notes where application_id = $1`, [appB]), (r) => (r.rows[0].n === 0 ? null : "leak"));
await t("People sees all evaluations", () => user(U.people, `select count(*)::int n from public.os_recruitment_evaluations`), (r) => (r.rows[0].n === 2 ? null : `n ${r.rows[0].n}`));
await t("a manager's own interview evaluation saves strengths and a suggested division", () => user(U.manager, `insert into public.os_recruitment_evaluations (application_id, kind, recommendation, strengths, concerns, suggested_division_id) values ($1, 'interview', 'advance', 'Curious', 'New to KOLs', 'DIV-06') returning author_person_id`, [appA]), (r) => (r.rows[0].author_person_id === "PPL-9002" ? null : JSON.stringify(r.rows)));
await t("onboarding summary is booleans only, for the team", () => user(U.people, `select * from public.os_recruitment_onboarding()`), (r) => (r.rows.length === 2 && Object.keys(r.rows[0]).sort().join() === "application_id,connect_public,connections,directory_public,profile" ? null : JSON.stringify(r.rows[0])));
await t("…and nothing for outsiders", () => user(U.outsider, `select count(*)::int n from public.os_recruitment_onboarding()`), (r) => (r.rows[0].n === 0 ? null : "leak"));
await t("availability requests notify managers once", async () => { await user(U.people, `select public.os_recruitment_request_availability()`); await user(U.people, `select public.os_recruitment_request_availability()`); return db.query(`select count(*)::int n from public.os_notifications where kind = 'interview_availability'`); }, (r) => (r.rows[0].n >= 1 && r.rows[0].n <= 2 ? null : `n ${r.rows[0].n}`));
await te("…and only admins can send them", () => user(U.manager, `select public.os_recruitment_request_availability()`), /Only recruitment admins/);
await t("recording a withdrawal sets the applicant status", async () => { await user(U.people, `update public.os_recruitment_candidates set stage = 'withdrawn' where application_id = $1`, [appB]); return db.query(`select status from public.career_applications where id = $1`, [appB]); }, (r) => (r.rows[0].status === "withdrawn" ? null : r.rows[0].status));

// ── Group interview system (20261222000000) ──
await te("a group slot can't exceed 6 candidates", () => user(U.manager, `insert into public.os_interview_slots (division_id, starts_at, max_candidates, manager_person_id) values ('DIV-03', now() + interval '3 days', 7, 'PPL-9002')`), /check constraint|violates/);
await te("a group slot can't exceed 45 minutes", () => user(U.manager, `insert into public.os_interview_slots (division_id, starts_at, duration_minutes, manager_person_id) values ('DIV-03', now() + interval '3 days', 60, 'PPL-9002')`), /check constraint|violates/);
let kolSlot;
await t("new slots default to 45 minutes", () => user(U.manager, `insert into public.os_interview_slots (division_id, starts_at, manager_person_id, role_key) values ('DIV-03', now() + interval '4 days', 'PPL-9002', 'kol_ugc') returning duration_minutes, id`), (r) => { kolSlot = r.rows[0].id; return r.rows[0].duration_minutes === 45 ? null : JSON.stringify(r.rows[0]); });
await db.exec(`update public.os_recruitment_settings set availability_closes_at = now() + interval '1 day', video_closes_at = now() + interval '2 days';
  update public.os_recruitment_candidates set stage = 'interview', interview_slot_id = null, interview_status = 'none', interview_kind = null, assigned_role = 'social_growth' where application_id = '${appA}'`);
await t("role-tied slots are hidden from other roles", () => J(U.applicant), (j) => (j.role === "social_growth" && !j.slots.some((x) => x.id === kolSlot) ? null : JSON.stringify({ role: j.role, n: j.slots.length })));
await te("…and can't be voted for by another role", () => asApplicant(U.applicant, SET, [[kolSlot], null, false]), /invalid_slot/);
await t("a manager sets role and case index", () => user(U.manager, `update public.os_recruitment_candidates set assigned_role = 'kol_ugc', case_index = 2 where application_id = $1 returning assigned_role`, [appA]), (r) => (r.rows[0]?.assigned_role === "kol_ugc" ? null : JSON.stringify(r.rows)));
await t("…then the role-tied slot is available", () => asApplicant(U.applicant, SET, [[kolSlot], null, false]), (r) => (r.rows[0].r.slots === 1 ? null : JSON.stringify(r.rows[0])));
await te("unknown recommendations are refused", () => user(U.manager, `update public.os_recruitment_evaluations set recommendation = 'maybe' where author_person_id = 'PPL-9002'`), /check constraint|violates/);
await t("'strongly_recommended' saves", () => user(U.manager, `update public.os_recruitment_evaluations set recommendation = 'strongly_recommended', ratings = '{"problem_solving":"4"}' where author_person_id = 'PPL-9002' returning recommendation`), (r) => (r.rows[0]?.recommendation === "strongly_recommended" ? null : JSON.stringify(r.rows)));
const VID = `select public.set_my_video_interview($1) r`;
await te("no video submission without a video interview", () => asApplicant(U.applicant, VID, ["https://drive.google.com/file/d/abc"]), /no_video_interview/);
await user(U.people, `update public.os_recruitment_candidates set interview_kind = 'video', alt_arrangement = 'Video interview', video_case = 'A KOL agreed to post on Friday but has not.' where application_id = $1`, [appA]);
await t("the video candidate sees only their own case and the deadline", () => J(U.applicant), (j) => (j.video?.case === "A KOL agreed to post on Friday but has not." && j.video.closes_at ? null : JSON.stringify(j.video)));
await te("a non-https link is refused", () => asApplicant(U.applicant, VID, ["drive.google.com/x"]), /invalid_url/);
await asApplicant(U.applicant, VID, ["https://drive.google.com/file/d/abc123/view"]);
await t("the video link is recorded", () => db.query(`select video_url, video_submitted_at from public.os_recruitment_candidates where application_id = $1`, [appA]), (r) => (r.rows[0].video_url?.includes("abc123") && r.rows[0].video_submitted_at ? null : JSON.stringify(r.rows[0])));
await db.exec(`update public.os_recruitment_settings set video_closes_at = now() - interval '1 minute'`);
await te("…and not after the deadline", () => asApplicant(U.applicant, VID, ["https://drive.google.com/file/d/late"]), /video_closed/);
await te("applicants can't set their own role", () => asApplicant(U.applicant, `update public.os_recruitment_candidates set assigned_role = 'content_writer' where application_id = '${appA}' returning 1`).then((r) => { throw new Error(r.rows.length ? "updated" : "blocked"); }), /blocked|permission|row-level/);


// ── Two equal interview formats (20261223000000) ──
await db.exec(`alter table storage.objects add column if not exists metadata jsonb`);
for (let i = 0; i < 2; i++) await db.exec(readFileSync(join(dir, "20261223000000_recruitment_interview_formats.sql"), "utf8"));
ok("formats migration applies twice");
await t("the case bank is seeded (12 roles × 6)", () => db.query(`select count(*)::int n, count(distinct role_key)::int r from public.os_interview_cases`), (r) => (r.rows[0].n === 72 && r.rows[0].r === 12 ? null : JSON.stringify(r.rows[0])));
await t("applicants can't read the case bank", () => asApplicant(U.applicant, `select count(*)::int n from public.os_interview_cases`), (r) => (r.rows[0].n === 0 ? null : `saw ${r.rows[0].n}`));
await te("…or call the case lookup", () => asApplicant(U.applicant, `select public.os_recruitment_case_for('kol_ugc', 0)`), /permission denied/);
await db.exec(`update public.os_recruitment_settings set availability_opens_at = now() - interval '1 day', availability_closes_at = now() + interval '1 day', video_closes_at = now() + interval '2 days';
  delete from public.os_interview_votes where application_id = '${appA}';
  update public.os_recruitment_candidates set stage = 'interview', interview_format = null, format_chosen_at = null, interview_kind = null, video_case = null, video_url = null, video_submitted_at = null,
    interview_slot_id = null, interview_status = 'none', assigned_role = 'kol_ugc', case_index = 2 where application_id = '${appA}';
  update public.os_recruitment_candidates set stage = 'interview', interview_format = null, interview_kind = null, no_slot_works = false where application_id = '${appB}';`);
const FMT = `select public.set_my_interview_format($1) r`;
await t("no format yet: both options open, no video block", () => J(U.applicant), (j) => (j.format.chosen === null && j.format.can_choose_group && j.format.can_choose_video && !j.video ? null : JSON.stringify(j.format)));
await asApplicant(U.applicant, SET, [[kolSlot], null, false]);
await t("ticking slots chooses the group format", () => J(U.applicant), (j) => (j.format.chosen === "group" && j.votes.length === 1 ? null : JSON.stringify(j.format)));
await t("switching to video clears the group votes", async () => { await asApplicant(U.applicant, FMT, ["video"]); return J(U.applicant); }, (j) => (j.format.chosen === "video" && j.votes.length === 0 && j.video && j.video.case === null && !j.format.locked ? null : JSON.stringify({ f: j.format, v: j.video, votes: j.votes })));
await te("video candidates can't tick group slots", () => asApplicant(U.applicant, SET, [[kolSlot], null, false]), /video_format/);
await t("…but can switch back before opening the case", async () => { await asApplicant(U.applicant, FMT, ["group"]); return J(U.applicant); }, (j) => (j.format.chosen === "group" && !j.video ? null : JSON.stringify(j.format)));
await te("unknown formats are refused", () => asApplicant(U.applicant, FMT, ["phone"]), /invalid_format/);
await asApplicant(U.applicant, FMT, ["video"]);
const vid = "11111111-2222-4333-8444-555555555555";
const PART = `insert into storage.objects (bucket_id, name, metadata) values ('recruitment-videos', $1, $2::jsonb) returning name`;
await te("no upload before the case is opened", () => asApplicant(U.applicant, PART, [`${appA}/${vid}/part-000`, '{"size": 100}']), /row-level security|violates/);
let bankCase;
await t("opening the case shows the bank case for their role and index", async () => { bankCase = (await db.query(`select body from public.os_interview_cases where role_key = 'kol_ugc' and idx = 2`)).rows[0].body; return asApplicant(U.applicant, `select public.reveal_my_video_case() r`); }, (r) => (r.rows[0].r.case === bankCase ? null : JSON.stringify(r.rows[0].r)));
await t("…and fixes the format", () => J(U.applicant), (j) => (j.format.locked && !j.format.can_choose_group && j.video.case === bankCase && j.video.case_revealed_at ? null : JSON.stringify(j.format)));
await te("no switching back to group after opening the case", () => asApplicant(U.applicant, FMT, ["group"]), /format_locked/);
await t("the applicant uploads parts under their own application", async () => { await asApplicant(U.applicant, PART, [`${appA}/${vid}/part-000`, '{"size": 47185920}']); return asApplicant(U.applicant, PART, [`${appA}/${vid}/part-001`, '{"size": 1000}']); }, (r) => (r.rows.length === 1 ? null : "no row"));
await te("…not under someone else's application", () => asApplicant(U.applicant, PART, [`${appB}/${vid}/part-000`, '{"size": 1}']), /row-level security|violates/);
await te("…and only in the expected path shape", () => asApplicant(U.applicant, PART, [`${appA}/${vid}/notes.txt`, '{"size": 1}']), /row-level security|violates/);
await te("another applicant can't upload into a video folder", () => asApplicant(U.applicant2, PART, [`${appA}/${vid}/part-002`, '{"size": 1}']), /row-level security|violates/);
await t("another applicant can't see the video", () => asApplicant(U.applicant2, `select count(*)::int n from storage.objects where bucket_id = 'recruitment-videos'`), (r) => (r.rows[0].n === 0 ? null : `saw ${r.rows[0].n}`));
const SUB = `select public.submit_my_video($1, $2, $3, $4, $5, $6) r`;
await te("submit refuses a size that doesn't match the stored parts", () => asApplicant(U.applicant, SUB, [vid, 2, 47186000, "me.mp4", "video/mp4", 400]), /upload_incomplete/);
await te("…a missing part", () => asApplicant(U.applicant, SUB, [vid, 3, 47186920, "me.mp4", "video/mp4", 400]), /upload_incomplete/);
await te("…more than 6 parts", () => asApplicant(U.applicant, SUB, [vid, 7, 47186920, "me.mp4", "video/mp4", 400]), /invalid_parts/);
await te("…videos longer than 7 minutes", () => asApplicant(U.applicant, SUB, [vid, 2, 47186920, "me.mp4", "video/mp4", 500]), /too_long/);
await te("…files over 250 MB", () => asApplicant(U.applicant, SUB, [vid, 2, 262144001, "me.mp4", "video/mp4", 400]), /too_large/);
await te("…other file types", () => asApplicant(U.applicant, SUB, [vid, 2, 47186920, "me.avi", "video/x-msvideo", 400]), /invalid_type/);
await t("a complete upload submits", () => asApplicant(U.applicant, SUB, [vid, 2, 47186920, "me.mp4", "video/mp4", 400]), (r) => (r.rows[0].r.ok ? null : JSON.stringify(r.rows[0])));
await t("the journey shows the submission", () => J(U.applicant), (j) => (j.video.submitted_at && j.video.upload?.parts === 2 && j.video.upload.size === 47186920 && !j.video.under_review ? null : JSON.stringify(j.video)));
await t("the division manager can read the video parts", () => user(U.manager, `select count(*)::int n from storage.objects where bucket_id = 'recruitment-videos'`), (r) => (r.rows[0].n === 2 ? null : `n ${r.rows[0].n}`));
await t("…a member of another division can't", () => user(U.creative, `select count(*)::int n from storage.objects where bucket_id = 'recruitment-videos'`), (r) => (r.rows[0].n === 0 ? null : `n ${r.rows[0].n}`));
await te("…nor mark it as under review", () => user(U.creative, `select public.os_recruitment_video_opened($1)`, [appA]), /forbidden/);
await t("opening it marks the video as under review", async () => { await user(U.manager, `select public.os_recruitment_video_opened($1)`, [appA]); return J(U.applicant); }, (j) => (j.video.under_review ? null : "not under review"));
await te("reviewers can't write into the bucket", () => user(U.manager, PART, [`${appA}/${vid}/part-005`, '{"size": 1}']), /row-level security|violates/);
await t("interview evaluations record the format assessed", async () => { await user(U.manager, `update public.os_recruitment_evaluations set summary = 'Watched the video' where author_person_id = 'PPL-9002' and application_id = $1`, [appA]); return db.query(`select interview_format from public.os_recruitment_evaluations where author_person_id = 'PPL-9002' and application_id = $1`, [appA]); }, (r) => (r.rows[0].interview_format === "video" ? null : JSON.stringify(r.rows)));
await t("…and every save is kept in the history", () => user(U.manager, `select count(*)::int n, bool_and(interview_format = 'video') v from public.os_recruitment_evaluation_history where application_id = $1`, [appA]), (r) => (r.rows[0].n >= 1 && r.rows[0].v ? null : JSON.stringify(r.rows[0])));
await t("…which other divisions can't read", () => user(U.creative, `select count(*)::int n from public.os_recruitment_evaluation_history`), (r) => (r.rows[0].n === 0 ? null : `n ${r.rows[0].n}`));
await t("the journey still carries no internal fields", () => J(U.applicant), (j) => (["comms", "decision_note", "phase1_note", "recommendation", "ratings", "video_review_started_at"].some((k) => JSON.stringify(j).includes(`"${k}"`)) ? "leak" : null));
// Group: confirmed interview, attendance confirmation, and giving the place up for video.
await db.exec(`update public.os_interview_slots set status = 'confirmed' where id = '${sCreative}';
  update public.os_recruitment_candidates set interview_slot_id = '${sCreative}', interview_status = 'confirmed', interview_format = 'group' where application_id = '${appB}'`);
await t("the applicant confirms they'll attend", async () => { await asApplicant(U.applicant2, `select public.confirm_my_interview()`); return J(U.applicant2); }, (j) => (j.interview?.attendance_confirmed_at ? null : JSON.stringify(j.interview)));
await te("…which needs a confirmed interview", () => asApplicant(U.applicant, `select public.confirm_my_interview()`), /no_confirmed_interview/);
await t("switching to video frees the group place", async () => { await asApplicant(U.applicant2, FMT, ["video"]); return db.query(`select interview_slot_id, interview_status, interview_format from public.os_recruitment_candidates where application_id = $1`, [appB]); }, (r) => (r.rows[0].interview_slot_id === null && r.rows[0].interview_status === "none" && r.rows[0].interview_format === "video" ? null : JSON.stringify(r.rows[0])));
// Deadlines
await db.exec(`update public.os_recruitment_settings set availability_closes_at = now() - interval '1 minute'`);
await t("after the slot deadline only video can be chosen", () => J(U.applicant2), (j) => (!j.format.can_choose_group && j.format.can_choose_video ? null : JSON.stringify(j.format)));
await te("…and group is refused", () => asApplicant(U.applicant2, FMT, ["group"]), /availability_closed/);
await db.exec(`update public.os_recruitment_settings set video_closes_at = now() - interval '1 minute'`);
await te("after the video deadline nothing uploads", () => asApplicant(U.applicant, PART, [`${appA}/${vid}/part-002`, '{"size": 1}']), /row-level security|violates/);
await te("…or submits", () => asApplicant(U.applicant, SUB, [vid, 2, 47186920, "me.mp4", "video/mp4", 400]), /video_closed/);
await te("…and video can't be chosen any more", () => asApplicant(U.applicant, FMT, ["video"]).then(() => asApplicant(U.applicant2, FMT, ["video"])).then(() => db.exec(`update public.os_recruitment_candidates set interview_format = null where application_id = '${appB}'`)).then(() => asApplicant(U.applicant2, FMT, ["video"])), /video_closed/);
await t("the applicant can still read their own video after the deadline", () => asApplicant(U.applicant, `select count(*)::int n from storage.objects where bucket_id = 'recruitment-videos'`), (r) => (r.rows[0].n === 2 ? null : `n ${r.rows[0].n}`));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
