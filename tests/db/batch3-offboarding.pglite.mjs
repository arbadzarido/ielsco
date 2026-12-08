// Batch 3 closing (20261224000000) on PGlite with Supabase-like roles. Fake people only.
// Not part of `npm test` (needs @electric-sql/pglite). Copy next to a PGlite install and run:
//   node batch3-offboarding.pglite.mjs <repo>/supabase/migrations
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import crypto from "node:crypto";

const [dir] = process.argv.slice(2);
const ADMIN = "11111111-1111-1111-1111-111111111111", ALYA = "22222222-2222-2222-2222-222222222222",
  STRANGER = "33333333-3333-3333-3333-333333333333", UNCONF = "44444444-4444-4444-4444-444444444444";
let pass = 0, fail = 0;
const ok = (n) => { pass++; console.log("PASS", n); };
const bad = (n, w) => { fail++; console.log("FAIL", n, "->", w); };
const sha = (t) => crypto.createHash("sha256").update(t).digest("hex");
const TOK_A = "tokA_" + "a".repeat(40), TOK_X = "tokX_" + "x".repeat(40), TOK_T = "tokT_" + "t".repeat(40);

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create schema extensions;
  create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth, extensions to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  create table public.staff_roles (user_id uuid primary key, role text);
  create function public.is_site_admin() returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.staff_roles r where r.user_id = (select auth.uid()) and r.role = 'admin') $$;
  create function public.os_is_founder() returns boolean language sql stable as $$ select false $$;
  insert into auth.users values ('${ADMIN}', 'admin@example.test', now()), ('${ALYA}', 'Alya@Example.test', now()),
    ('${STRANGER}', 'nobody@example.test', now()), ('${UNCONF}', 'budi@example.test', null);
  insert into public.staff_roles values ('${ADMIN}', 'admin');`);

const mig = readFileSync(join(dir, "20261224000000_batch3_offboarding.sql"), "utf8");
await db.exec(mig);
await db.exec(mig); // idempotent
ok("migration applies twice");

await db.exec(`insert into public.b3_members (id, full_name, email, division, role, position, status, exclusion_reason, invite_token_hash) values
  ('B3-04', 'Alya Test Member', 'alya@example.test', 'Marketing', 'Marketing Associate', 'Associate', 'eligible', null, '${sha(TOK_A)}'),
  ('B3-05', 'Budi Test', 'budi@example.test', 'Creative', 'Creative Associate', 'Associate', 'eligible', null, null),
  ('B3-03', 'Resigned Person', 'gone@example.test', 'Marketing', 'Marketing Manager', 'Manager', 'excluded', 'Resigned', '${sha(TOK_X)}'),
  ('B3-T1', '[TEST] Tester', 'tester@example.test', 'Operations', 'Test Associate', 'Associate', 'test', null, '${sha(TOK_T)}')`);

async function as(uid, fn) {
  await db.exec(`set role ${uid ? "authenticated" : "anon"}; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); }
}
const q = (sql, params) => db.query(sql, params);
async function expectErr(name, f, re) {
  try { await f(); bad(name, "no error"); } catch (e) { re.test(e.message) ? ok(name) : bad(name, e.message); }
}

const good = {
  q01: 4, q02: "Ran the campaign calendar.", q04: 3, q05: 2, q07: 4, q08: "Sometimes", q10: ["Writing", "Teamwork"],
  q11: 3, q13: "Somewhat negatively", q14: 2, q16: "Start explaining changes earlier.", q17: 6, q19: "Honestly, it was messy.",
};

// --- Access: anonymous ------------------------------------------------------------------------------------------------
await as(null, async () => {
  const none = await q(`select public.b3_portal(null) r`);
  none.rows[0].r === null ? ok("anon without token gets nothing") : bad("anon no token", none.rows[0].r);
  const wrong = await q(`select public.b3_portal($1) r`, ["wrong_" + "z".repeat(40)]);
  wrong.rows[0].r === null ? ok("wrong token gets nothing") : bad("wrong token", wrong.rows[0].r);
  const ex = await q(`select public.b3_portal($1) r`, [TOK_X]);
  ex.rows[0].r === null ? ok("excluded member's token resolves to nothing") : bad("excluded token", ex.rows[0].r);
  const a = (await q(`select public.b3_portal($1) r`, [TOK_A])).rows[0].r;
  a?.member?.full_name === "Alya Test Member" && a.member.first_name === "Alya" && a.feedback === null && a.certificate === null
    ? ok("token opens own portal") : bad("token portal", JSON.stringify(a));
  await expectErr("anon cannot read roster table", () => q(`select * from public.b3_members`), /permission denied/);
  await expectErr("anon cannot insert feedback directly", () => q(`insert into public.b3_feedback(member_id, answers) values ('B3-04','{}')`), /permission denied/);
  await expectErr("excluded cannot submit", () => q(`select public.b3_submit_feedback($1, $2)`, [TOK_X, good]), /not_eligible/);
  await expectErr("missing required answers refused", () => q(`select public.b3_submit_feedback($1, $2)`, [TOK_A, { q01: 4 }]), /invalid_answers: .*q02/);
  await expectErr("rating out of range refused", () => q(`select public.b3_submit_feedback($1, $2)`, [TOK_A, { ...good, q01: 9 }]), /invalid_answers: q01/);
  await expectErr("unknown choice refused", () => q(`select public.b3_submit_feedback($1, $2)`, [TOK_A, { ...good, q08: "Maybe" }]), /invalid_answers: q08/);
  await expectErr("unknown key refused", () => q(`select public.b3_submit_feedback($1, $2)`, [TOK_A, { ...good, q99: "x" }]), /invalid_answers: q99/);
  await expectErr("too long text refused", () => q(`select public.b3_submit_feedback($1, $2)`, [TOK_A, { ...good, q02: "x".repeat(4001) }]), /invalid_answers: q02/);
  await expectErr("duplicate multi refused", () => q(`select public.b3_submit_feedback($1, $2)`, [TOK_A, { ...good, q10: ["Writing", "Writing"] }]), /invalid_answers: q10/);

  const r1 = (await q(`select public.b3_submit_feedback($1, $2) r`, [TOK_A, good])).rows[0].r;
  /^IELSCO-B3-[0-9A-F]{8}$/.test(r1.certificate_id) && r1.version === 1 ? ok("negative-leaning feedback still issues a certificate") : bad("submit", JSON.stringify(r1));
  const r2 = (await q(`select public.b3_submit_feedback($1, $2) r`, [TOK_A, good])).rows[0].r;
  r2.version === 1 && r2.certificate_id === r1.certificate_id ? ok("identical resubmit is a no-op") : bad("resubmit same", JSON.stringify(r2));
  const r3 = (await q(`select public.b3_submit_feedback($1, $2) r`, [TOK_A, { ...good, q03: "Proud of the launch" }])).rows[0].r;
  r3.version === 2 && r3.certificate_id === r1.certificate_id ? ok("edit bumps version, same certificate") : bad("edit", JSON.stringify(r3));

  const v = (await q(`select public.b3_verify_certificate($1) r`, [r1.certificate_id.toLowerCase()])).rows[0].r;
  v?.valid === true && v.full_name === "Alya Test Member" && v.role === "Marketing Associate" && !("email" in v)
    ? ok("public verification shows only certificate fields") : bad("verify", JSON.stringify(v));
  const nv = (await q(`select public.b3_verify_certificate('IELSCO-B3-00000000') r`)).rows[0].r;
  nv === null ? ok("unknown certificate id is not verified") : bad("verify unknown", JSON.stringify(nv));

  // Career preferences
  await expectErr("career needs acknowledgement", () => q(`select public.b3_save_career($1, $2)`, [TOK_A, { industries: ["Law"] }]), /acknowledgement/);
  await expectErr("career rejects unknown industry", () => q(`select public.b3_save_career($1, $2)`, [TOK_A, { acknowledged: true, industries: ["Crypto"] }]), /invalid_career/);
  await expectErr("career rejects http link", () => q(`select public.b3_save_career($1, $2)`, [TOK_A, { acknowledged: true, cv_url: "http://x.test/cv" }]), /https/);
  await expectErr("career rejects min above max", () => q(`select public.b3_save_career($1, $2)`, [TOK_A, { acknowledged: true, comp_min: 900, comp_max: 600 }]), /comp_min/);
  await q(`select public.b3_save_career($1, $2)`, [TOK_A, { acknowledged: true, industries: ["Education", "Consulting"], countries: ["Singapore"],
    work_arrangements: ["Remote"], comp_currency: "SGD", comp_min: 600, comp_max: 900, comp_period: "month", availability: "Within 1 month",
    opportunity_interests: ["internship", "gif_summer_committee"], consents: { contact: true, share: false, gif: true } }]);
  ok("career preferences saved");
  await q(`select public.b3_save_career($1, $2)`, [TOK_A, { acknowledged: true, industries: ["Education"], consents: { contact: true, gif: false } }]);
  ok("career preferences edited");

  // LinkedIn
  await expectErr("linkedin needs a linkedin.com/in link", () => q(`select public.b3_request_linkedin($1, $2)`, [TOK_A, { profile_url: "https://example.test/me", role_text: "x", contributions: "y" }]), /profile_url/);
  await q(`select public.b3_request_linkedin($1, $2)`, [TOK_A, { profile_url: "https://www.linkedin.com/in/alya-test", role_text: "Marketing Associate", contributions: "Ran the calendar", skills: ["Writing"] }]);
  ok("linkedin request saved");
});

// --- Signed-in access by confirmed email -------------------------------------------------------------------------------
await as(ALYA, async () => {
  const r = (await q(`select public.b3_portal(null) r`)).rows[0].r;
  r?.member?.id === "B3-04" && r.certificate?.id ? ok("signed-in account with roster email opens portal (case-insensitive)") : bad("signed in", JSON.stringify(r));
  const t = await q(`select count(*)::int n from public.b3_feedback`);
  t.rows[0].n === 0 ? ok("member cannot read feedback table (RLS)") : bad("member RLS", t.rows[0].n);
  await expectErr("member cannot set linkedin status", () => q(`select public.b3_admin_linkedin('B3-04', 'completed')`), /not_allowed/);
});
await as(UNCONF, async () => {
  const r = (await q(`select public.b3_portal(null) r`)).rows[0].r;
  r === null ? ok("unconfirmed email does not resolve") : bad("unconfirmed", JSON.stringify(r));
});
await as(STRANGER, async () => {
  const r = (await q(`select public.b3_portal(null) r`)).rows[0].r;
  r === null ? ok("stranger gets nothing") : bad("stranger", JSON.stringify(r));
});

// --- Founder / admin -------------------------------------------------------------------------------------------------
await as(ADMIN, async () => {
  const n = (await q(`select (select count(*) from public.b3_members)::int m, (select count(*) from public.b3_feedback)::int f,
    (select count(*) from public.b3_feedback_history)::int h, (select count(*) from public.b3_certificates)::int c`)).rows[0];
  n.m === 4 && n.f === 1 && n.h === 2 && n.c === 1 ? ok("admin reads all; history keeps both versions; one certificate") : bad("admin counts", JSON.stringify(n));
  const c = (await q(`select consent_contact_at is not null c, consent_gif_at is null g, consent_share_at is null s from public.b3_career_prefs`)).rows[0];
  c.c && c.g && c.s ? ok("consents are separate and withdrawable") : bad("consents", JSON.stringify(c));
  await q(`select public.b3_admin_linkedin('B3-04', 'approved', 'Happy to')`);
  await q(`select public.b3_admin_linkedin('B3-04', 'completed')`);
  const l = (await q(`select status, decided_at is not null d, completed_at is not null c from public.b3_linkedin_requests`)).rows[0];
  l.status === "completed" && l.d && l.c ? ok("founder approves then marks completed") : bad("linkedin admin", JSON.stringify(l));
  const mid = (await q(`select public.b3_admin_match(null, 'B3-04', 'internship', 'Remote marketing intern, SG partner', 'suggested', null) id`)).rows[0].id;
  await q(`select public.b3_admin_match($1, 'B3-04', 'internship', 'Remote marketing intern, SG partner', 'contacted', 'Asked first')`, [mid]);
  ok("founder adds and updates a match");
  await expectErr("cannot match an excluded person", () => q(`select public.b3_admin_match(null, 'B3-03', 'internship', 'x role', 'suggested')`), /not_eligible/);
  await expectErr("cannot log email to excluded", () => q(`select public.b3_admin_log_email('B3-03', 'sent', 'gone@example.test', 'arbadza@ielsco.com')`), /not_eligible/);
  await expectErr("recipient must match roster", () => q(`select public.b3_admin_log_email('B3-04', 'sent', 'other@example.test', 'arbadza@ielsco.com')`), /recipient_mismatch/);
  await q(`select public.b3_admin_log_email('B3-04', 'failed', 'alya@example.test', 'arbadza@ielsco.com', 'timeout')`);
  await q(`select public.b3_admin_log_email('B3-04', 'sent', 'ALYA@example.test', 'arbadza@ielsco.com')`);
  await expectErr("second sent for the same member is refused", () => q(`select public.b3_admin_log_email('B3-04', 'sent', 'alya@example.test', 'arbadza@ielsco.com')`), /duplicate key|unique/);
});

// Linkedin locked after review
await as(null, async () => {
  await expectErr("member cannot edit a reviewed linkedin request", () => q(`select public.b3_request_linkedin($1, $2)`, [TOK_A, { profile_url: "https://www.linkedin.com/in/alya-test", role_text: "x", contributions: "y" }]), /already_reviewed/);
  const ex = (await q(`select count(*)::int n from public.b3_members`).catch(() => ({ rows: [{ n: -1 }] }))).rows[0].n;
  ex === -1 ? ok("anon still blocked from roster") : bad("anon roster", ex);
  const t = (await q(`select public.b3_submit_feedback($1, $2) r`, [TOK_T, good])).rows[0].r;
  const v = (await q(`select public.b3_verify_certificate($1) r`, [t.certificate_id])).rows[0].r;
  v.test === true && v.valid === false ? ok("test certificates verify as test, never valid") : bad("test cert", JSON.stringify(v));
});

// Excluded people keep their row (never deleted) and get no certificate.
const kept = (await q(`select count(*)::int n from public.b3_members where status = 'excluded'`)).rows[0].n;
const noCert = (await q(`select count(*)::int n from public.b3_certificates c join public.b3_members m on m.id = c.member_id where m.status = 'excluded'`)).rows[0].n;
kept === 1 && noCert === 0 ? ok("excluded record kept, no certificate") : bad("excluded", `${kept} ${noCert}`);
await expectErr("feedback rows cannot be orphaned by deleting a member", () => q(`delete from public.b3_members where id = 'B3-04'`), /foreign key/);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
