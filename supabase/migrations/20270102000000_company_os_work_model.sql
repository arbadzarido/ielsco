-- Company OS: one work model (14 Dec 2026).
--
-- Hierarchy: Company objective → Division objective (os_objectives.parent_objective_id) → Project → Workstream →
-- Task / deliverable → Report / evidence. One record per piece of work:
--   Task        = the unit of work (os_tasks, kind 'task').
--   Assignment  = a formal commitment; it IS a task row (kind 'assignment'), and links to other tasks, never copies them.
--   Report      = a progress record (kind 'report' for formal ones, os_period_reports for the monthly/weekly report),
--                 built from the tasks that already exist, so nobody types the same work twice.
--   Recurring responsibility = an approved template (os_responsibilities) that generates one task per period.
--
-- New on os_tasks (all optional, so every existing task keeps working):
--   work_category  recurring | project | strategic | urgent | development  (kept separate from priority)
--   origin         founder | manager | self | recurring | project | system  (set automatically when left empty)
--   effort         XS | S | M | L | XL
--   purpose, expected_outcome, objective_id, responsibility_id
--   proposal_state proposed | approved | rejected: a task an Associate creates is a proposal until their manager
--                  approves it (it can still be worked on; it only counts in workload once approved)
--   quality_rating 1–5, set by the reviewer or manager after approval (optional; quality evidence for the scorecard)
-- proposal_state and quality_rating have no column grant: only the RPCs below change them, with the checks in SQL.
--
-- Also: os_work_settings (category weights, effort multipliers, default capacity; founders edit), os_work_capacity
-- (monthly target per person; managers and founders), os_responsibilities, os_period_reports, os_plan_decisions.
-- Additive and re-runnable. Docs: docs/COMPANY-OS-WORK-MODEL.md. Tests: tests/db/company-os-work-model.pglite.mjs.

-- ── 1. Task fields ─────────────────────────────────────────────────────────────────────────────────────────────────

alter table public.os_tasks add column if not exists work_category    text;
alter table public.os_tasks add column if not exists origin           text;
alter table public.os_tasks add column if not exists effort           text;
alter table public.os_tasks add column if not exists purpose          text;
alter table public.os_tasks add column if not exists expected_outcome text;
alter table public.os_tasks add column if not exists objective_id     text references public.os_objectives (id) on delete set null;
alter table public.os_tasks add column if not exists responsibility_id bigint;
alter table public.os_tasks add column if not exists proposal_state   text not null default 'approved';
alter table public.os_tasks add column if not exists proposal_note    text;
alter table public.os_tasks add column if not exists quality_rating   int;
do $$ begin
  alter table public.os_tasks drop constraint if exists os_tasks_work_category_check;
  alter table public.os_tasks add constraint os_tasks_work_category_check check (work_category is null or work_category in ('recurring', 'project', 'strategic', 'urgent', 'development'));
  alter table public.os_tasks drop constraint if exists os_tasks_origin_check;
  alter table public.os_tasks add constraint os_tasks_origin_check check (origin is null or origin in ('founder', 'manager', 'self', 'recurring', 'project', 'system'));
  alter table public.os_tasks drop constraint if exists os_tasks_effort_check;
  alter table public.os_tasks add constraint os_tasks_effort_check check (effort is null or effort in ('XS', 'S', 'M', 'L', 'XL'));
  alter table public.os_tasks drop constraint if exists os_tasks_proposal_state_check;
  alter table public.os_tasks add constraint os_tasks_proposal_state_check check (proposal_state in ('proposed', 'approved', 'rejected'));
  alter table public.os_tasks drop constraint if exists os_tasks_quality_rating_check;
  alter table public.os_tasks add constraint os_tasks_quality_rating_check check (quality_rating is null or quality_rating between 1 and 5);
  alter table public.os_tasks drop constraint if exists os_tasks_text_lengths_check;
  alter table public.os_tasks add constraint os_tasks_text_lengths_check check (coalesce(length(purpose), 0) <= 2000 and coalesce(length(expected_outcome), 0) <= 2000 and coalesce(length(proposal_note), 0) <= 1000);
end $$;
create index if not exists os_tasks_objective_idx on public.os_tasks (objective_id) where objective_id is not null;
create index if not exists os_tasks_proposal_idx on public.os_tasks (division_id) where proposal_state = 'proposed';

grant insert (work_category, origin, effort, purpose, expected_outcome, objective_id, responsibility_id),
      update (work_category, effort, purpose, expected_outcome, objective_id) on public.os_tasks to authenticated;

-- Flow flag: the RPCs below set it so the guard lets their own column changes through.
create or replace function public.os_work_flow(p_on boolean) returns void language plpgsql volatile security definer set search_path = '' as $$
begin perform set_config('os.work_flow', case when p_on then '1' else '' end, true); end $$;
revoke all on function public.os_work_flow(boolean) from public, anon, authenticated;

-- Origin and proposal state on insert; protection of the RPC-only columns on update.
create or replace function public.os_tasks_work_model() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person(); lead boolean;
begin
  if public.os_caller_is_privileged() or current_setting('os.work_flow', true) = '1' then
    if tg_op = 'INSERT' and new.origin is null then new.origin := case when me is null then 'system' else new.origin end; end if;
    return new;
  end if;
  lead := me is not null and (exists (select 1 from public.os_people p where p.id = me and p.org_role = 'founder' and p.status = 'active')
                              or (new.division_id is not null and (public.os_manages_division(new.division_id) or public.os_workspace_lead(new.division_id))));
  if tg_op = 'INSERT' then
    if new.origin is null then
      new.origin := case when me is null then 'system'
                         when exists (select 1 from public.os_people p where p.id = me and p.org_role = 'founder') then 'founder'
                         when lead then 'manager'
                         when new.responsibility_id is not null then 'recurring'
                         when new.project_id is not null and new.owner_person_id is distinct from me then 'project'
                         else 'self' end;
    end if;
    if new.origin in ('founder', 'manager') and not lead and not exists (select 1 from public.os_people p where p.id = me and p.org_role = 'founder') then
      new.origin := 'self';   -- nobody can claim an origin they do not have
    end if;
    -- An Associate's own task is a proposal for their manager; managers and founders create approved work.
    -- Work that was already agreed elsewhere is not a proposal: an approved request, a subtask of existing work.
    new.proposal_state := case when lead or me is null or new.kind <> 'task' or new.origin in ('recurring', 'system')
                                    or new.request_id is not null or new.parent_task_id is not null then 'approved' else 'proposed' end;
    new.quality_rating := null;
    return new;
  end if;
  if new.proposal_state is distinct from old.proposal_state or new.proposal_note is distinct from old.proposal_note
     or new.quality_rating is distinct from old.quality_rating or new.origin is distinct from old.origin then
    raise exception 'Proposals and quality ratings change only through their actions' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.os_tasks_work_model() from public, anon, authenticated;
drop trigger if exists os_tasks_y_work_model on public.os_tasks;
create trigger os_tasks_y_work_model before insert or update on public.os_tasks for each row execute function public.os_tasks_work_model();

-- Manager (or founder) approves, rejects or returns a proposal. A rejected proposal is cancelled, never deleted.
create or replace function public.os_task_proposal_decide(p_task text, p_decision text, p_note text default null) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare t record; me text := public.os_current_person();
begin
  select id, division_id, proposal_state, owner_person_id, title into t from public.os_tasks where id = p_task;
  if t.id is null then raise exception 'Unknown task' using errcode = 'P0002'; end if;
  if not (public.os_is_founder() or (t.division_id is not null and (public.os_manages_division(t.division_id) or public.os_workspace_lead(t.division_id)))) then
    raise exception 'Only the division manager or a founder decides proposals' using errcode = '42501';
  end if;
  if p_decision not in ('approve', 'reject') then raise exception 'Choose approve or reject' using errcode = '22023'; end if;
  if p_decision = 'reject' and length(trim(coalesce(p_note, ''))) < 3 then raise exception 'Say why the proposal is not taken up' using errcode = '22023'; end if;
  perform public.os_work_flow(true);
  update public.os_tasks set proposal_state = case p_decision when 'approve' then 'approved' else 'rejected' end,
         proposal_note = nullif(trim(coalesce(p_note, '')), ''),
         status = case when p_decision = 'reject' then 'Cancelled' else status end, updated_at = now()
   where id = p_task;
  perform public.os_work_flow(false);
  insert into public.os_audit_log (actor_person_id, action, target_type, target_id, detail)
  values (me, 'task.proposal_' || p_decision, 'task', p_task, jsonb_build_object('note', p_note));
  begin
    perform public.os_notify(t.owner_person_id, 'task_assigned', 'task', p_task,
      case p_decision when 'approve' then 'Proposal approved: ' else 'Proposal not taken up: ' end || t.title, p_note, 'proposal:' || p_task || ':' || p_decision);
  exception when others then null; end;
  return case p_decision when 'approve' then 'approved' else 'rejected' end;
end $$;
revoke all on function public.os_task_proposal_decide(text, text, text) from public, anon;
grant execute on function public.os_task_proposal_decide(text, text, text) to authenticated;

-- Quality rating 1–5 after approval: the reviewer, a manager of the owner's division, or a founder. Never the owner.
create or replace function public.os_task_rate(p_task text, p_rating int) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t record; me text := public.os_current_person();
begin
  select id, division_id, owner_person_id, reviewer_person_id, review_state, status into t from public.os_tasks where id = p_task;
  if t.id is null then raise exception 'Unknown task' using errcode = 'P0002'; end if;
  if me is null or t.owner_person_id = me then raise exception 'You cannot rate your own work' using errcode = '42501'; end if;
  if not (public.os_is_founder() or t.reviewer_person_id = me or (t.division_id is not null and public.os_manages_division(t.division_id))) then
    raise exception 'Only the reviewer, the division manager or a founder rates work' using errcode = '42501';
  end if;
  if not (t.review_state = 'approved' or t.status = 'Done') then raise exception 'Rate work after it is approved or done' using errcode = '22023'; end if;
  if p_rating is not null and p_rating not between 1 and 5 then raise exception 'Rating is 1 to 5' using errcode = '22023'; end if;
  perform public.os_work_flow(true);
  update public.os_tasks set quality_rating = p_rating, updated_at = now() where id = p_task;
  perform public.os_work_flow(false);
end $$;
revoke all on function public.os_task_rate(text, int) from public, anon;
grant execute on function public.os_task_rate(text, int) to authenticated;

-- ── 2. Settings and capacity ───────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.os_work_settings (
  id                int primary key default 1 check (id = 1),
  weights           jsonb not null default '{"recurring": 1.0, "project": 1.5, "strategic": 2.0, "urgent": 1.5, "development": 0.75}',
  effort            jsonb not null default '{"XS": 0.5, "S": 1, "M": 2, "L": 3, "XL": 5}',
  default_target    numeric not null default 24 check (default_target > 0 and default_target <= 200),
  small_work_share  numeric not null default 0.2 check (small_work_share between 0 and 1),
  review_sla_hours  int not null default 48 check (review_sla_hours between 4 and 336),
  updated_by        text,
  updated_at        timestamptz not null default now(),
  check (jsonb_typeof(weights) = 'object' and jsonb_typeof(effort) = 'object')
);
insert into public.os_work_settings (id) values (1) on conflict (id) do nothing;
alter table public.os_work_settings enable row level security;
revoke all on public.os_work_settings from anon, authenticated;
grant select on public.os_work_settings to authenticated;
grant update (weights, effort, default_target, small_work_share, review_sla_hours) on public.os_work_settings to authenticated;
grant all on public.os_work_settings to service_role;
drop policy if exists os_work_settings_read on public.os_work_settings;
create policy os_work_settings_read on public.os_work_settings for select to authenticated using (public.os_is_staff() or public.os_is_founder());
drop policy if exists os_work_settings_write on public.os_work_settings;
create policy os_work_settings_write on public.os_work_settings for update to authenticated using (public.os_is_founder()) with check (public.os_is_founder());

create table if not exists public.os_work_capacity (
  person_id       text not null references public.os_people (id) on delete cascade,
  month           date not null check (extract(day from month) = 1),
  target_points   numeric not null check (target_points > 0 and target_points <= 200),
  hours_per_week  numeric check (hours_per_week is null or hours_per_week between 0 and 80),
  note            text check (note is null or length(note) <= 500),
  set_by          text default public.os_current_person(),
  updated_at      timestamptz not null default now(),
  primary key (person_id, month)
);
alter table public.os_work_capacity enable row level security;
revoke all on public.os_work_capacity from anon, authenticated;
grant select, delete on public.os_work_capacity to authenticated;
grant insert (person_id, month, target_points, hours_per_week, note), update (target_points, hours_per_week, note) on public.os_work_capacity to authenticated;
grant all on public.os_work_capacity to service_role;
drop policy if exists os_work_capacity_read on public.os_work_capacity;
create policy os_work_capacity_read on public.os_work_capacity for select to authenticated using (public.os_can_view_person_private(person_id));
drop policy if exists os_work_capacity_write on public.os_work_capacity;
create policy os_work_capacity_write on public.os_work_capacity for all to authenticated
  using (public.os_is_founder() or public.os_manages_person(person_id)) with check (public.os_is_founder() or public.os_manages_person(person_id));

-- ── 3. Recurring responsibilities ──────────────────────────────────────────────────────────────────────────────────

create table if not exists public.os_responsibilities (
  id               bigint generated always as identity primary key,
  division_id      text not null references public.os_divisions (id),
  title            text not null check (length(trim(title)) between 3 and 200),
  purpose          text check (purpose is null or length(purpose) <= 1000),
  expected_outcome text check (expected_outcome is null or length(expected_outcome) <= 1000),
  cadence          text not null default 'weekly' check (cadence in ('weekly', 'monthly')),
  effort           text not null default 'S' check (effort in ('XS', 'S', 'M', 'L', 'XL')),
  owner_person_id  text references public.os_people (id) on delete set null,
  status           text not null default 'proposed' check (status in ('proposed', 'approved', 'retired')),
  approved_by      text references public.os_people (id),
  approved_at      timestamptz,
  created_by       text default public.os_current_person(),
  created_at       timestamptz not null default now()
);
do $$ begin
  alter table public.os_tasks add constraint os_tasks_responsibility_fk foreign key (responsibility_id) references public.os_responsibilities (id) on delete set null;
exception when duplicate_object then null; end $$;
create unique index if not exists os_tasks_responsibility_period on public.os_tasks (responsibility_id, due_date) where responsibility_id is not null;

alter table public.os_responsibilities enable row level security;
revoke all on public.os_responsibilities from anon, authenticated;
grant select on public.os_responsibilities to authenticated;
grant insert (division_id, title, purpose, expected_outcome, cadence, effort, owner_person_id),
      update (title, purpose, expected_outcome, cadence, effort, owner_person_id) on public.os_responsibilities to authenticated;
grant all on public.os_responsibilities to service_role;
drop policy if exists os_responsibilities_read on public.os_responsibilities;
create policy os_responsibilities_read on public.os_responsibilities for select to authenticated
  using (public.os_is_founder() or public.os_in_division(division_id));
drop policy if exists os_responsibilities_write on public.os_responsibilities;
create policy os_responsibilities_write on public.os_responsibilities for all to authenticated
  using (public.os_is_founder() or public.os_manages_division(division_id))
  with check (public.os_is_founder() or public.os_manages_division(division_id));

-- Approve (or retire) a template: founders, or the division manager. Approval is what lets it generate tasks.
create or replace function public.os_responsibility_set_status(p_id bigint, p_status text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare d text;
begin
  select division_id into d from public.os_responsibilities where id = p_id;
  if d is null then raise exception 'Unknown responsibility' using errcode = 'P0002'; end if;
  if not (public.os_is_founder() or public.os_manages_division(d)) then raise exception 'Only the division manager or a founder' using errcode = '42501'; end if;
  if p_status not in ('approved', 'retired') then raise exception 'Choose approved or retired' using errcode = '22023'; end if;
  update public.os_responsibilities set status = p_status,
         approved_by = case when p_status = 'approved' then public.os_current_person() else approved_by end,
         approved_at = case when p_status = 'approved' then now() else approved_at end
   where id = p_id;
end $$;
revoke all on function public.os_responsibility_set_status(bigint, text) from public, anon;
grant execute on function public.os_responsibility_set_status(bigint, text) to authenticated;

-- One task per approved responsibility per period; running it twice for the same period does nothing.
create or replace function public.os_responsibility_generate(p_id bigint, p_period_end date) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare r record; nid text;
begin
  select * into r from public.os_responsibilities where id = p_id;
  if r.id is null then raise exception 'Unknown responsibility' using errcode = 'P0002'; end if;
  if not (public.os_is_founder() or public.os_manages_division(r.division_id)) then raise exception 'Only the division manager or a founder' using errcode = '42501'; end if;
  if r.status <> 'approved' then raise exception 'Approve the responsibility before generating work from it' using errcode = '22023'; end if;
  select id into nid from public.os_tasks where responsibility_id = p_id and due_date = p_period_end;
  if nid is not null then return nid; end if;
  perform public.os_work_flow(true);
  insert into public.os_tasks (company_code, division_id, title, purpose, expected_outcome, owner_person_id, status, priority, due_date,
                               work_category, effort, origin, responsibility_id, proposal_state, created_by)
  values ('HQ', r.division_id, r.title || ' · ' || to_char(p_period_end, 'DD Mon'), r.purpose, r.expected_outcome, r.owner_person_id,
          'Ready', 'P3 Normal', p_period_end, 'recurring', r.effort, 'recurring', r.id, 'approved', public.os_current_person())
  returning id into nid;
  perform public.os_work_flow(false);
  return nid;
end $$;
revoke all on function public.os_responsibility_generate(bigint, date) from public, anon;
grant execute on function public.os_responsibility_generate(bigint, date) to authenticated;

-- ── 4. Period reports (built from recorded activity; the person adds context) ──────────────────────────────────────

create table if not exists public.os_period_reports (
  id               bigint generated always as identity primary key,
  person_id        text not null references public.os_people (id) on delete cascade,
  period_key       text not null check (period_key ~ '^[0-9]{4}-([0-9]{2}|W[0-9]{2})$'),
  period_start     date not null,
  period_end       date not null,
  activity         jsonb not null default '{}'::jsonb,       -- snapshot of the automatic summary when submitted
  accomplishments  text check (accomplishments is null or length(accomplishments) <= 4000),
  outstanding      text check (outstanding is null or length(outstanding) <= 4000),
  blockers         text check (blockers is null or length(blockers) <= 4000),
  next_priorities  text check (next_priorities is null or length(next_priorities) <= 4000),
  support_needed   text check (support_needed is null or length(support_needed) <= 4000),
  status           text not null default 'draft' check (status in ('draft', 'submitted', 'acknowledged')),
  submitted_at     timestamptz,
  acknowledged_by  text references public.os_people (id),
  acknowledged_at  timestamptz,
  manager_comment  text check (manager_comment is null or length(manager_comment) <= 2000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (person_id, period_key),
  check (period_end >= period_start)
);
alter table public.os_period_reports enable row level security;
revoke all on public.os_period_reports from anon, authenticated;
grant select on public.os_period_reports to authenticated;
grant insert (person_id, period_key, period_start, period_end, activity, accomplishments, outstanding, blockers, next_priorities, support_needed),
      update (activity, accomplishments, outstanding, blockers, next_priorities, support_needed, status, manager_comment) on public.os_period_reports to authenticated;
grant all on public.os_period_reports to service_role;
drop policy if exists os_period_reports_read on public.os_period_reports;
create policy os_period_reports_read on public.os_period_reports for select to authenticated using (public.os_can_view_person_private(person_id));
drop policy if exists os_period_reports_insert on public.os_period_reports;
create policy os_period_reports_insert on public.os_period_reports for insert to authenticated with check (person_id = public.os_current_person());
drop policy if exists os_period_reports_update on public.os_period_reports;
create policy os_period_reports_update on public.os_period_reports for update to authenticated
  using (public.os_can_view_person_private(person_id)) with check (public.os_can_view_person_private(person_id));

create or replace function public.os_period_reports_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person(); is_self boolean;
begin
  new.updated_at := now();
  if public.os_caller_is_privileged() then return new; end if;
  is_self := old.person_id = me;
  if not is_self and (new.accomplishments, new.outstanding, new.blockers, new.next_priorities, new.support_needed, new.activity)
       is distinct from (old.accomplishments, old.outstanding, old.blockers, old.next_priorities, old.support_needed, old.activity) then
    raise exception 'Only the person writes their report' using errcode = '42501';
  end if;
  if is_self and new.manager_comment is distinct from old.manager_comment then
    raise exception 'The manager writes the comment' using errcode = '42501';
  end if;
  if new.status <> old.status then
    if new.status = 'submitted' and not is_self then raise exception 'Only the person submits their report' using errcode = '42501'; end if;
    if new.status = 'acknowledged' and (is_self or old.status <> 'submitted') then raise exception 'The manager acknowledges a submitted report' using errcode = '42501'; end if;
    if new.status = 'draft' and not is_self then raise exception 'Only the person reopens their report' using errcode = '42501'; end if;
    if new.status = 'submitted' then new.submitted_at := now(); end if;
    if new.status = 'acknowledged' then new.acknowledged_by := me; new.acknowledged_at := now(); end if;
  end if;
  return new;
end $$;
revoke all on function public.os_period_reports_guard() from public, anon, authenticated;
drop trigger if exists os_period_reports_guard on public.os_period_reports;
create trigger os_period_reports_guard before update on public.os_period_reports for each row execute function public.os_period_reports_guard();

-- ── 5. Planning decisions (suggestions are computed on the page; only the manager's decision is stored) ────────────

create table if not exists public.os_plan_decisions (
  division_id     text not null references public.os_divisions (id),
  suggestion_key  text not null check (length(suggestion_key) between 3 and 200),
  state           text not null check (state in ('accepted', 'rejected', 'deferred')),
  note            text check (note is null or length(note) <= 1000),
  task_id         text references public.os_tasks (id) on delete set null,
  defer_until     date,
  decided_by      text default public.os_current_person(),
  decided_at      timestamptz not null default now(),
  primary key (division_id, suggestion_key)
);
alter table public.os_plan_decisions enable row level security;
revoke all on public.os_plan_decisions from anon, authenticated;
grant select, delete on public.os_plan_decisions to authenticated;
grant insert (division_id, suggestion_key, state, note, task_id, defer_until), update (state, note, task_id, defer_until) on public.os_plan_decisions to authenticated;
grant all on public.os_plan_decisions to service_role;
drop policy if exists os_plan_decisions_rw on public.os_plan_decisions;
create policy os_plan_decisions_rw on public.os_plan_decisions for all to authenticated
  using (public.os_is_founder() or public.os_manages_division(division_id))
  with check (public.os_is_founder() or public.os_manages_division(division_id));

-- ── 6. Board view: the work-model fields, revision count and the review wait, for every assignment and report ──────

create or replace view public.os_assignment_board with (security_invoker = true) as
select t.id, t.title, t.kind, t.assignment_key, t.template_key, t.status, t.priority, t.due_date, t.owner_person_id, t.reviewer_person_id,
       t.division_id, t.department, t.project_id, t.company_code, t.review_state, t.review_step, t.review_chain, t.started_at, t.submitted_at,
       t.approved_at, t.completed_at, t.submission_required, t.review_required,
       coalesce(t.review_chain[t.review_step + 1], case when t.review_step = 0 then t.reviewer_person_id end) as current_reviewer,
       ls.round as last_round, ls.status as last_submission_status, ls.submitted_at as last_submitted_at,
       (select i.url from public.os_task_submission_items i where i.submission_id = ls.id and i.url is not null order by i.id limit 1) as last_link,
       t.work_category, t.effort, t.origin, t.created_at, t.blocker, t.quality_rating,
       greatest(coalesce(ls.round, 0) - 1, 0) as revision_rounds
from public.os_tasks t
left join lateral (select s.id, s.round, s.status, s.submitted_at from public.os_task_submissions s where s.task_id = t.id order by s.round desc limit 1) ls on true
where t.kind in ('assignment', 'report');
grant select on public.os_assignment_board to authenticated;
