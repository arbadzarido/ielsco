-- Company OS People's Space: the HR programmes in one place (feedback from People and Operations, 27 Dec 2026).
--
--   1. Apprentice tracker: trainings, assignments and attendance per apprentice. The apprentice submits proof (a link
--      or an uploaded screenshot); the manager approves or rejects with a reason. Progress is approved / total.
--   2. IELS FRAME (Feedback, Reflection, Assessment, Measurement, Evaluation): a monthly anonymous 360 review. Everyone
--      reviews the people they work closely with (worked out from divisions and apprenticeships, never chosen freely).
--      Nobody can read another person's answers row by row, founders included: the person reviewed, their manager,
--      founders and People see only averages and unattributed comments, and only once at least two reviews are in.
--   3. Monthly KPIs per member, set by the member's manager for the coming month.
--   4. Coffee & Conversations (CC): 1-on-1s between a manager and a member. Notes are read only by the two of them;
--      founders and People see only that a conversation happened.
--   5. Recruitment requests from division managers to People.
--
-- OKRs are not dropped: os_objectives and os_key_results keep their rows and policies; the menu no longer shows them.
-- Additive and idempotent. Every write goes through a security-definer function that checks who may make it.

-- ── Shared access helpers ──────────────────────────────────────────────────────────────────────────────────────────
-- Manages: a founder, the person's division manager or reporting-line manager, or the manager of their apprenticeship
-- (People/HR run every apprenticeship, but only the person's own manager sets their KPIs or holds their CC).
create or replace function public.os_ps_can_manage(p_person text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_current_person() is not null and p_person <> public.os_current_person() and (
    public.os_is_founder()
    or public.os_manages_person(p_person)
    or exists (select 1 from public.os_apprenticeships a where a.person_id = p_person and a.status not in ('ended')
               and public.os_is_staff()
               and (a.manager_person_id = public.os_current_person() or public.os_manages_division(a.division_id))))
$$;
-- Views: the person, whoever manages them, and People (the People manager or an explicit people grant).
create or replace function public.os_ps_can_view(p_person text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_current_person() is not null and (
    p_person = public.os_current_person() or public.os_ps_can_manage(p_person) or public.os_people_db_access())
$$;
revoke all on function public.os_ps_can_manage(text), public.os_ps_can_view(text) from public, anon;
grant execute on function public.os_ps_can_manage(text), public.os_ps_can_view(text) to authenticated;

-- ── 1. Apprentice tracker ──────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_apprentice_records (
  id                 uuid primary key default gen_random_uuid(),
  apprenticeship_id  uuid not null references public.os_apprenticeships (id) on delete cascade,
  kind               text not null check (kind in ('training', 'assignment', 'attendance', 'other')),
  title              text not null check (length(trim(title)) between 2 and 200),
  detail             text check (detail is null or length(detail) <= 2000),
  held_on            date,
  due_on             date,
  created_by         text,
  created_at         timestamptz not null default now(),
  proof_url          text check (proof_url is null or (proof_url ~ '^https://' and length(proof_url) <= 1000)),
  proof_path         text check (proof_path is null or (proof_path ~ '^PPL-[0-9]{4}/[A-Za-z0-9._-]{1,120}$')),
  note               text check (note is null or length(note) <= 2000),
  submitted_at       timestamptz,
  state              text not null default 'open' check (state in ('open', 'submitted', 'approved', 'rejected')),
  review_reason      text check (review_reason is null or length(review_reason) <= 2000),
  reviewed_by        text,
  reviewed_at        timestamptz
);
create index if not exists os_appr_records_a on public.os_apprentice_records (apprenticeship_id, held_on);
create index if not exists os_appr_records_state on public.os_apprentice_records (state);
alter table public.os_apprentice_records enable row level security;
revoke all on public.os_apprentice_records from anon, authenticated;
grant select on public.os_apprentice_records to authenticated;
grant all on public.os_apprentice_records to service_role;
drop policy if exists os_appr_records_read on public.os_apprentice_records;
create policy os_appr_records_read on public.os_apprentice_records for select to authenticated using (public.os_apprenticeship_can_view(apprenticeship_id));

-- Add a record: the manager to one apprenticeship, or (p_apprenticeship null) to every running apprenticeship in a
-- division they manage. The apprentice may log their own training or attendance; it still needs approval.
create or replace function public.os_apprentice_record_add(p_apprenticeship uuid, p_division text, p_kind text, p_title text, p_detail text default null, p_held_on date default null, p_due_on date default null)
returns int
language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person(); n int := 0; a record;
begin
  if me is null then raise exception 'Sign in to the Company OS' using errcode = '42501'; end if;
  if p_kind not in ('training', 'assignment', 'attendance', 'other') then raise exception 'Unknown kind' using errcode = '22023'; end if;
  if length(trim(coalesce(p_title, ''))) < 2 then raise exception 'Give it a title' using errcode = '23514'; end if;
  for a in
    select x.id, x.person_id from public.os_apprenticeships x
    where x.status in ('active', 'in_review')
      and ((p_apprenticeship is not null and x.id = p_apprenticeship) or (p_apprenticeship is null and x.division_id = p_division))
  loop
    if not public.os_apprenticeship_can_manage(a.id) and not (a.person_id = me and p_kind in ('training', 'attendance', 'other')) then
      if p_apprenticeship is not null then raise exception 'Only the apprentice''s manager or People can add this' using errcode = '42501'; end if;
      continue;
    end if;
    insert into public.os_apprentice_records (apprenticeship_id, kind, title, detail, held_on, due_on, created_by)
    values (a.id, p_kind, left(trim(p_title), 200), nullif(left(trim(coalesce(p_detail, '')), 2000), ''), p_held_on, p_due_on, me);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'No running apprenticeship you can add to' using errcode = '23514'; end if;
  return n;
end $$;

create or replace function public.os_apprentice_record_submit(p_id uuid, p_proof_url text, p_proof_path text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.os_apprentice_records; a public.os_apprenticeships; me text := public.os_current_person();
  v_url text := nullif(trim(coalesce(p_proof_url, '')), ''); v_path text := nullif(trim(coalesce(p_proof_path, '')), '');
begin
  select * into r from public.os_apprentice_records where id = p_id for update;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  select * into a from public.os_apprenticeships where id = r.apprenticeship_id;
  if a.person_id is distinct from me then raise exception 'Only the apprentice submits their own proof' using errcode = '42501'; end if;
  if a.status not in ('active', 'in_review') then raise exception 'This apprenticeship isn''t active' using errcode = '23514'; end if;
  if r.state not in ('open', 'rejected') then raise exception 'This is already submitted' using errcode = '23514'; end if;
  if v_url is null and v_path is null then raise exception 'Add proof: a screenshot or a link' using errcode = '23514'; end if;
  if v_path is not null and v_path not like me || '/%' then raise exception 'That file is not yours' using errcode = '42501'; end if;
  update public.os_apprentice_records set proof_url = v_url, proof_path = v_path, note = nullif(left(trim(coalesce(p_note, '')), 2000), ''),
    submitted_at = now(), state = 'submitted', review_reason = null, reviewed_by = null, reviewed_at = null
  where id = p_id;
end $$;

create or replace function public.os_apprentice_record_review(p_id uuid, p_approve boolean, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.os_apprentice_records; a public.os_apprenticeships;
begin
  select * into r from public.os_apprentice_records where id = p_id for update;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  select * into a from public.os_apprenticeships where id = r.apprenticeship_id;
  if not public.os_apprenticeship_can_manage(a.id) or a.person_id = public.os_current_person() then
    raise exception 'Only the apprentice''s manager or People can approve' using errcode = '42501';
  end if;
  if r.state <> 'submitted' then raise exception 'Nothing is waiting for approval' using errcode = '23514'; end if;
  if not p_approve and length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Give the reason for rejecting' using errcode = '23514'; end if;
  update public.os_apprentice_records set state = case when p_approve then 'approved' else 'rejected' end,
    review_reason = nullif(left(trim(coalesce(p_reason, '')), 2000), ''), reviewed_by = public.os_current_person(), reviewed_at = now()
  where id = p_id;
  perform public.os_apprenticeship_log(a.id, case when p_approve then 'record_approved' else 'record_rejected' end, jsonb_build_object('record', p_id));
end $$;

create or replace function public.os_apprentice_record_remove(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.os_apprentice_records;
begin
  select * into r from public.os_apprentice_records where id = p_id;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  if not public.os_apprenticeship_can_manage(r.apprenticeship_id)
     and not (r.created_by = public.os_current_person() and r.state = 'open') then
    raise exception 'Only the manager or People can remove this' using errcode = '42501';
  end if;
  delete from public.os_apprentice_records where id = p_id;
end $$;
revoke all on function public.os_apprentice_record_add(uuid, text, text, text, text, date, date), public.os_apprentice_record_submit(uuid, text, text, text),
  public.os_apprentice_record_review(uuid, boolean, text), public.os_apprentice_record_remove(uuid) from public, anon;
grant execute on function public.os_apprentice_record_add(uuid, text, text, text, text, date, date), public.os_apprentice_record_submit(uuid, text, text, text),
  public.os_apprentice_record_review(uuid, boolean, text), public.os_apprentice_record_remove(uuid) to authenticated;

-- Proof files: a private bucket, one folder per person (PPL-0000/…). The person uploads to their own folder; the
-- person, their apprenticeship manager, People and founders read it.
create or replace function public.os_proof_can_read(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_ps_can_view(split_part(p_name, '/', 1))
$$;
revoke all on function public.os_proof_can_read(text) from public, anon;
grant execute on function public.os_proof_can_read(text) to authenticated;
do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('os-proof', 'os-proof', false, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'])
  on conflict (id) do nothing;
  drop policy if exists "os_proof_upload" on storage.objects;
  execute $p$create policy "os_proof_upload" on storage.objects for insert to authenticated with check (
    bucket_id = 'os-proof' and public.os_current_person() is not null and name like public.os_current_person() || '/%')$p$;
  drop policy if exists "os_proof_read" on storage.objects;
  execute $p$create policy "os_proof_read" on storage.objects for select to authenticated using (
    bucket_id = 'os-proof' and public.os_proof_can_read(name))$p$;
end $$;

-- ── 2. IELS FRAME ──────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_frame_reviews (
  id                  uuid primary key default gen_random_uuid(),
  month               date not null check (extract(day from month) = 1),
  reviewer_person_id  text not null references public.os_people (id) on delete cascade,
  subject_person_id   text not null references public.os_people (id) on delete cascade,
  relation            text not null check (relation in ('manager', 'report', 'peer')),
  ratings             jsonb not null,
  strengths           text not null check (length(trim(strengths)) between 10 and 2000),
  improve             text not null check (length(trim(improve)) between 10 and 2000),
  submitted_at        timestamptz not null default now(),
  unique (month, reviewer_person_id, subject_person_id),
  check (reviewer_person_id <> subject_person_id)
);
create index if not exists os_frame_subject on public.os_frame_reviews (subject_person_id, month);
alter table public.os_frame_reviews enable row level security;
-- No direct reads or writes for anyone signed in: the functions below are the only way in, so answers stay anonymous.
revoke all on public.os_frame_reviews from anon, authenticated;
grant all on public.os_frame_reviews to service_role;

-- The five FRAME statements, each rated 1–5.
create or replace function public.os_frame_keys() returns text[]
language sql immutable set search_path = '' as $$ select array['collaboration', 'communication', 'ownership', 'quality', 'growth'] $$;

-- Who p_person reviews this month. Worked out from the structure, so nobody picks who they review:
--   founders: each other and every division manager;
--   division managers: the founders, and every member and apprentice in the divisions they manage;
--   members and apprentices: their division managers (and apprenticeship manager), and the others in their division.
create or replace function public.os_frame_targets(p_person text) returns table (subject text, relation text)
language sql stable security definer set search_path = '' as $$
  with me as (select p.id, p.org_role from public.os_people p where p.id = p_person and p.status in ('active', 'onboarding')),
  live as (select p.id, p.org_role from public.os_people p where p.status in ('active', 'onboarding') and p.org_role <> 'guest'),
  -- Every member's divisions, apprentices included (they are not in os_person_divisions until conversion).
  belongs as (
    select d.person_id, d.division_id, d.is_manager from public.os_person_divisions d
    union
    select a.person_id, a.division_id, false from public.os_apprenticeships a where a.status in ('active', 'in_review')),
  mine as (select b.division_id, b.is_manager from belongs b where b.person_id = p_person),
  t as (
    -- founders → founders (peer), managers (report)
    select l.id, case when l.org_role = 'founder' then 'peer' else 'report' end as relation
    from me, live l where me.org_role = 'founder' and l.id <> me.id
      and (l.org_role = 'founder' or exists (select 1 from belongs b where b.person_id = l.id and b.is_manager))
    union
    -- managers → founders (manager)
    select l.id, 'manager' from me, live l
    where me.org_role <> 'founder' and exists (select 1 from mine where mine.is_manager) and l.org_role = 'founder'
    union
    -- managers → the people in the divisions they manage (report)
    select b.person_id, 'report' from me, belongs b join mine m on m.division_id = b.division_id and m.is_manager
    where me.org_role <> 'founder' and not b.is_manager
    union
    select a.person_id, 'report' from me, public.os_apprenticeships a
    where me.org_role <> 'founder' and a.manager_person_id = me.id and a.status in ('active', 'in_review')
    union
    -- members and apprentices → their managers (manager)
    select b.person_id, 'manager' from me, belongs b join mine m on m.division_id = b.division_id and not m.is_manager
    where me.org_role <> 'founder' and b.is_manager and not exists (select 1 from mine where mine.is_manager)
    union
    select a.manager_person_id, 'manager' from me, public.os_apprenticeships a
    where a.person_id = me.id and a.status in ('active', 'in_review') and a.manager_person_id is not null
    union
    -- members and apprentices → the others in their division (peer)
    select b.person_id, 'peer' from me, belongs b join mine m on m.division_id = b.division_id and not m.is_manager
    where me.org_role <> 'founder' and not b.is_manager and not exists (select 1 from mine where mine.is_manager))
  select distinct on (t.id) t.id, t.relation from t join live l on l.id = t.id
  where t.id is not null and t.id <> p_person
  order by t.id, case t.relation when 'manager' then 1 when 'report' then 2 else 3 end
$$;
revoke all on function public.os_frame_targets(text) from public, anon, authenticated;

-- A FRAME month is open in that month and the month after it.
create or replace function public.os_frame_open(p_month date) returns boolean
language sql stable set search_path = '' as $$
  select p_month = date_trunc('month', (now() at time zone 'Asia/Jakarta'))::date
      or p_month = (date_trunc('month', (now() at time zone 'Asia/Jakarta')) - interval '1 month')::date
$$;

-- My list for a month: who I review, and whether I have.
create or replace function public.os_frame_my_list(p_month date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'subject', t.subject, 'relation', t.relation, 'name', coalesce(p.short_name, p.full_name), 'org_role', p.org_role,
    'submitted_at', r.submitted_at, 'ratings', r.ratings, 'strengths', r.strengths, 'improve', r.improve)
    order by case t.relation when 'manager' then 1 when 'report' then 2 else 3 end, p.full_name), '[]'::jsonb)
  from public.os_frame_targets(public.os_current_person()) t
  join public.os_people p on p.id = t.subject
  left join public.os_frame_reviews r on r.month = p_month and r.reviewer_person_id = public.os_current_person() and r.subject_person_id = t.subject
  where public.os_current_person() is not null
$$;

create or replace function public.os_frame_submit(p_month date, p_subject text, p_ratings jsonb, p_strengths text, p_improve text) returns void
language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person(); v_rel text; k text; v int; clean jsonb := '{}'::jsonb;
begin
  if me is null then raise exception 'Sign in to the Company OS' using errcode = '42501'; end if;
  if p_month is null or extract(day from p_month) <> 1 or not public.os_frame_open(p_month) then
    raise exception 'FRAME is open for this month and last month only' using errcode = '23514';
  end if;
  select t.relation into v_rel from public.os_frame_targets(me) t where t.subject = p_subject;
  if v_rel is null then raise exception 'You don''t review this person in FRAME' using errcode = '42501'; end if;
  foreach k in array public.os_frame_keys() loop
    v := case when jsonb_typeof(p_ratings -> k) = 'number' then (p_ratings ->> k)::numeric::int end;
    if v is null or v < 1 or v > 5 then raise exception 'Rate every statement from 1 to 5' using errcode = '23514'; end if;
    clean := clean || jsonb_build_object(k, v);
  end loop;
  if length(trim(coalesce(p_strengths, ''))) < 10 or length(trim(coalesce(p_improve, ''))) < 10 then
    raise exception 'Write a sentence or two for both questions' using errcode = '23514';
  end if;
  insert into public.os_frame_reviews (month, reviewer_person_id, subject_person_id, relation, ratings, strengths, improve)
  values (p_month, me, p_subject, v_rel, clean, left(trim(p_strengths), 2000), left(trim(p_improve), 2000))
  on conflict (month, reviewer_person_id, subject_person_id) do update
    set ratings = excluded.ratings, strengths = excluded.strengths, improve = excluded.improve, relation = excluded.relation, submitted_at = now();
end $$;

-- Results for one person and month, without reviewer identity. Below two reviews only the count is returned.
-- Comments come back in a stable but meaningless order (hashed), never in submission order.
create or replace function public.os_frame_results(p_person text, p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare n int; out jsonb;
begin
  if not public.os_ps_can_view(p_person) then raise exception 'Not visible to you' using errcode = '42501'; end if;
  select count(*) into n from public.os_frame_reviews where subject_person_id = p_person and month = p_month;
  if n < 2 then return jsonb_build_object('count', n, 'min', 2); end if;
  select jsonb_build_object('count', n, 'min', 2,
    'averages', (select jsonb_object_agg(k, (select round(avg((r.ratings ->> k)::numeric), 2) from public.os_frame_reviews r where r.subject_person_id = p_person and r.month = p_month))
                 from unnest(public.os_frame_keys()) k),
    'overall', (select round(avg(x.v), 2) from public.os_frame_reviews r, lateral (select (value)::numeric v from jsonb_each_text(r.ratings)) x where r.subject_person_id = p_person and r.month = p_month),
    'strengths', (select jsonb_agg(r.strengths order by md5(r.id::text)) from public.os_frame_reviews r where r.subject_person_id = p_person and r.month = p_month),
    'improve', (select jsonb_agg(r.improve order by md5(r.id::text || 'i')) from public.os_frame_reviews r where r.subject_person_id = p_person and r.month = p_month))
  into out;
  return out;
end $$;

-- Completion for founders and People: how many reviews each person owes and has given. No content.
create or replace function public.os_frame_completion(p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.os_people_db_access() then raise exception 'Founders and People only' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('person_id', p.id, 'name', coalesce(p.short_name, p.full_name), 'org_role', p.org_role,
      'owed', (select count(*) from public.os_frame_targets(p.id)),
      'given', (select count(*) from public.os_frame_reviews r where r.reviewer_person_id = p.id and r.month = p_month
                and r.subject_person_id in (select t.subject from public.os_frame_targets(p.id) t)),
      'received', (select count(*) from public.os_frame_reviews r where r.subject_person_id = p.id and r.month = p_month))
      order by p.full_name)
    from public.os_people p where p.status in ('active', 'onboarding') and p.org_role <> 'guest'), '[]'::jsonb);
end $$;
revoke all on function public.os_frame_open(date), public.os_frame_my_list(date), public.os_frame_submit(date, text, jsonb, text, text),
  public.os_frame_results(text, date), public.os_frame_completion(date), public.os_frame_keys() from public, anon;
grant execute on function public.os_frame_open(date), public.os_frame_my_list(date), public.os_frame_submit(date, text, jsonb, text, text),
  public.os_frame_results(text, date), public.os_frame_completion(date), public.os_frame_keys() to authenticated;

-- ── 3. Monthly KPIs per member ─────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_member_kpis (
  id          uuid primary key default gen_random_uuid(),
  person_id   text not null references public.os_people (id) on delete cascade,
  month       date not null check (extract(day from month) = 1),
  title       text not null check (length(trim(title)) between 3 and 200),
  measure     text check (measure is null or length(measure) <= 500),
  target      text not null check (length(trim(target)) between 1 and 120),
  weight      int check (weight is null or weight between 0 and 100),
  actual      text check (actual is null or length(actual) <= 120),
  status      text not null default 'planned' check (status in ('planned', 'met', 'partly_met', 'missed', 'dropped')),
  member_note text check (member_note is null or length(member_note) <= 1000),
  manager_note text check (manager_note is null or length(manager_note) <= 1000),
  set_by      text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists os_member_kpis_person on public.os_member_kpis (person_id, month);
alter table public.os_member_kpis enable row level security;
revoke all on public.os_member_kpis from anon, authenticated;
grant select on public.os_member_kpis to authenticated;
grant all on public.os_member_kpis to service_role;
drop policy if exists os_member_kpis_read on public.os_member_kpis;
create policy os_member_kpis_read on public.os_member_kpis for select to authenticated using (public.os_ps_can_view(person_id));

-- The manager sets and closes KPIs; the member records the actual and a note on their own.
create or replace function public.os_member_kpi_save(p_id uuid, p_person text, p_month date, p_patch jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.os_member_kpis; me text := public.os_current_person(); v uuid;
begin
  if me is null then raise exception 'Sign in to the Company OS' using errcode = '42501'; end if;
  if p_id is null then
    if not public.os_ps_can_manage(p_person) then raise exception 'Only the member''s manager sets their KPIs' using errcode = '42501'; end if;
    insert into public.os_member_kpis (person_id, month, title, measure, target, weight, set_by)
    values (p_person, date_trunc('month', p_month)::date, trim(p_patch ->> 'title'), nullif(trim(coalesce(p_patch ->> 'measure', '')), ''),
            trim(p_patch ->> 'target'), nullif(p_patch ->> 'weight', '')::int, me)
    returning id into v;
    return v;
  end if;
  select * into r from public.os_member_kpis where id = p_id for update;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  if public.os_ps_can_manage(r.person_id) then
    update public.os_member_kpis set
      title = coalesce(nullif(trim(p_patch ->> 'title'), ''), title),
      measure = case when p_patch ? 'measure' then nullif(trim(p_patch ->> 'measure'), '') else measure end,
      target = coalesce(nullif(trim(p_patch ->> 'target'), ''), target),
      weight = case when p_patch ? 'weight' then nullif(p_patch ->> 'weight', '')::int else weight end,
      actual = case when p_patch ? 'actual' then nullif(trim(p_patch ->> 'actual'), '') else actual end,
      status = coalesce(nullif(p_patch ->> 'status', ''), status),
      manager_note = case when p_patch ? 'manager_note' then nullif(trim(p_patch ->> 'manager_note'), '') else manager_note end,
      updated_at = now()
    where id = p_id;
  elsif r.person_id = me then
    update public.os_member_kpis set
      actual = case when p_patch ? 'actual' then nullif(trim(p_patch ->> 'actual'), '') else actual end,
      member_note = case when p_patch ? 'member_note' then nullif(trim(p_patch ->> 'member_note'), '') else member_note end,
      updated_at = now()
    where id = p_id;
  else
    raise exception 'Not yours to change' using errcode = '42501';
  end if;
  return p_id;
end $$;
create or replace function public.os_member_kpi_delete(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.os_member_kpis;
begin
  select * into r from public.os_member_kpis where id = p_id;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  if not public.os_ps_can_manage(r.person_id) then raise exception 'Only the member''s manager removes KPIs' using errcode = '42501'; end if;
  delete from public.os_member_kpis where id = p_id;
end $$;
revoke all on function public.os_member_kpi_save(uuid, text, date, jsonb), public.os_member_kpi_delete(uuid) from public, anon;
grant execute on function public.os_member_kpi_save(uuid, text, date, jsonb), public.os_member_kpi_delete(uuid) to authenticated;

-- People a manager plans for (KPIs, CC): those they manage, with names. Founders: everyone.
create or replace function public.os_ps_my_people() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(p.short_name, p.full_name), 'full_name', p.full_name, 'org_role', p.org_role) order by p.full_name), '[]'::jsonb)
  from public.os_people p
  where p.status in ('active', 'onboarding') and p.org_role <> 'guest' and public.os_ps_can_manage(p.id)
$$;
revoke all on function public.os_ps_my_people() from public, anon;
grant execute on function public.os_ps_my_people() to authenticated;

-- ── 4. Coffee & Conversations ──────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_cc_sessions (
  id                 uuid primary key default gen_random_uuid(),
  manager_person_id  text not null references public.os_people (id) on delete cascade,
  member_person_id   text not null references public.os_people (id) on delete cascade,
  held_on            date not null,
  topics             text check (topics is null or length(topics) <= 2000),
  notes              text check (notes is null or length(notes) <= 4000),
  follow_ups         text check (follow_ups is null or length(follow_ups) <= 2000),
  member_note        text check (member_note is null or length(member_note) <= 2000),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (manager_person_id <> member_person_id)
);
create index if not exists os_cc_member on public.os_cc_sessions (member_person_id, held_on);
create index if not exists os_cc_manager on public.os_cc_sessions (manager_person_id, held_on);
alter table public.os_cc_sessions enable row level security;
revoke all on public.os_cc_sessions from anon, authenticated;
grant select on public.os_cc_sessions to authenticated;
grant all on public.os_cc_sessions to service_role;
drop policy if exists os_cc_read on public.os_cc_sessions;
create policy os_cc_read on public.os_cc_sessions for select to authenticated
  using (public.os_current_person() in (manager_person_id, member_person_id));

create or replace function public.os_cc_save(p_id uuid, p_member text, p_held_on date, p_patch jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.os_cc_sessions; me text := public.os_current_person(); v uuid;
begin
  if me is null then raise exception 'Sign in to the Company OS' using errcode = '42501'; end if;
  if p_id is null then
    if not public.os_ps_can_manage(p_member) then raise exception 'Only the member''s manager logs a CC' using errcode = '42501'; end if;
    if p_held_on is null then raise exception 'Choose the date' using errcode = '23514'; end if;
    insert into public.os_cc_sessions (manager_person_id, member_person_id, held_on, topics, notes, follow_ups)
    values (me, p_member, p_held_on, nullif(trim(coalesce(p_patch ->> 'topics', '')), ''), nullif(trim(coalesce(p_patch ->> 'notes', '')), ''), nullif(trim(coalesce(p_patch ->> 'follow_ups', '')), ''))
    returning id into v;
    return v;
  end if;
  select * into r from public.os_cc_sessions where id = p_id for update;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  if r.manager_person_id = me then
    update public.os_cc_sessions set held_on = coalesce(p_held_on, held_on),
      topics = case when p_patch ? 'topics' then nullif(trim(p_patch ->> 'topics'), '') else topics end,
      notes = case when p_patch ? 'notes' then nullif(trim(p_patch ->> 'notes'), '') else notes end,
      follow_ups = case when p_patch ? 'follow_ups' then nullif(trim(p_patch ->> 'follow_ups'), '') else follow_ups end,
      updated_at = now() where id = p_id;
  elsif r.member_person_id = me then
    update public.os_cc_sessions set member_note = nullif(trim(coalesce(p_patch ->> 'member_note', '')), ''), updated_at = now() where id = p_id;
  else
    raise exception 'Not yours to change' using errcode = '42501';
  end if;
  return p_id;
end $$;
create or replace function public.os_cc_delete(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.os_cc_sessions where id = p_id and manager_person_id = public.os_current_person();
  if not found then raise exception 'Only the manager who logged it removes it' using errcode = '42501'; end if;
end $$;
-- For founders and People: who has met whom and when. Never the notes.
create or replace function public.os_cc_overview(p_since date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.os_people_db_access() then raise exception 'Founders and People only' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('manager', c.manager_person_id, 'member', c.member_person_id, 'held_on', c.held_on) order by c.held_on desc)
    from public.os_cc_sessions c where c.held_on >= p_since), '[]'::jsonb);
end $$;
revoke all on function public.os_cc_save(uuid, text, date, jsonb), public.os_cc_delete(uuid), public.os_cc_overview(date) from public, anon;
grant execute on function public.os_cc_save(uuid, text, date, jsonb), public.os_cc_delete(uuid), public.os_cc_overview(date) to authenticated;

-- ── 5. Recruitment requests ────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_recruitment_requests (
  id                 uuid primary key default gen_random_uuid(),
  division_id        text not null references public.os_divisions (id),
  requested_by       text not null references public.os_people (id),
  request_type       text not null check (request_type in ('new_position', 'replacement', 'additional', 'other')),
  role_title         text not null check (length(trim(role_title)) between 2 and 160),
  headcount          int not null default 1 check (headcount between 1 and 50),
  qualifications     text not null check (length(trim(qualifications)) between 5 and 3000),
  responsibilities   text not null check (length(trim(responsibilities)) between 5 and 3000),
  justification      text not null check (length(trim(justification)) between 5 and 3000),
  needed_by          date,
  status             text not null default 'submitted' check (status in ('submitted', 'in_review', 'approved', 'declined', 'recruiting', 'filled', 'cancelled')),
  people_note        text check (people_note is null or length(people_note) <= 3000),
  decided_by         text,
  decided_at         timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists os_rr_division on public.os_recruitment_requests (division_id, status);
alter table public.os_recruitment_requests enable row level security;
revoke all on public.os_recruitment_requests from anon, authenticated;
grant select on public.os_recruitment_requests to authenticated;
grant all on public.os_recruitment_requests to service_role;
create or replace function public.os_rr_people_side() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_people_db_access() or public.os_recruitment_admin()
$$;
revoke all on function public.os_rr_people_side() from public, anon;
grant execute on function public.os_rr_people_side() to authenticated;
drop policy if exists os_rr_read on public.os_recruitment_requests;
create policy os_rr_read on public.os_recruitment_requests for select to authenticated
  using (requested_by = public.os_current_person() or public.os_manages_division(division_id) or public.os_rr_people_side());

create or replace function public.os_rr_submit(p_division text, p_type text, p_role text, p_headcount int, p_qualifications text, p_responsibilities text, p_justification text, p_needed_by date)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not (public.os_is_founder() or (public.os_is_staff() and public.os_manages_division(p_division))) then
    raise exception 'Only the division''s manager or a founder sends a recruitment request' using errcode = '42501';
  end if;
  insert into public.os_recruitment_requests (division_id, requested_by, request_type, role_title, headcount, qualifications, responsibilities, justification, needed_by)
  values (p_division, public.os_current_person(), p_type, trim(p_role), coalesce(p_headcount, 1), trim(p_qualifications), trim(p_responsibilities), trim(p_justification), p_needed_by)
  returning id into v;
  return v;
end $$;
create or replace function public.os_rr_decide(p_id uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.os_recruitment_requests;
begin
  select * into r from public.os_recruitment_requests where id = p_id for update;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  if p_status = 'cancelled' then
    if r.requested_by <> public.os_current_person() and not public.os_rr_people_side() then raise exception 'Only the requester or People can cancel' using errcode = '42501'; end if;
  elsif not public.os_rr_people_side() then
    raise exception 'People reviews recruitment requests' using errcode = '42501';
  end if;
  if p_status not in ('in_review', 'approved', 'declined', 'recruiting', 'filled', 'cancelled') then raise exception 'Unknown status' using errcode = '22023'; end if;
  if p_status = 'declined' and length(trim(coalesce(p_note, ''))) < 5 then raise exception 'Give the reason for declining' using errcode = '23514'; end if;
  update public.os_recruitment_requests set status = p_status,
    people_note = coalesce(nullif(left(trim(coalesce(p_note, '')), 3000), ''), people_note),
    decided_by = case when p_status in ('approved', 'declined') then public.os_current_person() else decided_by end,
    decided_at = case when p_status in ('approved', 'declined') then now() else decided_at end,
    updated_at = now()
  where id = p_id;
end $$;
revoke all on function public.os_rr_submit(text, text, text, int, text, text, text, date), public.os_rr_decide(uuid, text, text) from public, anon;
grant execute on function public.os_rr_submit(text, text, text, int, text, text, text, date), public.os_rr_decide(uuid, text, text) to authenticated;
