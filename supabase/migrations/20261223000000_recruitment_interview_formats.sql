-- Associate recruitment 2027: two equal interview formats (founder brief, 8 Dec 2026).
-- Builds on 20261221000000 and 20261222000000; no parallel system.
--   * Every shortlisted candidate chooses their format in the dashboard: a live group interview (Zoom, max 6, 45 min)
--     or an individual video interview (max 7 minutes). Same rubric, same weight; no reason needed.
--   * Video interviews: personalised question sheet (role question + the candidate's own case). The case is revealed
--     only to that candidate, only after they choose video; revealing it fixes the format (so nobody sees a case before
--     a live session). The video is uploaded to a private bucket in parts of at most 45 MB (the project's per-object
--     limit is 50 MB; parts concatenate byte for byte into the original file, up to 250 MB) and submitted only after
--     the database confirms every part is stored.
--   * Reviewers (recruitment admins and the candidate's division managers) open videos through short signed links.
--   * Interview evaluations record the format they assessed, and every save is kept in a history table.
--   * Dates (founder, 8 Dec): group slot choice extended to Wed 9 Dec 12:00 WIB; videos due Mon 14 Dec 23:59 WIB.
-- Additive and idempotent.

-- ── Candidates ───────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.os_recruitment_candidates
  add column if not exists interview_format text,
  add column if not exists format_chosen_at timestamptz,
  add column if not exists video_case_revealed_at timestamptz,
  add column if not exists video_upload jsonb,
  add column if not exists video_review_started_at timestamptz,
  add column if not exists attendance_confirmed_at timestamptz;
do $$ begin
  alter table public.os_recruitment_candidates add constraint os_rc_interview_format
    check ((interview_format is null or interview_format in ('group', 'video')) and (video_upload is null or jsonb_typeof(video_upload) = 'object'));
exception when duplicate_object then null; end $$;
grant update (interview_format, video_review_started_at) on public.os_recruitment_candidates to authenticated;

-- Candidates who already ticked group slots chose the group format; a video interview arranged by People is video.
update public.os_recruitment_candidates c
   set interview_format = 'group', format_chosen_at = coalesce(c.availability_submitted_at, now())
 where c.interview_format is null and c.interview_kind is distinct from 'video'
   and exists (select 1 from public.os_interview_votes v where v.application_id = c.application_id);
update public.os_recruitment_candidates set interview_format = 'video', format_chosen_at = coalesce(format_chosen_at, now())
 where interview_format is null and interview_kind = 'video';

-- ── Case bank (the same six cases per role as src/lib/os/interview-bank.ts; tests compare them) ─────────────────────
create table if not exists public.os_interview_cases (
  role_key text not null check (role_key ~ '^[a-z_]{3,40}$'),
  idx      int  not null check (idx between 0 and 50),
  body     text not null check (length(body) between 10 and 600),
  primary key (role_key, idx)
);
alter table public.os_interview_cases enable row level security;
drop policy if exists os_interview_cases_read on public.os_interview_cases;
create policy os_interview_cases_read on public.os_interview_cases for select to authenticated using (public.os_recruitment_access('view'));
revoke all on public.os_interview_cases from anon;
revoke insert, update, delete on public.os_interview_cases from authenticated;
grant select on public.os_interview_cases to authenticated;
insert into public.os_interview_cases (role_key, idx, body) values
  ('project_manager', 0, 'A project has six overdue tasks and none of them has a clear PIC. The event is in 10 days. What do you do first?'),
  ('project_manager', 1, 'The GIF delegate kit must be ready in 5 days, but the designer is sick and the printer needs 3 days. How do you rescue the timeline?'),
  ('project_manager', 2, 'Your manager asks for a project update in 30 minutes, but half the team hasn''t updated their tasks in Company OS. What do you send?'),
  ('project_manager', 3, 'A partner moves a webinar forward by one week. Which three things would you check or change first in the plan?'),
  ('project_manager', 4, 'Two volunteers both believe they own the same task and have done duplicate work. How do you sort it out and prevent it next time?'),
  ('project_manager', 5, 'A weekly meeting keeps overrunning by 30 minutes and decisions aren''t written down. What would you change from next week?'),
  ('delegate_experience', 0, 'A delegate says their passport expires two months after the trip and they''re worried. How do you respond and what do you check?'),
  ('delegate_experience', 1, 'Ten delegates haven''t submitted a required form and the deadline is tomorrow. What do you do today?'),
  ('delegate_experience', 2, 'A delegate complains publicly in the group chat that nobody answered their email. How do you handle it?'),
  ('delegate_experience', 3, 'A delegate cancels two weeks before departure and asks about a refund. What are your first steps?'),
  ('delegate_experience', 4, 'Two delegates in the same room group have a conflict on day one of the programme. What do you do?'),
  ('delegate_experience', 5, 'The onboarding call link was wrong and half the delegates missed the first 15 minutes. How do you recover?'),
  ('social_growth', 0, 'An Instagram account has inconsistent reach and almost no organic growth. What would you prioritise in the next two weeks?'),
  ('social_growth', 1, 'Our Reels get views but very few new followers. What do you test first?'),
  ('social_growth', 2, 'Comments on our posts are mostly unanswered after 24 hours. How would you set up a simple routine to fix it?'),
  ('social_growth', 3, 'We want 500 new followers from Indonesian university students in a month. What three actions would you start with?'),
  ('social_growth', 4, 'A competitor''s post about scholarships gets ten times our engagement on the same topic. What do you learn from it, and what do you do?'),
  ('social_growth', 5, 'Our TikTok has 30 videos but no clear pattern of what works. How would you find out what to make more of?'),
  ('kol_ugc', 0, 'A KOL agreed to post on Friday but hasn''t posted and isn''t replying. The campaign launches Monday. What do you do?'),
  ('kol_ugc', 1, 'We have budget for either one big KOL or eight micro-creators. How do you decide?'),
  ('kol_ugc', 2, 'A UGC video is good but mentions a competitor''s product in the background. What do you do?'),
  ('kol_ugc', 3, 'Three creators sent content that all looks the same. How would you rewrite the brief for the next round?'),
  ('kol_ugc', 4, 'A KOL asks for double the fee after seeing the brief. How do you respond?'),
  ('kol_ugc', 5, 'After a campaign, sign-ups barely moved even though views were high. What would you investigate?'),
  ('graphic_designer', 0, 'A manager requests a design with an unclear brief and an urgent deadline. How do you handle it?'),
  ('graphic_designer', 1, 'You must make a 10-slide carousel in one day and you only have text, no photos. What''s your approach?'),
  ('graphic_designer', 2, 'Your design is approved, but the next day the founder asks for big changes two hours before posting. What do you do?'),
  ('graphic_designer', 3, 'Three people give you conflicting feedback on the same poster. How do you resolve it?'),
  ('graphic_designer', 4, 'You need to design an event identity that works on Instagram, a Zoom background and a printed banner. Where do you start?'),
  ('graphic_designer', 5, 'A teammate''s design breaks the brand guidelines and it''s going live in an hour. What do you do?'),
  ('people_development', 0, 'A manager reports that a team member keeps missing deadlines. How do you approach the situation?'),
  ('people_development', 1, 'Five new Associates joined last week and two haven''t opened Company OS yet. What do you do?'),
  ('people_development', 2, 'Feedback says onboarding was confusing because information was spread across many chats. What would you change?'),
  ('people_development', 3, 'An Associate wants to switch division after one month. How do you handle the request?'),
  ('people_development', 4, 'Engagement in the weekly team meeting has dropped to half the team. What would you try first?'),
  ('people_development', 5, 'Two Associates had a heated argument in a group chat. As People, what are your first steps?'),
  ('people_branding', 0, 'A new member joined the community but hasn''t said anything in two weeks. How would you welcome them back?'),
  ('people_branding', 1, 'We want a monthly ''Associate spotlight''. How would you pick the person and gather the story?'),
  ('people_branding', 2, 'An Associate shares a personal struggle in a group chat. How do you respond, publicly and privately?'),
  ('people_branding', 3, 'Our community survey got only 8 responses out of 300 members. What would you do differently next time?'),
  ('people_branding', 4, 'A spotlight post is ready, but the featured person now asks to remove a detail. What do you do?'),
  ('people_branding', 5, 'Members say the weekly Circle feels ''cliquey''. What would you try to make newcomers feel included?'),
  ('academic_partnerships', 0, 'A university international office showed interest but hasn''t replied for two weeks after our proposal. What''s your next step?'),
  ('academic_partnerships', 1, 'You have 3 days to list 20 suitable universities in Thailand for GIF. How do you approach it?'),
  ('academic_partnerships', 2, 'A lecturer wants to partner but says the university''s formal process takes three months. What would you do in the meantime?'),
  ('academic_partnerships', 3, 'Your first 15 outreach emails got no replies. What would you change?'),
  ('academic_partnerships', 4, 'A university asks for an MoU draft and you''ve never written one. What are your first steps?'),
  ('academic_partnerships', 5, 'Two universities from the same city want exclusive partnership with us. How do you handle it?'),
  ('media_partnerships', 0, 'A media partner agreed to promote our event but hasn''t posted, and the event is in 3 days. What do you do?'),
  ('media_partnerships', 1, 'You need 10 media partners for an event in two weeks and have none yet. Where do you start?'),
  ('media_partnerships', 2, 'A media partner asks for a paid fee, which we didn''t plan. How do you respond?'),
  ('media_partnerships', 3, 'After the event, a partner asks for a report we never prepared. What do you send?'),
  ('media_partnerships', 4, 'Two partners received different versions of the poster and one is outdated. How do you fix it?'),
  ('media_partnerships', 5, 'A partner''s audience reacted negatively to our post on their page. What are your next steps?'),
  ('corporate_partnerships', 0, 'A potential sponsor is interested but hasn''t replied after receiving our proposal. What''s your next step?'),
  ('corporate_partnerships', 1, 'A company asks for our audience numbers before a call, and some data is missing. What do you send?'),
  ('corporate_partnerships', 2, 'A sponsor''s deadline is in two days but our deck isn''t ready. What do you do?'),
  ('corporate_partnerships', 3, 'A company offers products (in-kind) instead of money. How do you evaluate the offer?'),
  ('corporate_partnerships', 4, 'You have 10 prospects and time for only 4 proposals this week. How do you choose?'),
  ('corporate_partnerships', 5, 'A sponsor complains their logo was too small on the event banner. How do you respond?'),
  ('content_writer', 0, 'A campaign gets good reach but very low engagement. What would you investigate and change in the copy?'),
  ('content_writer', 1, 'You must write a caption announcing GIF Thailand in under 100 words. What goes in, and in what order?'),
  ('content_writer', 2, 'A brief says ''make it fun'' but the topic is visa requirements. How do you approach it?'),
  ('content_writer', 3, 'Your article draft is 1,500 words; the editor wants 600 without losing key info. How do you cut it?'),
  ('content_writer', 4, 'Two content pillars (scholarships and English tips) compete for the same week. How would you plan the posts?'),
  ('content_writer', 5, 'A post you wrote has a factual mistake that a follower points out. What do you do?'),
  ('content_creator', 0, 'Our videos get views but almost no shares. What would you change in the next three videos?'),
  ('content_creator', 1, 'You must make a recap video of a Zoom event with only screen recordings. What''s your plan?'),
  ('content_creator', 2, 'A trend is going viral today, but the brand guidelines limit what we can post. How do you decide whether and how to join?'),
  ('content_creator', 3, 'You have one day to produce three short videos for a campaign launch. How do you plan it?'),
  ('content_creator', 4, 'A speaker in your video asks you to remove their face after it''s posted. What do you do?'),
  ('content_creator', 5, 'Feedback says our videos ''look too much like ads''. What would you change?')
on conflict (role_key, idx) do update set body = excluded.body;

-- The case text for one candidate (their stored video case, else the bank case for their role and case index).
create or replace function public.os_recruitment_case_for(p_role text, p_idx int) returns text
language sql stable security definer set search_path = '' as $$
  with n as (select count(*)::int as k from public.os_interview_cases where role_key = p_role)
  select x.body from public.os_interview_cases x, n
  where n.k > 0 and x.role_key = p_role and x.idx = ((coalesce(p_idx, 0) % n.k) + n.k) % n.k
$$;
revoke all on function public.os_recruitment_case_for(text, int) from public, anon, authenticated;

-- ── Settings: revised dates ──────────────────────────────────────────────────────────────────────────────────────
update public.os_recruitment_settings
   set availability_closes_at = greatest(availability_closes_at, '2026-12-09T12:00:00+07:00'),
       video_closes_at = greatest(coalesce(video_closes_at, '2026-12-14T23:59:00+07:00'), '2026-12-14T23:59:00+07:00'),
       updated_at = now()
 where cohort = '2027';

-- ── Private video storage ────────────────────────────────────────────────────────────────────────────────────────
-- Objects live at <application id>/<upload id>/part-NNN. The applicant writes only under their own application while
-- their format is video and before the deadline; reviewers read through os_recruitment_sees_assessments().
create or replace function public.os_recruitment_video_app(p_name text) returns uuid
language sql immutable set search_path = '' as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(p_name, '/', 1)::uuid end
$$;
grant execute on function public.os_recruitment_video_app(text) to authenticated;

create or replace function public.my_recruitment_video_path_ok(p_name text, p_write boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.career_applications a
    join public.os_recruitment_candidates c on c.application_id = a.id
    left join public.os_recruitment_settings s on s.cohort = '2027'
    where a.cohort = '2027' and a.user_id = (select auth.uid()) and a.id = public.os_recruitment_video_app(p_name)
      and p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/part-[0-9]{3}$'
      and (not p_write or (c.stage = 'interview' and c.interview_format = 'video' and c.video_case_revealed_at is not null
                           and now() <= coalesce(s.video_closes_at, now()))))
$$;
revoke all on function public.my_recruitment_video_path_ok(text, boolean) from public, anon;
grant execute on function public.my_recruitment_video_path_ok(text, boolean) to authenticated;

do $$ begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('recruitment-videos', 'recruitment-videos', false, 47185920, array['video/mp4', 'video/quicktime', 'video/x-m4v', 'application/octet-stream'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  drop policy if exists "recruitment_videos_read" on storage.objects;
  execute $p$create policy "recruitment_videos_read" on storage.objects for select to authenticated using (
    bucket_id = 'recruitment-videos' and (public.my_recruitment_video_path_ok(name, false)
      or public.os_recruitment_sees_assessments(public.os_recruitment_video_app(name))))$p$;
  drop policy if exists "recruitment_videos_insert" on storage.objects;
  execute $p$create policy "recruitment_videos_insert" on storage.objects for insert to authenticated with check (
    bucket_id = 'recruitment-videos' and public.my_recruitment_video_path_ok(name, true))$p$;
  drop policy if exists "recruitment_videos_update" on storage.objects;
  execute $p$create policy "recruitment_videos_update" on storage.objects for update to authenticated using (
    bucket_id = 'recruitment-videos' and public.my_recruitment_video_path_ok(name, true))$p$;
  drop policy if exists "recruitment_videos_delete" on storage.objects;
  execute $p$create policy "recruitment_videos_delete" on storage.objects for delete to authenticated using (
    bucket_id = 'recruitment-videos' and public.my_recruitment_video_path_ok(name, true))$p$;
end $$;

-- ── Applicant side ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.my_recruitment_journey() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  a public.career_applications; c public.os_recruitment_candidates; s public.os_recruitment_settings;
  v_div jsonb; v_slots jsonb; v_votes jsonb; v_interview jsonb; v_check jsonb; v_video jsonb; v_format jsonb; mp record; v_conn int := 0;
  v_fmt text; v_avail_open boolean; v_video_open boolean;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select * into a from public.career_applications where cohort = '2027' and user_id = v_uid;
  if not found then return null; end if;
  select * into c from public.os_recruitment_candidates where application_id = a.id;
  select * into s from public.os_recruitment_settings where cohort = '2027';
  v_avail_open := now() between s.availability_opens_at and s.availability_closes_at;
  v_video_open := now() <= coalesce(s.video_closes_at, now());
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
               'kind', coalesce(c.interview_kind, x.kind), 'meeting_url', x.meeting_url, 'status', c.interview_status,
               'attendance_confirmed_at', c.attendance_confirmed_at)
        into v_interview from public.os_interview_slots x where x.id = c.interview_slot_id and x.status = 'confirmed';
    end if;
    v_fmt := coalesce(c.interview_format, case when c.interview_kind = 'video' then 'video' end);
    v_format := jsonb_build_object('chosen', v_fmt, 'chosen_at', c.format_chosen_at,
      'can_choose_group', c.stage = 'interview' and v_avail_open and c.video_case_revealed_at is null and c.video_submitted_at is null
                          and c.interview_status is distinct from 'completed',
      'can_choose_video', c.stage = 'interview' and v_video_open and c.interview_status is distinct from 'completed',
      'locked', c.video_case_revealed_at is not null);
    if v_fmt = 'video' then
      v_video := jsonb_build_object(
        'case', case when c.video_case_revealed_at is not null then coalesce(c.video_case, public.os_recruitment_case_for(c.assigned_role, c.case_index)) end,
        'case_revealed_at', c.video_case_revealed_at, 'closes_at', s.video_closes_at, 'open', v_video_open,
        'submitted_at', c.video_submitted_at, 'url', c.video_url,
        'upload', case when c.video_upload is not null then jsonb_build_object('upload_id', c.video_upload ->> 'upload_id',
                    'parts', (c.video_upload ->> 'parts')::int, 'size', (c.video_upload ->> 'size')::bigint, 'name', c.video_upload ->> 'name',
                    'mime', c.video_upload ->> 'mime', 'duration', (c.video_upload ->> 'duration')::int) end,
        'under_review', c.video_review_started_at is not null);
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
        'open', v_avail_open, 'submitted_at', c.availability_submitted_at, 'note', c.availability_note, 'no_slot_works', c.no_slot_works),
    'slots', coalesce(v_slots, '[]'::jsonb), 'votes', coalesce(v_votes, '[]'::jsonb),
    'interview', v_interview, 'interview_status', c.interview_status, 'alt_arrangement', c.alt_arrangement,
    'format', v_format, 'video', v_video, 'video_closes_at', s.video_closes_at, 'checklist', v_check);
end $$;
revoke all on function public.my_recruitment_journey() from public, anon;
grant execute on function public.my_recruitment_journey() to authenticated;

-- Group slot votes only while the candidate's format is group (or not chosen yet).
create or replace function public.set_my_interview_availability(p_slots uuid[], p_note text, p_none boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); a_id uuid; c public.os_recruitment_candidates; s public.os_recruitment_settings;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select id into a_id from public.career_applications where cohort = '2027' and user_id = v_uid;
  if a_id is null then raise exception 'no_application' using errcode = '42501'; end if;
  select * into c from public.os_recruitment_candidates where application_id = a_id;
  if c.stage is distinct from 'interview' or c.assigned_division_id is null then raise exception 'not_shortlisted' using errcode = '42501'; end if;
  if c.interview_format = 'video' then raise exception 'video_format' using errcode = '22023'; end if;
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
    availability_submitted_at = now(), interview_format = 'group', format_chosen_at = coalesce(format_chosen_at, now())
   where application_id = a_id;
  return jsonb_build_object('ok', true, 'slots', cardinality(p_slots));
end $$;
revoke all on function public.set_my_interview_availability(uuid[], text, boolean) from public, anon;
grant execute on function public.set_my_interview_availability(uuid[], text, boolean) to authenticated;

-- Choose (or change) the interview format. Group: while slot choice is open and before the video case was opened.
-- Video: until the video deadline; leaving a proposed or confirmed group place frees it (managers see the change).
create or replace function public.set_my_interview_format(p_format text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); a_id uuid; c public.os_recruitment_candidates; s public.os_recruitment_settings;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select id into a_id from public.career_applications where cohort = '2027' and user_id = v_uid;
  if a_id is null then raise exception 'no_application' using errcode = '42501'; end if;
  select * into c from public.os_recruitment_candidates where application_id = a_id for update;
  if c.stage is distinct from 'interview' or c.assigned_division_id is null then raise exception 'not_shortlisted' using errcode = '42501'; end if;
  if c.interview_status = 'completed' then raise exception 'interview_done' using errcode = '22023'; end if;
  select * into s from public.os_recruitment_settings where cohort = '2027';
  if p_format = 'group' then
    if now() > s.availability_closes_at then raise exception 'availability_closed' using errcode = '22023'; end if;
    if c.video_case_revealed_at is not null or c.video_submitted_at is not null then raise exception 'format_locked' using errcode = '22023'; end if;
    update public.os_recruitment_candidates
       set interview_format = 'group', format_chosen_at = now(),
           interview_kind = case when interview_kind = 'video' then null else interview_kind end
     where application_id = a_id;
  elsif p_format = 'video' then
    if s.video_closes_at is not null and now() > s.video_closes_at then raise exception 'video_closed' using errcode = '22023'; end if;
    if c.interview_format is distinct from 'video' then
      delete from public.os_interview_votes where application_id = a_id;
      update public.os_recruitment_candidates
         set interview_format = 'video', format_chosen_at = now(), interview_kind = 'video', no_slot_works = false,
             interview_slot_id = null, interview_status = case when interview_status in ('proposed', 'confirmed') then 'none' else interview_status end,
             video_case = coalesce(video_case, public.os_recruitment_case_for(assigned_role, case_index))
       where application_id = a_id;
    end if;
  else
    raise exception 'invalid_format' using errcode = '22023';
  end if;
  return jsonb_build_object('ok', true, 'format', p_format);
end $$;
revoke all on function public.set_my_interview_format(text) from public, anon;
grant execute on function public.set_my_interview_format(text) to authenticated;

-- Open the personal case study (video format only). Opening it fixes the format: the case is never seen before a
-- live session.
create or replace function public.reveal_my_video_case() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); a_id uuid; c public.os_recruitment_candidates; s public.os_recruitment_settings; v_case text;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select id into a_id from public.career_applications where cohort = '2027' and user_id = v_uid;
  if a_id is null then raise exception 'no_application' using errcode = '42501'; end if;
  select * into c from public.os_recruitment_candidates where application_id = a_id for update;
  if c.stage is distinct from 'interview' or c.interview_format is distinct from 'video' then raise exception 'no_video_interview' using errcode = '42501'; end if;
  select * into s from public.os_recruitment_settings where cohort = '2027';
  if c.video_case_revealed_at is null and s.video_closes_at is not null and now() > s.video_closes_at then raise exception 'video_closed' using errcode = '22023'; end if;
  v_case := coalesce(c.video_case, public.os_recruitment_case_for(c.assigned_role, c.case_index));
  if v_case is null then raise exception 'no_case' using errcode = '22023'; end if;
  update public.os_recruitment_candidates set video_case = v_case, video_case_revealed_at = coalesce(video_case_revealed_at, now())
   where application_id = a_id;
  return jsonb_build_object('ok', true, 'case', v_case);
end $$;
revoke all on function public.reveal_my_video_case() from public, anon;
grant execute on function public.reveal_my_video_case() to authenticated;

-- Submit an uploaded video. Only succeeds when every part is in storage with the declared total size.
create or replace function public.submit_my_video(p_upload_id uuid, p_parts int, p_size bigint, p_name text, p_mime text, p_duration int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); a_id uuid; c public.os_recruitment_candidates; s public.os_recruitment_settings; n int; total bigint;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select id into a_id from public.career_applications where cohort = '2027' and user_id = v_uid;
  if a_id is null then raise exception 'no_application' using errcode = '42501'; end if;
  select * into c from public.os_recruitment_candidates where application_id = a_id for update;
  if c.stage is distinct from 'interview' or c.interview_format is distinct from 'video' or c.video_case_revealed_at is null then
    raise exception 'no_video_interview' using errcode = '42501';
  end if;
  select * into s from public.os_recruitment_settings where cohort = '2027';
  if s.video_closes_at is not null and now() > s.video_closes_at then raise exception 'video_closed' using errcode = '22023'; end if;
  if p_parts is null or p_parts not between 1 and 6 then raise exception 'invalid_parts' using errcode = '22023'; end if;
  if p_size is null or p_size not between 1 and 262144000 then raise exception 'too_large' using errcode = '22023'; end if;
  if p_mime is null or p_mime not in ('video/mp4', 'video/quicktime', 'video/x-m4v') then raise exception 'invalid_type' using errcode = '22023'; end if;
  if p_duration is null or p_duration not between 1 and 425 then raise exception 'too_long' using errcode = '22023'; end if;
  select count(*), coalesce(sum((o.metadata ->> 'size')::bigint), 0) into n, total from storage.objects o
   where o.bucket_id = 'recruitment-videos' and o.name like a_id::text || '/' || p_upload_id::text || '/part-%';
  if n <> p_parts or total <> p_size then raise exception 'upload_incomplete' using errcode = '22023'; end if;
  update public.os_recruitment_candidates
     set video_upload = jsonb_build_object('upload_id', p_upload_id, 'parts', p_parts, 'size', p_size,
           'name', left(coalesce(nullif(trim(p_name), ''), 'video'), 200), 'mime', p_mime, 'duration', p_duration),
         video_submitted_at = now(), video_url = null, video_review_started_at = null
   where application_id = a_id;
  return jsonb_build_object('ok', true, 'submitted_at', now());
end $$;
revoke all on function public.submit_my_video(uuid, int, bigint, text, text, int) from public, anon;
grant execute on function public.submit_my_video(uuid, int, bigint, text, text, int) to authenticated;

-- The applicant confirms they'll attend their published group interview.
create or replace function public.confirm_my_interview() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); a_id uuid;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select id into a_id from public.career_applications where cohort = '2027' and user_id = v_uid;
  update public.os_recruitment_candidates set attendance_confirmed_at = coalesce(attendance_confirmed_at, now())
   where application_id = a_id and interview_status = 'confirmed';
  if not found then raise exception 'no_confirmed_interview' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.confirm_my_interview() from public, anon;
grant execute on function public.confirm_my_interview() to authenticated;

-- ── Reviewers: mark a submitted video as under review (assigned managers can't update the candidate row directly) ──
create or replace function public.os_recruitment_video_opened(p_app uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.os_recruitment_sees_assessments(p_app) then raise exception 'forbidden'; end if;
  update public.os_recruitment_candidates set video_review_started_at = coalesce(video_review_started_at, now())
   where application_id = p_app and video_submitted_at is not null;
end $$;
revoke all on function public.os_recruitment_video_opened(uuid) from public, anon;
grant execute on function public.os_recruitment_video_opened(uuid) to authenticated;

-- ── Evaluations: format and history ──────────────────────────────────────────────────────────────────────────────
alter table public.os_recruitment_evaluations add column if not exists interview_format text;
do $$ begin
  alter table public.os_recruitment_evaluations add constraint os_re_interview_format check (interview_format is null or interview_format in ('group', 'individual', 'video'));
exception when duplicate_object then null; end $$;

create or replace function public.os_re_set_format() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'interview' then
    select case when c.interview_format = 'video' or c.interview_kind = 'video' then 'video'
                when c.interview_kind = 'individual' then 'individual' else 'group' end
      into new.interview_format from public.os_recruitment_candidates c where c.application_id = new.application_id;
  else
    new.interview_format := null;
  end if;
  return new;
end $$;
drop trigger if exists os_re_set_format on public.os_recruitment_evaluations;
create trigger os_re_set_format before insert or update on public.os_recruitment_evaluations
  for each row execute function public.os_re_set_format();

create table if not exists public.os_recruitment_evaluation_history (
  id                 bigint generated always as identity primary key,
  evaluation_id      uuid not null,
  application_id     uuid not null references public.career_applications (id) on delete cascade,
  author_person_id   text not null,
  kind               text not null,
  interview_format   text,
  ratings            jsonb not null,
  recommendation     text,
  summary            text,
  interview_feedback text,
  strengths          text,
  concerns           text,
  saved_at           timestamptz not null default now()
);
create index if not exists os_reh_app on public.os_recruitment_evaluation_history (application_id, saved_at desc);
alter table public.os_recruitment_evaluation_history enable row level security;
drop policy if exists os_reh_read on public.os_recruitment_evaluation_history;
create policy os_reh_read on public.os_recruitment_evaluation_history for select to authenticated
  using (author_person_id = (select public.os_current_person()) or public.os_recruitment_sees_assessments(application_id));
revoke all on public.os_recruitment_evaluation_history from anon;
revoke insert, update, delete on public.os_recruitment_evaluation_history from authenticated;
grant select on public.os_recruitment_evaluation_history to authenticated;

create or replace function public.os_re_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.os_recruitment_evaluation_history (evaluation_id, application_id, author_person_id, kind, interview_format, ratings,
    recommendation, summary, interview_feedback, strengths, concerns)
  values (new.id, new.application_id, new.author_person_id, new.kind, new.interview_format, new.ratings, new.recommendation, new.summary,
    new.interview_feedback, new.strengths, new.concerns);
  return null;
end $$;
drop trigger if exists os_re_history on public.os_recruitment_evaluations;
create trigger os_re_history after insert or update on public.os_recruitment_evaluations
  for each row execute function public.os_re_history();
