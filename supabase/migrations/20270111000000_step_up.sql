-- Step Up: English for Careers & Internship Readiness Programme (Company OS project PRJ-0043). Additive and idempotent.
-- Participants use www.ielsco.com (/step-up, /dashboard/step-up); staff use Company OS (/os/step-up). One database, one
-- record per participant, payment and application. docs/STEP-UP.md.
--
-- Access model
--   * Participants: their own registration, orders, submissions and applications; sessions, assignments and verified
--     opportunities of a cohort only once they have paid for it. Writes go through security-definer functions.
--   * Staff (Company OS): founders (os_is_founder, two-step verified) and people with a grant on the Step Up project
--     (os_grants resource 'project' = stepup project id; 'edit' manages, 'view' reads). Mentors (stepup_registrations.
--     mentor_person_id) see and assess only the participants assigned to them.
--   * Payments: orders are created and changed only by the server (service role) after Midtrans's status is re-read.
--   * Nothing here is visible to anonymous visitors except packages, open cohorts and the open/closed switches.

-- ── Access helpers ──────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.stepup_settings (
  id boolean primary key default true check (id),
  os_project_id text not null default 'PRJ-0043',
  -- offer_public: packages, prices and benefits shown on /step-up (off until the Founder approves them, SU-DEC-004/006).
  offer_public boolean not null default false,
  registration_open boolean not null default false,
  checkout_open boolean not null default false,
  current_cohort_id uuid,
  updated_at timestamptz not null default now(),
  updated_by text
);
insert into public.stepup_settings (id) values (true) on conflict (id) do nothing;

create or replace function public.stepup_project() returns text
language sql stable security definer set search_path = '' as $$ select os_project_id from public.stepup_settings where id $$;

-- 'edit' = manage the programme; 'view' = read everything. Founders always edit.
create or replace function public.stepup_staff(p_level text default 'view') returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.os_is_founder(), false)
      or public.os_has_grant('project', public.stepup_project(), case when p_level = 'edit' then 'edit' else 'view' end)
      or (p_level = 'view' and public.os_has_grant('project', public.stepup_project(), 'edit'))
$$;
revoke all on function public.stepup_staff(text) from public;
grant execute on function public.stepup_staff(text) to authenticated, service_role;
revoke all on function public.stepup_project() from public;
grant execute on function public.stepup_project() to authenticated, service_role;

-- ── Catalogue: packages and cohorts (public) ────────────────────────────────────────────────────────────────────
create table if not exists public.stepup_packages (
  code text primary key check (code in ('starter', 'professional', 'elite')),
  name text not null,
  tagline text,
  price_idr integer not null check (price_idr > 0),
  benefits jsonb not null default '[]' check (jsonb_typeof(benefits) = 'array'),
  elco_pro_months integer not null default 0 check (elco_pro_months in (0, 1, 3, 6)),
  sort integer not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Proposed prices and benefits (Founder decisions SU-DEC-004, SU-DEC-006, SU-DEC-007 pending). Editable in Company OS.
insert into public.stepup_packages (code, name, tagline, price_idr, benefits, elco_pro_months, sort) values
  ('starter', 'Starter', 'Career readiness essentials', 100000,
   '["Four live core sessions and all materials","Step Up community group","English self-assessment and career interest mapping","CV, LinkedIn and interview checklists and templates","Opportunity board and application tracker","Certificate of completion"]', 0, 1),
  ('professional', 'Professional', 'Guided career preparation', 200000,
   '["Everything in Starter","Four career workshops","One written CV review","Written LinkedIn feedback","Group mock interview in English","Shortlist of up to 3 matched opportunities","1 month of Elco Pro"]', 1, 2),
  ('elite', 'Elite', 'Personal career support', 500000,
   '["Everything in Professional","1:1 career consultation (30 minutes)","Second CV review round","1:1 mock interview with written feedback","Personalised matching of up to 6 opportunities and review of 2 applications","30 days of support after the programme","3 months of Elco Pro"]', 3, 3)
on conflict (code) do nothing;

create table if not exists public.stepup_cohorts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^SU-[0-9]{4}-[0-9]{2}$'),
  name text not null,
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  registration_opens_at timestamptz,
  registration_closes_at timestamptz,
  early_bird_ends_at timestamptz,
  early_bird_percent integer not null default 15 check (early_bird_percent between 0 and 50),
  capacity integer not null default 80 check (capacity > 0),
  elite_cap integer not null default 10 check (elite_cap >= 0),
  min_to_run integer not null default 20 check (min_to_run > 0),
  status text not null default 'draft' check (status in ('draft', 'open', 'closed', 'running', 'completed', 'cancelled')),
  community_url text check (community_url is null or community_url ~ '^https://'),
  welcome_note text check (char_length(welcome_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Cohort 1 as proposed (SU-DEC-005): a draft until the Founder approves dates and opens it.
insert into public.stepup_cohorts (code, name, starts_on, ends_on, registration_opens_at, registration_closes_at, early_bird_ends_at)
values ('SU-2027-01', 'Step Up Cohort 1', '2027-02-01', '2027-02-28', '2027-01-11 00:00+07', '2027-01-29 23:59+07', '2027-01-24 23:59+07')
on conflict (code) do nothing;
update public.stepup_settings set current_cohort_id = (select id from public.stepup_cohorts where code = 'SU-2027-01') where current_cohort_id is null;

-- ── Registrations ───────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.stepup_registrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cohort_id uuid not null references public.stepup_cohorts(id),
  package_code text references public.stepup_packages(code),
  status text not null default 'draft' check (status in ('draft', 'submitted', 'paid', 'completed', 'withdrawn', 'cancelled')),
  current_step integer not null default 1 check (current_step between 1 and 7),
  answers jsonb not null default '{}' check (jsonb_typeof(answers) = 'object' and octet_length(answers::text) <= 40000),
  -- Searchable copies of key answers (kept in sync by stepup_save_registration).
  full_name text, email text, whatsapp text, country text, city text, timezone text, education_status text, institution text,
  english_level text, industries text[] not null default '{}', roles text[] not null default '{}', countries text[] not null default '{}', work_mode text,
  cv_path text,
  terms_accepted_at timestamptz, data_consent_at timestamptz, comms_consent_at timestamptz, matching_consent_at timestamptz, marketing_opt_in boolean not null default false,
  submitted_at timestamptz, paid_at timestamptz, completed_at timestamptz,
  mentor_person_id text references public.os_people(id) on delete set null,
  readiness_status text not null default 'not_assessed' check (readiness_status in ('not_assessed', 'in_progress', 'career_ready', 'needs_work')),
  readiness jsonb not null default '{}' check (jsonb_typeof(readiness) = 'object'),
  elco_grant_status text not null default 'not_included' check (elco_grant_status in ('not_included', 'pending', 'granted')),
  checklist jsonb not null default '{}' check (jsonb_typeof(checklist) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, cohort_id)
);
create index if not exists stepup_reg_cohort on public.stepup_registrations (cohort_id, status);
create index if not exists stepup_reg_mentor on public.stepup_registrations (mentor_person_id) where mentor_person_id is not null;

create or replace function public.stepup_is_mentor_of(p_reg uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.stepup_registrations r where r.id = p_reg and r.mentor_person_id is not null and r.mentor_person_id = public.os_current_person())
$$;
revoke all on function public.stepup_is_mentor_of(uuid) from public;
grant execute on function public.stepup_is_mentor_of(uuid) to authenticated;

-- A paid (or completed) participant of a cohort.
create or replace function public.stepup_paid_in(p_cohort uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.stepup_registrations r where r.cohort_id = p_cohort and r.user_id = (select auth.uid()) and r.status in ('paid', 'completed'))
$$;
revoke all on function public.stepup_paid_in(uuid) from public;
grant execute on function public.stepup_paid_in(uuid) to authenticated;

-- ── Payments ────────────────────────────────────────────────────────────────────────────────────────────────────
create sequence if not exists public.stepup_invoice_seq;
create sequence if not exists public.stepup_receipt_seq;

create table if not exists public.stepup_orders (
  id uuid primary key default gen_random_uuid(),
  order_id text not null unique check (order_id ~ '^IELS-S-[0-9]{6}-[0-9A-F]{10}$'),
  registration_id uuid not null references public.stepup_registrations(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  package_code text not null references public.stepup_packages(code),
  item_name text not null,
  list_price_idr integer not null check (list_price_idr > 0),
  amount_idr integer not null check (amount_idr > 0),
  early_bird boolean not null default false,
  currency text not null default 'IDR' check (currency = 'IDR'),
  environment text not null check (environment in ('production', 'local_test')),
  status text not null default 'created' check (status in ('created', 'pending', 'paid', 'failed', 'expired', 'cancelled', 'refunded', 'partially_refunded')),
  invoice_no text not null unique,
  receipt_no text unique,
  snap_token text, snap_redirect_url text, expires_at timestamptz,
  midtrans_transaction_id text, payment_type text, last_transaction_status text, fraud_status text,
  paid_at timestamptz,
  needs_review boolean not null default false, review_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists stepup_orders_user on public.stepup_orders (user_id, created_at desc);
create index if not exists stepup_orders_open on public.stepup_orders (status, updated_at) where status in ('created', 'pending');
create unique index if not exists stepup_orders_one_paid on public.stepup_orders (registration_id) where status in ('paid', 'partially_refunded');

create table if not exists public.stepup_payment_events (
  id bigint generated always as identity primary key,
  order_id text not null,
  source text not null check (source in ('notification', 'return', 'reconcile', 'admin')),
  transaction_status text, fraud_status text, status_code text, midtrans_transaction_id text,
  signature_valid boolean,
  outcome text not null,
  dedupe_key text unique,
  created_at timestamptz not null default now()
);
create index if not exists stepup_payment_events_order on public.stepup_payment_events (order_id, created_at);

-- ── Programme delivery ──────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.stepup_sessions (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.stepup_cohorts(id) on delete cascade,
  week integer not null check (week between 1 and 4),
  kind text not null default 'core' check (kind in ('core', 'workshop', 'speaker', 'mock_interview', 'consultation', 'other')),
  title text not null check (char_length(title) between 3 and 160),
  description text check (char_length(description) <= 2000),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  host_name text check (char_length(host_name) <= 120),
  packages text[] not null default '{starter,professional,elite}',
  meeting_url text check (meeting_url is null or meeting_url ~ '^https://'),
  recording_url text check (recording_url is null or recording_url ~ '^https://'),
  status text not null default 'scheduled' check (status in ('scheduled', 'done', 'cancelled')),
  created_at timestamptz not null default now()
);
create index if not exists stepup_sessions_cohort on public.stepup_sessions (cohort_id, starts_at);

create table if not exists public.stepup_attendance (
  session_id uuid not null references public.stepup_sessions(id) on delete cascade,
  registration_id uuid not null references public.stepup_registrations(id) on delete cascade,
  status text not null check (status in ('present', 'absent', 'excused', 'recording')),
  marked_by text, marked_at timestamptz not null default now(),
  primary key (session_id, registration_id)
);

create table if not exists public.stepup_assignments (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.stepup_cohorts(id) on delete cascade,
  week integer not null check (week between 1 and 4),
  title text not null check (char_length(title) between 3 and 160),
  instructions text check (char_length(instructions) <= 4000),
  due_at timestamptz,
  packages text[] not null default '{starter,professional,elite}',
  sort integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.stepup_submissions (
  assignment_id uuid not null references public.stepup_assignments(id) on delete cascade,
  registration_id uuid not null references public.stepup_registrations(id) on delete cascade,
  link_url text check (link_url is null or (link_url ~ '^https://' and char_length(link_url) <= 500)),
  text_answer text check (char_length(text_answer) <= 6000),
  status text not null default 'submitted' check (status in ('submitted', 'reviewed', 'needs_revision')),
  feedback text check (char_length(feedback) <= 4000),
  reviewed_by text, reviewed_at timestamptz,
  submitted_at timestamptz not null default now(),
  primary key (assignment_id, registration_id),
  check (link_url is not null or text_answer is not null)
);

-- ── Opportunities and applications ──────────────────────────────────────────────────────────────────────────────
create table if not exists public.stepup_opportunities (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 160),
  organisation text not null check (char_length(organisation) between 2 and 160),
  industry text, location text, country_code text check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  work_mode text check (work_mode in ('remote', 'hybrid', 'onsite')),
  compensation text check (char_length(compensation) <= 200),
  duration text check (char_length(duration) <= 120),
  commitment text check (char_length(commitment) <= 120),
  deadline date,
  english_level text check (char_length(english_level) <= 40),
  skills text[] not null default '{}',
  eligibility text check (char_length(eligibility) <= 1000),
  description text check (char_length(description) <= 4000),
  apply_url text check (apply_url is null or apply_url ~ '^https://'),
  -- Only confirmed_partner and verified_public are ever shown to participants.
  verification text not null default 'lead' check (verification in ('confirmed_partner', 'verified_public', 'external', 'lead', 'pipeline')),
  verified_on date,
  partnership_id text,
  status text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.stepup_applications (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.stepup_registrations(id) on delete cascade,
  opportunity_id uuid not null references public.stepup_opportunities(id) on delete restrict,
  status text not null default 'recommended' check (status in (
    'recommended', 'saved', 'application_pending', 'applied', 'shortlisted', 'interview_scheduled', 'interview_completed',
    'offer_received', 'offer_accepted', 'internship_started', 'internship_completed', 'not_selected', 'withdrawn')),
  interview_at timestamptz,
  share_consent_at timestamptz,
  participant_note text check (char_length(participant_note) <= 2000),
  staff_note text check (char_length(staff_note) <= 2000),
  recommended_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (registration_id, opportunity_id)
);
create index if not exists stepup_app_status on public.stepup_applications (status);

create table if not exists public.stepup_application_events (
  id bigint generated always as identity primary key,
  application_id uuid not null references public.stepup_applications(id) on delete cascade,
  from_status text, to_status text not null,
  actor_user uuid, actor_person text, note text,
  at timestamptz not null default now()
);
create index if not exists stepup_app_events_app on public.stepup_application_events (application_id, at);

create or replace function public.stepup_application_touch() returns trigger
language plpgsql set search_path = '' as $$ begin new.updated_at := now(); return new; end $$;
drop trigger if exists stepup_application_touch on public.stepup_applications;
create trigger stepup_application_touch before update on public.stepup_applications for each row execute function public.stepup_application_touch();

-- Status history: every insert and status change, with who made it (after the row exists).
create or replace function public.stepup_application_log() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.stepup_application_events (application_id, from_status, to_status, actor_user, actor_person)
    values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status, (select auth.uid()), public.os_current_person());
  end if;
  return null;
end $$;
drop trigger if exists stepup_application_log on public.stepup_applications;
create trigger stepup_application_log after insert or update on public.stepup_applications for each row execute function public.stepup_application_log();

create table if not exists public.stepup_notes (
  id bigint generated always as identity primary key,
  registration_id uuid not null references public.stepup_registrations(id) on delete cascade,
  author_person text, note text not null check (char_length(note) between 1 and 4000),
  created_at timestamptz not null default now()
);

-- ── Row-level security ──────────────────────────────────────────────────────────────────────────────────────────
do $rls$
declare t text;
begin
  foreach t in array array['stepup_settings', 'stepup_packages', 'stepup_cohorts', 'stepup_registrations', 'stepup_orders', 'stepup_payment_events',
    'stepup_sessions', 'stepup_attendance', 'stepup_assignments', 'stepup_submissions', 'stepup_opportunities', 'stepup_applications',
    'stepup_application_events', 'stepup_notes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $rls$;

grant select on public.stepup_settings, public.stepup_packages, public.stepup_cohorts to anon, authenticated;
grant update (offer_public, registration_open, checkout_open, current_cohort_id, updated_at, updated_by) on public.stepup_settings to authenticated;
grant insert, update on public.stepup_packages, public.stepup_cohorts to authenticated;
grant select on public.stepup_registrations, public.stepup_orders, public.stepup_payment_events, public.stepup_sessions, public.stepup_attendance,
  public.stepup_assignments, public.stepup_submissions, public.stepup_opportunities, public.stepup_applications, public.stepup_application_events, public.stepup_notes to authenticated;
grant update (mentor_person_id, readiness_status, readiness, elco_grant_status, status, completed_at, updated_at) on public.stepup_registrations to authenticated;
grant insert, update, delete on public.stepup_sessions, public.stepup_attendance, public.stepup_assignments, public.stepup_opportunities to authenticated;
grant update (status, feedback, reviewed_by, reviewed_at) on public.stepup_submissions to authenticated;
grant insert, update on public.stepup_applications to authenticated;
grant insert on public.stepup_notes to authenticated;

drop policy if exists stepup_settings_read on public.stepup_settings;
create policy stepup_settings_read on public.stepup_settings for select to anon, authenticated using (true);
drop policy if exists stepup_settings_write on public.stepup_settings;
create policy stepup_settings_write on public.stepup_settings for update to authenticated using ((select public.os_is_founder())) with check ((select public.os_is_founder()));

drop policy if exists stepup_packages_read on public.stepup_packages;
create policy stepup_packages_read on public.stepup_packages for select to anon using (active);
drop policy if exists stepup_packages_read_auth on public.stepup_packages;
create policy stepup_packages_read_auth on public.stepup_packages for select to authenticated using (active or (select public.stepup_staff('view')));
drop policy if exists stepup_packages_write on public.stepup_packages;
create policy stepup_packages_write on public.stepup_packages for all to authenticated using ((select public.os_is_founder())) with check ((select public.os_is_founder()));

drop policy if exists stepup_cohorts_read on public.stepup_cohorts;
create policy stepup_cohorts_read on public.stepup_cohorts for select to anon using (status <> 'draft');
drop policy if exists stepup_cohorts_read_auth on public.stepup_cohorts;
create policy stepup_cohorts_read_auth on public.stepup_cohorts for select to authenticated using (status <> 'draft' or (select public.stepup_staff('view')));
drop policy if exists stepup_cohorts_write on public.stepup_cohorts;
create policy stepup_cohorts_write on public.stepup_cohorts for all to authenticated using ((select public.stepup_staff('edit'))) with check ((select public.stepup_staff('edit')));

drop policy if exists stepup_reg_read on public.stepup_registrations;
create policy stepup_reg_read on public.stepup_registrations for select to authenticated
  using (user_id = (select auth.uid()) or (select public.stepup_staff('view')) or (mentor_person_id is not null and mentor_person_id = (select public.os_current_person())));
drop policy if exists stepup_reg_staff_update on public.stepup_registrations;
create policy stepup_reg_staff_update on public.stepup_registrations for update to authenticated
  using ((select public.stepup_staff('edit')) or (mentor_person_id is not null and mentor_person_id = (select public.os_current_person())))
  with check ((select public.stepup_staff('edit')) or (mentor_person_id is not null and mentor_person_id = (select public.os_current_person())));

-- A mentor may only change the readiness assessment, never the mentor assignment, status or Elco grant.
-- Security invoker on purpose: current_user is the caller ('authenticated' for a direct update, the owner inside the
-- security-definer functions below).
create or replace function public.stepup_reg_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Direct updates by a signed-in non-staff user (a mentor) only; the security-definer functions run as the owner.
  if current_user = 'authenticated' and not public.stepup_staff('edit') then
    if new.mentor_person_id is distinct from old.mentor_person_id or new.status is distinct from old.status
       or new.elco_grant_status is distinct from old.elco_grant_status or new.completed_at is distinct from old.completed_at then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
  end if;
  if new.status in ('completed') and old.status <> 'completed' then new.completed_at := coalesce(new.completed_at, now()); end if;
  if new.status = 'completed' and old.status not in ('paid', 'completed') then raise exception 'not_paid' using errcode = 'P0001'; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists stepup_reg_guard on public.stepup_registrations;
create trigger stepup_reg_guard before update on public.stepup_registrations for each row execute function public.stepup_reg_guard();

drop policy if exists stepup_orders_read on public.stepup_orders;
create policy stepup_orders_read on public.stepup_orders for select to authenticated using (user_id = (select auth.uid()) or (select public.stepup_staff('view')));
drop policy if exists stepup_events_read on public.stepup_payment_events;
create policy stepup_events_read on public.stepup_payment_events for select to authenticated using ((select public.stepup_staff('view')));

drop policy if exists stepup_sessions_read on public.stepup_sessions;
create policy stepup_sessions_read on public.stepup_sessions for select to authenticated using ((select public.stepup_paid_in(cohort_id)) or (select public.stepup_staff('view')));
drop policy if exists stepup_sessions_write on public.stepup_sessions;
create policy stepup_sessions_write on public.stepup_sessions for all to authenticated using ((select public.stepup_staff('edit'))) with check ((select public.stepup_staff('edit')));

drop policy if exists stepup_att_read on public.stepup_attendance;
create policy stepup_att_read on public.stepup_attendance for select to authenticated
  using (exists (select 1 from public.stepup_registrations r where r.id = registration_id and r.user_id = (select auth.uid()))
         or (select public.stepup_staff('view')) or public.stepup_is_mentor_of(registration_id));
drop policy if exists stepup_att_write on public.stepup_attendance;
create policy stepup_att_write on public.stepup_attendance for all to authenticated using ((select public.stepup_staff('edit'))) with check ((select public.stepup_staff('edit')));

drop policy if exists stepup_asg_read on public.stepup_assignments;
create policy stepup_asg_read on public.stepup_assignments for select to authenticated using ((select public.stepup_paid_in(cohort_id)) or (select public.stepup_staff('view')));
drop policy if exists stepup_asg_write on public.stepup_assignments;
create policy stepup_asg_write on public.stepup_assignments for all to authenticated using ((select public.stepup_staff('edit'))) with check ((select public.stepup_staff('edit')));

drop policy if exists stepup_sub_read on public.stepup_submissions;
create policy stepup_sub_read on public.stepup_submissions for select to authenticated
  using (exists (select 1 from public.stepup_registrations r where r.id = registration_id and r.user_id = (select auth.uid()))
         or (select public.stepup_staff('view')) or public.stepup_is_mentor_of(registration_id));
drop policy if exists stepup_sub_review on public.stepup_submissions;
create policy stepup_sub_review on public.stepup_submissions for update to authenticated
  using ((select public.stepup_staff('edit')) or public.stepup_is_mentor_of(registration_id))
  with check ((select public.stepup_staff('edit')) or public.stepup_is_mentor_of(registration_id));

drop policy if exists stepup_opp_read on public.stepup_opportunities;
create policy stepup_opp_read on public.stepup_opportunities for select to authenticated
  using ((select public.stepup_staff('view'))
         or (status = 'open' and verification in ('confirmed_partner', 'verified_public')
             and exists (select 1 from public.stepup_registrations r where r.user_id = (select auth.uid()) and r.status in ('paid', 'completed')))
         or exists (select 1 from public.stepup_applications a join public.stepup_registrations r on r.id = a.registration_id
                    where a.opportunity_id = stepup_opportunities.id and r.user_id = (select auth.uid())));
drop policy if exists stepup_opp_write on public.stepup_opportunities;
create policy stepup_opp_write on public.stepup_opportunities for all to authenticated using ((select public.stepup_staff('edit'))) with check ((select public.stepup_staff('edit')));

drop policy if exists stepup_app_read on public.stepup_applications;
create policy stepup_app_read on public.stepup_applications for select to authenticated
  using (exists (select 1 from public.stepup_registrations r where r.id = registration_id and r.user_id = (select auth.uid()))
         or (select public.stepup_staff('view')) or public.stepup_is_mentor_of(registration_id));
drop policy if exists stepup_app_staff on public.stepup_applications;
create policy stepup_app_staff on public.stepup_applications for all to authenticated
  using ((select public.stepup_staff('edit')) or public.stepup_is_mentor_of(registration_id))
  with check ((select public.stepup_staff('edit')) or public.stepup_is_mentor_of(registration_id));

drop policy if exists stepup_app_events_read on public.stepup_application_events;
create policy stepup_app_events_read on public.stepup_application_events for select to authenticated
  using (exists (select 1 from public.stepup_applications a join public.stepup_registrations r on r.id = a.registration_id
                 where a.id = application_id and (r.user_id = (select auth.uid()) or public.stepup_is_mentor_of(r.id)))
         or (select public.stepup_staff('view')));

drop policy if exists stepup_notes_read on public.stepup_notes;
create policy stepup_notes_read on public.stepup_notes for select to authenticated using ((select public.stepup_staff('view')) or public.stepup_is_mentor_of(registration_id));
drop policy if exists stepup_notes_write on public.stepup_notes;
create policy stepup_notes_write on public.stepup_notes for insert to authenticated
  with check (((select public.stepup_staff('edit')) or public.stepup_is_mentor_of(registration_id)) and author_person = (select public.os_current_person()));

-- ── Participant functions ───────────────────────────────────────────────────────────────────────────────────────
-- Save one step of the registration form (creates the draft on first save). Fields with an operational purpose only.
create or replace function public.stepup_save_registration(p_cohort uuid, p_step integer, p_answers jsonb) returns public.stepup_registrations
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); r public.stepup_registrations; c public.stepup_cohorts; a jsonb;
  arr text[]; s public.stepup_settings;
begin
  if uid is null then raise exception 'sign_in_required' using errcode = '42501'; end if;
  select * into s from public.stepup_settings where id;
  select * into c from public.stepup_cohorts where id = p_cohort;
  if c.id is null then raise exception 'unknown_cohort' using errcode = 'P0001'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or octet_length(p_answers::text) > 30000 then raise exception 'invalid_answers' using errcode = '22023'; end if;
  if p_step is null or p_step not between 1 and 7 then raise exception 'invalid_step' using errcode = '22023'; end if;
  select * into r from public.stepup_registrations where user_id = uid and cohort_id = p_cohort for update;
  if r.id is null then
    if not s.registration_open and not public.stepup_staff('view') then raise exception 'registration_closed' using errcode = 'P0001'; end if;
    if c.status not in ('open', 'draft') then raise exception 'cohort_closed' using errcode = 'P0001'; end if;
    insert into public.stepup_registrations (user_id, cohort_id, email) values (uid, p_cohort, (select lower(email) from auth.users where id = uid)) returning * into r;
  end if;
  if r.status not in ('draft', 'submitted') then raise exception 'locked' using errcode = 'P0001'; end if;
  a := r.answers || p_answers;
  update public.stepup_registrations set answers = a, current_step = greatest(current_step, p_step),
    full_name = nullif(left(trim(coalesce(a ->> 'full_name', '')), 120), ''),
    whatsapp = nullif(left(regexp_replace(coalesce(a ->> 'whatsapp', ''), '[^0-9+]', '', 'g'), 20), ''),
    country = nullif(left(coalesce(a ->> 'country', ''), 60), ''), city = nullif(left(coalesce(a ->> 'city', ''), 80), ''),
    timezone = nullif(left(coalesce(a ->> 'timezone', ''), 60), ''), education_status = nullif(left(coalesce(a ->> 'education_status', ''), 60), ''),
    institution = nullif(left(coalesce(a ->> 'institution', ''), 160), ''), english_level = nullif(left(coalesce(a ->> 'english_level', ''), 40), ''),
    industries = coalesce((select array_agg(left(x, 60)) from jsonb_array_elements_text(case when jsonb_typeof(a -> 'industries') = 'array' then a -> 'industries' else '[]' end) x), '{}'),
    roles = coalesce((select array_agg(left(x, 80)) from jsonb_array_elements_text(case when jsonb_typeof(a -> 'roles') = 'array' then a -> 'roles' else '[]' end) x), '{}'),
    countries = coalesce((select array_agg(left(x, 60)) from jsonb_array_elements_text(case when jsonb_typeof(a -> 'countries') = 'array' then a -> 'countries' else '[]' end) x), '{}'),
    work_mode = nullif(left(coalesce(a ->> 'work_mode', ''), 20), ''),
    package_code = case when a ->> 'package' in ('starter', 'professional', 'elite') then a ->> 'package' else package_code end
  where id = r.id returning * into r;
  return r;
end $$;
revoke all on function public.stepup_save_registration(uuid, integer, jsonb) from public, anon;
grant execute on function public.stepup_save_registration(uuid, integer, jsonb) to authenticated;

-- Submit: required answers and consents present. Returns the registration.
create or replace function public.stepup_submit_registration(p_id uuid, p_package text, p_terms boolean, p_data boolean, p_comms boolean, p_matching boolean, p_marketing boolean)
returns public.stepup_registrations
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); r public.stepup_registrations; missing text;
begin
  select * into r from public.stepup_registrations where id = p_id and user_id = uid for update;
  if r.id is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  if r.status not in ('draft', 'submitted') then raise exception 'locked' using errcode = 'P0001'; end if;
  if p_package not in ('starter', 'professional', 'elite') or not exists (select 1 from public.stepup_packages where code = p_package and active) then
    raise exception 'invalid: package' using errcode = '22023';
  end if;
  if not coalesce(p_terms, false) or not coalesce(p_data, false) or not coalesce(p_comms, false) then raise exception 'consent_required' using errcode = '22023'; end if;
  missing := case
    when r.full_name is null then 'full_name' when r.whatsapp is null or r.whatsapp !~ '^\+?[0-9]{8,16}$' then 'whatsapp'
    when r.country is null then 'country' when r.education_status is null then 'education_status'
    when r.english_level is null then 'english_level' when coalesce(array_length(r.industries, 1), 0) = 0 then 'industries'
    when r.work_mode is null then 'work_mode' else null end;
  if missing is not null then raise exception 'invalid: %', missing using errcode = '22023'; end if;
  update public.stepup_registrations set package_code = p_package, status = 'submitted', current_step = 7, submitted_at = coalesce(submitted_at, now()),
    terms_accepted_at = now(), data_consent_at = now(), comms_consent_at = now(),
    matching_consent_at = case when coalesce(p_matching, false) then now() else null end, marketing_opt_in = coalesce(p_marketing, false)
  where id = r.id returning * into r;
  return r;
end $$;
revoke all on function public.stepup_submit_registration(uuid, text, boolean, boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.stepup_submit_registration(uuid, text, boolean, boolean, boolean, boolean, boolean) to authenticated;

-- Participant application actions: save a visible opportunity, mark applied, withdraw, add a note, give share consent.
create or replace function public.stepup_my_application(p_opportunity uuid, p_status text, p_note text, p_share boolean)
returns public.stepup_applications
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); reg public.stepup_registrations; ap public.stepup_applications; o public.stepup_opportunities;
begin
  if p_status not in ('saved', 'application_pending', 'applied', 'withdrawn') then raise exception 'invalid: status' using errcode = '22023'; end if;
  select r.* into reg from public.stepup_registrations r where r.user_id = uid and r.status in ('paid', 'completed') order by r.paid_at desc nulls last limit 1;
  if reg.id is null then raise exception 'not_a_participant' using errcode = '42501'; end if;
  select * into o from public.stepup_opportunities where id = p_opportunity;
  select * into ap from public.stepup_applications where registration_id = reg.id and opportunity_id = p_opportunity for update;
  if ap.id is null then
    if o.id is null or o.status <> 'open' or o.verification not in ('confirmed_partner', 'verified_public') then raise exception 'not_available' using errcode = 'P0001'; end if;
    insert into public.stepup_applications (registration_id, opportunity_id, status, participant_note, share_consent_at)
    values (reg.id, p_opportunity, p_status, nullif(left(coalesce(p_note, ''), 2000), ''), case when p_share then now() end) returning * into ap;
  else
    -- Participants cannot move an application backwards out of the employer stages.
    if ap.status in ('shortlisted', 'interview_scheduled', 'interview_completed', 'offer_received', 'offer_accepted', 'internship_started', 'internship_completed', 'not_selected')
       and p_status <> 'withdrawn' then raise exception 'locked' using errcode = 'P0001'; end if;
    update public.stepup_applications set status = p_status, participant_note = coalesce(nullif(left(coalesce(p_note, ''), 2000), ''), participant_note),
      share_consent_at = case when p_share then coalesce(share_consent_at, now()) else share_consent_at end
    where id = ap.id returning * into ap;
  end if;
  return ap;
end $$;
revoke all on function public.stepup_my_application(uuid, text, text, boolean) from public, anon;
grant execute on function public.stepup_my_application(uuid, text, text, boolean) to authenticated;

-- Participant assignment submission (paid participants, assignments of their cohort and package).
create or replace function public.stepup_submit_assignment(p_assignment uuid, p_link text, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); asg public.stepup_assignments; reg public.stepup_registrations;
begin
  select * into asg from public.stepup_assignments where id = p_assignment;
  if asg.id is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  select * into reg from public.stepup_registrations where user_id = uid and cohort_id = asg.cohort_id and status in ('paid', 'completed');
  if reg.id is null or not (reg.package_code = any (asg.packages)) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if nullif(trim(coalesce(p_link, '')), '') is null and nullif(trim(coalesce(p_text, '')), '') is null then raise exception 'invalid: empty' using errcode = '22023'; end if;
  if nullif(trim(coalesce(p_link, '')), '') is not null and p_link !~ '^https://' then raise exception 'invalid: link' using errcode = '22023'; end if;
  insert into public.stepup_submissions (assignment_id, registration_id, link_url, text_answer)
  values (p_assignment, reg.id, nullif(trim(coalesce(p_link, '')), ''), nullif(left(trim(coalesce(p_text, '')), 6000), ''))
  on conflict (assignment_id, registration_id) do update set link_url = excluded.link_url, text_answer = excluded.text_answer, submitted_at = now(),
    status = case when public.stepup_submissions.status = 'reviewed' then 'reviewed' else 'submitted' end;
end $$;
revoke all on function public.stepup_submit_assignment(uuid, text, text) from public, anon;
grant execute on function public.stepup_submit_assignment(uuid, text, text) to authenticated;

-- Participant onboarding checklist ticks (only known keys).
create or replace function public.stepup_tick(p_key text, p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_key not in ('profile', 'community', 'schedule', 'week1', 'elco') then raise exception 'invalid: key' using errcode = '22023'; end if;
  update public.stepup_registrations set checklist = checklist || jsonb_build_object(p_key, coalesce(p_done, false))
  where user_id = (select auth.uid()) and status in ('paid', 'completed');
end $$;
revoke all on function public.stepup_tick(text, boolean) from public, anon;
grant execute on function public.stepup_tick(text, boolean) to authenticated;

-- ── Server-only payment functions (service role) ────────────────────────────────────────────────────────────────
-- Seats taken in a cohort (paid + open orders not yet expired), optionally for one package.
create or replace function public.stepup_seats_taken(p_cohort uuid, p_package text default null, p_except uuid default null) returns integer
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.stepup_registrations r where r.cohort_id = p_cohort and r.status in ('paid', 'completed')
            and (p_package is null or r.package_code = p_package) and (p_except is null or r.id <> p_except))
       + (select count(distinct o.registration_id) from public.stepup_orders o join public.stepup_registrations r on r.id = o.registration_id
            where r.cohort_id = p_cohort and o.status in ('created', 'pending') and o.expires_at > now() and r.status not in ('paid', 'completed')
            and (p_package is null or o.package_code = p_package) and (p_except is null or r.id <> p_except))::integer
$$;
revoke all on function public.stepup_seats_taken(uuid, text, uuid) from public, anon, authenticated;

-- Creates (or returns the live) order for a submitted registration. The server decides the amount.
create or replace function public.stepup_create_order(p_user uuid, p_registration uuid, p_order_id text, p_environment text, p_ttl_min integer)
returns public.stepup_orders
language plpgsql security definer set search_path = '' as $$
declare r public.stepup_registrations; c public.stepup_cohorts; p public.stepup_packages; s public.stepup_settings; o public.stepup_orders;
  eb boolean; amt integer;
begin
  perform pg_advisory_xact_lock(hashtext('stepup-order:' || p_registration::text));
  select * into s from public.stepup_settings where id;
  select * into r from public.stepup_registrations where id = p_registration and user_id = p_user for update;
  if r.id is null then raise exception 'not_found'; end if;
  if r.status in ('paid', 'completed') then raise exception 'already_paid'; end if;
  if r.status <> 'submitted' or r.package_code is null then raise exception 'not_submitted'; end if;
  select * into c from public.stepup_cohorts where id = r.cohort_id for update;
  if not s.checkout_open then raise exception 'checkout_closed'; end if;
  if c.status <> 'open' or (c.registration_closes_at is not null and now() > c.registration_closes_at)
     or (c.registration_opens_at is not null and now() < c.registration_opens_at) then raise exception 'cohort_not_open'; end if;
  select * into p from public.stepup_packages where code = r.package_code and active;
  if p.code is null then raise exception 'package_unavailable'; end if;
  -- A live order for the same package continues ("Continue payment").
  select * into o from public.stepup_orders where registration_id = r.id and status in ('created', 'pending') and expires_at > now() and package_code = p.code
    order by created_at desc limit 1;
  if o.id is not null then return o; end if;
  update public.stepup_orders set status = 'cancelled', updated_at = now() where registration_id = r.id and status in ('created', 'pending') and package_code <> p.code
    and midtrans_transaction_id is null;
  if public.stepup_seats_taken(c.id, null, r.id) >= c.capacity then raise exception 'cohort_full'; end if;
  if p.code = 'elite' and public.stepup_seats_taken(c.id, 'elite', r.id) >= c.elite_cap then raise exception 'elite_full'; end if;
  eb := c.early_bird_ends_at is not null and now() <= c.early_bird_ends_at and c.early_bird_percent > 0;
  amt := case when eb then (round(p.price_idr * (100 - c.early_bird_percent) / 100.0 / 1000) * 1000)::integer else p.price_idr end;
  insert into public.stepup_orders (order_id, registration_id, user_id, package_code, item_name, list_price_idr, amount_idr, early_bird, environment, invoice_no, expires_at)
  values (p_order_id, r.id, p_user, p.code, 'Step Up ' || p.name || ' · ' || c.name, p.price_idr, amt, eb, p_environment,
    'SUI-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.stepup_invoice_seq')::text, 5, '0'), now() + make_interval(mins => p_ttl_min))
  returning * into o;
  return o;
end $$;
revoke all on function public.stepup_create_order(uuid, uuid, text, text, integer) from public, anon, authenticated;

create or replace function public.stepup_order_snap(p_order_id text, p_token text, p_redirect text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_token is null then
    update public.stepup_orders set status = 'failed', updated_at = now() where order_id = p_order_id and status = 'created';
  else
    update public.stepup_orders set snap_token = p_token, snap_redirect_url = p_redirect, status = 'pending', updated_at = now() where order_id = p_order_id and status = 'created';
  end if;
end $$;
revoke all on function public.stepup_order_snap(text, text, text) from public, anon, authenticated;

-- Payment state machine (called only after Midtrans's status was re-read). Paid always wins; repeats are idempotent.
create or replace function public.stepup_apply_payment(p_order_id text, p_result text, p_gross_amount numeric, p_currency text,
  p_transaction_id text, p_payment_type text, p_transaction_status text, p_fraud_status text) returns text
language plpgsql security definer set search_path = '' as $$
declare o public.stepup_orders; r public.stepup_registrations; c public.stepup_cohorts; p public.stepup_packages; v_over boolean := false;
begin
  select * into o from public.stepup_orders where order_id = p_order_id for update;
  if o.id is null then return 'unknown_order'; end if;
  if p_gross_amount is null or round(p_gross_amount) <> o.amount_idr or coalesce(p_currency, 'IDR') <> 'IDR' then
    update public.stepup_orders set needs_review = true, review_reason = 'amount_mismatch', updated_at = now() where id = o.id;
    return 'amount_mismatch';
  end if;
  update public.stepup_orders set midtrans_transaction_id = coalesce(p_transaction_id, midtrans_transaction_id), payment_type = coalesce(p_payment_type, payment_type),
    last_transaction_status = p_transaction_status, fraud_status = p_fraud_status, updated_at = now() where id = o.id;
  if p_result = 'paid' then
    if o.status in ('paid', 'partially_refunded') then return 'already_paid'; end if;
    if o.status = 'refunded' then return 'ignored_after_refunded'; end if;
    select * into r from public.stepup_registrations where id = o.registration_id for update;
    if r.status in ('paid', 'completed') then
      -- Paid twice for one registration: keep the money on record and flag a refund.
      update public.stepup_orders set status = 'paid', paid_at = now(), needs_review = true, review_reason = 'duplicate_payment_refund_needed',
        receipt_no = 'SUR-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.stepup_receipt_seq')::text, 5, '0'), updated_at = now() where id = o.id;
      return 'duplicate';
    end if;
    select * into c from public.stepup_cohorts where id = r.cohort_id for update;
    select * into p from public.stepup_packages where code = o.package_code;
    v_over := public.stepup_seats_taken(c.id, null, r.id) >= c.capacity or (o.package_code = 'elite' and public.stepup_seats_taken(c.id, 'elite', r.id) >= c.elite_cap);
    update public.stepup_orders set status = 'paid', paid_at = now(), needs_review = needs_review or v_over,
      review_reason = case when v_over then 'paid_over_capacity' else review_reason end,
      receipt_no = 'SUR-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.stepup_receipt_seq')::text, 5, '0'), updated_at = now() where id = o.id;
    update public.stepup_registrations set status = 'paid', paid_at = now(), package_code = o.package_code,
      elco_grant_status = case when coalesce(p.elco_pro_months, 0) > 0 then 'pending' else 'not_included' end where id = r.id;
    return case when v_over then 'activated_over_capacity' else 'activated' end;
  end if;
  if p_result in ('refunded', 'cancelled') and o.status in ('paid', 'partially_refunded') then
    update public.stepup_orders set status = p_result, needs_review = true, review_reason = 'payment_' || p_result || '_after_paid', updated_at = now() where id = o.id;
    update public.stepup_registrations set status = 'cancelled' where id = o.registration_id and status = 'paid'
      and not exists (select 1 from public.stepup_orders x where x.registration_id = o.registration_id and x.id <> o.id and x.status = 'paid');
    return 'revoked';
  end if;
  if p_result = 'partially_refunded' and o.status = 'paid' then
    update public.stepup_orders set status = 'partially_refunded', needs_review = true, review_reason = 'partial_refund', updated_at = now() where id = o.id;
    return 'partial_refund_recorded';
  end if;
  if o.status in ('paid', 'partially_refunded', 'refunded') then return 'ignored_stale'; end if;
  if p_result in ('pending', 'failed', 'expired', 'cancelled') then
    update public.stepup_orders set status = p_result, updated_at = now() where id = o.id;
    return p_result;
  end if;
  return 'unknown_status';
end $$;
revoke all on function public.stepup_apply_payment(text, text, numeric, text, text, text, text, text) from public, anon, authenticated;

create or replace function public.stepup_expire_stale() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with x as (update public.stepup_orders set status = 'expired', updated_at = now()
    where status in ('created', 'pending') and expires_at < now() - interval '30 minutes' and midtrans_transaction_id is null returning 1)
  select count(*) into n from x;
  return n;
end $$;
revoke all on function public.stepup_expire_stale() from public, anon, authenticated;

-- "Notify me" on /step-up before registration opens: stored as an inquiry (kind step_up), read by staff in Company OS.
do $inq$ begin
  if to_regclass('public.inquiries') is not null then
    alter table public.inquiries drop constraint if exists inquiries_kind_check;
    alter table public.inquiries add constraint inquiries_kind_check check (kind in ('partner', 'school', 'careers', 'membership_waitlist', 'step_up'));
  end if;
end $inq$;
