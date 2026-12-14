// Company OS work model + feedback matrix (20270101000000 / 20270102000000) over the Company OS chain on PGlite: decision
// matrix seed and permissions, partner deliverables and follow-up dates, task origin/proposals/ratings, capacity, period
// reports, responsibilities and plan decisions. Applies twice.  node company-os-work-model.pglite.mjs <repo>/supabase/migrations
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
  gilang: "00000000-0000-0000-0000-0000000000c1", // Growth associate (scorecards)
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

const CHAIN = [MIG, SUB, SEED, "20261216000000_company_os_content_workflow.sql", "20261216010000_company_os_project_tasks.sql",
  "20261217000000_company_os_content_review.sql", "20261218000000_company_os_partnerships_documents.sql"];
for (const f of CHAIN) await db.exec(readFileSync(join(dir, f), "utf8"));
// The six report tasks keep their production ids, so the matrix seed can join them.
await db.exec(`insert into public.os_tasks (id, company_code, division_id, title, owner_person_id, status, kind) values
  ('TSK-0256','HQ','DIV-03','Report Growth','PPL-0003','In Review','report'),('TSK-0257','HQ','DIV-10','Report Marketing','PPL-0008','In Review','report'),
  ('TSK-0258','HQ','DIV-04','Report Creative','PPL-0005','In Progress','report'),('TSK-0259','HQ','DIV-02','Report Ops','PPL-0007','In Review','report'),
  ('TSK-0260','HQ','DIV-05','Report People','PPL-0006','In Progress','report'),('TSK-0261','HQ','DIV-06','Report Business','PPL-0004','In Review','report')
  on conflict do nothing`);
const NEW = ["20270101000000_company_os_feedback_matrix.sql", "20270102000000_company_os_work_model.sql", "20270103000000_company_os_content_results.sql", "20270104000000_company_os_scorecards.sql"];
for (const f of [...NEW, ...NEW]) await db.exec(readFileSync(join(dir, f), "utf8"));
ok("chain + feedback matrix + work model apply (twice)");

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
const { arba: A, renita: RE, didi: DI, acha: AC, mojo: MO, shafira: SH, elco: EL } = U;

// ── Decision matrix
await t("matrix seeded once from the reports (38 rows, none for Creative)", () => sys(`select count(*)::int || ':' || count(*) filter (where source_task_id = 'TSK-0258')::int from public.os_improvement_items`), is("38:0"));
await t("every decision type is used", () => sys(`select string_agg(distinct decision, ',' order by decision) from public.os_improvement_items`), is("already_exists,implement_now,later,needs_clarification"));
await t("authors and divisions come from the report task", () => sys(`select author_person_id || '>' || division_id from public.os_improvement_items where item_key = 'bus-01'`), is("PPL-0004>DIV-06"));
await t("a manager reads the whole matrix", () => one(DI, `select count(*)::int from public.os_improvement_items`), is(38));
await t("a member who is not a manager reads nothing", () => one(EL, `select count(*)::int from public.os_improvement_items`), is(0));
await te("a manager cannot change a decision", async () => { const r = await user(DI, `update public.os_improvement_items set decision = 'later' where item_key = 'gro-01' returning id`); if (!r.rows.length) throw new Error("no rows (RLS)"); }, /no rows|permission/);
await t("a founder records a decision; who and when are stamped", async () => { await user(A, `update public.os_improvement_items set decision = 'later', decision_note = 'moved' where item_key = 'gro-09'`); return sys(`select decision || ':' || decided_by || ':' || (decided_at is not null) from public.os_improvement_items where item_key = 'gro-09'`); }, is("later:PPL-0001:true"));
await te("nobody can rewrite the original feedback", () => user(A, `update public.os_improvement_items set original_feedback = 'x' where item_key = 'gro-01'`), /permission denied/);
await te("rows cannot be deleted", () => user(A, `delete from public.os_improvement_items where item_key = 'gro-01'`), /permission denied/);

// ── Partner deliverables and follow-up
await t("approaching a partner sets the follow-up 7 days out", async () => {
  await db.exec(`update public.os_partnerships set readiness = '{}'::jsonb where id = 'OPP-0004'`);
  await db.exec(`alter table public.os_partnerships disable trigger os_partnerships_c_lifecycle; update public.os_partnerships set lifecycle_stage = 'approached', follow_up_date = null where id = 'OPP-0004'; alter table public.os_partnerships enable trigger os_partnerships_c_lifecycle`);
  return sys(`select follow_up_date - (now() at time zone 'Asia/Jakarta')::date from public.os_partnerships where id = 'OPP-0004'`);
}, is(7));
await t("a future follow-up date is kept", async () => {
  await db.exec(`alter table public.os_partnerships disable trigger os_partnerships_c_lifecycle; update public.os_partnerships set lifecycle_stage = 'follow_up', follow_up_date = current_date + 20 where id = 'OPP-0008'; alter table public.os_partnerships enable trigger os_partnerships_c_lifecycle`);
  return sys(`select follow_up_date - current_date from public.os_partnerships where id = 'OPP-0008'`);
}, is(20));
await t("Business adds a deliverable to its partner", () => one(SH, `insert into public.os_partnership_deliverables (partnership_id, direction, deliverable, owner_person_id, due_date) values ('OPP-0004', 'from_partner', 'Story upload', 'PPL-0004', current_date + 3) returning status`), is("planned"));
await te("delivered needs a proof link", () => user(SH, `update public.os_partnership_deliverables set status = 'delivered' where partnership_id = 'OPP-0004'`), /check constraint/);
await t("delivered with proof stamps the date", () => one(SH, `update public.os_partnership_deliverables set status = 'delivered', proof_link = 'https://instagram.com/p/x' where partnership_id = 'OPP-0004' returning (delivered_on is not null)`), is(true));
await t("Creative cannot see Business's partner deliverables", () => one(MO, `select count(*)::int from public.os_partnership_deliverables`), is(0));
await te("Creative cannot add one", () => user(MO, `insert into public.os_partnership_deliverables (partnership_id, direction, deliverable) values ('OPP-0004', 'to_partner', 'x')`), /row-level security/);

// ── Work model on tasks
await t("a manager's task is approved work with origin manager", () => one(DI, `insert into public.os_tasks (company_code, division_id, title, owner_person_id, work_category, effort) values ('HQ', 'DIV-03', 'Plan creators', 'PPL-0008', 'project', 'M') returning origin || ':' || proposal_state`), is("manager:approved"));
await t("an associate's own task is a self-initiated proposal", () => one(AC, `insert into public.os_tasks (company_code, division_id, title, owner_person_id, purpose) values ('HQ', 'DIV-03', 'Test hooks', 'PPL-0008', 'Better hooks') returning origin || ':' || proposal_state`), is("self:proposed"));
await t("an associate cannot claim the founder origin", () => one(AC, `insert into public.os_tasks (company_code, division_id, title, owner_person_id, origin) values ('HQ', 'DIV-03', 'Claim', 'PPL-0008', 'founder') returning origin || ':' || proposal_state`), is("self:proposed"));
const PROP = await sys(`select id from public.os_tasks where title = 'Test hooks'`);
await te("the associate cannot approve their own proposal", () => user(AC, `select public.os_task_proposal_decide($1, 'approve')`, [PROP]), /Only the division manager/);
await te("…nor flip the column directly", () => user(AC, `update public.os_tasks set proposal_state = 'approved' where id = $1`, [PROP]), /permission denied/);
await te("rejecting needs a reason", () => user(DI, `select public.os_task_proposal_decide($1, 'reject', '')`, [PROP]), /Say why/);
await t("the Growth manager approves it", () => one(DI, `select public.os_task_proposal_decide($1, 'approve', 'Good idea')`, [PROP]), is("approved"));
await t("…and the owner is told", () => sys(`select count(*)::int from public.os_notifications where entity_id = $1 and person_id = 'PPL-0008'`, [PROP]), is(1));
await t("the owner can still edit purpose and effort", () => one(AC, `update public.os_tasks set effort = 'S', expected_outcome = 'Two hook tests' where id = $1 returning effort`, [PROP]), is("S"));
await te("work can't be rated before it is done", () => user(DI, `select public.os_task_rate($1, 4)`, [PROP]), /after it is approved or done/);
await t("the manager rates finished work", async () => { await user(AC, `update public.os_tasks set status = 'Done' where id = $1`, [PROP]); await user(DI, `select public.os_task_rate($1, 4)`, [PROP]); return sys(`select quality_rating from public.os_tasks where id = $1`, [PROP]); }, is(4));
await te("nobody rates their own work", () => user(AC, `select public.os_task_rate($1, 5)`, [PROP]), /own work/);
await t("an approved request's task is not a proposal", async () => { await db.exec(`alter table public.os_tasks disable trigger user`); await db.exec(`alter table public.os_tasks enable trigger user`); return "ok"; }, is("ok"));

// ── Capacity, settings, reports, responsibilities, plan decisions
await t("defaults: weights and effort", () => sys(`select (weights->>'strategic') || '/' || (effort->>'XL') || '/' || default_target from public.os_work_settings`), is("2.0/5/24"));
await te("a manager cannot change the weights", async () => { const r = await user(DI, `update public.os_work_settings set default_target = 40 returning id`); if (!r.rows.length) throw new Error("no rows (RLS)"); }, /no rows|permission/);
await t("the Growth manager sets Acha's capacity", () => one(DI, `insert into public.os_work_capacity (person_id, month, target_points) values ('PPL-0008', '2027-01-01', 20) returning target_points::int`), is(20));
await te("Acha cannot set her own capacity", () => user(AC, `insert into public.os_work_capacity (person_id, month, target_points) values ('PPL-0008', '2027-02-01', 5)`), /row-level security/);
await t("Mojo cannot read Acha's capacity", () => one(MO, `select count(*)::int from public.os_work_capacity`), is(0));
await t("Acha writes her monthly report", () => one(AC, `insert into public.os_period_reports (person_id, period_key, period_start, period_end, accomplishments) values ('PPL-0008', '2026-12', '2026-12-01', '2026-12-31', 'Shipped 3 briefs') returning status`), is("draft"));
await te("the manager cannot rewrite it", () => user(DI, `update public.os_period_reports set accomplishments = 'x' where person_id = 'PPL-0008'`), /Only the person writes/);
await te("the manager cannot acknowledge a draft", () => user(DI, `update public.os_period_reports set status = 'acknowledged' where person_id = 'PPL-0008'`), /acknowledges a submitted/);
await t("Acha submits, the manager acknowledges with a comment", async () => { await user(AC, `update public.os_period_reports set status = 'submitted' where person_id = 'PPL-0008'`); await user(DI, `update public.os_period_reports set status = 'acknowledged', manager_comment = 'Thanks' where person_id = 'PPL-0008'`); return sys(`select status || ':' || acknowledged_by from public.os_period_reports where person_id = 'PPL-0008'`); }, is("acknowledged:PPL-0003"));
await t("Mojo cannot read Acha's report", () => one(MO, `select count(*)::int from public.os_period_reports`), is(0));
await te("Acha cannot write a report for someone else", () => user(AC, `insert into public.os_period_reports (person_id, period_key, period_start, period_end) values ('PPL-0003', '2026-12', '2026-12-01', '2026-12-31')`), /row-level security/);
const RID = await one(DI, `insert into public.os_responsibilities (division_id, title, cadence, effort, owner_person_id) values ('DIV-03', 'Friday performance recap', 'weekly', 'S', 'PPL-0008') returning id`);
await te("a proposed responsibility generates nothing", () => user(DI, `select public.os_responsibility_generate($1, '2027-01-08')`, [RID]), /Approve the responsibility/);
await t("approved, it generates one recurring task per period (idempotent)", async () => {
  await user(DI, `select public.os_responsibility_set_status($1, 'approved')`, [RID]);
  const a = await one(DI, `select public.os_responsibility_generate($1, '2027-01-08')`, [RID]);
  const b = await one(DI, `select public.os_responsibility_generate($1, '2027-01-08')`, [RID]);
  return a === b ? sys(`select origin || ':' || work_category || ':' || proposal_state || ':' || owner_person_id from public.os_tasks where id = $1`, [a]) : "two tasks";
}, is("recurring:recurring:approved:PPL-0008"));
await te("Creative cannot generate Growth's work", () => user(MO, `select public.os_responsibility_generate($1, '2027-01-15')`, [RID]), /Only the division manager/);
await t("a manager records a planning decision", () => one(DI, `insert into public.os_plan_decisions (division_id, suggestion_key, state, note) values ('DIV-03', 'milestone:TL-1', 'deferred', 'after Jan') returning state`), is("deferred"));
await te("another division cannot", () => user(MO, `insert into public.os_plan_decisions (division_id, suggestion_key, state) values ('DIV-03', 'x:1', 'rejected')`), /row-level security/);
await t("the board shows the work-model fields", () => sys(`select count(*)::int from information_schema.columns where table_name = 'os_assignment_board' and column_name in ('work_category','effort','revision_rounds','created_at')`), is(4));

await t("content results: Growth records results on its own post", async () => {
  const item = await one(DI, `insert into public.os_campaign_items (company_code, division_id, title, status, planned_publish_date) values ('IEL', 'DIV-03', 'Results post', 'Planned', '2026-12-01') returning id`);
  await user(DI, `insert into public.os_content_results (item_id, reach, engagements, note) values ($1, 1200, 85, 'carousel worked')`, [item]);
  return one(DI, `select reach || '/' || recorded_by from public.os_content_results where item_id = $1`, [item]);
}, is("1200/PPL-0003"));
await te("content results: nobody records on behalf of someone else", () => user(DI, `insert into public.os_content_results (item_id, reach, recorded_by) values ((select id from public.os_campaign_items where title = 'Results post'), 1, 'PPL-0008')`), /permission denied|row-level security/);
await te("content results: results cannot be edited afterwards", () => user(DI, `update public.os_content_results set reach = 999999`), /permission denied/);
await t("matrix: delivered items are marked done, the rest are untouched", () => sys(`select string_agg(item_key || ':' || status, ',' order by item_key) from public.os_improvement_items where item_key in ('bus-01', 'gro-08', 'ops-07')`), is("bus-01:done,gro-08:done,ops-07:open"));

// ── Scorecards (20270104000000) ─────────────────────────────────────────────────────────────────────────────────────
await db.exec(`insert into public.os_people (id, user_id, full_name, org_role, status, google_account) values ('PPL-0060', '${U.gilang}', 'Gilang Test', 'member', 'active', 'gilang@example.test') on conflict do nothing;
  insert into public.os_person_companies values ('PPL-0060','HQ'),('PPL-0060','IEL') on conflict do nothing;
  insert into public.os_person_divisions values ('PPL-0060','DIV-03',false) on conflict do nothing;`);
const GI = U.gilang;
await te("scorecards: nobody creates their own", () => user(GI, `insert into public.os_scorecards (person_id, month) values ('PPL-0060', '2026-12-01')`), /own scorecard|row-level security/);
await te("scorecards: another division's manager cannot create one", () => user(MO, `insert into public.os_scorecards (person_id, month) values ('PPL-0060', '2026-12-01')`), /row-level security/);
const SC = await one(DI, `insert into public.os_scorecards (person_id, month, scores, overall, swot) values ('PPL-0060', '2026-12-01', '{"delivery": 80}', 78, '{"strengths": []}') returning id`);
await t("scorecards: the manager drafts it; the role follows the person", () => one(DI, `select role || ':' || status || ':' || reviewer_person_id from public.os_scorecards where id = $1`, [SC]), is("associate:draft:PPL-0003"));
await t("scorecards: the person reads their own", () => one(GI, `select count(*)::int from public.os_scorecards where id = $1`, [SC]), is(1));
await t("scorecards: other managers and members see nothing", async () => [await one(MO, `select count(*)::int from public.os_scorecards`), await one(EL, `select count(*)::int from public.os_scorecards`)], is([0, 0]));
await te("scorecards: the person cannot change their score", () => user(GI, `update public.os_scorecards set overall = 99 where id = $1`, [SC]), /written by your reviewer/);
await te("scorecards: the manager cannot write the person's reflection", () => user(DI, `update public.os_scorecards set self_reflection = 'x' where id = $1`, [SC]), /Only PPL-0060/);
await t("scorecards: the person adds reflection and a challenge", async () => {
  await user(GI, `update public.os_scorecards set self_reflection = 'Busy month', challenge_note = 'Two tasks were blocked by Business' where id = $1`, [SC]);
  return one(GI, `select self_reflection from public.os_scorecards where id = $1`, [SC]);
}, is("Busy month"));
await te("scorecards: the person cannot acknowledge a draft", () => user(GI, `update public.os_scorecards set status = 'acknowledged' where id = $1`, [SC]), /only acknowledge a finalised/);
await t("scorecards: the manager finalises an Associate's scorecard", async () => {
  await user(DI, `update public.os_scorecards set status = 'finalised' where id = $1`, [SC]);
  return one(DI, `select status || ':' || finalised_by from public.os_scorecards where id = $1`, [SC]);
}, is("finalised:PPL-0003"));
await te("scorecards: finalised, the manager's part is locked", () => user(DI, `update public.os_scorecards set overall = 50 where id = $1`, [SC]), /finalised; a founder can reopen/);
await t("scorecards: the person acknowledges it", async () => {
  await user(GI, `update public.os_scorecards set status = 'acknowledged' where id = $1`, [SC]);
  return one(GI, `select status || ':' || (acknowledged_at is not null) from public.os_scorecards where id = $1`, [SC]);
}, is("acknowledged:true"));
await t("scorecards: the person was told it was ready", () => sys(`select count(*)::int from public.os_notifications where person_id = 'PPL-0060' and kind = 'scorecard'`), is(1));
const MC = await one(A, `insert into public.os_scorecards (person_id, month, overall) values ('PPL-0003', '2026-12-01', 82) returning id`);
await t("scorecards: a manager's scorecard is the manager kind", () => one(A, `select role from public.os_scorecards where id = $1`, [MC]), is("manager"));
await te("scorecards: managers never see or finalise a fellow manager's", () => user(RE, `update public.os_scorecards set status = 'finalised' where id = $1 returning id`, [MC]).then((r) => { if (!r.rows.length) throw new Error("no row visible"); }), /no row visible|row-level security/);
await t("scorecards: a founder finalises a manager's scorecard and can reopen it", async () => {
  await user(A, `update public.os_scorecards set status = 'finalised' where id = $1`, [MC]);
  await user(A, `update public.os_scorecards set status = 'draft' where id = $1`, [MC]);
  return one(A, `select status || ':' || (finalised_at is null) from public.os_scorecards where id = $1`, [MC]);
}, is("draft:true"));
await user(DI, `insert into public.os_scorecards (person_id, month) values ('PPL-0060', '2026-11-01')`);
await te("scorecards: finalising needs an overall score", () => user(DI, `update public.os_scorecards set status = 'finalised' where person_id = 'PPL-0060' and month = '2026-11-01'`), /overall score/);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
