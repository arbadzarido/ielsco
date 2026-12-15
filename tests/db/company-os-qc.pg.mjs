// Company OS quality control (20270107100000) on real Postgres: the two ways to finish work, who reviews, who is told,
// and what is refused. Needs a database with every migration applied. One transaction, rolled back at the end.
//   DATABASE_URL=postgres://postgres@127.0.0.1:5432/os_test node tests/db/company-os-qc.pg.mjs
import pg from "pg";

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
let pass = 0, fail = 0;
const ok = (n) => { pass++; console.log("PASS", n); };
const bad = (n, w) => { fail++; console.log("FAIL", n, "->", w); };
const check = (n, cond, w = "") => (cond ? ok(n) : bad(n, w));

const uid = (n) => `00000000-5ec2-4c00-8000-0000000000${String(n).padStart(2, "0")}`;
const U = { founder: uid(1), cofounder: uid(2), manager: uid(3), associate: uid(4), apprentice: uid(5), elco: uid(6), restricted: uid(7), offboarded: uid(8), bizmanager: uid(9) };
const SESS = Object.fromEntries(Object.entries(U).map(([k, id]) => [k, id.replace("5ec2", "5ec5")]));
const P = { founder: "PPL-9701", cofounder: "PPL-9702", manager: "PPL-9703", associate: "PPL-9704", apprentice: "PPL-9705", elco: "PPL-9706", offboarded: "PPL-9708", bizmanager: "PPL-9709" };

await db.query("begin");
await db.query("set local statement_timeout = '60s'");
const ins = Object.entries(U).map(([k, id]) => `('${id}', '${k}@qc.test', now())`).join(",");
await db.query(`insert into auth.users (id, email, email_confirmed_at) values ${ins}`);
// Works on the minimal local auth schema and on Supabase's (which also wants provider_id, factor_type, ...).
const authCols = async (t) => new Set((await db.query("select column_name from information_schema.columns where table_schema = 'auth' and table_name = $1", [t])).rows.map((r) => r.column_name));
const idCols = await authCols("identities");
await db.query(`insert into auth.identities (user_id, provider, identity_data${idCols.has("provider_id") ? ", provider_id" : ""})
  select u.id, 'google', jsonb_build_object('email', u.email, 'email_verified', true, 'sub', u.id::text)${idCols.has("provider_id") ? ", u.id::text" : ""}
    from auth.users u where u.email like '%@qc.test'`);
await db.query(`insert into auth.sessions (id, user_id) values ${Object.entries(U).map(([k, id]) => `('${SESS[k]}', '${id}')`).join(",")}`);

// People: two founders (founder + co-founder), the Growth manager, a Growth associate, a Growth apprentice, an
// Elco-only associate, a Business manager, someone offboarded, and a signed-in Google account with no OS record.
await db.query(`
  insert into public.os_people (id, user_id, full_name, short_name, org_role, status, google_account) values
    ('${P.founder}', '${U.founder}', 'Arunika Founder', 'Arunika', 'founder', 'active', 'founder@qc.test'),
    ('${P.cofounder}', '${U.cofounder}', 'Bhaskara Cofounder', 'Bhaskara', 'founder', 'active', 'cofounder@qc.test'),
    ('${P.manager}', '${U.manager}', 'Mahesa Manager', 'Mahesa', 'manager', 'active', 'manager@qc.test'),
    ('${P.associate}', '${U.associate}', 'Renata Associate', 'Renata', 'member', 'active', 'associate@qc.test'),
    ('${P.apprentice}', '${U.apprentice}', 'Ayu Apprentice', 'Ayu', 'apprentice', 'active', 'apprentice@qc.test'),
    ('${P.elco}', '${U.elco}', 'Elang Elco', 'Elang', 'member', 'active', 'elco@qc.test'),
    ('${P.offboarded}', '${U.offboarded}', 'Oki Offboarded', 'Oki', 'member', 'offboarded', 'offboarded@qc.test'),
    ('${P.bizmanager}', '${U.bizmanager}', 'Bayu Business', 'Bayu', 'manager', 'active', 'bizmanager@qc.test');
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

await db.query(`insert into public.os_apprenticeships (person_id, division_id, role_title, manager_person_id, status) values ('${P.apprentice}', 'DIV-03', 'Growth apprentice', '${P.manager}', 'active')`);
await db.query(`
  insert into public.os_projects (id, company_code, division_id, name, owner_person_id, status, sensitivity) values
    ('PRJ-9701', 'IEL', 'DIV-03', 'Quixotry outreach', '${P.manager}', 'Active', 'Internal');
  insert into public.os_tasks (id, company_code, division_id, project_id, title, owner_person_id, created_by, reviewer_person_id, status, priority, kind, sensitivity, review_required, submission_required) values
    ('TSK-9701', 'IEL', 'DIV-03', 'PRJ-9701', 'Content research', '${P.associate}', '${P.manager}', null, 'In Progress', 'P3 Normal', 'task', 'Internal', false, false),
    ('TSK-9702', 'IEL', 'DIV-03', 'PRJ-9701', 'Partnership research', '${P.associate}', '${P.manager}', null, 'In Progress', 'P2 High', 'task', 'Internal', false, false),
    ('TSK-9703', 'IEL', 'DIV-03', 'PRJ-9701', 'Campaign positioning', '${P.manager}', '${P.founder}', null, 'In Progress', 'P1 Critical', 'task', 'Internal', false, false),
    ('TSK-9704', 'IEL', 'DIV-03', 'PRJ-9701', 'Weekly manager task', '${P.manager}', '${P.founder}', null, 'In Progress', 'P3 Normal', 'task', 'Internal', false, false),
    ('TSK-9705', 'IEL', 'DIV-03', 'PRJ-9701', 'Mandatory deliverable', '${P.associate}', '${P.manager}', '${P.manager}', 'In Progress', 'P2 High', 'assignment', 'Internal', true, false),
    ('TSK-9706', 'IEL', 'DIV-03', 'PRJ-9701', 'Proof of work', '${P.associate}', '${P.manager}', null, 'In Progress', 'P2 High', 'assignment', 'Internal', true, true),
    ('TSK-9707', 'IEL', 'DIV-03', null, 'Apprentice poster', '${P.apprentice}', '${P.manager}', null, 'In Progress', 'P3 Normal', 'task', 'Internal', false, false),
    ('TSK-9708', 'IEL', 'DIV-03', null, 'Restricted work', '${P.associate}', '${P.founder}', null, 'In Progress', 'P3 Normal', 'task', 'Restricted', false, false),
    ('TSK-9709', 'IEL', 'DIV-03', 'PRJ-9701', 'Joint decision', '${P.manager}', '${P.founder}', null, 'In Progress', 'P2 High', 'task', 'Internal', false, false),
    ('TSK-9710', 'IEL', 'DIV-03', null, 'Task to cancel', '${P.associate}', '${P.manager}', null, 'In Progress', 'P3 Normal', 'task', 'Internal', false, false),
    ('TSK-9711', 'IEL', 'DIV-06', null, 'Founder own task', '${P.founder}', '${P.founder}', null, 'In Progress', 'P3 Normal', 'task', 'Internal', false, false);
  insert into public.os_documents (id, title, company_code, division_id, doc_type, status, sensitivity, owner_person_id, version) values
    ('DOC-9701', 'Outreach policy A', 'IEL', 'DIV-03', 'POL', 'Approved', 'Internal', '${P.manager}', 'v2'),
    ('DOC-9702', 'Outreach policy B', 'IEL', 'DIV-03', 'POL', 'Approved', 'Internal', '${P.manager}', 'v1'),
    ('DOC-9703', 'Outreach strategy draft', 'IEL', 'DIV-03', 'PLN', 'Draft', 'Internal', '${P.manager}', 'v0.3'),
    ('DOC-9704', 'Old outreach strategy', 'IEL', 'DIV-03', 'PLN', 'Superseded', 'Internal', '${P.manager}', 'v1'),
    ('DOC-9705', 'Founder loan terms', 'IEL', null, 'POL', 'Approved', 'Restricted', '${P.founder}', 'v1');
  insert into public.os_document_links (document_id, entity_type, entity_id) values
    ('DOC-9701', 'project', 'PRJ-9701'), ('DOC-9702', 'project', 'PRJ-9701'), ('DOC-9703', 'project', 'PRJ-9701'), ('DOC-9704', 'project', 'PRJ-9701'), ('DOC-9705', 'project', 'PRJ-9701');
  insert into public.os_decisions (id, company_code, division_id, project_id, decision, decided_by, decided_on, status) values
    ('OD-9701', 'IEL', 'DIV-03', 'PRJ-9701', 'Outreach starts with schools in Malang', '${P.founder}', current_date, 'Approved');`);
await db.query("delete from public.os_notifications");
await db.query(`delete from public.os_person_divisions where person_id not like 'PPL-97%'`);
// Only the two founders of this test are active, so "both founders" is exactly them.
await db.query(`update public.os_people set status = 'inactive' where org_role = 'founder' and id not in ('${P.founder}', '${P.cofounder}')`);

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
const err = async (fn) => { try { await fn(); return null; } catch (e) { return e.message; } };
const one = async (sql, p = []) => (await db.query(sql, p)).rows[0];
const task = (id) => one("select * from public.os_tasks where id = $1", [id]);
const last = (id) => one("select * from public.os_task_submissions where task_id = $1 order by round desc limit 1", [id]);
const notes = async (id, kind) => (await db.query("select person_id, title, body, actor_person_id from public.os_notifications where entity_id = $1 and kind = $2 order by person_id", [id, kind])).rows;
const setStatus = (who, id, s) => as(who, "update public.os_tasks set status = $2 where id = $1 returning id", [id, s]);
const ask = (who, id, q, o = {}) => as(who, "select public.os_task_request_review(p_task => $1, p_question => $2, p_completed => $3, p_context => $4, p_reviewers => $5, p_mode => $6, p_decider => $7, p_items => $8, p_sources => $9) as id",
  [id, q, o.completed ?? null, o.context ?? null, o.reviewers ?? null, o.mode ?? "any", o.decider ?? null, JSON.stringify(o.items ?? []), JSON.stringify(o.sources ?? [])]);
const decide = async (who, id, d, c = null, o = {}) => (await as(who, "select public.os_task_review_decide(p_task => $1, p_decision => $2, p_comment => $3, p_reviewers => $4, p_keep_open => $5, p_mode => $6, p_sources => $7) as r",
  [id, d, c, o.reviewers ?? null, o.keepOpen ?? false, o.mode ?? null, JSON.stringify(o.sources ?? [])]))[0].r;
const Q = "Could you check whether this research is enough before I start outreach?";

// 1 and 9. Direct completion: nobody is asked, and it is recorded as direct.
await setStatus("associate", "TSK-9701", "Done");
let t = await task("TSK-9701");
check("1. an Associate marks an ordinary task Done directly", t.status === "Done" && t.completion_path === "direct" && t.completed_by === P.associate && t.completed_at);
check("1. nobody is notified about it", (await one("select count(*)::int as n from public.os_notifications where entity_id = 'TSK-9701'")).n === 0);
check("1. the audit trail has a direct completion", !!(await one("select 1 from public.os_task_review_events where task_id = 'TSK-9701' and action = 'completed' and meta ->> 'path' = 'direct' and actor_person_id = $1", [P.associate])));
await setStatus("manager", "TSK-9704", "Done");
check("9. a Manager marks an ordinary task Done directly", (await task("TSK-9704")).completion_path === "direct");
await setStatus("associate", "TSK-9701", "In Progress");
t = await task("TSK-9701");
check("reopening clears the current completion but keeps the history", t.completion_path === null && t.completed_by === null
  && (await one("select count(*)::int as n from public.os_task_review_events where task_id = 'TSK-9701' and action in ('completed', 'reopened')")).n === 2);
check("completion fields can't be written through the API", /permission denied/.test(await err(() => as("associate", "update public.os_tasks set completion_path = 'review' where id = 'TSK-9701'")) ?? ""));

// In Review needs a question.
check("In Review can't be set without a request", /Use Request review/.test(await err(() => setStatus("associate", "TSK-9702", "In Review")) ?? ""));
for (const weak of ["", "Please review.", "Done.", "Check this.", "Need approval.", "please check this thanks", "tolong cek ini"])
  check(`a vague question is refused: "${weak}"`, /specific question/.test(await err(() => ask("associate", "TSK-9702", weak)) ?? ""));
check("a refused request notifies nobody", (await notes("TSK-9702", "review_requested")).length === 0);

// 2 and 3. Associate asks; the manager of the division is told.
await ask("associate", "TSK-9702", Q, { completed: "Listed 12 partners with sources", items: [{ kind: "gdoc", url: "https://docs.google.com/document/d/x" }], sources: [{ type: "document", id: "DOC-9701" }] });
t = await task("TSK-9702"); let s = await last("TSK-9702");
check("2. an Associate requests QC with a question", t.status === "In Review" && t.review_state === "submitted" && s.question === Q && s.request_kind === "qc" && s.due_at);
let n = await notes("TSK-9702", "review_requested");
check("3. the Manager is notified with the question, requester and project", n.length === 1 && n[0].person_id === P.manager && n[0].body.includes(Q) && n[0].body.includes("Renata") && n[0].body.includes("Quixotry") && n[0].title.includes("Partnership research"), JSON.stringify(n));
check("the cited source is kept with the request", s.source_refs[0]?.id === "DOC-9701");
// 17. Editing the task doesn't repeat the notification.
await as("associate", "update public.os_tasks set description = 'edit 1' where id = 'TSK-9702'");
await as("associate", "update public.os_tasks set description = 'edit 2' where id = 'TSK-9702'");
check("17. repeated edits don't duplicate the notification", (await notes("TSK-9702", "review_requested")).length === 1);
check("a second request while one is open is refused", /already open/.test(await err(() => ask("associate", "TSK-9702", Q)) ?? ""));
check("the assignee can't finish a task that is waiting for review", /waiting for review/.test(await err(() => setStatus("associate", "TSK-9702", "Done")) ?? ""));
// 16. Own work.
check("16. the requester can't review their own work", /own work/.test(await err(() => decide("associate", "TSK-9702", "accept")) ?? ""));
check("16. nobody can name themselves as reviewer", /own work/.test(await err(() => ask("associate", "TSK-9701", Q, { reviewers: [P.associate] })) ?? ""));
check("someone who isn't a reviewer can't decide", /Only the reviewers/.test(await err(() => decide("bizmanager", "TSK-9702", "accept")) ?? ""));
// 5 and 6. Revision, then resubmission.
check("5. a revision needs actionable feedback", /what needs to change/.test(await err(() => decide("manager", "TSK-9702", "revise", "no")) ?? ""));
check("5. the Manager requests a revision", await decide("manager", "TSK-9702", "revise", "Add a contact name for each partner") === "revision_requested");
t = await task("TSK-9702");
check("5. the task goes back to In Progress and the Associate is told", t.status === "In Progress" && t.review_state === "revision_requested" && (await notes("TSK-9702", "review_decided"))[0]?.person_id === P.associate);
await ask("associate", "TSK-9702", "I added contact names. Are the three NGO contacts senior enough to start with?");
check("6. the Associate resubmits as a new round", (await last("TSK-9702")).round === 2 && (await notes("TSK-9702", "review_requested")).length === 2);
// 7. Clarification, kept open and then handed back.
check("7. an answer can leave the review open", await decide("manager", "TSK-9702", "clarify", "Start with two of them; I will confirm the third", { keepOpen: true }) === "clarified" && (await task("TSK-9702")).status === "In Review");
check("7. an answer can hand the task back", await decide("manager", "TSK-9702", "clarify", "The third one is fine too, continue") === "answered" && (await task("TSK-9702")).status === "In Progress");
await ask("associate", "TSK-9702", "Outreach drafts are ready. Do they match the approved outreach policy?");
check("4. the Manager accepts and the task is Done after review", await decide("manager", "TSK-9702", "accept", "Good work", { sources: [{ type: "document", id: "DOC-9701" }] }) === "approved");
t = await task("TSK-9702");
check("4. it is recorded as completed after review", t.status === "Done" && t.completion_path === "review" && t.completed_by === P.associate && (await last("TSK-9702")).reviewer_person_id === P.manager);
check("every round stays in the history", (await one("select count(*)::int as n from public.os_task_submissions where task_id = 'TSK-9702'")).n === 3
  && (await one("select string_agg(action, ',' order by id) as a from public.os_task_review_events where task_id = 'TSK-9702'")).a === "qc_requested,revision_requested,qc_requested,clarified,clarified,qc_requested,approved");

// 10 to 12. Manager to founders.
await ask("manager", "TSK-9703", "Does the new ASEAN positioning align with the approved GIF 2027 strategy?");
s = await last("TSK-9703");
check("10. a Manager's request goes to both founders", s.reviewers.length === 2 && s.reviewers.includes(P.founder) && s.reviewers.includes(P.cofounder));
check("11. both founders are notified, once each", (await notes("TSK-9703", "review_requested")).map((x) => x.person_id).join() === [P.founder, P.cofounder].join());
check("12. either founder can decide when one is enough", await decide("cofounder", "TSK-9703", "accept", "Aligned, go ahead") === "approved" && (await task("TSK-9703")).status === "Done");
// 13. Both must give input.
await ask("manager", "TSK-9709", "Should we accept the revenue share the partner proposed?", { reviewers: ["founders"], mode: "all" });
check("13. the first founder's acceptance is input, not the decision", await decide("founder", "TSK-9709", "accept", "Fine by me") === "input" && (await task("TSK-9709")).status === "In Review");
check("13. one founder can't count twice", await decide("founder", "TSK-9709", "accept") === "input" && (await task("TSK-9709")).status === "In Review");
check("13. the task is done when both have accepted", await decide("cofounder", "TSK-9709", "accept") === "approved" && (await task("TSK-9709")).status === "Done");
// A named decision-maker.
await ask("founder", "TSK-9711", "Which of the two venues should we book for the launch?", { reviewers: [P.cofounder, P.bizmanager], mode: "decider", decider: P.cofounder });
check("a decision-maker request: others give input", await decide("bizmanager", "TSK-9711", "accept", "Venue B is closer") === "input" && (await task("TSK-9711")).status === "In Review");
check("a decision-maker request: the named person decides", await decide("cofounder", "TSK-9711", "accept", "Venue B") === "approved");

// 8. Escalation, from an apprentice's question.
await ask("apprentice", "TSK-9707", "The brief says blue but the brand guide says teal: which one should I follow?");
s = await last("TSK-9707");
check("an Apprentice's request goes to their supervisor", s.reviewers.join() === P.manager);
check("escalating needs a reason", /why/.test(await err(() => decide("manager", "TSK-9707", "escalate")) ?? ""));
check("8. the Manager escalates to the founders", await decide("manager", "TSK-9707", "escalate", "This changes the brand colours", { reviewers: ["founders"] }) === "escalated");
s = await last("TSK-9707"); n = await notes("TSK-9707", "review_requested");
check("8. the question is preserved and both founders are told", s.round === 1 && s.status === "submitted" && s.question.includes("teal") && n.filter((x) => x.title.startsWith("Escalated")).length === 2 && n.at(-1).body.includes("teal"), JSON.stringify(n));
check("a founder answers and the work continues", await decide("founder", "TSK-9707", "clarify", "Follow the brand guide: teal") === "answered");
check("the supervisor still sees the task they reviewed", (await as("manager", "select id from public.os_tasks where id = 'TSK-9707'")).length === 1);

// 14 and 15. Mandatory review.
check("14. a mandatory-review assignment can't be marked Done", /needs review before it is done/.test(await err(() => setStatus("associate", "TSK-9705", "Done")) ?? ""));
check("14. not even by a founder changing the status", /needs review before it is done/.test(await err(() => setStatus("founder", "TSK-9705", "Done")) ?? ""));
check("14. the assignee can't switch the requirement off", /can change what must be submitted/.test(await err(() => as("associate", "update public.os_tasks set review_required = false where id = 'TSK-9705'")) ?? ""));
check("14. it needs a question or a completion note", /what you completed/.test(await err(() => ask("associate", "TSK-9705", null)) ?? ""));
await ask("associate", "TSK-9705", null, { completed: "All nine slides are exported in the project folder" });
check("15. its reviewer accepts it", (await last("TSK-9705")).reviewers.join() === P.manager && await decide("manager", "TSK-9705", "accept") === "approved" && (await task("TSK-9705")).status === "Done");
// Proof-of-work assignments go through the same engine.
check("a submission assignment points to Submit work", /Submit work/.test(await err(() => ask("associate", "TSK-9706", Q)) ?? ""));
await as("associate", "select public.os_task_submit(p_task => $1, p_items => $2, p_note => $3)", ["TSK-9706", JSON.stringify([{ kind: "link", url: "https://example.com/x" }]), "First version"]);
check("a submission without a set reviewer goes to the manager, who is told", (await last("TSK-9706")).reviewers.join() === P.manager && (await notes("TSK-9706", "review_requested")).length === 1);
check("the earlier review call still works", (await as("manager", "select public.os_task_review('TSK-9706', 'approve', null, null) as r"))[0].r === "approved" && (await task("TSK-9706")).completion_path === "review");

// 18. Restricted work.
check("18. a Restricted task can't be opened to an unrelated colleague", /restricted/.test(await err(() => ask("associate", "TSK-9708", Q, { reviewers: [P.bizmanager] })) ?? ""));
await ask("associate", "TSK-9708", Q, { reviewers: ["founders"] });
for (const who of ["elco", "bizmanager", "restricted", "offboarded"])
  check(`18. ${who} can't read the restricted review`, (await as(who, "select id from public.os_task_submissions where task_id = 'TSK-9708'")).length === 0
    && (await as(who, "select id from public.os_task_review_events where task_id = 'TSK-9708'")).length === 0);
check("18. its reviewers can", (await as("cofounder", "select id from public.os_task_submissions where task_id = 'TSK-9708'")).length === 1);
check("18. outsiders can't decide on it", !!(await err(() => decide("elco", "TSK-9708", "accept"))) && !!(await err(() => decide("offboarded", "TSK-9708", "accept"))));
check("the apply steps refuse direct calls", /Use os_task_review_decide/.test(await err(() => as("founder", "select public.os_qc_decide_apply('TSK-9708', 'accept', null, null, false, null, '[]')")) ?? "")
  && /Use os_task_request_review/.test(await err(() => as("associate", "select public.os_qc_request_apply('TSK-9701', $1, null, null, null, 'any', null, '[]', '[]')", [Q])) ?? ""));
check("anonymous callers can't use any of it", /permission denied/.test(await err(() => ask(null, "TSK-9701", Q)) ?? ""));
check("review records can't be written directly", /permission denied/.test(await err(() => as("founder", "update public.os_task_submissions set status = 'approved' where task_id = 'TSK-9708'")) ?? "")
  && /permission denied/.test(await err(() => as("founder", "delete from public.os_task_review_events")) ?? ""));

// Withdrawing, cancelling.
check("withdrawing needs a reason", /reason/.test(await err(() => decide("associate", "TSK-9708", "cancel")) ?? ""));
check("the requester withdraws with a reason", await decide("associate", "TSK-9708", "cancel", "I found the answer in the SOP") === "cancelled" && (await task("TSK-9708")).status === "In Progress");
await ask("associate", "TSK-9710", Q);
await setStatus("associate", "TSK-9710", "Cancelled");
check("cancelling a task closes its open review", (await last("TSK-9710")).status === "cancelled" && (await task("TSK-9710")).review_state === "none");

// Overdue.
await ask("associate", "TSK-9701", Q);
await db.query("update public.os_task_submissions set due_at = now() - interval '1 hour' where task_id = 'TSK-9701' and status = 'submitted'");
await db.query("select public.os_qc_sweep()"); await db.query("select public.os_qc_sweep()");
check("an overdue review reminds its reviewer once", (await notes("TSK-9701", "review_overdue")).map((x) => x.person_id).join() === P.manager);
await db.query("update public.os_task_submissions set due_at = now() - interval '4 days' where task_id = 'TSK-9701' and status = 'submitted'");
await db.query("select public.os_qc_sweep()");
check("after three more days the requester is told they can escalate", (await notes("TSK-9701", "review_overdue")).map((x) => x.person_id).sort().join() === [P.manager, P.associate].sort().join());

// 19. Sources of truth.
const src = (who) => as(who, "select * from public.os_task_sources('TSK-9701')");
let rows = await src("associate"); const by = (id) => rows.find((r) => r.id === id);
check("19. two approved policies are shown as a conflict, not resolved", !!by("DOC-9701")?.conflict && !!by("DOC-9702")?.conflict, JSON.stringify(rows.map((r) => [r.id, r.tier, r.conflict])));
check("19. approved policy and formal decision rank first", by("DOC-9701").tier === 1 && by("OD-9701").tier === 1 && rows[0].tier === 1);
check("19. a draft is labelled as not approved", by("DOC-9703").tier === 5 && /not approved/.test(by("DOC-9703").tier_label));
check("19. a superseded document is last and labelled", by("DOC-9704").tier === 7 && /do not rely/.test(by("DOC-9704").tier_label));
check("sources never list a record the person can't open", !by("DOC-9705") && (await src("founder")).some((r) => r.id === "DOC-9705"));
check("a hidden or invented source can't be cited", /not available: DOC-9705/.test(await err(() => ask("apprentice", "TSK-9707", Q, { sources: [{ type: "document", id: "DOC-9705" }] })) ?? "")
  && /not available: DOC-0000/.test(await err(() => ask("apprentice", "TSK-9707", Q, { sources: [{ type: "document", id: "DOC-0000" }] })) ?? ""));

// 20. Search.
const find = async (who, q, tsq, o = {}) => (await as(who, "select entity_id from public.os_search(p_q => $1, p_tsq => $2, p_state => $3, p_limit => 50)", [q, tsq, o.state ?? null])).map((r) => r.entity_id);
check("20. search finds a task by the review feedback on it", (await find("associate", "contact name partner", "contact:* & name:* & partner:*")).includes("TSK-9702"));
check("20. search finds approved documents by that word", (await find("associate", "approved outreach policy", "approved:* & outreach:* & policy:*")).includes("DOC-9701"));
check("20. tasks in review are a search state", (await find("associate", "", null, { state: "review" })).includes("TSK-9701"));
check("20. review text stays hidden from people who can't see the task", !(await find("elco", "contact name partner", "contact:* & name:* & partner:*")).includes("TSK-9702"));

// Reporting.
const m = (await as("founder", "select public.os_qc_metrics(current_date - 1, current_date + 1) as m"))[0].m;
check("metrics separate direct from reviewed work", m.direct_done >= 1 && m.review_done >= 5 && m.accepted >= 5 && m.revised === 1 && m.escalated === 1 && m.overdue === 1 && m.reopened === 1, JSON.stringify(m));
check("metrics name the waiting reviewer", m.pending_by_reviewer.some((x) => x.person_id === P.manager && x.overdue === 1));
check("managers get the report, associates don't", !!(await as("manager", "select public.os_qc_metrics(current_date - 1, current_date) as m"))[0].m && /founders and managers/.test(await err(() => as("associate", "select public.os_qc_metrics(current_date, current_date)")) ?? ""));

await db.query("rollback");
await db.end();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
