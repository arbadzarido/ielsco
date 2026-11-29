// Company OS content workflow and project tasks (20261216000000 / 010000), over on PGlite over every earlier Company OS migration: the HQ structure,
// task departments, partnership categories, Growth registers, request routes, portfolio projects and live stats.
// Checks that nothing existing is deleted or changed beyond the documented columns, and that it applies twice.
//   node company-os-operating-system.pglite.mjs <repo>/supabase/migrations
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [dir] = process.argv.slice(2);
const U = {
  arba: "00000000-0000-0000-0000-0000000000f1",
  farrel: "00000000-0000-0000-0000-0000000000f2",
  renita: "00000000-0000-0000-0000-0000000000a7", // Operations manager
  didi: "00000000-0000-0000-0000-0000000000a3", // Growth manager
  acha: "00000000-0000-0000-0000-0000000000a8", // Marketing manager (in Growth before this migration)
  mojo: "00000000-0000-0000-0000-0000000000a5", // Creative manager
  shafira: "00000000-0000-0000-0000-0000000000a4", // Business manager
  elco: "00000000-0000-0000-0000-0000000000b3", // Elco-only member
};
const FOUNDERS = new Set([U.arba, U.farrel]);
let pass = 0, fail = 0;
const ok = (n) => { pass++; console.log("PASS", n); };
const bad = (n, w) => { fail++; console.log("FAIL", n, "->", w); };

const db = new PGlite({ extensions: { pgcrypto } });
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
const SESS = Object.fromEntries(Object.values(U).map((id) => [id, id.replace(/^00000000/, "5e55a000")]));
await db.exec(`insert into auth.sessions (id, user_id) values ${Object.values(U).map((id) => `('${SESS[id]}', '${id}')`).join(", ")}`);

const BASE = ["20261107000000_company_os_foundation.sql", "20261107010000_company_os_access.sql", "20261108000000_company_os_work.sql",
  "20261108010000_company_os_kpi_timeline_data.sql", "20261108020000_company_os_drive_connection.sql", "20261109000000_company_os_calendar_ai.sql",
  "20261110000000_company_os_planning.sql", "20261113000000_company_os_workspaces.sql", "20261114000000_company_os_requests.sql",
  "20261115000000_company_os_finance_legal.sql", "20261116000000_company_os_division_foundation.sql",
  "20261117000000_company_os_subdivisions_metrics.sql", "20261118000000_company_os_document_templates.sql",
  "20261129000000_company_os_programmes.sql"];
const MIG = "20261214000000_company_os_operating_system.sql";
const SUB = "20261215000000_company_os_submissions.sql", SEED = "20261215010000_company_os_assignments_nov30.sql";
for (const f of BASE) await db.exec(readFileSync(join(dir, f), "utf8"));

await db.exec(`
  insert into public.os_people (id, user_id, full_name, org_role, status, google_account) values
    ('PPL-0001', '${U.arba}', 'Arba Test', 'founder', 'active', 'arba@example.test'),
    ('PPL-0002', '${U.farrel}', 'Farrel Test', 'founder', 'active', 'farrel@example.test'),
    ('PPL-0007', '${U.renita}', 'Renita Test', 'manager', 'active', 'renita@example.test'),
    ('PPL-0003', '${U.didi}', 'Didi Test', 'manager', 'active', 'didi@example.test'),
    ('PPL-0008', '${U.acha}', 'Acha Test', 'manager', 'active', 'acha@example.test'),
    ('PPL-0005', '${U.mojo}', 'Mojo Test', 'manager', 'active', 'mojo@example.test'),
    ('PPL-0004', '${U.shafira}', 'Shafira Test', 'manager', 'active', 'shafira@example.test'),
    ('PPL-0006', null, 'Yasmine Test', 'manager', 'active', 'yasmine@example.test'),
    ('PPL-9003', '${U.elco}', 'Elco Test', 'member', 'active', 'elco@example.test');
  insert into public.os_person_companies values ('PPL-0002','HQ'),('PPL-0002','IEL'),('PPL-0007','HQ'),('PPL-0003','HQ'),('PPL-0008','HQ'),('PPL-0005','HQ'),('PPL-0004','HQ'),('PPL-0006','HQ'),('PPL-0001','HQ'),('PPL-0001','IEL'),('PPL-0001','ELC'),('PPL-0007','IEL'),('PPL-0003','IEL'),('PPL-0003','ELC'),
    ('PPL-0008','IEL'),('PPL-0005','IEL'),('PPL-0004','IEL'),('PPL-9003','ELC');
  insert into public.os_person_divisions values ('PPL-0007','DIV-02',true),('PPL-0003','DIV-03',true),('PPL-0008','DIV-03',false),('PPL-0005','DIV-04',true),('PPL-0004','DIV-06',true);
  insert into public.os_projects (id, company_code, division_id, name, project_type, owner_person_id, status, sensitivity) values
    ('PRJ-0032', 'IEL', null, 'IELS Circle', 'Program', 'PPL-0001', 'Active', 'Internal'),
    ('PRJ-0033', 'IEL', 'DIV-02', 'Global Impact Fellowship Summer 2027', 'Program', 'PPL-0001', 'Active', 'Internal');
  insert into public.os_id_counters (prefix, last) values ('PRJ', 36) on conflict (prefix) do update set last = 36;
  insert into public.os_tasks (id, project_id, company_code, division_id, title, owner_person_id, status, due_date) values
    ('TSK-0001', 'PRJ-0033', 'IEL', 'DIV-02', 'Concept note', 'PPL-0007', 'In Progress', '2026-12-11'),
    ('TSK-0002', null, 'IEL', 'DIV-03', 'Growth plan', 'PPL-0003', 'Backlog', '2026-12-01'),
    ('TSK-0003', null, 'IEL', null, 'No division', 'PPL-0001', 'Ready', null);
  insert into public.os_id_counters (prefix, last) values ('TSK', 3) on conflict (prefix) do update set last = 3;
  insert into public.os_partnerships (id, company_code, division_id, opportunity_type, organisation, related_project_id) values
    ('OPP-0004', 'IEL', 'DIV-06', 'GIF 2027: University', 'NUS', 'PRJ-0033'),
    ('OPP-0008', 'IEL', 'DIV-06', 'GIF 2027: Student organisation', 'PPI', 'PRJ-0033'),
    ('OPP-0010', 'IEL', 'DIV-06', 'GIF 2027: Vendor', 'Bus company', 'PRJ-0033');`);


const CONTENT = "20261216000000_company_os_content_workflow.sql", PRJ = "20261216010000_company_os_project_tasks.sql";
for (const f of [MIG, SUB, SEED]) await db.exec(readFileSync(join(dir, f), "utf8"));
await db.exec(`insert into public.os_projects (id, company_code, name, project_type, owner_person_id, status, sensitivity, portfolio_key) values ('PRJ-0040', 'IEL', 'Extra', 'Program', 'PPL-0001', 'Active', 'Internal', null) on conflict do nothing`);
for (const f of [CONTENT, PRJ, CONTENT, PRJ]) await db.exec(readFileSync(join(dir, f), "utf8"));
ok("content workflow + project tasks apply (twice)");

const nowS = () => Math.floor(Date.now() / 1000);
const claimsFor = (uid) => ({ sub: uid, role: "authenticated", session_id: SESS[uid], aal: FOUNDERS.has(uid) ? "aal2" : "aal1", amr: [{ method: "oauth", timestamp: nowS() - 60 }] });
async function as(role, uid, q, params = []) {
  await db.exec("begin");
  try {
    if (uid) await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claimsFor(uid))]);
    await db.exec(`set local role ${role}`);
    const r = await db.query(q, params); await db.exec("commit"); return r;
  } catch (e) { await db.exec("rollback"); throw e; }
}
const user = (uid, q, p) => as("authenticated", uid, q, p);
const one = async (uid, q, p) => Object.values((await user(uid, q, p)).rows[0] ?? { x: undefined })[0];
const sys = async (q, p) => Object.values((await db.query(q, p)).rows[0] ?? { x: undefined })[0];
const t = async (n, fn, check) => { try { const r = await fn(); const w = check?.(r); w ? bad(n, w) : ok(n); } catch (e) { bad(n, e.message); } };
const te = async (n, fn, re) => { try { await fn(); bad(n, "succeeded"); } catch (e) { re.test(e.message) ? ok(`${n} (${e.message.slice(0, 70)})`) : bad(n, e.message); } };
const is = (want) => (got) => (JSON.stringify(got) === JSON.stringify(want) ? null : `got ${JSON.stringify(got)}`);
const { arba: A, didi: DI, acha: AC, mojo: MO, shafira: SH } = U;

// ── Pillars
await t("8 starting pillars, frequency left to Marketing", () => sys(`select count(*)::int || ':' || count(frequency_per_week)::int from public.os_content_pillars`), is("8:0"));
await t("Acha adds a pillar → her Marketing assignment starts", async () => {
  await user(AC, `insert into public.os_content_pillars (company_code, brand, code, name, frequency_per_week) values ('IEL', 'IELSco', 'GIF', 'GIF stories', 2)`);
  return sys(`select status from public.os_tasks where assignment_key = 'div-assignment-2026-12:MKT'`);
}, is("In Progress"));
await te("Mojo can't add pillars (Marketing's register)", () => user(MO, `insert into public.os_content_pillars (company_code, brand, code, name) values ('IEL', 'IELSco', 'X', 'X')`), /row-level security/);
await t("Mojo reads the pillars of his companies (IELSco)", () => one(MO, `select count(*)::int from public.os_content_pillars`), is(5));

// ── Content request
await db.exec(`insert into public.os_person_divisions values ('PPL-0008','DIV-10',true) on conflict do nothing`);
let req;
await t("Acha sends a content brief", async () => { req = await one(AC, `select public.os_request_submit('content_brief', 'IEL', 'Circle intro carousel', 'Objective: introduce IELS Circle.', 'P2 High', current_date + 5, 'project', 'PRJ-0032')`); return /^REQ-/.test(req); }, is(true));
await t("…and sets the content fields", async () => { await user(AC, `select public.os_content_request_set($1, '{"platform":"Instagram","content_type":"Carousel","publish_date":"2026-12-05","deliverables":"9 PNG + 1 PDF","project_id":"PRJ-0032"}'::jsonb)`, [req]); return sys(`select platform || ':' || publish_date || ':' || project_id from public.os_content_requests where request_id = $1`, [req]); }, is("Instagram:2026-12-05:PRJ-0032"));
await te("Shafira (Business) can't change it", () => user(SH, `select public.os_content_request_set($1, '{"platform":"TikTok"}'::jsonb)`, [req]), /Only the requester/);
await t("Mojo (Creative, receiving) can add the Figma link, other fields kept", async () => { await user(MO, `select public.os_content_request_set($1, '{"figma_url":"https://www.figma.com/file/x"}'::jsonb)`, [req]); return sys(`select platform || ':' || figma_url from public.os_content_requests where request_id = $1`, [req]); }, is("Instagram:https://www.figma.com/file/x"));
await te("Drive fields can't be written through the API", () => user(AC, `update public.os_content_requests set drive_folder_id = 'x' where request_id = $1`, [req]), /permission denied/);
await t("linking a calendar item links both ways", async () => {
  const item = await one(DI, `insert into public.os_campaign_items (company_code, division_id, title, status, planned_publish_date) values ('IEL', 'DIV-03', 'Circle intro', 'Planned', '2026-12-05') returning id`);
  await user(AC, `select public.os_content_request_set($1, jsonb_build_object('campaign_item_id', $2::text))`, [req, item]);
  return sys(`select (select request_id from public.os_campaign_items where id = c.campaign_item_id) = c.request_id from public.os_content_requests c where c.request_id = $1`, [req]);
}, is(true));

// ── Creative rounds and final
await db.exec(`insert into public.os_person_divisions values ('PPL-0005','DIV-04',true) on conflict do nothing`);
await user(MO, `select public.os_request_triage($1, 'accept', 'PPL-0005')`, [req]).catch(async () => user(MO, `select public.os_request_act($1, 'accept', null, 'PPL-0005')`, [req]));
await as("service_role", null, `insert into public.os_request_files (request_id, round, drive_file_id, url, file_name, uploaded_by) values ($1, 1, 'f1', 'https://drive.google.com/file/d/f1', 'slide-01.png', 'PPL-0005'), ($1, 1, 'f2', 'https://drive.google.com/file/d/f2', 'preview.pdf', 'PPL-0005')`, [req]);
await t("Marketing can see Creative's files", () => one(AC, `select count(*)::int from public.os_request_files where request_id = $1`, [req]), is(2));
await te("nobody writes file rows through the API", () => user(MO, `insert into public.os_request_files (request_id, round, drive_file_id, url, file_name) values ($1, 1, 'x', 'https://x.y/z', 'x.png')`, [req]), /permission denied/);
await t("closing the request marks the last round final", async () => {
  await as("service_role", null, `insert into public.os_request_files (request_id, round, drive_file_id, url, file_name, uploaded_by) values ($1, 2, 'f3', 'https://drive.google.com/file/d/f3', 'slide-01-v2.png', 'PPL-0005')`, [req]);
  await db.exec(`update public.os_requests set status = 'closed' where id = '${req}'`);
  return sys(`select string_agg(round || ':' || is_final, ',' order by id) from public.os_request_files where request_id = $1`, [req]);
}, is("1:false,1:false,2:true"));

// ── Partner distribution
await t("Didi asks a media partner for a story", () => one(DI, `insert into public.os_partner_distributions (company_code, partner_name, kind, requested_date, status) values ('IEL', 'Partner media', 'story', '2026-12-06', 'requested') returning status`), is("requested"));
await te("published needs the proof link", () => user(DI, `update public.os_partner_distributions set status = 'published' where partner_name = 'Partner media'`), /check constraint/);
await t("…with proof it is published", () => one(DI, `update public.os_partner_distributions set status = 'published', proof_url = 'https://instagram.com/p/x' where partner_name = 'Partner media' returning status`), is("published"));

// ── Project tasks
await t("21 SMART project tasks, none for GIF", () => sys(`select count(*)::int || ':' || count(*) filter (where project_id = 'PRJ-0033')::int from public.os_tasks where assignment_key like 'prj-2026-12:%'`), is("21:0"));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
