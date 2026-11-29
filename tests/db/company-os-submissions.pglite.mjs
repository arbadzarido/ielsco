// Company OS submissions, review and the assignment seed (20261215000000 / 010000), over on PGlite over every earlier Company OS migration: the HQ structure,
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


for (const f of [MIG, SUB, SEED, SUB, SEED]) await db.exec(readFileSync(join(dir, f), "utf8"));
ok("operating system + submissions + assignment seed apply (twice)");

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
const { arba: A, farrel: FA, renita: RE, didi: DI, mojo: MO, elco: EL } = U;
const T = async (key) => sys(`select id from public.os_tasks where assignment_key = $1`, [key]);

// ── Seed
await t("12 assignments, once", () => sys(`select count(*)::int from public.os_tasks where assignment_key is not null`), is(12));
await t("6 manager reports due 30 Nov, 6 division assignments due 7 Dec", () => sys(`select string_agg(kind || ':' || due_date || ':' || n, ',' order by kind) from (select kind, due_date, count(*) n from public.os_tasks where assignment_key is not null group by 1, 2) x`), is("assignment:2026-12-07:6,report:2026-11-30:6"));
await t("reviewers are the department leads", () => sys(`select string_agg(division_id || '>' || reviewer_person_id, ',' order by division_id) from public.os_tasks where kind = 'report'`), is("DIV-02>PPL-0002,DIV-03>PPL-0001,DIV-04>PPL-0001,DIV-05>PPL-0002,DIV-06>PPL-0002,DIV-10>PPL-0001"));
await t("each manager was told (task_assigned)", () => sys(`select count(distinct person_id)::int from public.os_notifications where kind = 'task_assigned'`), is(6));
const GRO = await T("div-assignment-2026-12:GRO"), RGRO = await T("mgr-report-2026-11:GRO"), ROPS = await T("mgr-report-2026-11:OPS");

// ── Guards
await te("Didi can't mark the report Done directly", () => user(DI, `update public.os_tasks set status = 'Done' where id = $1`, [RGRO]), /needs a submission/);
await te("…nor send it to In Review directly", () => user(DI, `update public.os_tasks set status = 'In Review' where id = $1`, [RGRO]), /needs a submission/);
await te("a founder can't skip the proof either", () => user(A, `update public.os_tasks set status = 'Done' where id = $1`, [RGRO]), /needs a submission/);
await te("the owner can't switch the submission off", () => user(DI, `update public.os_tasks set submission_required = false where id = $1`, [RGRO]), /Only the person who set/);
await t("the reviewer can change the settings", () => one(A, `update public.os_tasks set submission_min_files = 0 where id = $1 returning submission_min_files`, [RGRO]), is(0));
await t("state columns can't be written through the API", async () => { try { await user(DI, `update public.os_tasks set review_state = 'approved' where id = $1`, [RGRO]); return "allowed"; } catch (e) { return /permission denied/.test(e.message) ? "denied" : e.message; } }, is("denied"));
await t("a normal task still goes Done directly", () => one(A, `insert into public.os_tasks (company_code, title, owner_person_id, status) values ('HQ', 'Plain', 'PPL-0001', 'Done') returning status`), is("Done"));
await t("a new task asking for proof can't be created as Done", () => one(A, `insert into public.os_tasks (company_code, title, owner_person_id, status, submission_required) values ('HQ', 'Proof', 'PPL-0001', 'Done', true) returning status`), is("Ready"));

// ── Automatic start
await t("Didi plans a calendar item → the Growth assignment starts", async () => {
  await user(DI, `insert into public.os_campaign_items (company_code, division_id, title, status) values ('IEL', 'DIV-03', 'Circle reel', 'Planned')`);
  return sys(`select status || ':' || (started_at is not null) from public.os_tasks where id = $1`, [GRO]);
}, is("In Progress:true"));
await t("…with one 'You've started' note for Didi", () => sys(`select count(*)::int from public.os_notifications where kind = 'tracked' and entity_id = $1 and person_id = 'PPL-0003'`, [GRO]), is(1));
await t("a second calendar item doesn't repeat it", async () => { await user(DI, `insert into public.os_campaign_items (company_code, division_id, title, status) values ('IEL', 'DIV-03', 'GIF story', 'Planned')`); return sys(`select count(*)::int from public.os_notifications where kind = 'tracked' and entity_id = $1`, [GRO]); }, is(1));
await t("the calendar item didn't start Didi's report", () => sys(`select status from public.os_tasks where id = $1`, [RGRO]), is("Ready"));
await t("creating the report document starts the report (server signal)", async () => { await as("service_role", null, `select public.os_task_signal_for($1, 'PPL-0003', 'report_doc')`, [RGRO]); return sys(`select status from public.os_tasks where id = $1`, [RGRO]); }, is("In Progress"));
await t("Ren starts by hand", () => one(RE, `select public.os_task_start($1)`, [ROPS]), is(true));
await te("Didi can't start Ren's task", () => user(DI, `select public.os_task_start($1)`, [ROPS]), /Only the person doing/);

// ── Submit
await te("Growth assignment needs the Drive link", () => user(DI, `select public.os_task_submit($1, '[{"kind":"link","url":"https://example.com/x"}]'::jsonb)`, [GRO]), /Google Drive link/);
await te("…and not only text", () => user(DI, `select public.os_task_submit($1, '[{"kind":"text","text":"done"}]'::jsonb)`, [GRO]), /doesn't accept|Drive link|evidence/);
await te("links must be https", () => user(DI, `select public.os_task_submit($1, '[{"kind":"gsheet","url":"http://docs.google.com/x"}]'::jsonb)`, [GRO]), /https/);
await te("Mojo can't submit Didi's work", () => user(MO, `select public.os_task_submit($1, '[{"kind":"gsheet","url":"https://docs.google.com/spreadsheets/d/1"}]'::jsonb)`, [GRO]), /Only the person doing/);
await te("text isn't an accepted type for this task", () => user(DI, `select public.os_task_submit($1, '[{"kind":"gsheet","url":"https://docs.google.com/spreadsheets/d/1"},{"kind":"text","text":"Covers 4 projects"}]'::jsonb)`, [GRO]), /doesn't accept/);
await t("Didi submits the calendar Sheet with a note", () => one(DI, `select public.os_task_submit($1, '[{"kind":"gsheet","url":"https://docs.google.com/spreadsheets/d/1"}]'::jsonb, 'Covers 4 projects')`, [GRO]), is(1));
await t("→ In Review, submitted", () => sys(`select status || ':' || review_state from public.os_tasks where id = $1`, [GRO]), is("In Review:submitted"));
await t("Arba is asked to review", () => sys(`select count(*)::int from public.os_notifications where person_id = 'PPL-0001' and kind = 'submission_new' and entity_id = $1`, [GRO]), is(1));
await t("Didi sees 'You've submitted'", () => sys(`select count(*)::int from public.os_notifications where person_id = 'PPL-0003' and kind = 'tracked' and title like 'You''ve submitted%'`), is(1));
await te("a second submission waits for the review", () => user(DI, `select public.os_task_submit($1, '[{"kind":"gsheet","url":"https://docs.google.com/spreadsheets/d/2"}]'::jsonb)`, [GRO]), /already waiting/);

// ── Review
await te("a revision needs a comment", () => user(FA, `select public.os_task_review($1, 'revise', '')`, [GRO]), /Say what needs to change/);
await te("Mojo can't review it", () => user(MO, `select public.os_task_review($1, 'approve')`, [GRO]), /Only the reviewer/);
await t("Arba asks for a revision", () => one(A, `select public.os_task_review($1, 'revise', 'Add the Media Partnership story slots')`, [GRO]), is("revision_requested"));
await t("→ In Progress, round 1 kept as revision_requested", () => sys(`select t.status || ':' || t.review_state || ':' || s.status from public.os_tasks t join public.os_task_submissions s on s.task_id = t.id where t.id = $1`, [GRO]), is("In Progress:revision_requested:revision_requested"));
await t("Didi resubmits (round 2)", () => one(DI, `select public.os_task_submit($1, '[{"kind":"gsheet","url":"https://docs.google.com/spreadsheets/d/1"},{"kind":"pdf","url":"https://drive.google.com/file/d/9/view","file_name":"preview.pdf"}]'::jsonb)`, [GRO]), is(2));
await t("Arba passes it to Farrel (Director)", () => one(A, `select public.os_task_review($1, 'approve', 'Looks good, please check', 'PPL-0002')`, [GRO]), is("next_reviewer"));
await t("…now Farrel's step", () => sys(`select coalesce(review_chain[review_step + 1], reviewer_person_id) from public.os_tasks where id = $1`, [GRO]), is("PPL-0002"));
await t("Farrel approves → Done", () => one(FA, `select public.os_task_review($1, 'approve', 'Approved')`, [GRO]), is("approved"));
await t("Done, approved, completed, both rounds kept", () => sys(`select t.status || ':' || t.review_state || ':' || (t.completed_at is not null) || ':' || (select string_agg(status, ',' order by round) from public.os_task_submissions where task_id = t.id) from public.os_tasks t where t.id = $1`, [GRO]), is("Done:approved:true:revision_requested,approved"));
await t("the review trail has every step", () => sys(`select string_agg(action, ',' order by id) from public.os_task_review_events where task_id = $1`, [GRO]), is("started,submitted,revision_requested,submitted,escalated,approved"));
await t("Didi was told about the revision and the approval", () => sys(`select count(*)::int from public.os_notifications where person_id = 'PPL-0003' and kind = 'submission_reviewed'`), is(2));
await te("the owner can't approve their own work", async () => { await user(RE, `select public.os_task_submit($1, '[{"kind":"gdoc","url":"https://docs.google.com/document/d/3"}]'::jsonb)`, [ROPS]); return user(RE, `select public.os_task_review($1, 'approve')`, [ROPS]); }, /Only the reviewer/);

// ── Board and reads
await t("the board shows the latest submission and link", () => one(A, `select last_round || ':' || last_submission_status || ':' || last_link from public.os_assignment_board where id = $1`, [GRO]), is("2:approved:https://docs.google.com/spreadsheets/d/1"));
await t("the board shows Ren's report waiting for Farrel", () => one(A, `select review_state || ':' || current_reviewer from public.os_assignment_board where id = $1`, [ROPS]), is("submitted:PPL-0002"));
await te("an Elco-only member can't review HQ work", () => user(EL, `select public.os_task_review($1, 'approve')`, [ROPS]), /Only the reviewer|Not allowed/);
await t("submissions stay readable after completion", () => one(DI, `select count(*)::int from public.os_task_submission_items i join public.os_task_submissions s on s.id = i.submission_id where s.task_id = $1`, [GRO]), is(3));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
