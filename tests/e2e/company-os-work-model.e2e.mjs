// Company OS work model end-to-end: the Assignments & Reports hub (tabs, period navigation, filters, legacy links,
// 360 px without sideways scroll), task proposals with the duplicate check and required fields, manager approval and
// planning suggestions, period reports, the feedback decision matrix (founders edit, members can't read), partner
// deliverables and the follow-up reminder.
//
// Runs on the stack in tests/e2e/company-os/README.md with every Company OS migration applied (20270101000000-20270103000000
// included). On Windows set E2E_PSQL to psql.exe and PGPORT to the scratch cluster's port; elsewhere `sudo -u postgres psql`.
// Usage: node tests/e2e/company-os-work-model.e2e.mjs [screenshot dir]
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const OUT = process.argv[2] || "./os-e2e-shots";
mkdirSync(OUT, { recursive: true });
const OS = "http://os.localhost:3000";
const GW = "http://localhost:54399";
const MIGRATIONS = process.env.E2E_MIGRATIONS || join(dirname(fileURLToPath(import.meta.url)), "..", "..", "supabase", "migrations");
let pass = 0, fail = 0;
const check = (name, cond, detail = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail ? ` -> ${detail}` : ""}`); };
const sql = (q) => (process.env.E2E_PSQL
  ? execFileSync(process.env.E2E_PSQL, ["-h", "127.0.0.1", "-U", "postgres", "-d", "os_e2e", "-tAqc", q], { encoding: "utf8" })
  : execFileSync("sudo", ["-u", "postgres", "psql", "-d", "os_e2e", "-tAqc", q], { encoding: "utf8" })).trim();
const sqlFile = (f) => (process.env.E2E_PSQL
  ? execFileSync(process.env.E2E_PSQL, ["-h", "127.0.0.1", "-U", "postgres", "-d", "os_e2e", "-v", "ON_ERROR_STOP=1", "-q", "-f", f], { encoding: "utf8" })
  : execFileSync("sudo", ["-u", "postgres", "psql", "-d", "os_e2e", "-v", "ON_ERROR_STOP=1", "-q", "-f", f], { encoding: "utf8" }));

// ── Seed: a founder, a Growth manager and member, a Creative member, a Business manager; work in December 2026 ────────
sql(`insert into public.os_people (id, full_name, org_role, status, google_account) values
    ('PPL-0001', 'Founder Test', 'founder', 'active', 'founder@ielsco.test'),
    ('PPL-0051', 'Gina Growth Manager', 'manager', 'active', 'wm.growthlead@ielsco.test'),
    ('PPL-0052', 'Gilang Growth Member', 'member', 'active', 'wm.growth@ielsco.test'),
    ('PPL-0053', 'Cici Creative', 'member', 'active', 'wm.creative@ielsco.test'),
    ('PPL-0054', 'Bima Business Manager', 'manager', 'active', 'wm.business@ielsco.test')
  on conflict (id) do update set status = 'active', sessions_revoked_at = null, org_role = excluded.org_role, google_account = excluded.google_account;
  insert into public.os_person_companies values ('PPL-0001','HQ'),('PPL-0001','IEL'),('PPL-0051','HQ'),('PPL-0051','IEL'),('PPL-0052','HQ'),('PPL-0052','IEL'),('PPL-0053','IEL'),('PPL-0054','HQ'),('PPL-0054','IEL') on conflict do nothing;
  insert into public.os_person_divisions values ('PPL-0051','DIV-03',true),('PPL-0052','DIV-03',false),('PPL-0053','DIV-04',false),('PPL-0054','DIV-06',true) on conflict do nothing;
  insert into public.os_tour_progress (person_id, tour_key, step, status)
    select p, t, 0, 'skipped' from unnest(array['PPL-0001','PPL-0051','PPL-0052','PPL-0053','PPL-0054']) p, unnest(array['associate','manager']) t
    on conflict (person_id, tour_key) do update set status = 'skipped';
  delete from public.os_plan_decisions where division_id = 'DIV-03';
  delete from public.os_period_reports where person_id in ('PPL-0051','PPL-0052');
  insert into public.os_objectives (id, company_code, division_id, title, period, owner_person_id, status) values
    ('OBJ-0901', 'IEL', 'DIV-03', 'Grow Elco sign-ups from schools', '2026-Q4', 'PPL-0051', 'Active') on conflict (id) do update set status = 'Active';
  insert into public.os_projects (id, company_code, division_id, name, owner_person_id, status) values
    ('PRJ-0901', 'IEL', 'DIV-03', 'School ambassador pilot', 'PPL-0051', 'Active') on conflict (id) do update set status = 'Active';
  delete from public.os_tasks where title like 'WM %';
  select public.os_work_flow(true);
  insert into public.os_tasks (company_code, division_id, title, owner_person_id, status, due_date, work_category, effort, project_id, completed_at, purpose, expected_outcome) values
    ('IEL', 'DIV-03', 'WM Weekly Instagram performance recap', 'PPL-0052', 'Done', '2026-12-05', 'recurring', 'S', null, '2026-12-05T09:00:00+07', 'Know what worked', 'A recap'),
    ('IEL', 'DIV-03', 'WM School ambassador outreach list', 'PPL-0052', 'In Progress', '2026-12-18', 'project', 'M', null, null, 'Recruit ambassadors', 'A list of 40 schools'),
    ('IEL', 'DIV-03', 'WM Teacher webinar slides', 'PPL-0052', 'Blocked', '2026-12-10', 'strategic', 'L', null, null, 'Webinar', 'Slides'),
    ('IEL', 'DIV-03', 'WM November content audit', 'PPL-0052', 'Done', '2026-11-28', 'project', 'M', null, '2026-11-27T09:00:00+07', 'Audit', 'Audit doc')
    on conflict do nothing;
  select public.os_work_flow(false);`);
sql(`update public.os_tasks set blocker = 'Waiting for the school list from Business' where title = 'WM Teacher webinar slides'`);
// The six report tasks with their production ids, then the matrix seed again (idempotent) so it has rows to join.
sql(`insert into public.os_tasks (id, company_code, division_id, title, owner_person_id, status, kind, due_date) values
  ('TSK-0256','HQ','DIV-03','Division Workflow report: Growth','PPL-0051','In Review','report','2026-11-30'),('TSK-0257','HQ','DIV-10','Division Workflow report: Marketing',null,'In Review','report','2026-11-30'),
  ('TSK-0258','HQ','DIV-04','Division Workflow report: Creative',null,'In Progress','report','2026-11-30'),('TSK-0259','HQ','DIV-02','Division Workflow report: Operations',null,'In Review','report','2026-11-30'),
  ('TSK-0260','HQ','DIV-05','Division Workflow report: People',null,'In Progress','report','2026-11-30'),('TSK-0261','HQ','DIV-06','Division Workflow report: Business','PPL-0054','In Review','report','2026-11-30')
  on conflict (id) do nothing`);
sqlFile(join(MIGRATIONS, "20270101000000_company_os_feedback_matrix.sql"));
sqlFile(join(MIGRATIONS, "20270103000000_company_os_content_results.sql"));
const oppId = "OPP-0901";
// The readiness gate (os_partnerships_c_lifecycle) is not what this test is about: seed past it.
sql(`delete from public.os_partnerships where id = '${oppId}';
  alter table public.os_partnerships disable trigger os_partnerships_c_lifecycle;
  insert into public.os_partnerships (id, company_code, division_id, organisation, owner_person_id, lifecycle_stage) values ('${oppId}', 'IEL', 'DIV-06', 'WM Partner School', 'PPL-0054', 'approached');
  alter table public.os_partnerships enable trigger os_partnerships_c_lifecycle;`);
check("a partner recorded at Approached gets a follow-up 7 days out", sql(`select follow_up_date - (now() at time zone 'Asia/Jakarta')::date from public.os_partnerships where id = '${oppId}'`) === "7");
sql(`update public.os_partnerships set follow_up_date = (now() at time zone 'Asia/Jakarta')::date where id = '${oppId}'`);

const browser = await chromium.launch();
async function signIn(google, viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await fetch(`${GW}/__test/next-google`, { method: "POST", body: JSON.stringify({ verified: true, ...google }) });
  await page.goto(`${OS}/os/login`);
  await page.getByTestId("os-google-signin").click();
  await page.waitForURL((u) => !u.pathname.startsWith("/os/auth/"), { timeout: 30000 });
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  return { ctx, page };
}
const settle = (page) => page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {}).then(() => page.waitForTimeout(800));
const go = async (page, path) => { await page.goto(`${OS}${path}`); await settle(page); };

// ── 1. Member: hub, period navigation, My Work, proposing a task ─────────────────────────────────────────────────────
const member = await signIn({ email: "wm.growth@ielsco.test" });
{
  const { page } = member;
  await go(page, "/os/assignments?view=reports");
  check("old ?view=reports links open Reports for November 2026", /tab=reports/.test(page.url()) && /p=2026-11/.test(page.url()), page.url());
  check("…the five tabs are there", (await page.getByRole("navigation", { name: "Assignments and reports" }).innerText()).replace(/\s+/g, " ").includes("Overview My Work Assignments Reports Reviews"));
  await go(page, "/os/assignments?tab=mine&p=2026-12");
  const mine = await page.getByTestId("os-my-work").innerText();
  check("My Work lists December's work, not November's", mine.includes("WM School ambassador outreach list") && !mine.includes("WM November content audit"), mine.slice(0, 300));
  await page.getByRole("button", { name: "Previous month" }).click(); await settle(page);
  check("previous month moves the URL and the list to November", /p=2026-11/.test(page.url()) && (await page.getByTestId("os-my-work").innerText()).includes("WM November content audit"));
  await page.getByLabel("Month", { exact: true }).selectOption("2026-12"); await settle(page);
  await page.getByRole("group", { name: "Weeks in this month" }).getByRole("button").nth(2).click(); await settle(page);
  check("a week chip switches to that ISO week", /p=2026-W\d\d/.test(page.url()), page.url());
  await page.getByRole("button", { name: "This week" }).click().catch(() => {}); await settle(page);
  check("'This week' jumps to the current week and marks it", (await page.getByTestId("os-period-selector").innerText()).includes("Current"));
  await go(page, "/os/assignments?tab=mine&p=2026-12");
  await page.screenshot({ path: `${OUT}/wm-01-my-work.png`, fullPage: true });

  await page.getByTestId("os-propose-task").click();
  await page.getByTestId("os-task-title").fill("WM School ambassador outreach list for Jakarta");
  await page.waitForTimeout(400);
  check("the duplicate check flags the similar open task", (await page.getByTestId("os-task-duplicates").innerText()).includes("WM School ambassador outreach list"));
  check("…and lists what is still needed", (await page.getByTestId("os-task-missing").innerText()).includes("purpose"));
  await page.getByTestId("os-task-save").click(); await page.waitForTimeout(300);
  check("saving is refused until the fields are filled", sql(`select count(*) from public.os_tasks where title = 'WM School ambassador outreach list for Jakarta'`) === "0");
  await page.getByTestId("os-task-title").fill("WM Jakarta school visit plan");
  await page.getByTestId("os-task-purpose").fill("Schools in Jakarta asked for a visit before term starts");
  await page.getByTestId("os-task-outcome").fill("A visit plan with 5 schools and dates");
  await page.getByLabel("Linked objective").selectOption("OBJ-0901");
  await page.getByLabel("Category").selectOption("project");
  await page.getByLabel("Effort").selectOption("M");
  await page.getByTestId("os-task-due").fill("2026-12-22");
  await page.screenshot({ path: `${OUT}/wm-02-propose-task.png`, fullPage: true });
  await page.getByTestId("os-task-save").click();
  await page.waitForURL(/\/os\/tasks\/TSK-\d+/, { timeout: 15000 });
  const row = sql(`select proposal_state || ':' || origin || ':' || work_category || ':' || effort || ':' || objective_id from public.os_tasks where title = 'WM Jakarta school visit plan'`);
  check("a member's own task is stored as a proposal from Self", row === "proposed:self:project:M:OBJ-0901", row);

  await go(page, "/os/improvements");
  check("a member cannot read the feedback matrix", (await page.getByText("Nothing matches, or you don't have access").count()) === 1);
}

// ── 2. Growth manager: Overview, workload, planning, approving the proposal ─────────────────────────────────────────
const lead = await signIn({ email: "wm.growthlead@ielsco.test" });
{
  const { page } = lead;
  await go(page, "/os/assignments?p=2026-12");
  check("Overview shows the Company OS or chat rule", await page.getByTestId("os-or-chat-rule").isVisible());
  const wl = await page.getByTestId("os-team-workload").innerText();
  check("team workload lists the member with points and a capacity band", wl.includes("Gilang") && /capacity/i.test(wl), wl.slice(0, 300));
  await page.screenshot({ path: `${OUT}/wm-03-overview.png`, fullPage: true });
  await page.getByTestId("os-plan-open").first().click(); await settle(page);
  const sug = await page.getByTestId("os-plan-suggestions").innerText();
  check("planning suggests work for the idle project and the blocked task", sug.includes("School ambassador pilot") && sug.includes("Unblock: WM Teacher webinar slides"), sug.slice(0, 400));
  check("…nothing was created by opening it", sql(`select count(*) from public.os_tasks where title like 'Plan the next deliverable%'`) === "0");
  await page.screenshot({ path: `${OUT}/wm-04-plan.png`, fullPage: true });
  const projectSug = page.getByTestId("os-plan-suggestion").filter({ hasText: "School ambassador pilot" });
  await projectSug.getByRole("button", { name: "Defer 2 weeks" }).click(); await settle(page);
  check("deferring records a planning decision and hides the suggestion", sql(`select state from public.os_plan_decisions where division_id = 'DIV-03' and suggestion_key = 'project:PRJ-0901'`) === "deferred"
    && !(await page.getByTestId("os-plan-suggestions").innerText()).includes("School ambassador pilot"));
  await page.keyboard.press("Escape"); await settle(page);

  await go(page, "/os/assignments?tab=reviews&p=2026-12");
  const props = page.getByTestId("os-proposals");
  check("the proposal waits in Reviews with its purpose", (await props.innerText()).includes("WM Jakarta school visit plan") && (await props.innerText()).includes("before term starts"));
  await page.screenshot({ path: `${OUT}/wm-05-reviews.png`, fullPage: true });
  await props.getByTestId("os-proposal-approve").first().click(); await settle(page);
  check("approving it makes it count", sql(`select proposal_state from public.os_tasks where title = 'WM Jakarta school visit plan'`) === "approved");
  check("…and tells the member", sql(`select count(*) from public.os_notifications where person_id = 'PPL-0052' and title ilike '%approved%'`) !== "0");

  await go(page, "/os/improvements");
  check("a manager reads the matrix with the original feedback", /original feedback/i.test(await page.getByTestId("os-improvements").innerText()));
  check("…but cannot change decisions", (await page.getByLabel("Decision for IMP-0001").count()) === 0);
}

// ── 3. Period report: member writes and submits, manager acknowledges ──────────────────────────────────────────────
{
  const { page } = member;
  await go(page, "/os/assignments?tab=reports&p=2026-12");
  const rep = page.getByTestId("os-period-report");
  check("the report starts from recorded work", (await rep.innerText()).includes("WM Weekly Instagram performance recap") && (await rep.innerText()).includes("Waiting for the school list"));
  await rep.getByLabel("Accomplishments: what mattered").fill("Recap habit is weekly now; ambassador list half done.");
  await rep.getByLabel("Support needed").fill("School list from Business by Friday.");
  await page.getByTestId("os-period-report-submit").click(); await settle(page);
  check("the report is submitted", sql(`select status from public.os_period_reports where person_id = 'PPL-0052' and period_key = '2026-12'`) === "submitted");
  await page.screenshot({ path: `${OUT}/wm-06-report.png`, fullPage: true });
}
{
  const { page } = lead;
  await go(page, "/os/assignments?tab=reports&p=2026-12");
  await page.getByRole("button", { name: "Acknowledge" }).first().click(); await settle(page);
  check("the manager acknowledges it", sql(`select status from public.os_period_reports where person_id = 'PPL-0052' and period_key = '2026-12'`) === "acknowledged");
}

// ── 4. Founder: the matrix is editable, but the managers' words are not ──────────────────────────────────────────────
const founder = await signIn({ email: "founder@ielsco.test", aal2: true });
{
  const { page } = founder;
  await go(page, "/os/improvements");
  const n = await page.getByTestId("os-improvement").count();
  check("all 38 suggestions are in the matrix", n === 38, String(n));
  await page.screenshot({ path: `${OUT}/wm-07-matrix.png`, fullPage: false });
  const first = sql(`select id from public.os_improvement_items order by item_key limit 1`);
  await page.getByLabel(`Decision for ${first}`).selectOption("later"); await settle(page);
  check("a founder changes a decision and it is stamped", sql(`select decision || ':' || (decided_by is not null) from public.os_improvement_items where id = '${first}'`) === "later:true");
}

// ── 5. Business manager: follow-up reminder and partner deliverables ────────────────────────────────────────────────
const biz = await signIn({ email: "wm.business@ielsco.test" });
{
  const { page } = biz;
  await go(page, "/os/assignments");
  await page.getByTestId("os-notifications").first().click(); await settle(page);
  check("the due follow-up is in Needs attention", (await page.getByTestId("os-notifications-panel").innerText()).includes("Follow up with WM Partner School"));
  await page.keyboard.press("Escape");
  await go(page, `/os/partnerships?open=${oppId}`);
  const box = page.getByTestId("os-partner-deliverables");
  await box.waitFor({ timeout: 15000 });
  await box.getByLabel("Deliverable").fill("Two Instagram posts about the partnership");
  await box.getByLabel("Due date").fill("2026-12-20");
  await page.getByTestId("os-deliverable-add").click(); await settle(page);
  check("a deliverable is recorded with an owner and date", sql(`select direction || ':' || owner_person_id || ':' || due_date from public.os_partnership_deliverables where partnership_id = '${oppId}'`) === "to_partner:PPL-0054:2026-12-20");
  await box.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/wm-08-deliverables.png`, fullPage: false });
}

// ── 6. Scorecard: manager drafts and finalises from evidence, the member adds context and acknowledges ─────────────────
sql(`delete from public.os_scorecards where person_id = 'PPL-0052'`);
{
  const { page } = lead;
  await go(page, "/os/performance?who=PPL-0052&m=2026-12");
  const sc = page.getByTestId("os-scorecard");
  await sc.waitFor({ timeout: 15000 });
  const txt = await sc.innerText();
  check("the draft shows evidence and confidence per dimension", txt.includes("due items finished") && /confidence/i.test(txt), txt.slice(0, 300));
  check("…Impact waits for the manager instead of guessing", txt.includes("Needs the manager's judgement"));
  check("…and the SWOT says so where there is no evidence", (await page.getByTestId("os-swot").innerText()).includes("Insufficient evidence"));
  for (const [label, v] of [["Delivery score", "80"], ["Quality score", "75"], ["Impact score", "70"], ["Ownership score", "72"], ["Collaboration score", "65"], ["Learning score", "60"]]) await page.getByLabel(label).fill(v);
  await page.getByLabel("Reviewer summary").fill("Good follow-through on the recap; get the school list unblocked earlier.");
  await page.screenshot({ path: `${OUT}/wm-10-scorecard-manager.png`, fullPage: true });
  await page.getByTestId("os-scorecard-finalise").click(); await settle(page);
  check("the manager finalises an Associate's scorecard", sql(`select status || ':' || overall || ':' || band from public.os_scorecards where person_id = 'PPL-0052' and month = '2026-12-01'`) === "finalised:73:On Track",
    sql(`select status || ':' || overall || ':' || band from public.os_scorecards where person_id = 'PPL-0052'`));
}
{
  const { page } = member;
  await go(page, "/os/performance");
  check("the member has no readiness tab", (await page.getByTestId("os-readiness-tab").count()) === 0);
  await go(page, "/os/performance?m=2026-12");
  await page.getByLabel("Context").fill("Two weeks waiting for the school list from Business.");
  await page.getByTestId("os-scorecard-ack").click(); await settle(page);
  check("the member adds context and acknowledges", sql(`select status || ':' || (person_context is not null) from public.os_scorecards where person_id = 'PPL-0052' and month = '2026-12-01'`) === "acknowledged:true");
  await page.screenshot({ path: `${OUT}/wm-11-scorecard-member.png`, fullPage: true });
  await go(page, "/os/performance?who=PPL-0051&m=2026-12");
  check("a member cannot open their manager's scorecard", !(await page.getByTestId("os-scorecard").innerText()).includes("Reviewer:") && sql(`select count(*) from public.os_scorecards where person_id = 'PPL-0051'`) === "0");
}
{
  const { page } = founder;
  await go(page, "/os/performance?tab=readiness&m=2026-12");
  const r = await page.getByTestId("os-readiness").innerText();
  check("founders see the readiness simulation, with no amounts", r.includes("Simulation only") && r.includes("Gilang") && r.includes("1 finalised month") && !/Rp|IDR|USD/.test(r), r.slice(0, 300));
  await page.screenshot({ path: `${OUT}/wm-12-readiness.png`, fullPage: true });
}
{
  const { page } = member;
  await go(page, "/os/assignments");
  check("the tour can point at Assignments and My performance", (await page.locator('[data-tour="assignments"]').count()) > 0 && (await page.locator('[data-tour="performance"]').count()) > 0);
  await go(page, "/os/help?a=work-model");
  check("Help explains how work fits together", (await page.getByText("How work fits together").count()) > 0);
}

// ── 7. 360 px: no sideways scrolling, cards instead of the wide table ───────────────────────────────────────────────
const phone = await signIn({ email: "wm.growthlead@ielsco.test" }, { width: 360, height: 780 });
{
  const { page } = phone;
  for (const tab of ["overview", "mine", "assignments", "reports", "reviews"]) {
    await go(page, `/os/assignments?tab=${tab}&p=2026-12`);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(`360 px ${tab}: nothing scrolls sideways`, over <= 1, String(over));
  }
  await go(page, "/os/assignments?p=2026-12");
  await page.screenshot({ path: `${OUT}/wm-09-mobile.png`, fullPage: true });
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
