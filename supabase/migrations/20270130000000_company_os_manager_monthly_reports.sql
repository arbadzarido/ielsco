-- Company OS: monthly manager performance report and open-task reminders (Dec 2026).
--
-- One row per manager per month in os_manager_reports. The OS compiles the figures from what is recorded in the OS
-- (tasks, submissions, reviews, documents, recruitment evaluations, sign-ins) and keeps a snapshot of the tasks that were
-- still open, so the record stays the same after the tasks change. Founders add their own assessment next to it.
--   * read and write: founders only (two-step verified). Managers do not see this table; they keep their own scorecard
--     (os_scorecards) and the reminders below.
--   * compiling (os_manager_reports_compile) refreshes the figures and never touches the founders' assessment. Once a
--     founder closes a month the figures are frozen; a founder can reopen it.
--   * reminders (os_manager_reminders_sweep, run nightly by the cron and safe to run any number of times):
--       - each manager, on Mondays (Jakarta): their open tasks that are overdue or due within 7 days;
--       - each manager, in the last 3 days of the month: tasks due this month that are still open, before the report;
--       - founders, from the 1st of the month: last month's report is compiled and waits for their assessment.
--     Each reminder is sent once per week or month (dedupe key). Nothing is changed on the tasks themselves.
-- Work done on WhatsApp, in calls or in Drive without a record in the OS is not counted; the founders' assessment is
-- where it belongs. No money, payout or ranking lives here.
-- Idempotent.

create table if not exists public.os_manager_reports (
  id                 bigint generated always as identity primary key,
  person_id          text not null references public.os_people (id) on delete cascade,
  month              date not null check (extract(day from month) = 1),
  divisions          text[] not null default '{}',
  metrics            jsonb not null default '{}'::jsonb,       -- the compiled figures
  open_tasks         jsonb not null default '[]'::jsonb,       -- snapshot: tasks due by the month's end still open
  compiled_at        timestamptz,
  compiled_by        text references public.os_people (id) on delete set null,
  closed_at          timestamptz,
  closed_by          text references public.os_people (id) on delete set null,
  founder_rating     smallint check (founder_rating is null or founder_rating between 1 and 5),
  founder_assessment text check (founder_assessment is null or length(founder_assessment) <= 5000),
  assessed_by        text references public.os_people (id) on delete set null,
  assessed_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (person_id, month)
);
create index if not exists os_manager_reports_month_idx on public.os_manager_reports (month);

alter table public.os_manager_reports enable row level security;
revoke all on public.os_manager_reports from anon, authenticated;
grant select on public.os_manager_reports to authenticated;
grant update (founder_rating, founder_assessment, closed_at) on public.os_manager_reports to authenticated;
grant all on public.os_manager_reports to service_role;

drop policy if exists os_manager_reports_read on public.os_manager_reports;
create policy os_manager_reports_read on public.os_manager_reports for select to authenticated using (public.os_is_founder());
drop policy if exists os_manager_reports_update on public.os_manager_reports;
create policy os_manager_reports_update on public.os_manager_reports for update to authenticated
  using (public.os_is_founder()) with check (public.os_is_founder());

-- Who wrote the assessment and who closed the month is set here, never taken from the client.
create or replace function public.os_manager_reports_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person();
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    if new.founder_assessment is distinct from old.founder_assessment or new.founder_rating is distinct from old.founder_rating then
      new.assessed_by := me; new.assessed_at := now();
    end if;
    if new.closed_at is distinct from old.closed_at then
      if new.closed_at is null then new.closed_by := null; else new.closed_at := now(); new.closed_by := me; end if;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.os_manager_reports_guard() from public, anon, authenticated;
drop trigger if exists os_manager_reports_guard on public.os_manager_reports;
create trigger os_manager_reports_guard before insert or update on public.os_manager_reports for each row execute function public.os_manager_reports_guard();

-- ── Compiling ───────────────────────────────────────────────────────────────────────────────────────────────────────
-- Figures for one manager and month. Months and days are Jakarta time. "Counted" tasks are the ones the workload model
-- counts: not cancelled and not a proposal still waiting for approval.
create or replace function os_private.manager_month_metrics(p_person text, p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  m_start date := date_trunc('month', p_month)::date;
  m_end date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  t_from timestamptz := (m_start::timestamp at time zone 'Asia/Jakarta');
  t_to timestamptz := ((m_end + 1)::timestamp at time zone 'Asia/Jakarta');
  today date := (now() at time zone 'Asia/Jakarta')::date;
  asof date := least(m_end, today);
  divs text[];
  res jsonb;
begin
  select coalesce(array_agg(distinct division_id order by division_id), '{}') into divs
    from public.os_person_divisions where person_id = p_person and is_manager;
  with own as (
    select t.* from public.os_tasks t
     where t.owner_person_id = p_person and t.status <> 'Cancelled' and coalesce(t.proposal_state, 'approved') = 'approved'),
  team as (
    select t.* from public.os_tasks t
     where t.division_id = any (divs) and t.owner_person_id is distinct from p_person and t.status <> 'Cancelled'
       and coalesce(t.proposal_state, 'approved') = 'approved'),
  subs as (select s.* from public.os_task_submissions s where s.submitter_person_id = p_person and s.submitted_at >= t_from and s.submitted_at < t_to)
  select jsonb_build_object(
    'as_of', asof,
    'tasks_due', (select count(*) from own where due_date between m_start and m_end),
    'tasks_done', (select count(*) from own where status = 'Done' and completed_at >= t_from and completed_at < t_to),
    'tasks_done_on_time', (select count(*) from own where status = 'Done' and completed_at >= t_from and completed_at < t_to
                             and (due_date is null or (completed_at at time zone 'Asia/Jakarta')::date <= due_date)),
    'due_done', (select count(*) from own where due_date between m_start and m_end and status = 'Done'),
    'open_due', (select count(*) from own where status <> 'Done' and due_date <= m_end),
    'overdue', (select count(*) from own where status <> 'Done' and due_date < asof and coalesce(review_state, '') <> 'submitted'),
    'blocked', (select count(*) from own where status = 'Blocked'),
    'no_deadline_open', (select count(*) from own where status <> 'Done' and due_date is null),
    'submissions', (select count(*) from subs),
    'submissions_approved', (select count(*) from subs where status = 'approved'),
    'submissions_revision', (select count(*) from subs where status = 'revision_requested'),
    'reviews_decided', (select count(*) from public.os_task_submissions s where s.reviewer_person_id = p_person
                          and s.reviewed_at >= t_from and s.reviewed_at < t_to),
    'documents', (select count(*) from public.os_documents d where d.owner_person_id = p_person and d.created_at >= t_from and d.created_at < t_to),
    'recruitment_evaluations', (select count(*) from public.os_recruitment_evaluations e where e.author_person_id = p_person
                                  and e.created_at >= t_from and e.created_at < t_to),
    'login_days', (select count(distinct (l.at at time zone 'Asia/Jakarta')::date) from public.os_login_events l
                     where l.person_id = p_person and l.success and l.at >= t_from and l.at < t_to),
    'team_tasks_due', (select count(*) from team where due_date between m_start and m_end),
    'team_tasks_done', (select count(*) from team where status = 'Done' and completed_at >= t_from and completed_at < t_to),
    'team_overdue', (select count(*) from team where status <> 'Done' and due_date < asof and coalesce(review_state, '') <> 'submitted'),
    'scorecard_status', (select c.status from public.os_scorecards c where c.person_id = p_person and c.month = m_start),
    'scorecard_overall', (select c.overall from public.os_scorecards c where c.person_id = p_person and c.month = m_start)
  ) into res;
  return res;
end $$;
revoke all on function os_private.manager_month_metrics(text, date) from public, anon, authenticated;

create or replace function os_private.manager_open_tasks(p_person text, p_month date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'status', t.status, 'due', t.due_date, 'blocker', t.blocker)
                            order by t.due_date nulls last, t.id), '[]'::jsonb)
    from public.os_tasks t
   where t.owner_person_id = p_person and t.status not in ('Done', 'Cancelled') and coalesce(t.proposal_state, 'approved') = 'approved'
     and t.due_date <= (date_trunc('month', p_month) + interval '1 month - 1 day')::date
$$;
revoke all on function os_private.manager_open_tasks(text, date) from public, anon, authenticated;

-- Compile (or refresh) the month for every active manager. Founders from the OS, the cron as service_role. A closed
-- month is left as it is. Returns how many rows were written.
create or replace function public.os_manager_reports_compile(p_month date) returns int
language plpgsql security definer set search_path = '' as $$
declare
  m date := date_trunc('month', p_month)::date;
  me text := public.os_current_person();
  r record; n int := 0;
begin
  if not (public.os_caller_is_privileged() or public.os_is_founder()) then
    raise exception 'Only founders can compile the manager report' using errcode = '42501';
  end if;
  if m > date_trunc('month', (now() at time zone 'Asia/Jakarta'))::date then
    raise exception 'That month has not started yet' using errcode = '22023';
  end if;
  for r in select p.id from public.os_people p where p.org_role = 'manager' and p.status in ('active', 'onboarding') order by p.id loop
    insert into public.os_manager_reports as x (person_id, month, divisions, metrics, open_tasks, compiled_at, compiled_by)
    values (r.id, m,
            (select coalesce(array_agg(distinct division_id order by division_id), '{}') from public.os_person_divisions where person_id = r.id and is_manager),
            os_private.manager_month_metrics(r.id, m), os_private.manager_open_tasks(r.id, m), now(), me)
    on conflict (person_id, month) do update
      set divisions = excluded.divisions, metrics = excluded.metrics, open_tasks = excluded.open_tasks,
          compiled_at = excluded.compiled_at, compiled_by = excluded.compiled_by
      where x.closed_at is null;
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;
revoke all on function public.os_manager_reports_compile(date) from public, anon;
grant execute on function public.os_manager_reports_compile(date) to authenticated, service_role;

-- ── Reminders ───────────────────────────────────────────────────────────────────────────────────────────────────────
-- The values an os_notifications check constraint allows today, whichever way it was written: ARRAY['a'::text, ...]
-- (older migrations) or '{a,b}'::text[] (what format(%L) leaves behind since the decision center). Reading only the
-- first form would drop every existing kind once the constraint is in the second.
create or replace function os_private.check_values(p_name text) returns setof text
language sql stable set search_path = '' as $$
  with d as (select pg_get_constraintdef(c.oid) def from pg_constraint c
              where c.conrelid = 'public.os_notifications'::regclass and c.conname = p_name)
  select (regexp_matches(def, '''([a-z_]+)''::text', 'g'))[1] from d
  union
  select trim(both '"' from v) from d, regexp_matches(def, '''\{([^}]*)\}''') m, unnest(string_to_array(m[1], ',')) v
$$;
revoke all on function os_private.check_values(text) from public, anon, authenticated;

do $$
declare k text[]; e text[];
begin
  select array_agg(x) into k from (
    select unnest(array['task_reminder', 'manager_report']) x
    union
    select os_private.check_values('os_notifications_kind_check')) y;
  -- Never rewrite a list that could not be read: that would drop every existing kind.
  if not exists (select os_private.check_values('os_notifications_kind_check')) then
    raise exception 'Could not read the existing notification kinds; nothing changed';
  end if;
  alter table public.os_notifications drop constraint if exists os_notifications_kind_check;
  execute format('alter table public.os_notifications add constraint os_notifications_kind_check check (kind = any (%L::text[]))', k);
  select array_agg(x) into e from (
    select unnest(array['manager_report']) x
    union
    select os_private.check_values('os_notifications_entity_type_check')) y;
  if not exists (select os_private.check_values('os_notifications_entity_type_check')) then
    raise exception 'Could not read the existing notification entity types; nothing changed';
  end if;
  alter table public.os_notifications drop constraint if exists os_notifications_entity_type_check;
  execute format('alter table public.os_notifications add constraint os_notifications_entity_type_check check (entity_type = any (%L::text[]))', e);
end $$;

-- p_today is for tests; the cron leaves it null (today in Jakarta). Returns how many reminders were created.
create or replace function public.os_manager_reminders_sweep(p_today date default null) returns int
language plpgsql security definer set search_path = '' as $$
declare
  today date := coalesce(p_today, (now() at time zone 'Asia/Jakarta')::date);
  m_start date := date_trunc('month', today)::date;
  m_end date := (date_trunc('month', today) + interval '1 month - 1 day')::date;
  prev date := (date_trunc('month', today) - interval '1 month')::date;
  wk text := to_char(today, 'IYYY-"W"IW');
  r record; n int := 0; c int;
  overdue int; soon int; open_month int; managers int; open_total int;
begin
  if not public.os_caller_is_privileged() then
    raise exception 'The reminder sweep runs from the scheduler' using errcode = '42501';
  end if;
  for r in select p.id from public.os_people p where p.org_role = 'manager' and p.status in ('active', 'onboarding') order by p.id loop
    select count(*) filter (where t.due_date < today and coalesce(t.review_state, '') <> 'submitted'),
           count(*) filter (where t.due_date between today and today + 7),
           count(*) filter (where t.due_date <= m_end)
      into overdue, soon, open_month
      from public.os_tasks t
     where t.owner_person_id = r.id and t.status not in ('Done', 'Cancelled') and coalesce(t.proposal_state, 'approved') = 'approved';
    -- Weekly, on Mondays.
    if extract(isodow from today) = 1 and overdue + soon > 0 then
      insert into public.os_notifications (person_id, kind, entity_type, entity_id, title, body, dedupe_key)
      values (r.id, 'task_reminder', 'manager_report', to_char(m_start, 'YYYY-MM'),
              'Open tasks this week: ' || overdue || ' overdue, ' || soon || ' due in 7 days',
              'Finish them, update the status or record a blocker in the OS. Your monthly performance report is compiled from what is recorded.',
              'mgrweek:' || r.id || ':' || wk)
      on conflict (dedupe_key) do nothing;
      get diagnostics c = row_count; n := n + c;
    end if;
    -- Month end: the last three days.
    if today >= m_end - 2 and open_month > 0 then
      insert into public.os_notifications (person_id, kind, entity_type, entity_id, title, body, dedupe_key)
      values (r.id, 'task_reminder', 'manager_report', to_char(m_start, 'YYYY-MM'),
              to_char(m_start, 'FMMonth') || ' closes on ' || to_char(m_end, 'FMDD FMMonth') || ': ' || open_month || ' open task(s)',
              open_month || ' task(s) due by the end of the month are still open, ' || overdue || ' of them overdue. Finish them, update the status or record a blocker before the monthly report is compiled.',
              'mgrmonth:' || r.id || ':' || to_char(m_start, 'YYYY-MM'))
      on conflict (dedupe_key) do nothing;
      get diagnostics c = row_count; n := n + c;
    end if;
  end loop;
  -- Founders: last month's report is ready for their assessment (sent once, from the 1st).
  select count(*), coalesce(sum(jsonb_array_length(x.open_tasks)), 0) into managers, open_total
    from public.os_manager_reports x where x.month = prev;
  if managers > 0 then
    for r in select p.id from public.os_people p where p.org_role = 'founder' and p.status = 'active' order by p.id loop
      insert into public.os_notifications (person_id, kind, entity_type, entity_id, title, body, dedupe_key)
      values (r.id, 'manager_report', 'manager_report', to_char(prev, 'YYYY-MM'),
              'Manager report for ' || to_char(prev, 'FMMonth YYYY') || ' is compiled',
              managers || ' managers, ' || open_total || ' task(s) still open at month end. Add your assessment and close the month.',
              'mgrreport:' || r.id || ':' || to_char(prev, 'YYYY-MM'))
      on conflict (dedupe_key) do nothing;
      get diagnostics c = row_count; n := n + c;
    end loop;
  end if;
  return n;
end $$;
revoke all on function public.os_manager_reminders_sweep(date) from public, anon, authenticated;
grant execute on function public.os_manager_reminders_sweep(date) to service_role;
