// Company OS universal search end-to-end: Ctrl+K and the sidebar open the palette; typing reads intent (Tasks · Overdue
// · Owner), results are grouped with highlights and snippets, categories and filters narrow them, related records
// expand, Enter opens the record, Help answers how-to questions, and each role only sees what it can open. 360 px too.
//
// Runs on the stack in tests/e2e/company-os/README.md with every Company OS migration applied (20270106000000 included).
// On Windows set E2E_PSQL to psql.exe and PGPORT to the scratch cluster's port; elsewhere `sudo -u postgres psql`.
// Usage: node tests/e2e/company-os-search.e2e.mjs [screenshot dir]
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const OUT = process.argv[2] || "./os-e2e-shots";
mkdirSync(OUT, { recursive: true });
const OS = process.env.E2E_OS || "http://os.localhost:3000";
const GW = "http://localhost:54399";
let pass = 0, fail = 0;
const check = (name, cond, detail = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail ? ` -> ${detail}` : ""}`); };
const sql = (q) => (process.env.E2E_PSQL
  ? execFileSync(process.env.E2E_PSQL, ["-h", "127.0.0.1", "-U", "postgres", "-d", "os_e2e", "-tAqc", q], { encoding: "utf8" })
  : execFileSync("sudo", ["-u", "postgres", "psql", "-d", "os_e2e", "-tAqc", q], { encoding: "utf8" })).trim();

// ── Seed: people from the work-model test plus search records (idempotent) ─────────────────────────────────────────────
sql(`insert into public.os_people (id, full_name, short_name, org_role, status, google_account) values
    ('PPL-0001', 'Founder Test', null, 'founder', 'active', 'founder@ielsco.test'),
    ('PPL-0051', 'Gina Growth Manager', 'Gina', 'manager', 'active', 'wm.growthlead@ielsco.test'),
    ('PPL-0052', 'Gilang Growth Member', 'Gilang', 'member', 'active', 'wm.growth@ielsco.test'),
    ('PPL-0054', 'Bima Business Manager', 'Bima', 'manager', 'active', 'wm.business@ielsco.test')
  on conflict (id) do update set status = 'active', sessions_revoked_at = null, org_role = excluded.org_role, google_account = excluded.google_account, short_name = excluded.short_name;
  insert into public.os_person_companies values ('PPL-0001','HQ'),('PPL-0001','IEL'),('PPL-0001','ELC'),('PPL-0051','HQ'),('PPL-0051','IEL'),('PPL-0052','HQ'),('PPL-0052','IEL'),('PPL-0054','HQ'),('PPL-0054','IEL') on conflict do nothing;
  insert into public.os_person_divisions values ('PPL-0051','DIV-03',true),('PPL-0052','DIV-03',false),('PPL-0054','DIV-06',true) on conflict do nothing;
  insert into public.os_tour_progress (person_id, tour_key, step, status)
    select p, t, 0, 'skipped' from unnest(array['PPL-0001','PPL-0051','PPL-0052','PPL-0054']) p, unnest(array['associate','manager']) t
    on conflict (person_id, tour_key) do update set status = 'skipped';
  insert into public.os_projects (id, company_code, division_id, name, description, owner_person_id, status, sensitivity) values
    ('PRJ-0951', 'IEL', 'DIV-03', 'Bangladesh school roadshow', 'GIF Bangladesh delegates outreach with partner schools', 'PPL-0051', 'Active', 'Internal'),
    ('PRJ-0952', 'ELC', null, 'Elco investor round', 'Investor proposal, loan terms and the equity case', 'PPL-0001', 'Active', 'Restricted'),
    ('PRJ-0953', 'IEL', 'DIV-06', 'Bangladesh university MoU', 'Confidential partner terms for Bangladesh', 'PPL-0054', 'Active', 'Confidential')
    on conflict (id) do update set status = 'Active';
  insert into public.os_tasks (id, company_code, division_id, project_id, title, description, owner_person_id, status, priority, due_date, kind) values
    ('TSK-0951', 'IEL', 'DIV-03', 'PRJ-0951', 'Roadshow delegate list', 'List of GIF delegates from Bangladesh schools', 'PPL-0052', 'In Progress', 'P2 High', current_date - 4, 'task'),
    ('TSK-0952', 'IEL', 'DIV-03', 'PRJ-0951', 'Roadshow poster', 'Poster for the Bangladesh roadshow', 'PPL-0052', 'Ready', 'P3 Normal', current_date + 6, 'task'),
    ('TSK-0953', 'IEL', 'DIV-03', 'PRJ-0951', 'Roadshow budget sheet', 'Budget for venues', 'PPL-0051', 'In Progress', 'P2 High', current_date - 2, 'task')
    on conflict (id) do update set due_date = excluded.due_date, status = excluded.status, owner_person_id = excluded.owner_person_id;
  insert into public.os_documents (id, title, company_code, division_id, doc_type, status, sensitivity, owner_person_id, drive_file_id, drive_mime_type, drive_url) values
    ('DOC-0951', 'Roadshow school visit SOP', 'IEL', 'DIV-03', 'SOP', 'Approved', 'Internal', 'PPL-0051', 'e2e-file-0951', 'application/pdf', 'https://drive.google.com/file/d/e2e-file-0951/view'),
    ('DOC-0952', 'Elco investor proposal', 'ELC', null, 'PRP', 'Draft', 'Restricted', 'PPL-0001', 'e2e-file-0952', 'application/vnd.google-apps.document', null)
    on conflict (id) do nothing;
  insert into public.os_search_doc_text (document_id, status, text, chars, mime_type) values
    ('DOC-0951', 'indexed', 'Before the visit, confirm the headmaster and bring the delegate consent forms for each student.', 95, 'application/pdf')
    on conflict (document_id) do update set status = 'indexed', text = excluded.text;`);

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
const settle = (page, ms = 700) => page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {}).then(() => page.waitForTimeout(ms));
const go = async (page, path) => { await page.goto(`${OS}${path}`); await settle(page); };
const results = (page) => page.getByTestId("os-search-result").evaluateAll((els) => els.map((e) => ({ type: e.dataset.type, text: e.innerText })));
async function type(page, q) {
  const box = page.getByTestId("os-search-input");
  await box.fill(q);
  await page.waitForTimeout(250);
  await settle(page, 400);
  // Wait until the count reflects this query (results from the previous query are replaced, never mixed).
  await page.waitForFunction(() => !document.querySelector("[data-testid=os-search] [aria-label=Searching]"), null, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(300);
}

// ── 1. Member ────────────────────────────────────────────────────────────────────────────────────────────────────────
const member = await signIn({ email: "wm.growth@ielsco.test" });
{
  const { page } = member;
  await go(page, "/os");
  check("the sidebar has a Search entry with its shortcut", (await page.getByTestId("os-search-open").innerText()).includes("K"));
  await page.keyboard.press("Control+K");
  await page.getByTestId("os-search").waitFor({ timeout: 5000 });
  check("Ctrl+K opens the palette with the cursor in the box", await page.getByTestId("os-search-input").evaluate((e) => e === document.activeElement));
  check("the empty palette offers quick filters", (await page.getByTestId("os-search-home").innerText()).includes("Overdue tasks"));
  await page.screenshot({ path: `${OUT}/search-01-empty.png` });

  await type(page, "overdue tasks Gilang");
  const understood = await page.getByTestId("os-search-understood").innerText();
  check("'overdue tasks Gilang' is read as Overdue · Tasks · Owner Gilang", ["Overdue", "Tasks", "Owner: Gilang"].every((w) => understood.includes(w)), understood);
  let r = await results(page);
  check("…and lists Gilang's overdue tasks only", r.length >= 1 && r.some((x) => x.text.includes("Roadshow delegate list"))
    && r.every((x) => x.type === "task" && x.text.includes("Overdue") && x.text.includes("Owner: Gilang")) && !r.some((x) => x.text.includes("Roadshow poster")), JSON.stringify(r).slice(0, 300));
  await page.screenshot({ path: `${OUT}/search-02-intent.png` });

  await type(page, "bangladesh");
  r = await results(page);
  check("a word search groups results with Top results first", (await page.getByTestId("os-search-results").innerText()).startsWith("TOP RESULTS"));
  check("the member finds their division's Bangladesh work", r.some((x) => x.text.includes("Bangladesh school roadshow")) && r.some((x) => x.text.includes("Roadshow delegate list")));
  check("…but not Business's confidential MoU or the Elco investor round", !r.some((x) => /university MoU|investor round/.test(x.text)), r.map((x) => x.text.split("\n")[0]).join(" | "));
  check("matches are highlighted", await page.locator("[data-testid=os-search-results] mark").count() > 0);
  check("the count is shown", /\d+ results?/.test(await page.getByTestId("os-search-count").innerText()));
  await page.screenshot({ path: `${OUT}/search-03-results.png` });

  await type(page, "consent forms");
  r = await results(page);
  const sop = r.find((x) => x.text.includes("Roadshow school visit SOP"));
  check("text inside a file is found, with a real excerpt", !!sop && /consent/i.test(sop.text) && sop.text.includes("text inside the file"), JSON.stringify(r).slice(0, 300));

  await type(page, "roadshow");
  await page.getByTestId("os-search-group-tasks").click(); await settle(page, 400);
  r = await results(page);
  check("the Tasks category narrows to tasks", r.length >= 2 && r.every((x) => x.type === "task"), JSON.stringify(r.map((x) => x.type)));
  await page.getByTestId("os-search-filters-toggle").click();
  await page.getByLabel("Sort").selectOption("deadline"); await settle(page, 400);
  r = await results(page);
  check("sort by deadline puts the earliest first", r[0]?.text.includes("Roadshow delegate list"), r.map((x) => x.text.split("\n")[0]).join(" | "));
  await page.getByLabel("Sort").selectOption("relevance"); await settle(page, 400);
  await page.getByTestId("os-search-filters-toggle").click();
  await page.getByTestId("os-search-group-all").click(); await settle(page, 400);

  // Related records, then open with the keyboard.
  await type(page, "Bangladesh school roadshow");
  const first = page.getByTestId("os-search-result").filter({ hasText: "PRJ-0951" }).first();
  await first.getByTestId("os-search-related-toggle").click(); await settle(page, 500);
  const rel = await page.getByTestId("os-search-related").first().innerText();
  check("related records come from real links (the project's tasks)", rel.includes("Roadshow poster") && rel.includes("Roadshow delegate list"), rel.slice(0, 300));
  await page.screenshot({ path: `${OUT}/search-04-related.png` });
  await type(page, "TSK-0951");
  r = await results(page);
  check("an ID finds exactly that task", r.length === 1 && r[0].text.includes("TSK-0951"));
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/os\/tasks\/TSK-0951/, { timeout: 10000 }).catch(() => {});
  check("Enter opens the record", /\/os\/tasks\/TSK-0951/.test(page.url()), page.url());
  check("…and closes the palette", await page.getByTestId("os-search").count() === 0);

  // Help questions answer from the Help Center.
  await page.keyboard.press("Control+K");
  await type(page, "how do I submit a report");
  const helpText = await page.getByTestId("os-search-results").innerText();
  check("'how do I submit a report' shows Help first", helpText.startsWith("HELP & SOPS"), helpText.slice(0, 200));
  await page.screenshot({ path: `${OUT}/search-05-help.png` });

  await type(page, "zzqqxx nothing");
  check("no results explains what to try", (await page.getByTestId("os-search-empty").innerText()).includes("Check the spelling"));
  await page.keyboard.press("Escape");
  check("Escape closes the palette", await page.getByTestId("os-search").count() === 0);
  await page.keyboard.press("/");
  check("'/' opens it too", await page.getByTestId("os-search").count() === 1);
  check("recent searches are remembered on this device", (await page.getByTestId("os-search-home").innerText()).includes("TSK-0951"));
  await page.keyboard.press("Escape");
}

// ── 2. Business manager: own confidential deal, not Growth's private work ────────────────────────────────────────────
const biz = await signIn({ email: "wm.business@ielsco.test" });
{
  const { page } = biz;
  await go(page, "/os");
  await page.getByTestId("os-search-open").click();
  await type(page, "bangladesh");
  const r = await results(page);
  check("Business manager finds their own confidential MoU project", r.some((x) => x.text.includes("Bangladesh university MoU")), r.map((x) => x.text.split("\n")[0]).join(" | "));
  check("…and no Elco investor work", !r.some((x) => /investor/i.test(x.text)));
}

// ── 3. Founder: everything, the investor work, the admin Search tab ─────────────────────────────────────────────────
const founder = await signIn({ email: "founder@ielsco.test", aal2: true });
{
  const { page } = founder;
  await go(page, "/os");
  await page.keyboard.press("Control+K");
  await type(page, "Elco investor proposal");
  const understood = await page.getByTestId("os-search-understood").innerText();
  check("'Elco investor proposal' is read as Elco AI · Documents", understood.includes("Elco AI") && understood.includes("Documents"), understood);
  const r = await results(page);
  check("the founder finds the restricted investor proposal", r.some((x) => x.text.includes("Elco investor proposal")), JSON.stringify(r).slice(0, 300));
  await page.screenshot({ path: `${OUT}/search-06-founder.png` });
  await page.keyboard.press("Escape");
  await go(page, "/os/admin?tab=search");
  const admin = await page.getByTestId("os-search-admin").innerText();
  check("the admin Search tab shows usage, failed searches and index coverage", ["Searches", "Searches that found nothing", "What is indexed", "Aliases"].every((w) => admin.includes(w)), admin.slice(0, 300));
  check("…including the searches people ran", admin.includes("bangladesh") || admin.includes("roadshow"));
  await page.getByTestId("os-search-rebuild").click();
  await page.getByRole("status").waitFor({ timeout: 20000 });
  check("rebuilding the index works", /Index rebuilt: \d+ records/.test(await page.getByRole("status").innerText()));
  await page.screenshot({ path: `${OUT}/search-07-admin.png`, fullPage: true });
}

// ── 4. Phone ────────────────────────────────────────────────────────────────────────────────────────────────────────
const phone = await signIn({ email: "wm.growth@ielsco.test" }, { width: 360, height: 780 });
{
  const { page } = phone;
  await go(page, "/os");
  await page.getByTestId("os-search-open-mobile").click();
  await type(page, "roadshow");
  const box = await page.getByRole("dialog", { name: "Search Company OS" }).boundingBox();
  check("360 px: the palette fills the screen", box && box.width >= 359 && box.height >= 700, JSON.stringify(box));
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check("360 px: nothing scrolls sideways", over <= 1, String(over));
  check("360 px: results are listed", (await results(page)).length > 0);
  await page.screenshot({ path: `${OUT}/search-08-mobile.png` });
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
