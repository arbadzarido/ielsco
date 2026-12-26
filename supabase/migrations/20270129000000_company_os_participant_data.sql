-- Company OS: participant data for managers (the IELSco member and participant database, read from public.users and
-- the programme tables). See docs/COMPANY-OS-PARTICIPANT-DATA.md for the flow, the legal basis and what is never shown.
--
-- Rules, all enforced here (the page only displays what these functions return):
--   * Founders (two-step verified) always have access.
--   * Managers have access only while a founder has switched the module ON, and only after they sign the in-OS data
--     confidentiality statement (current version, typed full name, all five statements, renewed every 12 months).
--   * Associates, Apprentices and guests never have access. There is no grant for them in this version.
--   * The list shows masked email and phone. Full contact details need "Reveal" with a purpose, one person at a time,
--     at most 25 reveals per manager per 24 hours. Every list, search and reveal is logged with the purpose.
--   * Under-18 participants: managers see initials only and cannot reveal contact details (UU PDP Article 25).
--   * Never returned: date of birth (only an under-18 flag), gender, passport, emergency contacts, payment data,
--     sign-up attribution, bios or goals. No export, no bulk endpoint, nothing for the AI assistant or search.
--   * The module starts OFF. Opening it is a founder decision (os_participant_access_set).

-- ── 1. Founder switch ───────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_participant_access_config (
  id          boolean primary key default true check (id),
  enabled     boolean not null default false,
  changed_at  timestamptz,
  changed_by  text,
  note        text check (note is null or length(note) <= 500)
);
insert into public.os_participant_access_config (id) values (true) on conflict do nothing;
alter table public.os_participant_access_config enable row level security;
revoke all on public.os_participant_access_config from anon, authenticated;
grant all on public.os_participant_access_config to service_role;

-- ── 2. Confidentiality statement (per manager, versioned) ────────────────────────────────────────────────────────────
-- Bump here and in src/lib/os/participant-data.ts when the text changes; everyone signs again.
create or replace function public.os_participant_ack_version() returns text
language sql immutable set search_path = '' as $$ select '2026-12-v1' $$;
grant execute on function public.os_participant_ack_version() to authenticated;

create table if not exists public.os_participant_data_acks (
  id            bigint generated always as identity primary key,
  person_id     text not null references public.os_people (id) on delete cascade,
  version       text not null check (length(version) between 1 and 20),
  typed_name    text not null check (length(typed_name) between 2 and 160),
  statements    jsonb not null,
  accepted_at   timestamptz not null default now(),
  expires_at    timestamptz not null default (now() + interval '365 days'),
  user_agent    text check (user_agent is null or length(user_agent) <= 300),
  revoked_at    timestamptz,
  revoked_by    text,
  revoke_reason text check (revoke_reason is null or length(revoke_reason) <= 500)
);
create index if not exists os_pda_person on public.os_participant_data_acks (person_id, accepted_at desc);
alter table public.os_participant_data_acks enable row level security;
revoke all on public.os_participant_data_acks from anon, authenticated;
grant select on public.os_participant_data_acks to authenticated;
grant all on public.os_participant_data_acks to service_role;
drop policy if exists os_pda_read on public.os_participant_data_acks;
create policy os_pda_read on public.os_participant_data_acks for select to authenticated
  using (person_id = public.os_current_person() or public.os_is_founder());

create or replace function public.os_participant_ack_valid(p_person text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.os_participant_data_acks a
                 where a.person_id = p_person and a.version = public.os_participant_ack_version()
                   and a.revoked_at is null and a.expires_at > now())
$$;
revoke all on function public.os_participant_ack_valid(text) from public, anon, authenticated;

-- ── 3. Access log ───────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_participant_access_log (
  id              bigint generated always as identity primary key,
  at              timestamptz not null default now(),
  actor_person_id text not null,
  action          text not null check (action in ('list', 'reveal', 'ack', 'ack_revoke', 'enable', 'disable')),
  user_id         uuid,
  rows_returned   int,
  query           text check (query is null or length(query) <= 120),
  purpose         text,
  note            text check (note is null or length(note) <= 300)
);
create index if not exists os_pal_actor on public.os_participant_access_log (actor_person_id, at desc);
alter table public.os_participant_access_log enable row level security;
revoke all on public.os_participant_access_log from anon, authenticated;
grant select on public.os_participant_access_log to authenticated;
grant all on public.os_participant_access_log to service_role;
drop policy if exists os_pal_read on public.os_participant_access_log;
create policy os_pal_read on public.os_participant_access_log for select to authenticated
  using (public.os_is_founder() or actor_person_id = public.os_current_person());

-- ── 4. Access level ─────────────────────────────────────────────────────────────────────────────────────────────────
-- 'founder' | 'manager' | 'needs_ack' (manager, module on, not signed) | 'off' (manager, module off) | 'none'
create or replace function public.os_participant_access_level() returns text
language sql stable security definer set search_path = '' as $$
  with me as (
    select p.id, p.org_role, p.status from public.os_people p where p.id = public.os_current_person()
  )
  select case
    when public.os_is_founder() then 'founder'
    when not exists (select 1 from me where org_role = 'manager' and status = 'active') or not public.os_is_staff() then 'none'
    when not (select enabled from public.os_participant_access_config) then 'off'
    when public.os_participant_ack_valid((select id from me)) then 'manager'
    else 'needs_ack' end
$$;
revoke all on function public.os_participant_access_level() from public, anon;
grant execute on function public.os_participant_access_level() to authenticated;

create or replace function public.os_participant_access_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'level', public.os_participant_access_level(),
    'enabled', (select enabled from public.os_participant_access_config),
    'ack_version', public.os_participant_ack_version(),
    'ack', (select jsonb_build_object('accepted_at', a.accepted_at, 'expires_at', a.expires_at, 'version', a.version)
            from public.os_participant_data_acks a
            where a.person_id = public.os_current_person() and a.revoked_at is null
            order by a.accepted_at desc limit 1),
    'reveals_left', case when public.os_participant_access_level() = 'manager'
      then greatest(0, 25 - (select count(*) from public.os_participant_access_log l
                             where l.actor_person_id = public.os_current_person() and l.action = 'reveal' and l.at > now() - interval '24 hours'))
      end)
  where public.os_current_person() is not null
$$;
revoke all on function public.os_participant_access_status() from public, anon;
grant execute on function public.os_participant_access_status() to authenticated;

-- ── 5. Sign, revoke, switch ─────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.os_participant_ack_accept(p_version text, p_typed_name text, p_statements jsonb, p_user_agent text default null)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person(); v_name text; k text; ts timestamptz := now();
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if public.os_participant_access_level() not in ('founder', 'manager', 'needs_ack') then
    raise exception 'Only managers sign the participant data statement, and only while a founder has opened participant data' using errcode = '42501';
  end if;
  if p_version is distinct from public.os_participant_ack_version() then
    raise exception 'This statement has changed. Reload the page and read the current version' using errcode = '23514';
  end if;
  foreach k in array array['purpose_only', 'no_sharing', 'no_copying', 'report_incidents', 'law_and_agreement'] loop
    if coalesce((p_statements ->> k)::boolean, false) is not true then raise exception 'Tick every statement to continue' using errcode = '23514'; end if;
  end loop;
  select full_name into v_name from public.os_people where id = me;
  if lower(regexp_replace(trim(coalesce(p_typed_name, '')), '\s+', ' ', 'g')) <> lower(regexp_replace(trim(v_name), '\s+', ' ', 'g')) then
    raise exception 'Type your full name exactly as it appears in the Company OS: %', v_name using errcode = '23514';
  end if;
  update public.os_participant_data_acks set revoked_at = ts, revoked_by = me, revoke_reason = 'Replaced by a new signature'
  where person_id = me and revoked_at is null;
  insert into public.os_participant_data_acks (person_id, version, typed_name, statements, accepted_at, user_agent)
  values (me, p_version, trim(p_typed_name), p_statements, ts, left(p_user_agent, 300));
  insert into public.os_participant_access_log (actor_person_id, action, note) values (me, 'ack', p_version);
  insert into public.os_audit_log (actor_person_id, action, target_type, target_id, detail)
  values (me, 'participant_data.ack', 'person', me, jsonb_build_object('version', p_version));
  return ts;
end $$;
revoke all on function public.os_participant_ack_accept(text, text, jsonb, text) from public, anon;
grant execute on function public.os_participant_ack_accept(text, text, jsonb, text) to authenticated;

create or replace function public.os_participant_ack_revoke(p_person text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.os_is_founder() then raise exception 'Only founders can withdraw participant data access' using errcode = '42501'; end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Give the reason' using errcode = '22023'; end if;
  update public.os_participant_data_acks set revoked_at = now(), revoked_by = public.os_current_person(), revoke_reason = left(trim(p_reason), 500)
  where person_id = p_person and revoked_at is null;
  insert into public.os_participant_access_log (actor_person_id, action, note) values (public.os_current_person(), 'ack_revoke', left(p_person || ': ' || trim(p_reason), 300));
  insert into public.os_audit_log (actor_person_id, action, target_type, target_id, detail)
  values (public.os_current_person(), 'participant_data.revoke', 'person', p_person, jsonb_build_object('reason', left(trim(p_reason), 500)));
end $$;
revoke all on function public.os_participant_ack_revoke(text, text) from public, anon;
grant execute on function public.os_participant_ack_revoke(text, text) to authenticated;

create or replace function public.os_participant_access_set(p_enabled boolean, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.os_is_founder() then raise exception 'Only founders can open or close participant data' using errcode = '42501'; end if;
  if p_enabled is null then raise exception 'Choose on or off' using errcode = '22023'; end if;
  if length(trim(coalesce(p_note, ''))) < 5 then raise exception 'Write a short note on why' using errcode = '22023'; end if;
  update public.os_participant_access_config set enabled = p_enabled, changed_at = now(), changed_by = public.os_current_person(), note = left(trim(p_note), 500)
  where id; -- Supabase refuses an UPDATE without a WHERE clause (safeupdate)
  insert into public.os_participant_access_log (actor_person_id, action, note)
  values (public.os_current_person(), case when p_enabled then 'enable' else 'disable' end, left(trim(p_note), 300));
  insert into public.os_audit_log (actor_person_id, action, target_type, target_id, detail)
  values (public.os_current_person(), 'participant_data.' || case when p_enabled then 'enable' else 'disable' end, 'setting', 'participant_access', jsonb_build_object('note', left(trim(p_note), 500)));
end $$;
revoke all on function public.os_participant_access_set(boolean, text) from public, anon;
grant execute on function public.os_participant_access_set(boolean, text) to authenticated;

-- ── 6. Masking helpers ──────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.os_mask_email(p text) returns text
language sql immutable set search_path = '' as $$
  select case when p is null or position('@' in p) = 0 then null
              else left(split_part(p, '@', 1), 1) || '•••@' || split_part(p, '@', 2) end
$$;
create or replace function public.os_mask_phone(p text) returns text
language sql immutable set search_path = '' as $$
  select case when p is null or length(regexp_replace(p, '\D', '', 'g')) < 6 then null
              else '••••••' || right(regexp_replace(p, '\D', '', 'g'), 3) end
$$;
create or replace function public.os_initials(p text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(nullif(string_agg(left(w, 1) || '.', ' '), ''), '—') from unnest(regexp_split_to_array(trim(coalesce(p, '')), '\s+')) w where w <> ''
$$;
revoke all on function public.os_mask_email(text), public.os_mask_phone(text), public.os_initials(text) from public, anon;

-- ── 7. The list (masked) ────────────────────────────────────────────────────────────────────────────────────────────
-- p_programme: '' (all) | 'course' | 'stepup' | 'gif' | 'events' | 'member'. Page size at most 25 for managers.
create or replace function public.os_participants_list(p_query text default '', p_programme text default '', p_limit int default 25, p_offset int default 0)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  lvl text := public.os_participant_access_level();
  q text := left(trim(coalesce(p_query, '')), 120);
  lim int := least(greatest(coalesce(p_limit, 25), 1), case when lvl = 'founder' then 100 else 25 end);
  off int := greatest(coalesce(p_offset, 0), 0);
  total int; rows jsonb;
begin
  if lvl not in ('founder', 'manager') then
    raise exception '%', case lvl when 'needs_ack' then 'Sign the participant data statement first'
                                  when 'off' then 'Participant data is closed. A founder opens it for managers'
                                  else 'Participant data is for founders and managers' end using errcode = '42501';
  end if;
  if coalesce(p_programme, '') not in ('', 'course', 'stepup', 'gif', 'events', 'member') then raise exception 'Unknown programme' using errcode = '22023'; end if;

  with base as (
    select u.id, u.user_id_code, u.full_name, u.email, u.phone, coalesce(nullif(u.domicile, ''), mp.city) city, u.institution_name, u.occupation,
           u.english_level, u.created_at, coalesce(u.marketing_opt_in, false) marketing_opt_in,
           (u.birth_date is not null and u.birth_date > (now() at time zone 'Asia/Jakarta')::date - interval '18 years') is_minor,
           (select count(*) from public.event_registrations e where e.user_id = u.id) events,
           exists (select 1 from public.course_registrations c where c.student_id = u.id) course,
           exists (select 1 from public.stepup_registrations s where s.user_id = u.id and s.submitted_at is not null) stepup,
           exists (select 1 from public.gif_delegates g where g.user_id = u.id) gif,
           exists (select 1 from public.membership_periods m where m.user_id = u.id and m.status = 'active' and m.ends_at > now()) member
    from public.users u left join public.member_profiles mp on mp.user_id = u.id
  ), filtered as (
    select * from base b
    where (q = '' or b.full_name ilike '%' || q || '%' or b.user_id_code ilike q || '%' or b.institution_name ilike '%' || q || '%'
           or b.city ilike '%' || q || '%' or (lvl = 'founder' and b.email ilike '%' || q || '%')
           or (length(q) >= 5 and position('@' in q) > 0 and lower(b.email) = lower(q)))
      -- Managers can't find an under-18 participant by name.
      and not (lvl <> 'founder' and b.is_minor and q <> '' and b.full_name ilike '%' || q || '%')
      and (coalesce(p_programme, '') = '' or (p_programme = 'course' and b.course) or (p_programme = 'stepup' and b.stepup)
           or (p_programme = 'gif' and b.gif) or (p_programme = 'events' and b.events > 0) or (p_programme = 'member' and b.member))
  )
  select (select count(*) from filtered),
         coalesce((select jsonb_agg(jsonb_build_object(
           'id', f.id, 'code', f.user_id_code,
           'name', case when f.is_minor and lvl <> 'founder' then public.os_initials(f.full_name) else f.full_name end,
           'email', public.os_mask_email(f.email), 'phone', public.os_mask_phone(f.phone),
           'city', f.city, 'institution', f.institution_name, 'occupation', f.occupation, 'english_level', f.english_level,
           'joined', f.created_at, 'marketing_ok', f.marketing_opt_in, 'minor', f.is_minor,
           'programmes', jsonb_build_object('events', f.events, 'course', f.course, 'stepup', f.stepup, 'gif', f.gif, 'member', f.member))
           order by f.created_at desc)
           from (select * from filtered order by created_at desc limit lim offset off) f), '[]'::jsonb)
  into total, rows;

  insert into public.os_participant_access_log (actor_person_id, action, rows_returned, query, purpose)
  values (public.os_current_person(), 'list', jsonb_array_length(rows), nullif(q, ''), nullif(p_programme, ''));
  return jsonb_build_object('total', total, 'rows', rows, 'limit', lim, 'offset', off);
end $$;
revoke all on function public.os_participants_list(text, text, int, int) from public, anon;
grant execute on function public.os_participants_list(text, text, int, int) to authenticated;

-- ── 8. Reveal one participant's contact details (purpose required, logged, capped) ─────────────────────────────────
create or replace function public.os_participant_reveal(p_user uuid, p_purpose text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare lvl text := public.os_participant_access_level(); me text := public.os_current_person(); u record; minor boolean; used int;
begin
  if lvl not in ('founder', 'manager') then raise exception 'Not allowed' using errcode = '42501'; end if;
  if coalesce(p_purpose, '') not in ('programme_admin', 'participant_support', 'event_logistics', 'certificate', 'other') then
    raise exception 'Choose why you need the contact details' using errcode = '22023';
  end if;
  if p_purpose = 'other' and length(trim(coalesce(p_note, ''))) < 10 then raise exception 'Describe the purpose in a sentence' using errcode = '22023'; end if;
  select id, full_name, email, phone, birth_date into u from public.users where id = p_user;
  if not found then raise exception 'Participant not found' using errcode = 'P0002'; end if;
  minor := u.birth_date is not null and u.birth_date > (now() at time zone 'Asia/Jakarta')::date - interval '18 years';
  if minor and lvl <> 'founder' then
    raise exception 'This participant is under 18. Ask a founder to contact them or their parent or guardian' using errcode = '42501';
  end if;
  if lvl = 'manager' then
    perform pg_advisory_xact_lock(hashtext('os_participant_reveal:' || me));
    select count(*) into used from public.os_participant_access_log
    where actor_person_id = me and action = 'reveal' and at > now() - interval '24 hours';
    if used >= 25 then raise exception 'You have revealed 25 participants in the last 24 hours. Ask a founder if you need more' using errcode = '54000'; end if;
  end if;
  insert into public.os_participant_access_log (actor_person_id, action, user_id, purpose, note)
  values (me, 'reveal', p_user, p_purpose, nullif(left(trim(coalesce(p_note, '')), 300), ''));
  return jsonb_build_object('name', u.full_name, 'email', u.email, 'phone', u.phone);
end $$;
revoke all on function public.os_participant_reveal(uuid, text, text) from public, anon;
grant execute on function public.os_participant_reveal(uuid, text, text) to authenticated;

-- ── 9. Founder oversight ────────────────────────────────────────────────────────────────────────────────────────────
-- Who signed, who was withdrawn, and unusual volume in the last 24 hours (10+ reveals or 200+ rows listed).
create or replace function public.os_participant_oversight() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.os_is_founder() then raise exception 'Founders only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'config', (select to_jsonb(c) - 'id' from public.os_participant_access_config c),
    'managers', coalesce((select jsonb_agg(jsonb_build_object('person_id', p.id, 'name', p.full_name,
        'ack', (select jsonb_build_object('version', a.version, 'accepted_at', a.accepted_at, 'expires_at', a.expires_at, 'typed_name', a.typed_name)
                from public.os_participant_data_acks a where a.person_id = p.id and a.revoked_at is null order by a.accepted_at desc limit 1),
        'reveals_24h', (select count(*) from public.os_participant_access_log l where l.actor_person_id = p.id and l.action = 'reveal' and l.at > now() - interval '24 hours'),
        'rows_24h', (select coalesce(sum(l.rows_returned), 0) from public.os_participant_access_log l where l.actor_person_id = p.id and l.action = 'list' and l.at > now() - interval '24 hours'))
        order by p.full_name)
      from public.os_people p where p.org_role = 'manager' and p.status = 'active'), '[]'::jsonb),
    'alerts', coalesce((select jsonb_agg(x) from (
        select l.actor_person_id, count(*) filter (where l.action = 'reveal') reveals, coalesce(sum(l.rows_returned) filter (where l.action = 'list'), 0) rows_listed
        from public.os_participant_access_log l where l.at > now() - interval '24 hours'
        group by l.actor_person_id
        having count(*) filter (where l.action = 'reveal') >= 10 or coalesce(sum(l.rows_returned) filter (where l.action = 'list'), 0) >= 200) x), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(to_jsonb(r)) from (
        select l.at, l.actor_person_id, l.action, l.user_id, l.rows_returned, l.query, l.purpose, l.note
        from public.os_participant_access_log l order by l.at desc limit 100) r), '[]'::jsonb));
end $$;
revoke all on function public.os_participant_oversight() from public, anon;
grant execute on function public.os_participant_oversight() to authenticated;
