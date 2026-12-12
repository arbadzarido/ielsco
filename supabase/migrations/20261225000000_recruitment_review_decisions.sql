-- Associate recruitment 2027: interview review, final decisions and role capacity.
--
--   * Interview evaluations get a lifecycle: 'draft' (only the author sees it, saved freely) → 'submitted' (needs all six
--     rubric scores, a recommendation and, for Strong Yes / Hold / No, a short justification). Revising a submitted
--     evaluation needs a reason; every save is kept in os_recruitment_evaluation_history, so nothing is overwritten
--     silently. Each reviewer keeps their own evaluation (unique per application, author and kind, unchanged).
--   * The manager's recommendation and the organisation's final decision are separate. People/HR (recruitment admins)
--     record the final decision (advance / waitlist / not selected); a founder approves it; results are published to
--     applicants only by a founder, by moving the pipeline stage. Every step is kept in os_recruitment_decision_history.
--   * Role capacity: target minimum and maximum Associates per role (2–4, Creative 5–6), editable by People/HR and
--     founders. Planning targets, not quotas.
-- Idempotent: safe to run again.

-- ── Evaluations: draft / submitted ───────────────────────────────────────────────────────────────────────────────
alter table public.os_recruitment_evaluations
  add column if not exists status text not null default 'submitted',
  add column if not exists submitted_at timestamptz,
  add column if not exists revision int not null default 0,
  add column if not exists revision_reason text,
  add column if not exists disrupted boolean not null default false;
do $$ begin
  alter table public.os_recruitment_evaluations add constraint os_re_status check (status in ('draft', 'submitted'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.os_recruitment_evaluations add constraint os_re_revision_reason check (coalesce(length(revision_reason), 0) <= 500);
exception when duplicate_object then null; end $$;
update public.os_recruitment_evaluations set submitted_at = updated_at where submitted_at is null and status = 'submitted';
grant insert (status, revision_reason, disrupted), update (status, revision_reason, disrupted) on public.os_recruitment_evaluations to authenticated;

alter table public.os_recruitment_evaluation_history
  add column if not exists status text,
  add column if not exists revision int,
  add column if not exists revision_reason text,
  add column if not exists disrupted boolean;

-- Rules for interview evaluations. Runs before the author/format triggers (alphabetical order), only reads OLD values.
create or replace function public.os_re_review_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text; n int := 0;
begin
  if tg_op = 'UPDATE' and old.status = 'submitted' and new.status = 'draft' then
    raise exception 'A submitted evaluation can''t go back to draft; revise it instead' using errcode = '23514';
  end if;
  if new.kind <> 'interview' then
    if tg_op = 'INSERT' or old.status is distinct from 'submitted' then new.submitted_at := case when new.status = 'submitted' then now() end;
    else new.submitted_at := old.submitted_at; end if;
    return new;
  end if;
  if new.status = 'submitted' and new.disrupted then
    -- The candidate didn't get a fair chance to answer (technical problem, session disruption): no scores, no
    -- recommendation, a note on what happened; People/HR arranges an alternative assessment.
    if length(trim(coalesce(new.interview_feedback, ''))) < 10 then
      raise exception 'Describe what disrupted the interview' using errcode = '23514';
    end if;
    new.ratings := '{}'::jsonb; new.recommendation := null;
  elsif new.status = 'submitted' then
    foreach k in array array['motivation_alignment', 'communication', 'role_understanding', 'problem_solving', 'ownership', 'commitment'] loop
      if coalesce(new.ratings ->> k, '') in ('1', '2', '3', '4', '5') then n := n + 1; end if;
    end loop;
    if n < 6 then raise exception 'Score all six criteria (1–5) before submitting' using errcode = '23514'; end if;
    if new.recommendation is null or new.recommendation not in ('strongly_recommended', 'recommended', 'further_consideration', 'not_recommended') then
      raise exception 'Choose a recommendation before submitting' using errcode = '23514';
    end if;
    if new.recommendation in ('strongly_recommended', 'further_consideration', 'not_recommended') and length(trim(coalesce(new.summary, ''))) < 10 then
      raise exception 'Add a short justification for Strong Yes, Hold or No' using errcode = '23514';
    end if;
  end if;
  if new.status = 'submitted' then
    if tg_op = 'UPDATE' and old.status = 'submitted' then
      if new.ratings is distinct from old.ratings or new.recommendation is distinct from old.recommendation or new.summary is distinct from old.summary
         or new.strengths is distinct from old.strengths or new.concerns is distinct from old.concerns or new.interview_feedback is distinct from old.interview_feedback
         or new.disrupted is distinct from old.disrupted then
        if length(trim(coalesce(new.revision_reason, ''))) < 3 or new.revision_reason is not distinct from old.revision_reason then
          raise exception 'Say briefly why you are changing a submitted evaluation' using errcode = '23514';
        end if;
        new.revision := old.revision + 1; new.submitted_at := now();
      else
        new.revision := old.revision; new.revision_reason := old.revision_reason; new.submitted_at := old.submitted_at;
      end if;
    else
      new.submitted_at := now(); new.revision := 0; new.revision_reason := null;
    end if;
  else
    new.submitted_at := null; new.revision := 0; new.revision_reason := null;
  end if;
  return new;
end $$;
drop trigger if exists os_re_review_rules on public.os_recruitment_evaluations;
create trigger os_re_review_rules before insert or update on public.os_recruitment_evaluations
  for each row execute function public.os_re_review_rules();

-- Drafts stay with their author; the team sees submitted evaluations.
drop policy if exists os_recruitment_evaluations_read on public.os_recruitment_evaluations;
create policy os_recruitment_evaluations_read on public.os_recruitment_evaluations for select to authenticated
  using (author_person_id = (select public.os_current_person())
         or (status = 'submitted' and public.os_recruitment_sees_assessments(application_id)));
drop policy if exists os_reh_read on public.os_recruitment_evaluation_history;
create policy os_reh_read on public.os_recruitment_evaluation_history for select to authenticated
  using (author_person_id = (select public.os_current_person())
         or (coalesce(status, 'submitted') = 'submitted' and public.os_recruitment_sees_assessments(application_id)));

create or replace function public.os_re_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.os_recruitment_evaluation_history (evaluation_id, application_id, author_person_id, kind, interview_format, ratings,
    recommendation, summary, interview_feedback, strengths, concerns, status, revision, revision_reason, disrupted)
  values (new.id, new.application_id, new.author_person_id, new.kind, new.interview_format, new.ratings, new.recommendation, new.summary,
    new.interview_feedback, new.strengths, new.concerns, new.status, new.revision, new.revision_reason, new.disrupted);
  return null;
end $$;

-- ── Final decisions ──────────────────────────────────────────────────────────────────────────────────────────────
insert into public.os_recruitment_stages (key, label, sort, applicant_status, is_final, active)
values ('waitlisted', 'Waitlisted', 55, 'reserve', false, true)
on conflict (key) do nothing;

alter table public.os_recruitment_candidates
  add column if not exists final_decision text,
  add column if not exists final_decision_note text,
  add column if not exists final_decision_by text references public.os_people (id) on delete set null,
  add column if not exists final_decision_at timestamptz,
  add column if not exists final_approved_by text references public.os_people (id) on delete set null,
  add column if not exists final_approved_at timestamptz,
  add column if not exists results_published_at timestamptz;
do $$ begin
  alter table public.os_recruitment_candidates add constraint os_rc_final_decision
    check ((final_decision is null or final_decision in ('advance', 'waitlist', 'not_selected')) and coalesce(length(final_decision_note), 0) <= 1000);
exception when duplicate_object then null; end $$;

create table if not exists public.os_recruitment_decision_history (
  id             bigint generated always as identity primary key,
  application_id uuid not null references public.career_applications (id) on delete cascade,
  action         text not null check (action in ('decide', 'clear', 'approve', 'unapprove', 'publish')),
  decision       text,
  note           text,
  actor_person_id text,
  at             timestamptz not null default now()
);
create index if not exists os_rdh_app on public.os_recruitment_decision_history (application_id, at desc);
alter table public.os_recruitment_decision_history enable row level security;
revoke all on public.os_recruitment_decision_history from anon, authenticated;
grant select on public.os_recruitment_decision_history to authenticated;
drop policy if exists os_rdh_read on public.os_recruitment_decision_history;
create policy os_rdh_read on public.os_recruitment_decision_history for select to authenticated
  using (public.os_recruitment_sees_assessments(application_id));

-- Decision columns are written only by these functions (the generic candidate update grant doesn't include them).
create or replace function public.os_recruitment_set_decision(p_app uuid, p_decision text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person(); c public.os_recruitment_candidates;
begin
  if not public.os_recruitment_admin() then raise exception 'Only People/HR and founders record final decisions' using errcode = '42501'; end if;
  select * into c from public.os_recruitment_candidates where application_id = p_app for update;
  if not found then raise exception 'Candidate not found' using errcode = 'P0002'; end if;
  if c.results_published_at is not null then raise exception 'Results were already published for this candidate' using errcode = '23514'; end if;
  if p_decision is not null and p_decision not in ('advance', 'waitlist', 'not_selected') then raise exception 'Unknown decision' using errcode = '22023'; end if;
  if p_decision in ('waitlist', 'not_selected') and length(trim(coalesce(p_note, ''))) < 10 then
    raise exception 'Add a short reason for Waitlist or Not selected' using errcode = '23514';
  end if;
  update public.os_recruitment_candidates
     set final_decision = p_decision, final_decision_note = nullif(trim(coalesce(p_note, '')), ''),
         final_decision_by = case when p_decision is null then null else me end,
         final_decision_at = case when p_decision is null then null else now() end,
         final_approved_by = null, final_approved_at = null
   where application_id = p_app;
  insert into public.os_recruitment_decision_history (application_id, action, decision, note, actor_person_id)
  values (p_app, case when p_decision is null then 'clear' else 'decide' end, p_decision, nullif(trim(coalesce(p_note, '')), ''), me);
end $$;

create or replace function public.os_recruitment_approve_decision(p_app uuid, p_approve boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person(); c public.os_recruitment_candidates;
begin
  if not public.os_is_founder() then raise exception 'Only a founder gives final approval' using errcode = '42501'; end if;
  select * into c from public.os_recruitment_candidates where application_id = p_app for update;
  if not found then raise exception 'Candidate not found' using errcode = 'P0002'; end if;
  if c.final_decision is null then raise exception 'There is no decision to approve' using errcode = '23514'; end if;
  if c.results_published_at is not null then raise exception 'Results were already published for this candidate' using errcode = '23514'; end if;
  update public.os_recruitment_candidates
     set final_approved_by = case when p_approve then me end, final_approved_at = case when p_approve then now() end
   where application_id = p_app;
  insert into public.os_recruitment_decision_history (application_id, action, decision, actor_person_id)
  values (p_app, case when p_approve then 'approve' else 'unapprove' end, c.final_decision, me);
end $$;

-- Publishing moves approved candidates to the applicant-visible stage: Accepted, Waitlisted or Rejected. Founders only.
create or replace function public.os_recruitment_publish_results(p_apps uuid[]) returns int
language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person(); c record; n int := 0;
begin
  if not public.os_is_founder() then raise exception 'Only a founder publishes results' using errcode = '42501'; end if;
  for c in select * from public.os_recruitment_candidates where application_id = any(p_apps)
             and final_decision is not null and final_approved_at is not null and results_published_at is null for update loop
    update public.os_recruitment_candidates
       set stage = case c.final_decision when 'advance' then 'accepted' when 'waitlist' then 'waitlisted' else 'rejected' end,
           decision_note = coalesce(c.final_decision_note, decision_note), results_published_at = now()
     where application_id = c.application_id;
    insert into public.os_recruitment_decision_history (application_id, action, decision, actor_person_id)
    values (c.application_id, 'publish', c.final_decision, me);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ── Role capacity ────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_recruitment_role_capacity (
  cohort      text not null,
  role_key    text not null check (role_key ~ '^[a-z_]{3,40}$'),
  division_id text not null references public.os_divisions (id),
  target_min  int not null check (target_min between 0 and 50),
  target_max  int not null check (target_max between 0 and 50),
  note        text check (coalesce(length(note), 0) <= 500),
  updated_by  text references public.os_people (id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (cohort, role_key),
  check (target_min <= target_max)
);
insert into public.os_recruitment_role_capacity (cohort, role_key, division_id, target_min, target_max)
select '2027', r.k, r.d, r.lo, r.hi from (values
  ('project_manager', 'DIV-02', 2, 4), ('delegate_experience', 'DIV-02', 2, 4),
  ('social_growth', 'DIV-03', 2, 4), ('kol_ugc', 'DIV-03', 2, 4),
  ('graphic_designer', 'DIV-04', 5, 6),
  ('people_development', 'DIV-05', 2, 4), ('people_branding', 'DIV-05', 2, 4),
  ('academic_partnerships', 'DIV-06', 2, 4), ('media_partnerships', 'DIV-06', 2, 4), ('corporate_partnerships', 'DIV-06', 2, 4),
  ('content_writer', 'DIV-10', 2, 4), ('content_creator', 'DIV-10', 2, 4)
) as r(k, d, lo, hi)
where exists (select 1 from public.os_divisions x where x.id = r.d)
on conflict (cohort, role_key) do nothing;
alter table public.os_recruitment_role_capacity enable row level security;
revoke all on public.os_recruitment_role_capacity from anon, authenticated;
grant select on public.os_recruitment_role_capacity to authenticated;
drop policy if exists os_rrc_read on public.os_recruitment_role_capacity;
create policy os_rrc_read on public.os_recruitment_role_capacity for select to authenticated
  using ((select public.os_recruitment_access('view')));

create or replace function public.os_recruitment_set_capacity(p_role text, p_min int, p_max int, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.os_recruitment_admin() then raise exception 'Only People/HR and founders change role capacity' using errcode = '42501'; end if;
  if p_min is null or p_max is null or p_min < 0 or p_max > 50 or p_min > p_max then raise exception 'Minimum must be 0–50 and not above the maximum' using errcode = '22023'; end if;
  update public.os_recruitment_role_capacity
     set target_min = p_min, target_max = p_max, note = nullif(trim(coalesce(p_note, '')), ''), updated_by = public.os_current_person(), updated_at = now()
   where cohort = '2027' and role_key = p_role;
  if not found then raise exception 'Unknown role' using errcode = 'P0002'; end if;
end $$;

-- ── Privileges ───────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare f text;
begin
  foreach f in array array['os_recruitment_set_decision(uuid, text, text)', 'os_recruitment_approve_decision(uuid, boolean)',
    'os_recruitment_publish_results(uuid[])', 'os_recruitment_set_capacity(text, int, int, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['os_re_review_rules()', 'os_re_history()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
