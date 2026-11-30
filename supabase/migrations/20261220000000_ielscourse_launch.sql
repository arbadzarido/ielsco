-- IELScourse launch (30 Nov 2026): every class open for registration, no waiting list. docs/IELSCOURSE-JOURNEY.md §8.
-- Founder's schedule: public classes meet 8 times a month, Thursday 19:00 and Saturday 14:00 WIB (UTC+7).
-- Semi-private (Studio) and private (One) sessions are booked around the STUDENT's availability, not fixed times.
-- Idempotent (fixed ids, on conflict do nothing). Rollback: supabase/manual/ROLLBACK-20261220-ielscourse-launch.sql.

-- ── Class groups: one public class per CEFR transition, two Studio small groups linked to each ────────────────────
with tutor as (select user_id, display_name from public.tutoring_mentors where is_active order by created_at limit 1)
insert into public.course_cohorts (id, product, name, capacity, status, schedule_text, starts_on, tutor_id, tutor_name, level, public_cohort_id)
select v.id::uuid, v.product, v.name, v.capacity, 'open', v.schedule, date '2026-12-03', (select user_id from tutor), (select display_name from tutor), v.level, v.pub::uuid
from (values
  ('c0000000-0000-4000-8000-0000000000a1', 'collective', 'A1 → A2 Public Class', 20, 'Thursday 19:00 and Saturday 14:00 WIB · 8 sessions a month', 'A1-A2', null),
  ('c0000000-0000-4000-8000-0000000000a2', 'collective', 'A2 → B1 Public Class', 20, 'Thursday 19:00 and Saturday 14:00 WIB · 8 sessions a month', 'A2-B1', null),
  ('c0000000-0000-4000-8000-0000000000b1', 'collective', 'B1 → B2 Public Class', 20, 'Thursday 19:00 and Saturday 14:00 WIB · 8 sessions a month', 'B1-B2', null),
  ('c0000000-0000-4000-8000-0000000000b2', 'collective', 'B2 → C1 Public Class', 20, 'Thursday 19:00 and Saturday 14:00 WIB · 8 sessions a month', 'B2-C1', null)
) as v(id, product, name, capacity, schedule, level, pub)
on conflict (id) do nothing;

with tutor as (select user_id, display_name from public.tutoring_mentors where is_active order by created_at limit 1)
insert into public.course_cohorts (id, product, name, capacity, status, schedule_text, starts_on, tutor_id, tutor_name, level, public_cohort_id)
select v.id::uuid, 'studio', v.name, 5, 'open', '4 sessions a month at times your group books', date '2026-12-03', (select user_id from tutor), (select display_name from tutor), v.level, v.pub::uuid
from (values
  ('5c000000-0000-4000-8000-0000000000a1', 'A1 → A2 Studio Group A', 'A1-A2', 'c0000000-0000-4000-8000-0000000000a1'),
  ('5c000000-0000-4000-8000-0000000000a3', 'A1 → A2 Studio Group B', 'A1-A2', 'c0000000-0000-4000-8000-0000000000a1'),
  ('5c000000-0000-4000-8000-0000000000a2', 'A2 → B1 Studio Group A', 'A2-B1', 'c0000000-0000-4000-8000-0000000000a2'),
  ('5c000000-0000-4000-8000-0000000000a4', 'A2 → B1 Studio Group B', 'A2-B1', 'c0000000-0000-4000-8000-0000000000a2'),
  ('5c000000-0000-4000-8000-0000000000b1', 'B1 → B2 Studio Group A', 'B1-B2', 'c0000000-0000-4000-8000-0000000000b1'),
  ('5c000000-0000-4000-8000-0000000000b3', 'B1 → B2 Studio Group B', 'B1-B2', 'c0000000-0000-4000-8000-0000000000b1'),
  ('5c000000-0000-4000-8000-0000000000b2', 'B2 → C1 Studio Group A', 'B2-C1', 'c0000000-0000-4000-8000-0000000000b2'),
  ('5c000000-0000-4000-8000-0000000000b4', 'B2 → C1 Studio Group B', 'B2-C1', 'c0000000-0000-4000-8000-0000000000b2')
) as v(id, name, level, pub)
on conflict (id) do nothing;

-- ── Public class sessions, Dec 2026 – Jun 2027: the first 4 Thursdays (19:00–20:30) and 4 Saturdays (14:00–15:30) WIB
-- of each month = 8 sessions a month. Tutors can edit, cancel or add sessions on the Teach page.
insert into public.course_class_sessions (cohort_id, starts_at, ends_at, status)
select c.id, (d.day + d.t) at time zone 'Asia/Jakarta', (d.day + d.t + interval '90 minutes') at time zone 'Asia/Jakarta', 'scheduled'
from public.course_cohorts c
cross join (
  select day::timestamp as day, case when extract(isodow from day) = 4 then time '19:00' else time '14:00' end as t
  from (select day, row_number() over (partition by date_trunc('month', day), extract(isodow from day) order by day) as n
        from generate_series(date '2026-12-01', date '2027-06-30', interval '1 day') as day
        where extract(isodow from day) in (4, 6)) x
  where n <= 4
) d
where c.id in ('c0000000-0000-4000-8000-0000000000a1', 'c0000000-0000-4000-8000-0000000000a2', 'c0000000-0000-4000-8000-0000000000b1', 'c0000000-0000-4000-8000-0000000000b2')
on conflict (cohort_id, starts_at) do nothing;

-- ── Studio: each member marks the times they can do; the tutor books the group's sessions where most can come ───────
create table if not exists public.course_group_availability (
  cohort_id uuid not null references public.course_cohorts(id) on delete restrict,
  student_id uuid not null references auth.users(id) on delete restrict,
  slots jsonb not null default '[]' check (jsonb_typeof(slots) = 'array' and jsonb_array_length(slots) <= 60), -- UTC ISO hour starts
  note text check (note is null or length(note) <= 300),
  updated_at timestamptz not null default now(),
  primary key (cohort_id, student_id)
);
alter table public.course_group_availability enable row level security;
revoke all on public.course_group_availability from anon, authenticated;
grant select on public.course_group_availability to authenticated;
drop policy if exists course_group_availability_read on public.course_group_availability;
create policy course_group_availability_read on public.course_group_availability for select to authenticated
  using (student_id = (select auth.uid()) or public.course_can_teach(cohort_id));

-- A paying member of the semi-private group (current or upcoming month) saves their availability.
create or replace function public.course_set_availability(p_cohort uuid, p_slots jsonb, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  if (select auth.uid()) is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.course_cohorts c where c.id = p_cohort and c.product = 'studio') then raise exception 'not_a_group'; end if;
  if not exists (select 1 from public.course_memberships m where m.cohort_id = p_cohort and m.student_id = (select auth.uid())
                 and m.status = 'active' and m.period_end > now()) then raise exception 'not_enrolled'; end if;
  if jsonb_typeof(p_slots) <> 'array' or jsonb_array_length(p_slots) > 60 then raise exception 'bad_slots'; end if;
  -- Keep only well-formed future timestamps.
  select coalesce(jsonb_agg(distinct s order by s), '[]') into v from (
    select x as s from jsonb_array_elements_text(p_slots) x where x ~ '^\d{4}-\d{2}-\d{2}T\d{2}:00:00(\.000)?Z$' and x::timestamptz > now()) q;
  insert into public.course_group_availability (cohort_id, student_id, slots, note, updated_at)
    values (p_cohort, (select auth.uid()), v, nullif(trim(p_note), ''), now())
    on conflict (cohort_id, student_id) do update set slots = excluded.slots, note = excluded.note, updated_at = now();
  if (select tutor_id from public.course_cohorts where id = p_cohort) is not null and not exists (select 1 from public.tutoring_notifications n where n.user_id = (select tutor_id from public.course_cohorts where id = p_cohort)
                 and n.kind = 'group_availability' and n.created_at > now() - interval '6 hours') then
    perform public.tutoring_notify((select tutor_id from public.course_cohorts where id = p_cohort), 'group_availability', 'A Studio student updated their available times.');
  end if;
end $$;
revoke all on function public.course_set_availability(uuid, jsonb, text) from public, anon;
grant execute on function public.course_set_availability(uuid, jsonb, text) to authenticated;
