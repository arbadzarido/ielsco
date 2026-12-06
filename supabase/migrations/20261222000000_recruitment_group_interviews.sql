-- Associate recruitment 2027: standard group interview system (founder brief, 6 Dec 2026).
-- Builds on 20261221000000 (slots, votes, candidate phase-2 fields); no parallel system.
--   * Group sessions: at most 6 candidates and 45 minutes (Zoom breakout rooms); slots can be tied to one role.
--   * Candidates get an allocated role inside their division and a case-study variant (unique within a session).
--   * Interview evaluations: six weighted criteria scored 1–5 and four recommendations.
--   * Video interview alternative: People records it with the candidate's own case; the applicant submits a private
--     link through the dashboard before the deadline (set_my_video_interview()).
--   * Revised dates (managers had not added times by 6 Dec): applicants choose slots until Tue 8 Dec 12:00 WIB,
--     videos are due Sat 12 Dec 23:59 WIB.
-- Additive and idempotent. Existing slots keep working (none exceed the new limits at the time of writing).

-- ── Slots ────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.os_interview_slots add column if not exists role_key text;
alter table public.os_interview_slots alter column duration_minutes set default 45;
do $$ begin
  alter table public.os_interview_slots drop constraint if exists os_interview_slots_max_candidates_check;
  alter table public.os_interview_slots add constraint os_interview_slots_max_candidates_check check (max_candidates between 1 and 6);
exception when check_violation then raise notice 'existing slot above 6 candidates; limit not applied'; end $$;
do $$ begin
  alter table public.os_interview_slots add constraint os_interview_slots_group_45 check (kind <> 'group' or duration_minutes <= 45);
exception when duplicate_object then null; when check_violation then raise notice 'existing group slot above 45 minutes'; end $$;
do $$ begin
  alter table public.os_interview_slots add constraint os_interview_slots_role_key_check check (role_key is null or role_key ~ '^[a-z_]{3,40}$');
exception when duplicate_object then null; end $$;
grant insert (role_key), update (role_key) on public.os_interview_slots to authenticated;

-- ── Candidates ───────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.os_recruitment_candidates
  add column if not exists assigned_role text,
  add column if not exists case_index int,
  add column if not exists video_case text,
  add column if not exists video_url text,
  add column if not exists video_submitted_at timestamptz;
do $$ begin
  alter table public.os_recruitment_candidates add constraint os_rc_role_case check (
    (assigned_role is null or assigned_role ~ '^[a-z_]{3,40}$') and (case_index is null or case_index between 0 and 50)
    and coalesce(length(video_case), 0) <= 600 and (video_url is null or (video_url ~ '^https://[^\s]+$' and length(video_url) between 12 and 500)));
exception when duplicate_object then null; end $$;
grant update (assigned_role, case_index, video_case) on public.os_recruitment_candidates to authenticated;

-- ── Evaluations ──────────────────────────────────────────────────────────────────────────────────────────────────
do $$ begin
  alter table public.os_recruitment_evaluations drop constraint if exists os_recruitment_evaluations_recommendation_check;
  alter table public.os_recruitment_evaluations add constraint os_recruitment_evaluations_recommendation_check check (recommendation in
    ('advance', 'hold', 'decline', 'strongly_recommended', 'recommended', 'further_consideration', 'not_recommended'));
end $$;

-- ── Settings and revised dates ───────────────────────────────────────────────────────────────────────────────────
alter table public.os_recruitment_settings add column if not exists video_closes_at timestamptz;
update public.os_recruitment_settings
   set availability_closes_at = greatest(availability_closes_at, '2026-12-08T12:00:00+07:00'),
       video_closes_at = coalesce(video_closes_at, '2026-12-12T23:59:00+07:00'), updated_at = now()
 where cohort = '2027';
grant update (video_closes_at) on public.os_recruitment_settings to authenticated;

-- ── Applicant side ───────────────────────────────────────────────────────────────────────────────────────────────
-- The journey now also returns the allocated role and, for a video interview, the candidate's own case and deadline.
create or replace function public.my_recruitment_journey() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  a public.career_applications; c public.os_recruitment_candidates; s public.os_recruitment_settings;
  v_div jsonb; v_slots jsonb; v_votes jsonb; v_interview jsonb; v_check jsonb; v_video jsonb; mp record; v_conn int := 0;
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
      where x.cohort = '2027' and x.division_id = c.assigned_division_id and x.status in ('open', 'proposed') and x.starts_at > now()
        and (x.role_key is null or x.role_key = c.assigned_role);
    select coalesce(jsonb_agg(v.slot_id), '[]'::jsonb) into v_votes from public.os_interview_votes v where v.application_id = a.id;
    if c.interview_status in ('confirmed', 'completed') and c.interview_slot_id is not null then
      select jsonb_build_object('starts_at', x.starts_at, 'duration_minutes', x.duration_minutes, 'timezone', x.timezone,
               'kind', coalesce(c.interview_kind, x.kind), 'meeting_url', x.meeting_url, 'status', c.interview_status)
        into v_interview from public.os_interview_slots x where x.id = c.interview_slot_id and x.status = 'confirmed';
    end if;
    if c.interview_kind = 'video' and c.video_case is not null then
      v_video := jsonb_build_object('case', c.video_case, 'closes_at', s.video_closes_at, 'open', now() <= coalesce(s.video_closes_at, now()),
        'submitted_at', c.video_submitted_at, 'url', c.video_url);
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
    'application_id', a.id, 'status', a.status, 'stage', c.stage, 'division', v_div, 'role', c.assigned_role,
    'phase1_status', c.phase1_status, 'whatsapp_status', c.whatsapp_status,
    'availability', jsonb_build_object('opens_at', s.availability_opens_at, 'closes_at', s.availability_closes_at,
        'open', now() between s.availability_opens_at and s.availability_closes_at,
        'submitted_at', c.availability_submitted_at, 'note', c.availability_note, 'no_slot_works', c.no_slot_works),
    'slots', coalesce(v_slots, '[]'::jsonb), 'votes', coalesce(v_votes, '[]'::jsonb),
    'interview', v_interview, 'interview_status', c.interview_status, 'alt_arrangement', c.alt_arrangement,
    'video', v_video, 'checklist', v_check);
end $$;
revoke all on function public.my_recruitment_journey() from public, anon;
grant execute on function public.my_recruitment_journey() to authenticated;

-- Votes are limited to slots of the candidate's division and, where a slot is tied to a role, their role.
create or replace function public.set_my_interview_availability(p_slots uuid[], p_note text, p_none boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); a_id uuid; c public.os_recruitment_candidates; s public.os_recruitment_settings;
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
             where x.id is null or x.division_id <> c.assigned_division_id or x.status not in ('open', 'proposed') or x.cohort <> '2027'
                or (x.role_key is not null and x.role_key is distinct from c.assigned_role)) then
    raise exception 'invalid_slot' using errcode = '22023';
  end if;
  delete from public.os_interview_votes where application_id = a_id and not (slot_id = any(p_slots));
  insert into public.os_interview_votes (application_id, slot_id) select a_id, u.id from unnest(p_slots) u(id) on conflict do nothing;
  update public.os_recruitment_candidates set availability_note = nullif(trim(p_note), ''), no_slot_works = coalesce(p_none, false) and cardinality(p_slots) = 0,
    availability_submitted_at = now() where application_id = a_id;
  return jsonb_build_object('ok', true, 'slots', cardinality(p_slots));
end $$;
revoke all on function public.set_my_interview_availability(uuid[], text, boolean) from public, anon;
grant execute on function public.set_my_interview_availability(uuid[], text, boolean) to authenticated;

-- The applicant submits a private link to their video interview (e.g. a Google Drive file shared with
-- careers@ielsco.com). Only when People has recorded a video interview for them, and before the deadline.
create or replace function public.set_my_video_interview(p_url text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); a_id uuid; c public.os_recruitment_candidates; s public.os_recruitment_settings;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select id into a_id from public.career_applications where cohort = '2027' and user_id = v_uid;
  if a_id is null then raise exception 'no_application' using errcode = '42501'; end if;
  select * into c from public.os_recruitment_candidates where application_id = a_id;
  if c.stage is distinct from 'interview' or c.interview_kind is distinct from 'video' or c.video_case is null then raise exception 'no_video_interview' using errcode = '42501'; end if;
  select * into s from public.os_recruitment_settings where cohort = '2027';
  if s.video_closes_at is not null and now() > s.video_closes_at then raise exception 'video_closed' using errcode = '22023'; end if;
  p_url := trim(coalesce(p_url, ''));
  if p_url !~ '^https://[^\s]+$' or length(p_url) not between 12 and 500 then raise exception 'invalid_url' using errcode = '22023'; end if;
  update public.os_recruitment_candidates set video_url = p_url, video_submitted_at = now() where application_id = a_id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.set_my_video_interview(text) from public, anon;
grant execute on function public.set_my_video_interview(text) to authenticated;

-- Ratings: screening keeps its words (strong … not applicable) on the original seven criteria; interview evaluations
-- use the six rubric criteria scored 1–5 (the phase-2 word criteria stay readable for anything already saved).
create or replace function public.os_recruitment_evaluations_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text; v text;
begin
  if tg_op = 'INSERT' then
    new.author_person_id := public.os_current_person(); new.created_at := now();
  else
    new.author_person_id := old.author_person_id; new.application_id := old.application_id; new.kind := old.kind; new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  for k, v in select key, value #>> '{}' from jsonb_each(new.ratings) loop
    if new.kind = 'interview' and k in ('motivation_alignment', 'communication', 'role_understanding', 'problem_solving', 'ownership', 'commitment') and v in ('1', '2', '3', '4', '5') then
      continue;
    end if;
    if k not in ('cv_quality', 'portfolio_quality', 'relevant_experience', 'communication', 'motivation', 'role_fit', 'campaign_compliance',
                 'motivation_alignment', 'division_understanding', 'skills_potential', 'ownership', 'collaboration', 'learning_mindset', 'commitment') then
      raise exception 'Unknown evaluation criterion %', k using errcode = '23514';
    end if;
    if v not in ('strong', 'adequate', 'weak', 'not_applicable') then
      raise exception 'Ratings are strong, adequate, weak or not applicable (interview rubric: 1–5)' using errcode = '23514';
    end if;
  end loop;
  return new;
end $$;
