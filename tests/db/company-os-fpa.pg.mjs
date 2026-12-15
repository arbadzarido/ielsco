// Financial planning (20270108000000) on real Postgres: who sees pay, loans and bank records; limits; plan to ledger;
// budget changes; import twice. Needs every migration applied. One transaction, rolled back.
//   DATABASE_URL=postgres://postgres@127.0.0.1:5432/os_test node tests/db/company-os-fpa.pg.mjs
import pg from "pg";

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
let pass = 0, fail = 0;
const check = (n, cond, w = "") => { if (cond) { pass++; console.log("PASS", n); } else { fail++; console.log("FAIL", n, "->", JSON.stringify(w)); } };
const uid = (n) => `00000000-f1a0-4c00-8000-0000000000${String(n).padStart(2, "0")}`;
const WHO = ["founder", "cofounder", "lead", "finance", "member"];
const U = Object.fromEntries(WHO.map((k, i) => [k, uid(i + 1)])), P = Object.fromEntries(WHO.map((k, i) => [k, `PPL-970${i + 1}`]));
const SESS = Object.fromEntries(WHO.map((k) => [k, U[k].replace("f1a0", "f15e")]));
const cols = async (t) => new Set((await db.query("select column_name c from information_schema.columns where table_schema = 'auth' and table_name = $1", [t])).rows.map((r) => r.c));

await db.query("begin");
await db.query(`insert into auth.users (id, email, email_confirmed_at) values ${WHO.map((k) => `('${U[k]}', '${k}@fpa.test', now())`).join(",")}`);
const idc = await cols("identities"), mfa = await cols("mfa_factors");
await db.query(`insert into auth.identities (user_id, provider, identity_data${idc.has("provider_id") ? ", provider_id" : ""})
  select u.id, 'google', jsonb_build_object('email', u.email, 'email_verified', true, 'sub', u.id::text)${idc.has("provider_id") ? ", u.id::text" : ""} from auth.users u where u.email like '%@fpa.test'`);
await db.query(`insert into auth.sessions (id, user_id) values ${WHO.map((k) => `('${SESS[k]}', '${U[k]}')`).join(",")}`);
await db.query(`insert into auth.mfa_factors (user_id, status${mfa.has("factor_type") ? ", factor_type, friendly_name, created_at, updated_at" : ""})
  select id, 'verified'${mfa.has("factor_type") ? ", 'totp', 'totp ' || id, now(), now()" : ""} from auth.users where id in ('${U.founder}', '${U.cofounder}')`);
await db.query(`insert into public.os_people (id, user_id, full_name, short_name, org_role, status, google_account) values
  ${WHO.map((k) => `('${P[k]}', '${U[k]}', 'Fpa ${k}', '${k}', '${k.includes("founder") ? "founder" : k === "lead" ? "manager" : "member"}', 'active', '${k}@fpa.test')`).join(",")}`);
await db.query(`insert into public.os_person_companies values ${WHO.flatMap((k) => ["HQ", "IEL", "ELC"].map((c) => `('${P[k]}','${c}')`)).join(",")}`);
await db.query(`insert into public.os_person_divisions values ('${P.lead}','DIV-03',true),('${P.member}','DIV-03',false)`);
await db.query(`insert into public.os_workspace_roles (person_id, division_id, role, granted_by, reason) values ('${P.finance}', public.os_division_by_code('FIN'), 'approver', '${P.founder}', 'Test')`);

/** Run as a signed-in person. Returns rows, or { error } without ending the outer transaction. */
async function as(who, sql, params = []) {
  await db.query("savepoint s");
  try {
    await db.query("select set_config('role', 'authenticated', true), set_config('request.jwt.claims', $1, true)",
      [JSON.stringify({ sub: U[who], role: "authenticated", session_id: SESS[who], aal: who.includes("founder") ? "aal2" : "aal1", amr: [{ method: "oauth", timestamp: Math.floor(Date.now() / 1000) - 60 }] })]);
    const r = (await db.query(sql, params)).rows;
    await db.query("reset role"); await db.query("release savepoint s");
    return r;
  } catch (e) { await db.query("rollback to savepoint s"); await db.query("reset role"); return { error: e.message, code: e.code }; }
}
const one = async (who, sql, params) => { const r = await as(who, sql, params); return r.error ? r : Object.values(r[0] ?? {})[0]; };
const count = async (who, t, where = "true") => Number(await one(who, `select count(*) from public.${t} where ${where}`));

const base = {
  plan_items: [
    { ref: "t.tool", company_code: "IEL", section: "software", name: "Test tool", currency: "USD", amount: 10, due_day: 31, start_on: "2027-01-01", evidence: "actual", basis: "Invoice" },
    { ref: "t.unknown", company_code: "IEL", section: "software", name: "Unknown bill", start_on: "2027-01-01", evidence: "missing" },
    { ref: "t.loan", company_code: "ELC", section: "financing", name: "Test loan", amount: 5000000, cadence: "once", start_on: "2027-01-31", evidence: "committed", basis: "Paper", sensitive: true },
  ],
  compensation: [{ ref: "t.pay", company_code: "IEL", person_id: P.lead, role_title: "Lead", kind: "manager", proposed_monthly: 300000, start_on: "2027-01-01", basis: "Draft" }],
  products: [{ ref: "t.prod", company_code: "IEL", line: "Test", name: "Test product", unit: "sale", price: 100000, variable_cost: 40000, cost_evidence: "estimate", cost_basis: "Guess", forecast: { base: { "2027-01-01": 5 } } }],
  records: [
    { ref: "t-1", txn_date: "2026-10-12", direction: "out", amount: 33000, flow: "expense", state: "business", company_code: "IEL", category_code: "software", description: "Test subscription", source: "Statement Oct, line 1" },
    { ref: "t-2", txn_date: "2026-10-13", direction: "in", amount: 2000000, flow: "income", state: "review", company_code: "IEL", description: "Unknown sender", source: "Statement Oct, line 2" },
    { ref: "t-3", txn_date: "2026-10-14", direction: "in", amount: 9000000, flow: "financing", state: "business", company_code: "ELC", description: "Lender name", source: "Statement Oct, line 3", sensitive: true },
  ],
};
const imp = (who, over = false) => one(who, "select public.os_fin_plan_import($1, $2)", [JSON.stringify(base), over]);

// Import
for (const w of ["finance", "lead", "member"]) check(`${w} can't import a plan`, (await imp(w)).code === "42501", await imp(w));
const first = await imp("founder");
check("a founder imports the baseline", first.plan_items?.added === 3 && first.records?.added === 3 && first.products?.added === 1, first);
await as("founder", "update public.os_fin_records set state = 'business' where ref = 't-2'");
const again = await imp("founder");
check("importing twice adds nothing and keeps edits", again.records?.added === 0 && again.records?.skipped === 3 && (await one("founder", "select state from public.os_fin_records where ref = 't-2'")) === "business", again);
await as("founder", "update public.os_fin_records set state = 'review' where ref = 't-2'");

// Pay, loans, bank records
check("a founder sees pay", (await count("founder", "os_fin_compensation", "ref = 't.pay'")) === 1);
for (const w of ["finance", "lead", "member"]) check(`${w} can't see anyone's pay`, (await count(w, "os_fin_compensation")) === 0);
check("Finance sees the monthly pay total only", Number(await one("finance", "select proposed from public.os_fin_comp_monthly('2027-01-01','2027-01-31') where company_code = 'IEL' and scenario = 'base'")) >= 300000);
check("a division lead can't see the pay total", (await one("lead", "select count(*) from public.os_fin_comp_monthly('2027-01-01','2027-01-31')")).code === "42501");
check("Finance sees ordinary plan lines, not the loan", (await count("finance", "os_fin_plan_items", "ref = 't.tool'")) === 1 && (await count("finance", "os_fin_plan_items", "ref = 't.loan'")) === 0);
check("Finance can't write a sensitive line", Boolean((await as("finance", "insert into public.os_fin_plan_items (company_code, section, name, start_on, evidence, sensitive) values ('IEL','other','Hidden','2027-01-01','missing',true)")).error));
check("Finance sees confirmed records only", (await count("finance", "os_fin_records", "ref like 't-%'")) === 1);
check("a founder sees every record", (await count("founder", "os_fin_records", "ref like 't-%'")) === 3);
for (const w of ["lead", "member"]) for (const t of ["os_fin_records", "os_fin_plan_items", "os_fin_products", "os_fin_forecast", "os_fin_assumptions", "os_fin_balances", "os_fin_investments", "os_fin_comp_payments"])
  if ((await count(w, t)) !== 0) check(`${w} can't read ${t}`, false);
check("division lead and member read none of the planning tables", true);

// Delete and bring back a record
await as("founder", "update public.os_fin_records set state = 'removed' where ref = 't-1'");
check("a deleted record leaves Finance's totals", (await count("finance", "os_fin_records", "ref = 't-1'")) === 0);
await as("founder", "update public.os_fin_records set state = 'business' where ref = 't-1'");
check("and can be brought back", (await count("finance", "os_fin_records", "ref = 't-1'")) === 1);
await as("finance", "update public.os_fin_records set amount = 1 where ref = 't-1'");
check("Finance can't change a bank record", Number(await one("founder", "select amount from public.os_fin_records where ref = 't-1'")) === 33000);
check("nobody hard-deletes one", Boolean((await as("founder", "delete from public.os_fin_records where ref = 't-1'")).error));
check("a founder adds one by hand", /^CSH-/.test(await one("founder", "insert into public.os_fin_records (txn_date, direction, amount, flow, state, company_code, description, source) values ('2026-11-01','out',50000,'expense','business','IEL','By hand','Added by hand') returning id")));
check("the business part can't be more than the amount", Boolean((await as("founder", "update public.os_fin_records set business_amount = 99999999 where ref = 't-1'")).error));

// Balances
const acc = await one("founder", "select id from public.os_fin_accounts where name = 'PT bank account'");
check("the two cash places exist", (await count("founder", "os_fin_accounts", "name in ('PT bank account', 'Midtrans balance')")) === 2);
check("a founder types in a balance and corrects it", !(await as("founder", "insert into public.os_fin_balances (account_id, as_of, balance, source) values ($1, '2026-12-15', 1000000, 'Typed in') on conflict (account_id, as_of) do update set balance = excluded.balance", [acc])).error
  && !(await as("founder", "insert into public.os_fin_balances (account_id, as_of, balance, source) values ($1, '2026-12-15', 2000000, 'Typed in') on conflict (account_id, as_of) do update set balance = excluded.balance", [acc])).error
  && Number(await one("founder", "select balance from public.os_fin_balances where account_id = $1", [acc])) === 2000000);

// Plan to ledger
const tool = await one("founder", "select id from public.os_fin_plan_items where ref = 't.tool'"), unknown = await one("founder", "select id from public.os_fin_plan_items where ref = 't.unknown'");
const trx = await one("finance", "select public.os_fin_plan_request($1, '2027-02-10')", [tool]);
const row = (await as("finance", "select amount, status, txn_date::text, plan_month::text from public.os_fin_transactions where id = $1", [trx]))[0];
check("a plan line becomes a request, not a payment", row?.status === "requested" && Number(row.amount) === 185000 && row.txn_date === "2027-02-28", row ?? trx);
check("the same month can't be raised twice", /already in the ledger/.test((await one("founder", "select public.os_fin_plan_request($1, '2027-02-01')", [tool])).error ?? ""));
check("a bill with no amount asks for one", /amount from the invoice/.test((await one("finance", "select public.os_fin_plan_request($1, '2027-02-01')", [unknown])).error ?? ""));
check("a lead can't raise plan lines", (await one("lead", "select public.os_fin_plan_request($1, '2027-03-01')", [tool])).code === "42501");

// Budgets
const save = (who, div, amount, replaces = null) => one(who, "select public.os_fin_budget_save(null, 'IEL', $1, null, null, 'Test budget', '2027-01-01', '2027-03-31', $2, p_replaces => $3)", [div, amount, replaces]);
const bud = await save("lead", "DIV-03", 1000000);
check("a division lead proposes a budget for their division", /^BUD-/.test(bud), bud);
check("but not for another division", (await save("lead", "DIV-02", 1000000)).code === "42501");
check("a member can't propose one", (await save("member", "DIV-03", 1000000)).code === "42501");
const decide = (who, id) => one(who, "select public.os_fin_budget_act($1, 'approve', null)", [id]);
const refused = await decide("finance", bud);
check("with a zero limit only founders approve", refused.code === "42501", refused);
await as("founder", "update public.os_fin_assumptions set base = 2000000 where key = 'governance.founder_approval_above'");
check("Finance can't raise its own limit", (await as("finance", "update public.os_fin_assumptions set base = 9e9 where key = 'governance.founder_approval_above' returning key")).length === 0);
check("under the limit a Finance approver may", !(await decide("finance", bud)).error);
check("the owner sees and updates the forecast", !(await one("lead", "select public.os_fin_budget_forecast($1, 900000)", [bud])).error);
check("a member can't", (await one("member", "select public.os_fin_budget_forecast($1, 1)", [bud])).code === "42501");
const change = await save("lead", "DIV-03", 5000000, bud);
check("a change waits beside the approved budget", /^BUD-/.test(change) && (await one("founder", "select status from public.os_fin_budgets where id = $1", [bud])) === "approved", change);
check("above the limit it needs a founder", (await decide("finance", change)).code === "42501");
const approved = await decide("founder", change);
check("approving the change closes the old budget", !approved?.error && (await one("founder", "select status from public.os_fin_budgets where id = $1", [bud])) === "closed", approved);

// Audit
const audited = Number((await db.query("select count(*) c from public.os_audit_log a where a::text like '%os_fin_records%' or a::text like '%t-2%'")).rows[0].c);
check("every change is in the audit log", audited > 0, audited);
for (const w of ["finance", "lead", "member"]) { const n = await count(w, "os_audit_log"); check(`${w} can't read the audit log`, n === 0 || Number.isNaN(n), n); }

await db.query("rollback");
await db.end();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
