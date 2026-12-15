// Financial Command Center end-to-end: a founder types the two balances, imports a plan, sorts unclear bank lines, adds
// and deletes a transaction, and every total recalculates. Then the forecast, price calculator, pay, budgets and who can
// see what. Every figure below is invented for the test.
//
// Runs on the stack in tests/e2e/company-os/README.md with migrations up to 20270108000000 applied.
// Usage: E2E_OS=http://os.localhost:3000 E2E_GW=http://localhost:54399 node tests/e2e/company-os-fpa.e2e.mjs [screenshot dir]
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const OUT = process.argv[2] || "./os-e2e-shots";
mkdirSync(OUT, { recursive: true });
const OS = process.env.E2E_OS || "http://os.localhost:3000", GW = process.env.E2E_GW || "http://localhost:54399", DB = process.env.PGDATABASE || "os_e2e";
let pass = 0, fail = 0;
const check = (name, cond, detail = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail ? ` -> ${String(detail).slice(0, 400)}` : ""}`); };
const sql = (q) => (process.env.E2E_PSQL
  ? execFileSync(process.env.E2E_PSQL, ["-h", process.env.PGHOST || "127.0.0.1", "-U", "postgres", "-d", DB, "-tAqc", q], { encoding: "utf8" })
  : execFileSync("sudo", ["-u", "postgres", "psql", "-d", DB, "-tAqc", q], { encoding: "utf8" })).trim();

// Start clean. This also empties the ledger, so run it on a scratch database only.
sql(`truncate public.os_fin_records, public.os_fin_balances, public.os_fin_forecast, public.os_fin_comp_payments, public.os_fin_compensation, public.os_fin_investments, public.os_fin_products, public.os_fin_plan_items cascade;
  insert into public.os_tour_progress (person_id, tour_key, step, status) select p, t, 0, 'skipped' from unnest(array['PPL-0001','PPL-0051','PPL-0052']) p, unnest(array['associate','manager']) t on conflict (person_id, tour_key) do update set status = 'skipped';`);

const PLAN = {
  plan_items: [
    { ref: "e2e.tool", company_code: "IEL", section: "software", name: "Test design tool", amount: 100000, cadence: "monthly", start_on: "2026-10-01", evidence: "actual", category_code: "software", basis: "Test bill" },
    { ref: "e2e.unknown", company_code: "ELC", section: "infrastructure", name: "Test hosting", cadence: "monthly", start_on: "2026-10-01", evidence: "missing", category_code: "infrastructure" },
  ],
  compensation: [{ ref: "e2e.pay", role_title: "Test manager", kind: "manager", company_code: "IEL", proposed_monthly: 500000, start_on: "2027-01-01", basis: "Test" }],
  products: [{ ref: "e2e.class", name: "Test class", line: "Test line", company_code: "IEL", unit: "student", price: 200000, price_status: "live", variable_cost: 50000, cost_evidence: "estimate", fee_pct: 0, fee_flat: 0, forecast: { conservative: { "2027-01-01": 1 }, base: { "2027-01-01": 2 }, growth: { "2027-01-01": 4 } } }],
  records: [
    { ref: "e2e-1", txn_date: "2026-10-05", direction: "in", amount: 300000, flow: "income", state: "business", company_code: "IEL", tag: "Test sales", description: "TEST SALE", source: "Test statement" },
    { ref: "e2e-2", txn_date: "2026-10-06", direction: "out", amount: 100000, flow: "expense", state: "business", company_code: "IEL", category_code: "software", tag: "Test tools", description: "TEST TOOL", source: "Test statement" },
    { ref: "e2e-3", txn_date: "2026-10-07", direction: "out", amount: 70000, flow: "expense", state: "review", likely: "business", company_code: "IEL", category_code: "travel", tag: "Test trip", description: "TEST TRAIN", source: "Test statement" },
    { ref: "e2e-4", txn_date: "2026-10-08", direction: "out", amount: 33000, flow: "expense", state: "review", likely: "personal", company_code: "IEL", tag: "Test food", description: "TEST LUNCH", source: "Test statement" },
  ],
};

const browser = await chromium.launch(), errors = [];
async function signIn(email, viewport = { width: 1360, height: 950 }) {
  const page = await (await browser.newContext({ viewport })).newPage();
  page.on("pageerror", (e) => { errors.push(e.message); console.log("  pageerror:", e.message); });
  page.on("dialog", (d) => d.accept());
  await fetch(`${GW}/__test/next-google`, { method: "POST", body: JSON.stringify({ verified: true, email, aal2: email.startsWith("founder") }) });
  await page.goto(`${OS}/os/login`);
  await page.getByTestId("os-google-signin").click();
  await page.waitForURL((u) => !u.pathname.startsWith("/os/auth/"), { timeout: 30000 });
  await settle(page);
  return page;
}
const settle = (page, ms = 600) => page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {}).then(() => page.waitForTimeout(ms));
const open = async (page, tab) => { await page.goto(`${OS}/os/finance/center?tab=${tab}`); await settle(page); };
const text = (page, id) => page.getByTestId(id).innerText().then((t) => t.replace(/ /g, " "));
/** True once every pattern shows in the element (a slow machine may need a moment), false after 12 seconds. */
const shows = async (page, id, ...res) => { for (let i = 0; i < 40; i++) { const t = await text(page, id).catch(() => ""); if (res.every((r) => r.test(t))) return true; await page.waitForTimeout(300); } return false; };
const shot = (page, name) => page.screenshot({ path: `${OUT}/fpa-${name}.png`, fullPage: true });

// ── Founder ────────────────────────────────────────────────────────────────────────────────────────────────────────
const f = await signIn("founder@ielsco.test");
await f.goto(`${OS}/os/finance`); await settle(f);
check("the sidebar links to the command center", await f.getByTestId("os-fpa-link").first().isVisible());
await open(f, "plan");
await f.getByTestId("os-fpa-import").setInputFiles({ name: "plan.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(PLAN)) });
await f.getByTestId("os-fpa-import-result").waitFor({ timeout: 15000 });
check("a plan file imports", sql("select count(*) from public.os_fin_records") === "4", await text(f, "os-fpa-import-result"));
await f.getByTestId("os-fpa-import").setInputFiles({ name: "plan.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(PLAN)) });
await settle(f, 1200);
check("importing twice adds nothing twice", sql("select (select count(*) from public.os_fin_records) || '/' || (select count(*) from public.os_fin_products)") === "4/1");

await f.getByTestId("os-fpa-import").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ plan_items: [{ ...PLAN.plan_items[0], ref: "e2e.bad", section: "nonsense" }] })) });
await settle(f);
check("a bad row is named and nothing is saved", /Check e2e\.bad in plan items/.test(await text(f, "os-fpa-plan")) && sql("select count(*) from public.os_fin_plan_items") === "2");

await open(f, "overview");
const cash = f.getByTestId("os-fpa-cash");
check("both cash sources are there", /Midtrans/.test(await cash.innerText()) && /PT bank/i.test(await cash.innerText()), await cash.innerText());
for (const [i, v] of [[0, "1.500.000"], [1, "2500000"]]) {
  await cash.getByRole("button").nth(i).click();
  const s = f.getByRole("dialog");
  await s.locator("input").first().fill(v);
  await s.getByRole("button", { name: /save/i }).click();
  await settle(f);
}
check("typed balances add up", /4\.000\.000/.test(await text(f, "os-fpa-overview")), await cash.innerText());
await shot(f, "overview");

await open(f, "transactions");
check("only Business lines count", await shows(f, "os-fpa-actuals", /300\.000/, /200\.000/), await text(f, "os-fpa-actuals"));
await f.getByLabel("Select all in Test trip").check();
await f.getByTestId("os-fpa-bulk").getByRole("button", { name: "Business" }).click();
await settle(f);
check("marking a line Business recalculates", await shows(f, "os-fpa-actuals", /170\.000/, /130\.000/), await text(f, "os-fpa-actuals"));
await f.getByLabel("Select all in Test food").check();
await f.getByTestId("os-fpa-bulk").getByRole("button", { name: "Personal" }).click();
await settle(f);
check("marking a line Personal keeps it out", await shows(f, "os-fpa-actuals", /130\.000/));
await f.getByTestId("os-fpa-record-new").click();
const sheet = f.getByRole("dialog");
await shot(f, "new-transaction");
await sheet.getByLabel("Date").fill("2026-10-20");
await sheet.getByLabel(/Amount/).first().fill("30000");
await sheet.getByLabel(/^Description/).fill("Test taxi");
await sheet.getByRole("button", { name: /^(Save|Add)/ }).click();
await settle(f);
check("a typed transaction is saved", sql("select count(*) from public.os_fin_records where description = 'Test taxi'") === "1", await sheet.innerText().catch(() => ""));
check("and recalculates", await shows(f, "os-fpa-actuals", /100\.000/, /200\.000/), await text(f, "os-fpa-actuals"));
await f.goto(`${OS}/os/finance/center?tab=transactions&state=business`); await settle(f);
await f.getByLabel("Search transactions").fill("Test taxi");
await f.getByLabel(/^Select CSH-/).first().check();
await f.getByTestId("os-fpa-bulk").getByRole("button", { name: "Delete" }).click();
await settle(f);
check("deleting recalculates and keeps a trace", await shows(f, "os-fpa-actuals", /130\.000/) && sql("select state from public.os_fin_records where description = 'Test taxi'") === "removed", await text(f, "os-fpa-actuals"));
await shot(f, "transactions");

await open(f, "expenses");
check("an unknown cost is shown as unknown", /Test hosting/.test(await text(f, "os-fpa-expenses")) && !/Test hosting[^]{0,80}Rp 0/.test(await text(f, "os-fpa-expenses")));
await shot(f, "expenses");

await open(f, "revenue");
check("unit economics", /150\.000/.test(await text(f, "os-fpa-units")) && /75%/.test(await text(f, "os-fpa-units")), await text(f, "os-fpa-units"));
const before = await text(f, "os-fpa-lines");
const box = f.getByLabel(/^Test class, /).first();
await box.fill("10"); await box.blur(); await settle(f);
check("changing the forecast changes the plan", (await text(f, "os-fpa-lines")) !== before && /2\.000\.000/.test(await text(f, "os-fpa-lines")), await text(f, "os-fpa-lines"));
await f.getByTestId("os-fpa-calc").getByLabel("Price (IDR)").fill("100.000");
check("the price calculator answers", /50\.000/.test(await text(f, "os-fpa-calc")), await text(f, "os-fpa-calc"));
await shot(f, "revenue");

await open(f, "plan");
const planText = await text(f, "os-fpa-plan");
check("the plan starts from the typed cash", /Cash at month end/.test(planText) && !/isn't set/.test(planText));
check("unknown costs are named", /nobody knows the amount yet: .*Test hosting/.test(planText));
const row = async () => (await text(f, "os-fpa-projection")).split("\n").find((l) => l.startsWith("Revenue earned")) ?? await text(f, "os-fpa-projection");
const full = await text(f, "os-fpa-projection");
await f.getByLabel("Sales level").selectOption("0"); await settle(f, 300);
check("what if sales stop", (await text(f, "os-fpa-projection")) !== full, await row());
await shot(f, "plan");

await open(f, "pay");
check("a founder sees pay", /Test manager/.test(await text(f, "os-fpa-pay")));
await f.getByRole("button", { name: /Record payment/ }).click();
await f.getByRole("dialog").getByRole("button", { name: /save/i }).click(); await settle(f);
check("recorded pay shows as paid", /Paid so far Rp 500\.000/.test(await text(f, "os-fpa-pay")), await text(f, "os-fpa-pay"));
await shot(f, "pay");

await open(f, "budgets");
await f.getByTestId("os-budget-new").click();
check("a budget has an owner", await f.getByRole("dialog").getByLabel("Owner").isVisible());
await shot(f, "budgets");
await f.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
await open(f, "investments"); await shot(f, "investments");
await open(f, "reports");
check("the report states cash and bills", /Cash on hand: Rp 4\.000\.000/.test(await text(f, "os-fpa-report")), await text(f, "os-fpa-report"));
await shot(f, "reports");

// ── Phone ──────────────────────────────────────────────────────────────────────────────────────────────────────────
await f.setViewportSize({ width: 360, height: 780 });
for (const t of ["overview", "transactions", "expenses", "revenue", "budgets", "plan", "pay", "investments", "reports"]) {
  await open(f, t);
  const over = await f.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`${t} fits a phone`, over <= 1, `${over}px too wide`);
}
await open(f, "overview"); await shot(f, "overview-360");

// ── Everyone else ──────────────────────────────────────────────────────────────────────────────────────────────────
for (const who of ["wm.growthlead@ielsco.test", "wm.growth@ielsco.test"]) {
  const m = await signIn(who);
  await open(m, "pay");
  const t = await m.locator("#os-main").innerText();
  check(`${who.split("@")[0]} sees no company finances`, /Finance only/.test(t) && !/Test manager|500\.000/.test(t), t);
  check(`${who.split("@")[0]} has no menu link`, (await m.getByTestId("os-fpa-link").count()) === 0);
  await m.context().close();
}
check("no page errors", errors.length === 0, errors.join(" | "));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
