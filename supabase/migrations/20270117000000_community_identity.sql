-- Community identity: roles, membership identity, community badges and profile display choices (2026-12-19).
-- Community Ecosystem workstream, Phase 2 (PRJ-0042, TSK-0396). Additive; safe to re-run.
-- Needs 20270112000000_progress_xp_streaks.sql, 20261105000000_elco_benefits.sql, 20270116000000_community_feed.sql.
--
-- Three separate things, never merged:
--  1. Community roles (authority/recognition). Granted and revoked only by people: the Founder, or site admins for every
--     role except Founder. Every change is written to an append-only history with who, when and why. Never derived from
--     payment. "Community Member" is everyone with a ready Elco-Pass and is not stored.
--  2. Membership identity. Read live from elco_benefit_now() (active grant, not expired, not refunded/cancelled), which
--     the signed Elco server events keep current, so activation/upgrade/downgrade/expiry/refund/cancel need no extra
--     sync. Shown under IELSco names from community_settings; Elco's own plan names are never returned. Hidden for
--     everyone until the Founder switches it on (decision D5), and on a profile only if the member chooses to show it.
--  3. Badges. The existing server-side achievements (progress_achievements, earned_at kept) plus three community badges
--     earned from real activity. No leaderboard.
-- Members choose what their profile shows (roles, membership identity, badges, up to 3 featured badges). Billing data
-- is never exposed: other members only ever see the IELSco tier name, and only with the member's consent.

-- ── Settings (Founder/admin managed) ────────────────────────────────────────────────────────────────────────────────
create table if not exists public.community_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.community_settings enable row level security;
revoke all on public.community_settings from anon, authenticated;
insert into public.community_settings (key, value) values
  ('membership_identity', jsonb_build_object('visible', false, 'names', jsonb_build_object('starter', 'Pathfinder', 'pro', 'Trailblazer')))
on conflict (key) do nothing;

-- ── Roles ───────────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.community_roles (
  code text primary key,
  title text not null,
  description text not null,
  authority boolean not null default false,  -- recognised authority (shown first); grants no database permission by itself
  founder_only boolean not null default false,
  sort int not null default 0
);
alter table public.community_roles enable row level security;
revoke all on public.community_roles from anon, authenticated;
insert into public.community_roles (code, title, description, authority, founder_only, sort) values
  ('founder', 'Founder', 'Founder of IELSco.', true, true, 10),
  ('community_leader', 'Community Leader', 'Leads IELSco community programmes and the team of moderators.', true, true, 20),
  ('circle_moderator', 'Circle Moderator', 'Looks after a Circle: welcomes members, keeps discussions kind, flags reports.', true, false, 30),
  ('mentor', 'Mentor', 'Volunteers time to guide members (office hours, application reviews).', false, false, 40),
  ('programme_ambassador', 'Programme Ambassador', 'Represents an IELSco programme (GIF, Step Up, IELS Circle, IELScourse).', false, false, 50),
  ('opportunity_contributor', 'Opportunity Contributor', 'Regularly shares verified opportunities with the community.', false, false, 60),
  ('alumni', 'Alumni', 'Completed an IELSco programme.', false, false, 70),
  ('verified_member', 'Verified Member', 'Identity checked by the IELS team.', false, false, 80)
on conflict (code) do update set title = excluded.title, description = excluded.description, authority = excluded.authority,
  founder_only = excluded.founder_only, sort = excluded.sort;

create table if not exists public.member_community_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role_code text not null references public.community_roles(code),
  scope text check (char_length(scope) <= 80),   -- e.g. the Circle id for a Circle Moderator, the programme for Alumni
  note text check (char_length(note) <= 300),
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id) on delete set null
);
create unique index if not exists member_community_roles_active_uidx on public.member_community_roles (user_id, role_code, coalesce(scope, '')) where revoked_at is null;
create index if not exists member_community_roles_user_idx on public.member_community_roles (user_id) where revoked_at is null;
alter table public.member_community_roles enable row level security;
revoke all on public.member_community_roles from anon, authenticated;

-- Append-only history (no update/delete path exists).
create table if not exists public.community_role_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  role_code text not null,
  scope text,
  action text not null check (action in ('grant', 'revoke')),
  note text,
  actor uuid references auth.users(id) on delete set null,
  at timestamptz not null default now()
);
create index if not exists community_role_events_user_idx on public.community_role_events (user_id, at desc);
alter table public.community_role_events enable row level security;
revoke all on public.community_role_events from anon, authenticated;

-- ── Member display choices ──────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.community_identity_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  show_roles boolean not null default true,
  show_tier boolean not null default false,       -- opt in: membership is the member's private business by default
  show_badges boolean not null default true,
  featured_badges text[] not null default '{}' check (cardinality(featured_badges) <= 3),
  sound text check (sound in ('on', 'off')),      -- null = not chosen (device setting stays)
  updated_at timestamptz not null default now()
);
alter table public.community_identity_prefs enable row level security;
revoke all on public.community_identity_prefs from anon, authenticated;

-- ── Helpers ─────────────────────────────────────────────────────────────────────────────────────────────────────────
-- IELSco tier name for a member, or null (no active grant, or identity hidden). Never returns the Elco plan code.
create or replace function public.community_tier_name(p_user uuid, p_ignore_visibility boolean default false) returns text
language sql stable security definer set search_path = '' as $$
  select s.value -> 'names' ->> b.tier
    from public.elco_benefit_now(p_user) b, public.community_settings s
   where s.key = 'membership_identity' and (p_ignore_visibility or coalesce((s.value ->> 'visible')::boolean, false))
$$;
revoke all on function public.community_tier_name(uuid, boolean) from public, anon, authenticated;

create or replace function public.community_role_titles(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'title', r.title, 'authority', r.authority, 'scope', m.scope) order by r.sort), '[]'::jsonb)
    from public.member_community_roles m join public.community_roles r on r.code = m.role_code
   where m.user_id = p_user and m.revoked_at is null
$$;
revoke all on function public.community_role_titles(uuid) from public, anon, authenticated;

-- Author chip used across the feed: now carries the roles and tier the member chose to show.
create or replace function public.community_author(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p_user, 'display_name', coalesce(nullif(mp.display_name, ''), 'IELS member'), 'avatar_url', mp.avatar_url,
           'roles', case when coalesce(pr.show_roles, true) then (select coalesce(jsonb_agg(t ->> 'title'), '[]'::jsonb) from jsonb_array_elements(public.community_role_titles(p_user)) t) else '[]'::jsonb end,
           'tier', case when coalesce(pr.show_tier, false) then public.community_tier_name(p_user) end)
    from (select p_user u) x
    left join public.member_profiles mp on mp.user_id = x.u
    left join public.community_identity_prefs pr on pr.user_id = x.u
$$;
revoke all on function public.community_author(uuid) from public, anon, authenticated;

-- ── Badges (community) ──────────────────────────────────────────────────────────────────────────────────────────────
insert into public.progress_achievement_defs (code, title, description, icon, sort) values
  ('community_first', 'Conversation starter', 'Started your first discussion in a Circle.', 'message-square', 100),
  ('community_helpful', 'Helpful', 'Received reactions from at least 5 different members across 5 of your posts or replies.', 'heart', 101),
  ('community_sharer', 'Opportunity sharer', 'Shared 3 discussions linking an IELSco opportunity.', 'briefcase', 102)
on conflict (code) do update set title = excluded.title, description = excluded.description, icon = excluded.icon, sort = excluded.sort;

-- Same as 20270112000000 plus the three community badges. Only counts content that is still up; own reactions never count.
create or replace function public.progress_recompute(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  tz text; v_xp integer; v_days integer; v_last date; v_cur integer := 0; v_best integer := 0; today date; lvl integer;
begin
  select coalesce(nullif(u.timezone, ''), 'Asia/Jakarta') into tz from public.users u where u.id = p_user;
  tz := coalesce(tz, 'Asia/Jakarta');
  if not exists (select 1 from pg_timezone_names where name = tz) then tz := 'Asia/Jakarta'; end if;
  today := (now() at time zone tz)::date;

  select coalesce(sum(xp), 0) into v_xp from public.progress_events where user_id = p_user;

  with d as (select distinct (occurred_at at time zone tz)::date as day from public.progress_events where user_id = p_user),
  g as (select day, day - (row_number() over (order by day))::integer as grp from d),
  runs as (select min(day) as first_day, max(day) as last_day, count(*)::integer as len from g group by grp)
  select (select count(*)::integer from d), (select max(day) from d), coalesce((select max(len) from runs), 0),
         coalesce((select len from runs where last_day >= today - 1 order by last_day desc limit 1), 0)
  into v_days, v_last, v_best, v_cur;

  lvl := public.progress_level(v_xp);
  insert into public.progress as p (user_id, xp, level, streak_current, streak_best, last_active_on, active_days, updated_at)
  values (p_user, v_xp, lvl, v_cur, v_best, v_last, v_days, now())
  on conflict (user_id) do update set xp = excluded.xp, level = excluded.level, streak_current = excluded.streak_current,
    streak_best = greatest(p.streak_best, excluded.streak_best), last_active_on = excluded.last_active_on,
    active_days = excluded.active_days, updated_at = now();

  insert into public.progress_achievements (user_id, code)
  select p_user, c from (
    select 'first_steps' c where v_xp > 0
    union all select 'circle_first' where exists (select 1 from public.progress_events where user_id = p_user and kind = 'circle_checkin')
    union all select 'circle_regular' where (select count(*) from public.progress_events where user_id = p_user and kind = 'circle_checkin') >= 5
    union all select 'connector' where (select count(*) from public.progress_events where user_id = p_user and kind = 'connection') >= 5
    union all select 'goal_getter' where (select count(*) from public.progress_events where user_id = p_user and kind = 'goal_task') >= 10
    union all select 'class_first' where exists (select 1 from public.progress_events where user_id = p_user and kind = 'class_attended')
    union all select 'class_ten' where (select count(*) from public.progress_events where user_id = p_user and kind = 'class_attended') >= 10
    union all select 'event_first' where exists (select 1 from public.progress_events where user_id = p_user and kind = 'event_attended')
    union all select 'stepup_starter' where exists (select 1 from public.progress_events where user_id = p_user and kind = 'stepup_task')
    union all select 'streak_3' where v_best >= 3
    union all select 'streak_7' where v_best >= 7
    union all select 'streak_30' where v_best >= 30
    union all select 'level_5' where lvl >= 5
    union all select 'level_10' where lvl >= 10
    union all select 'community_first' where exists (select 1 from public.circle_posts where author_id = p_user and parent_id is null and removed_at is null)
    union all select 'community_helpful' where (
      select count(distinct r.user_id) >= 5 and count(distinct r.target_id) >= 5
        from public.community_reactions r
        left join public.circle_posts p on r.kind = 'post' and p.id = r.target_id and p.removed_at is null
        left join public.circle_chat_messages m on r.kind = 'chat' and m.id = r.target_id and m.removed_at is null
       where coalesce(p.author_id, m.author_id) = p_user and r.user_id <> p_user)
    union all select 'community_sharer' where (select count(*) from public.circle_posts where author_id = p_user and parent_id is null and removed_at is null
       and link_path ~ '^/(opportunities|dashboard/discover/opportunities)/') >= 3
  ) x
  on conflict do nothing;
end $$;
revoke all on function public.progress_recompute(uuid) from public, anon, authenticated;

create or replace function public.progress_on_community_post() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.parent_id is null then
    begin perform public.progress_recompute(new.author_id); exception when others then raise warning 'progress community_post: %', sqlerrm; end;
  end if;
  return null;
end $$;
drop trigger if exists progress_community_post on public.circle_posts;
create trigger progress_community_post after insert on public.circle_posts for each row execute function public.progress_on_community_post();

create or replace function public.progress_on_community_reaction() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a uuid;
begin
  if new.kind = 'post' then select author_id into a from public.circle_posts where id = new.target_id;
  else select author_id into a from public.circle_chat_messages where id = new.target_id; end if;
  if a is not null and a <> new.user_id then
    begin perform public.progress_recompute(a); exception when others then raise warning 'progress community_reaction: %', sqlerrm; end;
  end if;
  return null;
end $$;
drop trigger if exists progress_community_reaction on public.community_reactions;
create trigger progress_community_reaction after insert on public.community_reactions for each row execute function public.progress_on_community_reaction();

-- ── Reading identity ────────────────────────────────────────────────────────────────────────────────────────────────
-- What a viewer may see about a member. Self: everything, including what is hidden from others. Others: only members
-- with a ready Elco-Pass, no block either way, and only what the member chose to show.
create or replace function public.community_identity(p_user uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); target uuid := coalesce(p_user, (select auth.uid())); me boolean; pr public.community_identity_prefs%rowtype;
        badges jsonb; tier_any text; s jsonb;
begin
  if uid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  me := target = uid;
  if not me and (public.connect_blocked(target, uid) or not public.connect_ready(target)) then return null; end if;
  select * into pr from public.community_identity_prefs where user_id = target;
  if not found then pr.show_roles := true; pr.show_tier := false; pr.show_badges := true; pr.featured_badges := '{}'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('code', d.code, 'title', d.title, 'description', d.description, 'icon', d.icon, 'earned_at', a.earned_at,
                   'featured', d.code = any(pr.featured_badges)) order by (d.code = any(pr.featured_badges)) desc, a.earned_at desc), '[]'::jsonb)
    into badges
    from public.progress_achievements a join public.progress_achievement_defs d on d.code = a.code
   where a.user_id = target;
  if me then
    select value into s from public.community_settings where key = 'membership_identity';
    tier_any := public.community_tier_name(target, true);
    return jsonb_build_object(
      'me', true, 'roles', public.community_role_titles(target), 'badges', badges,
      'tier', case when coalesce((s ->> 'visible')::boolean, false) then tier_any end,
      'tier_feature_on', coalesce((s ->> 'visible')::boolean, false),
      'benefits', (select jsonb_build_object('speaking_club_per_month', b.speaking_club_per_month, 'mentoring_per_month', b.mentoring_per_month, 'ends_at', b.ends_at)
                     from public.elco_benefit_now(target) b),
      'prefs', jsonb_build_object('show_roles', pr.show_roles, 'show_tier', pr.show_tier, 'show_badges', pr.show_badges,
                                  'featured_badges', to_jsonb(pr.featured_badges), 'sound', pr.sound));
  end if;
  return jsonb_build_object('me', false,
    'roles', case when pr.show_roles then public.community_role_titles(target) else '[]'::jsonb end,
    'tier', case when pr.show_tier then public.community_tier_name(target) end,
    'badges', case when pr.show_badges then badges else '[]'::jsonb end);
end $$;
revoke all on function public.community_identity(uuid) from public, anon;
grant execute on function public.community_identity(uuid) to authenticated;

create or replace function public.community_set_identity_prefs(p_show_roles boolean, p_show_tier boolean, p_show_badges boolean, p_featured text[], p_sound text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); f text[];
begin
  if uid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if p_sound is not null and p_sound not in ('on', 'off') then raise exception 'bad_sound' using errcode = '22023'; end if;
  -- Only badges the member actually earned can be featured.
  select coalesce(array_agg(c), '{}') into f from (select distinct c from unnest(coalesce(p_featured, '{}')) c
     where exists (select 1 from public.progress_achievements a where a.user_id = uid and a.code = c) limit 3) x;
  insert into public.community_identity_prefs (user_id, show_roles, show_tier, show_badges, featured_badges, sound, updated_at)
  values (uid, coalesce(p_show_roles, true), coalesce(p_show_tier, false), coalesce(p_show_badges, true), f, p_sound, now())
  on conflict (user_id) do update set show_roles = excluded.show_roles, show_tier = excluded.show_tier, show_badges = excluded.show_badges,
    featured_badges = excluded.featured_badges, sound = coalesce(excluded.sound, public.community_identity_prefs.sound), updated_at = now();
  return public.community_identity(null);
end $$;
revoke all on function public.community_set_identity_prefs(boolean, boolean, boolean, text[], text) from public, anon;
grant execute on function public.community_set_identity_prefs(boolean, boolean, boolean, text[], text) to authenticated;

-- ── Company OS: roles and membership identity (Founder + site admins) ──────────────────────────────────────────────
create or replace function public.os_community_roles() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.community_moderator() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'roles', (select jsonb_agg(jsonb_build_object('code', code, 'title', title, 'description', description, 'authority', authority, 'founder_only', founder_only) order by sort) from public.community_roles),
    'holders', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'user', public.community_author(m.user_id), 'role_code', m.role_code, 'scope', m.scope,
                  'note', m.note, 'granted_at', m.granted_at, 'granted_by', public.community_author(m.granted_by) ->> 'display_name') order by m.granted_at desc), '[]'::jsonb)
                  from public.member_community_roles m where m.revoked_at is null),
    'history', (select coalesce(jsonb_agg(x.j order by x.at desc), '[]'::jsonb) from (
                  select e.at, jsonb_build_object('at', e.at, 'action', e.action, 'role_code', e.role_code, 'scope', e.scope, 'note', e.note,
                    'user', public.community_author(e.user_id) ->> 'display_name', 'actor', public.community_author(e.actor) ->> 'display_name') j
                    from public.community_role_events e order by e.at desc limit 50) x),
    'membership_identity', (select value from public.community_settings where key = 'membership_identity'),
    'can_grant_founder_only', public.os_is_founder());
end $$;
revoke all on function public.os_community_roles() from public, anon;
grant execute on function public.os_community_roles() to authenticated;

-- Members with a ready Elco-Pass, by display name only (no email or contact data).
create or replace function public.os_community_member_search(p_q text) returns table (id uuid, display_name text, avatar_url text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.community_moderator() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return query select mp.user_id, mp.display_name, mp.avatar_url from public.member_profiles mp
   where char_length(btrim(coalesce(p_q, ''))) >= 2 and mp.display_name ilike '%' || replace(replace(btrim(p_q), '%', ''), '_', '') || '%'
   order by mp.display_name limit 10;
end $$;
revoke all on function public.os_community_member_search(text) from public, anon;
grant execute on function public.os_community_member_search(text) to authenticated;

create or replace function public.os_grant_community_role(p_user uuid, p_role text, p_scope text default null, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.community_roles%rowtype; v uuid; sc text := nullif(btrim(coalesce(p_scope, '')), '');
begin
  if not public.community_moderator() then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into r from public.community_roles where code = p_role;
  if not found then raise exception 'role_not_found' using errcode = 'P0001'; end if;
  if r.founder_only and not public.os_is_founder() then raise exception 'founder_only' using errcode = '42501'; end if;
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'member_not_found' using errcode = 'P0001'; end if;
  if char_length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'note_required' using errcode = '22023'; end if;
  insert into public.member_community_roles (user_id, role_code, scope, note, granted_by)
  values (p_user, p_role, left(sc, 80), left(btrim(p_note), 300), (select auth.uid()))
  on conflict (user_id, role_code, coalesce(scope, '')) where revoked_at is null do nothing
  returning id into v;
  if v is null then raise exception 'already_has_role' using errcode = 'P0001'; end if;
  insert into public.community_role_events (user_id, role_code, scope, action, note, actor) values (p_user, p_role, sc, 'grant', left(btrim(p_note), 300), (select auth.uid()));
  return v;
end $$;
revoke all on function public.os_grant_community_role(uuid, text, text, text) from public, anon;
grant execute on function public.os_grant_community_role(uuid, text, text, text) to authenticated;

create or replace function public.os_revoke_community_role(p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.member_community_roles%rowtype; r public.community_roles%rowtype;
begin
  if not public.community_moderator() then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into m from public.member_community_roles where id = p_id and revoked_at is null;
  if not found then raise exception 'role_not_found' using errcode = 'P0001'; end if;
  select * into r from public.community_roles where code = m.role_code;
  if r.founder_only and not public.os_is_founder() then raise exception 'founder_only' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'note_required' using errcode = '22023'; end if;
  update public.member_community_roles set revoked_at = now(), revoked_by = (select auth.uid()) where id = p_id;
  insert into public.community_role_events (user_id, role_code, scope, action, note, actor) values (m.user_id, m.role_code, m.scope, 'revoke', left(btrim(p_note), 300), (select auth.uid()));
end $$;
revoke all on function public.os_revoke_community_role(uuid, text) from public, anon;
grant execute on function public.os_revoke_community_role(uuid, text) to authenticated;

-- Founder only: the public names and whether membership identity is shown at all (decision D5).
create or replace function public.os_set_membership_identity(p_visible boolean, p_starter text, p_pro text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.os_is_founder() then raise exception 'founder_only' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_starter, ''))) not between 2 and 30 or char_length(btrim(coalesce(p_pro, ''))) not between 2 and 30 then
    raise exception 'name_required' using errcode = '22023';
  end if;
  if lower(btrim(p_starter)) in ('starter', 'pro', 'elco starter', 'elco pro') or lower(btrim(p_pro)) in ('starter', 'pro', 'elco starter', 'elco pro') then
    raise exception 'use_ielsco_names' using errcode = '22023';
  end if;
  v := jsonb_build_object('visible', coalesce(p_visible, false), 'names', jsonb_build_object('starter', btrim(p_starter), 'pro', btrim(p_pro)));
  insert into public.community_settings (key, value, updated_by, updated_at) values ('membership_identity', v, (select auth.uid()), now())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  return v;
end $$;
revoke all on function public.os_set_membership_identity(boolean, text, text) from public, anon;
grant execute on function public.os_set_membership_identity(boolean, text, text) to authenticated;

-- Existing members: award the community badges they already qualify for (idempotent).
do $$ declare u uuid; begin
  for u in select distinct author_id from public.circle_posts where removed_at is null loop perform public.progress_recompute(u); end loop;
end $$;

-- Sidebar/home numbers, plus the member's saved sound choice so it follows them across devices.
create or replace function public.community_summary() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ready', public.connect_ready(me.uid),
    'notifications', (select count(*)::int from public.community_notifications n where n.user_id = me.uid and n.read_at is null
                        and public.circle_can_read(n.circle_id, me.uid) and (n.actor_id is null or not public.connect_blocked(n.actor_id, me.uid))),
    'unread', (select coalesce(sum(c.unread), 0)::int from public.list_circles() c where c.is_member),
    'sound', (select p.sound from public.community_identity_prefs p where p.user_id = me.uid))
  from (select (select auth.uid()) as uid) me where me.uid is not null
$$;
revoke all on function public.community_summary() from public, anon;
grant execute on function public.community_summary() to authenticated;
