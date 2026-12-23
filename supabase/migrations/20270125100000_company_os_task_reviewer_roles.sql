-- Company OS: only founders and managers review tasks. Additive and re-runnable.
--
-- Before this, a task's Reviewer could be anyone on staff: the Reviewer dropdown listed every active person, and the
-- database only refused guests (and, for review requests, apprentices). Associates could be set as reviewers, be
-- suggested as "Owns this task" or "Your manager", and be picked as "Someone else" when asking for or escalating a review.
--
-- Who may review (os_can_review_tasks), one rule used by every path:
--   active or onboarding, and
--   a founder, a manager (org_role 'manager'), or a team member flagged as manager of a division (os_person_divisions.is_manager).
--   Never associates without a manager flag, apprentices (even if flagged) or guests.
-- This is the same "manager" level the review engine already uses (os_private.qc_level).
--
-- Enforced in the database, not only in the dropdown:
--   1. os_tasks_reviewer_rule (trigger): refuses setting reviewer_person_id, a review_chain step or qc_reviewers to
--      someone who may not review. Only values being added are checked, so editing an old task for another reason
--      keeps working and nothing in history is rewritten.
--   2. os_private.qc_candidates: suggestions only list people who may review.
--   3. os_private.qc_pick_reviewers: requests, submissions, escalations and the next step of a review chain refuse
--      anyone else, with a clear message.
--   4. os_qc_decide_apply: someone listed on an open request who may no longer review (for example a manager moved back
--      to associate) can't decide it any more. Founders still can, so no request gets stuck.
--
-- Existing tasks: os_task_reviewer_issues lists open tasks whose reviewer, chain step or open request names someone who
-- may not review. The one-time correction below moves such a reviewer on an open task that is not waiting for review to
-- the task division's manager (or clears it when there is none) and keeps a row per change in
-- os_task_reviewer_corrections, with the task's change log entry. Open review requests are left as they are (founders
-- can decide or escalate them) so nobody's pending review disappears. Closed tasks are never touched.

-- ── 1. The rule ─────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.os_can_review_tasks(p_person text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select p.status in ('active', 'onboarding')
           and (p.org_role in ('founder', 'manager')
                or (p.org_role = 'member' and exists (select 1 from public.os_person_divisions d where d.person_id = p.id and d.is_manager)))
      from public.os_people p where p.id = p_person), false)
$$;
revoke all on function public.os_can_review_tasks(text) from public, anon;
grant execute on function public.os_can_review_tasks(text) to authenticated, service_role;

-- What to say when someone can't review: "Ayu is an apprentice".
create or replace function os_private.reviewer_refusal(p_person text) returns text
language sql stable security definer set search_path = '' as $$
  select 'Only founders and managers can review tasks: ' || coalesce(
    (select coalesce(p.short_name, p.full_name) || case
              when p.status not in ('active', 'onboarding') then ' is no longer active'
              when p.org_role = 'apprentice' then ' is an apprentice'
              when p.org_role = 'guest' then ' is a guest'
              else ' is an associate' end
       from public.os_people p where p.id = p_person),
    'that person is not in the Company OS') || '. Choose a founder or a manager.'
$$;

-- ── 2. The task itself ──────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.os_tasks_reviewer_rule() returns trigger
language plpgsql security definer set search_path = '' as $$
declare x text;
begin
  if new.reviewer_person_id is not null
     and (tg_op = 'INSERT' or new.reviewer_person_id is distinct from old.reviewer_person_id)
     and not public.os_can_review_tasks(new.reviewer_person_id) then
    raise exception '%', os_private.reviewer_refusal(new.reviewer_person_id) using errcode = '23514';
  end if;
  for x in select v from unnest(coalesce(new.review_chain, '{}') || coalesce(new.qc_reviewers, '{}')) v loop
    continue when x is null;
    continue when tg_op = 'UPDATE' and (x = any (coalesce(old.review_chain, '{}')) or x = any (coalesce(old.qc_reviewers, '{}')));
    if not public.os_can_review_tasks(x) then
      raise exception '%', os_private.reviewer_refusal(x) using errcode = '23514';
    end if;
  end loop;
  return new;
end $$;
drop trigger if exists os_tasks_a1_reviewer on public.os_tasks;
create trigger os_tasks_a1_reviewer before insert or update of reviewer_person_id, review_chain, qc_reviewers on public.os_tasks
  for each row execute function public.os_tasks_reviewer_rule();

-- ── 3. Review requests: suggestions and picks ───────────────────────────────────────────────────────────────────────
-- Same as 20270106100000 except the eligibility join: os_can_review_tasks instead of "not a guest or apprentice".
create or replace function os_private.qc_candidates(t public.os_tasks, p_me text)
returns table (person_id text, reason text, rk int, suggested boolean) language plpgsql stable security definer set search_path = '' as $$
declare lvl text := os_private.qc_level(p_me);
begin
  return query
  with c as (
    select t.review_chain[t.review_step + 1] as pid, 'Next in this task''s review chain' as reason, 1 as rk where cardinality(t.review_chain) > t.review_step
    union all select t.reviewer_person_id, 'Reviewer set on this task', case when cardinality(t.review_chain) > t.review_step then 5 else 1 end where t.reviewer_person_id is not null
    union all select a.manager_person_id, 'Your supervisor (apprenticeship)', 2 from public.os_apprenticeships a
               where a.person_id = p_me and a.status in ('accepted', 'active', 'in_review') and a.manager_person_id is not null
    union all select pr.manager_person_id, 'Your manager', 3 from public.os_person_profiles pr where pr.person_id = p_me and pr.manager_person_id is not null
    union all select d.person_id, 'Manages ' || coalesce(dv.name, d.division_id), 4 from public.os_person_divisions d
               join public.os_people p on p.id = d.person_id left join public.os_divisions dv on dv.id = d.division_id
               where t.division_id is not null and d.division_id = t.division_id and d.is_manager and p.org_role in ('manager', 'founder')
    union all select t.owner_person_id, 'Owns this task', 5 where t.owner_person_id is not null
    union all select p.id, 'Founder', 9 from public.os_people p where p.org_role = 'founder' and p.status = 'active'
  ), ok as (
    select distinct on (c.pid) c.pid, c.reason, c.rk from c
     where c.pid <> p_me and public.os_can_review_tasks(c.pid) and not public.os_task_is_worker(t.id, c.pid)
     order by c.pid, c.rk
  ), pick as (
    select case
      when exists (select 1 from ok where ok.rk = 1) then 1
      when lvl in ('founder', 'manager') then 9
      when exists (select 1 from ok where ok.rk between 2 and 5) then (select min(ok.rk) from ok where ok.rk between 2 and 5)
      else 9 end as r
  )
  select ok.pid, ok.reason, ok.rk, ok.rk = (select r from pick) from ok order by ok.rk, ok.pid;
end $$;

create or replace function os_private.qc_pick_reviewers(t public.os_tasks, p_requester text, p_people text[])
returns text[] language plpgsql stable security definer set search_path = '' as $$
declare out text[] := '{}'; x text;
begin
  if p_people is null or cardinality(p_people) = 0 then
    out := array(select c.person_id from os_private.qc_candidates(t, p_requester) c where c.suggested order by c.person_id);
  else
    foreach x in array p_people loop
      if x = 'founders' then
        out := out || array(select p.id from public.os_people p where p.org_role = 'founder' and p.status = 'active' and p.id <> p_requester order by p.id);
      elsif nullif(trim(x), '') is not null then out := out || trim(x);
      end if;
    end loop;
  end if;
  out := array(select v from unnest(out) with ordinality u(v, o) group by v order by min(o));
  if cardinality(out) = 0 then raise exception 'Choose who should review this' using errcode = '22023'; end if;
  if cardinality(out) > 6 then raise exception 'Ask at most six people' using errcode = '22023'; end if;
  foreach x in array out loop
    if x = p_requester or public.os_task_is_worker(t.id, x) then
      raise exception 'Nobody reviews their own work: choose someone who is not working on this task' using errcode = '42501';
    end if;
    if not exists (select 1 from public.os_people p where p.id = x) then
      raise exception 'Unknown reviewer' using errcode = '22023';
    end if;
    if not public.os_can_review_tasks(x) then
      raise exception '%', os_private.reviewer_refusal(x) using errcode = '42501';
    end if;
    if t.sensitivity <> 'Internal' and not (
         exists (select 1 from public.os_people p where p.id = x and p.org_role = 'founder')
         or x is not distinct from t.reviewer_person_id or coalesce(x = any (t.review_chain), false)   -- never null: a null would skip the refusal
         or exists (select 1 from public.os_person_divisions d where d.person_id = x and d.division_id = t.division_id and d.is_manager)) then
      raise exception 'This task is %: choose a founder, its reviewer or a manager of its division', lower(t.sensitivity) using errcode = '42501';
    end if;
  end loop;
  return out;
end $$;

-- ── 4. Deciding: a listed reviewer must still be allowed to review ─────────────────────────────────────────────────
-- os_qc_decide_apply is long; only one line changes, so it is patched in place and the patch is checked.
do $$
declare def text; patched text;
begin
  def := pg_get_functiondef('public.os_qc_decide_apply(text, text, text, text[], boolean, text, jsonb)'::regprocedure);
  if position('public.os_can_review_tasks(me)' in def) > 0 then return; end if;   -- already applied
  patched := replace(def, 'is_rev := me = any (s.reviewers);', 'is_rev := me = any (s.reviewers) and public.os_can_review_tasks(me);');
  if patched = def then raise exception 'os_qc_decide_apply changed: update the reviewer check by hand'; end if;
  execute patched;
end $$;

-- ── 5. Existing tasks ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace view public.os_task_reviewer_issues with (security_invoker = true) as
select t.id as task_id, t.title, t.status, t.review_state, t.division_id, i.field, i.person_id,
       p.org_role, p.status as person_status
  from public.os_tasks t
  cross join lateral (
    select 'reviewer_person_id'::text as field, t.reviewer_person_id as person_id where t.reviewer_person_id is not null
    union all select 'review_chain', x from unnest(t.review_chain) x
    union all select 'qc_reviewers', x from unnest(t.qc_reviewers) x
  ) i
  left join public.os_people p on p.id = i.person_id
 where t.status not in ('Done', 'Cancelled') and not public.os_can_review_tasks(i.person_id);
grant select on public.os_task_reviewer_issues to authenticated;

create table if not exists public.os_task_reviewer_corrections (
  id bigint generated always as identity primary key,
  task_id text not null references public.os_tasks (id) on delete cascade,
  field text not null check (field in ('reviewer_person_id')),
  old_person_id text references public.os_people (id) on delete set null,
  new_person_id text references public.os_people (id) on delete set null,
  reason text not null,
  corrected_at timestamptz not null default now()
);
alter table public.os_task_reviewer_corrections enable row level security;
drop policy if exists os_task_reviewer_corrections_read on public.os_task_reviewer_corrections;
create policy os_task_reviewer_corrections_read on public.os_task_reviewer_corrections for select to authenticated
  using (exists (select 1 from public.os_tasks t where t.id = task_id
                   and public.os_task_row_visible(t.id, t.project_id, t.company_code, t.division_id, t.sensitivity, t.owner_person_id, t.reviewer_person_id)));
revoke insert, update, delete on public.os_task_reviewer_corrections from anon, authenticated;
grant select on public.os_task_reviewer_corrections to authenticated;

-- One-time correction of open tasks that are not waiting for review. The new reviewer is the task division's manager
-- (if they may review and are not doing the task), otherwise none: the reviewer is picked when the review is asked for.
do $$
declare r record; nxt text;
begin
  for r in select t.id, t.division_id, t.reviewer_person_id from public.os_tasks t
            where t.status not in ('Done', 'Cancelled') and coalesce(t.review_state, 'none') <> 'submitted'
              and t.reviewer_person_id is not null and not public.os_can_review_tasks(t.reviewer_person_id)
            for update loop
    select d.person_id into nxt from public.os_person_divisions d
     where r.division_id is not null and d.division_id = r.division_id and d.is_manager
       and public.os_can_review_tasks(d.person_id) and not public.os_task_is_worker(r.id, d.person_id)
     order by d.person_id limit 1;
    update public.os_tasks set reviewer_person_id = nxt where id = r.id;
    insert into public.os_task_reviewer_corrections (task_id, field, old_person_id, new_person_id, reason)
    values (r.id, 'reviewer_person_id', r.reviewer_person_id, nxt,
            'Reviewer was not a founder or manager; ' || case when nxt is null then 'cleared' else 'moved to the division manager' end || ' (20270125100000)');
    nxt := null;
  end loop;
end $$;
