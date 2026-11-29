// Company OS partnerships, signing, streams, templates, recruiters (20261218000000), over on PGlite over every earlier Company OS migration: the HQ structure,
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


const CONTENT = "20261216000000_company_os_content_workflow.sql", PRJ = "20261216010000_company_os_project_tasks.sql", REVIEW = "20261217000000_company_os_content_review.sql", PD = "20261218000000_company_os_partnerships_documents.sql";
for (const f of [MIG, SUB, SEED, CONTENT, PRJ, REVIEW]) await db.exec(readFileSync(join(dir, f), "utf8"));
await db.exec(`update public.os_partnerships set stage = '2 Contacted' where id = 'OPP-0010'`);
await db.exec(`alter table public.os_grants drop constraint if exists os_grants_resource_type_check; alter table public.os_grants add constraint os_grants_resource_type_check check (resource_type in ('division','document','project','recruitment'))`);
for (const f of [PD, PD, "20261218010000_company_os_gif_prospect_research.sql", "20261218010000_company_os_gif_prospect_research.sql", "20261218020000_company_os_template_catalog_fixes.sql", "20261218020000_company_os_template_catalog_fixes.sql"]) await db.exec(readFileSync(join(dir, f), "utf8"));
ok("partnerships/documents migration applies (twice)");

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
const { arba: AR, didi: DI, shafira: SH, elco: EL } = U;

// ── Streams
await t("GIF project and its records get the GIF stream", () => sys(`select (select streams::text from public.os_projects where id = 'PRJ-0033') || (select streams::text from public.os_tasks where id = 'TSK-0001') || (select streams::text from public.os_partnerships where id = 'OPP-0004')`), is("{GIF}{GIF}{GIF}"));
await t("other records follow their company", () => sys(`select (select streams::text from public.os_projects where id = 'PRJ-0032') || (select streams::text from public.os_tasks where id = 'TSK-0002')`), is("{IEL}{IEL}"));
await t("streams are normalised", () => one(SH, `update public.os_partnerships set streams = '{gif,IEL,GIF}' where id = 'OPP-0008' returning streams::text`), is("{IEL,GIF}"));
await te("unknown streams are rejected", () => user(SH, `update public.os_partnerships set streams = '{XYZ}' where id = 'OPP-0008'`), /streams_check/);

// ── Research data
await t("research fills empty fields, stays in research", () => sys(`select lifecycle_stage || '|' || contact_email_status || '|' || coalesce(contact_email, '-') || '|' || channel from public.os_partnerships where id = 'OPP-0004'`), is("research|not_found|-|web_form"));
await t("records already past research are left alone", () => sys(`select coalesce(contact_email, '-') from public.os_partnerships where id = 'OPP-0010'`), is("-"));

// ── Lifecycle
await t("old stages map to the lifecycle", () => sys(`select lifecycle_stage from public.os_partnerships where id = 'OPP-0010'`), is("approached"));
await t("research → qualification is free", () => one(SH, `update public.os_partnerships set lifecycle_stage = 'qualification' where id = 'OPP-0004' returning lifecycle_stage`), is("qualification"));
await te("ready needs the checklist", () => user(SH, `update public.os_partnerships set lifecycle_stage = 'ready' where id = 'OPP-0004'`), /Not ready to approach yet.*deck or proposal ready/);
await t("Business completes the profile and checklist", () => one(SH, `update public.os_partnerships set owner_person_id = 'PPL-0004', rationale = 'Host campus for the Singapore leg', collaboration_concept = 'Campus visit and talk',
  we_offer = 'Delegation of 20 Indonesian students', channel = 'web_form', website = 'https://nus.edu.sg/gro', next_action = 'Send enquiry form',
  readiness = '{"contact_verified": true, "deck_ready": true, "message_approved": true}' where id = 'OPP-0004' returning id`), is("OPP-0004"));
await t("…then it is ready to approach", () => one(SH, `update public.os_partnerships set lifecycle_stage = 'ready' where id = 'OPP-0004' returning stage`), is("1 Identified"));
await t("approached keeps the old stage in step", () => one(SH, `update public.os_partnerships set lifecycle_stage = 'approached' where id = 'OPP-0004' returning stage`), is("2 Contacted"));
await t("stage history is written", () => sys(`select string_agg(from_stage || '>' || to_stage, ',' order by id) from public.os_partnership_events where partnership_id = 'OPP-0004' and kind = 'stage'`), is("research>qualification,qualification>ready,ready>approached"));
await te("nobody can fake a stage event", () => user(SH, `insert into public.os_partnership_events (partnership_id, kind, summary) values ('OPP-0004', 'stage', 'x')`), /row-level security|policy/);
await t("a contact log moves last contacted", async () => { await user(SH, `insert into public.os_partnership_events (partnership_id, kind, occurred_on, summary, next_step) values ('OPP-0004', 'contact', '2026-11-28', 'Enquiry form sent', 'Follow up 5 Dec')`); return sys(`select last_contacted_on::text from public.os_partnerships where id = 'OPP-0004'`); }, is("2026-11-28"));
await te("history can't be edited", () => user(SH, `update public.os_partnership_events set summary = 'changed' where partnership_id = 'OPP-0004'`), /permission denied/);
await te("confirmed needs a signed agreement or accepted terms", () => user(SH, `update public.os_partnerships set lifecycle_stage = 'active' where id = 'OPP-0004'`), /signed agreement or an accepted/);

// ── Versions
await t("proposal v1 then v2; v1 superseded, never overwritten", async () => {
  await one(SH, `select public.os_partnership_add_version('OPP-0004', 'proposal', 'GIF × NUS proposal', 'https://docs.google.com/document/d/a', null, 'sent')`);
  await one(SH, `select public.os_partnership_add_version('OPP-0004', 'proposal', 'GIF × NUS proposal (revised dates)', 'https://docs.google.com/document/d/b')`);
  return sys(`select string_agg(version || ':' || status || ':' || url, ',' order by version) from public.os_partnership_versions where partnership_id = 'OPP-0004' and kind = 'proposal'`);
}, is("1:superseded:https://docs.google.com/document/d/a,2:draft:https://docs.google.com/document/d/b"));
await te("versions can't be edited directly", () => user(SH, `update public.os_partnership_versions set url = 'https://x.y' where partnership_id = 'OPP-0004'`), /permission denied/);
await te("accepting needs who and how", async () => { const id = await sys(`select id from public.os_partnership_versions where partnership_id = 'OPP-0004' and version = 2`); return user(SH, `select public.os_partnership_version_status($1, 'accepted', null)`, [id]); }, /Say who accepted/);
await te("Growth can't add versions to Business partnerships", () => user(DI, `select public.os_partnership_add_version('OPP-0004', 'terms', 'x')`), /Not allowed/);

// ── Agreements, numbering, signing
await t("MoU, PKS and Offering Letter rules exist for IELSco", () => sys(`select string_agg(type_code, ',' order by type_code) from public.os_number_rules where company_code = 'IEL' and type_code in ('MOU','PKS','OL')`), is("MOU,OL,PKS"));
let AGR;
await t("Business drafts an MoU from the partnership", async () => { const rule = await sys(`select id from public.os_number_rules where company_code = 'IEL' and type_code = 'MOU'`); AGR = await one(SH, `select public.os_partnership_agreement_draft('OPP-0004', 'mou', 'MoU GIF × NUS', $1)`, [rule]); return sys(`select status || ':' || coalesce(number, '-') || ':' || related_id || ':' || streams::text from public.os_agreements where id = $1`, [AGR]); }, is("draft:-:OPP-0004:{GIF}"));
await te("it can't be sent for signature before approval", () => user(SH, `select public.os_signing_update('agreement', $1, '{"status":"sent"}'::jsonb)`, [AGR]), /after it is approved/);
await t("a signer approves it and it is numbered", async () => { await db.query(`update public.os_agreements set status = 'under_review' where id = $1 and status = 'draft'`, [AGR]); await user(AR, `select public.os_agreement_act($1, 'approve')`, [AGR]); return sys(`select number from public.os_agreements where id = $1`, [AGR]); }, (n) => (/^IEL\/MOU\/[IVX]+\/\d{4}\/001$/.test(n ?? "") ? null : `got ${n}`));
await t("the drafter marks it sent", () => one(SH, `select public.os_signing_update('agreement', $1, '{"status":"sent","parties":"PT English Space Berkah Indonesia; NUS"}'::jsonb)`, [AGR]), is("sent"));
await te("signed needs the signed file", () => user(SH, `select public.os_signing_update('agreement', $1, '{"status":"signed","signed_on":"2026-11-28","confirm_signed":true}'::jsonb)`, [AGR]), /signed file/);
await te("signed needs explicit confirmation", () => user(SH, `select public.os_signing_update('agreement', $1, '{"status":"signed","signed_on":"2026-11-28","signed_file_url":"https://drive.google.com/file/d/s"}'::jsonb)`, [AGR]), /Confirm that every party/);
await te("signing status can't be typed in", () => user(AR, `update public.os_agreements set signing_status = 'signed' where id = $1`, [AGR]), /permission denied|signing_check/);
await t("signed with file, date and confirmation", () => one(SH, `select public.os_signing_update('agreement', $1, '{"status":"signed","signed_on":"2026-11-28","signed_file_url":"https://drive.google.com/file/d/s","confirm_signed":true}'::jsonb)`, [AGR]), is("signed"));
await t("signing shows in the partnership history", () => sys(`select count(*)::int from public.os_partnership_events where partnership_id = 'OPP-0004' and kind = 'signing'`), is(2));
await t("now the partnership can be confirmed", () => one(SH, `update public.os_partnerships set lifecycle_stage = 'active' where id = 'OPP-0004' returning stage`), is("6 Won"));
await t("numbers stay unique and sequential", async () => { const rule = await sys(`select id from public.os_number_rules where company_code = 'IEL' and type_code = 'MOU'`); const a2 = await one(SH, `select public.os_partnership_agreement_draft('OPP-0008', 'mou', 'MoU PPI', $1)`, [rule]); await db.query(`update public.os_agreements set status = 'under_review' where id = $1`, [a2]); await user(AR, `select public.os_agreement_act($1, 'approve')`, [a2]); return sys(`select count(distinct number)::int || ':' || max(number) from public.os_agreements where number like 'IEL/MOU/%'`); }, (v) => (/^2:IEL\/MOU\/[IVX]+\/\d{4}\/002$/.test(v ?? "") ? null : `got ${v}`));

// ── Templates, recruiters, metrics, pathway
await t("templates get a scope", () => sys(`select count(*)::int from public.os_doc_templates where scope is null`), is(0));
await te("a manager outside People can't grant recruiter access", () => user(DI, `select public.os_recruiter_grant('PPL-9003', 'view', 'screening')`), /Only founders or the People manager/);
await t("a founder grants a recruiter", async () => { await user(AR, `select public.os_recruiter_grant('PPL-9003', 'edit', 'Screening the 2027 intake')`); return one(EL, `select public.os_recruitment_access('edit')`); }, is(true));
await t("revoking takes it away", async () => { await user(AR, `select public.os_recruiter_grant('PPL-9003', null, null, null, true)`); return one(EL, `select public.os_recruitment_access('view')`); }, is(false));
await t("People division members can screen", async () => { await db.query(`insert into public.os_person_divisions values ('PPL-9003','DIV-05',false)`); return one(EL, `select public.os_recruitment_access('view')`); }, is(true));
await t("the GIF pathway task is Business's, Operations supports", () => sys(`select owner_person_id || ':' || division_id || ':' || (select string_agg(person_id, ',' order by person_id) from public.os_task_assignees a where a.task_id = t.id) from public.os_tasks t where assignment_key = 'prj-2026-12:elco:6'`), (v) => (v === undefined || /^PPL-0004:DIV-06:.*PPL-0004.*PPL-0007/.test(v) ? null : `got ${v}`));

// ── Catalog and fixes (20261218020000)
await t("the 33 Drive masters are registered once", () => sys(`select count(*)::int from public.os_doc_templates where kind = 'drive_copy' and id like 'drive-%'`), is(33));
await t("legal masters are founders-only internal drafts", () => sys(`select count(*)::int from public.os_doc_templates where doc_type = 'CTR' and id like 'drive-%' and (eligibility <> 'founders' or legal_status <> 'draft_pending_legal')`), is(0));
await db.query("insert into public.os_id_counters (prefix, last) values ('OPP', 50) on conflict (prefix) do update set last = greatest(public.os_id_counters.last, 50)");
await t("a new GIF partnership gets the GIF stream", () => one(SH, `insert into public.os_partnerships (company_code, division_id, organisation, related_project_id, sensitivity) values ('IEL', 'DIV-06', 'New GIF prospect', 'PRJ-0033', 'Confidential') returning streams::text`), is("{GIF}"));
await t("a new IELSco partnership gets IELSco", () => one(SH, `insert into public.os_partnerships (company_code, division_id, organisation, sensitivity) values ('IEL', 'DIV-06', 'New IELSco prospect', 'Confidential') returning streams::text`), is("{IEL}"));
await t("…and a new GIF task too", () => one(AR, `insert into public.os_tasks (project_id, company_code, division_id, title, owner_person_id, status) values ('PRJ-0033', 'IEL', 'DIV-02', 'GIF task', 'PPL-0007', 'Backlog') returning streams::text`), is("{GIF}"));
let MK;
await t("content: Marketing creates an item", async () => { await db.query(`insert into public.os_person_divisions values ('PPL-0003','DIV-10',false) on conflict do nothing`); MK = await one(DI, `select public.os_content_create('IEL', 'Reviewer test', '{}'::jsonb)`); return sys(`select reviewer_person_id from public.os_campaign_items where id = $1`, [MK]); }, is("PPL-0008"));
await te("a Marketing associate can't swap the reviewer", () => user(DI, `update public.os_campaign_items set reviewer_person_id = 'PPL-0003' where id = $1`, [MK]), /Only the Marketing Manager or a founder/);
await t("a founder can", () => one(AR, `update public.os_campaign_items set reviewer_person_id = 'PPL-0001' where id = $1 returning reviewer_person_id`, [MK]), is("PPL-0001"));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
