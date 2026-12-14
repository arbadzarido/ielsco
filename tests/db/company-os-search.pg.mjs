// Company OS search (20270106000000) on real Postgres: search never shows a record its caller can't open.
// Needs a database with every migration applied (pg_trgm available). Everything runs in one transaction that is rolled
// back, so it leaves no data behind.
//   DATABASE_URL=postgres://postgres@127.0.0.1:5432/os_test node tests/db/company-os-search.pg.mjs
import pg from "pg";

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
let pass = 0, fail = 0;
const ok = (n) => { pass++; console.log("PASS", n); };
const bad = (n, w) => { fail++; console.log("FAIL", n, "->", w); };
const check = (n, cond, w = "") => (cond ? ok(n) : bad(n, w));

const uid = (n) => `00000000-5ea2-4c00-8000-0000000000${String(n).padStart(2, "0")}`;
const U = { founder: uid(1), cofounder: uid(2), manager: uid(3), associate: uid(4), apprentice: uid(5), elco: uid(6), restricted: uid(7), offboarded: uid(8), bizmanager: uid(9) };
const SESS = Object.fromEntries(Object.entries(U).map(([k, id]) => [k, id.replace("5ea2", "5e55")]));
const P = { founder: "PPL-9801", cofounder: "PPL-9802", manager: "PPL-9803", associate: "PPL-9804", apprentice: "PPL-9805", elco: "PPL-9806", offboarded: "PPL-9808", bizmanager: "PPL-9809" };

await db.query("begin");
await db.query("set local statement_timeout = '60s'");
const ins = Object.entries(U).map(([k, id]) => `('${id}', '${k}@search.test', now())`).join(",");
await db.query(`insert into auth.users (id, email, email_confirmed_at) values ${ins}`);
// Works on the minimal local auth schema and on Supabase's (which also wants provider_id, factor_type, ...).
const authCols = async (t) => new Set((await db.query("select column_name from information_schema.columns where table_schema = 'auth' and table_name = $1", [t])).rows.map((r) => r.column_name));
const idCols = await authCols("identities");
await db.query(`insert into auth.identities (user_id, provider, identity_data${idCols.has("provider_id") ? ", provider_id" : ""})
  select u.id, 'google', jsonb_build_object('email', u.email, 'email_verified', true, 'sub', u.id::text)${idCols.has("provider_id") ? ", u.id::text" : ""}
    from auth.users u where u.email like '%@search.test'`);
await db.query(`insert into auth.sessions (id, user_id) values ${Object.entries(U).map(([k, id]) => `('${SESS[k]}', '${id}')`).join(",")}`);

// People: two founders (founder + co-founder), the Growth manager, a Growth associate, a Growth apprentice, an
// Elco-only associate, a Business manager, someone offboarded, and a signed-in Google account with no OS record.
await db.query(`
  insert into public.os_people (id, user_id, full_name, short_name, org_role, status, google_account) values
    ('${P.founder}', '${U.founder}', 'Sora Founder', 'Sora', 'founder', 'active', 'founder@search.test'),
    ('${P.cofounder}', '${U.cofounder}', 'Kirana Cofounder', 'Kirana', 'founder', 'active', 'cofounder@search.test'),
    ('${P.manager}', '${U.manager}', 'Mahesa Manager', 'Mahesa', 'manager', 'active', 'manager@search.test'),
    ('${P.associate}', '${U.associate}', 'Renata Associate', 'Renata', 'member', 'active', 'associate@search.test'),
    ('${P.apprentice}', '${U.apprentice}', 'Ayu Apprentice', 'Ayu', 'apprentice', 'active', 'apprentice@search.test'),
    ('${P.elco}', '${U.elco}', 'Elang Elco', 'Elang', 'member', 'active', 'elco@search.test'),
    ('${P.offboarded}', '${U.offboarded}', 'Oki Offboarded', 'Oki', 'member', 'offboarded', 'offboarded@search.test'),
    ('${P.bizmanager}', '${U.bizmanager}', 'Bayu Business', 'Bayu', 'manager', 'active', 'bizmanager@search.test');
  insert into public.os_person_companies values
    ('${P.founder}','HQ'),('${P.founder}','IEL'),('${P.founder}','ELC'),('${P.cofounder}','HQ'),('${P.cofounder}','IEL'),('${P.cofounder}','ELC'),
    ('${P.manager}','HQ'),('${P.manager}','IEL'),('${P.associate}','HQ'),('${P.associate}','IEL'),('${P.apprentice}','IEL'),
    ('${P.elco}','ELC'),('${P.offboarded}','IEL'),('${P.bizmanager}','HQ'),('${P.bizmanager}','IEL');
  insert into public.os_person_divisions values
    ('${P.manager}','DIV-03',true),('${P.associate}','DIV-03',false),('${P.apprentice}','DIV-03',false),('${P.elco}','DIV-03',false),
    ('${P.offboarded}','DIV-03',false),('${P.bizmanager}','DIV-06',true);`);
// Founders have passed MFA in this session (aal2), like production.
const mfaCols = await authCols("mfa_factors");
await db.query(`insert into auth.mfa_factors (user_id, status${mfaCols.has("factor_type") ? ", factor_type, friendly_name, created_at, updated_at" : ""})
  select id, 'verified'${mfaCols.has("factor_type") ? ", 'totp', 'totp ' || id, now(), now()" : ""} from auth.users where id in ('${U.founder}', '${U.cofounder}')`);

// Records with a distinctive word ("zephyrine") so the search is about these, plus sensitive ones.
await db.query(`
  insert into public.os_projects (id, company_code, division_id, name, description, owner_person_id, status, sensitivity) values
    ('PRJ-9801', 'IEL', 'DIV-03', 'Zephyrine school outreach', 'Growth outreach to schools in Malang', '${P.manager}', 'Active', 'Internal'),
    ('PRJ-9802', 'ELC', 'DIV-03', 'Zephyrine Elco investor round', 'Investor proposal and loan terms', '${P.founder}', 'Active', 'Restricted'),
    ('PRJ-9803', 'IEL', 'DIV-06', 'Zephyrine Bangladesh partnership', 'GIF Bangladesh delegates pipeline', '${P.bizmanager}', 'Active', 'Confidential');
  insert into public.os_tasks (id, company_code, division_id, project_id, title, description, owner_person_id, status, priority, due_date, kind, sensitivity) values
    ('TSK-9801', 'IEL', 'DIV-03', 'PRJ-9801', 'Zephyrine school list', 'Collect the school list for Malang', '${P.associate}', 'In Progress', 'P2 High', current_date - 3, 'task', 'Internal'),
    ('TSK-9802', 'IEL', 'DIV-03', 'PRJ-9801', 'Zephyrine poster brief', 'Poster for the school visit', '${P.apprentice}', 'Ready', 'P3 Normal', current_date + 4, 'task', 'Internal'),
    ('TSK-9803', 'ELC', 'DIV-03', 'PRJ-9802', 'Zephyrine term sheet', 'Loan term sheet for the investor', '${P.founder}', 'In Progress', 'P1 Critical', current_date + 2, 'task', 'Restricted'),
    ('TSK-9804', 'IEL', 'DIV-06', 'PRJ-9803', 'Zephyrine delegate fees', 'Fee schedule for Bangladesh delegates', '${P.bizmanager}', 'Blocked', 'P2 High', current_date - 1, 'task', 'Confidential');
  insert into public.os_documents (id, title, company_code, division_id, doc_type, status, sensitivity, owner_person_id, drive_file_id, drive_mime_type, notes) values
    ('DOC-9801', 'Zephyrine outreach SOP', 'IEL', 'DIV-03', 'SOP', 'Approved', 'Internal', '${P.manager}', 'file-9801', 'application/pdf', 'How to run a school visit'),
    ('DOC-9802', 'Zephyrine investor financial model', 'ELC', null, 'FIN', 'Draft', 'Restricted', '${P.founder}', 'file-9802', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Loan and equity case'),
    ('DOC-9803', 'Zephyrine partner MoU', 'IEL', 'DIV-06', 'CTR', 'In Review', 'Confidential', '${P.bizmanager}', null, null, 'MoU with a Bangladesh university');
  insert into public.os_review_cycles (id, name, company_code, period_start, period_end, status) values ('RC-9801', 'Zephyrine Q4 review', 'IEL', '2026-10-01', '2026-12-31', 'Open');
  insert into public.os_reviews (id, cycle_id, person_id, reviewer_person_id, status, feedback) values
    ('REV-9801', 'RC-9801', '${P.associate}', '${P.manager}', 'Manager review', 'Zephyrine private evaluation text');`);
await db.query(`insert into public.career_applications (id, full_name, email, whatsapp, university, academic_year, division, instagram_url, linkedin_url, cv_path, role_id)
  values ('00000000-0000-4000-8000-00000000c001', 'Zephyrine Candidate', 'cand@search.test', '+6281234567890', 'Universitas Test', 2, 'growth',
          'https://www.instagram.com/zephcand/', 'https://linkedin.com/in/zephcand', 'cv/zeph.pdf', 'G1')`);
await db.query(`insert into public.os_recruitment_candidates (application_id, assigned_division_id) values ('00000000-0000-4000-8000-00000000c001', 'DIV-03') on conflict (application_id) do update set assigned_division_id = excluded.assigned_division_id`);
// Text inside a document (as the indexer stores it).
await db.query(`insert into public.os_search_doc_text (document_id, status, text, chars, mime_type) values
  ('DOC-9801', 'indexed', 'Step one: call the headmaster. Step two: bring the quasarite brochure to the school.', 80, 'application/pdf'),
  ('DOC-9802', 'indexed', 'Equity case: quasarite valuation and loan repayment schedule.', 60, 'application/pdf')`);
ok("fixtures and index triggers ran");

// ── Acting as someone ─────────────────────────────────────────────────────────────────────────────────────────────────
const claims = (who) => ({ sub: U[who], role: "authenticated", session_id: SESS[who], aal: ["founder", "cofounder"].includes(who) ? "aal2" : "aal1",
  amr: [{ method: "oauth", timestamp: Math.floor(Date.now() / 1000) - 60 }] });
async function as(who, sql, params = []) {
  await db.query("savepoint s");
  try {
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(who ? claims(who) : {})]);
    await db.query(`set local role ${who ? "authenticated" : "anon"}`);
    const r = await db.query(sql, params);
    await db.query("release savepoint s");
    await db.query("reset role");
    return r.rows;
  } catch (e) {
    await db.query("rollback to savepoint s");
    await db.query("reset role");
    throw e;
  }
}
const search = (who, q, tsq = null, types = null, limit = 100) =>
  as(who, "select * from public.os_search(p_q => $1, p_tsq => $2, p_types => $3, p_limit => $4)", [q, tsq, types, limit]);
const ids = (rows) => rows.map((r) => r.entity_id).sort();
const has = (rows, id) => rows.some((r) => r.entity_id === id);
const err = async (fn) => { try { await fn(); return null; } catch (e) { return e.message; } };

// ── Guards ────────────────────────────────────────────────────────────────────────────────────────────────────────────
check("the index table is not readable by signed-in users", /permission denied/.test(await err(() => as("founder", "select 1 from public.os_search_index limit 1")) ?? ""));
check("document text is not readable by signed-in users", /permission denied/.test(await err(() => as("founder", "select 1 from public.os_search_doc_text limit 1")) ?? ""));
check("the private matcher refuses direct calls", /only available through os_search|permission denied/.test(
  await err(() => as("associate", "select * from os_private.search_candidates('zephyrine', null, null, null, null, null, null, null, null, null, null, false, 'relevance', 10)")) ?? ""));
check("snippets refuse direct calls", /only available through os_search|permission denied/.test(
  await err(() => as("associate", "select * from os_private.search_snippet('project', 'PRJ-9802', 'zephyrine', null)")) ?? ""));
check("anonymous callers can't search", /permission denied|Sign in/.test(await err(() => as(null, "select * from public.os_search('zephyrine')")) ?? ""));
check("a signed-in account with no OS record gets nothing", (await search("restricted", "zephyrine", "zephyrine:*")).length === 0);
check("an offboarded person gets nothing", (await search("offboarded", "zephyrine", "zephyrine:*")).length === 0);

// ── Results ⊆ what the caller can read in the source tables, for every type ───────────────────────────────────────────
const SOURCES = {
  task: "select id from public.os_tasks where kind = 'task'", assignment: "select id from public.os_tasks where kind = 'assignment'",
  report: "select id from public.os_tasks where kind = 'report'", project: "select id from public.os_projects",
  document: "select id from public.os_documents", person: "select id from public.os_people", review: "select id from public.os_reviews",
  candidate: "select application_id::text as id from public.os_recruitment_candidates", milestone: "select id from public.os_timeline_items",
  partnership: "select id from public.os_partnerships", kpi: "select id from public.os_kpis", division: "select id from public.os_divisions",
  event: "select id from public.os_events", improvement: "select id from public.os_improvement_items",
};
const indexed = Object.fromEntries((await db.query("select entity_type, array_agg(entity_id) ids from public.os_search_index group by 1")).rows.map((r) => [r.entity_type, new Set(r.ids)]));
async function listAll(who, type) {
  const out = []; let offset = 0;
  for (;;) {
    const rows = await as(who, "select * from public.os_search(p_q => '', p_types => $1, p_sort => 'alpha', p_limit => 100, p_offset => $2)", [[type], offset]);
    out.push(...rows); offset += 100;
    if (rows.length < 100 || offset > 2000) return out;
  }
}
for (const who of ["founder", "cofounder", "manager", "associate", "apprentice", "elco", "bizmanager"]) {
  let leaks = [], missing = [];
  for (const [type, sql] of Object.entries(SOURCES)) {
    const visible = new Set((await as(who, sql)).map((r) => r.id).filter((id) => indexed[type]?.has(id)));
    const found = await listAll(who, type);
    for (const r of found) if (!visible.has(r.entity_id)) leaks.push(`${type}:${r.entity_id}`);
    const got = new Set(found.map((r) => r.entity_id));
    for (const id of visible) if (!got.has(id) && found.length < 400) missing.push(`${type}:${id}`);
  }
  check(`${who}: every result is a record they can open`, leaks.length === 0, leaks.slice(0, 8).join(", "));
  check(`${who}: everything they can open is findable`, missing.length === 0, missing.slice(0, 8).join(", "));
}

// ── Explicit expectations ─────────────────────────────────────────────────────────────────────────────────────────────
const z = (who) => search(who, "zephyrine", "zephyrine:*");
const f = await z("founder"), cf = await z("cofounder"), mg = await z("manager"), as_ = await z("associate"), ap = await z("apprentice"), el = await z("elco"), bz = await z("bizmanager");
check("founder finds everything, including restricted and the candidate", ["PRJ-9802", "DOC-9802", "TSK-9803", "REV-9801", "00000000-0000-4000-8000-00000000c001"].every((id) => has(f, id)), ids(f).join(","));
check("co-founder (second founder) sees what the founder sees", JSON.stringify(ids(cf)) === JSON.stringify(ids(f)), `${ids(cf)} vs ${ids(f)}`);
check("Growth manager finds their division's work but not the Elco investor round", has(mg, "PRJ-9801") && has(mg, "TSK-9801") && !has(mg, "PRJ-9802") && !has(mg, "DOC-9802"), ids(mg).join(","));
check("associate finds their own division's work", has(as_, "TSK-9801") && has(as_, "PRJ-9801") && has(as_, "DOC-9801"), ids(as_).join(","));
check("associate can't see the Elco investor project, term sheet or financial model", !has(as_, "PRJ-9802") && !has(as_, "TSK-9803") && !has(as_, "DOC-9802"));
check("associate can't see another division's confidential deal or MoU", !has(as_, "PRJ-9803") && !has(as_, "TSK-9804") && !has(as_, "DOC-9803"));
check("associate can't see recruitment candidates", !as_.some((r) => r.entity_type === "candidate"));
check("Elco-only member can't see IELSco records", !has(el, "PRJ-9801") && !has(el, "TSK-9801") && !has(el, "DOC-9801"), ids(el).join(","));
check("Elco-only member can't see the restricted Elco investor work either", !has(el, "PRJ-9802") && !has(el, "DOC-9802"));
check("apprentice can't see candidates or reviews", !ap.some((r) => ["candidate", "review"].includes(r.entity_type)), ids(ap).join(","));
check("Business manager sees their own division's confidential deal", has(bz, "PRJ-9803") && has(bz, "TSK-9804"), ids(bz).join(","));
check("Business manager can't see Growth's review of an associate", !has(bz, "REV-9801"));
const visibleToAssociate = (await as("associate", "select id from public.os_reviews where id = 'REV-9801'")).length === 1;
check("the private evaluation follows review access exactly", has(as_, "REV-9801") === visibleToAssociate);
check("totals count only visible records", as_.every((r) => Number(r.total) === as_.length) && Number(f[0].total) === f.length, `${as_[0]?.total} vs ${as_.length}`);

// Text inside documents: found and quoted only where the caller can open the document.
const qa = await search("associate", "quasarite", "quasarite:*"), qf = await search("founder", "quasarite", "quasarite:*");
check("document text is searchable", has(qa, "DOC-9801") && qa.find((r) => r.entity_id === "DOC-9801").matched === "document text");
check("the snippet is the real file text with the match marked", /«quasarite» brochure/.test(qa.find((r) => r.entity_id === "DOC-9801")?.snippet ?? ""), qa[0]?.snippet);
check("text inside a restricted file never reaches people who can't open it", !has(qa, "DOC-9802") && has(qf, "DOC-9802"));
check("content_indexed marks files whose text is searchable", qf.find((r) => r.entity_id === "DOC-9802")?.content_indexed === true
  && (await search("founder", "zephyrine partner mou", "zephyrine:* & partner:* & mou:*")).find((r) => r.entity_id === "DOC-9803")?.content_indexed === false);

// Ranking, IDs, fuzzy, filters.
const byId = await search("associate", "TSK-9801", null);
check("an ID finds exactly that record first", byId[0]?.entity_id === "TSK-9801" && byId[0].matched === "id");
check("an ID the caller can't open finds nothing", (await search("associate", "TSK-9803", null)).length === 0);
const sl = await search("associate", "zephyrine school list", "zephyrine:* & school:* & list:*");
check("exact title ranks first", sl[0]?.entity_id === "TSK-9801", ids(sl).join(","));
const fz = await search("associate", "zephyrne", null);
check("typos still find the record (fuzzy)", has(fz, "TSK-9801") || has(fz, "PRJ-9801"), ids(fz).join(","));
const od = await as("associate", "select * from public.os_search(p_q => '', p_overdue => true, p_types => array['task'], p_limit => 100)");
check("overdue filter: past-due open tasks only", has(od, "TSK-9801") && !has(od, "TSK-9802") && od.every((r) => r.due_date < new Date()));
const own = await as("associate", "select * from public.os_search(p_q => 'zephyrine', p_tsq => 'zephyrine:*', p_owner => $1, p_limit => 100)", [P.associate]);
check("owner filter", own.length > 0 && own.every((r) => r.owner_person_id === P.associate || r.entity_type === "person"), ids(own).join(","));
const pdf = await as("founder", "select * from public.os_search(p_q => 'zephyrine', p_tsq => 'zephyrine:*', p_file_types => array['pdf'], p_limit => 100)");
check("file type filter", ids(pdf).join() === "DOC-9801", ids(pdf).join(","));
const elc = await as("founder", "select * from public.os_search(p_q => 'zephyrine', p_tsq => 'zephyrine:*', p_company => 'ELC', p_limit => 100)");
check("workspace filter", elc.length > 0 && elc.every((r) => r.company_code === "ELC"), ids(elc).join(","));
const blk = await as("founder", "select * from public.os_search(p_q => 'zephyrine', p_tsq => 'zephyrine:*', p_state => 'blocked', p_limit => 100)");
check("status filter", ids(blk).join() === "TSK-9804", ids(blk).join(","));
const page1 = await as("founder", "select * from public.os_search(p_q => 'zephyrine', p_tsq => 'zephyrine:*', p_limit => 3)");
const page2 = await as("founder", "select * from public.os_search(p_q => 'zephyrine', p_tsq => 'zephyrine:*', p_limit => 3, p_offset => 3)");
check("pages don't overlap", page1.length === 3 && page2.length > 0 && !page2.some((r) => has(page1, r.entity_id)));

// Index stays current: rename, status change, delete.
await db.query("update public.os_tasks set title = 'Zephyrine school list (final)', status = 'Done' where id = 'TSK-9801'");
const after = (await search("associate", "TSK-9801", null))[0];
check("edits re-index immediately", after?.title === "Zephyrine school list (final)" && after.state === "closed");
await db.query("update public.os_people set full_name = 'Renata Wijaya' where id = $1", [P.associate]);
const renamed = await search("founder", "TSK-9801", null);
check("renaming a person updates their name on the results they own", renamed[0]?.owner_name === "Renata Wijaya");
await db.query("delete from public.os_tasks where id = 'TSK-9802'");
check("deleted records leave the index", (await db.query("select 1 from public.os_search_index where entity_id = 'TSK-9802'")).rowCount === 0);

// Related records go through the caller's own access.
const relA = await as("associate", "select * from public.os_search_related('project', 'PRJ-9801')");
check("related: project shows its tasks and documents", relA.some((r) => r.entity_id === "TSK-9801"), JSON.stringify(relA.map((r) => r.entity_id)));
check("related: nothing from a project the caller can't open", (await as("associate", "select * from public.os_search_related('project', 'PRJ-9802')")).length === 0);

// Analytics: written for the caller, readable by founders only, no records created.
await as("associate", "select public.os_search_log('Zephyrine  School', array['tasks'], 2, 41)");
check("analytics stores the normalised query", (await db.query("select query from public.os_search_events where person_id = $1", [P.associate])).rows[0]?.query === "zephyrine school");
check("associates can't read analytics", (await as("associate", "select * from public.os_search_events")).length === 0
  && /Founders only/.test(await err(() => as("associate", "select public.os_search_insights(30)")) ?? ""));
const ins30 = (await as("founder", "select public.os_search_insights(30) j"))[0].j;
check("founders can read analytics", ins30.searches >= 1 && ins30.index.task >= 1, JSON.stringify(ins30).slice(0, 200));
check("aliases: staff read, only founders write", (await as("associate", "select count(*)::int n from public.os_search_aliases"))[0].n > 0
  && (await err(() => as("associate", "insert into public.os_search_aliases (term, expands_to) values ('zz', array['x'])"))) !== null
  && (await err(() => as("founder", "insert into public.os_search_aliases (term, expands_to) values ('zz', array['x'])"))) === null);
check("rebuild is founders only", /Only founders|permission denied/.test(await err(() => as("associate", "select public.os_search_reindex()")) ?? "")
  && (await as("founder", "select public.os_search_reindex() n"))[0].n > 0);

// ── Speed on a large index (20,000 extra rows) ────────────────────────────────────────────────────────────────────────
await db.query(`insert into public.os_search_index (entity_type, entity_id, title, body, company_code, division_id, status, state, updated_at, url,
    norm_title, norm_all, norm_key, tsv)
  select 'task', 'TSK-' || (500000 + g), t, b, 'IEL', 'DIV-03', 'In Progress', 'open', now() - (g || ' minutes')::interval, '/os/tasks',
         os_private.search_norm(t), os_private.search_norm(t || ' ' || b), os_private.search_norm(t), to_tsvector('simple', os_private.search_norm(t || ' ' || b))
    from (select g, 'Synthetic ' || (array['outreach','report','poster','budget','school','partner','event','survey'])[1 + g % 8] || ' item ' || g t,
                 'Body text for item ' || g || ' with words about ' || (array['malang','jakarta','surabaya','bandung'])[1 + g % 4] b
            from generate_series(1, 20000) g) s`);
await db.query("analyze public.os_search_index");
const timings = {};
for (const [label, q, tsq] of [["word", "school outreach", "school:* & outreach:*"], ["rare", "zephyrine", "zephyrine:*"], ["id", "TSK-9801", null], ["typo", "zephyrne", null], ["browse", "", null]]) {
  const t = [];
  for (let i = 0; i < 5; i++) { const s = performance.now(); await search("associate", q, tsq, null, 40); t.push(performance.now() - s); }
  t.sort((a, b) => a - b); timings[label] = Math.round(t[2]);
}
console.log("median ms on 20k extra rows (associate):", JSON.stringify(timings));
// Focused searches (an ID, a rare word, a typo) must stay fast; broad ones over thousands of matches are reported. Most
// of their time is the RLS policies of the source tables, which search re-checks for every record it shows.
check("focused searches stay under 300 ms on a large index", timings.id < 300 && timings.rare < 300 && timings.typo < 300, JSON.stringify(timings));
check("broad searches over 20,000 rows stay under 1 s", timings.word < 1000 && timings.browse < 1000, JSON.stringify(timings));

await db.query("rollback");
await db.end();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
