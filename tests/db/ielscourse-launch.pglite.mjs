// IELScourse launch (20261220000000) on PGlite: open classes, 8 public sessions a month, Studio availability. Based on the journey test.
// Journey (20261219000000) on PGlite: one monthly structure for Collective / Studio / One, CEFR-level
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

for (const f of ["20261219000000_ielscourse_journey.sql", "20261220000000_ielscourse_launch.sql"]) await db.exec(readFileSync(join(dir, f), "utf8"));
await db.exec(readFileSync(join(dir, "20261220000000_ielscourse_launch.sql"), "utf8")); // idempotent: a second run changes nothing
await db.exec(`grant all on all tables in schema public to service_role; grant all on all sequences in schema public to service_role;`);
ok("launch migration applies twice (idempotent)");
const as = async (who) => {
  if (who === "svc") { await db.exec(`reset role; select set_config('request.jwt.claims', '', false); set role service_role`); return; }
  await db.exec(`reset role; select set_config('request.jwt.claims', '${JSON.stringify({ sub: U[who], role: "authenticated" })}', false); set role authenticated`);
};
const q = async (who, sql, params) => { await as(who); return (await db.query(sql, params)).rows; };
const val = async (who, sql, params) => Object.values((await q(who, sql, params))[0] ?? {})[0];
const expectErr = async (n, who, sql, params, re) => { try { await q(who, sql, params); bad(n, "no error"); } catch (e) { re.test(e.message) ? ok(n) : bad(n, e.message); } };
let seq = 0;
const oid = () => `IELS-C-261220-${(++seq).toString(16).toUpperCase().padStart(10, "0")}`;
const order = (who, product, cohort) => q("svc", `select * from public.course_create_order($1, $2, $3, null, $4, 'production', 60, false, null)`, [U[who], product, cohort, oid()]).then((r) => r[0]);
const pay = async (o) => { await q("svc", `select public.course_order_snap($1, 'tok', 'https://app.midtrans.com/x')`, [o.order_id]); return val("svc", `select public.course_apply_payment($1, 'paid', $2, 'IDR', 'tx-' || $1, 'qris', 'settlement', null)`, [o.order_id, Number(o.amount_idr)]); };

const pub = await q("svc", `select id, level, status, capacity, tutor_id from public.course_cohorts where product = 'collective' order by level`);
check("4 public classes, one per CEFR transition, all open", pub.length === 4 && pub.map((r) => r.level).join(",") === "A1-A2,A2-B1,B1-B2,B2-C1" && pub.every((r) => r.status === "open" && r.capacity === 20), JSON.stringify(pub));
check("tutor assigned to the active mentor", pub.every((r) => r.tutor_id === U.admin));
const st = await q("svc", `select s.level, p.level as pub_level, s.status, s.capacity from public.course_cohorts s join public.course_cohorts p on p.id = s.public_cohort_id where s.product = 'studio'`);
check("8 Studio groups (2 per level), open, linked to the same-level public class", st.length === 8 && st.every((r) => r.level === r.pub_level && r.status === "open" && r.capacity === 5), JSON.stringify(st));
const perMonth = await q("svc", `select cohort_id, to_char(starts_at at time zone 'Asia/Jakarta', 'YYYY-MM') m, count(*)::int n from public.course_class_sessions group by 1, 2`);
check("exactly 8 public sessions every month Dec–Jun for every class", perMonth.length === 4 * 7 && perMonth.every((r) => r.n === 8), JSON.stringify(perMonth.slice(0, 3)));
const times = await q("svc", `select distinct to_char(starts_at at time zone 'Asia/Jakarta', 'Dy HH24:MI') t, extract(epoch from ends_at - starts_at)::int / 60 mins from public.course_class_sessions order by 1`);
check("sessions are Thursday 19:00 and Saturday 14:00 WIB, 90 minutes", times.map((r) => `${r.t}/${r.mins}`).join(",") === "Sat 14:00/90,Thu 19:00/90", JSON.stringify(times));
check("first session is Thu 3 Dec 2026 19:00 WIB (12:00 UTC)", (await val("svc", `select min(starts_at) = '2026-12-03T12:00:00Z'::timestamptz from public.course_class_sessions`)) === true);

const A = "c0000000-0000-4000-8000-0000000000b1", S = "5c000000-0000-4000-8000-0000000000b1";
const o1 = await order("s1", "collective", A);
check("Collective order on the B1→B2 public class Rp199,000", Number(o1.amount_idr) === 199000);
check("Collective payment activates", (await pay(o1)) === "activated");
const o2 = await order("s2", "studio", S);
check("Studio order on its group Rp399,000", Number(o2.amount_idr) === 399000);
check("Studio payment activates", (await pay(o2)) === "activated");
const o3 = await order("s3", "one", A);
check("One order on the public class Rp549,000", Number(o3.amount_idr) === 549000);
check("One payment activates with 4 private sessions", (await pay(o3)) === "activated" && (await val("svc", `select sessions_total from public.tutoring_enrolments where student_id = $1`, [U.s3])) === 4);
check("Studio member sees the public class's sessions", (await val("s2", `select count(*)::int from public.course_class_sessions where cohort_id = $1`, [A])) === 56);

// Studio availability
const later = new Date(Date.now() + 3 * 864e5); later.setUTCMinutes(0, 0, 0);
const h1 = later.toISOString(), h2 = new Date(later.getTime() + 3600e3).toISOString();
await q("s2", `select public.course_set_availability($1, $2::jsonb, 'evenings')`, [S, JSON.stringify([h1, h2, h1, "2020-01-01T10:00:00.000Z", "not-a-date"])]);
const saved = await q("s2", `select slots, note from public.course_group_availability where cohort_id = $1`, [S]);
check("availability saved: duplicates, past and malformed values dropped", saved.length === 1 && saved[0].slots.length === 2 && saved[0].note === "evenings", JSON.stringify(saved));
await expectErr("a non-member can't set the group's availability", "s1", `select public.course_set_availability('${S}', '[]'::jsonb, null)`, [], /not_enrolled/);
await expectErr("availability only for semi-private groups", "s1", `select public.course_set_availability('${A}', '[]'::jsonb, null)`, [], /not_a_group/);
check("another student can't read it", (await val("s1", `select count(*)::int from public.course_group_availability`)) === 0);
check("the group's tutor can read it", (await val("admin", `select count(*)::int from public.course_group_availability where cohort_id = $1`, [S])) === 1);
check("tutor notified", (await val("svc", `select count(*)::int from public.tutoring_notifications where user_id = $1 and kind = 'group_availability'`, [U.admin])) === 1);
const gs = await val("admin", `select public.course_save_session(null, $1, $2::timestamptz, $2::timestamptz + interval '60 minutes', 'Semi-private session', null, 'scheduled')`, [S, h1]);
check("tutor books the group session at a chosen hour; member sees it", !!gs && (await val("s2", `select count(*)::int from public.course_class_sessions where cohort_id = $1`, [S])) === 1);
check("a Collective member does not see the semi-private session", (await val("s1", `select count(*)::int from public.course_class_sessions where cohort_id = $1`, [S])) === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
