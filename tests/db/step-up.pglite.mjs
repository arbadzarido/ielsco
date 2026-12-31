// Step Up migration (20270111000000) on PGlite with Supabase-like roles and Company OS helpers stubbed.
// Not part of `npm test` (needs @electric-sql/pglite). Run next to a PGlite install:
//   node --liftoff-only step-up.pglite.mjs <repo>/supabase/migrations
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [dir] = process.argv.slice(2);
const U1 = "11111111-1111-1111-1111-111111111111", U2 = "22222222-2222-2222-2222-222222222222", U3 = "33333333-3333-3333-3333-333333333333";
const FOUNDER = "44444444-4444-4444-4444-444444444444", MENTOR = "55555555-5555-5555-5555-555555555555", STAFF = "66666666-6666-6666-6666-666666666666";
let pass = 0, fail = 0;
const ok = (n) => { pass++; console.log("PASS", n); };
const bad = (n, w) => { fail++; console.log("FAIL", n, "->", w); };

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated, service_role; grant execute on function auth.uid() to anon, authenticated, service_role;
  create table public.os_people (id text primary key, user_id uuid, org_role text, status text default 'active');
  create table public.os_grants (person_id text, resource_type text, resource_id text, level text, revoked_at timestamptz, expires_at timestamptz);
  create function public.os_current_person() returns text language sql stable security definer set search_path = '' as $$ select id from public.os_people where user_id = (select auth.uid()) $$;
  create function public.os_is_founder() returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.os_people where user_id = (select auth.uid()) and org_role = 'founder') $$;
  create function public.os_has_grant(p_type text, p_id text, p_level text default 'view') returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.os_grants g where g.person_id = public.os_current_person() and g.resource_type = p_type and g.resource_id = p_id and g.revoked_at is null and (p_level = 'view' or g.level = 'edit')) $$;
  grant execute on all functions in schema public to anon, authenticated, service_role;
  insert into auth.users values ('${U1}','a@x.test'),('${U2}','b@x.test'),('${U3}','c@x.test'),('${FOUNDER}','f@x.test'),('${MENTOR}','m@x.test'),('${STAFF}','s@x.test');
  insert into public.os_people values ('PPL-0001','${FOUNDER}','founder','active'),('PPL-0050','${MENTOR}','manager','active'),('PPL-0051','${STAFF}','manager','active');
  insert into public.os_grants values ('PPL-0051','project','PRJ-0043','edit',null,null);`);

const sql = readFileSync(join(dir, "20270111000000_step_up.sql"), "utf8");
await db.exec(sql); await db.exec(sql);
ok("migration applies twice");

async function as(role, uid, q, params = []) {
  await db.exec("begin");
  try {
    await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid || ""]);
    await db.exec(`set local role ${role}`);
    const r = await db.query(q, params); await db.exec("commit"); return r;
  } catch (e) { await db.exec("rollback"); throw e; }
}
const t = async (n, fn, check) => { try { const r = await fn(); const w = check?.(r); w ? bad(n, w) : ok(n); } catch (e) { bad(n, e.message); } };
const te = async (n, fn, re) => { try { await fn(); bad(n, "succeeded"); } catch (e) { re.test(e.message) ? ok(`${n} (${e.message.slice(0, 50)})`) : bad(n, e.message); } };

const cohort = (await db.query("select id from public.stepup_cohorts where code = 'SU-2027-01'")).rows[0].id;
const answers = { full_name: "Dina Putri", whatsapp: "+62 812 3456 7890", country: "Indonesia", city: "Surabaya", timezone: "Asia/Jakarta",
  education_status: "University student", english_level: "B1", industries: ["Marketing"], roles: ["Marketing Intern"], work_mode: "remote" };

await t("anon reads packages and settings", () => as("anon", null, "select (select count(*) from public.stepup_packages) p, (select registration_open from public.stepup_settings) o"),
  (r) => (Number(r.rows[0].p) === 3 && r.rows[0].o === false ? null : JSON.stringify(r.rows[0])));
await t("anon cannot see the draft cohort", () => as("anon", null, "select * from public.stepup_cohorts"), (r) => (r.rows.length ? "visible" : null));
await te("registration closed blocks a new draft", () => as("authenticated", U1, "select (public.stepup_save_registration($1, 1, $2)).id", [cohort, JSON.stringify(answers)]), /registration_closed/);

await db.exec(`update public.stepup_settings set registration_open = true; update public.stepup_cohorts set status = 'open', registration_opens_at = now() - interval '1 day', early_bird_ends_at = now() + interval '5 days'`);
let reg1;
await t("participant saves step 1 and resumes", async () => {
  const a = await as("authenticated", U1, "select (public.stepup_save_registration($1, 1, $2)).*", [cohort, JSON.stringify({ full_name: "Dina Putri" })]);
  const b = await as("authenticated", U1, "select (public.stepup_save_registration($1, 3, $2)).*", [cohort, JSON.stringify(answers)]);
  reg1 = b.rows[0].id; return [a.rows[0], b.rows[0]];
}, ([a, b]) => (a.id === b.id && b.current_step === 3 && b.whatsapp === "+6281234567890" && b.industries[0] === "Marketing" ? null : JSON.stringify(b)));
await te("submit needs consents", () => as("authenticated", U1, "select public.stepup_submit_registration($1,'professional',true,false,true,false,false)", [reg1]), /consent_required/);
await t("submit with consents", () => as("authenticated", U1, "select (public.stepup_submit_registration($1,'professional',true,true,true,true,false)).status", [reg1]), (r) => (r.rows[0].status === "submitted" ? null : r.rows[0].status));
await te("another user cannot submit it", () => as("authenticated", U2, "select public.stepup_submit_registration($1,'starter',true,true,true,true,false)", [reg1]), /not_found/);
await t("participant cannot update registration directly", () => as("authenticated", U1, "update public.stepup_registrations set status = 'paid' where id = $1 returning id", [reg1]).catch((e) => ({ rows: [], err: e.message })),
  (r) => (r.rows.length ? "updated" : null));
await te("authenticated cannot create orders", () => as("authenticated", U1, "select public.stepup_create_order($1,$2,'IELS-S-270111-AAAAAAAAAA','local_test',60)", [U1, reg1]), /permission denied/);

await te("checkout closed refuses an order", () => db.query("select public.stepup_create_order($1,$2,'IELS-S-270111-AAAAAAAAA0','local_test',60)", [U1, reg1]), /checkout_closed/);
await db.exec("update public.stepup_settings set checkout_open = true");
let ord;
await t("server creates an early-bird order with the price from the database", async () => { ord = (await db.query("select * from public.stepup_create_order($1,$2,'IELS-S-270111-AAAAAAAAA1','local_test',60)", [U1, reg1])).rows[0]; return ord; },
  (o) => (o.amount_idr === 170000 && o.list_price_idr === 200000 && o.early_bird && /^SUI-\d{4}-\d{5}$/.test(o.invoice_no) ? null : JSON.stringify(o)));
await t("a second checkout reuses the live order", () => db.query("select order_id from public.stepup_create_order($1,$2,'IELS-S-270111-AAAAAAAAA2','local_test',60)", [U1, reg1]),
  (r) => (r.rows[0].order_id === ord.order_id ? null : r.rows[0].order_id));
await t("amount mismatch is flagged, not paid", () => db.query("select public.stepup_apply_payment($1,'paid',1000,'IDR','tx1','qris','settlement','accept') o", [ord.order_id]), (r) => (r.rows[0].o === "amount_mismatch" ? null : r.rows[0].o));
await t("paid activates the registration once", async () => {
  const a = (await db.query("select public.stepup_apply_payment($1,'paid',170000,'IDR','tx1','qris','settlement','accept') o", [ord.order_id])).rows[0].o;
  const b = (await db.query("select public.stepup_apply_payment($1,'paid',170000,'IDR','tx1','qris','settlement','accept') o", [ord.order_id])).rows[0].o;
  const r = (await db.query("select status, elco_grant_status from public.stepup_registrations where id = $1", [reg1])).rows[0];
  return [a, b, r];
}, ([a, b, r]) => (a === "activated" && b === "already_paid" && r.status === "paid" && r.elco_grant_status === "pending" ? null : JSON.stringify([a, b, r])));
await t("late pending after paid is ignored", () => db.query("select public.stepup_apply_payment($1,'pending',170000,'IDR','tx1','qris','pending',null) o", [ord.order_id]), (r) => (r.rows[0].o === "ignored_stale" ? null : r.rows[0].o));

// Elite cap: 1 seat.
await db.exec("update public.stepup_cohorts set elite_cap = 1, early_bird_ends_at = now() - interval '1 day'");
const reg2 = (await as("authenticated", U2, "select (public.stepup_save_registration($1, 6, $2)).id", [cohort, JSON.stringify(answers)])).rows[0].id;
await as("authenticated", U2, "select public.stepup_submit_registration($1,'elite',true,true,true,false,false)", [reg2]);
const reg3 = (await as("authenticated", U3, "select (public.stepup_save_registration($1, 6, $2)).id", [cohort, JSON.stringify(answers)])).rows[0].id;
await as("authenticated", U3, "select public.stepup_submit_registration($1,'elite',true,true,true,false,false)", [reg3]);
await t("standard price after early bird ends", () => db.query("select amount_idr, early_bird from public.stepup_create_order($1,$2,'IELS-S-270111-BBBBBBBBB1','local_test',60)", [U2, reg2]),
  (r) => (r.rows[0].amount_idr === 500000 && !r.rows[0].early_bird ? null : JSON.stringify(r.rows[0])));
await te("Elite cap holds while another live order exists", () => db.query("select public.stepup_create_order($1,$2,'IELS-S-270111-CCCCCCCCC1','local_test',60)", [U3, reg3]), /elite_full/);

// Visibility
await db.exec(`insert into public.stepup_sessions (cohort_id, week, title, starts_at, ends_at, meeting_url) values ('${cohort}', 1, 'Workplace English foundations', now() + interval '10 days', now() + interval '10 days 90 minutes', 'https://meet.example/x');
  insert into public.stepup_opportunities (title, organisation, verification, status) values ('Marketing Intern', 'Acme', 'verified_public', 'open'), ('Lead only', 'Maybe Co', 'lead', 'open');`);
await t("paid participant sees sessions and only verified opportunities", async () => [
  (await as("authenticated", U1, "select count(*)::int n from public.stepup_sessions")).rows[0].n,
  (await as("authenticated", U1, "select title from public.stepup_opportunities")).rows.map((x) => x.title)], ([s, o]) => (s === 1 && o.length === 1 && o[0] === "Marketing Intern" ? null : JSON.stringify([s, o])));
await t("unpaid registrant sees no sessions or opportunities", async () => [
  (await as("authenticated", U2, "select count(*)::int n from public.stepup_sessions")).rows[0].n,
  (await as("authenticated", U2, "select count(*)::int n from public.stepup_opportunities")).rows[0].n], ([s, o]) => (s === 0 && o === 0 ? null : JSON.stringify([s, o])));
await t("participant saves then applies, with history", async () => {
  const opp = (await db.query("select id from public.stepup_opportunities where title = 'Marketing Intern'")).rows[0].id;
  await as("authenticated", U1, "select public.stepup_my_application($1,'saved',null,false)", [opp]);
  await as("authenticated", U1, "select public.stepup_my_application($1,'applied','Sent on their site',true)", [opp]);
  return (await as("authenticated", U1, "select to_status from public.stepup_application_events order by id")).rows.map((x) => x.to_status);
}, (r) => (r.join(",") === "saved,applied" ? null : r.join(",")));
await te("participant cannot apply to a lead", async () => {
  const opp = (await db.query("select id from public.stepup_opportunities where title = 'Lead only'")).rows[0].id;
  await as("authenticated", U1, "select public.stepup_my_application($1,'saved',null,false)", [opp]);
}, /not_available/);

// Staff and mentor access
await t("granted staff sees all registrations; founder too", async () => [
  (await as("authenticated", STAFF, "select count(*)::int n from public.stepup_registrations")).rows[0].n,
  (await as("authenticated", FOUNDER, "select count(*)::int n from public.stepup_registrations")).rows[0].n], ([a, b]) => (a === 3 && b === 3 ? null : `${a},${b}`));
await t("unassigned mentor sees nothing", () => as("authenticated", MENTOR, "select count(*)::int n from public.stepup_registrations"), (r) => (r.rows[0].n === 0 ? null : r.rows[0].n));
await t("staff assigns a mentor", () => as("authenticated", STAFF, "update public.stepup_registrations set mentor_person_id = 'PPL-0050' where id = $1 returning id", [reg1]), (r) => (r.rows.length === 1 ? null : "no row"));
await t("mentor now sees only the assigned participant and can assess readiness", async () => [
  (await as("authenticated", MENTOR, "select count(*)::int n from public.stepup_registrations")).rows[0].n,
  (await as("authenticated", MENTOR, "update public.stepup_registrations set readiness_status = 'career_ready' where id = $1 returning readiness_status", [reg1])).rows[0]?.readiness_status],
  ([n, s]) => (n === 1 && s === "career_ready" ? null : `${n},${s}`));
await te("mentor cannot change status or mentor", () => as("authenticated", MENTOR, "update public.stepup_registrations set status = 'completed' where id = $1", [reg1]), /not_allowed/);
await te("staff cannot flip the settings switches (founders only)", async () => {
  const r = await as("authenticated", STAFF, "update public.stepup_settings set checkout_open = false returning 1");
  if (!r.rows.length) throw new Error("blocked by row-level security");
}, /row-level|permission/);
await t("founder can change settings", () => as("authenticated", FOUNDER, "update public.stepup_settings set checkout_open = false returning checkout_open"), (r) => (r.rows[0]?.checkout_open === false ? null : "not updated"));
await t("staff completes a paid participant", () => as("authenticated", STAFF, "update public.stepup_registrations set status = 'completed' where id = $1 returning completed_at is not null c", [reg1]), (r) => (r.rows[0]?.c ? null : "no"));

// Guarantee Track: hidden until activated, fixed price even during early bird.
const g = readFileSync(join(dir, "20270202000000_step_up_guarantee.sql"), "utf8");
await db.exec(g); await db.exec(g);
ok("guarantee migration applies twice");
await t("inactive Guarantee Track is hidden from visitors", () => as("anon", null, "select count(*)::int n from public.stepup_packages where code = 'guarantee'"), (r) => (r.rows[0].n === 0 ? null : "visible"));
await db.exec("update public.stepup_settings set registration_open = true, checkout_open = true; update public.stepup_cohorts set early_bird_ends_at = now() + interval '5 days'");
const U4 = "77777777-7777-7777-7777-777777777777";
await db.exec(`insert into auth.users values ('${U4}','d@x.test')`);
const reg4 = (await as("authenticated", U4, "select (public.stepup_save_registration($1, 6, $2)).id", [cohort, JSON.stringify(answers)])).rows[0].id;
await te("cannot submit an inactive Guarantee Track", () => as("authenticated", U4, "select public.stepup_submit_registration($1,'guarantee',true,true,true,false,false)", [reg4]), /invalid: package/);
await db.exec("update public.stepup_packages set active = true where code = 'guarantee'");
await t("submit the active Guarantee Track", () => as("authenticated", U4, "select (public.stepup_submit_registration($1,'guarantee',true,true,true,false,false)).status", [reg4]), (r) => (r.rows[0].status === "submitted" ? null : r.rows[0].status));
let go;
const price = readFileSync(join(dir, "20270203000000_step_up_guarantee_price.sql"), "utf8");
await db.exec(price); await db.exec(price);
await t("Guarantee order gets the early-bird price", async () => { go = (await db.query("select * from public.stepup_create_order($1,$2,'IELS-S-270202-DDDDDDDDD1','local_test',60)", [U4, reg4])).rows[0]; return go; },
  (o) => (o.amount_idr === 1020000 && o.list_price_idr === 1200000 && o.early_bird ? null : JSON.stringify(o)));
await t("Guarantee payment activates", () => db.query("select public.stepup_apply_payment($1,'paid',1020000,'IDR','tx9','qris','settlement','accept') o", [go.order_id]), (r) => (r.rows[0].o === "activated" ? null : r.rows[0].o));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
