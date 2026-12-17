// Company OS division workflows (20270110000000 + 20270110010000): role-based access, change history and revert,
// the confidential people database, apprentice restrictions, content performance, speakers, stories and IELS Circle.
// Runs against a real PostgreSQL database that already has every Company OS migration applied (plus the Supabase
// auth stand-in used by the other tests). Not part of `npm test`:
//   PGURL=postgres://postgres@localhost:5433/ostest node tests/db/company-os-division-workflows.pg.mjs
import pg from "pg";

const client = new pg.Client({ connectionString: process.env.PGURL });
await client.connect();
let pass = 0, fail = 0;
const ok = (n) => { pass++; console.log("PASS", n); };
const bad = (n, w) => { fail++; console.log("FAIL", n, "->", w); };

const U = {
  founder: "00000000-0000-0000-0000-00000000000f", growthMgr: "00000000-0000-0000-0000-0000000000a1", peopleMgr: "00000000-0000-0000-0000-0000000000a2",
  creative: "00000000-0000-0000-0000-0000000000a3", ops: "00000000-0000-0000-0000-0000000000a4", apprentice: "00000000-0000-0000-0000-0000000000a5",
};
const P = { founder: "PPL-9001", growthMgr: "PPL-9002", peopleMgr: "PPL-9003", creative: "PPL-9004", ops: "PPL-9005", apprentice: "PPL-9006" };
const SESS = Object.fromEntries(Object.entries(U).map(([k, id]) => [k, id.replace(/^00000000/, "5e55a000")]));

await client.query(`
  insert into auth.users (id, email) values ${Object.entries(U).map(([k, id]) => `('${id}', '${k}@example.test')`).join(", ")};
  insert into auth.identities (user_id, provider, identity_data) values ${Object.entries(U).map(([k, id]) => `('${id}', 'google', '{"email": "${k}@example.test", "email_verified": true}')`).join(", ")};
  insert into auth.sessions (id, user_id) values ${Object.entries(U).map(([k, id]) => `('${SESS[k]}', '${id}')`).join(", ")};
  insert into public.os_people (id, user_id, full_name, org_role, status, google_account) values
    ('${P.founder}', '${U.founder}', 'Test Founder', 'founder', 'active', 'founder@example.test'),
    ('${P.growthMgr}', '${U.growthMgr}', 'Test Growth Manager', 'manager', 'active', 'growthmgr@example.test'),
    ('${P.peopleMgr}', '${U.peopleMgr}', 'Test People Manager', 'manager', 'active', 'peoplemgr@example.test'),
    ('${P.creative}', '${U.creative}', 'Test Creative Associate', 'member', 'active', 'creative@example.test'),
    ('${P.ops}', '${U.ops}', 'Test Ops Associate', 'member', 'active', 'ops@example.test'),
    ('${P.apprentice}', '${U.apprentice}', 'Test Apprentice', 'apprentice', 'onboarding', 'apprentice@example.test');
  insert into public.os_person_companies select id, c from public.os_people, unnest(array['HQ','IEL','ELC']) c where id like 'PPL-900%';
  insert into public.os_person_divisions (person_id, division_id, is_manager) values
    ('${P.growthMgr}', 'DIV-03', true), ('${P.peopleMgr}', 'DIV-05', true), ('${P.creative}', 'DIV-04', false), ('${P.ops}', 'DIV-02', false);
  insert into public.os_partnerships (id, company_code, division_id, organisation, sensitivity, lifecycle_stage) values
    ('OPP-9001', 'IEL', 'DIV-06', 'Confidential Partner U', 'Confidential', 'research'),
    ('OPP-9002', 'IEL', 'DIV-06', 'Restricted Partner', 'Restricted', 'research');
`);

const nowS = () => Math.floor(Date.now() / 1000);
async function as(who, q, params = []) {
  await client.query("begin");
  try {
    if (who) {
      await client.query("set local role authenticated");
      await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({
        sub: U[who], role: "authenticated", session_id: SESS[who], aal: who === "founder" ? "aal2" : "aal1", amr: [{ method: "oauth", timestamp: nowS() - 60 }] })]);
    }
    const r = await client.query(q, params);
    await client.query("commit");
    return { rows: r.rows, count: r.rowCount };
  } catch (e) { await client.query("rollback"); return { error: e.message }; }
}
const expectRows = async (name, who, q, n, params) => { const r = await as(who, q, params); r.error ? bad(name, r.error) : (r.rows.length === n ? ok(name) : bad(name, `${r.rows.length} rows, expected ${n}`)); return r; };
const expectError = async (name, who, q, re, params) => { const r = await as(who, q, params); r.error && (!re || re.test(r.error)) ? ok(name) : bad(name, r.error ?? "no error"); };
const expectOk = async (name, who, q, params) => { const r = await as(who, q, params); r.error ? bad(name, r.error) : ok(name); return r; };

// ── Manager organisation-wide access ──
await expectRows("growth manager sees a Confidential Business partnership", "growthMgr", "select id from os_partnerships where id = 'OPP-9001'", 1);
await expectRows("growth manager does not see a Restricted partnership", "growthMgr", "select id from os_partnerships where id = 'OPP-9002'", 0);
await expectOk("growth manager edits a Business partnership", "growthMgr", "update os_partnerships set next_action = 'Call on Monday' where id = 'OPP-9001'");
const wa = await as("growthMgr", "select os_workspace_access('DIV-06','edit') b, os_workspace_access('DIV-08','view') f, os_workspace_access('DIV-09','view') l");
wa.rows?.[0]?.b === true && wa.rows[0].f === false && wa.rows[0].l === false ? ok("manager: open divisions yes, Finance/Legal no") : bad("manager workspace access", JSON.stringify(wa));
await expectRows("creative associate does not see Business confidential records", "creative", "select id from os_partnerships where id = 'OPP-9001'", 0);
await expectRows("apprentice sees no partnerships", "apprentice", "select id from os_partnerships", 0);

// ── Change history and revert ──
const hist = await as("growthMgr", "select id, before, after from os_change_log where table_name = 'os_partnerships' and row_id = 'OPP-9001' and op = 'update' order by id desc limit 1");
hist.rows?.length === 1 && hist.rows[0].after.next_action === "Call on Monday" ? ok("change log records before/after") : bad("change log", JSON.stringify(hist));
const cid = hist.rows?.[0]?.id;
await expectError("associate cannot revert", "creative", `select os_revert_change(${cid}, 'mistake')`, /founders and managers/);
await expectOk("manager reverts the change", "growthMgr", `select os_revert_change(${cid}, 'Wrong record')`);
const after = await as(null, "select next_action from os_partnerships where id = 'OPP-9001'");
after.rows[0].next_action === null ? ok("revert restored the previous value") : bad("revert value", JSON.stringify(after.rows));
await expectError("second revert refused", "growthMgr", `select os_revert_change(${cid}, 'again')`, /Already reverted/);
await expectRows("associate sees no one else's change history", "creative", "select id from os_change_log where table_name = 'os_partnerships'", 0);
await expectError("partnerships cannot be hard-deleted", "growthMgr", "delete from os_partnerships where id = 'OPP-9001'", /permission denied/);

// ── Targets ──
await expectOk("manager sets a follower growth target", "growthMgr", "insert into os_targets (key, scope, value, unit) values ('follower_growth_monthly', 'instagram', 300, 'followers / month')");
await expectError("associate cannot set targets", "creative", "insert into os_targets (key, scope, value) values ('content_min_likes', 'instagram', 1)");
await expectOk("manager deletes the target by mistake", "growthMgr", "delete from os_targets where key = 'follower_growth_monthly'");
const del = await as("growthMgr", "select id from os_change_log where table_name = 'os_targets' and op = 'delete' order by id desc limit 1");
await expectOk("manager restores the deleted target", "growthMgr", `select os_revert_change(${del.rows?.[0]?.id}, 'Deleted by mistake')`);
await expectRows("deleted target is back", null, "select id from os_targets where key = 'follower_growth_monthly' and value = 300", 1);
const tgt = await as("creative", "select os_target('content_min_likes', 'instagram') v");
Number(tgt.rows?.[0]?.v) === 50 ? ok("min likes target falls back to 'all' = 50") : bad("target fallback", JSON.stringify(tgt));

// ── Confidential people database ──
const sealed = "v1.aaaa.bbbb.cccc";
await expectOk("apprentice submits their own record", "apprentice", "select os_people_private_submit($1::jsonb)", [JSON.stringify({ consent: true, legal_name: "Test Apprentice Legal", university: "Universitas Test", phone_sealed: sealed })]);
await expectError("submission without consent is refused", "creative", "select os_people_private_submit($1::jsonb)", /Consent/, [JSON.stringify({ consent: false, legal_name: "X Y", phone_sealed: sealed })]);
await expectRows("apprentice cannot read the database (even their own row)", "apprentice", "select * from os_people_private", 0);
await expectRows("associate cannot read the database", "creative", "select * from os_people_private", 0);
await expectRows("growth manager (not People) cannot read the database", "growthMgr", "select * from os_people_private", 0);
await expectRows("People manager reads the database", "peopleMgr", "select person_id from os_people_private", 1);
await expectRows("founder reads the database", "founder", "select person_id from os_people_private", 1);
await expectError("apprentice cannot insert another person's row directly", "apprentice", `insert into os_people_private (person_id, legal_name) values ('${P.creative}', 'Hack')`);
await expectRows("apprentice update of the table touches nothing", "apprentice", "update os_people_private set admin_notes = 'x' returning person_id", 0);
await expectOk("People manager edits admin fields", "peopleMgr", `update os_people_private set contract_sent_on = '2026-12-18' where person_id = '${P.apprentice}'`);
await expectError("growth manager cannot log a confidential view", "growthMgr", `select os_people_private_log('${P.apprentice}', 'view')`);
await expectOk("People manager view is logged", "peopleMgr", `select os_people_private_log('${P.apprentice}', 'view')`);
await expectRows("only founders read the access log", "peopleMgr", "select * from os_people_private_access", 0);
const pk = await as("founder", "select changed_cols, before, after, keys_only from os_change_log where table_name = 'os_people_private' order by id desc limit 1");
pk.rows?.[0]?.keys_only && pk.rows[0].before === null && pk.rows[0].after === null ? ok("people database history keeps column names only") : bad("keys only", JSON.stringify(pk.rows));
const st = await as("apprentice", "select os_people_private_my_status() s");
st.rows?.[0]?.s?.submitted_at ? ok("apprentice gets a submission confirmation") : bad("my status", JSON.stringify(st));

// ── Apprentice: view-only, no task creation ──
await expectError("apprentice cannot create a task", "apprentice", "insert into os_tasks (id, company_code, title, division_id) values ('TSK-99001', 'IEL', 'x', 'DIV-03')");
await expectError("apprentice cannot create a content pillar", "apprentice", "insert into os_content_pillars (company_code, division_id, brand, code, name) values ('IEL', 'DIV-10', 'IELS', 'X', 'x')");
await expectError("apprentice cannot set targets", "apprentice", "insert into os_targets (key, value) values ('content_min_likes', 1)");

// ── Content: 7-day performance lifecycle ──
await client.query(`insert into os_campaign_items (id, company_code, division_id, title, status, workflow_stage, growth_person_id, sensitivity)
  values ('MKT-9901', 'IEL', 'DIV-10', 'Test post', 'Ready to publish', 'final_approved', '${P.growthMgr}', 'Internal')`);
await client.query("select set_config('os.content_flow', '1', false)");
await client.query("update os_campaign_items set workflow_stage = 'published', status = 'Published', actual_publish_date = '2026-12-18' where id = 'MKT-9901'").catch((e) => bad("publish fixture", e.message));
const perf = await as(null, "select status, due_on::text from os_content_performance where item_id = 'MKT-9901'");
perf.rows?.[0]?.status === "awaiting_report" && perf.rows[0].due_on === "2026-12-25" ? ok("publishing opens a report due in 7 days") : bad("perf open", JSON.stringify(perf));
await expectOk("growth manager records the 7-day result", "growthMgr", "insert into os_content_results (item_id, measured_on, likes, reach, platform, source, is_seven_day) values ('MKT-9901', '2026-12-25', 31, 900, 'instagram', 'platform_insights', true)");
const perf2 = await as(null, "select status, below_target, target_likes from os_content_performance where item_id = 'MKT-9901'");
perf2.rows?.[0]?.status === "report_submitted" && perf2.rows[0].below_target === true ? ok("31 likes vs 50 target is flagged below target") : bad("perf submit", JSON.stringify(perf2));
await expectError("associate cannot review the report", "creative", "select os_content_perf_action('MKT-9901', 'review', 'ok')", /manager or founder/);
await expectOk("manager reviews", "growthMgr", "select os_content_perf_action('MKT-9901', 'review', 'Carousel underperformed vs reels')");
await expectOk("growth shares insights", "growthMgr", "select os_content_perf_action('MKT-9901', 'share', 'Reels outperform carousels for this pillar; test hook length next month')");
const ms = await as("growthMgr", "select os_content_month_summary('2026-12-01') s");
ms.rows?.[0]?.s?.published === 1 && ms.rows[0].s.below_target === 1 && ms.rows[0].s.min_likes_target === 50 ? ok("monthly summary counts published and below-target") : bad("month summary", JSON.stringify(ms));

// ── Experiments ──
await expectError("an A/B test without both groups is refused", "growthMgr", "insert into os_growth_experiments (company_code, division_id, title, method, status, sensitivity) values ('IEL', 'DIV-03', 'Hook test', 'ab_test', 'Running', 'Internal')", /both groups/);
await expectError("a winner without a valid comparison is refused", "growthMgr", "insert into os_growth_experiments (company_code, division_id, title, method, status, control_item_ids, test_item_ids, sensitivity) values ('IEL', 'DIV-03', 'Hook test', 'ab_test', 'Won', '{MKT-1}', '{MKT-2}', 'Internal')", /valid/);

// ── Speakers ──
await expectOk("ops associate adds a speaker", "ops", "insert into os_speakers (id, full_name, organization) values ('SPK-9001', 'Nyiur Test', 'Org A')");
await expectError("duplicate speaker refused", "ops", "insert into os_speakers (id, full_name, organization) values ('SPK-9002', '  nyiur   test ', 'Org A')", /already in the tracker/);
await expectRows("creative associate cannot see speaker contacts", "creative", "select id from os_speakers", 0);
await expectRows("people manager sees speakers", "peopleMgr", "select id from os_speakers", 1);
await expectOk("ops adds an approach", "ops", `insert into os_speaker_approaches (id, speaker_id, programme, pic_person_id) values ('SPA-9001', 'SPK-9001', 'IELS Insight Series', '${P.ops}')`);
await expectOk("ops moves it to approached", "ops", "update os_speaker_approaches set stage = 'approached' where id = 'SPA-9001'");
await expectRows("stage history recorded", null, "select id from os_workflow_events where entity_type = 'speaker_approach' and entity_id = 'SPA-9001'", 2);

// ── Member stories: consent before publication ──
await client.query("insert into member_stories (id, title, status, kind) values ('00000000-0000-0000-0000-00000000c001', 'A story', 'draft', 'story')");
await expectError("publishing without consent is refused", "peopleMgr", "update member_stories set status = 'published' where id = '00000000-0000-0000-0000-00000000c001'", /consent/);
await expectOk("record consent", "peopleMgr", "update member_stories set consent_status = 'granted' where id = '00000000-0000-0000-0000-00000000c001'");
await expectOk("publish after consent", "peopleMgr", "update member_stories set status = 'published' where id = '00000000-0000-0000-0000-00000000c001'");
await expectRows("associate (not People) cannot edit stories", "creative", "update member_stories set title = 'x' returning id", 0);

// ── IELS Circle: seeded sessions; concurrent edits don't overwrite ──
await expectRows("12 sessions seeded from the concept", "ops", "select id from os_circle_sessions where cohort_id = 'CIR-0001'", 12);
await expectOk("operations updates a session", "ops", "update os_circle_sessions set facilitator = 'Ops pick' where cohort_id = 'CIR-0001' and session_no = 1 and version = 1");
await expectError("a stale edit from People is refused", "peopleMgr", "update os_circle_sessions set facilitator = 'People pick', version = 1 where cohort_id = 'CIR-0001' and session_no = 1", /Someone else updated/);
await expectRows("creative associate cannot edit circle sessions", "creative", "update os_circle_sessions set facilitator = 'x' where session_no = 2 returning id", 0);

// ── Pillars: archived, never deleted when used ──
const pil = await client.query("insert into os_content_pillars (company_code, division_id, brand, code, name, sensitivity) values ('IEL', 'DIV-10', 'IELSco', 'INS', '#IELSInsight', 'Internal') returning id");
const pid = pil.rows[0].id;
await client.query(`update os_campaign_items set pillar_id = ${pid} where id = 'MKT-9901'`);
await expectError("a used pillar cannot be deleted", "growthMgr", `delete from os_content_pillars where id = ${pid}`, /Archive/);
await expectOk("renaming creates a new version", "growthMgr", `update os_content_pillars set name = '#IELSInsight v2' where id = ${pid}`);
await expectRows("old version kept", null, `select version from os_content_pillar_versions where pillar_id = ${pid}`, 1);

// ── Apprentice invitation needs the undertaking ──
await client.query(`
  insert into public.career_applications (id, full_name, email) values ('00000000-0000-0000-0000-0000000aa001', 'Invited Person', 'invitee@example.test');
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000b1', 'invitee@example.test');
  insert into auth.identities (user_id, provider, identity_data) values ('00000000-0000-0000-0000-0000000000b1', 'google', '{"email": "invitee@example.test", "email_verified": true}');
  insert into auth.sessions (id, user_id) values ('5e55a000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b1');
  insert into public.os_people (id, full_name, org_role, status, google_account) values ('PPL-9010', 'Invited Person', 'apprentice', 'invited', 'invitee@example.test');
  insert into public.os_person_companies values ('PPL-9010', 'IEL');
  insert into public.os_apprenticeships (person_id, division_id, role_title, manager_person_id) values ('PPL-9010', 'DIV-03', 'Social Media', '${P.growthMgr}');`);
U.invitee = "00000000-0000-0000-0000-0000000000b1"; SESS.invitee = "5e55a000-0000-0000-0000-0000000000b1";
await expectError("accepting without the undertaking is refused", "invitee", "select os_apprenticeship_accept()", /confidentiality/);
await expectOk("invitee accepts the confidentiality undertaking", "invitee", "select os_policy_accept('confidentiality', 'test')");
await expectOk("invitee accepts acceptable use", "invitee", "select os_policy_accept('acceptable_use', 'test')");
await expectOk("invitee accepts the invitation", "invitee", "select os_apprenticeship_accept()");
const inv = await as(null, "select p.status, a.status a from os_people p join os_apprenticeships a on a.person_id = p.id where p.id = 'PPL-9010'");
inv.rows?.[0]?.status === "onboarding" && inv.rows[0].a === "active" ? ok("acceptance opens view-only apprentice access") : bad("accept", JSON.stringify(inv.rows));
const appr = await as(null, "select id from os_apprenticeships where person_id = 'PPL-9010'");
await expectError("upgrade needs all five confirmations", "growthMgr", "select os_apprenticeship_upgrade($1, '{\"onboarding_completed\": true}'::jsonb, 'Ready to take on content work')", /Confirm/, [appr.rows[0].id]);
await expectError("an associate cannot upgrade apprentices", "creative", "select os_apprenticeship_upgrade($1, '{}'::jsonb, 'x')", /Only/, [appr.rows[0].id]);
await expectOk("division manager upgrades with every confirmation", "growthMgr", `select os_apprenticeship_upgrade($1, '{"onboarding_completed": true, "policies_understood": true, "division_assigned": true, "involved_in_work": true, "ready_for_permissions": true}'::jsonb, 'Completed onboarding and two content tasks')`, [appr.rows[0].id]);
await expectRows("upgraded to member in the division", null, "select 1 from os_people p join os_person_divisions d on d.person_id = p.id where p.id = 'PPL-9010' and p.org_role = 'member' and d.division_id = 'DIV-03'", 1);

console.log(`\n${pass} passed, ${fail} failed`);
await client.end();
process.exit(fail ? 1 : 0);
