-- Company OS: organisation-wide manager access, change history with revert, configurable targets, policy
-- acknowledgements, apprentice access changes, and the confidential internal people database. Idempotent.
--
-- Access model after this migration
--   Founder   : everything (unchanged).
--   Manager   : view AND edit every OPEN division workspace (not only their own). Restricted workspaces (Finance, Legal)
--               and records marked Restricted stay closed unless a founder grants them, exactly as before.
--   Member    : unchanged (own divisions, grants).
--   Apprentice: unchanged read model (own records + onboarding RPCs); must accept the confidentiality undertaking
--               before the invitation can be accepted.
--   Confidential people database: founders, the People division manager(s), and anyone with a live `people` grant.
--               Not managers in general. Contact fields are sealed by the server (AES-256-GCM) before they are stored.

-- ── 1. Organisation-wide manager visibility and editing ────────────────────────────────────────────────────────────
create or replace function public.os_is_org_manager() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.os_people p where p.id = public.os_current_person() and p.status = 'active' and p.org_role = 'manager')
$$;
revoke all on function public.os_is_org_manager() from public, anon;
grant execute on function public.os_is_org_manager() to authenticated;

-- Founders or managers: the people who may correct operational data anywhere it is not restricted.
create or replace function public.os_is_leadership() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_is_founder() or public.os_is_org_manager()
$$;
revoke all on function public.os_is_leadership() from public, anon;
grant execute on function public.os_is_leadership() to authenticated;

create or replace function public.os_workspace_access(p_division text, p_level text default 'view') returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_division is null or public.os_current_person() is null then false
    when public.os_is_founder() then true
    when public.os_has_grant('division', p_division, p_level) then true
    when not public.os_is_staff() then false
    when public.os_in_division(p_division) then true
    -- Managers coordinate the whole organisation: every open division, view and edit. Restricted divisions are not opened.
    when public.os_is_org_manager() and not public.os_division_restricted(p_division) then true
    else public.os_workspace_role_active(p_division,
           case when p_level = 'view' then array['viewer', 'member', 'officer', 'approver', 'signatory', 'lead']
                else array['member', 'officer', 'approver', 'signatory', 'lead'] end)
  end
$$;

-- ── 2. Configurable targets (no hard-coded numbers in the app) ─────────────────────────────────────────────────────
create table if not exists public.os_targets (
  id            bigint generated always as identity primary key,
  key           text not null check (key ~ '^[a-z0-9_]{3,60}$'),
  scope         text not null default 'all' check (length(scope) between 1 and 80),  -- e.g. 'all', 'instagram', 'linkedin'
  value         numeric not null check (value >= 0),
  unit          text check (unit is null or length(unit) <= 40),
  effective_from date not null default (now() at time zone 'Asia/Jakarta')::date,
  note          text check (note is null or length(note) <= 500),
  set_by        text default public.os_current_person(),
  set_at        timestamptz not null default now(),
  unique (key, scope, effective_from)
);
alter table public.os_targets enable row level security;
revoke all on public.os_targets from anon, authenticated;
grant select, insert, update, delete on public.os_targets to authenticated;
grant all on public.os_targets to service_role;
drop policy if exists os_targets_read on public.os_targets;
create policy os_targets_read on public.os_targets for select to authenticated using (public.os_is_staff());
drop policy if exists os_targets_write on public.os_targets;
create policy os_targets_write on public.os_targets for all to authenticated using (public.os_is_leadership()) with check (public.os_is_leadership());

-- The target that applies on a date: the latest effective row for (key, scope), falling back to scope 'all'.
create or replace function public.os_target(p_key text, p_scope text default 'all', p_on date default null) returns numeric
language sql stable security definer set search_path = '' as $$
  select t.value from public.os_targets t
  where t.key = p_key and t.scope in (coalesce(p_scope, 'all'), 'all') and t.effective_from <= coalesce(p_on, (now() at time zone 'Asia/Jakarta')::date)
  order by (t.scope = coalesce(p_scope, 'all')) desc, t.effective_from desc limit 1
$$;
revoke all on function public.os_target(text, text, date) from public, anon;
grant execute on function public.os_target(text, text, date) to authenticated;

-- Initial values the founder set on 17 Dec 2026. Follower-growth targets are left unset on purpose: a founder or
-- manager enters them in Growth → Targets.
insert into public.os_targets (key, scope, value, unit, effective_from, note, set_by)
values ('content_min_likes', 'all', 50, 'likes per post (7-day report)', date '2026-12-17', 'Initial minimum set by the founder (17 Dec 2026). Adjustable by founders and managers.', null),
       ('people_member_stories_monthly', 'all', 4, 'member stories per month', date '2026-12-17', 'People KPI set by the founder (17 Dec 2026).', null)
on conflict (key, scope, effective_from) do nothing;

-- ── 3. Change history with before/after values and revert ──────────────────────────────────────────────────────────
create table if not exists public.os_change_log (
  id            bigint generated always as identity primary key,
  at            timestamptz not null default now(),
  actor_person_id text,
  table_name    text not null,
  row_id        text not null,
  op            text not null check (op in ('insert', 'update', 'delete')),
  changed_cols  text[] not null default '{}',
  before        jsonb,
  after         jsonb,
  keys_only     boolean not null default false,
  sensitivity   text,
  reason        text check (reason is null or length(reason) <= 500),
  revert_of     bigint references public.os_change_log (id) on delete set null
);
create index if not exists os_change_log_row on public.os_change_log (table_name, row_id, at desc);
create index if not exists os_change_log_at on public.os_change_log (at desc);
create index if not exists os_change_log_actor on public.os_change_log (actor_person_id, at desc);
alter table public.os_change_log enable row level security;
revoke all on public.os_change_log from anon, authenticated;
grant select on public.os_change_log to authenticated;
grant all on public.os_change_log to service_role;
-- Founders see all history; managers see history of everything that is not Restricted; anyone else sees their own
-- changes. The private people table stores column names only (keys_only), never values.
drop policy if exists os_change_log_read on public.os_change_log;
create policy os_change_log_read on public.os_change_log for select to authenticated using (
  public.os_is_founder()
  or (public.os_is_org_manager() and coalesce(sensitivity, 'Internal') <> 'Restricted')
  or (public.os_is_staff() and actor_person_id = public.os_current_person()));

-- Generic trigger. TG_ARGV[0] = primary-key column (default id); TG_ARGV[1] = 'keys_only' to keep values out.
create or replace function public.os_track_changes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  pk text := coalesce(tg_argv[0], 'id'); keys_only boolean := coalesce(tg_argv[1], '') = 'keys_only';
  o jsonb; n jsonb; cols text[] := '{}'; k text; rid text; sens text; why text; rev bigint;
begin
  if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      if k not in ('updated_at', 'stage_changed_at', 'search_vector') and (o -> k) is distinct from (n -> k) then cols := cols || k; end if;
    end loop;
    if cardinality(cols) = 0 then return new; end if;
  elsif tg_op = 'INSERT' then
    select coalesce(array_agg(x), '{}') into cols from jsonb_object_keys(n) x;
  else
    select coalesce(array_agg(x), '{}') into cols from jsonb_object_keys(o) x;
  end if;
  rid := coalesce(n ->> pk, o ->> pk);
  sens := coalesce(n ->> 'sensitivity', o ->> 'sensitivity');
  why := nullif(current_setting('os.change_reason', true), '');
  rev := nullif(current_setting('os.revert_of', true), '')::bigint;
  insert into public.os_change_log (actor_person_id, table_name, row_id, op, changed_cols, before, after, keys_only, sensitivity, reason, revert_of)
  values (public.os_current_person(), tg_table_name, rid, lower(tg_op), cols,
          case when keys_only then null when tg_op = 'UPDATE' then (select jsonb_object_agg(c, o -> c) from unnest(cols) c) else o end,
          case when keys_only then null when tg_op = 'UPDATE' then (select jsonb_object_agg(c, n -> c) from unnest(cols) c) else n end,
          keys_only, sens, left(why, 500), rev);
  return coalesce(new, old);
end $$;
revoke all on function public.os_track_changes() from public, anon, authenticated;

-- Attach to the operational registers founders and managers correct by hand.
do $$
declare t text; pk text;
begin
  for t, pk in select * from (values ('os_tasks', 'id'), ('os_projects', 'id'), ('os_campaign_items', 'id'), ('os_campaigns', 'id'),
                                     ('os_content_pillars', 'id'), ('os_partnerships', 'id'), ('os_events', 'id'), ('os_kpis', 'id'),
                                     ('os_person_profiles', 'person_id'), ('os_targets', 'id'), ('os_growth_experiments', 'id')) v(t, pk) loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists os_track_changes on public.%I', t);
      execute format('create trigger os_track_changes after insert or update or delete on public.%I for each row execute function public.os_track_changes(%L)', t, pk);
    end if;
  end loop;
end $$;

-- Lets the person who just made a change say why (low-risk edits don't force a reason). Own change, within 30 minutes.
create or replace function public.os_change_annotate(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Write the reason' using errcode = '22023'; end if;
  update public.os_change_log set reason = left(trim(p_reason), 500)
  where id = p_id and actor_person_id = public.os_current_person() and at > now() - interval '30 minutes' and reason is null;
  if not found then raise exception 'Only your own recent change can be annotated' using errcode = '42501'; end if;
end $$;
revoke all on function public.os_change_annotate(bigint, text) from public, anon;
grant execute on function public.os_change_annotate(bigint, text) to authenticated;

-- Revert one change. Runs with the CALLER's rights (security invoker): RLS, column grants and workflow guards on the
-- target table still apply, so a revert can never do more than the person could do by hand. Founders and managers only.
--   update → the changed columns go back to their previous values, but only if nobody changed them again since;
--   delete → the row is restored as it was;
--   insert → the row is removed (needs p_confirm, because it deletes).
create or replace function public.os_revert_change(p_id bigint, p_reason text, p_confirm boolean default false) returns void
language plpgsql security invoker set search_path = '' as $$
declare c public.os_change_log; pk text; cur jsonb; col text; sets text; allowed text[] := array['os_tasks', 'os_projects', 'os_campaign_items', 'os_campaigns', 'os_content_pillars', 'os_partnerships', 'os_events', 'os_kpis', 'os_person_profiles', 'os_targets', 'os_growth_experiments', 'os_speakers', 'os_speaker_approaches', 'os_member_goals', 'os_circle_sessions', 'os_monthly_reports', 'os_follower_counts', 'os_content_distributions'];
begin
  if not public.os_is_leadership() then raise exception 'Only founders and managers can revert changes' using errcode = '42501'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Say why you are reverting' using errcode = '22023'; end if;
  select * into c from public.os_change_log where id = p_id;
  if not found then raise exception 'Change not found' using errcode = 'P0002'; end if;
  if c.keys_only then raise exception 'This change has no stored values to restore' using errcode = '22023'; end if;
  if not (c.table_name = any (allowed)) then raise exception 'Changes to this register can''t be reverted here' using errcode = '22023'; end if;
  if exists (select 1 from public.os_change_log x where x.revert_of = c.id) then raise exception 'Already reverted' using errcode = '23505'; end if;
  pk := case when c.table_name = 'os_person_profiles' then 'person_id' else 'id' end;
  perform set_config('os.change_reason', 'Revert of change #' || c.id || ': ' || left(trim(p_reason), 400), true);
  perform set_config('os.revert_of', c.id::text, true);
  if c.op = 'update' then
    execute format('select to_jsonb(t) from public.%I t where t.%I::text = $1', c.table_name, pk) into cur using c.row_id;
    if cur is null then raise exception 'The record no longer exists (or you can''t see it)' using errcode = 'P0002'; end if;
    foreach col in array c.changed_cols loop
      if (cur -> col) is distinct from (c.after -> col) then
        raise exception 'The field "%" was changed again after this edit. Revert the later change first, or edit it directly.', col using errcode = '40001';
      end if;
    end loop;
    select string_agg(format('%I = r.%I', x, x), ', ') into sets from unnest(c.changed_cols) x;
    execute format('update public.%I t set %s from jsonb_populate_record(null::public.%I, $1) r where t.%I::text = $2', c.table_name, sets, c.table_name, pk)
      using cur || c.before, c.row_id;
    if not found then raise exception 'You can''t edit this record' using errcode = '42501'; end if;
  elsif c.op = 'delete' then
    execute format('insert into public.%I overriding system value select * from jsonb_populate_record(null::public.%I, $1)', c.table_name, c.table_name) using c.before;
  else
    if not p_confirm then raise exception 'Reverting a creation deletes the record. Confirm to continue.' using errcode = '22023'; end if;
    execute format('delete from public.%I t where t.%I::text = $1', c.table_name, pk) using c.row_id;
    if not found then raise exception 'You can''t delete this record' using errcode = '42501'; end if;
  end if;
  perform set_config('os.change_reason', '', true);
  perform set_config('os.revert_of', '', true);
end $$;
revoke all on function public.os_revert_change(bigint, text, boolean) from public, anon;
grant execute on function public.os_revert_change(bigint, text, boolean) to authenticated;

-- ── 4. Policy acknowledgements (confidentiality undertaking, acceptable use, personal-data notice) ──────────────────
create table if not exists public.os_policy_acks (
  person_id    text not null references public.os_people (id) on delete cascade,
  policy_key   text not null check (policy_key in ('confidentiality', 'acceptable_use', 'people_data_notice')),
  version      text not null check (length(version) between 1 and 20),
  accepted_at  timestamptz not null default now(),
  user_agent   text check (user_agent is null or length(user_agent) <= 300),
  primary key (person_id, policy_key, version)
);
alter table public.os_policy_acks enable row level security;
revoke all on public.os_policy_acks from anon, authenticated;
grant select on public.os_policy_acks to authenticated;
grant all on public.os_policy_acks to service_role;
drop policy if exists os_policy_acks_read on public.os_policy_acks;
create policy os_policy_acks_read on public.os_policy_acks for select to authenticated using (
  person_id = public.os_current_person() or public.os_is_leadership());

-- The current versions. Bump here (and in src/lib/os/policies.ts) when the text changes; people then accept again.
create or replace function public.os_policy_version(p_key text) returns text
language sql immutable set search_path = '' as $$
  select case p_key when 'confidentiality' then '2026-12-v1' when 'acceptable_use' then '2026-12-v1' when 'people_data_notice' then '2026-12-v1' end
$$;
grant execute on function public.os_policy_version(text) to authenticated;

-- Accept a policy. Works for a signed-in person on the registry AND for an invited apprentice who has not accepted the
-- invitation yet (their Google identity matches the invited account), so the undertaking comes before any access.
create or replace function public.os_policy_accept(p_key text, p_user_agent text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person(); v jsonb;
begin
  if me is null then
    v := public.os_apprenticeship_invitation();
    if v is not null then select person_id into me from public.os_apprenticeships where id = (v ->> 'id')::uuid; end if;
  end if;
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if public.os_policy_version(p_key) is null then raise exception 'Unknown policy' using errcode = '22023'; end if;
  insert into public.os_policy_acks (person_id, policy_key, version, user_agent)
  values (me, p_key, public.os_policy_version(p_key), left(p_user_agent, 300)) on conflict do nothing;
  insert into public.os_audit_log (actor_person_id, action, target_type, target_id, detail)
  values (me, 'policy.accept', 'policy', p_key, jsonb_build_object('version', public.os_policy_version(p_key)));
end $$;
revoke all on function public.os_policy_accept(text, text) from public, anon;
grant execute on function public.os_policy_accept(text, text) to authenticated;

create or replace function public.os_policy_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (
    select coalesce(public.os_current_person(),
                    (select a.person_id from public.os_apprenticeships a where a.id = (public.os_apprenticeship_invitation() ->> 'id')::uuid)) id)
  select coalesce(jsonb_object_agg(k, exists (select 1 from public.os_policy_acks x, me where x.person_id = me.id and x.policy_key = k and x.version = public.os_policy_version(k))), '{}'::jsonb)
  from unnest(array['confidentiality', 'acceptable_use', 'people_data_notice']) k
$$;
revoke all on function public.os_policy_status() from public, anon;
grant execute on function public.os_policy_status() to authenticated;

-- ── 5. Apprentices: undertaking before acceptance; acceptance opens view-only access; confirmed upgrade ────────────
-- The invitation itself is People/HR's approval, so accepting it (after the undertaking) opens the restricted
-- Apprentice access straight away instead of waiting for a second manual activation.
create or replace function public.os_apprenticeship_accept() returns void
language plpgsql security definer set search_path = '' as $$
declare v jsonb := public.os_apprenticeship_invitation(); v_id uuid; v_person text;
begin
  if v is null then raise exception 'No apprenticeship invitation for this Google account' using errcode = 'P0002'; end if;
  v_id := (v ->> 'id')::uuid;
  select person_id into v_person from public.os_apprenticeships where id = v_id;
  if not exists (select 1 from public.os_policy_acks where person_id = v_person and policy_key = 'confidentiality' and version = public.os_policy_version('confidentiality'))
     or not exists (select 1 from public.os_policy_acks where person_id = v_person and policy_key = 'acceptable_use' and version = public.os_policy_version('acceptable_use')) then
    raise exception 'Read and accept the confidentiality undertaking and acceptable-use terms first' using errcode = '23514';
  end if;
  perform public.os_claim_account();
  update public.os_apprenticeships set status = 'accepted', accepted_at = coalesce(accepted_at, now()), updated_at = now() where id = v_id and status = 'invited';
  update public.os_people set status = 'onboarding', updated_at = now() where id = v_person and status = 'invited' and org_role = 'apprentice';
  update public.os_apprenticeships set status = 'active', activated_at = now(), activated_by = v_person,
    starts_on = coalesce(starts_on, (now() at time zone 'Asia/Jakarta')::date),
    ends_on = coalesce(ends_on, coalesce(starts_on, (now() at time zone 'Asia/Jakarta')::date) + duration_days), updated_at = now()
  where id = v_id and status = 'accepted';
  insert into public.os_audit_log (actor_person_id, action, target_type, target_id, detail)
  values (v_person, 'apprenticeship.accept', 'apprenticeship', v_id::text, '{"activated": true}');
end $$;

-- Upgrade to Associate: never automatic, never by date. The apprentice's manager, the division manager, People/HR or a
-- founder confirms five facts; every confirmation is stored in the audit log with who did it.
create or replace function public.os_apprenticeship_upgrade(p_id uuid, p_checks jsonb, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.os_apprenticeships; k text;
begin
  if not public.os_apprenticeship_can_manage(p_id) then raise exception 'Only the apprentice''s manager, the division manager, People/HR or a founder can upgrade access' using errcode = '42501'; end if;
  select * into a from public.os_apprenticeships where id = p_id for update;
  if not found then raise exception 'Apprenticeship not found' using errcode = 'P0002'; end if;
  if a.status not in ('active', 'in_review') then raise exception 'This apprenticeship isn''t active' using errcode = '23514'; end if;
  foreach k in array array['onboarding_completed', 'policies_understood', 'division_assigned', 'involved_in_work', 'ready_for_permissions'] loop
    if coalesce((p_checks ->> k)::boolean, false) is not true then raise exception 'Confirm: %', replace(k, '_', ' ') using errcode = '23514'; end if;
  end loop;
  if length(trim(coalesce(p_note, ''))) < 10 then raise exception 'Write a short note on why they are ready' using errcode = '23514'; end if;
  update public.os_apprenticeships set review_note = coalesce(review_note, left(trim(p_note), 4000)), updated_at = now() where id = p_id;
  update public.os_people set org_role = 'member', status = 'active', updated_at = now() where id = a.person_id and org_role = 'apprentice';
  insert into public.os_person_divisions (person_id, division_id) values (a.person_id, a.division_id) on conflict do nothing;
  update public.os_apprenticeships set status = 'converted', converted_at = now(), converted_by = public.os_current_person(), updated_at = now() where id = p_id;
  perform public.os_apprenticeship_log(p_id, 'upgrade', jsonb_build_object('person', a.person_id, 'checks', p_checks, 'note', left(trim(p_note), 500)));
end $$;
revoke all on function public.os_apprenticeship_upgrade(uuid, jsonb, text) from public, anon;
grant execute on function public.os_apprenticeship_upgrade(uuid, jsonb, text) to authenticated;

-- ── 6. Confidential internal people database ────────────────────────────────────────────────────────────────────────
-- Data minimisation: only what team administration needs (see docs/COMPANY-OS-PEOPLE-DATA.md for the purpose of each
-- field). No bank details, national ID, religion or health data. Phone, personal email, date of birth and the
-- emergency contact are sealed by the server before they reach this table; the database never sees them in clear.
create or replace function public.os_people_db_access() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_is_founder()
      or (public.os_is_staff() and public.os_manages_division('DIV-05'))
      or (public.os_is_staff() and public.os_has_grant('people', 'HQ', 'view'))
$$;
revoke all on function public.os_people_db_access() from public, anon;
grant execute on function public.os_people_db_access() to authenticated;

create table if not exists public.os_people_private (
  person_id          text primary key references public.os_people (id) on delete cascade,
  legal_name         text check (legal_name is null or length(legal_name) between 2 and 160),
  preferred_name     text check (preferred_name is null or length(preferred_name) <= 60),
  university         text check (university is null or length(university) <= 160),
  faculty            text check (faculty is null or length(faculty) <= 160),
  major              text check (major is null or length(major) <= 160),
  education_status   text check (education_status is null or education_status in ('high_school', 'undergraduate', 'postgraduate', 'graduated', 'not_studying', 'other')),
  semester           int check (semester is null or semester between 1 and 16),
  domicile_city      text check (domicile_city is null or length(domicile_city) <= 120),
  batch              text check (batch is null or length(batch) <= 40),
  linkedin_url       text check (linkedin_url is null or (linkedin_url ~ '^https://' and length(linkedin_url) <= 300)),
  instagram_handle   text check (instagram_handle is null or instagram_handle ~ '^@?[A-Za-z0-9._]{1,30}$'),
  phone_sealed       text check (phone_sealed is null or phone_sealed ~ '^v1\.'),
  personal_email_sealed text check (personal_email_sealed is null or personal_email_sealed ~ '^v1\.'),
  birth_date_sealed  text check (birth_date_sealed is null or birth_date_sealed ~ '^v1\.'),
  emergency_sealed   text check (emergency_sealed is null or emergency_sealed ~ '^v1\.'),
  is_minor           boolean,                     -- derived by the server from the date of birth (guardian consent rules)
  consent_version    text,
  consent_at         timestamptz,
  submitted_at       timestamptz,
  -- Administration (founders / People): agreement and certificate status, as in the Batch 3 register.
  contract_sent_on   date,
  contract_signed_on date,
  certificate_issued_on date,
  admin_notes        text check (admin_notes is null or length(admin_notes) <= 2000),
  retain_until       date,
  updated_at         timestamptz not null default now(),
  updated_by         text
);
alter table public.os_people_private enable row level security;
revoke all on public.os_people_private from anon, authenticated;
grant select, update (legal_name, preferred_name, university, faculty, major, education_status, semester, domicile_city, batch, linkedin_url,
  instagram_handle, phone_sealed, personal_email_sealed, birth_date_sealed, emergency_sealed, is_minor, contract_sent_on, contract_signed_on,
  certificate_issued_on, admin_notes, retain_until) on public.os_people_private to authenticated;
grant all on public.os_people_private to service_role;
drop policy if exists os_people_private_read on public.os_people_private;
create policy os_people_private_read on public.os_people_private for select to authenticated using (public.os_people_db_access());
drop policy if exists os_people_private_update on public.os_people_private;
create policy os_people_private_update on public.os_people_private for update to authenticated using (public.os_people_db_access()) with check (public.os_people_db_access());
-- No insert or delete policy: a person submits their own row through os_people_private_submit; erasure is a
-- founder-only RPC.

create or replace function public.os_people_private_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin new.updated_at := now(); new.updated_by := public.os_current_person(); return new; end $$;
drop trigger if exists os_people_private_touch on public.os_people_private;
create trigger os_people_private_touch before update on public.os_people_private for each row execute function public.os_people_private_touch();
drop trigger if exists os_track_changes on public.os_people_private;
create trigger os_track_changes after insert or update or delete on public.os_people_private for each row execute function public.os_track_changes('person_id', 'keys_only');

-- Every read of a confidential record is logged (who, whose record, what). Monitoring flags unusual volume.
create table if not exists public.os_people_private_access (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor_person_id text not null,
  person_id   text,
  action      text not null check (action in ('list', 'view', 'reveal', 'edit', 'submit', 'erase'))
);
create index if not exists os_ppa_actor on public.os_people_private_access (actor_person_id, at desc);
alter table public.os_people_private_access enable row level security;
revoke all on public.os_people_private_access from anon, authenticated;
grant select on public.os_people_private_access to authenticated;
grant all on public.os_people_private_access to service_role;
drop policy if exists os_ppa_read on public.os_people_private_access;
create policy os_ppa_read on public.os_people_private_access for select to authenticated using (public.os_is_founder());

create or replace function public.os_people_private_log(p_person text, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person();
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if p_action not in ('list', 'view', 'reveal', 'edit') or not public.os_people_db_access() then raise exception 'Not allowed' using errcode = '42501'; end if;
  insert into public.os_people_private_access (actor_person_id, person_id, action) values (me, p_person, p_action);
end $$;
revoke all on function public.os_people_private_log(text, text) from public, anon;
grant execute on function public.os_people_private_log(text, text) to authenticated;

-- Self-submission (the secure form). Values arrive already sealed by the server route; this only writes the caller's
-- own row and never returns anyone's data.
create or replace function public.os_people_private_submit(p jsonb) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person(); now_ts timestamptz := now();
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if coalesce((p ->> 'consent')::boolean, false) is not true then raise exception 'Consent is required to submit' using errcode = '23514'; end if;
  if length(trim(coalesce(p ->> 'legal_name', ''))) < 2 then raise exception 'Enter your full legal name' using errcode = '22023'; end if;
  if coalesce(p ->> 'phone_sealed', '') !~ '^v1\.' then raise exception 'Enter your WhatsApp number' using errcode = '22023'; end if;
  insert into public.os_people_private as x (person_id, legal_name, preferred_name, university, faculty, major, education_status, semester, domicile_city,
    batch, linkedin_url, instagram_handle, phone_sealed, personal_email_sealed, birth_date_sealed, emergency_sealed, is_minor, consent_version, consent_at, submitted_at, updated_by)
  values (me, trim(p ->> 'legal_name'), nullif(trim(p ->> 'preferred_name'), ''), nullif(trim(p ->> 'university'), ''), nullif(trim(p ->> 'faculty'), ''),
    nullif(trim(p ->> 'major'), ''), nullif(p ->> 'education_status', ''), nullif(p ->> 'semester', '')::int, nullif(trim(p ->> 'domicile_city'), ''),
    nullif(trim(p ->> 'batch'), ''), nullif(trim(p ->> 'linkedin_url'), ''), nullif(trim(p ->> 'instagram_handle'), ''), p ->> 'phone_sealed',
    nullif(p ->> 'personal_email_sealed', ''), nullif(p ->> 'birth_date_sealed', ''), nullif(p ->> 'emergency_sealed', ''), (p ->> 'is_minor')::boolean,
    public.os_policy_version('people_data_notice'), now_ts, now_ts, me)
  on conflict (person_id) do update set legal_name = excluded.legal_name, preferred_name = excluded.preferred_name, university = excluded.university,
    faculty = excluded.faculty, major = excluded.major, education_status = excluded.education_status, semester = excluded.semester,
    domicile_city = excluded.domicile_city, batch = coalesce(excluded.batch, x.batch), linkedin_url = excluded.linkedin_url, instagram_handle = excluded.instagram_handle,
    phone_sealed = excluded.phone_sealed, personal_email_sealed = excluded.personal_email_sealed, birth_date_sealed = excluded.birth_date_sealed,
    emergency_sealed = excluded.emergency_sealed, is_minor = excluded.is_minor, consent_version = excluded.consent_version, consent_at = excluded.consent_at,
    submitted_at = excluded.submitted_at;
  insert into public.os_policy_acks (person_id, policy_key, version) values (me, 'people_data_notice', public.os_policy_version('people_data_notice')) on conflict do nothing;
  insert into public.os_people_private_access (actor_person_id, person_id, action) values (me, me, 'submit');
  return now_ts;
end $$;
revoke all on function public.os_people_private_submit(jsonb) from public, anon;
grant execute on function public.os_people_private_submit(jsonb) to authenticated;

-- What the person may know about their own submission: only whether and when they submitted.
create or replace function public.os_people_private_my_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('submitted_at', x.submitted_at, 'consent_version', x.consent_version)
  from public.os_people_private x where x.person_id = public.os_current_person()
$$;
revoke all on function public.os_people_private_my_status() from public, anon;
grant execute on function public.os_people_private_my_status() to authenticated;

-- Erasure on request or at the end of retention (UU PDP No. 27/2022, right to deletion). Founders only, with a reason.
create or replace function public.os_people_private_erase(p_person text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.os_is_founder() then raise exception 'Only founders can erase personal data' using errcode = '42501'; end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Give the reason (request or end of retention)' using errcode = '22023'; end if;
  perform set_config('os.change_reason', 'Erasure: ' || left(trim(p_reason), 450), true);
  delete from public.os_people_private where person_id = p_person;
  insert into public.os_people_private_access (actor_person_id, person_id, action) values (public.os_current_person(), p_person, 'erase');
  insert into public.os_audit_log (actor_person_id, action, target_type, target_id, detail)
  values (public.os_current_person(), 'people_private.erase', 'person', p_person, jsonb_build_object('reason', left(trim(p_reason), 450)));
end $$;
revoke all on function public.os_people_private_erase(text, text) from public, anon;
grant execute on function public.os_people_private_erase(text, text) to authenticated;

-- Retention: 12 months after someone leaves (offboarded / revoked), unless a founder sets another date.
create or replace function public.os_people_private_retention() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('offboarded', 'revoked') and old.status is distinct from new.status then
    update public.os_people_private set retain_until = coalesce(retain_until, ((now() at time zone 'Asia/Jakarta')::date + 365)) where person_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists os_people_private_retention on public.os_people;
create trigger os_people_private_retention after update of status on public.os_people for each row execute function public.os_people_private_retention();

-- Monitoring: people who opened more confidential records than usual in the last 24 hours (founders only).
create or replace function public.os_people_private_alerts() returns table (actor_person_id text, views bigint, first_at timestamptz, last_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.actor_person_id, count(*), min(a.at), max(a.at) from public.os_people_private_access a
  where public.os_is_founder() and a.at > now() - interval '24 hours' and a.action in ('view', 'reveal')
  group by 1 having count(*) >= 25 order by 2 desc
$$;
revoke all on function public.os_people_private_alerts() from public, anon;
grant execute on function public.os_people_private_alerts() to authenticated;
