-- Learner progress: XP, levels, streaks and achievements, computed only on the server (Phase 1, PRJ-0042).
--
-- Rules
--  * The ledger (progress_events) is written only by triggers on real activity tables below, never by a client.
--    Members can SELECT their own rows; they have no INSERT/UPDATE/DELETE grant on any progress table.
--  * Every event has a dedupe_key, so retrying, toggling or re-saving the same thing never earns twice.
--  * Self-reported activity that a member could repeat cheaply (Circle posts, goal tasks) has a daily cap.
--  * progress (totals, level, streak) and progress_achievements are derived from the ledger by progress_recompute();
--    re-running it is always safe and gives the same answer.
--  * Streak days are counted in the member's own time zone (users.timezone, else Asia/Jakarta).
-- Additive only. Rollback: drop the triggers named progress_* and the progress_* tables and functions.

create table if not exists public.progress_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in (
    'circle_checkin', 'circle_post', 'connection', 'goal_task', 'class_attended', 'event_attended',
    'stepup_task', 'stepup_session'
  )),
  xp integer not null check (xp between 0 and 500),
  ref text,
  dedupe_key text not null unique,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists progress_events_user_idx on public.progress_events (user_id, occurred_at desc);

create table if not exists public.progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  xp integer not null default 0,
  level integer not null default 1,
  streak_current integer not null default 0,
  streak_best integer not null default 0,
  last_active_on date,
  active_days integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.progress_achievement_defs (
  code text primary key,
  title text not null,
  description text not null,
  icon text not null default 'award',
  sort integer not null default 0
);

create table if not exists public.progress_achievements (
  user_id uuid not null references auth.users(id) on delete cascade,
  code text not null references public.progress_achievement_defs(code) on delete cascade,
  earned_at timestamptz not null default now(),
  seen_at timestamptz,
  primary key (user_id, code)
);

insert into public.progress_achievement_defs (code, title, description, icon, sort) values
  ('first_steps', 'First steps', 'Earned your first XP on IELSco.', 'sparkles', 10),
  ('circle_first', 'Said hello', 'Checked in to your first IELS Circle session.', 'mic', 20),
  ('circle_regular', 'Circle regular', 'Checked in to 5 IELS Circle sessions.', 'mic', 21),
  ('connector', 'Connector', 'Made 5 connections in Connect.', 'users', 30),
  ('goal_getter', 'Goal getter', 'Completed 10 goal tasks.', 'target', 40),
  ('class_first', 'In the room', 'Attended your first IELScourse class.', 'graduation-cap', 50),
  ('class_ten', 'Ten classes', 'Attended 10 IELScourse classes.', 'graduation-cap', 51),
  ('event_first', 'Showed up', 'Attended your first IELSco event.', 'calendar', 60),
  ('stepup_starter', 'Stepping up', 'Submitted your first Step Up task.', 'rocket', 70),
  ('streak_3', '3-day streak', 'Practised on 3 days in a row.', 'flame', 80),
  ('streak_7', '7-day streak', 'Practised on 7 days in a row.', 'flame', 81),
  ('streak_30', '30-day streak', 'Practised on 30 days in a row.', 'flame', 82),
  ('level_5', 'Level 5', 'Reached level 5.', 'star', 90),
  ('level_10', 'Level 10', 'Reached level 10.', 'star', 91)
on conflict (code) do update set title = excluded.title, description = excluded.description, icon = excluded.icon, sort = excluded.sort;

alter table public.progress_events enable row level security;
alter table public.progress enable row level security;
alter table public.progress_achievement_defs enable row level security;
alter table public.progress_achievements enable row level security;

revoke all on public.progress_events, public.progress, public.progress_achievement_defs, public.progress_achievements from anon, authenticated;
grant select on public.progress_events, public.progress, public.progress_achievements to authenticated;
grant select on public.progress_achievement_defs to anon, authenticated;

drop policy if exists progress_events_own on public.progress_events;
create policy progress_events_own on public.progress_events for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists progress_own on public.progress;
create policy progress_own on public.progress for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists progress_ach_own on public.progress_achievements;
create policy progress_ach_own on public.progress_achievements for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists progress_defs_read on public.progress_achievement_defs;
create policy progress_defs_read on public.progress_achievement_defs for select to anon, authenticated using (true);

-- Level n starts at 50·n·(n−1) XP: 0, 100, 300, 600, 1000, … (each level needs 100 XP more than the one before).
create or replace function public.progress_level(p_xp integer) returns integer
language sql immutable set search_path = '' as $$
  select greatest(1, floor((1 + sqrt(1 + 8 * greatest(p_xp, 0) / 100.0)) / 2)::integer)
$$;
create or replace function public.progress_level_floor(p_level integer) returns integer
language sql immutable set search_path = '' as $$ select 50 * p_level * (p_level - 1) $$;

-- Totals, streaks and achievements, derived from the ledger.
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
  ) x
  on conflict do nothing;
end $$;
revoke all on function public.progress_recompute(uuid) from public, anon, authenticated;

-- Records one event (idempotent by dedupe key) and refreshes the member's totals. p_daily_cap limits how many events of
-- this kind count per day in the member's time zone (0 = no cap). Returns true when XP was added.
create or replace function public.progress_award(p_user uuid, p_kind text, p_xp integer, p_ref text, p_dedupe text, p_at timestamptz default now(), p_daily_cap integer default 0)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare tz text; n integer; added integer;
begin
  if p_user is null or not exists (select 1 from auth.users where id = p_user) then return false; end if;
  if p_daily_cap > 0 then
    select coalesce(nullif(timezone, ''), 'Asia/Jakarta') into tz from public.users where id = p_user;
    tz := coalesce(tz, 'Asia/Jakarta');
    if not exists (select 1 from pg_timezone_names where name = tz) then tz := 'Asia/Jakarta'; end if;
    select count(*) into n from public.progress_events
     where user_id = p_user and kind = p_kind and (occurred_at at time zone tz)::date = (p_at at time zone tz)::date;
    if n >= p_daily_cap then return false; end if;
  end if;
  insert into public.progress_events (user_id, kind, xp, ref, dedupe_key, occurred_at)
  values (p_user, p_kind, p_xp, p_ref, p_dedupe, coalesce(p_at, now()))
  on conflict (dedupe_key) do nothing;
  get diagnostics added = row_count;
  if added > 0 then perform public.progress_recompute(p_user); end if;
  return added > 0;
end $$;
revoke all on function public.progress_award(uuid, text, integer, text, text, timestamptz, integer) from public, anon, authenticated;

-- ── Sources: one trigger function per activity table. Each never blocks the original write. ─────────────────────
create or replace function public.progress_on_circle_checkin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin perform public.progress_award(new.user_id, 'circle_checkin', 20, new.session_start::text, 'circle_checkin:' || new.user_id || ':' || new.session_start::text, new.created_at);
  exception when others then raise warning 'progress circle_checkin: %', sqlerrm; end;
  return null;
end $$;

create or replace function public.progress_on_circle_post() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.removed_at is null and coalesce(new.is_prompt, false) = false and char_length(coalesce(new.body, '')) >= 20 then
    begin perform public.progress_award(new.author_id, 'circle_post', 5, new.id::text, 'circle_post:' || new.id, new.created_at, 3);
    exception when others then raise warning 'progress circle_post: %', sqlerrm; end;
  end if;
  return null;
end $$;

create or replace function public.progress_on_connection() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text := least(new.user_a::text, new.user_b::text) || ':' || greatest(new.user_a::text, new.user_b::text);
begin
  begin
    perform public.progress_award(new.user_a, 'connection', 10, k, 'connection:' || new.user_a || ':' || k, new.created_at, 5);
    perform public.progress_award(new.user_b, 'connection', 10, k, 'connection:' || new.user_b || ':' || k, new.created_at, 5);
  exception when others then raise warning 'progress connection: %', sqlerrm; end;
  return null;
end $$;

create or replace function public.progress_on_goal_task() returns trigger
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  if new.is_completed and (tg_op = 'INSERT' or not coalesce(old.is_completed, false)) then
    select user_id into uid from public.goals where id = new.goal_id;
    begin perform public.progress_award(uid, 'goal_task', 10, new.id::text, 'goal_task:' || new.id, now(), 5);
    exception when others then raise warning 'progress goal_task: %', sqlerrm; end;
  end if;
  return null;
end $$;

create or replace function public.progress_on_class_attendance() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('present', 'late') then
    begin perform public.progress_award(new.student_id, 'class_attended', 30, new.session_id::text, 'class_attended:' || new.student_id || ':' || new.session_id, new.recorded_at);
    exception when others then raise warning 'progress class: %', sqlerrm; end;
  end if;
  return null;
end $$;

create or replace function public.progress_on_event_attended() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.attended, false) and (tg_op = 'INSERT' or not coalesce(old.attended, false)) then
    begin perform public.progress_award(new.user_id, 'event_attended', 30, new.event_id, 'event_attended:' || new.user_id || ':' || new.event_id, now());
    exception when others then raise warning 'progress event: %', sqlerrm; end;
  end if;
  return null;
end $$;

create or replace function public.progress_on_stepup_submission() returns trigger
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  select user_id into uid from public.stepup_registrations where id = new.registration_id;
  begin perform public.progress_award(uid, 'stepup_task', 25, new.assignment_id::text, 'stepup_task:' || new.registration_id || ':' || new.assignment_id, new.submitted_at);
  exception when others then raise warning 'progress stepup_task: %', sqlerrm; end;
  return null;
end $$;

create or replace function public.progress_on_stepup_attendance() returns trigger
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  if new.status in ('present', 'recording') then
    select user_id into uid from public.stepup_registrations where id = new.registration_id;
    begin perform public.progress_award(uid, 'stepup_session', 30, new.session_id::text, 'stepup_session:' || new.registration_id || ':' || new.session_id, new.marked_at);
    exception when others then raise warning 'progress stepup_session: %', sqlerrm; end;
  end if;
  return null;
end $$;

do $trg$
declare t record;
begin
  for t in select * from (values
    ('circle_session_checkins', 'progress_on_circle_checkin', 'after insert'),
    ('circle_posts', 'progress_on_circle_post', 'after insert'),
    ('connect_connections', 'progress_on_connection', 'after insert'),
    ('goal_tasks', 'progress_on_goal_task', 'after insert or update of is_completed'),
    ('course_attendance', 'progress_on_class_attendance', 'after insert or update of status'),
    ('event_registrations', 'progress_on_event_attended', 'after insert or update of attended'),
    ('stepup_submissions', 'progress_on_stepup_submission', 'after insert'),
    ('stepup_attendance', 'progress_on_stepup_attendance', 'after insert or update of status')
  ) as v(tbl, fn, evt) loop
    if to_regclass('public.' || t.tbl) is not null then
      execute format('drop trigger if exists %I on public.%I', t.fn, t.tbl);
      execute format('create trigger %I %s on public.%I for each row execute function public.%I()', t.fn, t.evt, t.tbl, t.fn);
    end if;
  end loop;
end $trg$;

-- The member marks their own new achievements as seen (only seen_at changes; earned records are never touched).
create or replace function public.progress_mark_seen(p_codes text[]) returns void
language sql security definer set search_path = '' as $$
  update public.progress_achievements set seen_at = now()
  where user_id = (select auth.uid()) and seen_at is null and code = any (p_codes)
$$;
revoke all on function public.progress_mark_seen(text[]) from public, anon;
grant execute on function public.progress_mark_seen(text[]) to authenticated;

-- Today's streak may have lapsed since the last event: the member's summary always recomputes it first.
create or replace function public.progress_summary() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); p public.progress;
begin
  if uid is null then return null; end if;
  if exists (select 1 from public.progress_events where user_id = uid) then perform public.progress_recompute(uid); end if;
  select * into p from public.progress where user_id = uid;
  return jsonb_build_object(
    'xp', coalesce(p.xp, 0), 'level', coalesce(p.level, 1),
    'level_floor', public.progress_level_floor(coalesce(p.level, 1)), 'next_level_at', public.progress_level_floor(coalesce(p.level, 1) + 1),
    'streak_current', coalesce(p.streak_current, 0), 'streak_best', coalesce(p.streak_best, 0),
    'last_active_on', p.last_active_on, 'active_days', coalesce(p.active_days, 0),
    'achievements', coalesce((select jsonb_agg(jsonb_build_object('code', d.code, 'title', d.title, 'description', d.description, 'icon', d.icon,
        'earned_at', a.earned_at, 'seen', a.seen_at is not null) order by d.sort)
      from public.progress_achievement_defs d left join public.progress_achievements a on a.code = d.code and a.user_id = uid), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('kind', e.kind, 'xp', e.xp, 'at', e.occurred_at) order by e.occurred_at desc)
      from (select kind, xp, occurred_at from public.progress_events where user_id = uid order by occurred_at desc limit 10) e), '[]'::jsonb)
  );
end $$;
revoke all on function public.progress_summary() from public, anon;
grant execute on function public.progress_summary() to authenticated;

-- One-time backfill from existing activity (same rules and dedupe keys as the triggers, original timestamps; caps are
-- applied per day as they would have been). Safe to re-run.
do $backfill$
declare r record;
begin
  if to_regclass('public.circle_session_checkins') is not null then
    for r in select * from public.circle_session_checkins order by created_at loop
      perform public.progress_award(r.user_id, 'circle_checkin', 20, r.session_start::text, 'circle_checkin:' || r.user_id || ':' || r.session_start::text, r.created_at);
    end loop;
  end if;
  if to_regclass('public.circle_posts') is not null then
    for r in select * from public.circle_posts where removed_at is null and coalesce(is_prompt, false) = false and char_length(coalesce(body, '')) >= 20 order by created_at loop
      perform public.progress_award(r.author_id, 'circle_post', 5, r.id::text, 'circle_post:' || r.id, r.created_at, 3);
    end loop;
  end if;
  if to_regclass('public.connect_connections') is not null then
    for r in select *, least(user_a::text, user_b::text) || ':' || greatest(user_a::text, user_b::text) k from public.connect_connections order by created_at loop
      perform public.progress_award(r.user_a, 'connection', 10, r.k, 'connection:' || r.user_a || ':' || r.k, r.created_at, 5);
      perform public.progress_award(r.user_b, 'connection', 10, r.k, 'connection:' || r.user_b || ':' || r.k, r.created_at, 5);
    end loop;
  end if;
  if to_regclass('public.course_attendance') is not null then
    for r in select * from public.course_attendance where status in ('present', 'late') order by recorded_at loop
      perform public.progress_award(r.student_id, 'class_attended', 30, r.session_id::text, 'class_attended:' || r.student_id || ':' || r.session_id, r.recorded_at);
    end loop;
  end if;
  if to_regclass('public.event_registrations') is not null then
    for r in select * from public.event_registrations where attended order by updated_at loop
      perform public.progress_award(r.user_id, 'event_attended', 30, r.event_id, 'event_attended:' || r.user_id || ':' || r.event_id, coalesce(r.updated_at, r.created_at));
    end loop;
  end if;
  -- Goal tasks have no completion timestamp: completed tasks count once, dated at the goal's last update, capped 5/day.
  if to_regclass('public.goal_tasks') is not null and to_regclass('public.goals') is not null then
    for r in select t.id, g.user_id, coalesce(g.updated_at, t.created_at) at_ from public.goal_tasks t join public.goals g on g.id = t.goal_id where t.is_completed order by 3 loop
      perform public.progress_award(r.user_id, 'goal_task', 10, r.id::text, 'goal_task:' || r.id, r.at_, 5);
    end loop;
  end if;
end $backfill$;
