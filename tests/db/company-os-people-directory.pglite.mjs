// Company OS People Directory (20261217120700) on PGlite, on top of the foundation, access and work migrations.
// Not part of `npm test` (needs @electric-sql/pglite). Copy it next to a PGlite install and run:
//   node company-os-people-directory.pglite.mjs <repo>/supabase/migrations
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [dir] = process.argv.slice(2);
const U = {
  founder: "00000000-0000-0000-0000-00000000000f",
  manager: "00000000-0000-0000-0000-0000000000a1", // Growth manager, IELSco + Elco
  creative: "00000000-0000-0000-0000-0000000000a2", // Creative member, IELSco
  elco: "00000000-0000-0000-0000-0000000000a3", // Growth member, Elco
  guest: "00000000-0000-0000-0000-0000000000a4",
  outsider: "00000000-0000-0000-0000-0000000000a5", // signed in, no OS record
  offboarded: "00000000-0000-0000-0000-0000000000a6",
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
  insert into auth.identities (user_id, provider, identity_data) values ${Object.entries(U).map(([k, id]) => `('${id}', 'google', '{"email": "${k}@example.test", "email_verified": true}')`).join(", ")};`);
// Every user starts with one live Google session.
const SESS = Object.fromEntries(Object.values(U).map((id) => [id, id.replace(/^00000000/, "5e55a000")]));
await db.exec(`insert into auth.sessions (id, user_id) values ${Object.values(U).map((id) => `('${SESS[id]}', '${id}')`).join(", ")}`);

// The Elco-Pass tables the directory reads the account photo from (only the columns it uses).
await db.exec(`create table public.users (id uuid primary key, avatar_url text);
  create table public.member_profiles (user_id uuid primary key, avatar_url text, bio text, linkedin_url text);`);
for (const f of ["20261107000000_company_os_foundation.sql", "20261107010000_company_os_access.sql", "20261108000000_company_os_work.sql", "20261217120700_company_os_people_directory.sql"]) {
  const sql = readFileSync(join(dir, f), "utf8");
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
    ('PPL-9006', '${U.offboarded}', 'Test Offboarded', 'member', 'offboarded', 'offboarded@example.test');
  insert into public.os_people (id, full_name, org_role, status) values ('PPL-9007', 'No Account Yet', 'member', 'onboarding');
  insert into public.os_person_companies values
    ('PPL-9001','IEL'),('PPL-9001','ELC'),('PPL-9002','IEL'),('PPL-9002','ELC'),('PPL-9003','IEL'),('PPL-9004','ELC'),('PPL-9005','IEL'),('PPL-9006','IEL'),('PPL-9007','IEL');
  insert into public.os_person_divisions values
    ('PPL-9002','DIV-03',true),('PPL-9003','DIV-04',false),('PPL-9004','DIV-03',false),('PPL-9006','DIV-04',false),('PPL-9007','DIV-03',false);`);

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
const canView = (uid, company, division, sens, id = "D1") =>
  one(uid, `select public.os_can_view($1, $2, $3, 'document', $4)`, [company, division, sens, id]);
const canEdit = (uid, company, division, sens, id = "D1") =>
  one(uid, `select public.os_can_edit($1, $2, $3, 'document', $4)`, [company, division, sens, id]);
const count = (uid, table) => one(uid, `select count(*)::int from public.${table}`);


const F = U.founder, M = U.manager, C = U.creative, E = U.elco, G = U.guest, O = U.outsider;
const rows = async (uid, q, p) => (await user(uid, q, p)).rows;

await db.exec(`
  insert into public.users values ('${U.creative}', 'https://lh3.googleusercontent.com/a/creative'), ('${U.manager}', 'https://lh3.googleusercontent.com/a/manager');
  insert into public.member_profiles values ('${U.manager}', 'https://example.test/elco-pass.png', 'Public Elco-Pass bio', 'https://www.linkedin.com/in/public');
  insert into public.os_person_profiles (person_id, title, manager_person_id) values ('PPL-9002', 'Growth Manager', 'PPL-9001'), ('PPL-9003', 'Designer', 'PPL-9002');`);

// ── Reading the directory
await t("staff read the directory", () => rows(C, "select person_id from public.os_people_directory()"), (r) => (r.map((x) => x.person_id).sort().join() === "PPL-9001,PPL-9002,PPL-9003,PPL-9004,PPL-9007" ? null : JSON.stringify(r)));
await t("guests and offboarded people are not listed", () => one(F, "select count(*)::int from public.os_people_directory() where person_id in ('PPL-9005','PPL-9006')"), is(0));
await t("guest gets nothing", () => one(G, "select count(*)::int from public.os_people_directory()"), is(0));
await t("outsider gets nothing", () => one(O, "select count(*)::int from public.os_people_directory()"), is(0));
await t("anon cannot call it", async () => { try { await as("anon", null, "select * from public.os_people_directory()"); return "ran"; } catch (e) { return /permission denied/.test(e.message) ? null : e.message; } }, (r) => r);
await t("work email and reporting line come from the records", () => rows(C, "select work_email, title, manager_person_id from public.os_people_directory() where person_id = 'PPL-9003'"), (r) => (r[0].work_email === "creative@example.test" && r[0].title === "Designer" && r[0].manager_person_id === "PPL-9002" ? null : JSON.stringify(r[0])));
await t("account photo falls back to the sign-in photo", () => one(E, "select account_photo_url from public.os_people_directory() where person_id = 'PPL-9003'"), is("https://lh3.googleusercontent.com/a/creative"));
await t("Elco-Pass bio and links are not copied into the directory", () => rows(E, "select bio, linkedin_url from public.os_people_directory() where person_id = 'PPL-9002'"), (r) => (r[0].bio === null && r[0].linkedin_url === null ? null : JSON.stringify(r[0])));

// ── Editing your own profile
await t("member edits their own profile", async () => {
  await user(C, "select public.os_update_my_directory_profile('  Cee  ', 'I design things.', 'linkedin.com/in/cee?utm=x', '@cee.design', $1)", [`${U.creative}/os-1.webp`]);
  return rows(E, "select preferred_name, bio, linkedin_url, instagram_url, photo_path from public.os_people_directory() where person_id = 'PPL-9003'");
}, (r) => (r[0].preferred_name === "Cee" && r[0].linkedin_url === "https://linkedin.com/in/cee" && r[0].instagram_url === "https://www.instagram.com/cee.design/" && r[0].photo_path === `${U.creative}/os-1.webp` ? null : JSON.stringify(r[0])));
await t("a later save keeps the photo", async () => { await user(C, "select public.os_update_my_directory_profile('Cee', 'Updated', '', '')"); return rows(C, "select bio, linkedin_url, photo_path from public.os_person_directory where person_id = 'PPL-9003'"); }, (r) => (r[0].bio === "Updated" && r[0].linkedin_url === null && r[0].photo_path ? null : JSON.stringify(r[0])));
await t("removing the photo", async () => { await user(C, "select public.os_update_my_directory_profile('Cee', 'Updated', '', '', null, true)"); return one(C, "select photo_path from public.os_person_directory where person_id = 'PPL-9003'"); }, is(null));
await te("photo from someone else's folder is refused", () => user(C, "select public.os_update_my_directory_profile('Cee', null, null, null, $1)", [`${U.manager}/x.webp`]), /own account/);
await te("a non-LinkedIn link is refused", () => user(C, "select public.os_update_my_directory_profile('Cee', null, 'https://evil.test/in/x', null)"), /LinkedIn/);
await te("a bad Instagram handle is refused", () => user(C, "select public.os_update_my_directory_profile('Cee', null, null, 'not a handle!')"), /Instagram/);
await te("bio over 600 characters is refused", () => user(C, "select public.os_update_my_directory_profile('Cee', repeat('x', 601), null, null)"), /check/);
await te("nobody writes the table directly", () => user(C, "insert into public.os_person_directory (person_id, bio) values ('PPL-9004', 'x')"), /permission denied/);
await te("outsider cannot create a profile", () => user(O, "select public.os_update_my_directory_profile('x', null, null, null)"), /Only Company OS members/);
await te("member cannot edit someone else's profile", () => user(C, "select public.os_set_directory_profile('PPL-9004', 'x', null, null, null)"), /Only a founder/);
await t("founder fixes someone's bio", async () => { await user(F, "select public.os_set_directory_profile('PPL-9004', null, 'Set by a founder', null, null)"); return one(E, "select bio from public.os_person_directory where person_id = 'PPL-9004'"); }, is("Set by a founder"));
await t("guest cannot read directory profiles", () => one(G, "select count(*)::int from public.os_person_directory"), is(0));

// ── Role and reporting line stay controlled
await te("person cannot change their own title", () => user(C, "update public.os_person_profiles set title = 'Head of Everything' where person_id = 'PPL-9003'"), /Only a founder or your manager/);
await te("person cannot change who they report to", () => user(C, "update public.os_person_profiles set manager_person_id = 'PPL-9004' where person_id = 'PPL-9003'"), /Only a founder/);
await te("manager cannot change their own title", () => user(M, "update public.os_person_profiles set title = 'Director' where person_id = 'PPL-9002'"), /Only a founder or your manager/);
await t("person still edits their responsibilities and location", async () => { await user(C, "update public.os_person_profiles set responsibilities = 'Design', location = 'Surabaya' where person_id = 'PPL-9003'"); return one(C, "select location from public.os_person_profiles where person_id = 'PPL-9003'"); }, is("Surabaya"));
await t("manager sets their report's title", async () => { await user(M, "update public.os_person_profiles set title = 'Senior Designer' where person_id = 'PPL-9003'"); return one(C, "select title from public.os_person_profiles where person_id = 'PPL-9003'"); }, is("Senior Designer"));
await t("founder sets any title", async () => { await user(F, "update public.os_person_profiles set title = 'Head of Growth' where person_id = 'PPL-9002'"); return one(F, "select title from public.os_person_profiles where person_id = 'PPL-9002'"); }, is("Head of Growth"));
await t("profile edits are audited", () => db.query("select count(*)::int c from public.os_audit_log where target_type = 'os_person_directory'"), (r) => (r.rows[0].c >= 3 ? null : `got ${r.rows[0].c}`));
await t("RLS is on", () => db.query("select relrowsecurity r from pg_class where relname = 'os_person_directory'"), (r) => (r.rows[0].r ? null : "off"));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
