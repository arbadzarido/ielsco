// IELScourse learner journey (20261219000000) on PGlite: one monthly structure for Collective / Studio / One, CEFR-level
// groups, semi-private groups linked to a public class, One's private sessions as a paid tutoring enrolment, registrations,
// seat counting across linked groups, refunds and the legacy One instalment path. Not part of `npm test`.
// Run from a folder with PGlite installed:  node ielscourse-journey.pglite.mjs <repo>/supabase/migrations
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
const U = {
  admin: "00000000-0000-0000-0000-0000000000a1", s1: "00000000-0000-0000-0000-0000000000b1", s2: "00000000-0000-0000-0000-0000000000b2",
  s3: "00000000-0000-0000-0000-0000000000b3", s4: "00000000-0000-0000-0000-0000000000b4", s5: "00000000-0000-0000-0000-0000000000b5",
};
let pass = 0, fail = 0;
const ok = (n) => { pass++; console.log("PASS", n); };
const bad = (n, w) => { fail++; console.log("FAIL", n, "->", w); };
const check = (n, cond, w = "") => (cond ? ok(n) : bad(n, w));
const db = new PGlite({ extensions: { pgcrypto, btree_gist } });
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;
  create table public.users (id uuid primary key, full_name text);
  create table public.staff_roles (user_id uuid primary key, role text not null);
  insert into auth.users values ${Object.entries(U).map(([k, v]) => `('${v}', '${k}@example.test', now())`).join(", ")};
  insert into public.staff_roles values ('${U.admin}', 'admin');
`);
for (const f of ["20261201000000_tutoring_platform.sql", "20261201010000_tutoring_dashboard_rpcs.sql", "20261201020000_tutoring_revoke_anon_helpers.sql",
  "20261210000000_ielscourse_payments.sql", "20261212000000_ielscourse_classroom.sql"]) {
  await db.exec(readFileSync(join(dir, f), "utf8"));
}
await db.exec(`grant all on all tables in schema public to service_role; grant all on all sequences in schema public to service_role;`);
// A legacy One enrolment created before this release (must stay payable).
await db.exec(`insert into public.tutoring_mentors (user_id, display_name, is_active) values ('${U.admin}', 'Arbadza Rido', true) on conflict (user_id) do nothing`);
const legacyE = (await db.query(`select public.tutoring_create_enrolment_core($1, $2, 'growth', 'full', null, null, $2) as id`, [U.s5, U.admin])).rows[0].id;
await db.exec(readFileSync(join(dir, "20261219000000_ielscourse_journey.sql"), "utf8"));
await db.exec(`grant all on all tables in schema public to service_role; grant all on all sequences in schema public to service_role;`);
ok("migrations apply (journey after payments + classroom)");

const as = async (who) => {
  if (who === "svc") { await db.exec(`reset role; select set_config('request.jwt.claims', '', false); set role service_role`); return; }
  await db.exec(`reset role; select set_config('request.jwt.claims', '${JSON.stringify({ sub: U[who], role: "authenticated" })}', false); set role authenticated`);
};
const q = async (who, sql, params) => { await as(who); return (await db.query(sql, params)).rows; };
const val = async (who, sql, params) => Object.values((await q(who, sql, params))[0] ?? {})[0];
const expectErr = async (n, who, sql, params, re) => { try { await q(who, sql, params); bad(n, "no error"); } catch (e) { re.test(e.message) ? ok(n) : bad(n, e.message); } };
let seq = 0;
const oid = () => `IELS-C-261219-${(++seq).toString(16).toUpperCase().padStart(10, "0")}`;
const order = (who, product, cohort, reg = null) =>
  q("svc", `select * from public.course_create_order($1, $2, $3, null, $4, 'production', 60, false, $5)`, [U[who], product, cohort, oid(), reg]).then((r) => r[0]);
const snap = (id) => q("svc", `select public.course_order_snap($1, 'tok-' || $1, 'https://app.midtrans.com/snap/v4/redirection/x')`, [id]);
const apply = (id, result, gross, ts = result === "paid" ? "settlement" : result) =>
  val("svc", `select public.course_apply_payment($1, $2, $3, 'IDR', 'tx-' || $1, 'qris', $4, null)`, [id, result, gross, ts]);
const save = (args) => val("admin", `select public.course_admin_save_cohort(${args})`);

// ── Plans ──
const plans = await q("anon", `select code, product, price_idr::int as price, public_sessions, extra_sessions, extra_format from public.course_plans order by price_idr`);
check("three monthly plans, public read", plans.length === 3, JSON.stringify(plans));
check("Collective Rp199,000 = 8 public", JSON.stringify(plans[0]) === JSON.stringify({ code: "collective_monthly", product: "collective", price: 199000, public_sessions: 8, extra_sessions: 0, extra_format: "none" }), JSON.stringify(plans[0]));
check("Studio Rp399,000 = 8 public + 4 semi-private", plans[1].price === 399000 && plans[1].public_sessions === 8 && plans[1].extra_sessions === 4 && plans[1].extra_format === "semi_private");
check("One Rp549,000 = 8 public + 4 private", plans[2].price === 549000 && plans[2].public_sessions === 8 && plans[2].extra_sessions === 4 && plans[2].extra_format === "private");

// ── Cohorts ──
const P1 = await save(`null, 'collective', 'B1-B2 public class', 3, 'open', 'Tue and Thu 19:30-21:00 WIB', '2026-12-08', null, null, 'B1-B2', null`);
check("public class group saved with a CEFR level", (await val("admin", `select level from public.course_cohorts where id = $1`, [P1])) === "B1-B2");
await expectErr("studio group cannot open without its public class", "admin", `select public.course_admin_save_cohort(null, 'studio', 'S', 5, 'open', 'Sat 10:00 WIB', null, null, null, 'B1-B2', null)`, [], /studio_needs_public_class/);
await expectErr("only a studio group links to a public class", "admin", `select public.course_admin_save_cohort(null, 'collective', 'X', 5, 'open', 'Sat 10:00 WIB', null, null, null, null, '${P1}')`, [], /bad_public_cohort/);
await expectErr("a studio group cannot link to another studio group", "admin", `select public.course_admin_save_cohort(null, 'studio', 'S', 5, 'draft', null, null, null, null, null, '${await save(`null, 'studio', 'draft S', 5, 'draft', null, null, null, null, null, null`)}')`, [], /bad_public_cohort/);
const S1 = await save(`null, 'studio', 'B1-B2 semi-private A', 2, 'open', 'Sat 10:00-11:30 WIB', '2026-12-12', null, null, 'B1-B2', '${P1}'`);
await expectErr("student cannot save cohorts", "s1", `select public.course_admin_save_cohort(null, 'collective', 'C', 5, 'draft', null, null, null, null)`, [], /forbidden/);

// ── Registration (written by the server with the service role) ──
const reg = await val("svc", `insert into public.course_registrations (student_id, full_name, email, whatsapp, current_level, placement_level, placement_score, transition, purpose, main_skill, package, preferred_schedule)
  values ($1, 'Student One', 's1@example.test', '+62 812 3456 7890', 'unsure', 'B1', 58, 'B1-B2', 'work', 'speaking', 'one', 'Weekday evenings') returning id`, [U.s1]);
check("registration saved", !!reg);
await expectErr("registration rejects a bad WhatsApp number", "svc", `insert into public.course_registrations (student_id, full_name, email, whatsapp, current_level, transition, purpose, main_skill, package) values ('${U.s2}', 'S', 's2@example.test', 'abc', 'B1', 'B1-B2', 'study', 'overall', 'collective')`, [], /check/);
check("students read only their own registrations", (await val("s2", `select count(*)::int from public.course_registrations`)) === 0 && (await val("s1", `select count(*)::int from public.course_registrations`)) === 1);
await expectErr("students cannot write registrations directly", "s1", `insert into public.course_registrations (student_id, full_name, email, whatsapp, current_level, transition, purpose, main_skill, package) values ('${U.s1}', 'S', 's@example.test', '08123456789', 'B1', 'B1-B2', 'study', 'overall', 'collective')`, [], /permission|denied/);
await expectErr("an order cannot use someone else's registration", "svc", `select public.course_create_order('${U.s2}', 'one', '${P1}', null, 'IELS-C-261219-FFFFFFFFF1', 'production', 60, false, '${reg}')`, [], /forbidden/);

// ── Wrong group for the package ──
await expectErr("One must buy a public class group, not a semi-private group", "svc", `select public.course_create_order('${U.s1}', 'one', '${S1}', null, 'IELS-C-261219-FFFFFFFFF2', 'production', 60, false, null)`, [], /unknown_cohort/);
await expectErr("Studio must buy a semi-private group", "svc", `select public.course_create_order('${U.s1}', 'studio', '${P1}', null, 'IELS-C-261219-FFFFFFFFF3', 'production', 60, false, null)`, [], /unknown_cohort/);

// ── One: Rp549,000 from the plan, private sessions on payment ──
const o1 = await order("s1", "one", P1, reg);
check("One order amount comes from the plan (Rp549,000)", Number(o1.amount_idr) === 549000, o1.amount_idr);
check("One order is a monthly order on the public class", o1.plan_code === "one_monthly" && o1.cohort_id === P1 && o1.tutoring_instalment_id === null);
await snap(o1.order_id);
check("tampered amount refused", (await apply(o1.order_id, "paid", 199000)) === "amount_mismatch");
check("One payment activates", (await apply(o1.order_id, "paid", 549000)) === "activated");
check("duplicate notification idempotent", (await apply(o1.order_id, "paid", 549000)) === "already_paid");
const m1 = (await q("svc", `select * from public.course_memberships where order_id = $1`, [o1.order_id]))[0];
check("One membership on the public class, linked to its registration", m1.product === "one" && m1.cohort_id === P1 && m1.registration_id === reg);
const e1 = (await q("svc", `select * from public.tutoring_enrolments where id = $1`, [m1.tutoring_enrolment_id]))[0];
check("4 private sessions as an active, paid tutoring enrolment", e1 && e1.package_code === "one_monthly" && e1.sessions_total === 4 && e1.status === "active" && Number(e1.total_price_idr) === 549000, JSON.stringify(e1));
check("private sessions unlocked", (await val("s1", `select public.tutoring_sessions_unlocked($1)`, [e1.id])) === 4);
const p1 = (await q("svc", `select * from public.course_payment_orders where order_id = $1`, [o1.order_id]))[0];
check("tutoring invoice and receipt carry the order's numbers",
  (await val("svc", `select invoice_no from public.tutoring_invoices where enrolment_id = $1`, [e1.id])) === p1.invoice_no
  && (await val("svc", `select r.receipt_no from public.tutoring_receipts r join public.tutoring_payments p on p.id = r.payment_id where p.enrolment_id = $1`, [e1.id])) === p1.receipt_no, `${p1.invoice_no} ${p1.receipt_no}`);
check("one payment row recorded once", (await val("svc", `select count(*)::int from public.tutoring_payments where enrolment_id = $1`, [e1.id])) === 1);
check("One buyer notified once for the payment", (await val("svc", `select count(*)::int from public.tutoring_notifications where user_id = $1 and kind = 'payment_verified'`, [U.s1])) === 1);
check("registration marked paid", (await val("svc", `select status from public.course_registrations where id = $1`, [reg])) === "paid");
check("Circle + Elco AI entitlements for One", (await val("svc", `select string_agg(kind || ':' || status, ',' order by kind) from public.course_entitlements where membership_id = $1`, [m1.id])) === "circle:active,elco_ai:pending_activation");
await expectErr("the monthly private-session instalment can't be bought separately", "svc",
  `select public.course_create_order('${U.s1}', 'one', null, '${await val("svc", `select id from public.tutoring_instalments where enrolment_id = $1`, [e1.id])}', 'IELS-C-261219-FFFFFFFFF4', 'production', 60, true, null)`, [], /unknown_instalment|already_paid/);
check("One member is a member of the public class", (await val("s1", `select public.course_is_member($1)`, [P1])) === true);

// ── Studio: seat in the semi-private group AND its public class ──
const o2 = await order("s2", "studio", S1);
check("Studio order Rp399,000 on the semi-private group", Number(o2.amount_idr) === 399000 && o2.cohort_id === S1);
await snap(o2.order_id);
check("public class counts the Studio hold (1 One member + 1 Studio hold)", (await val("svc", `select public.course_seats_taken($1, null)`, [P1])) === 2);
check("Studio payment activates", (await apply(o2.order_id, "paid", 399000)) === "activated");
check("Studio member is a member of the linked public class", (await val("s2", `select public.course_is_member($1)`, [P1])) === true && (await val("s2", `select public.course_is_member($1)`, [S1])) === true);
check("Studio member can read their public class row", (await val("s2", `select count(*)::int from public.course_cohorts where id = $1`, [P1])) === 1);
check("Collective/One members cannot read the semi-private group row", (await val("s1", `select count(*)::int from public.course_cohorts where id = $1`, [S1])) === 0);
check("One member is not in the semi-private group", (await val("s1", `select public.course_is_member($1)`, [S1])) === false);
check("Studio creates no tutoring enrolment", (await val("svc", `select count(*)::int from public.tutoring_enrolments where student_id = $1`, [U.s2])) === 0);

// Public class capacity 3: s1 (One) + s2 (Studio) + one more.
const o3 = await order("s3", "collective", P1);
check("Collective order Rp199,000", Number(o3.amount_idr) === 199000);
await snap(o3.order_id);
await expectErr("public class full: a Studio buyer is refused even with room in the semi-private group", "svc", `select public.course_create_order('${U.s4}', 'studio', '${S1}', null, 'IELS-C-261219-FFFFFFFFF5', 'production', 60, false, null)`, [], /cohort_full/);
await expectErr("public class full: a One buyer is refused", "svc", `select public.course_create_order('${U.s4}', 'one', '${P1}', null, 'IELS-C-261219-FFFFFFFFF6', 'production', 60, false, null)`, [], /cohort_full/);
check("Collective payment activates", (await apply(o3.order_id, "paid", 199000)) === "activated");

// ── Classroom sees every package in the public class ──
const sess = await val("admin", `select public.course_save_session(null, $1, now() + interval '1 hour', now() + interval '150 minutes', 'Week 1', null, 'scheduled')`, [P1]);
await q("admin", `select public.course_record_attendance($1, $2, 'present', null)`, [sess, U.s2]);
ok("attendance recorded for a Studio member in the public class");
await q("admin", `select public.course_record_attendance($1, $2, 'late', null)`, [sess, U.s1]);
ok("attendance recorded for a One member in the public class");
await expectErr("attendance refused for a non-member", "admin", `select public.course_record_attendance('${sess}', '${U.s4}', 'present', null)`, [], /not_enrolled/);
const roster = await q("admin", `select student_id, package, level from public.course_roster($1) order by package`, [P1]);
check("roster lists all three packages", roster.map((r) => r.package).join(",") === "collective,one,studio", JSON.stringify(roster));
check("roster shows the registered CEFR level", roster.find((r) => r.student_id === U.s1)?.level === "B1-B2");
check("Studio member sees the public class sessions", (await val("s2", `select count(*)::int from public.course_class_sessions where cohort_id = $1`, [P1])) === 1);
check("Studio member sees their own attendance", (await val("s2", `select status from public.course_attendance where session_id = $1`, [sess])) === "present");

// ── Renewal and refund for One ──
const r1 = await order("s1", "one", P1);
check("One renewal keeps the seat (no hold)", r1.renewal_of === m1.id && (await val("svc", `select count(*)::int from public.course_seat_holds where order_id = $1`, [r1.order_id])) === 0);
await snap(r1.order_id);
check("renewal activates", (await apply(r1.order_id, "paid", 549000)) === "activated");
check("renewal adds a second month of 4 private sessions", (await val("svc", `select count(*)::int from public.tutoring_enrolments where student_id = $1 and package_code = 'one_monthly'`, [U.s1])) === 2);
const m2 = (await q("svc", `select * from public.course_memberships where order_id = $1`, [r1.order_id]))[0];
check("renewal starts when the current month ends", new Date(m2.period_start).getTime() === new Date(m1.period_end).getTime());
check("refund revokes the month", (await apply(r1.order_id, "refunded", 549000, "refund")) === "revoked");
check("refunded month's private sessions held for review", (await val("svc", `select status from public.tutoring_enrolments where id = $1`, [m2.tutoring_enrolment_id])) === "payment_review");
check("first month untouched", (await val("svc", `select status from public.tutoring_enrolments where id = $1`, [m1.tutoring_enrolment_id])) === "active");

// ── Legacy One packages ──
await expectErr("legacy One packages are no longer sold", "svc", `select public.course_self_enrol_one('${U.s4}', 'growth', 'full', null)`, [], /plan_unavailable/);
await expectErr("admins cannot hand-create a monthly enrolment", "admin", `select public.tutoring_create_enrolment('${U.s4}', '${U.admin}', 'one_monthly', 'full')`, [], /unknown_package/);
const li = await val("svc", `select id from public.tutoring_instalments where enrolment_id = $1`, [legacyE]);
const lo = (await q("svc", `select * from public.course_create_order($1, 'one', null, $2, $3, 'production', 60, true, null)`, [U.s5, li, oid()]))[0];
check("existing legacy instalment still payable (Rp329,000 Growth)", Number(lo.amount_idr) === 329000 && lo.plan_code === null);
await snap(lo.order_id);
check("legacy payment activates", (await apply(lo.order_id, "paid", 329000)) === "activated");
check("legacy enrolment active", (await val("svc", `select status from public.tutoring_enrolments where id = $1`, [legacyE])) === "active");

// ── Waitlist accepts One ──
check("waitlist accepts One with a level", !!(await val("svc", `insert into public.course_waitlist (product, student_id, preferred_times, level) values ('one', $1, 'mornings', 'A2-B1') returning id`, [U.s4])));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
