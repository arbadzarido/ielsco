// IELSco Connect migrations + RLS + RPC rules on PGlite (real Postgres in WASM) with Supabase-like roles.
// Not part of `npm test` (needs @electric-sql/pglite, which the repo does not install). Copy it next to a PGlite install
// (e.g. workspace/local-stack/tests/) and run:  node --liftoff-only connect.pglite.mjs <repo>/supabase/migrations
// PGlite has a single connection, so concurrency is covered by the locks/constraints in SQL, not exercised here.
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const [dir] = process.argv.slice(2);
const ADMIN = "11111111-1111-1111-1111-111111111111", A = "22222222-2222-2222-2222-222222222222", B = "33333333-3333-3333-3333-333333333333";
const C = "44444444-4444-4444-4444-444444444444", D = "55555555-5555-5555-5555-555555555555", NEW = "66666666-6666-6666-6666-666666666666";
let pass = 0, fail = 0;
const ok = (n) => { pass++; console.log("PASS", n); };
const bad = (n, w) => { fail++; console.log("FAIL", n, "->", w); };

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated, service_role; grant execute on function auth.uid() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  create table public.users (id uuid primary key, full_name text);
  create table public.staff_roles (user_id uuid primary key references auth.users(id) on delete cascade, role text not null check (role in ('admin')), granted_at timestamptz not null default now(), note text);
  insert into auth.users (id, email, email_confirmed_at) values
    ('${ADMIN}', 'admin@example.test', now()), ('${A}', 'a@example.test', now()), ('${B}', 'b@example.test', now()),
    ('${C}', 'c@example.test', now()), ('${D}', 'd@example.test', now()), ('${NEW}', 'new@example.test', now());
  insert into public.staff_roles (user_id, role) values ('${ADMIN}', 'admin');
  create table public.test_founders (user_id uuid primary key);
  create function public.os_is_founder() returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.test_founders where user_id = (select auth.uid())) $$;`); // Company OS stub

const all = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const base = all.filter((f) => /^(20261013|20261016000000|20261017000000|20261026000000)/.test(f));
const connect = all.filter((f) => f >= "20261028" && /_(connect_core|connect_rooms|connect_quick_match|circles|connect_optional_intro|circle_chat_moderation|community_feed)\.sql$/.test(f)); // Connect migrations only; later product migrations need bases this test does not load
for (const f of [...base, ...connect]) await db.exec(readFileSync(join(dir, f), "utf8"));
for (const f of connect) await db.exec(readFileSync(join(dir, f), "utf8"));
ok(`migrations apply and re-run cleanly (${connect.join(", ")})`);
{ const r = await db.query(`select string_agg(id || ':' || visibility, ',' order by sort) v from public.circles`);
  r.rows[0].v === "global-growth:open,opportunities:open,cross-cultural:open" ? ok("the three starting Circles are open after the migration") : bad("starting Circles open", r.rows[0].v); }
// The older checks below were written for members-only Circles; the community section switches visibility explicitly.
await db.exec(`update public.circles set visibility = 'members'`);

async function as(uid, sql, params = []) {
  await db.exec("begin");
  try {
    await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid || ""]);
    await db.exec(`set local role ${uid ? "authenticated" : "anon"}`);
    const r = await db.query(sql, params); await db.exec("commit"); return r;
  } catch (e) { await db.exec("rollback"); throw e; }
}
const one = async (uid, sql, params) => Object.values((await as(uid, sql, params)).rows[0] ?? {})[0];
const t = async (n, fn, check) => { try { const r = await fn(); const w = check?.(r); w ? bad(n, w) : ok(n); } catch (e) { bad(n, e.message); } };
const te = async (n, fn, re) => { try { await fn(); bad(n, "succeeded"); } catch (e) { re.test(e.message) ? ok(`${n} (${e.message.slice(0, 60)})`) : bad(n, e.message); } };
const sql = (q) => db.exec(q);

const passport = (extra = {}) => JSON.stringify({ display_name: "Member", languages_spoken: ["id", "en"], languages_learning: ["ja"],
  topics: ["culture", "travel"], goals: ["practise_english", "friends"], availability_days: ["sat"], timezone: "Asia/Jakarta",
  english_level: "Intermediate", accept_guidelines: true, confirm_adult: true, discoverable: true, city: "Bandung", ...extra });

// ── Passport ────────────────────────────────────────────────────────────────────────────────────────────────────────
await te("anon cannot call save_passport", () => as(null, `select public.save_passport('{}'::jsonb)`), /permission denied/);
await te("display name is required", () => as(NEW, `select public.save_passport('{"bio":"hi"}'::jsonb)`), /display_name_required/);
await te("unknown language is rejected", () => as(NEW, `select public.save_passport($1::jsonb)`, [passport({ languages_spoken: ["klingon"] })]), /invalid_language/);
await te("unknown time zone is rejected", () => as(NEW, `select public.save_passport($1::jsonb)`, [passport({ timezone: "Mars/Olympus" })]), /invalid_timezone/);
await te("discoverable needs guidelines + 18+ confirmation", () => as(NEW, `select public.save_passport($1::jsonb)`,
  [passport({ accept_guidelines: false, confirm_adult: false })]), /guidelines_and_age_required/);
await t("save_passport strips control characters and saves", () => one(NEW, `select public.save_passport($1::jsonb)`, [passport({ display_name: "  New\u0007 Person " })]),
  (p) => (p.display_name === "New Person" && p.discoverable && p.adult_confirmed && p.languages_spoken.length === 2 ? null : JSON.stringify(p)));
await t("missing keys keep their value", () => one(NEW, `select public.save_passport('{"bio":"Updated bio"}'::jsonb)`),
  (p) => (p.bio === "Updated bio" && p.city === "Bandung" && p.discoverable ? null : JSON.stringify(p)));
await sql(`select 1`);
for (const [u, extra] of [
  [A, { display_name: "Ayu", languages_spoken: ["id", "en"], languages_learning: ["ja"], topics: ["culture"], goals: ["practise_english"] }],
  [B, { display_name: "Ben", languages_spoken: ["ja", "en"], languages_learning: ["id"], topics: ["culture", "food"], goals: ["practise_english"] }],
  [C, { display_name: "Chai", languages_spoken: ["th"], languages_learning: ["en"], topics: ["sports"], goals: ["friends"], availability_days: ["mon"] }],
  [D, { display_name: "Dee (hidden)", discoverable: false }],
]) await as(u, `select public.save_passport($1::jsonb)`, [passport(extra)]);
await t("existing profile save (owner upsert of the whole row) still works", () => as(A, `insert into public.member_profiles (user_id, display_name, bio) values ('${A}', 'Ayu', 'Hello') on conflict (user_id) do update set bio = excluded.bio returning bio, languages_spoken`),
  (r) => (r.rows[0].bio === "Hello" && r.rows[0].languages_spoken.includes("ja") === false && r.rows[0].languages_spoken.length === 2 ? null : JSON.stringify(r.rows)));
await te("direct table write cannot bypass the allowed values", () => as(A, `update public.member_profiles set languages_spoken = '{klingon}' where user_id = '${A}'`), /member_profiles_passport_values/);
await te("members cannot update another member's profile", async () => {
  const r = await as(A, `update public.member_profiles set display_name = 'x' where user_id = '${B}' returning 1`);
  if (!r.rows.length) throw new Error("blocked by RLS (0 rows)");
}, /blocked by RLS/);

// ── Discover ────────────────────────────────────────────────────────────────────────────────────────────────────────
const people = async (uid, args = "") => (await as(uid, `select * from public.list_connect_people(${args})`)).rows;
await t("discover excludes self and hidden profiles; best language match first", () => people(A), (r) => {
  const ids = r.map((x) => x.person.id);
  if (ids.includes(A) || ids.includes(D)) return "self or hidden included";
  if (ids[0] !== B) return `B should rank first, got ${ids}`;
  if (!r[0].they_teach.includes("ja") || !r[0].they_learn.includes("id")) return JSON.stringify(r[0]);
  if (r[0].person.city !== null) return "city leaked to a non-connection";
  return null;
});
await t("filter: speaks Thai", () => people(A, `p_speaks => 'th'`), (r) => (r.length === 1 && r[0].person.id === C ? null : JSON.stringify(r.map((x) => x.person.id))));
await t("filter: availability day", () => people(A, `p_day => 'mon'`), (r) => (r.length === 1 && r[0].person.id === C ? null : r.length + ""));
await t("pagination: limit 1 offset 1", () => people(A, `p_limit => 1, p_offset => 1`), (r) => (r.length === 1 && r[0].person.id !== B ? null : JSON.stringify(r)));
await te("anon cannot discover", () => as(null, `select * from public.list_connect_people()`), /permission denied/);
await te("members cannot read Connect tables directly", () => as(A, `select * from public.connect_requests`), /permission denied/);
await t("hidden profile is not reachable by id", () => one(A, `select public.connect_person('${D}')`), (p) => (p === null ? null : "visible"));

// ── Letter Intros ───────────────────────────────────────────────────────────────────────────────────────────────────
const MSG = "Hi Ben, I am learning Japanese and would love to practise together!";
const send = (from, to, m = MSG) => one(from, `select public.send_connect_request($1, $2, 'Practise', 'Culture', 'Food')`, [to, m]);
await te("intro needs a ready Passport", () => send(ADMIN, A), /passport_required/);
await te("intro to a hidden member is refused", () => send(A, D), /not_available/);
await t("A sends an intro to B", () => send(A, B), (r) => (r === "sent" ? null : r));
await te("duplicate pending intro is refused", () => send(A, B), /already_pending/);
await te("reverse intro while one is pending", () => send(B, A), /they_asked_you/);
await t("no connection exists before acceptance", () => one(A, `select count(*)::int from public.list_connect_connections()`), (n) => (n === 0 ? null : n));
const reqId = await one(B, `select id from public.list_connect_requests('incoming')`);
await t("recipient sees the intro with sender card", () => as(B, `select * from public.list_connect_requests('incoming')`),
  (r) => (r.rows.length === 1 && r.rows[0].person.id === A && r.rows[0].message === MSG ? null : JSON.stringify(r.rows)));
await t("a third member sees nothing", () => as(C, `select * from public.list_connect_requests('incoming')`), (r) => (r.rows.length === 0 ? null : "leak"));
await te("sender cannot accept their own intro", () => as(A, `select public.respond_connect_request($1, true)`, [reqId]), /request_not_pending/);
await te("third member cannot accept it", () => as(C, `select public.respond_connect_request($1, true)`, [reqId]), /request_not_pending/);
await t("B accepts", () => one(B, `select public.respond_connect_request($1, true)`, [reqId]), (r) => (r === "accepted" ? null : r));
await te("accepting twice fails", () => as(B, `select public.respond_connect_request($1, true)`, [reqId]), /request_not_pending/);
await t("connection exists for both, city now visible", () => as(A, `select * from public.list_connect_connections()`),
  (r) => (r.rows.length === 1 && r.rows[0].person.id === B && r.rows[0].person.city === "Bandung" ? null : JSON.stringify(r.rows)));
await te("intro to an existing connection", () => send(A, B), /already_connected/);
await sql(`select public.connect_link('${A}', '${B}', 'intro'); select public.connect_link('${B}', '${A}', 'intro');`);
await t("connection is never duplicated", () => db.query(`select count(*)::int n from public.connect_connections`), (r) => (r.rows[0].n === 1 ? null : r.rows[0].n));

await t("C sends to A, A declines", async () => { await send(C, A); const id = await one(A, `select id from public.list_connect_requests('incoming')`); return one(A, `select public.respond_connect_request($1, false)`, [id]); },
  (r) => (r === "declined" ? null : r));
await te("resend after decline is on cooldown", () => send(C, A), /cooldown/);
await sql(`update public.connect_requests set responded_at = now() - interval '40 days' where sender_id = '${C}'`);
await t("resend allowed after 30 days, without a note", () => send(C, A, "   "), (r) => (r === "sent" ? null : r));
await t("a request without a note is stored with no message", () => as(A, `select message from public.list_connect_requests('incoming') where status = 'pending'`),
  (r) => (r.rows.length === 1 && r.rows[0].message === null ? null : JSON.stringify(r.rows)));
await t("cancel own pending intro", async () => one(C, `select public.cancel_connect_request($1)`, [await one(C, `select id from public.list_connect_requests('outgoing') where status = 'pending'`)]),
  (r) => (r === "cancelled" ? null : r));
await sql(`update public.connect_requests set status = 'declined', responded_at = now() - interval '60 days' where sender_id = '${C}'`);
await te("after two declines the pair is closed", () => send(C, A), /not_available/);
await sql(`insert into public.connect_requests (sender_id, recipient_id, message, created_at, status)
  select '${NEW}', '${ADMIN}', 'rate limit filler message text', now(), 'cancelled' from generate_series(1, 10)`);
await te("10 intros per 24 h", () => send(NEW, C), /rate_limited/);
await sql(`delete from public.connect_requests where sender_id = '${NEW}'`);

// ── Messages ────────────────────────────────────────────────────────────────────────────────────────────────────────
await t("connected member sends a message", () => as(A, `select * from public.send_connect_message($1, 'Hello Ben!')`, [B]), (r) => (r.rows.length === 1 ? null : "no row"));
for (let i = 0; i < 5; i++) await as(B, `select * from public.send_connect_message($1, $2)`, [A, `Reply ${i}`]);
await te("non-connected member cannot message", () => as(C, `select * from public.send_connect_message($1, 'hey')`, [A]), /not_connected/);
await te("non-connected member cannot read the thread", () => as(C, `select * from public.list_connect_messages($1)`, [A]), /not_connected/);
await te("empty message refused", () => as(A, `select * from public.send_connect_message($1, '   ')`, [B]), /empty_message/);
await t("unread count for A is 5", () => one(A, `select unread from public.list_connect_connections()`), (n) => (n === 5 ? null : n));
await t("pagination: newest 2, then older", async () => {
  const p1 = (await as(A, `select * from public.list_connect_messages($1, null, 2)`, [B])).rows;
  const p2 = (await as(A, `select * from public.list_connect_messages($1, $2, 10)`, [B, p1[1].id])).rows;
  return { p1, p2 };
}, ({ p1, p2 }) => (p1[0].body === "Reply 4" && p2.length === 4 && p2.at(-1).body === "Hello Ben!" && p2.at(-1).mine ? null : JSON.stringify({ p1, p2 })));
await t("mark read clears unread", async () => { await as(A, `select public.mark_connect_read($1)`, [B]); return one(A, `select unread from public.list_connect_connections()`); }, (n) => (n === 0 ? null : n));
await t("summary uses real counts", () => one(B, `select public.connect_summary()`), (s) => (s.connections === 1 && s.unread === 1 && s.ready ? null : JSON.stringify(s)));

// ── Blocks and reports ──────────────────────────────────────────────────────────────────────────────────────────────
await t("A blocks C", () => one(A, `select public.block_member($1)`, [C]), (r) => (r === "blocked" ? null : r));
await t("blocked member disappears from discovery (both ways)", async () => [await people(A), await people(C)],
  ([a, c]) => (a.some((x) => x.person.id === C) || c.some((x) => x.person.id === A) ? "still visible" : null));
await t("blocked profile not reachable by id", () => one(C, `select public.connect_person('${A}')`), (p) => (p === null ? null : "visible"));
await te("blocked member cannot send an intro", () => send(C, A, MSG), /not_available/);
await t("B blocks A: messages stop, history stays readable", async () => {
  await as(B, `select public.block_member($1)`, [A]);
  try { await as(A, `select * from public.send_connect_message($1, 'still there?')`, [B]); return "sent"; } catch (e) { if (!/not_available/.test(e.message)) return e.message; }
  return (await as(A, `select * from public.list_connect_messages($1)`, [B])).rows.length;
}, (r) => (r === 6 ? null : String(r)));
await t("unblock restores sending", async () => { await as(B, `select public.unblock_member($1)`, [A]); return as(A, `select * from public.send_connect_message($1, 'thanks')`, [B]); }, (r) => (r.rows.length ? null : "no"));
await t("report is stored", () => one(C, `select public.report_member($1, 'profile', null, 'harassment', 'details', false)`, [A]), (r) => (r === "reported" ? null : r));
await t("reported member cannot see reports", () => as(A, `select count(*)::int n from public.connect_reports`), (r) => (r.rows[0].n === 0 ? null : "leak"));
await t("staff can read reports", () => as(ADMIN, `select count(*)::int n from public.connect_reports`), (r) => (r.rows[0].n === 1 ? null : r.rows[0].n));
await t("my blocks list", () => as(A, `select * from public.list_my_blocks()`), (r) => (r.rows.length === 1 && r.rows[0].id === C ? null : JSON.stringify(r.rows)));

// ── Rooms ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const room = (extra = {}) => JSON.stringify({ title: "English Saturday", description: "Practise speaking", category: "english_practice",
  starts_at: new Date(Date.now() + 3 * 86400e3).toISOString(), timezone: "Asia/Jakarta", duration_min: 60, capacity: 2, language: "en",
  delivery: "discord", meeting_url: "https://discord.gg/abc123", meeting_notes: "Join #voice-1", publish: true, ...extra });
await te("room needs a ready Passport", () => as(ADMIN, `select public.save_connect_room(null, $1::jsonb)`, [room()]), /passport_required/);
await te("room in the past refused", () => as(A, `select public.save_connect_room(null, $1::jsonb)`, [room({ starts_at: new Date(Date.now() - 3600e3).toISOString() })]), /start_in_past/);
await te("non-Discord link for Discord delivery refused", () => as(A, `select public.save_connect_room(null, $1::jsonb)`, [room({ meeting_url: "https://evil.example/x" })]), /invalid_discord_url/);
await te("deadline after start refused", () => as(A, `select public.save_connect_room(null, $1::jsonb)`, [room({ registration_deadline: new Date(Date.now() + 9 * 86400e3).toISOString() })]), /deadline/);
await te("IELSco-hosted delivery not available yet", () => as(A, `select public.save_connect_room(null, $1::jsonb)`, [room({ delivery: "ielsco_hosted" })]), /invalid_delivery/);
const roomId = await one(A, `select public.save_connect_room(null, $1::jsonb)`, [room()]);
await t("room listed in discover without the meeting link", () => as(B, `select r from public.list_connect_rooms('discover') r`),
  (r) => (r.rows.length === 1 && r.rows[0].r.state === "open" && !JSON.stringify(r.rows[0].r).includes("discord.gg") ? null : JSON.stringify(r.rows)));
await t("meeting link hidden before registering", () => one(B, `select public.connect_room_meeting($1)`, [roomId]), (m) => (m === null ? null : "leak"));
await te("host cannot register", () => as(A, `select public.register_connect_room($1)`, [roomId]), /host_cannot_register/);
await t("B registers", () => one(B, `select public.register_connect_room($1)`, [roomId]), (r) => (r === "registered" ? null : r));
await t("duplicate registration is a no-op", () => one(B, `select public.register_connect_room($1)`, [roomId]), (r) => (r === "already_registered" ? null : r));
await t("registered member gets the meeting link", () => one(B, `select public.connect_room_meeting($1)`, [roomId]), (m) => (m?.meeting_url === "https://discord.gg/abc123" ? null : JSON.stringify(m)));
await t("NEW registers (capacity 2 reached)", () => one(NEW, `select public.register_connect_room($1)`, [roomId]), (r) => (r === "registered" ? null : r));
await sql(`select 1`);
await as(D, `select public.save_passport('{"discoverable":true}'::jsonb)`);
await te("full room refuses registration", () => as(D, `select public.register_connect_room($1)`, [roomId]), /full/);
await t("state reads full", () => one(D, `select public.get_connect_room($1)`, [roomId]), (r) => (r.state === "full" ? null : r.state));
await t("capacity cannot drop below registrations", async () => {
  const big = await one(A, `select public.save_connect_room(null, $1::jsonb)`, [room({ title: "Capacity room", capacity: 5 })]);
  for (const u of [B, NEW, D]) await as(u, `select public.register_connect_room($1)`, [big]);
  try { await as(A, `select public.save_connect_room($1, $2::jsonb)`, [big, room({ title: "Capacity room", capacity: 2 })]); return "lowered"; } catch (e) { return e.message; }
}, (m) => (/capacity_below_registrations/.test(m) ? null : m));
await t("participants list for host (names only)", () => as(A, `select * from public.connect_room_participants($1)`, [roomId]),
  (r) => (r.rows.length === 2 && !("email" in r.rows[0]) ? null : JSON.stringify(r.rows)));
await t("participants hidden from non-hosts", () => as(B, `select * from public.connect_room_participants($1)`, [roomId]), (r) => (r.rows.length === 0 ? null : "leak"));
await t("cancel registration frees a seat", async () => { await as(NEW, `select public.cancel_connect_room_registration($1)`, [roomId]); return one(D, `select public.register_connect_room($1)`, [roomId]); },
  (r) => (r === "registered" ? null : r));
const late = await one(A, `select public.save_connect_room(null, $1::jsonb)`, [room({ title: "Deadline room", capacity: 10, registration_deadline: new Date(Date.now() + 86400e3).toISOString() })]);
await sql(`update public.connect_rooms set registration_deadline = now() - interval '1 minute' where id = '${late}'`);
await te("registration after the deadline refused", () => as(B, `select public.register_connect_room($1)`, [late]), /registration_closed/);
await t("unpublish hides it from discover", async () => { await as(A, `select public.set_connect_room_status($1, 'draft')`, [roomId]); return as(C, `select r from public.list_connect_rooms('discover') r`); },
  (r) => (r.rows.some((x) => x.r.id === roomId) ? "still listed" : null));
await t("unpublished room: registered member keeps it in Joined, without the link", async () => [
  (await as(B, `select r from public.list_connect_rooms('joined') r`)).rows.filter((x) => x.r.id === roomId).length, await one(B, `select public.connect_room_meeting($1)`, [roomId])],
  ([n, m]) => (n === 1 && m === null ? null : JSON.stringify([n, m])));
await te("non-host cannot change status", () => as(B, `select public.set_connect_room_status($1, 'published')`, [roomId]), /room_not_found/);
await t("cancel is final", async () => { await as(A, `select public.set_connect_room_status($1, 'cancelled')`, [roomId]);
  try { await as(A, `select public.set_connect_room_status($1, 'published')`, [roomId]); return "republished"; } catch (e) { return e.message; } },
  (m) => (/room_cancelled/.test(m) ? null : m));
const unlisted = await one(A, `select public.save_connect_room(null, $1::jsonb)`, [room({ title: "Unlisted", visibility: "unlisted", capacity: 5 })]);
await t("unlisted room: not in discover, reachable by link", async () => [
  (await as(B, `select r from public.list_connect_rooms('discover') r`)).rows.some((x) => x.r.id === unlisted), (await one(B, `select public.get_connect_room($1)`, [unlisted])).id],
  ([listed, id]) => (!listed && id === unlisted ? null : JSON.stringify([listed, id])));
await te("blocked member cannot see the host's room", () => as(C, `select public.get_connect_room($1)`, [unlisted]), /room_not_found/);
await t("completed state is derived from time", async () => { await sql(`update public.connect_rooms set starts_at = now() - interval '3 hours', registration_deadline = null where id = '${late}'`); return one(A, `select public.get_connect_room($1)`, [late]); },
  (r) => (r.state === "completed" ? null : r.state));

// ── Quick Match ─────────────────────────────────────────────────────────────────────────────────────────────────────
await te("Quick Match is off by default", () => as(A, `select public.quick_match_join('voice', 'ai_topic')`), /quick_match_disabled/);
await te("members cannot switch it on", () => as(A, `update public.connect_settings set value = 'true' where key = 'quick_match_enabled' returning 1`).then((r) => { if (!r.rows.length) throw new Error("denied by RLS"); }), /denied|permission/);
await as(ADMIN, `update public.connect_settings set value = 'true'::jsonb where key = 'quick_match_enabled'`);
await t("staff switched it on", () => one(A, `select public.quick_match_poll()`), (p) => (p.enabled ? null : JSON.stringify(p)));
await t("A waits", () => one(A, `select public.quick_match_join('video', 'ai_topic')`), (r) => (r.status === "waiting" ? null : JSON.stringify(r)));
await t("C (blocked by A) is not matched with A", () => one(C, `select public.quick_match_join('video', 'free_talk')`), (r) => (r.status === "waiting" ? null : JSON.stringify(r)));
await as(C, `select public.quick_match_leave()`);
await t("voice joiner is not matched with a video waiter", async () => { const r = await one(NEW, `select public.quick_match_join('voice', 'free_talk')`); await as(NEW, `select public.quick_match_leave()`); return r; },
  (r) => (r.status === "waiting" ? null : JSON.stringify(r)));
const m = await one(B, `select public.quick_match_join('video', 'free_talk')`);
m.status === "matched" ? ok("B is matched with A") : bad("B matched", JSON.stringify(m));
await t("both see the same call; AI Topic prompt chosen because A asked for it", async () => [await one(A, `select public.quick_match_poll()`), await one(B, `select public.quick_match_call($1)`, [m.call_id])],
  ([pa, call]) => (pa.call_id === m.call_id && call.role === "caller" && call.prompt && call.other.id === A ? null : JSON.stringify([pa, call])));
await t("expires 8 minutes after the match (server time)", () => db.query(`select extract(epoch from expires_at - created_at)::int s from public.connect_calls where id = $1`, [m.call_id]),
  (r) => (r.rows[0].s === 480 ? null : r.rows[0].s));
await te("outsider cannot read the call", () => as(C, `select public.quick_match_call($1)`, [m.call_id]), /call_not_found/);
await te("outsider cannot signal", () => as(C, `select public.quick_match_signal($1, 'offer', '{}'::jsonb)`, [m.call_id]), /call_not_active/);
await te("outsider cannot read signals", () => as(C, `select * from public.quick_match_signals($1)`, [m.call_id]), /call_not_found/);
await t("signals relay to the other participant only", async () => {
  await as(B, `select public.quick_match_signal($1, 'offer', '{"sdp":"x"}'::jsonb)`, [m.call_id]);
  return [(await as(A, `select * from public.quick_match_signals($1)`, [m.call_id])).rows, (await as(B, `select * from public.quick_match_signals($1)`, [m.call_id])).rows];
}, ([a, b]) => (a.length === 1 && a[0].kind === "offer" && b.length === 0 ? null : JSON.stringify([a, b])));
await te("feedback before the call ends", () => as(A, `select public.quick_match_feedback($1, true, true)`, [m.call_id]), /call_not_ended/);
await sql(`update public.connect_calls set expires_at = now() - interval '1 second' where id = '${m.call_id}'`);
await te("signalling refused after 8 minutes", () => as(B, `select public.quick_match_signal($1, 'ice', '{}'::jsonb)`, [m.call_id]), /call_not_active/);
await t("call reads as ended by timeout", () => one(A, `select public.quick_match_call($1)`, [m.call_id]), (c) => (c.ended && c.end_reason === "timeout" ? null : JSON.stringify(c)));
await t("one-sided yes does not connect", () => one(A, `select public.quick_match_feedback($1, true, true)`, [m.call_id]), (r) => (r === "saved" ? null : r));
await t("A and B are still connected only via their earlier intro", () => db.query(`select source from public.connect_connections`), (r) => (r.rows.length === 1 && r.rows[0].source === "intro" ? null : JSON.stringify(r.rows)));
await t("same pair is not re-matched within 24 h", async () => { await as(A, `select public.quick_match_join('voice', 'free_talk')`); const r = await one(B, `select public.quick_match_join('voice', 'free_talk')`); await as(A, `select public.quick_match_leave()`); await as(B, `select public.quick_match_leave()`); return r; },
  (r) => (r.status === "waiting" ? null : JSON.stringify(r)));
await t("B and NEW match, both say yes → connected via quick_match", async () => {
  await as(B, `select public.quick_match_join('voice', 'free_talk')`);
  const r = await one(NEW, `select public.quick_match_join('voice', 'free_talk')`);
  await as(NEW, `select public.quick_match_end($1, 'left')`, [r.call_id]);
  await as(B, `select public.quick_match_feedback($1, true, true)`, [r.call_id]);
  return one(NEW, `select public.quick_match_feedback($1, true, false)`, [r.call_id]);
}, (r) => (r === "connected" ? null : r));
await t("blocking ends a live call", async () => {
  await as(D, `select public.quick_match_join('voice', 'free_talk')`);
  const r = await one(C, `select public.quick_match_join('voice', 'free_talk')`);
  await as(D, `select public.block_member($1)`, [C]);
  return one(C, `select public.quick_match_call($1)`, [r.call_id]);
}, (c) => (c.ended && c.end_reason === "blocked" ? null : JSON.stringify(c)));

// ── Circles ─────────────────────────────────────────────────────────────────────────────────────────────────────────
await t("three starting Circles, visible to signed-in members", () => as(B, `select * from public.list_circles()`), (r) => (r.rows.map((x) => x.id).join() === "global-growth,opportunities,cross-cultural" ? null : JSON.stringify(r.rows)));
await sql(`update public.circles set tagline = 'Edited by staff' where id = 'global-growth'`);
for (const f of connect.filter((f) => f >= "20261029")) await db.exec(readFileSync(join(dir, f), "utf8"));
await t("re-running the migration keeps staff edits", () => db.query(`select tagline from public.circles where id = 'global-growth'`), (r) => (r.rows[0].tagline === "Edited by staff" ? null : r.rows[0].tagline));
await te("anon cannot list Circles", () => as(null, `select * from public.list_circles()`), /permission denied/);
await te("members cannot create Circles", () => as(B, `insert into public.circles (id, name) values ('spam-circle', 'Spam') returning id`).then((r) => { if (!r.rows.length) throw new Error("denied"); }), /denied|row-level security/);
await te("joining needs a ready Passport", () => as(ADMIN, `select public.join_circle('cross-cultural')`), /passport_required/);
await te("non-members cannot read posts", () => as(B, `select * from public.list_circle_posts('cross-cultural')`), /not_a_member/);
for (const u of [A, B, C]) await as(u, `select public.join_circle('cross-cultural')`);
await t("join is idempotent and counted", async () => { await as(B, `select public.join_circle('cross-cultural')`); return one(B, `select members from public.list_circles() where id = 'cross-cultural'`); }, (n) => (n === 3 ? null : n));
const post = await one(B, `select public.post_circle('cross-cultural', 'In Japan we take our shoes off indoors. What about you?')`);
await t("member posts; others see it with the author's name", () => as(A, `select * from public.list_circle_posts('cross-cultural')`), (r) => (r.rows[0]?.body.startsWith("In Japan") && r.rows[0].author.display_name === "Ben" ? null : JSON.stringify(r.rows)));
await t("replies are nested under the post", async () => { await as(A, `select public.post_circle('cross-cultural', 'Same in Indonesia!', $1)`, [post]); return as(B, `select replies from public.list_circle_posts('cross-cultural')`); },
  (r) => (r.rows[0].replies.length === 1 && r.rows[0].replies[0].body === "Same in Indonesia!" ? null : JSON.stringify(r.rows[0].replies)));
await te("no replies to replies", async () => { const reply = (await as(B, `select replies from public.list_circle_posts('cross-cultural')`)).rows[0].replies[0].id; await as(B, `select public.post_circle('cross-cultural', 'nested', $1)`, [reply]); }, /post_not_found/);
await t("blocked pairs don't see each other's posts", async () => { await as(C, `select public.post_circle('cross-cultural', 'Hello from Thailand')`); return [(await as(A, `select body from public.list_circle_posts('cross-cultural')`)).rows, (await as(B, `select body from public.list_circle_posts('cross-cultural')`)).rows]; },
  ([a, b]) => (!a.some((x) => x.body === "Hello from Thailand") && b.some((x) => x.body === "Hello from Thailand") ? null : JSON.stringify([a, b])));
await te("blocked member cannot reply to the blocker's post", async () => { const mine = await one(A, `select public.post_circle('cross-cultural', 'A post by Ayu')`); await as(C, `select public.post_circle('cross-cultural', 'reply', $1)`, [mine]); }, /not_available/);
await t("prompt flag is ignored for members", async () => { await as(B, `select public.post_circle('cross-cultural', 'I am not staff', null, true)`); return db.query(`select is_prompt from public.circle_posts where body = 'I am not staff'`); }, (r) => (r.rows[0].is_prompt === false ? null : "member made a prompt"));
await t("staff can post a prompt without joining; it is listed first", async () => {
  await db.query(`insert into public.member_profiles (user_id, display_name, connect_guidelines_at, adult_confirmed_at) values ('${ADMIN}', 'Staff', now(), now()) on conflict (user_id) do update set connect_guidelines_at = now(), adult_confirmed_at = now(), display_name = 'Staff'`);
  await as(ADMIN, `select public.post_circle('cross-cultural', 'What is one tradition from your country?', null, true)`);
  return as(B, `select body, is_prompt from public.list_circle_posts('cross-cultural')`); }, (r) => (r.rows[0].is_prompt && r.rows[0].body.startsWith("What is one tradition") ? null : JSON.stringify(r.rows[0])));
await te("others cannot remove my post", () => as(A, `select public.remove_circle_post($1)`, [post]), /post_not_found/);
await t("author removes a post; it disappears", async () => { await as(B, `select public.remove_circle_post($1)`, [post]); return as(A, `select id from public.list_circle_posts('cross-cultural')`); }, (r) => (r.rows.some((x) => x.id === post) ? "still listed" : null));
await t("leaving removes access", async () => { await as(D, `select public.join_circle('opportunities')`); await as(D, `select public.leave_circle('opportunities')`);
  try { await as(D, `select * from public.list_circle_posts('opportunities')`); return "still readable"; } catch (e) { return /not_a_member/.test(e.message) ? null : e.message; } });
await t("a Circle post can be reported", () => one(A, `select public.report_member($1, 'circle', 'cross-cultural', 'spam', null, false)`, [B]), (r) => (r === "reported" ? null : r));
await sql(`insert into public.circle_posts (circle_id, author_id, body, created_at) select 'opportunities', '${D}', 'filler', now() from generate_series(1, 10)`);
await as(D, `select public.join_circle('opportunities')`);
await te("10 posts per hour", () => as(D, `select public.post_circle('opportunities', 'one more')`), /rate_limited/);

// ── Circle chat + moderation queue ──────────────────────────────────────────────────────────────────────────────────
await te("non-members cannot read Circle chat", () => as(D, `select * from public.list_circle_chat('cross-cultural')`), /not_a_member/);
await te("non-members cannot send Circle chat", () => as(D, `select public.send_circle_chat('cross-cultural', 'hi')`), /not_a_member/);
await te("anon cannot read Circle chat", () => as(null, `select * from public.list_circle_chat('cross-cultural')`), /permission denied/);
await te("the chat table is closed to direct reads", () => as(A, `select * from public.circle_chat_messages`), /permission denied/);
await te("the chat table is closed to direct writes", () => as(A, `insert into public.circle_chat_messages (circle_id, author_id, body) values ('cross-cultural', '${A}', 'x')`), /permission denied/);
await te("empty messages are rejected", () => as(A, `select public.send_circle_chat('cross-cultural', '   ')`), /empty_message/);
const chat1 = await one(B, `select public.send_circle_chat('cross-cultural', 'Anyone up for a practice call tonight?')`);
await t("long messages are cut to 500 characters", async () => { await as(A, `select public.send_circle_chat('cross-cultural', $1)`, ["x".repeat(800)]); return db.query(`select max(char_length(body)) n from public.circle_chat_messages`); }, (r) => (r.rows[0].n === 500 ? null : r.rows[0].n));
await t("members read chat oldest first with author names", () => as(A, `select body, author, mine from public.list_circle_chat('cross-cultural')`),
  (r) => (r.rows[0].body.startsWith("Anyone up") && r.rows[0].author.display_name === "Ben" && r.rows[0].mine === false && r.rows[1].mine === true ? null : JSON.stringify(r.rows)));
await t("polling with p_after returns only newer messages", async () => {
  const last = (await as(A, `select created_at from public.list_circle_chat('cross-cultural')`)).rows.at(-1).created_at;
  await sql(`select pg_sleep(0.01)`);
  await as(B, `select public.send_circle_chat('cross-cultural', 'Newest')`);
  return as(A, `select body from public.list_circle_chat('cross-cultural', $1)`, [last]); }, (r) => (r.rows.length === 1 && r.rows[0].body === "Newest" ? null : JSON.stringify(r.rows)));
await t("blocked pairs don't see each other's chat", async () => { await as(C, `select public.send_circle_chat('cross-cultural', 'Sawasdee from Chai')`);
  return [(await as(A, `select body from public.list_circle_chat('cross-cultural')`)).rows, (await as(B, `select body from public.list_circle_chat('cross-cultural')`)).rows]; },
  ([a, b]) => (!a.some((x) => x.body === "Sawasdee from Chai") && b.some((x) => x.body === "Sawasdee from Chai") ? null : JSON.stringify([a, b])));
await te("others cannot remove my chat message", () => as(A, `select public.remove_circle_chat($1)`, [chat1]), /message_not_found/);
await t("staff can read chat without joining", () => as(ADMIN, `select count(*)::int n from public.list_circle_chat('cross-cultural')`), (r) => (r.rows[0].n >= 3 ? null : r.rows[0].n));
await t("20 chat messages per 10 minutes", async () => {
  await sql(`insert into public.circle_chat_messages (circle_id, author_id, body) select 'cross-cultural', '${B}', 'filler' from generate_series(1, 18)`);
  try { await as(B, `select public.send_circle_chat('cross-cultural', 'one too many')`); return "not limited"; } catch (e) { return /rate_limited/.test(e.message) ? null : e.message; } });
await t("a chat message can be reported", () => one(A, `select public.report_member($1, 'circle_chat', $2, 'harassment', 'rude', false)`, [B, chat1]), (r) => (r === "reported" ? null : r));
await te("members cannot open the moderation queue", () => as(A, `select * from public.os_community_reports()`), /not_allowed/);
await te("members cannot review reports", async () => { const id = (await db.query(`select id from public.connect_reports limit 1`)).rows[0].id; await as(A, `select public.os_review_community_report($1, 'dismissed')`, [id]); }, /not_allowed/);
await t("site admin sees open reports; group content text is shown", () => as(ADMIN, `select context, content, reported, reported_open_reports from public.os_community_reports()`),
  (r) => { const c = r.rows.find((x) => x.context === "circle_chat"); return c && c.content.startsWith("Anyone up") && c.reported.display_name === "Ben" && c.reported_open_reports >= 2 ? null : JSON.stringify(r.rows); });
await sql(`insert into public.connect_reports (reporter_id, reported_id, context, context_id, reason) values ('${A}', '${B}', 'message', 'secret-thread', 'spam')`);
await t("private message reports never show message text", () => as(ADMIN, `select content from public.os_community_reports() where context = 'message'`), (r) => (r.rows.every((x) => x.content === null) ? null : JSON.stringify(r.rows)));
await sql(`insert into public.test_founders values ('${NEW}')`);
await t("the Founder (Company OS) can open the queue", () => as(NEW, `select count(*)::int n from public.os_community_reports('all')`), (r) => (r.rows[0].n >= 3 ? null : r.rows[0].n));
await t("actioning a chat report removes the message for everyone", async () => {
  const id = await one(NEW, `select id from public.os_community_reports() where context = 'circle_chat'`);
  await as(NEW, `select public.os_review_community_report($1, 'actioned', 'Removed: harassment', true)`, [id]);
  return [await db.query(`select status, reviewed_by, review_note from public.connect_reports where id = $1`, [id]), await as(A, `select body from public.list_circle_chat('cross-cultural')`)]; },
  ([r, chat]) => (r.rows[0].status === "actioned" && r.rows[0].reviewed_by === NEW && !chat.rows.some((x) => x.body.startsWith("Anyone up")) ? null : JSON.stringify([r.rows, chat.rows.length])));
await te("private content cannot be removed from the queue", async () => { const id = await one(NEW, `select id from public.os_community_reports() where context = 'message'`); await as(NEW, `select public.os_review_community_report($1, 'actioned', null, true)`, [id]); }, /cannot_remove_private_content/);
await t("dismissed reports leave the open list", async () => { const id = await one(NEW, `select id from public.os_community_reports() where context = 'message'`); await as(NEW, `select public.os_review_community_report($1, 'dismissed', 'Not a violation')`, [id]); return as(NEW, `select context from public.os_community_reports()`); },
  (r) => (r.rows.some((x) => x.context === "message") ? JSON.stringify(r.rows) : null));
await te("unknown status is rejected", async () => { const id = (await db.query(`select id from public.connect_reports limit 1`)).rows[0].id; await as(NEW, `select public.os_review_community_report($1, 'deleted')`, [id]); }, /bad_status/);

// ── Community feed, channels, reactions, mentions, notifications ────────────────────────────────────────────────────
await t("each Circle has a general channel plus topic channels", () => db.query(`select circle_id, count(*)::int n, bool_or(slug = 'general') g from public.circle_channels group by 1 order by 1`),
  (r) => (r.rows.length === 3 && r.rows.every((x) => x.g && x.n >= 3) ? null : JSON.stringify(r.rows)));
await t("re-running moves posts without a channel to general and keeps staff visibility", async () => {
  await sql(`insert into public.circle_posts (circle_id, author_id, body) values ('cross-cultural', '${B}', 'legacy post without channel')`);
  await db.exec(readFileSync(join(dir, connect.find((f) => f.endsWith("_community_feed.sql"))), "utf8"));
  return db.query(`select ch.slug, (select visibility from public.circles where id = 'cross-cultural') vis from public.circle_posts p join public.circle_channels ch on ch.id = p.channel_id where p.body = 'legacy post without channel'`); },
  (r) => (r.rows[0]?.slug === "general" && r.rows[0].vis === "members" ? null : JSON.stringify(r.rows)));
await sql(`delete from public.circle_posts where body = 'filler'; delete from public.circle_chat_messages where body = 'filler'`); // reset the rate-limit fixtures
await sql(`update public.circles set visibility = 'open' where id = 'opportunities'`);
const ch = Object.fromEntries((await db.query(`select circle_id || '/' || slug k, id from public.circle_channels`)).rows.map((x) => [x.k, x.id]));
await t("anyone signed in can read an open Circle's channels", () => as(NEW, `select slug from public.list_circle_channels('opportunities')`), (r) => (r.rows.some((x) => x.slug === "internships-jobs") ? null : JSON.stringify(r.rows)));
await te("members-only Circles stay closed to non-members", () => as(NEW, `select * from public.list_circle_channels('cross-cultural')`), /not_a_member/);
await te("anon cannot read the feed", () => as(null, `select * from public.community_feed()`), /permission denied/);
const p1 = await one(NEW, `select public.post_circle('opportunities', 'Anyone applying to the ASEAN internship? Happy to swap notes.', null, false, $1, null, '/opportunities/asean-internship')`, [ch["opportunities/internships-jobs"]]);
await t("posting in an open Circle joins it", () => one(NEW, `select is_member from public.list_circles() where id = 'opportunities'`), (v) => (v === true ? null : v));
await t("the feed shows posts from readable Circles with Circle, channel and link", () => as(NEW, `select circle, channel, link_path, mine, following from public.community_feed()`),
  (r) => { const x = r.rows.find((y) => y.link_path === "/opportunities/asean-internship"); return x && x.circle.id === "opportunities" && x.channel.slug === "internships-jobs" && x.mine && x.following && !r.rows.some((y) => y.circle.id === "cross-cultural") ? null : JSON.stringify(r.rows); });
await t("feed filters by channel", () => as(D, `select count(*)::int n from public.community_feed(null, $1)`, [ch["opportunities/scholarships-fellowships"]]), (r) => (r.rows[0].n === 0 ? null : r.rows[0].n));
await te("non-members cannot post in members-only Circles", () => as(NEW, `select public.post_circle('cross-cultural', 'hello')`), /not_a_member/);
await te("a channel from another Circle is rejected", () => as(NEW, `select public.post_circle('opportunities', 'x', null, false, $1)`, [ch["global-growth/general"]]), /channel_not_found/);
await te("only internal IELSco links can be attached", () => as(NEW, `select public.post_circle('opportunities', 'x', null, false, null, null, 'https://evil.example')`), /bad_link/);
await te("at most 5 mentions", () => as(NEW, `select public.post_circle('opportunities', 'x', null, false, null, array['${A}','${B}','${C}','${D}','${ADMIN}','${NEW}']::uuid[])`), /too_many_mentions/);
await te("members-only thread is hidden from non-members", async () => { const id = (await db.query(`select id from public.circle_posts where circle_id = 'cross-cultural' and parent_id is null and removed_at is null limit 1`)).rows[0].id; await as(NEW, `select * from public.community_thread($1)`, [id]); }, /post_not_found/);
// Mentions + replies
await as(NEW, `select public.post_circle('opportunities', 'Thanks @Dee, what do you think?', $1, false, null, array['${D}', '${A}']::uuid[])`, [p1]);
await t("a mention notifies people who can read the Circle", () => as(D, `select reason, post_id from public.community_notifications_list()`), (r) => (r.rows.some((x) => x.reason === "mention" && x.post_id === p1) ? null : JSON.stringify(r.rows)));
await t("mentioning someone who can't read the Circle does nothing", async () => { await sql(`update public.circles set visibility = 'members' where id = 'opportunities'`);
  await as(NEW, `select public.post_circle('opportunities', 'ping @Ayu', $1, false, null, array['${A}']::uuid[])`, [p1]);
  const r = await as(A, `select count(*)::int n from public.community_notifications_list()`); await sql(`update public.circles set visibility = 'open' where id = 'opportunities'`); return r; },
  (r) => (r.rows[0].n === 0 ? null : r.rows[0].n));
await t("my own replies don't notify me", () => as(NEW, `select count(*)::int n from public.community_notifications_list()`), (r) => (r.rows[0].n === 0 ? null : r.rows[0].n));
await as(D, `select public.post_circle('opportunities', 'I applied last year, the interview is in English.', $1)`, [p1]);
await as(A, `select public.post_circle('opportunities', 'Following this one.', $1)`, [p1]);
await t("replies to my post merge into one notification", () => as(NEW, `select reason, count from public.community_notifications_list() where read_at is null`),
  (r) => (r.rows.length === 1 && r.rows[0].reason === "reply" && r.rows[0].count === 2 ? null : JSON.stringify(r.rows)));
await t("people following a thread hear about new replies", () => as(D, `select reason from public.community_notifications_list() where reason = 'thread'`), (r) => (r.rows.length === 1 ? null : JSON.stringify(r.rows)));
await t("turning off following notifications is respected", async () => { await as(D, `select public.community_set_prefs(true, true, false)`); await as(D, `select public.community_notifications_read()`);
  await as(A, `select public.post_circle('opportunities', 'One more thought.', $1)`, [p1]); return as(D, `select count(*)::int n from public.community_notifications_list() where read_at is null`); },
  (r) => (r.rows[0].n === 0 ? null : r.rows[0].n));
await t("blocked people are never notified by the person they blocked", async () => {
  await as(A, `select public.post_circle('opportunities', 'hey @Chai', null, false, null, array['${C}']::uuid[])`);
  return as(C, `select count(*)::int n from public.community_notifications_list()`); }, (r) => (r.rows[0].n === 0 ? null : r.rows[0].n));
await t("reading notifications clears the badge", async () => { await as(NEW, `select public.community_notifications_read()`); return one(NEW, `select public.community_summary()`); }, (s) => (s.notifications === 0 ? null : JSON.stringify(s)));
await te("notification tables are closed to direct reads", () => as(NEW, `select * from public.community_notifications`), /permission denied/);
// Reactions
await t("reactions toggle on and off", async () => { const on = await one(D, `select public.toggle_reaction('post', $1, '👍')`, [p1]); const off = await one(D, `select public.toggle_reaction('post', $1, '👍')`, [p1]); return [on, off]; },
  ([on, off]) => (on[0]?.emoji === "👍" && on[0].count === 1 && on[0].mine && off.length === 0 ? null : JSON.stringify([on, off])));
await t("the feed shows reaction counts", async () => { await as(D, `select public.toggle_reaction('post', $1, '🎉')`, [p1]); await as(A, `select public.toggle_reaction('post', $1, '🎉')`, [p1]);
  return as(NEW, `select reactions from public.community_feed() where id = $1`, [p1]); }, (r) => (r.rows[0].reactions[0].count === 2 && r.rows[0].reactions[0].mine === false ? null : JSON.stringify(r.rows)));
await te("only the six emoji are allowed", () => as(D, `select public.toggle_reaction('post', $1, '💩')`, [p1]), /bad_emoji/);
await te("no reactions on posts you can't read", async () => { const id = (await db.query(`select id from public.circle_posts where circle_id = 'cross-cultural' and removed_at is null limit 1`)).rows[0].id; await as(NEW, `select public.toggle_reaction('post', $1, '👍')`, [id]); }, /post_not_found/);
await te("no reactions across a block", async () => { const id = (await db.query(`select id from public.circle_posts where author_id = '${A}' and removed_at is null and circle_id = 'opportunities' limit 1`)).rows[0].id; await as(C, `select public.toggle_reaction('post', $1, '👍')`, [id]); }, /post_not_found|passport/);
// Unread + chat channels
await t("unread counts per channel, cleared when read", async () => {
  const before = (await as(D, `select unread from public.list_circle_channels('opportunities') where slug = 'internships-jobs'`)).rows[0].unread;
  await as(D, `select public.mark_channel_read($1)`, [ch["opportunities/internships-jobs"]]);
  const after = (await as(D, `select unread from public.list_circle_channels('opportunities') where slug = 'internships-jobs'`)).rows[0].unread;
  return [before, after]; }, ([b, a]) => (b >= 1 && a === 0 ? null : JSON.stringify([b, a])));
await t("chat is per channel and mentions notify", async () => {
  await as(NEW, `select public.send_circle_chat('opportunities', 'Who is in for a CV review call? @Dee', $1, array['${D}']::uuid[])`, [ch["opportunities/internships-jobs"]]);
  return [await as(D, `select body from public.list_circle_chat('opportunities', null, $1)`, [ch["opportunities/internships-jobs"]]), await as(D, `select count(*)::int n from public.list_circle_chat('opportunities')`), await as(D, `select reason, chat_id from public.community_notifications_list() where read_at is null`)]; },
  ([a, g, n]) => (a.rows.length === 1 && g.rows[0].n === 0 && n.rows.some((x) => x.reason === "mention" && x.chat_id) ? null : JSON.stringify([a.rows, g.rows, n.rows])));
await t("mention search lists Circle members and connections only", () => as(NEW, `select display_name from public.community_mention_search('opportunities', '')`),
  (r) => (r.rows.some((x) => x.display_name === "Dee (hidden)") && !r.rows.some((x) => x.display_name === "Chai") ? null : JSON.stringify(r.rows)));
// Company OS channel management
await te("members cannot manage channels", () => as(A, `select public.os_save_circle_channel(null, 'global-growth', 'Spam', null, 1, 'active')`), /not_allowed/);
await t("the Founder adds a channel from Company OS", async () => { await as(NEW, `select public.os_save_circle_channel(null, 'global-growth', 'Wins & Showcase', 'Share what you achieved', 5, 'active')`); return db.query(`select slug from public.circle_channels where circle_id = 'global-growth'`); },
  (r) => (r.rows.some((x) => x.slug === "wins-showcase") ? null : JSON.stringify(r.rows)));
await t("the general channel can't be archived", async () => { await as(NEW, `select public.os_save_circle_channel($1, 'global-growth', 'General', null, 0, 'archived')`, [ch["global-growth/general"]]); return db.query(`select status from public.circle_channels where id = $1`, [ch["global-growth/general"]]); },
  (r) => (r.rows[0].status === "active" ? null : r.rows[0].status));
await t("feed sorts by newest post or by latest activity", async () => { await as(NEW, `select public.post_circle('opportunities', 'Bumping this with an update.', $1)`, [p1]);
  return [await as(NEW, `select id from public.community_feed(null, null, null, 5, 'new')`), await as(NEW, `select id from public.community_feed(null, null, null, 5, 'active')`)]; },
  ([n, a]) => (n.rows[0]?.id !== p1 && a.rows[0]?.id === p1 ? null : JSON.stringify([n.rows, a.rows])));

// ── Community identity: roles, membership identity, badges, privacy (20270117000000) ────────────────────────────────
await sql(`alter table public.users add column if not exists timezone text;
  create table if not exists public.elco_benefit_grants (id uuid primary key default gen_random_uuid(), ielsco_user_id uuid, elco_user_id uuid, tier text, status text,
    starts_at timestamptz, ends_at timestamptz, speaking_club_per_month int, mentoring_per_month int);
  create or replace function public.elco_benefit_now(p_user uuid) returns table (tier text, speaking_club_per_month int, mentoring_per_month int, ends_at timestamptz, unlimited_speaking boolean)
  language sql stable security definer set search_path = '' as $f$
    select g.tier, g.speaking_club_per_month, g.mentoring_per_month, g.ends_at, g.speaking_club_per_month is null from public.elco_benefit_grants g
     where g.ielsco_user_id = p_user and g.status = 'active' and g.starts_at <= now() and g.ends_at > now() order by (g.tier = 'pro') desc, g.ends_at desc limit 1 $f$;`); // stub of 20261105000000
await db.exec(readFileSync(join(dir, "20270112000000_progress_xp_streaks.sql"), "utf8"));
const idMig = readFileSync(join(dir, "20270117000000_community_identity.sql"), "utf8");
await db.exec(idMig); await db.exec(idMig);
ok("identity migration applies twice");
const ident = (viewer, target) => one(viewer, `select public.community_identity(${target ? `'${target}'` : "null"})`);
await t("existing posts earn Conversation starter on migration", () => ident(A), (r) => (r.badges.some((b) => b.code === "community_first") ? null : JSON.stringify(r.badges)));
const chOpp = (await db.query(`select id from public.circle_channels where circle_id = 'opportunities' and slug = 'general'`)).rows[0].id;
const bPosts = [];
for (let i = 0; i < 5; i++) bPosts.push((await db.query(`insert into public.circle_posts (circle_id, author_id, body, channel_id) values ('opportunities', '${B}', 'Helpful tip number ${i} for everyone here', '${chOpp}') returning id`)).rows[0].id);
const react = (u, target) => db.query(`insert into public.community_reactions (kind, target_id, user_id, emoji) values ('post', $1, $2, '👍') on conflict do nothing`, [target, u]);
for (const [i, u] of [A, D, NEW, ADMIN].entries()) await react(u, bPosts[i]);
await react(B, bPosts[4]); // own reaction never counts
await t("Helpful needs 5 different members (own reactions don't count)", () => ident(B), (r) => (!r.badges.some((b) => b.code === "community_helpful") ? null : "awarded early"));
await db.query(`insert into auth.users (id, email) values ('77777777-7777-7777-7777-777777777777', 'e@x.test') on conflict do nothing`);
await react("77777777-7777-7777-7777-777777777777", bPosts[4]);
await t("Helpful is earned from 5 members across 5 posts", () => ident(B), (r) => (r.badges.some((b) => b.code === "community_helpful" && b.earned_at) ? null : JSON.stringify(r.badges)));
for (let i = 0; i < 3; i++) await db.query(`insert into public.circle_posts (circle_id, author_id, body, channel_id, link_path) values ('opportunities', '${D}', 'Look at this one ${i}', '${chOpp}', '/opportunities/x${i}')`);
await t("Opportunity sharer after 3 posts linking opportunities", () => ident(D), (r) => (r.badges.some((b) => b.code === "community_sharer") ? null : JSON.stringify(r.badges)));
await te("members cannot award badges themselves", () => as(D, `insert into public.progress_achievements (user_id, code) values ('${D}', 'community_helpful')`), /permission denied/);
// Roles
await te("members cannot grant roles", () => as(A, `select public.os_grant_community_role('${A}', 'mentor', null, 'self promotion')`), /not_allowed/);
await te("a note is required", () => as(ADMIN, `select public.os_grant_community_role('${B}', 'circle_moderator', 'opportunities', '')`), /note_required/);
const roleId = await one(ADMIN, `select public.os_grant_community_role('${B}', 'circle_moderator', 'opportunities', 'Team decision 19 Dec')`);
await te("the same active role can't be granted twice", () => as(ADMIN, `select public.os_grant_community_role('${B}', 'circle_moderator', 'opportunities', 'again please')`), /already_has_role/);
await te("site admins cannot grant Founder-only roles", () => as(ADMIN, `select public.os_grant_community_role('${B}', 'community_leader', null, 'promote')`), /founder_only/);
await t("the Founder can grant Founder-only roles", () => one(NEW, `select public.os_grant_community_role('${D}', 'community_leader', null, 'Leads the community team')`), (v) => (v ? null : "no id"));
await t("roles show on the author chip in the feed", () => as(A, `select author from public.community_feed('opportunities') where (author->>'id') = '${B}' limit 1`),
  (r) => (JSON.stringify(r.rows[0]?.author.roles) === '["Circle Moderator"]' ? null : JSON.stringify(r.rows)));
await t("a member can hide roles from others but still sees them", async () => {
  await as(B, `select public.community_set_identity_prefs(false, false, true, '{}')`);
  return [await ident(A, B), await ident(B)]; }, ([other, self]) => (other.roles.length === 0 && self.roles.length === 1 ? null : JSON.stringify([other.roles, self.roles])));
await as(B, `select public.community_set_identity_prefs(true, false, true, '{}')`);
await t("revoking needs a note and is recorded", async () => {
  await as(ADMIN, `select public.os_revoke_community_role('${roleId}', 'Stepped back')`);
  return [await ident(A, B), await one(ADMIN, `select public.os_community_roles()`)]; },
  ([other, os]) => (other.roles.length === 0 && os.history.filter((h) => h.role_code === "circle_moderator").map((h) => h.action).join() === "revoke,grant" ? null : JSON.stringify([other.roles, os.history])));
await te("members cannot read the role tables", () => as(A, `select * from public.member_community_roles`), /permission denied/);
await te("members cannot read the role history", () => as(A, `select * from public.community_role_events`), /permission denied/);
await te("members cannot open the OS role page", () => as(A, `select public.os_community_roles()`), /not_allowed/);
// Membership identity (from Elco grants, never the Elco plan name)
await sql(`insert into public.elco_benefit_grants (ielsco_user_id, tier, status, starts_at, ends_at, speaking_club_per_month, mentoring_per_month) values
  ('${B}', 'pro', 'active', now() - interval '1 day', now() + interval '20 days', 4, 1),
  ('${D}', 'starter', 'refunded', now() - interval '1 day', now() + interval '20 days', 2, 0),
  ('${A}', 'starter', 'active', now() - interval '40 days', now() - interval '1 day', 2, 0)`);
await t("hidden until the Founder switches it on (self sees benefits only)", () => ident(B), (r) => (r.tier === null && r.tier_feature_on === false && r.benefits.speaking_club_per_month === 4 ? null : JSON.stringify(r)));
await te("site admins cannot switch membership identity on", () => as(ADMIN, `select public.os_set_membership_identity(true, 'Pathfinder', 'Trailblazer')`), /founder_only/);
await te("Elco plan names are refused", () => as(NEW, `select public.os_set_membership_identity(true, 'Starter', 'Trailblazer')`), /use_ielsco_names/);
await as(NEW, `select public.os_set_membership_identity(true, 'Pathfinder', 'Trailblazer')`);
await t("switched on: the member sees their IELSco tier", () => ident(B), (r) => (r.tier === "Trailblazer" ? null : JSON.stringify(r)));
await t("others don't see it until the member opts in", () => ident(A, B), (r) => (r.tier === null ? null : JSON.stringify(r)));
await t("after opting in others see the IELSco name, never the Elco plan", async () => {
  await as(B, `select public.community_set_identity_prefs(true, true, true, '{}')`);
  return [await ident(A, B), (await as(A, `select author from public.community_feed('opportunities') where (author->>'id') = '${B}' limit 1`)).rows[0].author]; },
  ([r, chip]) => (r.tier === "Trailblazer" && chip.tier === "Trailblazer" && !/"(pro|starter)"/i.test(JSON.stringify([r, chip])) ? null : JSON.stringify([r, chip])));
await t("refunded and expired grants give no tier", async () => [await ident(D), await ident(A)], ([d, a]) => (d.tier === null && a.tier === null && d.benefits === null ? null : JSON.stringify([d.tier, a.tier, d.benefits])));
await t("other members never see benefit details", () => ident(A, B), (r) => (r.benefits === undefined && r.prefs === undefined ? null : JSON.stringify(r)));
await t("blocked members see nothing", () => ident(C, A), (r) => (r === null ? null : JSON.stringify(r)));
await t("only earned badges can be featured", async () => (await as(D, `select public.community_set_identity_prefs(true, false, true, array['community_sharer','level_10'])`)).rows[0],
  (r) => { const v = Object.values(r)[0]; return JSON.stringify(v.prefs.featured_badges) === '["community_sharer"]' && v.badges[0].code === "community_sharer" ? null : JSON.stringify(v.prefs); });
await te("members cannot read community settings", () => as(A, `select * from public.community_settings`), /permission denied/);

// ── Community ecosystem: programme Circles, opportunity discussions and alerts (20270118000000) ──────────────────
await sql(`create schema if not exists gif;
  create table if not exists gif.accounts (id uuid primary key default gen_random_uuid(), email text, ielsco_user_id uuid);
  create table if not exists gif.participants (id uuid primary key default gen_random_uuid(), account_id uuid, cohort_id text, seat_status text default 'none', withdrawn_at timestamptz);
  create table if not exists public.stepup_registrations (id uuid primary key default gen_random_uuid(), user_id uuid, status text);
  create table if not exists public.course_memberships (id uuid primary key default gen_random_uuid(), student_id uuid, status text, period_start timestamptz, period_end timestamptz);
  create table if not exists public.opportunities (id uuid primary key default gen_random_uuid(), slug text unique, title text, organizer text, category text, deadline date, status text default 'draft');
  insert into public.opportunities (slug, title, organizer, category, status, summary, official_url) values ('old-scholarship', 'Old Scholarship', 'Uni', 'scholarship', 'published', 'A test scholarship summary', 'https://x.test');`);
const ecoMig = readFileSync(join(dir, "20270118000000_community_ecosystem.sql"), "utf8");
await db.exec(ecoMig); await db.exec(ecoMig);
ok("ecosystem migration applies twice");
const circleIds = async (u) => (await as(u, `select id from public.list_circles()`)).rows.map((r) => r.id);
await t("programme Circles start switched off (nobody sees them)", async () => [await circleIds(B), await circleIds(ADMIN)],
  ([b, a]) => (!b.includes("gif-delegates") && !a.includes("gif-delegates") ? null : JSON.stringify([b, a])));
await te("site admins cannot switch a programme Circle on", () => as(ADMIN, `select public.os_set_programme_circle('gif-delegates', true)`), /founder_only/);
await te("members cannot open the OS programme list", () => as(A, `select public.os_programme_circles()`), /not_allowed/);
await as(NEW, `select public.os_set_programme_circle('gif-delegates', true)`);
await as(NEW, `select public.os_set_programme_circle('step-up', true)`);
const acct = (await db.query(`insert into gif.accounts (email, ielsco_user_id) values ('b@x.test', '${B}') returning id`)).rows[0].id;
const part = (await db.query(`insert into gif.participants (account_id, cohort_id, seat_status) values ('${acct}', 'summer-2027', 'none') returning id`)).rows[0].id;
await t("a GIF applicant without a confirmed seat can't see the delegates Circle", () => circleIds(B), (ids) => (!ids.includes("gif-delegates") ? null : "visible"));
await db.query(`update gif.participants set seat_status = 'confirmed' where id = '${part}'`);
await t("a confirmed delegate sees it and counts as a member", async () => (await as(B, `select is_member, members, programme from public.list_circles() where id = 'gif-delegates'`)).rows[0],
  (r) => (r?.is_member && r.members === 1 && r.programme === "gif" ? null : JSON.stringify(r)));
await t("a confirmed delegate can post there", () => as(B, `select public.post_circle('gif-delegates', 'Hello fellow delegates, excited to meet you all!')`), () => null);
await te("other members can't read or post", () => as(A, `select public.post_circle('gif-delegates', 'Can I join this space please?')`), /not_a_member/);
await te("other members can't read its feed", () => as(A, `select count(*)::int n from public.community_feed('gif-delegates')`), /not_a_member|circle_not_found/);
await t("staff can read it for moderation", () => as(ADMIN, `select count(*)::int n from public.community_feed('gif-delegates')`), (r) => (r.rows[0].n === 1 ? null : JSON.stringify(r.rows)));
await db.query(`update gif.participants set withdrawn_at = now() where id = '${part}'`);
await t("withdrawing removes access at once", () => circleIds(B), (ids) => (!ids.includes("gif-delegates") ? null : "still visible"));
await db.query(`insert into public.stepup_registrations (user_id, status) values ('${D}', 'submitted')`);
await t("Step Up: submitted (unpaid) isn't enough", () => circleIds(D), (ids) => (!ids.includes("step-up") ? null : "visible"));
await db.query(`update public.stepup_registrations set status = 'paid' where user_id = '${D}'`);
await t("Step Up: paid participants are in", () => circleIds(D), (ids) => (ids.includes("step-up") ? null : JSON.stringify(ids)));
await db.query(`insert into public.course_memberships (student_id, status, period_start, period_end) values ('${A}', 'active', now() - interval '40 days', now() - interval '10 days')`);
await t("Elcourse: an expired membership gives no access (and the Circle is still off)", () => as(A, `select public.circle_member('elcourse', '${A}') m`).catch(() => ({ rows: [{ m: "denied" }] })),
  (r) => (r.rows[0].m === "denied" ? null : JSON.stringify(r.rows)));
await t("Elcourse eligibility follows period dates", async () => {
  const e1 = (await db.query(`select public.programme_eligible('elcourse', '${A}') e`)).rows[0].e;
  await db.query(`insert into public.course_memberships (student_id, status, period_start, period_end) values ('${A}', 'active', now() - interval '1 day', now() + interval '29 days')`);
  const e2 = (await db.query(`select public.programme_eligible('elcourse', '${A}') e`)).rows[0].e;
  return [e1, e2]; }, ([e1, e2]) => (e1 === false && e2 === true ? null : JSON.stringify([e1, e2])));
// Opportunity discussions
const oppPost = await one(B, `select public.post_circle('opportunities', 'Anyone applying to this scholarship? Let us prepare together.', null, false, null, null, '/opportunities/old-scholarship')`);
await t("discussions linking an opportunity are listed for it", () => one(A, `select public.community_link_discussions('/opportunities/old-scholarship')`),
  (r) => (r.count === 1 && r.posts[0].id === oppPost && r.posts[0].author.id === B ? null : JSON.stringify(r)));
await t("blocked authors are hidden from those discussions", () => one(C, `select public.community_link_discussions('/opportunities/old-scholarship')`),
  (r) => (r.count === 1 ? null : JSON.stringify(r)));
await t("non-IELSco paths return nothing", () => one(A, `select public.community_link_discussions('https://evil.test/x')`), (r) => (r === null ? null : JSON.stringify(r)));
// Opportunity alerts
await te("unknown alert categories are refused", () => as(A, `select public.community_set_opportunity_alerts(array['crypto'])`), /bad_category/);
await as(A, `select public.community_set_opportunity_alerts(array['scholarship','internship'])`);
await as(D, `select public.community_set_opportunity_alerts(array['competition'])`);
await t("existing published opportunities never alert", () => one(A, `select count(*)::int from public.community_notifications_list() where reason = 'opportunity'`), (n) => (n === 0 ? null : String(n)));
await sql(`insert into public.opportunities (slug, title, organizer, category, status, summary, official_url) values ('new-scholarship', 'New Scholarship', 'Uni', 'scholarship', 'draft', 'A test scholarship summary', 'https://x.test'), ('new-internship', 'New Internship', 'Co', 'internship', 'draft', 'A test internship summary', 'https://x.test'), ('expired-sch', 'Expired', 'Uni', 'scholarship', 'draft', 'A test expired summary', 'https://x.test')`);
await sql(`update public.opportunities set deadline = current_date - 1 where slug = 'expired-sch'`);
await sql(`update public.opportunities set status = 'published' where slug in ('new-scholarship', 'new-internship', 'expired-sch')`);
await t("opted-in members get one alert per channel; others none; past deadlines skipped", async () => [
  (await as(A, `select reason, count, opportunity, channel from public.community_notifications_list() where reason = 'opportunity' order by channel->>'name'`)).rows,
  await one(D, `select count(*)::int from public.community_notifications_list() where reason = 'opportunity'`),
  await one(B, `select count(*)::int from public.community_notifications_list() where reason = 'opportunity'`)],
  ([a, d, b]) => (a.length === 2 && a.every((r) => r.count === 1) && a.some((r) => r.opportunity.slug === "new-internship") && d === 0 && b === 0 ? null : JSON.stringify([a, d, b])));
await t("re-publishing doesn't alert twice", async () => {
  await sql(`update public.opportunities set status = 'archived' where slug = 'new-scholarship'`);
  await sql(`update public.opportunities set status = 'published' where slug = 'new-scholarship'`);
  return one(A, `select sum(count)::int from public.community_notifications_list() where reason = 'opportunity'`); }, (n) => (n === 2 ? null : String(n)));
await t("a second scholarship groups into the same unread alert", async () => {
  await sql(`insert into public.opportunities (slug, title, organizer, category, status, summary, official_url) values ('another-sch', 'Another', 'Uni', 'scholarship', 'published', 'A test scholarship summary', 'https://x.test')`);
  return (await as(A, `select count, opportunity->>'slug' s from public.community_notifications_list() where reason = 'opportunity' and channel->>'name' like 'Scholarships%'`)).rows; },
  (r) => (r.length === 1 && r[0].count === 2 && r[0].s === "another-sch" ? null : JSON.stringify(r)));
await t("alerts for unpublished opportunities disappear from list and count", async () => {
  await sql(`update public.opportunities set status = 'archived' where slug = 'new-internship'`);
  return [await one(A, `select count(*)::int from public.community_notifications_list() where reason = 'opportunity'`), (await one(A, `select public.community_summary()`)).notifications]; },
  ([n, s]) => (n === 1 && s >= 1 ? null : JSON.stringify([n, s])));
await te("members cannot read the alert log", () => as(A, `select * from public.community_opportunity_alerts`), /permission denied/);

// ── Member previews and Circle names (20270119000000) ────────────────────────────────────────────────────────────
const prevMig = readFileSync(join(dir, "20270119000000_member_preview.sql"), "utf8");
await db.exec(prevMig); await db.exec(prevMig);
ok("member preview migration applies twice");
await sql(`update public.member_profiles set connect_discoverable = false, bio = 'Private bio text', public_fields = array['bio'] where user_id = '${B}'`);
let V = null;
for (const u of [D, NEW, ADMIN]) { const r = (await db.query(`select not public.connect_connected('${B}', '${u}') and not public.connect_blocked('${B}', '${u}') ok`)).rows[0].ok; if (r) { V = u; break; } }
await t("non-discoverable member: basic card only (no Passport fields)", () => one(V, `select public.member_preview('${B}')`),
  (r) => (r && r.full === false && r.card === null && r.display_name && !JSON.stringify(r).includes("Private bio") && Array.isArray(r.identity?.badges) ? null : JSON.stringify(r)));
await sql(`update public.member_profiles set connect_discoverable = true where user_id = '${B}'`);
await t("discoverable member: Passport card with only public fields", () => one(V, `select public.member_preview('${B}')`),
  (r) => (r.full === true && r.card.bio === "Private bio text" && r.card.city === null ? null : JSON.stringify(r)));
await t("blocked pairs see nothing", () => one(C, `select public.member_preview('${A}')`), (r) => (r === null ? null : JSON.stringify(r)));
await t("members without an Elco-Pass have no preview", async () => {
  const nr = (await db.query(`select user_id from public.member_profiles where not public.connect_ready(user_id) limit 1`)).rows[0]?.user_id;
  return nr ? one(A, `select public.member_preview('${nr}')`) : null; }, (r) => (r === null ? null : JSON.stringify(r)));
await t("self preview says it's you", () => one(A, `select public.member_preview('${A}')`), (r) => (r.me === true && r.full === true ? null : JSON.stringify(r)));
await te("signed-out visitors can't call it", async () => { await db.exec("begin; set local role anon"); try { await db.query(`select public.member_preview('${A}')`); } finally { await db.exec("rollback"); } }, /permission denied/);
await t("connected members see city and time zone", () => one(A, `select public.member_preview('${B}')`), (r) => (r.full && r.relation === "connected" && r.card.city ? null : JSON.stringify(r)));
await t("Circles get clearer names", () => db.query(`select id, name from public.circles where id in ('opportunities','global-growth') order by id`),
  (r) => (r.rows.map((x) => x.name).join("|") === "Global Growth|Applications & Advice" ? null : JSON.stringify(r.rows)));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
