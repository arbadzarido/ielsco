-- Company OS: outside guests on one project, and Seoul Mission 2027 (the Korea founders' project). Idempotent.
--
-- Founder request (27 Dec 2026): the Seoul trip is a founders' project in the OS. Two people from outside IELSco
-- (Fitria, project manager; Philein, marketing manager) will be invited later and must see that project only: no other
-- projects, finance, people records or participant data.
--
-- What already held before this migration (and still does):
--   * A guest (org_role 'guest') is not staff. os_can_view / os_can_edit answer true for a guest only through an
--     explicit, live grant on that record. With a project grant they read the project, its tasks, members, events,
--     decisions and campaigns tied to it, and (edit grant) add and edit its tasks. Every other module returns nothing.
--
-- What this migration adds, for guests only:
--   1. os_project_members.title: a person's role on the project ("Project Officer"), shown on the project page.
--   2. os_is_guest(), os_person_on_project(): helpers.
--   3. Names: a guest reads the os_people rows of the people on the projects they hold a live grant on (owner, members,
--      other guests of that project). Nobody else. Profiles, employment, divisions and the directory stay staff only.
--   4. Comments: a guest can comment on what they can see (which, for a guest, is only what a grant opens).
--   5. Tasks: a guest can own or be assigned a task of a project they hold a grant on. When a guest writes a task, it
--      stays in a project they hold an edit grant on, takes that project's company, division and sensitivity, and its
--      owner and assignees must be people on that project.
--   6. A guest cannot change who is on a project, or a project's company, division, sensitivity, owner or Drive folder.
--   7. Founder functions to add a guest to a project (person, company, membership with a title, a grant with an end
--      date) and to end it, and os_my_guest_projects() for the guest's home page.
--   8. Seoul Mission 2027, the Korea project (Confidential, IELSco, no division: founders and its members only), owner Arba as
--      Project Officer, Farrel as Business Manager. Fitria and Philein are not added: they are invited later.

-- ── 1. Project role title ──────────────────────────────────────────────────────────────────────────────────────────
alter table public.os_project_members add column if not exists title text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'os_project_members_title_check') then
    alter table public.os_project_members add constraint os_project_members_title_check
      check (title is null or length(trim(title)) between 2 and 80);
  end if;
end $$;

-- ── 2. Helpers ─────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.os_is_guest() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.os_people p where p.id = public.os_current_person() and p.org_role = 'guest')
$$;
revoke all on function public.os_is_guest() from public, anon;
grant execute on function public.os_is_guest() to authenticated, service_role;

-- A person holds a live grant on a project (any person, not only the caller; used by the guest rules below).
create or replace function public.os_person_has_project_grant(p_person text, p_project text, p_level text default 'view') returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.os_grants g
                 where g.person_id = p_person and g.resource_type = 'project' and g.resource_id = p_project
                   and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())
                   and (p_level = 'view' or g.level = 'edit'))
$$;
revoke all on function public.os_person_has_project_grant(text, text, text) from public, anon;
grant execute on function public.os_person_has_project_grant(text, text, text) to service_role;

-- A person is on a project: its owner, a member, or someone holding a live grant on it.
create or replace function public.os_person_on_project(p_person text, p_project text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_person is not null and p_project is not null and (
       exists (select 1 from public.os_projects p where p.id = p_project and p.owner_person_id = p_person)
    or exists (select 1 from public.os_project_members m where m.project_id = p_project and m.person_id = p_person)
    or public.os_person_has_project_grant(p_person, p_project))
$$;
revoke all on function public.os_person_on_project(text, text) from public, anon;
grant execute on function public.os_person_on_project(text, text) to service_role;

-- ── 3. Names on the guest's projects ───────────────────────────────────────────────────────────────────────────────
create or replace function public.os_guest_sees_person(p_person text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.os_grants g
    join public.os_people me on me.id = g.person_id
    where g.person_id = public.os_current_person() and me.org_role = 'guest'
      and g.resource_type = 'project' and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())
      and public.os_person_on_project(p_person, g.resource_id))
$$;
revoke all on function public.os_guest_sees_person(text) from public, anon;
grant execute on function public.os_guest_sees_person(text) to authenticated, service_role;

drop policy if exists os_people_guest_read on public.os_people;
create policy os_people_guest_read on public.os_people for select to authenticated
  using ((select public.os_is_guest()) and public.os_guest_sees_person(id));

-- ── 4. Comments ────────────────────────────────────────────────────────────────────────────────────────────────────
drop policy if exists os_comments_insert on public.os_comments;
create policy os_comments_insert on public.os_comments for insert to authenticated
  with check (((select public.os_is_staff()) or (select public.os_is_guest())) and public.os_can_view_entity(entity_type, entity_id));

-- ── 5. Tasks ───────────────────────────────────────────────────────────────────────────────────────────────────────
-- Assignees: staff as before; a guest only on a task of a project they hold a live grant on.
drop policy if exists os_task_assignees_write on public.os_task_assignees;
create policy os_task_assignees_write on public.os_task_assignees for all to authenticated
  using (public.os_can_edit_task(task_id))
  with check (public.os_can_edit_task(task_id) and exists (
    select 1 from public.os_people p where p.id = os_task_assignees.person_id
      and (p.org_role <> 'guest' or exists (select 1 from public.os_tasks t where t.id = os_task_assignees.task_id
                                             and t.project_id is not null and public.os_person_has_project_grant(p.id, t.project_id)))));

-- What a guest writes stays inside the project they were given.
create or replace function public.os_tasks_guest_rule() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person(); p record;
begin
  if me is null or not public.os_is_guest() then return new; end if;
  if new.project_id is null or not public.os_person_has_project_grant(me, new.project_id, 'edit') then
    raise exception 'Guests can only work on tasks of their own project' using errcode = '42501';
  end if;
  select company_code, division_id, sensitivity into p from public.os_projects where id = new.project_id;
  new.company_code := p.company_code;
  new.division_id := p.division_id;
  new.sensitivity := case when new.sensitivity = 'Restricted' then 'Restricted' else p.sensitivity end;
  if new.owner_person_id is not null and (tg_op = 'INSERT' or new.owner_person_id is distinct from old.owner_person_id)
     and not public.os_person_on_project(new.owner_person_id, new.project_id) then
    raise exception 'The owner must be someone on this project' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.os_tasks_guest_rule() from public, anon, authenticated;
drop trigger if exists os_tasks_a2_guest on public.os_tasks;
create trigger os_tasks_a2_guest before insert or update on public.os_tasks
  for each row execute function public.os_tasks_guest_rule();

create or replace function public.os_task_assignees_guest_rule() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pid text;
begin
  if not public.os_is_guest() then return new; end if;
  select project_id into pid from public.os_tasks where id = new.task_id;
  if pid is null or not public.os_person_on_project(new.person_id, pid) then
    raise exception 'Assignees must be people on this project' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.os_task_assignees_guest_rule() from public, anon, authenticated;
drop trigger if exists os_task_assignees_guest on public.os_task_assignees;
create trigger os_task_assignees_guest before insert or update on public.os_task_assignees
  for each row execute function public.os_task_assignees_guest_rule();

-- A guest's own tasks and events (owner, assignee, reviewer, creator, attendee) stay visible only while they hold a
-- live grant on the project, so access really ends when the grant expires. Everyone else: unchanged (20270106100000,
-- 20261109000000).
create or replace function public.os_task_row_visible(p_id text, p_project text, p_company text, p_division text, p_sensitivity text, p_owner text, p_reviewer text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.os_can_view(p_company, p_division, p_sensitivity, 'project', coalesce(p_project, ''))
      or (public.os_current_person() is not null
          and (not public.os_is_guest() or (p_project is not null and public.os_has_grant('project', p_project)))
          and (p_owner = public.os_current_person() or p_reviewer = public.os_current_person()
               or exists (select 1 from public.os_task_assignees a where a.task_id = p_id and a.person_id = public.os_current_person())
               or exists (select 1 from public.os_task_submissions s where s.task_id = p_id and public.os_current_person() = any (s.reviewers))))
      or (p_project is not null and p_sensitivity <> 'Restricted' and public.os_is_staff() and public.os_is_project_member(p_project))
$$;

create or replace function public.os_event_row_visible(p_id text, p_company text, p_division text, p_sensitivity text, p_project text, p_created_by text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.os_can_view(p_company, p_division, p_sensitivity, 'project', coalesce(p_project, ''))
      or (public.os_current_person() is not null
          and (not public.os_is_guest() or (p_project is not null and public.os_has_grant('project', p_project)))
          and (p_created_by = public.os_current_person()
               or exists (select 1 from public.os_event_attendees a where a.event_id = p_id and a.person_id = public.os_current_person())))
      or (p_project is not null and p_sensitivity <> 'Restricted' and public.os_is_staff() and public.os_is_project_member(p_project))
$$;

-- ── 6. Project membership and settings stay with staff ─────────────────────────────────────────────────────────────
drop policy if exists os_project_members_write on public.os_project_members;
create policy os_project_members_write on public.os_project_members for all to authenticated
  using ((select public.os_is_staff()) and public.os_can_edit_project(project_id))
  with check ((select public.os_is_staff()) and public.os_can_edit_project(project_id));

create or replace function public.os_projects_guest_rule() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.os_is_guest() and (new.company_code, new.division_id, new.sensitivity, new.owner_person_id, new.drive_folder_id)
       is distinct from (old.company_code, old.division_id, old.sensitivity, old.owner_person_id, old.drive_folder_id) then
    raise exception 'Only IELSco staff can change a project''s company, division, sensitivity, owner or Drive folder' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.os_projects_guest_rule() from public, anon, authenticated;
drop trigger if exists os_projects_guest on public.os_projects;
create trigger os_projects_guest before update on public.os_projects
  for each row execute function public.os_projects_guest_rule();

-- ── 7. Founder functions ───────────────────────────────────────────────────────────────────────────────────────────
-- Adds an outside person to one project: their registry row (guest, active, matched to their Google account on first
-- sign-in), the project's company (sign-in needs one; a guest gets nothing from it), project membership with a title,
-- and a grant that ends on p_until. Re-running for the same email reuses the person and replaces the grant.
create or replace function public.os_project_guest_add(p_project text, p_full_name text, p_google_email text, p_title text,
                                                       p_level text default 'edit', p_until date default null)
returns text language plpgsql security definer set search_path = '' as $$
declare v_email text := lower(trim(p_google_email)); v_person text; v_company text; v_role text; v_until timestamptz;
begin
  if not public.os_is_founder() then raise exception 'Only founders can add guests to a project' using errcode = '42501'; end if;
  select company_code into v_company from public.os_projects where id = p_project;
  if v_company is null then raise exception 'Unknown project' using errcode = '23503'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter the Google account email' using errcode = '22023'; end if;
  if p_level not in ('view', 'edit') then raise exception 'Level is view or edit' using errcode = '22023'; end if;
  if coalesce(length(trim(p_full_name)), 0) < 2 then raise exception 'Enter their name' using errcode = '22023'; end if;
  v_until := (coalesce(p_until, (select due_date from public.os_projects where id = p_project) + 31) + 1)::timestamp at time zone 'Asia/Jakarta';
  if v_until is null or v_until <= now() then raise exception 'Give an end date in the future' using errcode = '22023'; end if;
  if v_until > now() + interval '1 year' then raise exception 'Guest access can last at most a year' using errcode = '22023'; end if;

  select id, org_role into v_person, v_role from public.os_people where google_account = v_email;
  if v_person is not null and v_role <> 'guest' then
    raise exception 'This Google account belongs to IELSco staff; add them as a project member instead' using errcode = '23514';
  end if;
  if v_person is null then
    perform pg_advisory_xact_lock(hashtext('os_people_id'));
    select 'PPL-' || lpad((coalesce(max(substr(id, 5)::int), 0) + 1)::text, 4, '0') into v_person from public.os_people;
    insert into public.os_people (id, full_name, org_role, status, google_account)
    values (v_person, trim(p_full_name), 'guest', 'active', v_email);
  else
    update public.os_people set status = 'active', status_reason = 'Guest on ' || p_project
      where id = v_person and status <> 'active';
  end if;
  insert into public.os_person_companies (person_id, company_code) values (v_person, v_company) on conflict do nothing;
  insert into public.os_project_members (project_id, person_id, role, title) values (p_project, v_person, 'member', nullif(trim(p_title), ''))
    on conflict (project_id, person_id) do update set title = excluded.title;
  update public.os_grants set revoked_at = now()
    where person_id = v_person and resource_type = 'project' and resource_id = p_project and revoked_at is null;
  insert into public.os_grants (person_id, resource_type, resource_id, level, reason, expires_at)
  values (v_person, 'project', p_project, p_level, 'Guest on ' || p_project || coalesce(' as ' || nullif(trim(p_title), ''), ''), v_until);
  return v_person;
end $$;
revoke all on function public.os_project_guest_add(text, text, text, text, text, date) from public, anon;
grant execute on function public.os_project_guest_add(text, text, text, text, text, date) to authenticated;

-- Ends a guest's access to a project: revokes the grant and the membership. A guest with no other live grant is set
-- inactive, which ends every session at once.
create or replace function public.os_project_guest_end(p_project text, p_person text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.os_is_founder() then raise exception 'Only founders can end guest access' using errcode = '42501'; end if;
  if not exists (select 1 from public.os_people where id = p_person and org_role = 'guest') then
    raise exception 'Not a guest' using errcode = '22023';
  end if;
  if coalesce(length(trim(p_reason)), 0) < 3 then raise exception 'Give a reason' using errcode = '22023'; end if;
  update public.os_grants set revoked_at = now()
    where person_id = p_person and resource_type = 'project' and resource_id = p_project and revoked_at is null;
  delete from public.os_task_assignees a using public.os_tasks t
    where a.task_id = t.id and t.project_id = p_project and a.person_id = p_person;
  delete from public.os_project_members where project_id = p_project and person_id = p_person;
  if not exists (select 1 from public.os_grants g where g.person_id = p_person and g.revoked_at is null
                   and (g.expires_at is null or g.expires_at > now())) then
    update public.os_people set status = 'inactive', status_reason = trim(p_reason) where id = p_person;
  end if;
end $$;
revoke all on function public.os_project_guest_end(text, text, text) from public, anon;
grant execute on function public.os_project_guest_end(text, text, text) to authenticated;

-- Founders: the guests of a project, with their grant.
create or replace function public.os_project_guests(p_project text)
returns table (person_id text, full_name text, google_account text, status text, title text, level text, expires_at timestamptz, signed_in boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.full_name, p.google_account, p.status, m.title, g.level, g.expires_at, p.user_id is not null
  from public.os_people p
  left join public.os_project_members m on m.project_id = p_project and m.person_id = p.id
  left join lateral (select x.level, x.expires_at from public.os_grants x
                     where x.person_id = p.id and x.resource_type = 'project' and x.resource_id = p_project
                       and x.revoked_at is null and (x.expires_at is null or x.expires_at > now())
                     order by x.created_at desc limit 1) g on true
  where public.os_is_founder() and p.org_role = 'guest' and (m.person_id is not null or g.level is not null)
  order by p.full_name
$$;
revoke all on function public.os_project_guests(text) from public, anon;
grant execute on function public.os_project_guests(text) to authenticated;

-- A guest's own projects, for their home page.
create or replace function public.os_my_guest_projects()
returns table (project_id text, name text, status text, start_date date, due_date date, title text, level text, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select pr.id, pr.name, pr.status, pr.start_date, pr.due_date, m.title, g.level, g.expires_at
  from public.os_grants g
  join public.os_projects pr on pr.id = g.resource_id
  left join public.os_project_members m on m.project_id = pr.id and m.person_id = g.person_id
  where g.person_id = public.os_current_person() and public.os_is_guest()
    and g.resource_type = 'project' and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())
  order by pr.due_date nulls last, pr.name
$$;
revoke all on function public.os_my_guest_projects() from public, anon;
grant execute on function public.os_my_guest_projects() to authenticated;

-- ── 8. Seoul Mission 2027: the Korea founders' project ─────────────────────────────────────────────────────────────
-- Matched on its name. Dates, budget, KPIs and milestones are proposals in the plan until the founders approve them,
-- so the project starts as Proposed and holds no figures.
do $seed$
declare pid text;
begin
  if not exists (select 1 from public.os_people where id = 'PPL-0001') then return; end if;
  perform set_config('os.change_reason', 'Seoul Mission 2027 founders project (founder request, 27 Dec 2026)', true);
  select id into pid from public.os_projects where name = 'Seoul Mission 2027';
  if pid is null then
    pid := public.os_next_id('PRJ');
    insert into public.os_projects (id, company_code, name, project_type, description, definition_of_done, success_metric,
      owner_person_id, status, priority, start_date, due_date, sensitivity, next_action, created_by)
    values (pid, 'IEL', 'Seoul Mission 2027', 'Event',
      'Founders'' project under PT English Space Berkah Indonesia: a 7-day trip to Seoul between January and July 2027 to take part in '
      || 'startup and education conferences, competitions or exhibitions, ideally as a speaker or panelist.' || E'\n\n'
      || 'Why: build Arba''s and IELSco''s profile as a Southeast Asian community, and open routes for IELSco members to go to Korea '
      || '(for example through GIF) and for Korean students to come to Southeast Asia.' || E'\n\n'
      || 'Team: Arba (Project Officer, owner), Farrel (Business Manager), Fitria (Project Manager) and Philein (Marketing Manager). '
      || 'Fitria and Philein are outside IELSco and see this project only.' || E'\n\n'
      || 'Plans (proposed): Plan 1, all four at EDUCON, 24-31 Jan 2027, with gates on 8 and 15 Jan. If a gate is missed, Plan 2: the team goes '
      || 'in mid-May around the KOTESOL International Conference and Arba scouts EDUCON alone in late January.' || E'\n\n'
      || 'Cover: the company pays the return flight and the hotel for the event days. Visas, the holiday day and anything beyond the event days are personal. '
      || 'No salary or allowance.',
      'The target event is confirmed, the team takes part (with a speaking or panel slot where possible), and partner follow-ups and the trip report are recorded in the OS.',
      'Proposed KPIs (to approve): stage slot, meetings with Korean universities and partners, written partner follow-ups, GIF applications from Korea, content pieces.',
      'PPL-0001', 'Proposed', 'P2 High', '2026-12-27', '2027-07-31', 'Confidential',
      'Arba confirms Plan 1 or 2, the role KPIs and the budget split; then Fitria and Philein sign their agreements and are invited.', 'PPL-0001');
  end if;
  insert into public.os_project_members (project_id, person_id, role, title) values (pid, 'PPL-0001', 'lead', 'Project Officer')
    on conflict (project_id, person_id) do update set title = coalesce(public.os_project_members.title, excluded.title);
  if exists (select 1 from public.os_people where id = 'PPL-0002' and org_role <> 'guest') then
    insert into public.os_project_members (project_id, person_id, role, title) values (pid, 'PPL-0002', 'member', 'Business Manager')
      on conflict (project_id, person_id) do update set title = coalesce(public.os_project_members.title, excluded.title);
  end if;

  -- Milestones from the plan (Seoul Mission 2027 plan, draft v0.2, 27 Dec 2026), loaded as Backlog tasks. All are proposals
  -- until the founders approve the plan. Fitria's and Philein's work is owned by Arba until they are invited; reassign it then.
  -- Matched on title within the project.
  declare m jsonb; x jsonb; o text; begin
  m := $m$[
    {"t":"Approve the Seoul Mission 2027 plan: Plan 1 or 2, role KPIs and the budget split","d":"2026-12-28","o":"PPL-0001","p":"P1 Critical","n":"Plan 1: all four at EDUCON, trip 24-31 Jan 2027 (estimate about IDR 88M all-in, about 53.5M paid by the company or Arba). Plan 2 if Plan 1 misses a gate: the team goes mid-May around the KOTESOL International Conference (about IDR 86M, about 52.2M by the company or Arba) and Arba scouts EDUCON alone about 25-30 Jan (15-17M). Arba funds part personally; the split is open. Company money on a founder project needs Farrel's approval and a decision-register entry."},
    {"t":"Decide what happens if someone cancels after the ticket is issued","d":"2026-12-28","o":"PPL-0001","p":"P2 High","n":"Open in the plan; goes into Fitria's and Philein's agreements."},
    {"t":"Sign Fitria's and Philein's project agreements and invite them to the OS","d":null,"o":"PPL-0001","p":"P1 Critical","n":"Non-employment, unpaid project agreements with PT English Space Berkah Indonesia (drafts in project files, korea-2027/agreements). Farrel, as director, gets a brief instead. Then add them on this project page under Guests from outside IELSco. Under Plan 1 this has to happen before the 8 Jan gate."},
    {"t":"Send 20 meeting requests to Korean organisations","d":"2027-01-08","o":"PPL-0002","p":"P1 Critical","n":"Plan 1 gate (8 Jan). Business Manager."},
    {"t":"All four Korea visa applications submitted","d":"2027-01-08","o":"PPL-0001","p":"P1 Critical","n":"Plan 1 gate (8 Jan). Visas are a personal cost. The Project Manager keeps a document checklist for each person."},
    {"t":"Plan 1 gate, 8 Jan: visa applications in and 20 meeting requests sent","d":"2027-01-08","o":"PPL-0001","p":"P1 Critical","n":"If missed, Plan 2 applies."},
    {"t":"Plan 1 gate, 15 Jan: visas issued and 5 meetings confirmed, then book flights and hotel","d":"2027-01-15","o":"PPL-0001","p":"P1 Critical","n":"If missed, Plan 2 applies. The company pays return flights and the hotel for the event days; the holiday day's hotel night and activities are personal."},
    {"t":"Project plan and event calendar with deadlines (Fitria)","d":null,"o":"PPL-0001","p":"P2 High","n":"Project Manager deliverable. Re-check every event date on the organiser's own site. Reassign to Fitria once she is invited."},
    {"t":"Arba's speaker kit (Philein)","d":null,"o":"PPL-0001","p":"P2 High","n":"Marketing Manager deliverable: bios, headshots, talk abstract, one-page profile, LinkedIn refresh. Reassign to Philein once she is invited."},
    {"t":"Submit the KOTESOL 2027 presentation proposal","d":"2027-01-31","o":"PPL-0001","p":"P2 High","n":"Plan 2 route to a stage. Deadline to confirm when the 2027 call is published (the 2026 call closed 31 Jan). Presenters must be KOTESOL members."},
    {"t":"Plan 2 gate, 15 Feb: go or no-go on the May trip","d":"2027-02-15","o":"PPL-0001","p":"P2 High","n":"Only if Plan 1 missed a gate."},
    {"t":"Plan 2 gate, about 8 weeks before departure: confirm and book","d":null,"o":"PPL-0001","p":"P2 High","n":"Only under Plan 2, once the KOTESOL dates are announced."},
    {"t":"Partner follow-ups 7 days after the trip","d":null,"o":"PPL-0002","p":"P2 High","n":"Business Manager. Role KPIs per plan are in section 6 of the plan, pending Arba's confirmation."},
    {"t":"Post-trip report 14 days after the trip (Fitria)","d":null,"o":"PPL-0001","p":"P3 Normal","n":"Project Manager deliverable."},
    {"t":"ROI review 60 days after the trip","d":null,"o":"PPL-0001","p":"P3 Normal","n":"Against the approved role KPIs and the actual cost."}
  ]$m$;
  for x in select * from jsonb_array_elements(m) loop
    o := case when exists (select 1 from public.os_people where id = x->>'o') then x->>'o' else 'PPL-0001' end;
    if not exists (select 1 from public.os_tasks where project_id = pid and title = x->>'t') then
      insert into public.os_tasks (id, company_code, project_id, title, description, owner_person_id, status, priority, due_date, sensitivity, created_by)
      values (public.os_next_id('TSK'), 'IEL', pid, x->>'t', 'Proposed in the Seoul Mission 2027 plan (27 Dec 2026), pending founder approval. ' || (x->>'n'),
              o, 'Backlog', x->>'p', (x->>'d')::date, 'Confidential', 'PPL-0001');
    end if;
  end loop;
  end;
end $seed$;
