-- Associate recruitment 2027, phase 2 (founder decision, 4 Dec 2026): Founder Introduction session, then division
-- group interviews scheduled from manager availability and applicant votes.
--
-- Builds on the Company OS recruitment module (20261112010000, 20261121000000); no parallel system:
--   * os_recruitment_candidates gains the allocated division, Phase 1 attendance, WhatsApp-group status, the
--     applicant's availability and the interview placement; a 'withdrawn' stage is added.
--   * os_interview_slots: times a division manager can interview (dates, time, timezone, group size, notes).
--   * os_interview_votes: the slots each shortlisted applicant can attend (written only through
--     set_my_interview_availability(), by the applicant, for their own division, before the deadline).
--   * os_recruitment_settings: the availability deadline that the database enforces.
--   * Interview evaluations reuse os_recruitment_evaluations (kind 'interview') with strengths, concerns and a
--     suggested division.
--   * Access: founders, the People division's manager and 'recruitment' edit grants are recruitment admins.
--     Other managers see evaluations and notes only for candidates allocated to a division they manage (or their
--     own). Applicants see only their own record through my_recruitment_journey().
-- Additive and idempotent. Existing rows keep their values; no candidate data is removed.

-- ── Stages ───────────────────────────────────────────────────────────────────────────────────────────────────────
insert into public.os_recruitment_stages (key, label, sort, applicant_status, is_final)
values ('withdrawn', 'Withdrawn', 90, 'withdrawn', true)
on conflict (key) do nothing;
update public.os_recruitment_stages set label = 'Shortlisted' where key = 'interview' and label = 'Interview';

-- ── Settings (the deadline the database enforces) ───────────────────────────────────────────────────────────────
create table if not exists public.os_recruitment_settings (
  cohort                 text primary key,
  availability_opens_at  timestamptz not null,
  availability_closes_at timestamptz not null,
  updated_at             timestamptz not null default now(),
  check (availability_closes_at > availability_opens_at)
);
insert into public.os_recruitment_settings (cohort, availability_opens_at, availability_closes_at)
values ('2027', '2026-12-04T00:00:00+07:00', '2026-12-07T12:00:00+07:00')
on conflict (cohort) do nothing;
alter table public.os_recruitment_settings enable row level security;

-- ── Interview slots ──────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_interview_slots (
  id                uuid primary key default gen_random_uuid(),
  cohort            text not null default '2027',
  division_id       text not null references public.os_divisions (id),
  role_label        text check (role_label is null or length(role_label) <= 120),
  starts_at         timestamptz not null,
  duration_minutes  int not null default 60 check (duration_minutes between 15 and 240),
  timezone          text not null default 'Asia/Jakarta' check (length(timezone) between 3 and 60),
  max_candidates    int not null default 6 check (max_candidates between 1 and 20),
  kind              text not null default 'group' check (kind in ('group', 'individual', 'video')),
  notes             text check (notes is null or length(notes) <= 1000),
  meeting_url       text check (meeting_url is null or meeting_url ~ '^https://[^\s]+$'),
  status            text not null default 'open' check (status in ('open', 'proposed', 'confirmed', 'cancelled')),
  manager_person_id text not null references public.os_people (id),
  created_by        text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  published_at      timestamptz
);
create index if not exists os_interview_slots_division on public.os_interview_slots (cohort, division_id, starts_at);
alter table public.os_interview_slots enable row level security;

create table if not exists public.os_interview_votes (
  application_id uuid not null references public.career_applications (id) on delete cascade,
  slot_id        uuid not null references public.os_interview_slots (id) on delete cascade,
  created_at     timestamptz not null default now(),
  primary key (application_id, slot_id)
);
create index if not exists os_interview_votes_slot on public.os_interview_votes (slot_id);
alter table public.os_interview_votes enable row level security;

-- ── Candidate columns ────────────────────────────────────────────────────────────────────────────────────────────
alter table public.os_recruitment_candidates
  add column if not exists assigned_division_id text references public.os_divisions (id),
  add column if not exists phase1_status text not null default 'unknown',
  add column if not exists phase1_note text,
  add column if not exists whatsapp_status text not null default 'unknown',
  add column if not exists availability_note text,
  add column if not exists availability_submitted_at timestamptz,
  add column if not exists no_slot_works boolean not null default false,
  add column if not exists interview_slot_id uuid references public.os_interview_slots (id) on delete set null,
  add column if not exists interview_status text not null default 'none',
  add column if not exists interview_kind text,
  add column if not exists alt_arrangement text,
  add column if not exists comms jsonb not null default '{}'::jsonb;
do $$ begin
  alter table public.os_recruitment_candidates add constraint os_rc_phase1_status
    check (phase1_status in ('unknown', 'confirmed', 'cannot_attend', 'attended', 'absent'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.os_recruitment_candidates add constraint os_rc_whatsapp_status check (whatsapp_status in ('unknown', 'joined', 'not_joined'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.os_recruitment_candidates add constraint os_rc_interview_status
    check (interview_status in ('none', 'proposed', 'confirmed', 'completed', 'missed'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.os_recruitment_candidates add constraint os_rc_interview_kind check (interview_kind is null or interview_kind in ('group', 'individual', 'video'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.os_recruitment_candidates add constraint os_rc_text_lengths check (
    coalesce(length(phase1_note), 0) <= 500 and coalesce(length(availability_note), 0) <= 500 and coalesce(length(alt_arrangement), 0) <= 500);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.os_recruitment_candidates add constraint os_rc_comms_object check (jsonb_typeof(comms) = 'object');
exception when duplicate_object then null; end $$;
create index if not exists os_rc_assigned_division on public.os_recruitment_candidates (assigned_division_id);
grant update (assigned_division_id, phase1_status, phase1_note, whatsapp_status, interview_slot_id, interview_status, interview_kind,
  alt_arrangement, comms) on public.os_recruitment_candidates to authenticated;

-- A candidate can only be placed in an interview slot of their own division; placing them records the slot's kind.
create or replace function public.os_rc_interview_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare x public.os_interview_slots;
begin
  if new.interview_slot_id is distinct from old.interview_slot_id then
    if new.interview_slot_id is null then
      if new.interview_status in ('proposed', 'confirmed') then new.interview_status := 'none'; end if;
    else
      select * into x from public.os_interview_slots where id = new.interview_slot_id;
      if x.division_id is distinct from new.assigned_division_id then
        raise exception 'That interview slot belongs to another division' using errcode = '23514';
      end if;
      if x.status = 'cancelled' then raise exception 'That interview slot is cancelled' using errcode = '23514'; end if;
      new.interview_kind := coalesce(new.interview_kind, x.kind);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists os_rc_interview_guard on public.os_recruitment_candidates;
create trigger os_rc_interview_guard before update on public.os_recruitment_candidates
  for each row execute function public.os_rc_interview_guard();

-- ── Interview evaluation fields ──────────────────────────────────────────────────────────────────────────────────
alter table public.os_recruitment_evaluations
  add column if not exists strengths text,
  add column if not exists concerns text,
  add column if not exists suggested_division_id text references public.os_divisions (id);
do $$ begin
  alter table public.os_recruitment_evaluations add constraint os_re_text_lengths
    check (coalesce(length(strengths), 0) <= 2000 and coalesce(length(concerns), 0) <= 2000);
exception when duplicate_object then null; end $$;
grant insert (strengths, concerns, suggested_division_id), update (strengths, concerns, suggested_division_id)
  on public.os_recruitment_evaluations to authenticated;

-- ── Access helpers ───────────────────────────────────────────────────────────────────────────────────────────────
-- Divisions the signed-in person manages.
create or replace function public.os_recruitment_my_divisions() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(d.division_id), '{}') from public.os_person_divisions d
  join public.os_people p on p.id = d.person_id
  where d.person_id = public.os_current_person() and d.is_manager and p.status = 'active'
$$;
revoke all on function public.os_recruitment_my_divisions() from public, anon;
grant execute on function public.os_recruitment_my_divisions() to authenticated;

-- Recruitment admins: founders, the People division's manager (DIV-05), and 'recruitment' edit grants.
create or replace function public.os_recruitment_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_recruitment_access('edit') and (
    public.os_is_founder()
    or exists (select 1 from public.os_people p where p.id = public.os_current_person() and p.status = 'active' and p.org_role = 'founder')
    or 'DIV-05' = any(public.os_recruitment_my_divisions())
    or exists (select 1 from public.os_grants g
               where g.person_id = public.os_current_person() and g.resource_type = 'recruitment' and g.level = 'edit'
                 and g.resource_id in ('2027', 'ALL') and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())))
$$;
revoke all on function public.os_recruitment_admin() from public, anon;
grant execute on function public.os_recruitment_admin() to authenticated;

-- May the signed-in person see this candidate's evaluations and team notes?
create or replace function public.os_recruitment_sees_assessments(p_app uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_recruitment_admin()
      or (public.os_recruitment_access('view') and exists (
            select 1 from public.os_recruitment_candidates c
            where c.application_id = p_app and c.assigned_division_id = any(public.os_recruitment_my_divisions())))
      or exists (select 1 from public.os_people p where p.id = public.os_current_person() and p.status = 'active' and p.org_role <> 'founder'
                 and not exists (select 1 from public.os_person_divisions d where d.person_id = p.id and d.is_manager)
                 and public.os_recruitment_access('view'))
$$;
revoke all on function public.os_recruitment_sees_assessments(uuid) from public, anon;
grant execute on function public.os_recruitment_sees_assessments(uuid) to authenticated;

drop policy if exists os_recruitment_evaluations_read on public.os_recruitment_evaluations;
create policy os_recruitment_evaluations_read on public.os_recruitment_evaluations for select to authenticated
  using (author_person_id = (select public.os_current_person()) or public.os_recruitment_sees_assessments(application_id));
drop policy if exists os_recruitment_notes_read on public.os_recruitment_notes;
create policy os_recruitment_notes_read on public.os_recruitment_notes for select to authenticated
  using (author_person_id = (select public.os_current_person())
         or (visibility = 'team' and public.os_recruitment_sees_assessments(application_id)));

-- ── Slots and votes: policies ────────────────────────────────────────────────────────────────────────────────────
create or replace function public.os_interview_slots_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person();
begin
  if tg_op = 'INSERT' then
    new.created_by := me; new.created_at := now(); new.manager_person_id := coalesce(new.manager_person_id, me);
  else
    new.created_by := old.created_by; new.created_at := old.created_at; new.cohort := old.cohort;
  end if;
  new.updated_at := now();
  if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status <> 'confirmed') then new.published_at := now(); end if;
  if not exists (select 1 from public.os_person_divisions d join public.os_people p on p.id = d.person_id
                 where d.person_id = new.manager_person_id and d.division_id = new.division_id and p.status = 'active')
     and not exists (select 1 from public.os_people p where p.id = new.manager_person_id and p.status = 'active' and p.org_role = 'founder') then
    raise exception 'The interviewer must be an active member of that division (or a founder)' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists os_interview_slots_write on public.os_interview_slots;
create trigger os_interview_slots_write before insert or update on public.os_interview_slots
  for each row execute function public.os_interview_slots_write();

grant select, insert (division_id, role_label, starts_at, duration_minutes, timezone, max_candidates, kind, notes, meeting_url, status, manager_person_id),
  update (role_label, starts_at, duration_minutes, timezone, max_candidates, kind, notes, meeting_url, status, manager_person_id), delete
  on public.os_interview_slots to authenticated;
drop policy if exists os_interview_slots_read on public.os_interview_slots;
create policy os_interview_slots_read on public.os_interview_slots for select to authenticated
  using ((select public.os_recruitment_access('view')));
drop policy if exists os_interview_slots_insert on public.os_interview_slots;
create policy os_interview_slots_insert on public.os_interview_slots for insert to authenticated
  with check ((select public.os_recruitment_access('edit')) and ((select public.os_recruitment_admin()) or division_id = any(public.os_recruitment_my_divisions())));
drop policy if exists os_interview_slots_update on public.os_interview_slots;
create policy os_interview_slots_update on public.os_interview_slots for update to authenticated
  using ((select public.os_recruitment_admin()) or division_id = any(public.os_recruitment_my_divisions()))
  with check ((select public.os_recruitment_admin()) or division_id = any(public.os_recruitment_my_divisions()));
drop policy if exists os_interview_slots_delete on public.os_interview_slots;
create policy os_interview_slots_delete on public.os_interview_slots for delete to authenticated
  using (((select public.os_recruitment_admin()) or division_id = any(public.os_recruitment_my_divisions()))
         and not exists (select 1 from public.os_recruitment_candidates c where c.interview_slot_id = os_interview_slots.id));

grant select on public.os_interview_votes to authenticated;
drop policy if exists os_interview_votes_read on public.os_interview_votes;
create policy os_interview_votes_read on public.os_interview_votes for select to authenticated
  using ((select public.os_recruitment_access('view')));

grant select on public.os_recruitment_settings to authenticated;
drop policy if exists os_recruitment_settings_read on public.os_recruitment_settings;
create policy os_recruitment_settings_read on public.os_recruitment_settings for select to authenticated using (true);
grant update (availability_opens_at, availability_closes_at) on public.os_recruitment_settings to authenticated;
drop policy if exists os_recruitment_settings_update on public.os_recruitment_settings;
create policy os_recruitment_settings_update on public.os_recruitment_settings for update to authenticated
  using ((select public.os_recruitment_admin())) with check ((select public.os_recruitment_admin()));

-- Two new notification kinds and one entity type, appended to whatever the current check lists allow.
do $$
declare def text;
begin
  select pg_get_constraintdef(oid) into def from pg_constraint where conname = 'os_notifications_kind_check' and conrelid = 'public.os_notifications'::regclass;
  if def is not null and position('interview_published' in def) = 0 and right(def, 4) = ']))' || ')' then
    execute 'alter table public.os_notifications drop constraint os_notifications_kind_check';
    execute 'alter table public.os_notifications add constraint os_notifications_kind_check '
      || left(def, length(def) - 4) || ', ''interview_published''::text, ''interview_availability''::text])))';
  end if;
  select pg_get_constraintdef(oid) into def from pg_constraint where conname = 'os_notifications_entity_type_check' and conrelid = 'public.os_notifications'::regclass;
  if def is not null and position('interview_slot' in def) = 0 and right(def, 4) = ']))' || ')' then
    execute 'alter table public.os_notifications drop constraint os_notifications_entity_type_check';
    execute 'alter table public.os_notifications add constraint os_notifications_entity_type_check '
      || left(def, length(def) - 4) || ', ''interview_slot''::text, ''recruitment''::text])))';
  end if;
end $$;

-- ── Notifications for staff (deduplicated by key) ────────────────────────────────────────────────────────────────
-- Schedule published: tell the slot's interviewer once per slot.
create or replace function public.os_interview_slot_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status is distinct from 'confirmed') then
    perform public.os_notify(new.manager_person_id, 'interview_published', 'interview_slot', new.id::text,
      'Interview schedule published', 'Your group interview at ' || to_char(new.starts_at at time zone new.timezone, 'Dy DD Mon HH24:MI') || ' is confirmed.',
      'interview-published:' || new.id::text);
  end if;
  return null;
end $$;
drop trigger if exists os_interview_slot_notify on public.os_interview_slots;
create trigger os_interview_slot_notify after insert or update on public.os_interview_slots
  for each row execute function public.os_interview_slot_notify();

-- Ask every active division manager to add availability (idempotent: one notification per manager).
create or replace function public.os_recruitment_request_availability() returns int
language plpgsql security definer set search_path = '' as $$
declare n int := 0; r record;
begin
  if not public.os_recruitment_admin() then raise exception 'Only recruitment admins can do this' using errcode = '42501'; end if;
  for r in select distinct d.person_id from public.os_person_divisions d join public.os_people p on p.id = d.person_id
           where d.is_manager and p.status = 'active'
             and d.division_id in (select distinct assigned_division_id from public.os_recruitment_candidates where assigned_division_id is not null) loop
    perform public.os_notify(r.person_id, 'interview_availability', 'recruitment', '2027',
      'Add your interview availability', 'Associate interviews run 8–12 Dec. Add the times you can interview in Recruitment → Interviews by Sun 6 Dec.',
      'interview-availability-2027:' || r.person_id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.os_recruitment_request_availability() from public, anon;
grant execute on function public.os_recruitment_request_availability() to authenticated;

-- ── Applicant side ───────────────────────────────────────────────────────────────────────────────────────────────
-- The signed-in applicant's own journey: status, allocated division, slots of their division (times only, never
-- other applicants), their votes, their confirmed interview and the onboarding checklist. Nothing internal.
create or replace function public.my_recruitment_journey() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  a public.career_applications; c public.os_recruitment_candidates; s public.os_recruitment_settings;
  v_div jsonb; v_slots jsonb; v_votes jsonb; v_interview jsonb; v_check jsonb; mp record; v_conn int := 0;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select * into a from public.career_applications where cohort = '2027' and user_id = v_uid;
  if not found then return null; end if;
  select * into c from public.os_recruitment_candidates where application_id = a.id;
  select * into s from public.os_recruitment_settings where cohort = '2027';
  if c.assigned_division_id is not null and c.stage in ('interview', 'final_evaluation', 'accepted') then
    select jsonb_build_object('id', d.id, 'name', d.name) into v_div from public.os_divisions d where d.id = c.assigned_division_id;
    select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'starts_at', x.starts_at, 'duration_minutes', x.duration_minutes,
             'timezone', x.timezone, 'kind', x.kind, 'role_label', x.role_label) order by x.starts_at), '[]'::jsonb)
      into v_slots from public.os_interview_slots x
      where x.cohort = '2027' and x.division_id = c.assigned_division_id and x.status in ('open', 'proposed') and x.starts_at > now();
    select coalesce(jsonb_agg(v.slot_id), '[]'::jsonb) into v_votes from public.os_interview_votes v where v.application_id = a.id;
    if c.interview_status in ('confirmed', 'completed') and c.interview_slot_id is not null then
      select jsonb_build_object('starts_at', x.starts_at, 'duration_minutes', x.duration_minutes, 'timezone', x.timezone,
               'kind', coalesce(c.interview_kind, x.kind), 'meeting_url', x.meeting_url, 'status', c.interview_status)
        into v_interview from public.os_interview_slots x where x.id = c.interview_slot_id and x.status = 'confirmed';
    end if;
  end if;
  select mp2.display_name, mp2.bio, mp2.country, mp2.onboarding_completed_at, mp2.is_public, coalesce(mp2.connect_discoverable, false) as discoverable
    into mp from public.member_profiles mp2 where mp2.user_id = v_uid;
  begin
    select count(*) into v_conn from public.connect_connections cc where cc.user_a = v_uid or cc.user_b = v_uid;
  exception when others then v_conn := 0; end;
  v_check := jsonb_build_object(
    'account', true,
    'profile', mp.display_name is not null and coalesce(length(trim(mp.bio)), 0) > 0 and mp.country is not null,
    'onboarding', mp.onboarding_completed_at is not null,
    'directory_public', coalesce(mp.is_public, false),
    'connect_public', coalesce(mp.discoverable, false),
    'connections', v_conn);
  return jsonb_build_object(
    'application_id', a.id, 'status', a.status, 'stage', c.stage, 'division', v_div,
    'phase1_status', c.phase1_status, 'whatsapp_status', c.whatsapp_status,
    'availability', jsonb_build_object('opens_at', s.availability_opens_at, 'closes_at', s.availability_closes_at,
        'open', now() between s.availability_opens_at and s.availability_closes_at,
        'submitted_at', c.availability_submitted_at, 'note', c.availability_note, 'no_slot_works', c.no_slot_works),
    'slots', coalesce(v_slots, '[]'::jsonb), 'votes', coalesce(v_votes, '[]'::jsonb),
    'interview', v_interview, 'interview_status', c.interview_status, 'alt_arrangement', c.alt_arrangement,
    'checklist', v_check);
end $$;
revoke all on function public.my_recruitment_journey() from public, anon;
grant execute on function public.my_recruitment_journey() to authenticated;

-- Save the applicant's availability: replaces their votes with the given slots of their own division.
create or replace function public.set_my_interview_availability(p_slots uuid[], p_note text, p_none boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); a_id uuid; c public.os_recruitment_candidates; s public.os_recruitment_settings; n int;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select id into a_id from public.career_applications where cohort = '2027' and user_id = v_uid;
  if a_id is null then raise exception 'no_application' using errcode = '42501'; end if;
  select * into c from public.os_recruitment_candidates where application_id = a_id;
  if c.stage is distinct from 'interview' or c.assigned_division_id is null then raise exception 'not_shortlisted' using errcode = '42501'; end if;
  select * into s from public.os_recruitment_settings where cohort = '2027';
  if now() < s.availability_opens_at or now() > s.availability_closes_at then raise exception 'availability_closed' using errcode = '22023'; end if;
  if length(coalesce(p_note, '')) > 500 then raise exception 'note_too_long' using errcode = '22023'; end if;
  p_slots := coalesce(p_slots, '{}');
  if exists (select 1 from unnest(p_slots) u(id) left join public.os_interview_slots x on x.id = u.id
             where x.id is null or x.division_id <> c.assigned_division_id or x.status not in ('open', 'proposed') or x.cohort <> '2027') then
    raise exception 'invalid_slot' using errcode = '22023';
  end if;
  delete from public.os_interview_votes where application_id = a_id and not (slot_id = any(p_slots));
  insert into public.os_interview_votes (application_id, slot_id) select a_id, u.id from unnest(p_slots) u(id) on conflict do nothing;
  get diagnostics n = row_count;
  update public.os_recruitment_candidates set availability_note = nullif(trim(p_note), ''), no_slot_works = coalesce(p_none, false) and cardinality(p_slots) = 0,
    availability_submitted_at = now() where application_id = a_id;
  return jsonb_build_object('ok', true, 'slots', cardinality(p_slots));
end $$;
revoke all on function public.set_my_interview_availability(uuid[], text, boolean) from public, anon;
grant execute on function public.set_my_interview_availability(uuid[], text, boolean) to authenticated;

-- Onboarding checklist for the recruitment team: booleans only, never the profile itself.
create or replace function public.os_recruitment_onboarding() returns table (application_id uuid, profile boolean, directory_public boolean, connect_public boolean, connections int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.os_recruitment_access('view') then return; end if;
  return query
    select a.id,
      (mp.display_name is not null and coalesce(length(trim(mp.bio)), 0) > 0 and mp.country is not null),
      coalesce(mp.is_public, false), coalesce(mp.connect_discoverable, false),
      (select count(*)::int from public.connect_connections cc where cc.user_a = a.user_id or cc.user_b = a.user_id)
    from public.career_applications a
    left join public.member_profiles mp on mp.user_id = a.user_id
    where a.cohort = '2027' and a.user_id is not null;
end $$;
revoke all on function public.os_recruitment_onboarding() from public, anon;
grant execute on function public.os_recruitment_onboarding() to authenticated;

-- ── Recruitment guides (private bucket) ──────────────────────────────────────────────────────────────────────────
-- internal/… (People operations guide, gap analysis): recruitment admins only. team/… (division manager guide): the
-- recruitment team. The applicant guide is public (public-asset bucket). Files are uploaded with the service key.
do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('recruitment-docs', 'recruitment-docs', false, 10485760, array['application/pdf'])
  on conflict (id) do nothing;
  drop policy if exists "recruitment_docs_read" on storage.objects;
  execute $p$create policy "recruitment_docs_read" on storage.objects for select to authenticated using (
    bucket_id = 'recruitment-docs' and (
      (name like 'internal/%' and public.os_recruitment_admin())
      or (name like 'team/%' and public.os_recruitment_access('view'))))$p$;
end $$;
