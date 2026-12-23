// Company OS task reviewers (20270125100000) on real Postgres: only founders and managers review tasks, on every path
// (the task's Reviewer field, its review chain, review requests, submissions, escalations, deciding), and the one-time
// correction of open tasks. Needs a database with every migration applied. One transaction, rolled back at the end.
//   DATABASE_URL=postgres://postgres@127.0.0.1:5432/os_test node tests/db/company-os-task-reviewers.pg.mjs
import pg from "pg";

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
let pass = 0, fail = 0;
const check = (n, cond, w = "") => { if (cond) { pass++; console.log("PASS", n); } else { fail++; console.log("FAIL", n, "->", w); } };

const uid = (n) => `00000000-5ec3-4c00-8000-0000000000${String(n).padStart(2, "0")}`;
const U = { founder: uid(1), manager: uid(2), flagged: uid(3), associate: uid(4), apprentice: uid(5), flaggedApprentice: uid(6) };
const SESS = Object.fromEntries(Object.entries(U).map(([k, id]) => [k, id.replace("5ec3", "5ec6")]));
const P = { founder: "PPL-9801", manager: "PPL-9802", flagged: "PPL-9803", associate: "PPL-9804", apprentice: "PPL-9805", flaggedApprentice: "PPL-9806", former: "PPL-9807" };

await db.query("begin");
await db.query("set local statement_timeout = '60s'");
await db.query(`insert into auth.users (id, email, email_confirmed_at) values ${Object.entries(U).map(([k, id]) => `('${id}', '${k}@rv.test', now())`).join(",")}`);
await db.query(`insert into auth.identities (user_id, provider, identity_data) select u.id, 'google', jsonb_build_object('email', u.email, 'email_verified', true, 'sub', u.id::text) from auth.users u where u.email like '%@rv.test'`);
await db.query(`insert into auth.sessions (id, user_id) values ${Object.entries(U).map(([k, id]) => `('${SESS[k]}', '${id}')`).join(",")}`);
await db.query(`insert into auth.mfa_factors (user_id, status) values ('${U.founder}', 'verified')`);
// A founder, a Growth manager, an associate flagged as manager of Creative, a Growth associate, a Growth apprentice,
// an apprentice wrongly flagged as a manager, and a former manager who has left.
await db.query(`
  insert into public.os_people (id, user_id, full_name, short_name, org_role, status, google_account) values
    ('${P.founder}', '${U.founder}', 'Fara Founder', 'Fara', 'founder', 'active', 'founder@rv.test'),
    ('${P.manager}', '${U.manager}', 'Mira Manager', 'Mira', 'manager', 'active', 'manager@rv.test'),
    ('${P.flagged}', '${U.flagged}', 'Fikri Flagged', 'Fikri', 'member', 'active', 'flagged@rv.test'),
    ('${P.associate}', '${U.associate}', 'Asa Associate', 'Asa', 'member', 'active', 'associate@rv.test'),
    ('${P.apprentice}', '${U.apprentice}', 'Ayu Apprentice', 'Ayu', 'apprentice', 'active', 'apprentice@rv.test'),
    ('${P.flaggedApprentice}', '${U.flaggedApprentice}', 'Bima Apprentice', 'Bima', 'apprentice', 'active', 'fa@rv.test'),
    ('${P.former}', null, 'Lia Left', 'Lia', 'manager', 'offboarded', null);
  insert into public.os_person_companies values
    ('${P.founder}','HQ'),('${P.founder}','IEL'),('${P.manager}','IEL'),('${P.flagged}','IEL'),('${P.associate}','IEL'),('${P.apprentice}','IEL'),('${P.flaggedApprentice}','IEL');
  insert into public.os_person_divisions values
    ('${P.manager}','DIV-03',true),('${P.flagged}','DIV-04',true),('${P.associate}','DIV-03',false),('${P.apprentice}','DIV-03',false),('${P.flaggedApprentice}','DIV-03',true);`);
await db.query(`update public.os_people set status = 'inactive' where org_role = 'founder' and id <> '${P.founder}'`);
await db.query(`delete from public.os_person_divisions where person_id not like 'PPL-98%'`);

const claims = (who) => ({ sub: U[who], role: "authenticated", session_id: SESS[who], aal: who === "founder" ? "aal2" : "aal1",
  amr: [{ method: "oauth", timestamp: Math.floor(Date.now() / 1000) - 60 }] });
async function as(who, sql, params = []) {
  await db.query("savepoint s");
  try {
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims(who))]);
    await db.query("set local role authenticated");
    const r = await db.query(sql, params);
    await db.query("release savepoint s"); await db.query("reset role");
    return r.rows;
  } catch (e) { await db.query("rollback to savepoint s"); await db.query("reset role"); throw e; }
}
const err = async (fn) => { try { await fn(); return null; } catch (e) { return e.message; } };
const one = async (sql, p = []) => (await db.query(sql, p)).rows[0];
const refused = (m) => /Only founders and managers can review tasks/.test(m ?? "");

// ── The rule ──────────────────────────────────────────────────────────────────────────────────────────────────────
const can = async (id) => (await one("select public.os_can_review_tasks($1) v", [id])).v;
check("founders may review", await can(P.founder));
check("managers may review", await can(P.manager));
check("an associate flagged as a division manager may review", await can(P.flagged));
check("associates may not review", !(await can(P.associate)));
check("apprentices may not review", !(await can(P.apprentice)));
check("an apprentice flagged as manager still may not review", !(await can(P.flaggedApprentice)));
check("someone who has left may not review", !(await can(P.former)));
check("an unknown id may not review", !(await can("PPL-0000")) && !(await can(null)));

// ── The Reviewer field ────────────────────────────────────────────────────────────────────────────────────────────
const mk = (who, label, reviewer, chain = null) => as(who, `insert into public.os_tasks (company_code, division_id, title, owner_person_id, reviewer_person_id, status, priority, kind, sensitivity, review_chain)
  values ('IEL', 'DIV-03', 'Reviewer test ' || $1, '${P.associate}', $2, 'Ready', 'P3 Normal', 'task', 'Internal', coalesce($3::text[], '{}')) returning id`, [label, reviewer, chain]);
let m = await err(() => mk("manager", "a", P.manager));
check("a manager creates a task with a manager as reviewer", !m, m);
const T1 = (await one("select id from public.os_tasks where title = 'Reviewer test a'"))?.id;
m = await err(() => mk("manager", "b", P.founder));
check("a manager creates a task with a founder as reviewer", !m, m);
m = await err(() => mk("manager", "c", P.associate));
check("an associate can't be set as reviewer on a new task", refused(m) && /Asa is an associate/.test(m), m);
m = await err(() => mk("founder", "d", P.apprentice));
check("an apprentice can't be set as reviewer, even by a founder", refused(m) && /Ayu is an apprentice/.test(m), m);
m = await err(() => mk("manager", "e", P.former));
check("someone who has left can't be set as reviewer", refused(m) && /no longer active/.test(m), m);
m = await err(() => as("manager", "update public.os_tasks set reviewer_person_id = $1 where id = $2", [P.apprentice, T1]));
check("changing the reviewer to an apprentice is refused", refused(m), m);
m = await err(() => as("manager", "update public.os_tasks set reviewer_person_id = $1 where id = $2", [P.flagged, T1]));
check("changing the reviewer to another manager works", !m, m);
m = await err(() => as("manager", "update public.os_tasks set reviewer_person_id = null where id = $1", [T1]));
check("clearing the reviewer works", !m, m);
m = await err(() => mk("manager", "f", P.manager, [P.manager, P.associate]));
check("an associate can't be a step of the review chain", refused(m), m);
await db.query("savepoint raw");
m = await err(() => db.query(`insert into public.os_tasks (id, company_code, title, reviewer_person_id, status, priority, kind) values ('TSK-9807', 'IEL', 'Seeded', '${P.apprentice}', 'Ready', 'P3 Normal', 'task')`));
await db.query("rollback to savepoint raw");
check("the rule holds for the service role and migrations too", refused(m), m);

// History: a task that already names an ineligible reviewer can still be edited for something else.
await db.query("alter table public.os_tasks disable trigger os_tasks_a1_reviewer");
await db.query(`insert into public.os_tasks (id, company_code, division_id, title, owner_person_id, reviewer_person_id, status, priority, kind, sensitivity) values
  ('TSK-9810', 'IEL', 'DIV-03', 'Old open task', '${P.associate}', '${P.apprentice}', 'Ready', 'P3 Normal', 'task', 'Internal'),
  ('TSK-9811', 'IEL', 'DIV-03', 'Old closed task', '${P.associate}', '${P.apprentice}', 'Done', 'P3 Normal', 'task', 'Internal'),
  ('TSK-9812', 'IEL', null, 'Old open task, no division', '${P.associate}', '${P.associate}', 'In Progress', 'P3 Normal', 'task', 'Internal'),
  ('TSK-9813', 'IEL', 'DIV-03', 'Old task the manager owns', '${P.manager}', '${P.apprentice}', 'Ready', 'P3 Normal', 'task', 'Internal')`);
await db.query("alter table public.os_tasks enable trigger os_tasks_a1_reviewer");
check("an old task with an ineligible reviewer can still be edited otherwise", !(await err(() => as("manager", "update public.os_tasks set title = 'Old open task (edited)' where id = 'TSK-9810'"))));

const issues = (await as("founder", "select task_id, field, person_id from public.os_task_reviewer_issues where task_id like 'TSK-98%' order by 1")).map((r) => `${r.task_id}:${r.person_id}`);
check("the issues view lists open tasks with an ineligible reviewer, not closed ones", JSON.stringify(issues) === JSON.stringify([`TSK-9810:${P.apprentice}`, `TSK-9812:${P.associate}`, `TSK-9813:${P.apprentice}`]), JSON.stringify(issues));

// The one-time correction (the migration's last block) on these rows.
const mig = (await import("node:fs")).readFileSync(new URL("../../supabase/migrations/20270125100000_company_os_task_reviewer_roles.sql", import.meta.url), "utf8");
await db.query(mig.slice(mig.indexOf("-- One-time correction")));
const after = (await db.query("select id, reviewer_person_id r from public.os_tasks where id in ('TSK-9810','TSK-9811','TSK-9812','TSK-9813') order by id")).rows;
check("correction: an open task's apprentice reviewer moves to the division manager", after[0].r === P.manager, JSON.stringify(after));
check("correction: closed tasks keep their history", after[1].r === P.apprentice, JSON.stringify(after));
check("correction: with no division manager the reviewer is cleared", after[2].r === null, JSON.stringify(after));
check("correction: the manager isn't made reviewer of their own task", after[3].r === null, JSON.stringify(after));
const log = (await db.query("select task_id, old_person_id, new_person_id from public.os_task_reviewer_corrections where task_id like 'TSK-98%' order by task_id")).rows;
check("every correction is recorded with the old and new reviewer", log.length === 3 && log[0].old_person_id === P.apprentice && log[0].new_person_id === P.manager, JSON.stringify(log));
check("the issues view is empty after the correction", (await as("founder", "select count(*)::int c from public.os_task_reviewer_issues where task_id like 'TSK-98%'"))[0].c === 0);
check("corrections can't be written by people", /permission denied|row-level/.test(await err(() => as("founder", "insert into public.os_task_reviewer_corrections (task_id, field, reason) values ('TSK-9810', 'reviewer_person_id', 'x')")) ?? ""));

// ── Review requests ───────────────────────────────────────────────────────────────────────────────────────────────
await db.query(`insert into public.os_tasks (id, company_code, division_id, title, owner_person_id, reviewer_person_id, status, priority, kind, sensitivity) values
  ('TSK-9820', 'IEL', 'DIV-03', 'Associate work', '${P.associate}', null, 'In Progress', 'P3 Normal', 'task', 'Internal'),
  ('TSK-9821', 'IEL', 'DIV-03', 'Apprentice work', '${P.apprentice}', null, 'In Progress', 'P3 Normal', 'task', 'Internal')`);
await db.query(`insert into public.os_person_profiles (person_id, manager_person_id) values ('${P.apprentice}', '${P.associate}') on conflict (person_id) do update set manager_person_id = excluded.manager_person_id`);
const cands = (await as("apprentice", "select person_id from public.os_qc_reviewers('TSK-9821')")).map((r) => r.person_id);
check("suggestions leave out an associate set as someone's manager", !cands.includes(P.associate) && cands.includes(P.manager) && cands.includes(P.founder), JSON.stringify(cands));
check("suggestions leave out apprentices flagged as managers", !cands.includes(P.flaggedApprentice), JSON.stringify(cands));
const Q = "Does this outreach list match the approved school targets?";
const ask = (who, id, reviewers) => as(who, "select public.os_task_request_review(p_task => $1, p_question => $2, p_reviewers => $3) id", [id, Q, reviewers]);
m = await err(() => ask("apprentice", "TSK-9821", [P.associate]));
check("asking an associate for a review is refused", refused(m), m);
m = await err(() => ask("associate", "TSK-9820", [P.apprentice]));
check("asking an apprentice for a review is refused", refused(m), m);
check("asking a manager for a review works", !(await err(() => ask("associate", "TSK-9820", [P.manager]))));
check("the task lists the manager as reviewer", (await one("select qc_reviewers from public.os_tasks where id = 'TSK-9820'")).qc_reviewers.join() === P.manager);
m = await err(() => as("manager", "select public.os_task_review_decide('TSK-9820', 'escalate', 'Needs someone from content', $1)", [[P.apprentice]]));
check("escalating to an apprentice is refused", refused(m), m);
check("escalating to the founders works", !(await err(() => as("manager", "select public.os_task_review_decide('TSK-9820', 'escalate', 'Needs a founder decision', array['founders'])"))));

// A listed reviewer who stops being a manager can no longer decide; a founder still can.
check("the suggested manager reviews the apprentice", !(await err(() => ask("apprentice", "TSK-9821", null))) && (await one("select qc_reviewers from public.os_tasks where id = 'TSK-9821'")).qc_reviewers.includes(P.manager));
await db.query(`update public.os_people set org_role = 'member' where id = '${P.manager}'; update public.os_person_divisions set is_manager = false where person_id = '${P.manager}'`);
m = await err(() => as("manager", "select public.os_task_review_decide('TSK-9821', 'accept', 'Looks right')"));
check("a reviewer moved back to associate can't decide an open request", /Only the reviewers on this request, or a founder/.test(m ?? ""), m);
check("the open request is still listed as an issue", (await as("founder", "select count(*)::int c from public.os_task_reviewer_issues where task_id = 'TSK-9821'"))[0].c === 1);
check("a founder can still decide it", (await as("founder", "select public.os_task_review_decide('TSK-9821', 'accept', 'Looks right') r"))[0].r === "approved");

await db.query("rollback");
await db.end();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
