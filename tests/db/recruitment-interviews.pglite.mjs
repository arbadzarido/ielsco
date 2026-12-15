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

// ── Interview review, final decisions and capacity (20261225000000) ──
for (let i = 0; i < 2; i++) await db.exec(readFileSync(join(dir, "20261225000000_recruitment_review_decisions.sql"), "utf8"));
ok("review migration applies twice");
await t("existing evaluations count as submitted", () => db.query(`select count(*)::int n from public.os_recruitment_evaluations where status <> 'submitted'`), (r) => (r.rows[0].n === 0 ? null : `n ${r.rows[0].n}`));
const R6 = '{"motivation_alignment":"4","communication":"3","role_understanding":"4","problem_solving":"4","ownership":"3","commitment":"5"}';
await db.exec(`delete from public.os_recruitment_evaluations where kind = 'interview'`);
let draftId;
await t("a manager saves a draft with partial scores", () => user(U.manager, `insert into public.os_recruitment_evaluations (application_id, kind, status, ratings) values ($1, 'interview', 'draft', '{"communication":"3"}') returning id, submitted_at`, [appA]), (r) => { draftId = r.rows[0]?.id; return draftId && !r.rows[0].submitted_at ? null : JSON.stringify(r.rows); });
await t("People can't see someone else's draft", () => user(U.people, `select count(*)::int n from public.os_recruitment_evaluations where id = $1`, [draftId]), (r) => (r.rows[0].n === 0 ? null : "draft leaked"));
await t("…nor its history", () => user(U.people, `select count(*)::int n from public.os_recruitment_evaluation_history where evaluation_id = $1`, [draftId]), (r) => (r.rows[0].n === 0 ? null : "draft history leaked"));
await te("submitting needs all six scores", () => user(U.manager, `update public.os_recruitment_evaluations set status = 'submitted', recommendation = 'recommended' where id = $1`, [draftId]), /all six criteria/);
await te("…and a recommendation", () => user(U.manager, `update public.os_recruitment_evaluations set status = 'submitted', ratings = '${R6}' where id = $1`, [draftId]), /recommendation/);
await te("Strong Yes / Hold / No need a justification", () => user(U.manager, `update public.os_recruitment_evaluations set status = 'submitted', ratings = '${R6}', recommendation = 'not_recommended', summary = 'no' where id = $1`, [draftId]), /justification/);
await t("a complete evaluation submits", () => user(U.manager, `update public.os_recruitment_evaluations set status = 'submitted', ratings = '${R6}', recommendation = 'strongly_recommended', summary = 'Clear priorities in the case, strong ownership examples.' where id = $1 returning submitted_at, revision`, [draftId]), (r) => (r.rows[0]?.submitted_at && r.rows[0].revision === 0 ? null : JSON.stringify(r.rows)));
await t("People now sees it", () => user(U.people, `select recommendation from public.os_recruitment_evaluations where id = $1`, [draftId]), (r) => (r.rows[0]?.recommendation === "strongly_recommended" ? null : JSON.stringify(r.rows)));
// 15 Dec 2026: the form re-sent `kind` on update, which reviewers may not write. Save with exactly the app's columns.
const { EVALUATION_INSERT_COLUMNS, EVALUATION_UPDATE_COLUMNS, insertPayload, updatePayload } = await import(new URL("src/lib/os/evaluation-save.ts", `file:///${join(dir, "../..").replace(/\\/g, "/").replace(/^\//, "")}/`).href);
const grants = async (priv) => (await db.query(`select column_name c from information_schema.column_privileges where table_name = 'os_recruitment_evaluations' and grantee = 'authenticated' and privilege_type = '${priv}' order by 1`)).rows.map((r) => r.c).sort().join();
await t("reviewers may write exactly the columns the app sends", async () => [await grants("INSERT"), await grants("UPDATE")], ([i, u]) => (i === [...EVALUATION_INSERT_COLUMNS].sort().join() && u === [...EVALUATION_UPDATE_COLUMNS].sort().join() ? null : `${i} / ${u}`));
const saveAs = (uid, id, app, row) => { const p = id ? updatePayload(row) : insertPayload(app, row); const k = Object.keys(p), v = k.map((x) => (x === "ratings" ? JSON.stringify(p[x]) : p[x]));
  return user(uid, id ? `update public.os_recruitment_evaluations set ${k.map((x, i) => `${x} = $${i + 1}`).join(", ")} where id = $${k.length + 1} returning id, status, kind, revision`
    : `insert into public.os_recruitment_evaluations (${k.join(", ")}) values (${k.map((_, i) => `$${i + 1}`).join(", ")}) returning id, status, kind, revision`, id ? [...v, id] : v); };
const FORM = { kind: "interview", status: "draft", ratings: JSON.parse(R6), recommendation: "strongly_recommended", strengths: null, concerns: null, summary: null, interview_feedback: null, suggested_division_id: null, disrupted: false };
let formId;
await t("form: a reviewer saves a draft without a justification", () => saveAs(U.people, null, appA, FORM), (r) => { formId = r.rows[0]?.id; return r.rows[0]?.status === "draft" ? null : JSON.stringify(r.rows); });
await t("form: the same draft then submits", () => saveAs(U.people, formId, appA, { ...FORM, status: "submitted", summary: "Clear priorities and ownership examples." }), (r) => (r.rows[0]?.status === "submitted" && r.rows[0].kind === "interview" ? null : JSON.stringify(r.rows)));
await t("form: a submitted evaluation is revised with a reason", () => saveAs(U.people, formId, appA, { ...FORM, status: "submitted", summary: "Clear priorities, ownership examples and follow-up.", revision_reason: "Added detail" }), (r) => (r.rows[0]?.revision === 1 ? null : JSON.stringify(r.rows)));
await te("the old payload (with kind) is still refused", () => user(U.people, `update public.os_recruitment_evaluations set kind = 'interview' where id = $1`, [formId]), /permission denied/);
await t("another reviewer's save changes nothing", () => saveAs(U.manager, formId, appA, { ...FORM, summary: "tampered" }), (r) => (r.rows.length === 0 ? null : "updated"));
await te("someone without recruitment access can't create one", () => saveAs(U.outsider, null, appA, FORM), /row-level|permission|violates/);
await db.query(`delete from public.os_recruitment_evaluation_history where evaluation_id = $1`, [formId]).catch(() => {}); await db.query(`delete from public.os_recruitment_evaluations where id = $1`, [formId]);
await te("a submitted evaluation can't go back to draft", () => user(U.manager, `update public.os_recruitment_evaluations set status = 'draft' where id = $1`, [draftId]), /back to draft/);
await te("changing a submitted evaluation needs a reason", () => user(U.manager, `update public.os_recruitment_evaluations set recommendation = 'recommended' where id = $1`, [draftId]), /why you are changing/);
await t("…and with a reason it becomes revision 1", () => user(U.manager, `update public.os_recruitment_evaluations set recommendation = 'recommended', revision_reason = 'Rewatched the case answer' where id = $1 returning revision`, [draftId]), (r) => (r.rows[0]?.revision === 1 ? null : JSON.stringify(r.rows)));
await t("every version is in the history", () => user(U.people, `select array_agg(recommendation order by id) r from public.os_recruitment_evaluation_history where evaluation_id = $1 and status = 'submitted'`, [draftId]), (r) => (JSON.stringify(r.rows[0].r) === '["strongly_recommended","recommended"]' ? null : JSON.stringify(r.rows[0])));
await te("another person can't edit the manager's evaluation", () => user(U.people, `update public.os_recruitment_evaluations set summary = 'x' where id = $1 returning 1`, [draftId]).then((r) => { throw new Error(r.rows.length ? "updated" : "blocked"); }), /blocked/);
await t("a second reviewer keeps a separate evaluation", () => user(U.people, `insert into public.os_recruitment_evaluations (application_id, kind, status, ratings, recommendation) values ($1, 'interview', 'submitted', '${R6}', 'recommended') returning author_person_id`, [appA]), (r) => (r.rows[0]?.author_person_id === "PPL-9008" ? null : JSON.stringify(r.rows)));
await t("…both are listed", () => user(U.manager, `select count(*)::int n from public.os_recruitment_evaluations where application_id = $1 and kind = 'interview'`, [appA]), (r) => (r.rows[0].n === 2 ? null : `n ${r.rows[0].n}`));
await te("a disruption report needs a note", () => user(U.creative, `insert into public.os_recruitment_evaluations (application_id, kind, status, disrupted) values ($1, 'interview', 'submitted', true)`, [appB]), /disrupted|row-level|violates/);
await t("a disruption report saves without scores or recommendation", () => user(U.people, `insert into public.os_recruitment_evaluations (application_id, kind, status, disrupted, ratings, recommendation, interview_feedback) values ($1, 'interview', 'submitted', true, '{"communication":"1"}', 'not_recommended', 'Her connection dropped twice during the case question.') returning ratings, recommendation`, [appB]), (r) => (JSON.stringify(r.rows[0]?.ratings) === "{}" && r.rows[0].recommendation === null ? null : JSON.stringify(r.rows)));
await t("an unchanged save keeps the submission time", async () => { const a = (await db.query(`select submitted_at from public.os_recruitment_evaluations where id = $1`, [draftId])).rows[0].submitted_at; await user(U.manager, `update public.os_recruitment_evaluations set status = 'submitted' where id = $1`, [draftId]); const b = (await db.query(`select submitted_at, revision from public.os_recruitment_evaluations where id = $1`, [draftId])).rows[0]; return [a, b]; }, ([a, b]) => (String(a) === String(b.submitted_at) && b.revision === 1 ? null : JSON.stringify([a, b])));
// Decisions
await te("a division manager can't record the final decision", () => user(U.manager, `select public.os_recruitment_set_decision($1, 'advance', null)`, [appA]), /People\/HR and founders/);
await te("decision columns can't be written directly", () => user(U.people, `update public.os_recruitment_candidates set final_decision = 'advance' where application_id = $1`, [appA]), /permission denied/);
await te("Waitlist / Not selected need a reason", () => user(U.people, `select public.os_recruitment_set_decision($1, 'waitlist', '')`, [appA]), /short reason/);
await t("People records Advance", () => user(U.people, `select public.os_recruitment_set_decision($1, 'advance', 'Strong case answer')`, [appA]).then(() => db.query(`select final_decision, final_decision_by, final_approved_at from public.os_recruitment_candidates where application_id = $1`, [appA])), (r) => (r.rows[0].final_decision === "advance" && r.rows[0].final_decision_by === "PPL-9008" && !r.rows[0].final_approved_at ? null : JSON.stringify(r.rows[0])));
await te("only a founder approves", () => user(U.people, `select public.os_recruitment_approve_decision($1, true)`, [appA]), /Only a founder/);
await te("…and only a founder publishes", () => user(U.people, `select public.os_recruitment_publish_results($1)`, [[appA]]), /Only a founder/);
await t("the founder approves", () => user(U.founder, `select public.os_recruitment_approve_decision($1, true)`, [appA]).then(() => db.query(`select final_approved_by from public.os_recruitment_candidates where application_id = $1`, [appA])), (r) => (r.rows[0].final_approved_by === "PPL-9001" ? null : JSON.stringify(r.rows[0])));
await t("changing the decision clears the approval", async () => { await user(U.people, `select public.os_recruitment_set_decision($1, 'waitlist', 'Capacity in this role is full')`, [appA]); return db.query(`select final_decision, final_approved_at from public.os_recruitment_candidates where application_id = $1`, [appA]); }, (r) => (r.rows[0].final_decision === "waitlist" && !r.rows[0].final_approved_at ? null : JSON.stringify(r.rows[0])));
await t("the applicant sees nothing before publishing", () => J(U.applicant), (j) => (["final_decision", "waitlist", "recommendation"].some((k) => JSON.stringify(j).includes(k)) ? "leak" : null));
await t("publishing skips unapproved decisions", () => user(U.founder, `select public.os_recruitment_publish_results($1) n`, [[appA]]), (r) => (r.rows[0].n === 0 ? null : `n ${r.rows[0].n}`));
await t("approved + published → Waitlisted / reserve", async () => { await user(U.founder, `select public.os_recruitment_approve_decision($1, true)`, [appA]); await user(U.founder, `select public.os_recruitment_publish_results($1)`, [[appA]]); return db.query(`select c.stage, a.status from public.os_recruitment_candidates c join public.career_applications a on a.id = c.application_id where c.application_id = $1`, [appA]); }, (r) => (r.rows[0].stage === "waitlisted" && r.rows[0].status === "reserve" ? null : JSON.stringify(r.rows[0])));
await te("after publishing the decision is locked", () => user(U.people, `select public.os_recruitment_set_decision($1, 'advance', null)`, [appA]), /already published/);
await t("decision history is complete", () => user(U.people, `select array_agg(action order by id) a from public.os_recruitment_decision_history where application_id = $1`, [appA]), (r) => (JSON.stringify(r.rows[0].a) === '["decide","approve","decide","approve","publish"]' ? null : JSON.stringify(r.rows[0])));
await t("other divisions can't read the decision history", () => user(U.creative, `select count(*)::int n from public.os_recruitment_decision_history`), (r) => (r.rows[0].n === 0 ? null : "leak"));
// Capacity
// 12 roles where all six divisions exist (production); the fixture database has no Marketing division (DIV-10).
await t("capacity defaults: one row per role with an existing division, Creative 5–6", () => user(U.manager, `select count(*)::int n, (select 12 - 2 * (1 - count(*))::int from public.os_divisions where id = 'DIV-10') want, max(target_max) filter (where role_key = 'graphic_designer') g, max(target_max) filter (where role_key <> 'graphic_designer') o, min(target_min) filter (where role_key <> 'graphic_designer') lo from public.os_recruitment_role_capacity`), (r) => (r.rows[0].n === r.rows[0].want && r.rows[0].g === 6 && r.rows[0].o === 4 && r.rows[0].lo === 2 ? null : JSON.stringify(r.rows[0])));
await te("managers can't change capacity", () => user(U.manager, `select public.os_recruitment_set_capacity('kol_ugc', 1, 3, null)`), /People\/HR and founders/);
await te("min above max is refused", () => user(U.people, `select public.os_recruitment_set_capacity('kol_ugc', 5, 3, null)`), /not above/);
await t("People adjusts a role's capacity", () => user(U.people, `select public.os_recruitment_set_capacity('kol_ugc', 1, 3, 'Small campaign budget')`).then(() => db.query(`select target_min, target_max, updated_by from public.os_recruitment_role_capacity where role_key = 'kol_ugc'`)), (r) => (r.rows[0].target_min === 1 && r.rows[0].target_max === 3 && r.rows[0].updated_by === "PPL-9008" ? null : JSON.stringify(r.rows[0])));
await t("applicants can't read capacity", () => asApplicant(U.applicant, `select count(*)::int n from public.os_recruitment_role_capacity`), (r) => (r.rows[0].n === 0 ? null : "leak"));

// ── Apprenticeship (20261226000000): restricted access, lifecycle, checklist, explicit conversion ──
for (let i = 0; i < 2; i++) await db.exec(readFileSync(join(dir, "20261226000000_os_apprenticeship.sql"), "utf8"));
ok("apprenticeship migration applies twice");
const INV = `select public.os_apprenticeship_invite($1, 'outsider@example.test', 'PPL-9003', 'Graphic Designer', current_date, 28) id`;
await te("no apprenticeship before a published Advance", () => user(U.people, INV, [appB]), /published/);
await user(U.people, `select public.os_recruitment_set_decision($1, 'advance', null)`, [appB]);
await user(U.founder, `select public.os_recruitment_approve_decision($1, true)`, [appB]);
await user(U.founder, `select public.os_recruitment_publish_results($1)`, [[appB]]);
await te("a division manager can't invite", () => user(U.manager, INV, [appB]), /People\/HR and founders/);
let apId;
await t("People/HR invite the selected candidate", () => user(U.people, INV, [appB]), (r) => { apId = r.rows[0]?.id; return apId ? null : "no id"; });
await t("…as a restricted, invited person with 8 checklist steps", () => db.query(`select p.org_role, p.status, a.status ast, a.ends_on - a.starts_on days, (select count(*)::int from public.os_apprenticeship_items where apprenticeship_id = a.id) n from public.os_apprenticeships a join public.os_people p on p.id = a.person_id where a.id = $1`, [apId]), (r) => (JSON.stringify(r.rows[0]) === '{"org_role":"apprentice","status":"invited","ast":"invited","days":28,"n":8}' ? null : JSON.stringify(r.rows[0])));
await te("inviting twice is refused", () => user(U.people, INV, [appB]), /already_invited/);
await t("the invited person has no Company OS access yet", () => one(U.outsider, `select public.os_current_person()`), is(null));
await t("…but sees their invitation", () => one(U.outsider, `select public.os_apprenticeship_invitation() ->> 'role_title'`), is("Graphic Designer"));
await t("someone else sees no invitation", () => one(U.applicant, `select public.os_apprenticeship_invitation()`), is(null));
await te("activation needs acceptance first", () => user(U.people, `select public.os_apprenticeship_activate($1)`, [apId]), /accept/);
await t("the apprentice accepts", () => user(U.outsider, `select public.os_apprenticeship_accept()`).then(() => db.query(`select a.status, p.user_id from public.os_apprenticeships a join public.os_people p on p.id = a.person_id where a.id = $1`, [apId])), (r) => (r.rows[0].status === "accepted" && r.rows[0].user_id === U.outsider ? null : JSON.stringify(r.rows[0])));
await te("the manager can't activate", () => user(U.creative, `select public.os_apprenticeship_activate($1)`, [apId]), /People\/HR and founders/);
await t("People/HR activate", () => user(U.people, `select public.os_apprenticeship_activate($1)`, [apId]).then(() => one(U.outsider, `select public.os_current_person()`)), (v) => (v && v.startsWith("PPL-") ? null : `got ${v}`));
const appr = (q, p) => user(U.outsider, q, p);
await t("an apprentice is not staff", () => one(U.outsider, `select public.os_is_staff()`), is(false));
await t("…sees only their own person record", () => appr(`select count(*)::int n from public.os_people`), (r) => (r.rows[0].n === 1 ? null : `n ${r.rows[0].n}`));
await t("…has no division membership", () => appr(`select count(*)::int n from public.os_person_divisions`), (r) => (r.rows[0].n === 0 ? null : `n ${r.rows[0].n}`));
for (const [label, table] of [["candidates", "os_recruitment_candidates"], ["evaluations", "os_recruitment_evaluations"], ["decision history", "os_recruitment_decision_history"], ["role capacity", "os_recruitment_role_capacity"], ["recruitment notes", "os_recruitment_notes"], ["audit log", "os_audit_log"], ["applications", "career_applications"]]) {
  await t(`…can't read recruitment ${label}`, () => appr(`select count(*)::int n from public.${table}`), (r) => (r.rows[0].n === 0 ? null : `n ${r.rows[0].n}`));
}
await db.exec(`insert into public.os_tasks (id, company_code, title, owner_person_id, status) values ('TSK-9901', 'IEL', 'Intro task: redesign one post', (select person_id from public.os_apprenticeships where id = '${apId}'), 'Ready'), ('TSK-9902', 'IEL', 'Internal finance follow-up', 'PPL-9003', 'Ready')`);
await t("…sees their own task, not other tasks", () => appr(`select array_agg(id order by id) ids from public.os_tasks`), (r) => (JSON.stringify(r.rows[0].ids) === '["TSK-9901"]' ? null : JSON.stringify(r.rows[0])));
await t("…sees their onboarding data (role, manager, team, steps)", () => one(U.outsider, `select public.os_my_apprenticeship()`), (j) => (j?.role_title === "Graphic Designer" && j.manager?.id === "PPL-9003" && j.items.length === 8 && j.team.some((x) => x.name === "Test Creative Member") ? null : JSON.stringify(j).slice(0, 300)));
await t("another staff member can't see the apprenticeship", () => user(U.elco, `select count(*)::int n from public.os_apprenticeships`), (r) => (r.rows[0].n === 0 ? null : "leak"));
await t("the named manager can", () => user(U.creative, `select count(*)::int n from public.os_apprenticeship_items where apprenticeship_id = $1`, [apId]), (r) => (r.rows[0].n === 8 ? null : `n ${r.rows[0].n}`));
const item = async (cat, n = 0) => (await db.query(`select id from public.os_apprenticeship_items where apprenticeship_id = $1 and category = $2 order by sort offset $3 limit 1`, [apId, cat, n])).rows[0].id;
await te("opening isn't completing: a confirmation is required", async () => appr(`select public.os_apprenticeship_complete_item($1, 'ok')`, [await item("company_intro")]), /own words/);
await t("the apprentice confirms in their own words", async () => { const i = await item("company_intro"); await appr(`select public.os_apprenticeship_complete_item($1, 'We help Indonesian students reach global opportunities.')`, [i]); return db.query(`select completed_at is not null done, reflection from public.os_apprenticeship_items where id = $1`, [i]); }, (r) => (r.rows[0].done && r.rows[0].reflection.startsWith("We help") ? null : JSON.stringify(r.rows[0])));
await te("the apprentice can't tick a manager step", async () => appr(`select public.os_apprenticeship_complete_item($1, 'done done done')`, [await item("division_orientation")]), /manager confirms/);
await te("the tour step needs the finished tour", async () => appr(`select public.os_apprenticeship_complete_item($1, null)`, [await item("os_tour")]), /tour first/);
await t("finishing the tour completes the tour step", async () => { await appr(`select public.os_tour_save('apprentice', 10, 'completed')`); return db.query(`select completed_at is not null done from public.os_apprenticeship_items where id = $1`, [await item("os_tour")]); }, (r) => (r.rows[0].done ? null : "not done"));
await t("tour progress is private", () => user(U.creative, `select count(*)::int n from public.os_tour_progress`), (r) => (r.rows[0].n === 0 ? null : "leak"));
await te("an apprentice can't write the checklist directly", async () => appr(`update public.os_apprenticeship_items set completed_at = now() where id = '${await item("intro_tasks")}'`), /permission denied/);
await t("the manager confirms a step and adds a note", async () => { const i = await item("division_orientation"); await user(U.creative, `select public.os_apprenticeship_complete_item($1, null)`, [i]); await user(U.creative, `select public.os_apprenticeship_note($1, 'Good questions about the brand kit.')`, [i]); return db.query(`select completed_by, manager_note from public.os_apprenticeship_items where id = $1`, [i]); }, (r) => (r.rows[0].completed_by === "PPL-9003" && r.rows[0].manager_note ? null : JSON.stringify(r.rows[0])));
await te("the manager can't convert", () => user(U.creative, `select public.os_apprenticeship_convert($1)`, [apId]), /People\/HR and founders/);
await te("conversion needs a review", () => user(U.people, `select public.os_apprenticeship_convert($1)`, [apId]), /review/);
await t("the manager records the review", () => user(U.creative, `select public.os_apprenticeship_review($1, 'Reliable, learns fast, ready for Associate work.')`, [apId]), () => null);
await te("conversion needs every requirement", () => user(U.people, `select public.os_apprenticeship_convert($1)`, [apId]), /Every requirement/);
await t("all remaining steps completed", async () => {
  for (const r of (await db.query(`select id, confirmed_by from public.os_apprenticeship_items where apprenticeship_id = $1 and completed_at is null`, [apId])).rows)
    await (r.confirmed_by === "manager" ? user(U.creative, `select public.os_apprenticeship_complete_item($1, null)`, [r.id]) : appr(`select public.os_apprenticeship_complete_item($1, 'I read it and wrote my own summary here.')`, [r.id]));
  return db.query(`select count(*)::int n from public.os_apprenticeship_items where apprenticeship_id = $1 and completed_at is null`, [apId]);
}, (r) => (r.rows[0].n === 0 ? null : `open ${r.rows[0].n}`));
await t("completing everything doesn't promote anyone", () => one(U.outsider, `select public.os_is_staff()`), is(false));
await t("People/HR convert explicitly → Associate (member) in the division", () => user(U.people, `select public.os_apprenticeship_convert($1)`, [apId]).then(() => db.query(`select p.org_role, p.status, a.status ast, exists (select 1 from public.os_person_divisions d where d.person_id = p.id and d.division_id = 'DIV-04') indiv from public.os_apprenticeships a join public.os_people p on p.id = a.person_id where a.id = $1`, [apId])), (r) => (JSON.stringify(r.rows[0]) === '{"org_role":"member","status":"active","ast":"converted","indiv":true}' ? null : JSON.stringify(r.rows[0])));
await t("…and now has staff access", () => one(U.outsider, `select public.os_is_staff()`), is(true));
await t("every step is audited", () => db.query(`select array_agg(distinct action order by action) a from public.os_audit_log where target_id = $1`, [apId]), (r) => (["apprenticeship.invite", "apprenticeship.accept", "apprenticeship.activate", "apprenticeship.item_done", "apprenticeship.review", "apprenticeship.convert"].every((x) => r.rows[0].a.includes(x)) ? null : JSON.stringify(r.rows[0])));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
