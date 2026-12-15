// Company OS quality control end-to-end: Done without asking anyone; a review with a specific question; the manager's
// queue, notification, revision and acceptance; a manager's question to both founders; a task that needs review before
// done; sources of truth with a draft labelled and a conflict shown; the queues, quality figures and search. 360 px too.
//
// Runs on the stack in tests/e2e/company-os/README.md with every Company OS migration applied (20270106100000 included).
// On Windows set E2E_PSQL to psql.exe and PGPORT to the scratch cluster's port; elsewhere `sudo -u postgres psql`.
// Usage: node tests/e2e/company-os-qc.e2e.mjs [screenshot dir]
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const OUT = process.argv[2] || "./os-e2e-shots";
mkdirSync(OUT, { recursive: true });
const OS = process.env.E2E_OS || "http://os.localhost:3000";
const GW = process.env.E2E_GW || "http://localhost:54399";
let pass = 0, fail = 0;
const check = (name, cond, detail = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail ? ` -> ${detail}` : ""}`); };
const sql = (q) => (process.env.E2E_PSQL
  ? execFileSync(process.env.E2E_PSQL, ["-h", "127.0.0.1", "-U", "postgres", "-d", "os_e2e", "-tAqc", q], { encoding: "utf8" })
  : execFileSync("sudo", ["-u", "postgres", "psql", "-d", "os_e2e", "-tAqc", q], { encoding: "utf8" })).trim();

// ── Seed (idempotent): two founders, a Growth manager and member, their tasks, and records to cite ────────────────────
sql(`insert into public.os_people (id, full_name, short_name, org_role, status, google_account) values
    ('PPL-0001', 'Founder Test', null, 'founder', 'active', 'founder@ielsco.test'),
    ('PPL-0002', 'Second Founder', 'Sena', 'founder', 'active', 'founder2@ielsco.test'),
    ('PPL-0051', 'Gina Growth Manager', 'Gina', 'manager', 'active', 'wm.growthlead@ielsco.test'),
    ('PPL-0052', 'Gilang Growth Member', 'Gilang', 'member', 'active', 'wm.growth@ielsco.test')
  on conflict (id) do update set status = 'active', sessions_revoked_at = null, org_role = excluded.org_role, google_account = excluded.google_account, short_name = excluded.short_name;
  insert into public.os_person_companies select p, c from unnest(array['PPL-0001','PPL-0002','PPL-0051','PPL-0052']) p, unnest(array['HQ','IEL']) c on conflict do nothing;
  insert into public.os_person_divisions values ('PPL-0051','DIV-03',true),('PPL-0052','DIV-03',false) on conflict do nothing;
  insert into public.os_tour_progress (person_id, tour_key, step, status)
    select p, t, 0, 'skipped' from unnest(array['PPL-0001','PPL-0002','PPL-0051','PPL-0052']) p, unnest(array['associate','manager']) t
    on conflict (person_id, tour_key) do update set status = 'skipped';
  delete from public.os_notifications where entity_id like 'TSK-096%';
  delete from public.os_tasks where id like 'TSK-096%';
  insert into public.os_projects (id, company_code, division_id, name, description, owner_person_id, status, sensitivity) values
    ('PRJ-0961', 'IEL', 'DIV-03', 'Q1 school campaign', 'Campaign for partner schools', 'PPL-0051', 'Active', 'Internal') on conflict (id) do update set status = 'Active';
  insert into public.os_documents (id, title, company_code, division_id, doc_type, status, sensitivity, owner_person_id, drive_file_id, drive_mime_type) values
    ('DOC-0961', 'Q1 campaign plan', 'IEL', 'DIV-03', 'PLN', 'Approved', 'Internal', 'PPL-0051', 'e2e-file-0961', 'application/pdf'),
    ('DOC-0962', 'Q1 campaign plan, revised budget', 'IEL', 'DIV-03', 'PLN', 'Approved', 'Internal', 'PPL-0051', 'e2e-file-0962', 'application/pdf'),
    ('DOC-0963', 'Campaign tone ideas', 'IEL', 'DIV-03', 'REF', 'Draft', 'Internal', 'PPL-0052', 'e2e-file-0963', 'application/pdf') on conflict (id) do nothing;
  insert into public.os_document_links (document_id, entity_type, entity_id) select d, 'project', 'PRJ-0961' from unnest(array['DOC-0961','DOC-0962','DOC-0963']) d on conflict do nothing;
  insert into public.os_tasks (id, company_code, division_id, project_id, title, description, owner_person_id, status, priority, due_date, kind, review_required) values
    ('TSK-0961', 'IEL', 'DIV-03', 'PRJ-0961', 'Update the school contact list', null, 'PPL-0052', 'In Progress', 'P3 Normal', current_date + 3, 'task', false),
    ('TSK-0962', 'IEL', 'DIV-03', 'PRJ-0961', 'Campaign content brief', 'Brief for the January posts', 'PPL-0052', 'In Progress', 'P2 High', current_date + 3, 'task', false),
    ('TSK-0963', 'IEL', 'DIV-03', 'PRJ-0961', 'Choose the campaign direction', null, 'PPL-0051', 'In Progress', 'P1 Critical', current_date + 5, 'task', false),
    ('TSK-0964', 'IEL', 'DIV-03', 'PRJ-0961', 'Publish the parent consent wording', null, 'PPL-0052', 'In Progress', 'P2 High', current_date + 5, 'task', true);
  update public.os_tasks set reviewer_person_id = 'PPL-0051' where id = 'TSK-0964';`);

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
  return page;
}
const settle = (page, ms = 600) => page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {}).then(() => page.waitForTimeout(ms));
const go = async (page, path) => { await page.goto(`${OS}${path}`); await settle(page); };
const status = (page) => page.getByLabel("Status", { exact: true }).first();
const notes = (person, task, kind) => Number(sql(`select count(*) from public.os_notifications where person_id = '${person}' and entity_id = '${task}'${kind ? ` and kind = '${kind}'` : ""}`));
const state = (id) => sql(`select status || '|' || review_state || '|' || coalesce(completion_path, '-') from public.os_tasks where id = '${id}'`);

const member = await signIn({ email: "wm.growth@ielsco.test" });
const manager = await signIn({ email: "wm.growthlead@ielsco.test" });

// ── 1. Direct Done ───────────────────────────────────────────────────────────────────────────────────────────────────
await go(member, "/os/tasks/TSK-0961");
await status(member).selectOption("Done"); await member.getByTestId("os-review-panel").getByText("Done directly").waitFor({ timeout: 15000 }).catch(() => {});
check("a member sets their task to Done with no approval", state("TSK-0961") === "Done|none|direct", state("TSK-0961"));
check("…nobody is notified", notes("PPL-0051", "TSK-0961") === 0 && notes("PPL-0001", "TSK-0961") === 0);
check("…and the task says who finished it and how", (await member.getByTestId("os-review-panel").innerText()).includes("Done directly") && (await member.locator("aside").last().innerText()).includes("marked done by Gilang"));

// ── 2. Request review from the status menu ───────────────────────────────────────────────────────────────────────────
await go(member, "/os/tasks/TSK-0962");
const src = await member.getByTestId("os-sources").innerText();
check("the task lists its sources of truth", src.includes("Q1 campaign plan") && src.includes("Q1 school campaign"), src.slice(0, 400));
check("two approved plans that disagree are shown as a conflict", await member.getByTestId("os-source-conflict").count() > 0, src.slice(0, 400));
await status(member).selectOption("In Review"); await member.getByTestId("os-qc-form").waitFor();
check("choosing In Review opens the request form", state("TSK-0962").startsWith("In Progress"));
await settle(member, 300);
const rv = await member.getByTestId("os-qc-reviewers").innerText();
check("the member's manager is suggested", rv.includes("Gina") && rv.includes("Suggested"), rv);
await member.screenshot({ path: `${OUT}/qc-01-request.png` });
await member.getByTestId("os-qc-question").fill("Please review");
await member.getByTestId("os-qc-send").click();
check("“Please review” is refused with a reason", await member.getByText("Be specific: what should the reviewer check or decide?").count() > 0);
const Q = "Does this brief follow the approved Q1 campaign plan?";
await member.getByTestId("os-qc-question").fill(Q);
await member.getByTestId("os-qc-completed").fill("Wrote the brief for four January posts.");
await member.getByTestId("os-qc-link").fill("https://docs.google.com/document/d/e2e-brief/edit");
await member.getByTestId("os-qc-send").click(); await member.getByTestId("os-review-open").waitFor({ timeout: 10000 }).catch(() => {}); await settle(member);
check("a specific question sends the task to In Review", state("TSK-0962") === "In Review|submitted|-", state("TSK-0962"));
check("the manager gets exactly one notification", notes("PPL-0051", "TSK-0962", "review_requested") === 1);
check("no founder is notified about a member's question", notes("PPL-0001", "TSK-0962") + notes("PPL-0002", "TSK-0962") === 0);
check("the requester sees the question, not review buttons", (await member.getByTestId("os-review-question").innerText()) === Q && await member.getByTestId("os-review-approve").count() === 0);
await member.reload(); await settle(member);
check("a refresh sends nothing again", notes("PPL-0051", "TSK-0962") === 1);
await status(member).selectOption("Done"); await settle(member, 300);
check("the requester can't finish it while it is in review", state("TSK-0962").startsWith("In Review"));

// ── 3. The manager reviews ───────────────────────────────────────────────────────────────────────────────────────────
await go(manager, "/os");
await manager.getByTestId("os-notifications").first().click(); await settle(manager, 300);
const note = manager.getByTestId("os-notifications-panel").getByRole("link").filter({ hasText: "Campaign content brief" }).first();
check("the notification carries the question", (await note.innerText()).includes(Q), await note.innerText().catch(() => ""));
await note.click(); await manager.waitForURL(/TSK-0962/); await settle(manager);
check("…and opens the task", manager.url().includes("/os/tasks/TSK-0962"));
await go(manager, "/os/assignments?tab=reviews");
const inbox = await manager.getByTestId("os-qc-queues").innerText();
check("the review queue shows question, task, project and requester", [Q, "Campaign content brief", "Q1 school campaign", "Gilang"].every((x) => inbox.includes(x)), inbox.slice(0, 500));
await manager.screenshot({ path: `${OUT}/qc-02-manager-queue.png` });
await manager.getByTestId("os-review-waiting").filter({ hasText: Q }).first().click(); await manager.waitForURL(/TSK-0962/); await settle(manager);
await manager.screenshot({ path: `${OUT}/qc-03-review.png`, fullPage: true });
await manager.getByTestId("os-review-revise").click(); await settle(manager, 300);
check("a revision needs feedback", (await manager.getByTestId("os-review-form").innerText()).includes("Say what needs to change"));
await manager.getByTestId("os-review-comment").fill("Post 3 uses the old price. Use the price in the approved plan.");
await manager.getByTestId("os-source-picker").locator("summary").click(); await settle(manager, 300);
await manager.getByTestId("os-source-picker").getByLabel(/Q1 campaign plan Approved|Q1 campaign plan/).first().check();
await manager.getByTestId("os-review-revise").click(); await settle(manager);
check("the task goes back to the member with the feedback", state("TSK-0962").startsWith("In Progress|"), state("TSK-0962"));
check("the member is told once", notes("PPL-0052", "TSK-0962", "review_decided") === 1);
await go(member, "/os/tasks/TSK-0962");
await member.getByTestId("os-review-past").locator("summary").click();
const past = await member.getByTestId("os-review-past").innerText();
check("the member reads the feedback and the cited source", past.includes("old price") && /DOC-096[12]/.test(past), past);
await member.getByTestId("os-qc-open").click(); await settle(member, 300);
await member.getByTestId("os-qc-question").fill("Is post 3 right now that it uses the approved price?");
await member.getByTestId("os-qc-send").click(); await settle(member);
await go(manager, "/os/tasks/TSK-0962");
await manager.getByTestId("os-review-comment").fill("Yes, go ahead.");
await manager.getByTestId("os-review-approve").click(); await settle(manager);
check("accepting completes the task through review", state("TSK-0962") === "Done|approved|review", state("TSK-0962"));
await manager.getByTestId("os-review-log").locator("summary").click();
const log = await manager.getByTestId("os-review-log").innerText();
check("the history keeps both rounds", log.includes("requested a revision") && log.includes("accepted it after review"), log);

// ── 4. A manager asks both founders ──────────────────────────────────────────────────────────────────────────────────
await go(manager, "/os/tasks/TSK-0963?review=1"); await manager.getByTestId("os-qc-form").waitFor(); await settle(manager, 300);
const fr = manager.getByTestId("os-qc-reviewers");
check("a manager's request suggests both founders", await fr.getByRole("checkbox").evaluateAll((els) => els.filter((e) => e.checked).length) === 2, await fr.innerText());
await manager.getByTestId("os-qc-question").fill("Should the January campaign lead with scholarships or with the school visits?");
await manager.getByLabel("How is it decided?").selectOption("any");
await manager.screenshot({ path: `${OUT}/qc-04-founders.png` });
await manager.getByTestId("os-qc-send").click(); await settle(manager);
check("both founders get one notification each", notes("PPL-0001", "TSK-0963", "review_requested") === 1 && notes("PPL-0002", "TSK-0963", "review_requested") === 1);
const founder = await signIn({ email: "founder@ielsco.test", aal2: true });
await go(founder, "/os/assignments?tab=reviews");
const fq = await founder.getByTestId("os-qc-queues").innerText();
check("the founder queue shows the request and the other founder's status", fq.includes("Founder review") && fq.includes("scholarships or with the school visits") && fq.includes("Sena: no response yet"), fq.slice(0, 600));
check("a founder sees every open review", fq.includes("All open"));
await founder.getByTestId("os-qc-metrics").locator("summary").click(); await settle(founder);
const figures = await founder.getByTestId("os-qc-metrics").innerText();
check("quality figures come with careful wording", figures.includes("Done directly") && figures.includes("unclear instructions"), figures.slice(0, 300));
await founder.screenshot({ path: `${OUT}/qc-05-founder-queue.png`, fullPage: true });
await go(founder, "/os/tasks/TSK-0963");
await founder.getByTestId("os-review-comment").fill("Lead with scholarships; visits in February.");
await founder.getByTestId("os-review-answer").click(); await founder.getByTestId("os-review-answer-back").click(); await settle(founder);
check("a founder can answer and hand the task back", state("TSK-0963").startsWith("In Progress|"), state("TSK-0963"));
check("the manager hears the answer", notes("PPL-0051", "TSK-0963", "review_decided") === 1);

// ── 5. Needs review before done ──────────────────────────────────────────────────────────────────────────────────────
await go(member, "/os/tasks/TSK-0964");
check("the task says a review is required", (await member.getByTestId("os-review-panel").innerText()).includes("Review required before done"));
await status(member).selectOption("Done"); await member.getByTestId("os-qc-form").waitFor({ timeout: 5000 }).catch(() => {});
check("Done opens the review request instead", await member.getByTestId("os-qc-form").count() === 1 && state("TSK-0964").startsWith("In Progress"));
await member.getByTestId("os-qc-completed").fill("Final wording is in the document.");
await member.getByTestId("os-qc-send").click(); await settle(member);
check("a mandatory review can be sent with what was completed", state("TSK-0964").startsWith("In Review|submitted"), state("TSK-0964"));
await member.getByTestId("os-review-withdraw").click();
await member.getByLabel("Reason for withdrawing").fill("Legal sent a newer version");
await member.getByTestId("os-review-withdraw-send").click(); await settle(member);
check("the requester can withdraw with a reason", state("TSK-0964").startsWith("In Progress|"), state("TSK-0964"));
await go(manager, "/os/tasks?new=1"); await manager.getByTestId("os-task-proof").waitFor();
check("the task form offers “Needs review before done”, off by default", !(await manager.getByTestId("os-task-review-required").isChecked()));

// ── 6. Board, search, help ───────────────────────────────────────────────────────────────────────────────────────────
await go(member, "/os/tasks?view=board");
await member.getByLabel("Move TSK-0964").selectOption("In Review"); await member.waitForURL(/review=1/, { timeout: 8000 }).catch(() => {});
check("moving a card to In Review asks for the question", /TSK-0964\?review=1/.test(member.url()), member.url());
await member.getByTestId("os-qc-question").fill("Is the consent wording for parents complete and correct?");
await member.getByTestId("os-qc-send").click(); await settle(member);
await go(member, "/os"); await member.keyboard.press("Control+K"); await member.getByTestId("os-search-input").fill("tasks in review"); await settle(member, 900);
check("search understands “tasks in review”", (await member.getByTestId("os-search-results").innerText()).includes("Publish the parent consent wording"), (await member.getByTestId("os-search").innerText()).slice(0, 400));
await go(member, "/os/help?a=quality-control");
check("the Help Center explains when to ask for a review", (await member.locator("body").innerText()).includes("Nobody is notified and nobody has to approve it"));

// ── 7. 360 px ────────────────────────────────────────────────────────────────────────────────────────────────────────
const phone = await signIn({ email: "wm.growthlead@ielsco.test" }, { width: 360, height: 740 });
for (const [path, shot] of [["/os/assignments?tab=reviews", "qc-06-phone-queue"], ["/os/tasks/TSK-0964", "qc-07-phone-task"]]) {
  await go(phone, path);
  check(`no sideways scroll at 360 px on ${path}`, await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await phone.screenshot({ path: `${OUT}/${shot}.png`, fullPage: true });
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
