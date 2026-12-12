-- Company OS apprenticeship: a restricted Apprentice access level for selected candidates, their onboarding checklist,
-- guided-tour progress, and the explicit conversion to Associate. Idempotent.
--
-- Access model: org_role 'apprentice' is NOT staff (os_is_staff() is false), so every existing RLS rule already gives an
-- apprentice explicit grants only, plus their own person row and the tasks they own, review or are assigned to. They are
-- not added to os_person_divisions until conversion, so division workspaces, documents, finance, partnerships, investor
-- material, people records and recruitment stay closed. What the onboarding dashboard needs comes from security-definer
-- RPCs that return only that.

-- ── Access level ────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare c text;
begin
  for c in select conname from pg_constraint where conrelid = 'public.os_people'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ilike '%org_role%' loop
    execute format('alter table public.os_people drop constraint %I', c);
  end loop;
  alter table public.os_people add constraint os_people_org_role_check check (org_role in ('founder', 'manager', 'member', 'guest', 'apprentice'));
end $$;

create or replace function public.os_is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.os_people p where p.id = public.os_current_person() and p.org_role not in ('guest', 'apprentice'))
$$;

create or replace function public.os_is_apprentice() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.os_people p where p.id = public.os_current_person() and p.org_role = 'apprentice')
$$;
revoke all on function public.os_is_apprentice() from public, anon;
grant execute on function public.os_is_apprentice() to authenticated;

-- ── Apprenticeships ─────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_apprenticeships (
  id                 uuid primary key default gen_random_uuid(),
  person_id          text not null unique references public.os_people (id) on delete cascade,
  application_id     uuid unique references public.career_applications (id) on delete set null,
  division_id        text not null references public.os_divisions (id),
  role_key           text,
  role_title         text not null check (length(role_title) between 2 and 120),
  manager_person_id  text references public.os_people (id) on delete set null,
  status             text not null default 'invited' check (status in ('invited', 'accepted', 'active', 'in_review', 'converted', 'ended')),
  duration_days      int not null default 28 check (duration_days between 7 and 120),
  starts_on          date,
  ends_on            date,
  invited_by         text,
  invited_at         timestamptz not null default now(),
  accepted_at        timestamptz,
  activated_at       timestamptz,
  activated_by       text,
  review_note        text check (review_note is null or length(review_note) <= 4000),
  converted_at       timestamptz,
  converted_by       text,
  ended_at           timestamptz,
  ended_note         text check (ended_note is null or length(ended_note) <= 2000),
  updated_at         timestamptz not null default now()
);
create index if not exists os_appr_manager on public.os_apprenticeships (manager_person_id);
create index if not exists os_appr_division on public.os_apprenticeships (division_id);
alter table public.os_apprenticeships enable row level security;

create table if not exists public.os_apprenticeship_items (
  id                uuid primary key default gen_random_uuid(),
  apprenticeship_id uuid not null references public.os_apprenticeships (id) on delete cascade,
  category          text not null check (category in ('company_intro', 'os_tour', 'division_orientation', 'role_responsibilities', 'sop_review', 'intro_tasks', 'manager_checkin')),
  title             text not null check (length(title) between 2 and 200),
  body              text check (body is null or length(body) <= 2000),
  link              text check (link is null or link ~ '^(/|https://)'),
  confirmed_by      text not null default 'self' check (confirmed_by in ('self', 'manager')),
  sort              int not null default 0,
  completed_at      timestamptz,
  completed_by      text,
  reflection        text check (reflection is null or length(reflection) <= 2000),
  manager_note      text check (manager_note is null or length(manager_note) <= 2000),
  manager_note_by   text,
  manager_note_at   timestamptz
);
create index if not exists os_appr_items_a on public.os_apprenticeship_items (apprenticeship_id, sort);
alter table public.os_apprenticeship_items enable row level security;

create table if not exists public.os_tour_progress (
  person_id   text not null references public.os_people (id) on delete cascade,
  tour_key    text not null check (tour_key ~ '^[a-z_]{2,40}$'),
  step        int not null default 0 check (step between 0 and 100),
  status      text not null default 'in_progress' check (status in ('in_progress', 'completed', 'skipped')),
  updated_at  timestamptz not null default now(),
  primary key (person_id, tour_key)
);
alter table public.os_tour_progress enable row level security;

-- People/HR (recruitment admins) and founders run apprenticeships; the named manager and the division's managers follow theirs.
create or replace function public.os_apprenticeship_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_is_founder() or public.os_recruitment_admin()
$$;
create or replace function public.os_apprenticeship_can_manage(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_apprenticeship_admin() or exists (
    select 1 from public.os_apprenticeships a
    where a.id = p_id and public.os_is_staff()
      and (a.manager_person_id = public.os_current_person()
           or exists (select 1 from public.os_person_divisions d where d.person_id = public.os_current_person() and d.division_id = a.division_id and d.is_manager)))
$$;
create or replace function public.os_apprenticeship_can_view(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_apprenticeship_can_manage(p_id)
      or exists (select 1 from public.os_apprenticeships a where a.id = p_id and a.person_id = public.os_current_person())
$$;
revoke all on function public.os_apprenticeship_admin(), public.os_apprenticeship_can_manage(uuid), public.os_apprenticeship_can_view(uuid) from public, anon;
grant execute on function public.os_apprenticeship_admin(), public.os_apprenticeship_can_manage(uuid), public.os_apprenticeship_can_view(uuid) to authenticated;

drop policy if exists os_appr_read on public.os_apprenticeships;
create policy os_appr_read on public.os_apprenticeships for select to authenticated using (public.os_apprenticeship_can_view(id));
drop policy if exists os_appr_items_read on public.os_apprenticeship_items;
create policy os_appr_items_read on public.os_apprenticeship_items for select to authenticated using (public.os_apprenticeship_can_view(apprenticeship_id));
drop policy if exists os_tour_read on public.os_tour_progress;
create policy os_tour_read on public.os_tour_progress for select to authenticated using (person_id = public.os_current_person());
-- All writes go through the RPCs below.
revoke insert, update, delete on public.os_apprenticeships, public.os_apprenticeship_items, public.os_tour_progress from authenticated, anon;
grant select on public.os_apprenticeships, public.os_apprenticeship_items, public.os_tour_progress to authenticated;

-- Default checklist. Self items need a short confirmation in the apprentice's own words; manager items are confirmed by the manager.
create or replace function public.os_apprenticeship_seed_items(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.os_apprenticeship_items where apprenticeship_id = p_id) then return; end if;
  insert into public.os_apprenticeship_items (apprenticeship_id, category, title, body, link, confirmed_by, sort) values
    (p_id, 'company_intro', 'Get to know IELSco', 'Read the company introduction: mission, the companies (IELSco and Elco), how we work and our values.', '/os/onboarding#company', 'self', 10),
    (p_id, 'os_tour', 'Take the Company OS tour', 'A short guided tour of the parts of the Company OS you will use. It completes itself when you finish the tour.', '/os/onboarding?tour=apprentice', 'self', 20),
    (p_id, 'division_orientation', 'Division orientation with your manager', 'Your manager walks you through the division: its goals, people, rhythms and current work.', '/os/onboarding#division', 'manager', 30),
    (p_id, 'role_responsibilities', 'Your role and first-month goals', 'Read your role description and the goals for your first month, then write them back in your own words.', '/os/onboarding#role', 'self', 40),
    (p_id, 'sop_review', 'Read the SOPs for your work', 'Read the standard operating procedures in your learning path and the Help Center. Confirm with one thing you will do differently.', '/os/help#sop', 'self', 50),
    (p_id, 'intro_tasks', 'Complete your introductory tasks', 'Your manager assigns 1–3 small tasks in Tasks. Your manager confirms this when they are done.', '/os/tasks', 'manager', 60),
    (p_id, 'manager_checkin', 'Week 2 check-in', 'A 20-minute conversation with your manager: what is going well, what is unclear, what to focus on.', null, 'manager', 70),
    (p_id, 'manager_checkin', 'Final review', 'Your manager reviews the apprenticeship and gives feedback before any decision about becoming an Associate.', null, 'manager', 80);
end $$;
revoke all on function public.os_apprenticeship_seed_items(uuid) from public, anon, authenticated;

create or replace function public.os_apprenticeship_log(p_id uuid, p_action text, p_detail jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.os_audit_log (actor_person_id, action, target_type, target_id, detail)
  values (public.os_current_person(), 'apprenticeship.' || p_action, 'apprenticeship', p_id::text, coalesce(p_detail, '{}'::jsonb))
$$;
revoke all on function public.os_apprenticeship_log(uuid, text, jsonb) from public, anon, authenticated;

-- 1. Invite: People/HR create the restricted person record for a candidate whose decision is Advance and published.
create or replace function public.os_apprenticeship_invite(p_app uuid, p_google_account text, p_manager text, p_role_title text, p_starts date default null, p_days int default 28)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_c public.os_recruitment_candidates; v_app public.career_applications; v_pid text; v_id uuid;
  v_email text := lower(trim(coalesce(p_google_account, ''))); v_title text;
begin
  if not public.os_apprenticeship_admin() then raise exception 'Only People/HR and founders can invite apprentices' using errcode = '42501'; end if;
  select * into v_c from public.os_recruitment_candidates where application_id = p_app for update;
  if not found then raise exception 'Candidate not found' using errcode = 'P0002'; end if;
  if v_c.final_decision is distinct from 'advance' or v_c.results_published_at is null then
    raise exception 'Only candidates whose Advance decision is published can start an apprenticeship' using errcode = '23514';
  end if;
  if exists (select 1 from public.os_apprenticeships where application_id = p_app) then raise exception 'already_invited' using errcode = '23505'; end if;
  if v_c.assigned_division_id is null then raise exception 'Allocate a division first' using errcode = '23514'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'A Google email is required' using errcode = '22023'; end if;
  if exists (select 1 from public.os_people p where lower(p.google_account) = v_email) then raise exception 'person_exists' using errcode = '23505'; end if;
  if p_manager is null or not exists (select 1 from public.os_people p where p.id = p_manager and p.status in ('active', 'onboarding') and p.org_role in ('founder', 'manager', 'member')) then
    raise exception 'Choose the apprentice''s manager' using errcode = '22023';
  end if;
  select * into v_app from public.career_applications where id = p_app;
  v_title := coalesce(nullif(left(trim(coalesce(p_role_title, '')), 120), ''), initcap(replace(coalesce(v_c.assigned_role, 'Associate'), '_', ' ')));
  select 'PPL-' || lpad((coalesce(max(substring(id from 5)::int), 0) + 1)::text, 4, '0') into v_pid from public.os_people where id ~ '^PPL-[0-9]{4}$';
  insert into public.os_people (id, full_name, org_role, status, google_account) values (v_pid, v_app.full_name, 'apprentice', 'invited', v_email);
  insert into public.os_person_companies (person_id, company_code) values (v_pid, 'IEL');
  insert into public.os_apprenticeships (person_id, application_id, division_id, role_key, role_title, manager_person_id, duration_days, starts_on, ends_on, invited_by)
  values (v_pid, p_app, v_c.assigned_division_id, v_c.assigned_role, v_title, p_manager, greatest(least(coalesce(p_days, 28), 120), 7),
          p_starts, case when p_starts is not null then p_starts + greatest(least(coalesce(p_days, 28), 120), 7) end, public.os_current_person())
  returning id into v_id;
  perform public.os_apprenticeship_seed_items(v_id);
  perform set_config('os.recruitment_convert', '1', true);
  update public.os_recruitment_candidates set employee_person_id = v_pid, converted_by = public.os_current_person(), converted_at = now() where application_id = p_app;
  perform set_config('os.recruitment_convert', '', true);
  perform public.os_apprenticeship_log(v_id, 'invite', jsonb_build_object('person', v_pid, 'application', p_app));
  return v_id;
end $$;

create or replace function public.os_apprenticeship_update(p_id uuid, p_patch jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.os_apprenticeships;
begin
  if not public.os_apprenticeship_admin() then raise exception 'Only People/HR and founders can change an apprenticeship' using errcode = '42501'; end if;
  select * into a from public.os_apprenticeships where id = p_id for update;
  if not found then raise exception 'Apprenticeship not found' using errcode = 'P0002'; end if;
  if a.status in ('converted', 'ended') then raise exception 'This apprenticeship is closed' using errcode = '23514'; end if;
  update public.os_apprenticeships set
    role_title = coalesce(nullif(trim(p_patch ->> 'role_title'), ''), role_title),
    manager_person_id = case when p_patch ? 'manager_person_id' and exists (select 1 from public.os_people p where p.id = p_patch ->> 'manager_person_id' and p.status in ('active', 'onboarding') and p.org_role in ('founder', 'manager', 'member')) then p_patch ->> 'manager_person_id' else manager_person_id end,
    duration_days = coalesce(greatest(least((p_patch ->> 'duration_days')::int, 120), 7), duration_days),
    starts_on = case when p_patch ? 'starts_on' then (p_patch ->> 'starts_on')::date else starts_on end,
    ends_on = case when p_patch ? 'ends_on' then (p_patch ->> 'ends_on')::date
                   when p_patch ? 'starts_on' or p_patch ? 'duration_days' then coalesce((p_patch ->> 'starts_on')::date, starts_on) + coalesce(greatest(least((p_patch ->> 'duration_days')::int, 120), 7), duration_days)
                   else ends_on end,
    updated_at = now()
  where id = p_id;
  perform public.os_apprenticeship_log(p_id, 'update', p_patch);
end $$;

-- 2. Accept: the invited person, signed in with the invited Google account, accepts. Works before they can use the OS.
create or replace function public.os_apprenticeship_invitation() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'full_name', p.full_name, 'role_title', a.role_title, 'division', d.name, 'status', a.status,
                            'starts_on', a.starts_on, 'ends_on', a.ends_on, 'duration_days', a.duration_days, 'accepted_at', a.accepted_at,
                            'manager', coalesce(m.short_name, m.full_name))
  from public.os_people p
  join public.os_apprenticeships a on a.person_id = p.id
  join public.os_divisions d on d.id = a.division_id
  left join public.os_people m on m.id = a.manager_person_id
  where (select auth.uid()) is not null and p.google_account is not null
    and lower(p.google_account) = lower(public.os_google_email((select auth.uid())))
    and (p.user_id is null or p.user_id = (select auth.uid()))
    and p.status in ('invited', 'onboarding', 'active') and a.status in ('invited', 'accepted')
  limit 1
$$;
create or replace function public.os_apprenticeship_accept() returns void
language plpgsql security definer set search_path = '' as $$
declare v jsonb := public.os_apprenticeship_invitation(); v_id uuid;
begin
  if v is null then raise exception 'No apprenticeship invitation for this Google account' using errcode = 'P0002'; end if;
  v_id := (v ->> 'id')::uuid;
  perform public.os_claim_account();
  update public.os_apprenticeships set status = 'accepted', accepted_at = coalesce(accepted_at, now()), updated_at = now() where id = v_id and status = 'invited';
  insert into public.os_audit_log (actor_person_id, action, target_type, target_id, detail)
  values ((select person_id from public.os_apprenticeships where id = v_id), 'apprenticeship.accept', 'apprenticeship', v_id::text, '{}');
end $$;

-- 3. Activate: People/HR open the Company OS for them (status onboarding = signed-in access with apprentice permissions).
create or replace function public.os_apprenticeship_activate(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.os_apprenticeships;
begin
  if not public.os_apprenticeship_admin() then raise exception 'Only People/HR and founders can activate an apprenticeship' using errcode = '42501'; end if;
  select * into a from public.os_apprenticeships where id = p_id for update;
  if not found then raise exception 'Apprenticeship not found' using errcode = 'P0002'; end if;
  if a.status <> 'accepted' then raise exception 'The apprentice has to accept the invitation first' using errcode = '23514'; end if;
  update public.os_people set status = 'onboarding', updated_at = now() where id = a.person_id and status = 'invited';
  update public.os_apprenticeships set status = 'active', activated_at = now(), activated_by = public.os_current_person(),
    starts_on = coalesce(starts_on, current_date), ends_on = coalesce(ends_on, coalesce(starts_on, current_date) + duration_days), updated_at = now()
  where id = p_id;
  perform public.os_apprenticeship_log(p_id, 'activate');
end $$;

-- Checklist: the apprentice confirms self items with a short reflection; managers confirm manager items and add notes.
create or replace function public.os_apprenticeship_complete_item(p_item uuid, p_reflection text default null, p_done boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.os_apprenticeship_items; a public.os_apprenticeships; me text := public.os_current_person(); mgr boolean;
begin
  select * into i from public.os_apprenticeship_items where id = p_item for update;
  if not found then raise exception 'Item not found' using errcode = 'P0002'; end if;
  select * into a from public.os_apprenticeships where id = i.apprenticeship_id;
  if a.status not in ('active', 'in_review') then raise exception 'This apprenticeship isn''t active' using errcode = '23514'; end if;
  mgr := public.os_apprenticeship_can_manage(a.id);
  if i.confirmed_by = 'manager' and not mgr then raise exception 'Your manager confirms this step' using errcode = '42501'; end if;
  if i.confirmed_by = 'self' and a.person_id <> me and not mgr then raise exception 'Not your apprenticeship' using errcode = '42501'; end if;
  if i.category = 'os_tour' and a.person_id = me and p_done and not exists (
       select 1 from public.os_tour_progress t where t.person_id = me and t.tour_key = 'apprentice' and t.status = 'completed') then
    raise exception 'Finish the Company OS tour first' using errcode = '23514';
  end if;
  if p_done and i.confirmed_by = 'self' and a.person_id = me and i.category <> 'os_tour' and length(trim(coalesce(p_reflection, ''))) < 10 then
    raise exception 'Write a sentence or two in your own words to confirm' using errcode = '23514';
  end if;
  update public.os_apprenticeship_items set
    completed_at = case when p_done then now() end, completed_by = case when p_done then me end,
    reflection = case when p_done and a.person_id = me then left(trim(p_reflection), 2000) when p_done then reflection else null end
  where id = p_item;
  perform public.os_apprenticeship_log(a.id, case when p_done then 'item_done' else 'item_reopened' end, jsonb_build_object('item', p_item));
end $$;

create or replace function public.os_apprenticeship_note(p_item uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.os_apprenticeship_items;
begin
  select * into i from public.os_apprenticeship_items where id = p_item;
  if not found then raise exception 'Item not found' using errcode = 'P0002'; end if;
  if not public.os_apprenticeship_can_manage(i.apprenticeship_id) then raise exception 'Only the apprentice''s manager or People/HR can add notes' using errcode = '42501'; end if;
  update public.os_apprenticeship_items set manager_note = nullif(left(trim(coalesce(p_note, '')), 2000), ''), manager_note_by = public.os_current_person(), manager_note_at = now() where id = p_item;
end $$;

-- People/HR adjust requirements per apprentice.
create or replace function public.os_apprenticeship_add_item(p_id uuid, p_category text, p_title text, p_body text, p_confirmed_by text, p_link text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not public.os_apprenticeship_can_manage(p_id) then raise exception 'Only the apprentice''s manager or People/HR can change the checklist' using errcode = '42501'; end if;
  insert into public.os_apprenticeship_items (apprenticeship_id, category, title, body, confirmed_by, link, sort)
  values (p_id, p_category, trim(p_title), nullif(trim(coalesce(p_body, '')), ''), coalesce(p_confirmed_by, 'self'), nullif(trim(coalesce(p_link, '')), ''),
          coalesce((select max(sort) from public.os_apprenticeship_items where apprenticeship_id = p_id), 0) + 5)
  returning id into v;
  perform public.os_apprenticeship_log(p_id, 'item_added', jsonb_build_object('item', v));
  return v;
end $$;
create or replace function public.os_apprenticeship_remove_item(p_item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  select apprenticeship_id into v from public.os_apprenticeship_items where id = p_item;
  if v is null then raise exception 'Item not found' using errcode = 'P0002'; end if;
  if not public.os_apprenticeship_admin() then raise exception 'Only People/HR and founders can remove requirements' using errcode = '42501'; end if;
  delete from public.os_apprenticeship_items where id = p_item;
  perform public.os_apprenticeship_log(v, 'item_removed', jsonb_build_object('item', p_item));
end $$;

-- Review and conversion: never automatic. Converting needs every requirement done, a review note, and People/HR or a founder.
create or replace function public.os_apprenticeship_review(p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.os_apprenticeship_can_manage(p_id) then raise exception 'Only the apprentice''s manager or People/HR can review' using errcode = '42501'; end if;
  if length(trim(coalesce(p_note, ''))) < 10 then raise exception 'Write the review feedback' using errcode = '23514'; end if;
  update public.os_apprenticeships set review_note = left(trim(p_note), 4000), status = case when status = 'active' then 'in_review' else status end, updated_at = now()
  where id = p_id and status in ('active', 'in_review');
  if not found then raise exception 'This apprenticeship isn''t active' using errcode = '23514'; end if;
  perform public.os_apprenticeship_log(p_id, 'review');
end $$;

create or replace function public.os_apprenticeship_convert(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.os_apprenticeships;
begin
  if not public.os_apprenticeship_admin() then raise exception 'Only People/HR and founders can convert an apprentice to Associate' using errcode = '42501'; end if;
  select * into a from public.os_apprenticeships where id = p_id for update;
  if not found then raise exception 'Apprenticeship not found' using errcode = 'P0002'; end if;
  if a.status not in ('active', 'in_review') then raise exception 'This apprenticeship isn''t active' using errcode = '23514'; end if;
  if a.review_note is null then raise exception 'Record the manager review first' using errcode = '23514'; end if;
  if exists (select 1 from public.os_apprenticeship_items where apprenticeship_id = p_id and completed_at is null) then
    raise exception 'Every requirement has to be completed first' using errcode = '23514';
  end if;
  update public.os_people set org_role = 'member', status = 'active', updated_at = now() where id = a.person_id and org_role = 'apprentice';
  insert into public.os_person_divisions (person_id, division_id) values (a.person_id, a.division_id) on conflict do nothing;
  update public.os_apprenticeships set status = 'converted', converted_at = now(), converted_by = public.os_current_person(), updated_at = now() where id = p_id;
  perform public.os_apprenticeship_log(p_id, 'convert', jsonb_build_object('person', a.person_id));
end $$;

create or replace function public.os_apprenticeship_end(p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.os_apprenticeships;
begin
  if not public.os_apprenticeship_admin() then raise exception 'Only People/HR and founders can end an apprenticeship' using errcode = '42501'; end if;
  if length(trim(coalesce(p_note, ''))) < 5 then raise exception 'Give a short reason' using errcode = '23514'; end if;
  select * into a from public.os_apprenticeships where id = p_id for update;
  if not found or a.status in ('converted', 'ended') then raise exception 'This apprenticeship is already closed' using errcode = '23514'; end if;
  update public.os_people set status = 'offboarded', updated_at = now() where id = a.person_id and org_role = 'apprentice';
  update public.os_apprenticeships set status = 'ended', ended_at = now(), ended_note = left(trim(p_note), 2000), updated_at = now() where id = p_id;
  perform public.os_apprenticeship_log(p_id, 'end');
end $$;

-- What the apprentice's onboarding dashboard needs, and nothing more.
create or replace function public.os_my_apprenticeship() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id, 'status', a.status, 'role_key', a.role_key, 'role_title', a.role_title, 'division_id', a.division_id, 'division', d.name,
    'starts_on', a.starts_on, 'ends_on', a.ends_on, 'duration_days', a.duration_days, 'review_note', a.review_note,
    'manager', case when m.id is null then null else jsonb_build_object('id', m.id, 'name', m.full_name, 'short_name', m.short_name) end,
    'team', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(x.short_name, x.full_name), 'manager', pd.is_manager) order by pd.is_manager desc, x.full_name)
                      from public.os_person_divisions pd join public.os_people x on x.id = pd.person_id
                      where pd.division_id = a.division_id and x.status in ('active', 'onboarding') and x.org_role <> 'guest'), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(to_jsonb(i) - 'apprenticeship_id' order by i.sort) from public.os_apprenticeship_items i where i.apprenticeship_id = a.id), '[]'::jsonb))
  from public.os_apprenticeships a
  join public.os_divisions d on d.id = a.division_id
  left join public.os_people m on m.id = a.manager_person_id
  where a.person_id = public.os_current_person()
$$;

-- Tour progress (every signed-in OS user). Finishing the apprentice tour completes the OS-tour step.
create or replace function public.os_tour_save(p_tour text, p_step int, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person();
begin
  if me is null then raise exception 'Sign in to the Company OS' using errcode = '42501'; end if;
  if p_status not in ('in_progress', 'completed', 'skipped') then raise exception 'Unknown status' using errcode = '22023'; end if;
  insert into public.os_tour_progress (person_id, tour_key, step, status, updated_at) values (me, p_tour, greatest(least(coalesce(p_step, 0), 100), 0), p_status, now())
  on conflict (person_id, tour_key) do update set step = excluded.step, status = excluded.status, updated_at = now();
  if p_tour = 'apprentice' and p_status = 'completed' then
    update public.os_apprenticeship_items i set completed_at = coalesce(i.completed_at, now()), completed_by = coalesce(i.completed_by, me)
    from public.os_apprenticeships a where a.id = i.apprenticeship_id and a.person_id = me and a.status in ('active', 'in_review') and i.category = 'os_tour';
  end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'os_apprenticeship_invite(uuid, text, text, text, date, int)', 'os_apprenticeship_update(uuid, jsonb)', 'os_apprenticeship_invitation()',
    'os_apprenticeship_accept()', 'os_apprenticeship_activate(uuid)', 'os_apprenticeship_complete_item(uuid, text, boolean)',
    'os_apprenticeship_note(uuid, text)', 'os_apprenticeship_add_item(uuid, text, text, text, text, text)', 'os_apprenticeship_remove_item(uuid)',
    'os_apprenticeship_review(uuid, text)', 'os_apprenticeship_convert(uuid)', 'os_apprenticeship_end(uuid, text)', 'os_my_apprenticeship()',
    'os_tour_save(text, int, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
