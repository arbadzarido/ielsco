// Business-unit isolation (20270204000000) on PGlite, applying every Company OS, careers and recruitment migration in
// order. Not part of `npm test`. Copy next to a PGlite install and run:
//   node company-os-business-units.pglite.mjs <repo>/supabase/migrations
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync, readdirSync } from "node:fs";
const dir = process.argv[2];
const MIG = "20270204000000_company_os_business_units.sql";
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
  create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null, provider text not null, identity_data jsonb not null, created_at timestamptz default now());
  create table auth.sessions (id uuid primary key, user_id uuid not null, created_at timestamptz default now(), updated_at timestamptz default now(), refreshed_at timestamp);
  create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null, status text not null);
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select auth.jwt() ->> 'role' $$;
  create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, owner uuid);
  create function storage.foldername(t text) returns text[] language sql as $$ select string_to_array(t,'/') $$;
  alter table storage.objects enable row level security;
  grant usage on schema public, auth to anon, authenticated, service_role;
  grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  create table public.users (id uuid primary key, avatar_url text, email text, full_name text, role text);  create function public.is_site_admin() returns boolean language sql stable as $$ select false $$;
  create table public.member_profiles (user_id uuid primary key, avatar_url text, bio text, linkedin_url text);`);
const files = readdirSync(dir).filter((f) => f.endsWith(".sql") && f < MIG && (f.includes("os") || f.includes("career") || f.includes("recruit") || f.includes("step_up"))).sort();
const skipped = [];
for (const f of files) { try { await db.exec(readFileSync(dir + "/" + f, "utf8")); } catch (e) { skipped.push(`${f}: ${e.message.slice(0, 110)}`); await db.exec("rollback").catch(() => {}); } }
console.log(`applied ${files.length - skipped.length}/${files.length} earlier migrations`); for (const s of skipped) console.log("  skipped", s);

let pass = 0, fail = 0; const ok = (n) => { pass++; console.log("PASS", n); }; const bad = (n, w) => { fail++; console.log("FAIL", n, "->", w); };
const id = (x) => `00000000-0000-0000-0000-0000000000${x}`;
const U = { f: id("0f"), m: id("a1"), a: id("a2"), s: id("a3"), h: id("a4") };
const SESS = Object.fromEntries(Object.values(U).map((v) => [v, v.replace(/^00000000/, "5e55a000")]));
const MAIL = { f: "arba@example.test", m: "manager@example.test", a: "apprentice@example.test", s: "stepup@example.test", h: "cfo@example.test" };
await db.exec(`insert into auth.users (id,email) values ${Object.entries(U).map(([k, v]) => `('${v}','${MAIL[k]}')`).join(",")};
 insert into auth.identities (user_id,provider,identity_data) values ${Object.entries(U).map(([k, v]) => `('${v}','google','{"email":"${MAIL[k]}","email_verified":true}')`).join(",")};
 insert into auth.sessions (id,user_id) values ${Object.values(U).map((v) => `('${SESS[v]}','${v}')`).join(",")};
 delete from public.os_people where id in ('PPL-0001','PPL-0003','PPL-0091','PPL-0092','PPL-0093');
 insert into public.os_people (id,user_id,full_name,org_role,status,google_account) values
  ('PPL-0001','${U.f}','Founder','founder','active','${MAIL.f}'),
  ('PPL-0003','${U.m}','Manager','manager','active','${MAIL.m}'),
  ('PPL-0091','${U.a}','Apprentice','apprentice','active','${MAIL.a}'),
  ('PPL-0092','${U.s}','Step Up Lead','member','active','${MAIL.s}'),
  ('PPL-0093','${U.h}','HQ Exec','manager','active','${MAIL.h}');
 insert into public.os_person_companies values ('PPL-0001','HQ'),('PPL-0001','IEL'),('PPL-0003','IEL'),('PPL-0003','ELC'),('PPL-0092','IEL'),('PPL-0093','HQ'),('PPL-0093','IEL'),('PPL-0093','ELC'),('PPL-0091','IEL') on conflict do nothing;
 insert into public.os_person_divisions values ('PPL-0003','DIV-03',true), ('PPL-0092','DIV-03',false) on conflict do nothing;
 insert into public.os_apprenticeships (person_id, division_id, manager_person_id, role_title, status) values ('PPL-0091','DIV-03','PPL-0003','Apprentice','active');`).catch((e) => { console.log("seed people:", e.message); process.exit(1); });
// The 2027 plan seed (which adds the Step Up key) needs real people, so allow its key here.
await db.exec(`alter table public.os_projects drop constraint if exists os_projects_portfolio_key_check`);
const P = { circle: "PRJ-9001", gif: "PRJ-9002", elco: "PRJ-9003", course: "PRJ-9004", stepup: "PRJ-9005" };
for (const [k, p] of Object.entries(P)) {
  await db.query(`delete from public.os_projects where portfolio_key = $1`, [k]).catch(() => {});
  await db.query(`insert into public.os_projects (id, company_code, division_id, name, owner_person_id, sensitivity, portfolio_key) values ($1,$2,'DIV-03',$3,'PPL-0003','Internal',$4)`, [p, k === "elco" ? "ELC" : "IEL", `Project ${k}`, k]);
  await db.query(`insert into public.os_tasks (id, company_code, division_id, project_id, title, owner_person_id) values ($1,$2,'DIV-03',$3,$4,'PPL-0003')`, [p.replace("PRJ", "TSK"), k === "elco" ? "ELC" : "IEL", p, `Task ${k}`]);
}
await db.exec(`insert into public.os_tasks (id, company_code, division_id, title, owner_person_id) values ('TSK-9009','IEL','DIV-03','Weekly team sync','PPL-0003'), ('TSK-9010','IEL','DIV-03','Step Up sales kit','PPL-0003')`);

const sql = readFileSync(dir + "/" + MIG, "utf8");
try { await db.exec(sql); ok("migration applies"); } catch (e) { bad("migration applies", e.message + " " + (e.where ?? "")); process.exit(1); }
try { await db.exec(sql); ok("migration re-applies"); } catch (e) { bad("migration re-applies", e.message); }
await db.exec(`insert into public.os_unit_members (unit_key, person_id, role) values ('stepup','PPL-0092','lead'), ('hq','PPL-0093','member');
  delete from public.os_unit_members where person_id = 'PPL-0092' and unit_key <> 'stepup';
  insert into public.os_unit_pages (unit_key, section, body, audience) values ('gif','plan','gif plan','unit'), ('gif','finance','gif money','lead'), ('stepup','plan','su plan','unit'), ('stepup','governance','equity','founder'), ('hq','plan','group','unit')`);

const now = () => Math.floor(Date.now() / 1000);
async function q(uid, s, p = []) { await db.exec("begin"); try {
  await db.query(`select set_config('request.jwt.claims',$1,true)`, [JSON.stringify({ sub: uid, role: "authenticated", session_id: SESS[uid], aal: uid === U.f ? "aal2" : "aal1", amr: [{ method: "oauth", timestamp: now() - 60 }] })]);
  await db.exec("set local role authenticated"); const r = await db.query(s, p); await db.exec("commit"); return r.rows; } catch (e) { await db.exec("rollback"); throw e; } }
const eq = async (n, fn, want) => { try { const g = JSON.stringify(await fn()); g === JSON.stringify(want) ? ok(n) : bad(n, g); } catch (e) { bad(n, e.message); } };
const refused = async (n, fn, re) => { try { const r = await fn(); bad(n, "allowed " + JSON.stringify(r)); } catch (e) { re.test(e.message) ? ok(n) : bad(n, e.message); } };
const col = async (uid, s, p) => (await q(uid, s, p)).map((r) => Object.values(r)[0]).sort();
const mine = `select id from public.os_projects where id like 'PRJ-900_' `;
const myTasks = `select id from public.os_tasks where id like 'TSK-90__'`;

await eq("founder sees all five unit projects", () => col(U.f, mine), Object.values(P));
for (const [who, u] of [["manager", U.m], ["apprentice", U.a]]) {
  await eq(`${who} sees only Circle and GIF projects`, () => col(u, mine), [P.circle, P.gif]);
  await eq(`${who} sees Circle, GIF and shared tasks only`, () => col(u, myTasks), ["TSK-9001", "TSK-9002", "TSK-9009"]);
}
await eq("step up lead sees only step up and shared", () => col(U.s, myTasks), ["TSK-9005", "TSK-9009", "TSK-9010"]);
await eq("HQ executive sees every unit", () => col(U.h, mine), Object.values(P));
await eq("owner of a hidden task cannot edit it", () => col(U.m, `update public.os_tasks set title = 'x' where id = 'TSK-9005' returning id`), []);
await refused("manager cannot create a task in Step Up", () => q(U.m, `insert into public.os_tasks (id, company_code, division_id, project_id, title, owner_person_id) values ('TSK-9020','IEL','DIV-03','${P.stepup}','sneak','PPL-0003')`), /row-level security|unit|denied/i);
await refused("manager cannot move a Circle task into Step Up", () => q(U.m, `update public.os_tasks set project_id = '${P.stepup}' where id = 'TSK-9001'`), /row-level security|unit|denied/i);
await eq("definer helper refuses another unit", () => col(U.m, `select public.os_can_view_task('TSK-9005')`), [false]);
await eq("definer helper allows own unit", () => col(U.m, `select public.os_can_view_task('TSK-9002')`), [true]);
await eq("entity helper refuses another unit", () => col(U.m, `select public.os_can_view_entity('project','${P.elco}')`), [false]);
await eq("manager cannot give themselves a unit", async () => { await q(U.m, `insert into public.os_unit_members (unit_key, person_id) values ('stepup','PPL-0003')`).catch(() => {}); return col(U.m, mine); }, [P.circle, P.gif]);
await eq("manager reads unit pages but not lead pages or other units", () => col(U.m, `select unit_key || ':' || section from public.os_unit_pages`), ["gif:plan"]);
await eq("unit lead reads own unit, not founder pages", () => col(U.s, `select unit_key || ':' || section from public.os_unit_pages`), ["stepup:plan"]);
await eq("founder reads every page", async () => (await col(U.f, `select unit_key from public.os_unit_pages`)).length, 5);
await refused("manager cannot write a unit page", () => q(U.m, `insert into public.os_unit_pages (unit_key, section, body) values ('gif','risks','x')`), /row-level security/i);
await eq("unit lead writes a unit page", () => col(U.s, `insert into public.os_unit_pages (unit_key, section, body) values ('stepup','risks','r') returning section`), ["risks"]);
await eq("manager lists only their unit cards", () => col(U.m, `select key from public.os_business_units`), ["circle", "gif"]);
await eq("a new apprentice starts in Circle and GIF", async () => { await db.exec(`insert into public.os_people (id,full_name,org_role,status,google_account) values ('PPL-0094','New','apprentice','invited','new@example.test')`); return (await db.query(`select unit_key from public.os_unit_members where person_id='PPL-0094' order by 1`)).rows.map((r) => r.unit_key); }, ["circle", "gif"]);

// Nothing in the OS that a signed-in person can read may leave a tagged table without the isolation policy.
await eq("every table with business_unit has the restrictive policy", async () => (await db.query(`select c.table_name from information_schema.columns c where c.table_schema='public' and c.column_name='business_unit'
  and not exists (select 1 from pg_policies p where p.tablename = c.table_name and p.policyname='os_unit_isolation' and p.permissive='RESTRICTIVE')`)).rows, []);
await eq("views over tagged tables run as the caller", async () => (await db.query(`select distinct v.relname from pg_class v join pg_rewrite r on r.ev_class=v.oid join pg_depend d on d.objid=r.oid join pg_class t on t.oid=d.refobjid
  where v.relkind='v' and v.relname like 'os\\_%' and t.relname in (select table_name from information_schema.columns where column_name='business_unit') and coalesce(array_to_string(v.reloptions,','),'') not like '%security_invoker=%'`)).rows.map((r) => r.relname), []);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
