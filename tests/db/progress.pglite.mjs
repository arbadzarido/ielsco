// Progress (XP, levels, streaks, achievements) migration 20270112000000 on PGlite with Supabase-like roles and minimal
// activity tables. Not part of `npm test`. Run next to a PGlite install:
//   node --liftoff-only progress.pglite.mjs <repo>/supabase/migrations
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [dir] = process.argv.slice(2);
const U1 = "11111111-1111-1111-1111-111111111111", U2 = "22222222-2222-2222-2222-222222222222";
let pass = 0, fail = 0;
const ok = (n) => { pass++; console.log("PASS", n); };
const bad = (n, w) => { fail++; console.log("FAIL", n, "->", w); };
const t = async (n, fn, check) => { try { const r = await fn(); const w = check?.(r); w ? bad(n, w) : ok(n); } catch (e) { bad(n, e.message); } };
const te = async (n, fn, re) => { try { await fn(); bad(n, "succeeded"); } catch (e) { re.test(e.message) ? ok(`${n} (${e.message.slice(0, 50)})`) : bad(n, e.message); } };

const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated, service_role; grant execute on function auth.uid() to anon, authenticated, service_role;
  create table public.users (id uuid primary key, timezone text);
  create table public.circle_session_checkins (session_start timestamptz not null, user_id uuid not null, created_at timestamptz not null default now(), primary key (session_start, user_id));
  create table public.circle_posts (id uuid primary key default gen_random_uuid(), circle_id text, author_id uuid, parent_id uuid, body text, is_prompt boolean default false, created_at timestamptz default now(), removed_at timestamptz, removed_by uuid);
  create table public.connect_connections (user_a uuid, user_b uuid, source text, created_at timestamptz default now());
  create table public.goals (id uuid primary key default gen_random_uuid(), user_id uuid, updated_at timestamptz default now());
  create table public.goal_tasks (id uuid primary key default gen_random_uuid(), goal_id uuid, title text, is_completed boolean default false, created_at timestamptz default now());
  create table public.event_registrations (id uuid primary key default gen_random_uuid(), user_id uuid, event_id text, attended boolean default false, created_at timestamptz default now(), updated_at timestamptz default now());
  grant select, insert, update on all tables in schema public to authenticated;
  insert into auth.users values ('${U1}','a@x.test'),('${U2}','b@x.test');
  insert into public.users values ('${U1}','Asia/Jakarta'),('${U2}','Europe/London');
  -- History before the migration: two check-ins on consecutive days (backfill must count them).
  insert into public.circle_session_checkins (session_start, user_id, created_at) values
    (date_trunc('day', now()) - interval '2 days' + interval '12 hours', '${U1}', now() - interval '2 days'),
    (date_trunc('day', now()) - interval '1 day' + interval '12 hours', '${U1}', now() - interval '1 day');`);

const sql = readFileSync(join(dir, "20270112000000_progress_xp_streaks.sql"), "utf8");
await db.exec(sql); await db.exec(sql);
ok("migration applies twice (backfill is idempotent)");

async function as(uid, q, params = []) {
  await db.exec("begin");
  try {
    await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid || ""]);
    await db.exec("set local role authenticated");
    const r = await db.query(q, params); await db.exec("commit"); return r;
  } catch (e) { await db.exec("rollback"); throw e; }
}
const summary = async (uid) => (await as(uid, "select public.progress_summary() s")).rows[0].s;

await t("backfill: 2 check-ins = 40 XP, streak 2", () => summary(U1), (s) => (s.xp === 40 && s.streak_best === 2 && s.achievements.find((a) => a.code === "circle_first").earned_at ? null : JSON.stringify({ xp: s.xp, sb: s.streak_best })));

await te("member cannot insert XP", () => as(U1, `insert into public.progress_events (user_id, kind, xp, dedupe_key) values ('${U1}', 'circle_post', 500, 'hack')`), /permission denied/);
await te("member cannot update totals", () => as(U1, `update public.progress set xp = 99999 where user_id = '${U1}'`), /permission denied/);
await te("member cannot grant achievements", () => as(U1, `insert into public.progress_achievements (user_id, code) values ('${U1}', 'level_10')`), /permission denied/);
await te("member cannot call award", () => as(U1, `select public.progress_award('${U1}', 'circle_post', 500, null, 'x')`), /permission denied/);
await te("member cannot call recompute", () => as(U1, `select public.progress_recompute('${U1}')`), /permission denied/);
await t("member cannot read another member's progress", () => as(U2, `select count(*)::int n from public.progress where user_id = '${U1}'`), (r) => (r.rows[0].n === 0 ? null : "visible"));

await t("today's check-in extends the streak to 3 and earns streak_3", async () => {
  await as(U1, `insert into public.circle_session_checkins (session_start, user_id) values (date_trunc('day', now()) + interval '11 hours', '${U1}')`);
  return summary(U1);
}, (s) => (s.xp === 60 && s.streak_current === 3 && s.achievements.find((a) => a.code === "streak_3").earned_at ? null : JSON.stringify({ xp: s.xp, sc: s.streak_current })));

await t("circle posts: short posts earn nothing, cap 3 a day", async () => {
  await as(U1, `insert into public.circle_posts (author_id, body) values ('${U1}', 'hi')`);
  for (let i = 0; i < 5; i++) await as(U1, `insert into public.circle_posts (author_id, body) values ('${U1}', 'A proper post about my week of English practice ${i}')`);
  return (await db.query(`select count(*)::int n, sum(xp)::int x from public.progress_events where user_id = '${U1}' and kind = 'circle_post'`)).rows[0];
}, (r) => (r.n === 3 && r.x === 15 ? null : JSON.stringify(r)));

await t("toggling a goal task off and on earns once", async () => {
  const g = (await as(U1, `insert into public.goals (user_id) values ('${U1}') returning id`)).rows[0].id;
  const k = (await as(U1, `insert into public.goal_tasks (goal_id, title) values ($1, 'Read') returning id`, [g])).rows[0].id;
  for (const v of [true, false, true, false, true]) await as(U1, `update public.goal_tasks set is_completed = $2 where id = $1`, [k, v]);
  return (await db.query(`select count(*)::int n from public.progress_events where user_id = '${U1}' and kind = 'goal_task'`)).rows[0].n;
}, (n) => (n === 1 ? null : String(n)));

await t("a connection rewards both members once", async () => {
  await as(U1, `insert into public.connect_connections (user_a, user_b) values ('${U1}', '${U2}')`);
  await as(U1, `insert into public.connect_connections (user_a, user_b) values ('${U2}', '${U1}')`);
  return (await db.query(`select user_id::text u, count(*)::int n from public.progress_events where kind = 'connection' group by 1 order by 1`)).rows;
}, (r) => (r.length === 2 && r.every((x) => x.n === 1) ? null : JSON.stringify(r)));

await t("event attendance counts when staff mark attended", async () => {
  const id = (await as(U2, `insert into public.event_registrations (user_id, event_id) values ('${U2}', 'circle-dec') returning id`)).rows[0].id;
  await db.query(`update public.event_registrations set attended = true where id = $1`, [id]);
  await db.query(`update public.event_registrations set attended = true, updated_at = now() where id = $1`, [id]);
  return summary(U2);
}, (s) => (s.xp === 40 && s.achievements.find((a) => a.code === "event_first").earned_at ? null : JSON.stringify({ xp: s.xp })));

await t("level from XP: 0→1, 100→2, 300→3, 1000→5", () => db.query("select public.progress_level(0) a, public.progress_level(99) b, public.progress_level(100) c, public.progress_level(300) d, public.progress_level(1000) e"),
  (r) => { const x = r.rows[0]; return x.a === 1 && x.b === 1 && x.c === 2 && x.d === 3 && x.e === 5 ? null : JSON.stringify(x); });

await t("mark seen changes only seen flags of own achievements", async () => {
  await as(U1, `select public.progress_mark_seen(array['circle_first','streak_3'])`);
  const s = await summary(U1);
  return s.achievements.filter((a) => a.earned_at && a.seen).map((a) => a.code).sort().join(",");
}, (r) => (r === "circle_first,streak_3" ? null : r));

await t("a failing source never blocks the original write", async () => {
  await db.exec(`insert into public.goal_tasks (goal_id, title, is_completed) values (gen_random_uuid(), 'orphan', true)`);
  return (await db.query(`select count(*)::int n from public.goal_tasks where title = 'orphan'`)).rows[0].n;
}, (n) => (n === 1 ? null : String(n)));

await t("anon cannot read summary", async () => {
  await db.exec("begin"); await db.exec("set local role anon");
  try { await db.query("select public.progress_summary()"); await db.exec("rollback"); return "allowed"; } catch (e) { await db.exec("rollback"); return /permission/.test(e.message) ? null : e.message; }
}, (r) => r);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
