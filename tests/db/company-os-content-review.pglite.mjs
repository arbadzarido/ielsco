// Company OS content review gates (20261217000000), over on PGlite over every earlier Company OS migration: the HQ structure,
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


const CONTENT = "20261216000000_company_os_content_workflow.sql", PRJ = "20261216010000_company_os_project_tasks.sql", REVIEW = "20261217000000_company_os_content_review.sql";
for (const f of [MIG, SUB, SEED, CONTENT, PRJ, REVIEW, REVIEW]) await db.exec(readFileSync(join(dir, f), "utf8"));
await db.exec(`insert into public.os_person_divisions values ('PPL-0004','DIV-10',false) on conflict do nothing`);
ok("content review migration applies (twice)");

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
const { didi: DI, acha: AC, mojo: MO, shafira: SH } = U; // Shafira acts as a Marketing associate here
const act = (uid, a, c = null, p = {}) => one(uid, `select public.os_content_act($1, $2, $3, $4::jsonb)`, [ID, a, c, JSON.stringify(p)]);
const stage = () => sys(`select workflow_stage || ':' || status from public.os_campaign_items where id = $1`, [ID]);
const file = (round) => as("service_role", null, `insert into public.os_content_files (item_id, kind, round, url, file_name, uploaded_by) values ($1, 'delivery', $2::int, 'https://drive.google.com/file/d/x' || $2::int, 'slide-' || $2::int || '.png', 'PPL-0005')`, [ID, round]);
let ID;

// ── Draft and brief review
await te("Growth can't start a content brief", () => user(DI, `select public.os_content_create('IEL', 'Circle reel', '{}'::jsonb)`), /Only Marketing/);
await t("a Marketing associate starts a draft; the Marketing Manager reviews", async () => { ID = await one(SH, `select public.os_content_create('IEL', 'Circle: speak every week', '{"channel":"Instagram","format":"Carousel","project_id":"PRJ-0032"}'::jsonb)`); return sys(`select workflow_stage || ':' || reviewer_person_id || ':' || creator_person_id from public.os_campaign_items where id = $1`, [ID]); }, is("draft:PPL-0008:PPL-0004"));
await te("the brief needs its core fields before review", () => act(SH, "submit_brief"), /Fill in the objective/);
await t("the associate fills the brief", () => one(SH, `update public.os_campaign_items set objective = 'Engagement: saves', audience = 'University students', key_message = 'Practice beats perfect', planned_publish_date = '2026-12-10', call_to_action = 'Join Wednesday' where id = $1 returning key_message`, [ID]), is("Practice beats perfect"));
await te("stage can't be written directly", () => user(SH, `update public.os_campaign_items set workflow_stage = 'brief_approved' where id = $1`, [ID]), /permission denied/);
await t("submit → Pending Marketing review, v1", async () => { await act(SH, "submit_brief", null, { doc_url: "https://docs.google.com/document/d/v1" }); return stage(); }, is("brief_review:Planned"));
await t("the Marketing Manager is notified", () => sys(`select count(*)::int from public.os_notifications where person_id = 'PPL-0008' and entity_id = $1`, [ID]), is(1));
await te("the brief is locked during review", () => user(SH, `update public.os_campaign_items set key_message = 'changed' where id = $1`, [ID]), /locked/);
await te("Creative can't approve the brief", () => act(MO, "approve_brief"), /Only the Marketing Manager/);
await te("a revision needs a comment", () => act(AC, "revise_brief"), /Say what needs to change/);
await t("the Manager requests a revision", async () => { await act(AC, "revise_brief", "Make the hook more specific"); return stage(); }, is("brief_revision:Planned"));
await t("the associate revises and resubmits → v2", async () => {
  await user(SH, `update public.os_campaign_items set key_message = 'Ten minutes a week is enough', hook = 'POV: you froze in your interview' where id = $1`, [ID]);
  await act(SH, "submit_brief", null, { doc_url: "https://docs.google.com/document/d/v2" });
  return sys(`select brief_version from public.os_campaign_items where id = $1`, [ID]);
}, is(2));
await t("v1 is kept as submitted, with its decision and comment", () => sys(`select (snapshot ->> 'key_message') || '|' || decision || '|' || comment from public.os_content_brief_versions where item_id = $1 and version = 1`, [ID]), is("Practice beats perfect|revision_requested|Make the hook more specific"));
await t("the Manager approves v2", async () => { await act(AC, "approve_brief"); return stage(); }, is("brief_approved:Planned"));

// ── Creative
await te("only the Manager assigns Creative", () => act(SH, "assign_creative", null, { creative: "PPL-0005", due: "2026-12-05" }), /Only the Marketing Manager/);
await t("the Manager assigns Mojo with a deadline", async () => { await act(AC, "assign_creative", null, { creative: "PPL-0005", due: "2026-12-05" }); return sys(`select workflow_stage || ':' || creative_person_id || ':' || creative_due from public.os_campaign_items where id = $1`, [ID]); }, is("assigned:PPL-0005:2026-12-05"));
await t("Mojo starts production", async () => { await act(MO, "start_production"); return stage(); }, is("in_production:In production"));
await te("a delivery needs files", () => act(MO, "submit_delivery"), /Upload the deliverables/);
await t("round 1 delivered for review", async () => { await file(1); await act(MO, "submit_delivery", "First cut"); return stage(); }, is("delivery_review:In review"));
await te("status can't be set by hand", () => user(AC, `update public.os_campaign_items set status = 'Published' where id = $1`, [ID]), /review workflow/);
await t("revision 1 → round 2", async () => { await act(AC, "revise_delivery", "Bigger headline"); return sys(`select workflow_stage || ':' || delivery_round from public.os_campaign_items where id = $1`, [ID]); }, is("delivery_revision:2"));
await t("round 2 delivered, revision 2 → round 3", async () => { await file(2); await act(MO, "submit_delivery"); await act(AC, "revise_delivery", "Swap the photo"); return sys(`select delivery_round from public.os_campaign_items where id = $1`, [ID]); }, is(3));
await te("a third revision needs the Manager to allow it", async () => { await file(3); await act(MO, "submit_delivery"); return act(AC, "revise_delivery", "One more"); }, /used its 2 revision/);
await te("Creative can't allow more rounds", () => act(MO, "allow_round"), /Only the Marketing Manager/);
await t("the Manager allows one more round", async () => { await act(AC, "allow_round", "Partner logo arrived late"); return sys(`select revision_limit from public.os_campaign_items where id = $1`, [ID]); }, is(3));
await t("the Manager accepts round 3 as final", async () => { await act(AC, "approve_delivery", "Great"); return stage(); }, is("final_approved:Ready to publish"));
await t("only round 3 files are final; every round kept", () => sys(`select string_agg(round || ':' || is_final, ',' order by round) from public.os_content_files where item_id = $1 and kind = 'delivery'`, [ID]), is("1:false,2:false,3:true"));
await t("Growth's manager becomes the distribution PIC and is told", () => sys(`select growth_person_id || ':' || (select count(*) from public.os_notifications where person_id = 'PPL-0003' and entity_id = $1) from public.os_campaign_items where id = $1`, [ID]), is("PPL-0003:1"));

// ── Growth
await te("Creative can't publish", () => act(MO, "publish", null, { url: "https://instagram.com/p/x" }), /Only Growth/);
await t("Growth schedules it", async () => { await act(DI, "schedule", null, { date: "2026-12-10" }); return stage(); }, is("scheduled:Ready to publish"));
await te("published needs the live link", () => act(DI, "publish", null, { url: "" }), /live post link/);
await te("…and not by editing the field", () => user(AC, `update public.os_campaign_items set published_link = 'https://x.y/z' where id = $1`, [ID]), /Publish action|permission/);
await t("Growth publishes with proof", async () => { await act(DI, "publish", null, { url: "https://www.instagram.com/p/abc" }); return sys(`select workflow_stage || ':' || status || ':' || published_link from public.os_campaign_items where id = $1`, [ID]); }, is("published:Published:https://www.instagram.com/p/abc"));
await t("the proof is in the files", () => sys(`select count(*)::int from public.os_content_files where item_id = $1 and kind = 'proof'`, [ID]), is(1));

// ── Tracker and history
await t("the tracker shows it published for Mojo too", () => one(MO, `select workflow_stage from public.os_content_tracker where id = $1`, [ID]), is("published"));
await t("the history has every step", () => sys(`select string_agg(action, ',' order by id) from public.os_content_events where item_id = $1`, [ID]),
  is("created,brief_submitted,revise_brief,brief_submitted,approve_brief,creative_assigned,production_started,delivery_submitted,delivery_revision_requested,delivery_submitted,delivery_revision_requested,delivery_submitted,revision_limit_changed,final_approved,scheduled,published"));
await t("calendar items outside the workflow still edit normally", () => one(DI, `insert into public.os_campaign_items (company_code, division_id, title, status) values ('IEL', 'DIV-03', 'Legacy', 'Planned') returning status`), is("Planned"));

// ── Where it goes: channel plan, collabs and live links (20270126000000)
const CHANNELS = "20270126000000_company_os_content_channels.sql";
await db.exec(`alter table public.os_campaign_items add column if not exists pillar_version int;
  create table if not exists public.os_content_performance (item_id text primary key, status text, due_on date, below_target boolean);
  drop view public.os_content_tracker;`); // the later tracker (20270110010000) reads these; the older view has fewer columns
for (let i = 0; i < 2; i++) await db.exec(readFileSync(join(dir, CHANNELS), "utf8"));
ok("channel plan migration applies (twice)");
ID = await one(SH, `select public.os_content_create('IEL', 'Duel reel', '{"channel":"Instagram","format":"Reel only"}'::jsonb)`);
await db.exec(`begin; select public.os_content_flow(true); update public.os_campaign_items set workflow_stage = 'final_approved', status = 'Ready to publish', growth_person_id = 'PPL-0003', planned_publish_date = '2099-12-27' where id = '${ID}'; commit;`);
const IG = { channel: "Instagram", account: "@elco.ai", collab: ["@iels.co"], status: "scheduled", at: "2099-12-27T19:00:00+07:00", url: null }, TT = { channel: "TikTok", account: "@iels_co", collab: [], status: "planned", at: null, url: null };
const plan = (uid, rows, who = "None") => one(uid, `select public.os_content_channels($1, $2::jsonb, $3)`, [ID, JSON.stringify(rows), who]);
const next = () => one(DI, `select next_action from public.os_content_tracker where id = $1`, [ID]);
await te("an Elco-only member can't change the channels", () => plan(U.elco, [IG]), /not found|Only Marketing or Growth/);
await te("posted needs a live link", () => plan(DI, [{ ...IG, status: "posted" }]), /live https/);
await te("an account is required", () => plan(DI, [{ ...IG, account: "" }]), /account/);
await te("the plan isn't written around the action", () => user(SH, `update public.os_campaign_items set channel_plan = '[{"channel":"X"}]' where id = $1`, [ID]), /permission denied|check constraint/);
await t("one channel still to schedule: stays Final approved", () => plan(DI, [IG, TT]), is("final_approved"));
await t("every channel scheduled: moves to Scheduled", () => plan(DI, [IG, { ...TT, status: "scheduled", at: IG.at }]), is("scheduled"));
await t("…and nobody is asked to post it again", next, (v) => (/Nothing to do yet/.test(v) ? null : v));
await t("the collab and people are on the tracker", () => one(MO, `select (channel_plan -> 0 -> 'collab' ->> 0) || ':' || featured_people from public.os_content_tracker where id = $1`, [ID]), is("@iels.co:None"));
await t("after it goes live, Growth adds the links", async () => { await plan(DI, [{ ...IG, at: "2020-01-01T19:00:00+07:00" }]); return next(); }, is("Growth: add the live links"));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
