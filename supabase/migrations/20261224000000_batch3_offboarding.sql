-- IELSco Batch 3 closing: roster, Reflection & Feedback, career preferences, opportunity matching, certificates of
-- completion, LinkedIn recommendation requests and the closing-email log.
--
-- Privacy: this file holds NO member data. The roster is loaded by a founder-run server-side import (never committed).
-- Every table is private to founders (Company OS, TOTP) and site admins. Members reach their own record only through the
-- SECURITY DEFINER functions below, with either the private link token from their email (only its SHA-256 hash is stored)
-- or a signed-in account whose confirmed email matches the roster. Excluded people (resigned) never resolve.
-- Idempotent: safe to run twice.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------------------------------
create table if not exists public.b3_members (
  id text primary key check (id ~ '^B3-[0-9A-Z-]{2,20}$'),
  full_name text not null check (length(btrim(full_name)) between 2 and 120),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  division text not null check (length(btrim(division)) between 2 and 60),
  role text not null check (length(btrim(role)) between 2 and 80),
  position text not null default 'Associate' check (position in ('Principal', 'Manager', 'Associate')),
  status text not null default 'eligible' check (status in ('eligible', 'excluded', 'founder', 'test')),
  exclusion_reason text,
  invite_token_hash text unique check (invite_token_hash is null or invite_token_hash ~ '^[0-9a-f]{64}$'),
  source text not null default 'Batch 3 MT database',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint b3_members_excluded_reason check (status <> 'excluded' or exclusion_reason is not null)
);
create unique index if not exists b3_members_email_key on public.b3_members (lower(email));

create table if not exists public.b3_feedback (
  member_id text primary key references public.b3_members(id) on delete restrict,
  answers jsonb not null,
  version integer not null default 1,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.b3_feedback_history (
  id bigserial primary key,
  member_id text not null references public.b3_members(id) on delete restrict,
  version integer not null,
  answers jsonb not null,
  saved_at timestamptz not null default now()
);
create index if not exists b3_feedback_history_member on public.b3_feedback_history (member_id, version);

create table if not exists public.b3_career_prefs (
  member_id text primary key references public.b3_members(id) on delete restrict,
  industries text[] not null default '{}',
  roles text[] not null default '{}',
  career_path text,
  work_arrangements text[] not null default '{}',
  locations text[] not null default '{}',
  countries text[] not null default '{}',
  relocation text,
  open_international boolean not null default false,
  open_apac boolean not null default false,
  open_europe boolean not null default false,
  comp_currency text check (comp_currency is null or comp_currency ~ '^[A-Z]{3}$'),
  comp_min numeric(14, 2) check (comp_min is null or comp_min >= 0),
  comp_max numeric(14, 2) check (comp_max is null or comp_max >= 0),
  comp_floor numeric(14, 2) check (comp_floor is null or comp_floor >= 0),
  comp_period text check (comp_period is null or comp_period in ('month', 'year')),
  availability text,
  available_from date,
  current_status text,
  skills text[] not null default '{}',
  goal_short text,
  goal_long text,
  linkedin_url text,
  cv_url text,
  portfolio_url text,
  notes text,
  opportunity_interests text[] not null default '{}',
  acknowledged_at timestamptz not null,
  consent_contact_at timestamptz,
  consent_share_at timestamptz,
  consent_gif_at timestamptz,
  consent_consultation_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint b3_career_comp_range check (comp_min is null or comp_max is null or comp_min <= comp_max)
);

create table if not exists public.b3_matches (
  id uuid primary key default gen_random_uuid(),
  member_id text not null references public.b3_members(id) on delete restrict,
  category text not null check (category in ('internship', 'gif_summer_delegate', 'gif_summer_committee', 'gif_winter_delegate',
    'gif_winter_committee', 'consultation', 'collaboration')),
  title text not null check (length(btrim(title)) between 2 and 160),
  status text not null default 'suggested' check (status in ('suggested', 'contacted', 'introduced', 'accepted', 'closed')),
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists b3_matches_member on public.b3_matches (member_id);

create table if not exists public.b3_certificates (
  id text primary key check (id ~ '^IELSCO-B3-[0-9A-F]{8}$'),
  member_id text not null unique references public.b3_members(id) on delete restrict,
  full_name text not null,
  division text not null,
  role text not null,
  issued_on date not null,
  issued_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_reason text
);

create table if not exists public.b3_linkedin_requests (
  member_id text primary key references public.b3_members(id) on delete restrict,
  profile_url text not null,
  role_text text not null,
  contributions text not null,
  projects text,
  skills text[] not null default '{}',
  achievements text,
  status text not null default 'requested' check (status in ('requested', 'approved', 'rejected', 'completed', 'withdrawn')),
  founder_note text,
  decided_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.b3_email_log (
  id bigserial primary key,
  member_id text not null references public.b3_members(id) on delete restrict,
  kind text not null default 'closing' check (kind in ('closing', 'reminder')),
  to_email text not null,
  sender text not null,
  status text not null check (status in ('sent', 'failed')),
  detail text,
  sent_at timestamptz,
  logged_at timestamptz not null default now(),
  logged_by uuid default auth.uid()
);
-- One confirmed "sent" per member and kind: the database refuses a duplicate.
create unique index if not exists b3_email_log_one_sent on public.b3_email_log (member_id, kind) where status = 'sent';

-- ---------------------------------------------------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------------------------------------------------
-- Founders (Company OS, TOTP) and site admins.
create or replace function public.b3_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.os_is_founder(), false) or coalesce(public.is_site_admin(), false)
$$;
revoke all on function public.b3_staff() from public;
grant execute on function public.b3_staff() to anon, authenticated, service_role;

do $$
declare t text;
begin
  foreach t in array array['b3_members', 'b3_feedback', 'b3_feedback_history', 'b3_career_prefs', 'b3_matches',
                           'b3_certificates', 'b3_linkedin_requests', 'b3_email_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_staff_read', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.b3_staff()))', t || '_staff_read', t);
  end loop;
end $$;
revoke all on sequence public.b3_feedback_history_id_seq from anon, authenticated;
revoke all on sequence public.b3_email_log_id_seq from anon, authenticated;

-- The roster row for a private link token, or for the signed-in account (confirmed email), or null.
create or replace function public.b3_resolve(p_token text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v text; v_email text;
begin
  if p_token is not null and length(p_token) between 20 and 200 then
    select m.id into v from public.b3_members m
     where m.invite_token_hash = encode(extensions.digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex')
       and m.status in ('eligible', 'test');
    if v is not null then return v; end if;
  end if;
  if auth.uid() is not null then
    select lower(u.email) into v_email from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
    if v_email is not null then
      select m.id into v from public.b3_members m where lower(m.email) = v_email and m.status in ('eligible', 'test');
    end if;
  end if;
  return v;
end $$;
revoke all on function public.b3_resolve(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------------
-- Feedback spec (mirrors src/lib/batch3/questions.ts)
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function public.b3_feedback_spec() returns jsonb
language sql immutable set search_path = '' as $$
  select '{
    "q01": {"t": "rating", "r": true},
    "q02": {"t": "text", "r": true},
    "q03": {"t": "text", "r": false},
    "q04": {"t": "rating", "r": true},
    "q05": {"t": "rating", "r": true},
    "q06": {"t": "text", "r": false},
    "q07": {"t": "rating", "r": true},
    "q08": {"t": "choice", "r": true, "o": ["Always", "Often", "Sometimes", "Rarely", "Never"]},
    "q09": {"t": "text", "r": false},
    "q10": {"t": "multi", "r": true, "o": ["Communication", "Leadership", "Project management", "Teamwork", "Writing", "Design", "Public speaking", "Negotiation", "Data and research", "Time management", "Problem solving", "English"]},
    "q11": {"t": "rating", "r": true},
    "q12": {"t": "text", "r": false},
    "q13": {"t": "choice", "r": true, "o": ["Positively", "No real effect", "Somewhat negatively", "Very negatively", "Not sure"]},
    "q14": {"t": "rating", "r": true},
    "q15": {"t": "text", "r": false},
    "q16": {"t": "text", "r": true},
    "q17": {"t": "nps", "r": true},
    "q18": {"t": "multi", "r": false, "o": ["Alumni network", "GIF committee", "Mentoring newer members", "Events and sessions", "Not right now"]},
    "q19": {"t": "text", "r": false},
    "q20": {"t": "choice", "r": false, "o": ["Yes, you can contact me", "No, please don''t"]}
  }'::jsonb
$$;

-- Returns the cleaned answers, or raises 'invalid_answers: <keys>'.
create or replace function public.b3_clean_answers(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  spec jsonb := public.b3_feedback_spec();
  k text; s jsonb; v jsonb; t text; res jsonb := '{}'::jsonb; bad text[] := '{}'; n numeric; el jsonb; cnt int;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'invalid_answers: not an object'; end if;
  for k in select jsonb_object_keys(p) loop
    if not spec ? k then bad := bad || k; end if;
  end loop;
  for k, s in select key, value from jsonb_each(spec) loop
    v := p -> k;
    t := s ->> 't';
    if v is null or jsonb_typeof(v) = 'null'
       or (jsonb_typeof(v) = 'string' and btrim(v #>> '{}') = '')
       or (jsonb_typeof(v) = 'array' and jsonb_array_length(v) = 0) then
      if (s ->> 'r')::boolean then bad := bad || k; end if;
      continue;
    end if;
    if t in ('rating', 'nps') then
      if jsonb_typeof(v) <> 'number' then bad := bad || k; continue; end if;
      n := (v #>> '{}')::numeric;
      if n <> trunc(n) or n < (case when t = 'nps' then 0 else 1 end) or n > (case when t = 'nps' then 10 else 5 end) then bad := bad || k; continue; end if;
      res := res || jsonb_build_object(k, n::int);
    elsif t = 'choice' then
      if jsonb_typeof(v) <> 'string' or not (s -> 'o') ? (v #>> '{}') then bad := bad || k; continue; end if;
      res := res || jsonb_build_object(k, v);
    elsif t = 'multi' then
      if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) > 5 then bad := bad || k; continue; end if;
      cnt := 0;
      for el in select value from jsonb_array_elements(v) loop
        if jsonb_typeof(el) <> 'string' or not (s -> 'o') ? (el #>> '{}') then cnt := -1; exit; end if;
        cnt := cnt + 1;
      end loop;
      if cnt < 0 or (select count(distinct value) from jsonb_array_elements_text(v)) <> jsonb_array_length(v) then bad := bad || k; continue; end if;
      res := res || jsonb_build_object(k, v);
    else
      if jsonb_typeof(v) <> 'string' or length(btrim(v #>> '{}')) > 4000 then bad := bad || k; continue; end if;
      res := res || jsonb_build_object(k, btrim(v #>> '{}'));
    end if;
  end loop;
  if cardinality(bad) > 0 then raise exception 'invalid_answers: %', array_to_string(bad, ','); end if;
  return res;
end $$;
revoke all on function public.b3_clean_answers(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------------
-- Member functions (anon or signed in; the token or the account decides who you are)
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function public.b3_portal(p_token text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_id text; r jsonb;
begin
  v_id := public.b3_resolve(p_token);
  if v_id is null then return null; end if;
  select jsonb_build_object(
    'member', jsonb_build_object('id', m.id, 'full_name', m.full_name, 'first_name', split_part(btrim(m.full_name), ' ', 1),
                                 'division', m.division, 'role', m.role, 'test', m.status = 'test'),
    'feedback', (select jsonb_build_object('answers', f.answers, 'version', f.version, 'submitted_at', f.submitted_at, 'updated_at', f.updated_at)
                   from public.b3_feedback f where f.member_id = m.id),
    'career', (select to_jsonb(c) - 'member_id' from public.b3_career_prefs c where c.member_id = m.id),
    'linkedin', (select to_jsonb(l) - 'member_id' - 'founder_note' from public.b3_linkedin_requests l where l.member_id = m.id),
    'certificate', (select jsonb_build_object('id', c.id, 'full_name', c.full_name, 'division', c.division, 'role', c.role,
                                              'issued_on', c.issued_on, 'revoked', c.revoked_at is not null)
                      from public.b3_certificates c where c.member_id = m.id))
    into r
    from public.b3_members m where m.id = v_id;
  return r;
end $$;
revoke all on function public.b3_portal(text) from public;
grant execute on function public.b3_portal(text) to anon, authenticated;

-- Saves (or edits) the reflection. The first save issues the certificate; the answers' content never affects it.
create or replace function public.b3_submit_feedback(p_token text, p_answers jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id text; v_clean jsonb; v_ver int; v_cert text; m public.b3_members%rowtype; tries int := 0;
begin
  v_id := public.b3_resolve(p_token);
  if v_id is null then raise exception 'not_eligible' using errcode = '42501'; end if;
  v_clean := public.b3_clean_answers(p_answers);
  select * into m from public.b3_members where id = v_id for update;

  insert into public.b3_feedback as f (member_id, answers) values (v_id, v_clean)
  on conflict (member_id) do update
    set answers = excluded.answers, version = f.version + 1, updated_at = now()
    where f.answers is distinct from excluded.answers
  returning version into v_ver;
  if v_ver is null then select version into v_ver from public.b3_feedback where member_id = v_id;
  else insert into public.b3_feedback_history (member_id, version, answers) values (v_id, v_ver, v_clean);
  end if;

  select id into v_cert from public.b3_certificates where member_id = v_id;
  while v_cert is null loop
    tries := tries + 1;
    begin
      insert into public.b3_certificates (id, member_id, full_name, division, role, issued_on)
      values ('IELSCO-B3-' || upper(encode(extensions.gen_random_bytes(4), 'hex')), v_id, m.full_name, m.division, m.role,
              (now() at time zone 'Asia/Jakarta')::date)
      on conflict (member_id) do nothing
      returning id into v_cert;
      if v_cert is null then select id into v_cert from public.b3_certificates where member_id = v_id; end if;
    exception when unique_violation then
      if tries > 5 then raise; end if;
    end;
  end loop;
  return jsonb_build_object('version', v_ver, 'certificate_id', v_cert);
end $$;
revoke all on function public.b3_submit_feedback(text, jsonb) from public;
grant execute on function public.b3_submit_feedback(text, jsonb) to anon, authenticated;

create or replace function public.b3_text_array(p jsonb, p_max int, p_allowed text[] default null) returns text[]
language plpgsql immutable set search_path = '' as $$
declare res text[] := '{}'; el jsonb; s text;
begin
  if p is null or jsonb_typeof(p) = 'null' then return '{}'; end if;
  if jsonb_typeof(p) <> 'array' then raise exception 'invalid_career: list'; end if;
  for el in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(el) <> 'string' then raise exception 'invalid_career: list item'; end if;
    s := btrim(el #>> '{}');
    if s = '' then continue; end if;
    if length(s) > 80 then raise exception 'invalid_career: item too long'; end if;
    if p_allowed is not null and not s = any (p_allowed) then raise exception 'invalid_career: %', s; end if;
    if not s = any (res) then res := res || s; end if;
  end loop;
  if cardinality(res) > p_max then raise exception 'invalid_career: too many items'; end if;
  return res;
end $$;
revoke all on function public.b3_text_array(jsonb, int, text[]) from public, anon, authenticated;

create or replace function public.b3_opt_text(p jsonb, k text, p_max int, p_allowed text[] default null) returns text
language plpgsql immutable set search_path = '' as $$
declare s text;
begin
  if p -> k is null or jsonb_typeof(p -> k) = 'null' then return null; end if;
  if jsonb_typeof(p -> k) <> 'string' then raise exception 'invalid_career: %', k; end if;
  s := nullif(btrim(p ->> k), '');
  if s is null then return null; end if;
  if length(s) > p_max then raise exception 'invalid_career: % too long', k; end if;
  if p_allowed is not null and not s = any (p_allowed) then raise exception 'invalid_career: %', k; end if;
  return s;
end $$;
revoke all on function public.b3_opt_text(jsonb, text, int, text[]) from public, anon, authenticated;

create or replace function public.b3_opt_url(p jsonb, k text) returns text
language plpgsql immutable set search_path = '' as $$
declare s text := public.b3_opt_text(p, k, 500);
begin
  if s is not null and s !~* '^https://[^\s/$.?#][^\s]*$' then raise exception 'invalid_career: % must be an https link', k; end if;
  return s;
end $$;
revoke all on function public.b3_opt_url(jsonb, text) from public, anon, authenticated;

create or replace function public.b3_opt_num(p jsonb, k text) returns numeric
language plpgsql immutable set search_path = '' as $$
declare n numeric;
begin
  if p -> k is null or jsonb_typeof(p -> k) = 'null' then return null; end if;
  if jsonb_typeof(p -> k) <> 'number' then raise exception 'invalid_career: %', k; end if;
  n := (p ->> k)::numeric;
  if n < 0 or n > 999999999999 then raise exception 'invalid_career: %', k; end if;
  return round(n, 2);
end $$;
revoke all on function public.b3_opt_num(jsonb, text) from public, anon, authenticated;

-- Saves career preferences. Consents are separate and optional; each keeps the time it was first given and is cleared
-- when withdrawn. The no-guarantee acknowledgement is required.
create or replace function public.b3_save_career(p_token text, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id text; old public.b3_career_prefs%rowtype; c jsonb; v_min numeric; v_max numeric; v_from date;
  ts timestamptz := now();
begin
  v_id := public.b3_resolve(p_token);
  if v_id is null then raise exception 'not_eligible' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'invalid_career: not an object'; end if;
  if coalesce((p ->> 'acknowledged')::boolean, false) is not true then raise exception 'invalid_career: acknowledgement required'; end if;
  c := coalesce(p -> 'consents', '{}'::jsonb);
  if jsonb_typeof(c) <> 'object' then raise exception 'invalid_career: consents'; end if;
  v_min := public.b3_opt_num(p, 'comp_min');
  v_max := public.b3_opt_num(p, 'comp_max');
  if v_min is not null and v_max is not null and v_min > v_max then raise exception 'invalid_career: comp_min above comp_max'; end if;
  begin
    v_from := nullif(p ->> 'available_from', '')::date;
  exception when others then raise exception 'invalid_career: available_from';
  end;
  select * into old from public.b3_career_prefs where member_id = v_id;

  insert into public.b3_career_prefs as cp (
    member_id, industries, roles, career_path, work_arrangements, locations, countries, relocation,
    open_international, open_apac, open_europe, comp_currency, comp_min, comp_max, comp_floor, comp_period,
    availability, available_from, current_status, skills, goal_short, goal_long, linkedin_url, cv_url, portfolio_url, notes,
    opportunity_interests, acknowledged_at, consent_contact_at, consent_share_at, consent_gif_at, consent_consultation_at)
  values (
    v_id,
    public.b3_text_array(p -> 'industries', 14, array['Education', 'Technology', 'Finance and banking', 'Consulting', 'Marketing and media',
      'Creative and design', 'Government and public policy', 'NGO and development', 'Healthcare and pharma', 'Law',
      'Hospitality and tourism', 'Manufacturing and energy', 'Research and academia', 'Other']),
    public.b3_text_array(p -> 'roles', 10),
    public.b3_opt_text(p, 'career_path', 80, array['Company employee', 'Startup', 'Public sector', 'NGO or international organisation',
      'Further study', 'Start my own business', 'Not sure yet']),
    public.b3_text_array(p -> 'work_arrangements', 3, array['Remote', 'Hybrid', 'On-site']),
    public.b3_text_array(p -> 'locations', 10),
    public.b3_text_array(p -> 'countries', 15),
    public.b3_opt_text(p, 'relocation', 20, array['Yes', 'Open to it', 'No']),
    coalesce((p ->> 'open_international')::boolean, false), coalesce((p ->> 'open_apac')::boolean, false),
    coalesce((p ->> 'open_europe')::boolean, false),
    public.b3_opt_text(p, 'comp_currency', 3, array['IDR', 'SGD', 'MYR', 'THB', 'USD', 'EUR', 'CNY', 'AUD', 'JPY', 'GBP']),
    v_min, v_max, public.b3_opt_num(p, 'comp_floor'),
    public.b3_opt_text(p, 'comp_period', 5, array['month', 'year']),
    public.b3_opt_text(p, 'availability', 40, array['Now', 'Within 1 month', 'In 1-3 months', 'In 3-6 months', 'After I graduate', 'Not available yet']),
    v_from,
    public.b3_opt_text(p, 'current_status', 40, array['Student', 'Fresh graduate', 'Employed full time', 'Part time or freelance', 'Looking for work', 'Other']),
    public.b3_text_array(p -> 'skills', 15),
    public.b3_opt_text(p, 'goal_short', 1500), public.b3_opt_text(p, 'goal_long', 1500),
    public.b3_opt_url(p, 'linkedin_url'), public.b3_opt_url(p, 'cv_url'), public.b3_opt_url(p, 'portfolio_url'),
    public.b3_opt_text(p, 'notes', 2000),
    public.b3_text_array(p -> 'opportunity_interests', 7, array['internship', 'gif_summer_delegate', 'gif_summer_committee',
      'gif_winter_delegate', 'gif_winter_committee', 'consultation', 'collaboration']),
    coalesce(old.acknowledged_at, ts),
    case when coalesce((c ->> 'contact')::boolean, false) then coalesce(old.consent_contact_at, ts) end,
    case when coalesce((c ->> 'share')::boolean, false) then coalesce(old.consent_share_at, ts) end,
    case when coalesce((c ->> 'gif')::boolean, false) then coalesce(old.consent_gif_at, ts) end,
    case when coalesce((c ->> 'consultation')::boolean, false) then coalesce(old.consent_consultation_at, ts) end)
  on conflict (member_id) do update set
    industries = excluded.industries, roles = excluded.roles, career_path = excluded.career_path,
    work_arrangements = excluded.work_arrangements, locations = excluded.locations, countries = excluded.countries,
    relocation = excluded.relocation, open_international = excluded.open_international, open_apac = excluded.open_apac,
    open_europe = excluded.open_europe, comp_currency = excluded.comp_currency, comp_min = excluded.comp_min,
    comp_max = excluded.comp_max, comp_floor = excluded.comp_floor, comp_period = excluded.comp_period,
    availability = excluded.availability, available_from = excluded.available_from, current_status = excluded.current_status,
    skills = excluded.skills, goal_short = excluded.goal_short, goal_long = excluded.goal_long,
    linkedin_url = excluded.linkedin_url, cv_url = excluded.cv_url, portfolio_url = excluded.portfolio_url, notes = excluded.notes,
    opportunity_interests = excluded.opportunity_interests,
    consent_contact_at = excluded.consent_contact_at, consent_share_at = excluded.consent_share_at,
    consent_gif_at = excluded.consent_gif_at, consent_consultation_at = excluded.consent_consultation_at,
    updated_at = now();
  return jsonb_build_object('saved', true);
end $$;
revoke all on function public.b3_save_career(text, jsonb) from public;
grant execute on function public.b3_save_career(text, jsonb) to anon, authenticated;

-- Optional LinkedIn recommendation request. Editable until the founder decides; can be withdrawn while pending.
create or replace function public.b3_request_linkedin(p_token text, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_id text; cur text; v_url text; v_role text; v_contrib text;
begin
  v_id := public.b3_resolve(p_token);
  if v_id is null then raise exception 'not_eligible' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'invalid_linkedin: not an object'; end if;
  select status into cur from public.b3_linkedin_requests where member_id = v_id;
  if coalesce((p ->> 'withdraw')::boolean, false) then
    if cur = 'requested' then
      update public.b3_linkedin_requests set status = 'withdrawn', updated_at = now() where member_id = v_id;
    end if;
    return jsonb_build_object('status', coalesce(case when cur = 'requested' then 'withdrawn' end, cur));
  end if;
  if cur in ('approved', 'rejected', 'completed') then raise exception 'linkedin_already_reviewed'; end if;
  v_url := public.b3_opt_text(p, 'profile_url', 300);
  if v_url is null or v_url !~* '^https://([a-z]{2,3}\.)?(www\.)?linkedin\.com/in/[^\s/?#]+/?(\?[^\s]*)?$' then
    raise exception 'invalid_linkedin: profile_url';
  end if;
  v_role := public.b3_opt_text(p, 'role_text', 160);
  v_contrib := public.b3_opt_text(p, 'contributions', 3000);
  if v_role is null or v_contrib is null then raise exception 'invalid_linkedin: role and contributions are required'; end if;
  insert into public.b3_linkedin_requests as l (member_id, profile_url, role_text, contributions, projects, skills, achievements)
  values (v_id, v_url, v_role, v_contrib, public.b3_opt_text(p, 'projects', 3000), public.b3_text_array(p -> 'skills', 15),
          public.b3_opt_text(p, 'achievements', 3000))
  on conflict (member_id) do update set
    profile_url = excluded.profile_url, role_text = excluded.role_text, contributions = excluded.contributions,
    projects = excluded.projects, skills = excluded.skills, achievements = excluded.achievements,
    status = 'requested', updated_at = now();
  return jsonb_build_object('status', 'requested');
end $$;
revoke all on function public.b3_request_linkedin(text, jsonb) from public;
grant execute on function public.b3_request_linkedin(text, jsonb) to anon, authenticated;

-- Public certificate check: only what is printed on the certificate.
create or replace function public.b3_verify_certificate(p_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'full_name', c.full_name, 'division', c.division, 'role', c.role,
                            'issued_on', c.issued_on, 'valid', c.revoked_at is null and m.status = 'eligible',
                            'test', m.status = 'test')
    from public.b3_certificates c
    join public.b3_members m on m.id = c.member_id and m.status in ('eligible', 'test')
   where c.id = upper(btrim(p_id))
$$;
revoke all on function public.b3_verify_certificate(text) from public;
grant execute on function public.b3_verify_certificate(text) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------------
-- Founder / admin functions
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function public.b3_admin_linkedin(p_member text, p_status text, p_note text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.b3_staff() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_status not in ('approved', 'rejected', 'completed', 'requested') then raise exception 'invalid_status'; end if;
  update public.b3_linkedin_requests
     set status = p_status,
         founder_note = coalesce(nullif(btrim(p_note), ''), founder_note),
         decided_at = case when p_status in ('approved', 'rejected') then now() else decided_at end,
         completed_at = case when p_status = 'completed' then now() else completed_at end,
         updated_at = now()
   where member_id = p_member;
  if not found then raise exception 'not_found'; end if;
end $$;
revoke all on function public.b3_admin_linkedin(text, text, text) from public, anon;
grant execute on function public.b3_admin_linkedin(text, text, text) to authenticated;

create or replace function public.b3_admin_match(p_id uuid, p_member text, p_category text, p_title text, p_status text,
  p_note text default null) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v uuid;
begin
  if not public.b3_staff() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.b3_members where id = p_member and status in ('eligible', 'test')) then raise exception 'not_eligible'; end if;
  if p_id is null then
    insert into public.b3_matches (member_id, category, title, status, note)
    values (p_member, p_category, btrim(p_title), coalesce(p_status, 'suggested'), nullif(btrim(p_note), ''))
    returning id into v;
  else
    update public.b3_matches set category = p_category, title = btrim(p_title), status = p_status,
           note = nullif(btrim(p_note), ''), updated_at = now()
     where id = p_id and member_id = p_member returning id into v;
    if v is null then raise exception 'not_found'; end if;
  end if;
  return v;
end $$;
revoke all on function public.b3_admin_match(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.b3_admin_match(uuid, text, text, text, text, text) to authenticated;

-- Records the outcome of one closing email. 'sent' only after the mail client's Sent folder confirms it; a second 'sent'
-- for the same member and kind is refused by b3_email_log_one_sent.
create or replace function public.b3_admin_log_email(p_member text, p_status text, p_to text, p_sender text,
  p_detail text default null, p_sent_at timestamptz default null, p_kind text default 'closing') returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare v bigint; m public.b3_members%rowtype;
begin
  if not public.b3_staff() then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into m from public.b3_members where id = p_member;
  if not found or m.status not in ('eligible', 'test') then raise exception 'not_eligible'; end if;
  if lower(btrim(p_to)) <> lower(m.email) then raise exception 'recipient_mismatch'; end if;
  insert into public.b3_email_log (member_id, kind, to_email, sender, status, detail, sent_at)
  values (p_member, p_kind, lower(btrim(p_to)), p_sender, p_status, p_detail, case when p_status = 'sent' then coalesce(p_sent_at, now()) end)
  returning id into v;
  return v;
end $$;
revoke all on function public.b3_admin_log_email(text, text, text, text, text, timestamptz, text) from public, anon;
grant execute on function public.b3_admin_log_email(text, text, text, text, text, timestamptz, text) to authenticated;

-- Keep updated_at honest on direct edits by the import.
create or replace function public.b3_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists b3_members_touch on public.b3_members;
create trigger b3_members_touch before update on public.b3_members for each row execute function public.b3_touch();
