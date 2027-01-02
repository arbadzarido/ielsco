-- Company OS: business units (IELSco Group). Additive and idempotent; nothing is deleted or moved.
--
-- Access model
--   Founder and HQ executive (unit 'hq') : every business unit.
--   Lead / member of a unit              : records of that unit, plus shared (untagged) records, under the
--                                          existing company/division/sensitivity rules.
--   Everyone else on staff               : managers, members and apprentices start in IELS Circle and GIF only.
--   Outside project guests               : unchanged (their explicit grants already limit them).
-- Enforced in Postgres with RESTRICTIVE policies and by wrapping the security-definer "can view/edit" helpers, so it
-- only ever narrows access. A later migration that redefines one of the wrapped helpers must re-run section 6.

-- ── 1. Units and membership ────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_business_units (
  key            text primary key check (key in ('hq', 'circle', 'gif', 'elco', 'course', 'stepup')),
  name           text not null,
  legal_name     text,
  entity_status  text not null check (entity_status in ('established', 'planned', 'division')),
  promise        text,
  sort           int not null
);
insert into public.os_business_units (key, name, legal_name, entity_status, promise, sort) values
  ('hq',     'IELSco Group HQ',          'PT English Space Berkah Indonesia',  'established', 'Strategy, people, finance, legal, partnerships and brand for the group', 0),
  ('circle', 'IELS Circle',              'PT English Space Berkah Indonesia',  'division',    'English-speaking community', 1),
  ('gif',    'Global Impact Fellowship', null, 'planned',     'International fellowship', 2),
  ('elco',   'Elco AI',                  'PT Elco Edukasi Berkah Indonesia',   'established', 'AI-powered English practice', 3),
  ('course', 'Elcourse',                 'PT Fasih Bahasa Berkah Indonesia',   'planned',     'Live English classes, A1 to C1', 4),
  ('stepup', 'Step Up',                  null, 'planned',     'Global internship', 5)
on conflict (key) do nothing;

create table if not exists public.os_unit_members (
  id          uuid primary key default gen_random_uuid(),
  unit_key    text not null references public.os_business_units (key),
  person_id   text not null references public.os_people (id) on delete cascade,
  role        text not null default 'member' check (role in ('lead', 'member')),
  title       text check (title is null or length(title) <= 120),
  granted_by  text references public.os_people (id),
  created_at  timestamptz not null default now(),
  revoked_at  timestamptz
);
create unique index if not exists os_unit_members_live_idx on public.os_unit_members (unit_key, person_id) where revoked_at is null;
create index if not exists os_unit_members_person_idx on public.os_unit_members (person_id) where revoked_at is null;

-- ── 2. Who can see which unit ──────────────────────────────────────────────────────────────────────────────────────
create or replace function public.os_my_units() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.unit_key), '{}') from public.os_unit_members m
  where m.person_id = public.os_current_person() and m.revoked_at is null
$$;

create or replace function public.os_units_all() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_is_founder()
      or 'hq' = any (public.os_my_units())
      or exists (select 1 from public.os_people p where p.id = public.os_current_person() and p.org_role = 'guest')
$$;

create or replace function public.os_unit_ok(p_unit text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_unit is null or public.os_units_all() or p_unit = any (public.os_my_units())
$$;

create or replace function public.os_unit_lead(p_unit text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_is_founder() or exists (select 1 from public.os_unit_members m
    where m.person_id = public.os_current_person() and m.unit_key = p_unit and m.role = 'lead' and m.revoked_at is null)
$$;

revoke all on function public.os_my_units(), public.os_units_all(), public.os_unit_ok(text), public.os_unit_lead(text) from public, anon;
grant execute on function public.os_my_units(), public.os_units_all(), public.os_unit_ok(text), public.os_unit_lead(text) to authenticated, service_role;

alter table public.os_business_units enable row level security;
alter table public.os_unit_members enable row level security;
revoke all on public.os_business_units, public.os_unit_members from anon, authenticated;
grant select on public.os_business_units to authenticated;
grant select, insert, update on public.os_unit_members to authenticated;
grant all on public.os_business_units, public.os_unit_members to service_role;
drop policy if exists os_business_units_read on public.os_business_units;
create policy os_business_units_read on public.os_business_units for select to authenticated
  using ((select public.os_current_person()) is not null and public.os_unit_ok(key));
drop policy if exists os_unit_members_read on public.os_unit_members;
create policy os_unit_members_read on public.os_unit_members for select to authenticated
  using (person_id = (select public.os_current_person()) or ((select public.os_current_person()) is not null and public.os_unit_ok(unit_key)));
drop policy if exists os_unit_members_write on public.os_unit_members;
create policy os_unit_members_write on public.os_unit_members for all to authenticated
  using ((select public.os_is_founder())) with check ((select public.os_is_founder()));
drop trigger if exists os_unit_members_audit on public.os_unit_members;
create trigger os_unit_members_audit after insert or update or delete on public.os_unit_members
  for each row execute function public.os_audit_row();

-- Existing and future staff start in IELS Circle and GIF. A founder changes this per person.
create or replace function public.os_unit_default_membership() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.org_role in ('manager', 'member', 'apprentice')
     and not exists (select 1 from public.os_unit_members m where m.person_id = new.id) then
    insert into public.os_unit_members (unit_key, person_id) values ('circle', new.id), ('gif', new.id);
  end if;
  return new;
end $$;
revoke all on function public.os_unit_default_membership() from public, anon, authenticated;
drop trigger if exists os_people_unit_default on public.os_people;
create trigger os_people_unit_default after insert or update of org_role on public.os_people
  for each row execute function public.os_unit_default_membership();
insert into public.os_unit_members (unit_key, person_id)
select u.key, p.id from public.os_people p cross join (values ('circle'), ('gif')) u(key)
where p.org_role in ('manager', 'member', 'apprentice')
  and not exists (select 1 from public.os_unit_members m where m.person_id = p.id);

-- ── 3. Which unit a record belongs to ──────────────────────────────────────────────────────────────────────────────
-- A title names a unit only when it names exactly one; anything naming several is a group document (shared).
create or replace function public.os_unit_from_title(p_title text) returns text
language sql immutable set search_path = '' as $$
  with hit(unit) as (
    select 'stepup' where p_title ~* '\mstep[ -]?up\M'
    union all select 'course' where p_title ~* '\m(elcourse|iels ?course)'
    union all select 'elco'   where p_title ~* '\melco\M'
    union all select 'gif'    where p_title ~* '\m(gif|global impact fellowship)\M'
    union all select 'circle' where p_title ~* '\miels circle\M'
  )
  select case when count(*) = 1 then min(unit) end from hit
$$;

create or replace function public.os_project_unit(p_project text) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(j ->> 'business_unit', nullif(j ->> 'portfolio_key', ''), case when j ->> 'company_code' = 'ELC' then 'elco' end)
  from (select to_jsonb(p) j from public.os_projects p where p.id = p_project) x
$$;

-- Fills business_unit: the project's unit wins, then Elco records, then what the writer set, then the title.
create or replace function public.os_set_business_unit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare j jsonb := to_jsonb(new); u text;
begin
  if tg_table_name = 'os_projects' then
    u := coalesce(nullif(j ->> 'portfolio_key', ''), case when j ->> 'company_code' = 'ELC' then 'elco' end);
  else
    u := coalesce(public.os_project_unit(j ->> 'project_id'), case when j ->> 'company_code' = 'ELC' then 'elco' end);
  end if;
  new.business_unit := coalesce(u, new.business_unit,
                                case when tg_op = 'INSERT' then public.os_unit_from_title(coalesce(j ->> 'title', j ->> 'name')) end);
  return new;
end $$;
revoke all on function public.os_set_business_unit() from public, anon, authenticated;

-- ── 4. Column, backfill and isolation policy on every table that holds unit records ────────────────────────────────
do $do$
declare t text;
begin
  foreach t in array array['os_projects', 'os_tasks', 'os_documents', 'os_partnerships', 'os_campaigns', 'os_campaign_items',
    'os_kpis', 'os_timeline_items', 'os_events', 'os_meetings', 'os_decisions', 'os_content_requests', 'os_growth_creators',
    'os_growth_experiments', 'os_objectives', 'os_announcements', 'os_requests', 'os_product_items', 'os_agreements',
    'os_letters', 'os_partner_distributions', 'os_search_index'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('alter table public.%I add column if not exists business_unit text references public.os_business_units (key)', t);
    execute format('create index if not exists %I on public.%I (business_unit) where business_unit is not null', t || '_unit_idx', t);
  end loop;

  -- Backfill with row triggers paused so updated_at, notifications and history are untouched.
  foreach t in array array['os_projects', 'os_tasks', 'os_documents', 'os_partnerships', 'os_campaigns', 'os_campaign_items',
    'os_kpis', 'os_timeline_items', 'os_events', 'os_meetings', 'os_decisions', 'os_content_requests', 'os_growth_creators',
    'os_growth_experiments', 'os_objectives', 'os_announcements', 'os_requests', 'os_product_items', 'os_agreements',
    'os_letters', 'os_partner_distributions'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('alter table public.%I disable trigger user', t);
    execute format($f$update public.%1$I r set business_unit = coalesce(
        %2$s, case when to_jsonb(r) ->> 'company_code' = 'ELC' then 'elco' end,
        public.os_unit_from_title(coalesce(to_jsonb(r) ->> 'title', to_jsonb(r) ->> 'name'))) where r.business_unit is null$f$,
      t, case when t = 'os_projects' then $q$nullif(to_jsonb(r) ->> 'portfolio_key', '')$q$ else $q$public.os_project_unit(to_jsonb(r) ->> 'project_id')$q$ end);
    execute format('alter table public.%I enable trigger user', t);
    execute format('drop trigger if exists os_zz_business_unit on public.%I', t);
    execute format('create trigger os_zz_business_unit before insert or update on public.%I for each row execute function public.os_set_business_unit()', t);
  end loop;

  foreach t in array array['os_projects', 'os_tasks', 'os_documents', 'os_partnerships', 'os_campaigns', 'os_campaign_items',
    'os_kpis', 'os_timeline_items', 'os_events', 'os_meetings', 'os_decisions', 'os_content_requests', 'os_growth_creators',
    'os_growth_experiments', 'os_objectives', 'os_announcements', 'os_requests', 'os_product_items', 'os_agreements',
    'os_letters', 'os_partner_distributions', 'os_search_index'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop policy if exists os_unit_isolation on public.%I', t);
    execute format($f$create policy os_unit_isolation on public.%I as restrictive for all to authenticated
      using (business_unit is null or (select public.os_units_all()) or business_unit = any ((select public.os_my_units())::text[]))
      with check (business_unit is null or (select public.os_units_all()) or business_unit = any ((select public.os_my_units())::text[]))$f$, t);
  end loop;

  -- Programme registers (GIF, Step Up) follow their project.
  for t in select c.table_name from information_schema.columns c join information_schema.tables b
             on b.table_schema = c.table_schema and b.table_name = c.table_name and b.table_type = 'BASE TABLE'
           where c.table_schema = 'public' and c.column_name = 'project_id'
             and (c.table_name like 'os\_programme%' or c.table_name in ('os_project_members', 'os_speaker_approaches')) loop
    execute format('drop policy if exists os_unit_isolation on public.%I', t);
    execute format($f$create policy os_unit_isolation on public.%I as restrictive for all to authenticated
      using (public.os_unit_ok(public.os_project_unit(project_id))) with check (public.os_unit_ok(public.os_project_unit(project_id)))$f$, t);
  end loop;
end $do$;

-- ── 5. Unit of any record, and search ──────────────────────────────────────────────────────────────────────────────
create or replace function public.os_record_unit(p_type text, p_id text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare tbl text; u text;
begin
  tbl := case lower(p_type)
    when 'project' then 'os_projects' when 'task' then 'os_tasks' when 'document' then 'os_documents'
    when 'partnership' then 'os_partnerships' when 'campaign' then 'os_campaigns' when 'kpi' then 'os_kpis'
    when 'timeline' then 'os_timeline_items' when 'event' then 'os_events' when 'meeting' then 'os_meetings'
    when 'decision' then 'os_decisions' when 'request' then 'os_requests' when 'content' then 'os_content_requests'
    when 'objective' then 'os_objectives' when 'agreement' then 'os_agreements' end;
  if tbl is null or to_regclass('public.' || tbl) is null then return null; end if;
  execute format('select business_unit from public.%I where %I = $1', tbl, case when tbl = 'os_content_requests' then 'request_id' else 'id' end) into u using p_id;
  return u;
end $$;
revoke all on function public.os_record_unit(text, text) from public, anon;
grant execute on function public.os_record_unit(text, text) to authenticated, service_role;

create or replace function public.os_set_search_unit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.business_unit := coalesce(public.os_record_unit(new.entity_type, new.entity_id), public.os_project_unit(new.project_id),
                                case when new.company_code = 'ELC' then 'elco' end);
  return new;
end $$;
revoke all on function public.os_set_search_unit() from public, anon, authenticated;
do $$ begin
  if to_regclass('public.os_search_index') is null then return; end if;
  drop trigger if exists os_zz_business_unit on public.os_search_index;
  create trigger os_zz_business_unit before insert or update on public.os_search_index
    for each row execute function public.os_set_search_unit();
  update public.os_search_index set business_unit = coalesce(public.os_record_unit(entity_type, entity_id),
    public.os_project_unit(project_id), case when company_code = 'ELC' then 'elco' end) where business_unit is null;
end $$;

-- ── 6. Security-definer helpers bypass RLS, so each one also checks the unit ───────────────────────────────────────
do $do$
declare h record; f record; base text; call_args text; unit_expr text;
begin
  for h in select * from (values
      ('os_can_view_project', 'project'), ('os_can_edit_project', 'project'), ('os_can_view_task', 'task'),
      ('os_can_edit_task', 'task'), ('os_can_view_document', 'document'), ('os_can_view_campaign', 'campaign'),
      ('os_can_view_event', 'event'), ('os_can_edit_event', 'event'), ('os_can_edit_timeline', 'timeline'),
      ('os_can_view_request', 'request'), ('os_can_view_entity', '*'), ('os_decision_can_view', 'decision'),
      ('os_decision_can_prepare', 'decision'), ('os_partnership_can_view', 'partnership'),
      ('os_partnership_can_edit', 'partnership'), ('os_meeting_can_edit', 'meeting'), ('os_kpi_can_log', 'kpi'),
      ('os_programme_can_view', 'programme')) v(name, kind) loop
    base := h.name || '_unscoped';
    select p.oid, pg_get_function_arguments(p.oid) args, p.proargnames names, p.pronargs n into f
      from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
      where ns.nspname = 'public' and p.proname = h.name and p.prorettype = 'boolean'::regtype;
    if not found then continue; end if;
    if not exists (select 1 from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where ns.nspname = 'public' and p.proname = base) then
      execute replace(pg_get_functiondef(f.oid), 'FUNCTION public.' || h.name || '(', 'FUNCTION public.' || base || '(');
      execute format('revoke all on function public.%I(%s) from public, anon', base, pg_get_function_identity_arguments(f.oid));
      execute format('grant execute on function public.%I(%s) to authenticated, service_role', base, pg_get_function_identity_arguments(f.oid));
    end if;
    select string_agg(quote_ident(f.names[i]), ', ' order by i) into call_args from generate_series(1, f.n) i;
    unit_expr := case h.kind
      when '*' then format('public.os_record_unit(%I, %I)', f.names[1], f.names[2])
      when 'programme' then format('public.os_project_unit(%I)', f.names[1])
      else format('public.os_record_unit(%L, %I)', h.kind, f.names[1]) end;
    execute format($f$create or replace function public.%I(%s) returns boolean
      language sql stable security definer set search_path = '' as $w$ select public.%I(%s) and public.os_unit_ok(%s) $w$$f$,
      h.name, f.args, base, call_args, unit_expr);
  end loop;

  -- Live counts for a project dashboard: only for the caller's units.
  if to_regprocedure('public.os_portfolio_live_stats(text)') is not null then
    if to_regprocedure('public.os_portfolio_live_stats_unscoped(text)') is null then
      execute replace(pg_get_functiondef('public.os_portfolio_live_stats(text)'::regprocedure),
                      'FUNCTION public.os_portfolio_live_stats(', 'FUNCTION public.os_portfolio_live_stats_unscoped(');
    end if;
    revoke all on function public.os_portfolio_live_stats_unscoped(text) from public, anon, authenticated;
    execute format($f$create or replace function public.os_portfolio_live_stats(p_key text) returns %s
      language sql stable security definer set search_path = '' as $w$
        select public.os_portfolio_live_stats_unscoped(p_key) where public.os_unit_ok(p_key) $w$$f$,
      pg_get_function_result('public.os_portfolio_live_stats_unscoped(text)'::regprocedure));
  end if;
end $do$;

-- ── 7. Unit pages: business plan, structure, finance, risks, SOPs and reports, written in the OS ───────────────────
-- Content is data, never code: this repository is public, so plans and figures are entered into the database.
create table if not exists public.os_unit_pages (
  unit_key    text not null references public.os_business_units (key),
  section     text not null check (section in ('overview', 'plan', 'organisation', 'roadmap', 'product', 'operations',
                                               'marketing', 'sales', 'finance', 'kpis', 'risks', 'sops', 'reporting', 'brand', 'governance')),
  body        text not null default '' check (length(body) <= 60000),
  audience    text not null default 'unit' check (audience in ('unit', 'lead', 'founder')),
  updated_by  text references public.os_people (id),
  updated_at  timestamptz not null default now(),
  primary key (unit_key, section)
);
alter table public.os_unit_pages enable row level security;
revoke all on public.os_unit_pages from anon, authenticated;
grant select, insert, update on public.os_unit_pages to authenticated;
grant all on public.os_unit_pages to service_role;
drop policy if exists os_unit_pages_read on public.os_unit_pages;
create policy os_unit_pages_read on public.os_unit_pages for select to authenticated
  using ((select public.os_current_person()) is not null and public.os_unit_ok(unit_key)
         and (audience = 'unit' or (audience = 'lead' and public.os_unit_lead(unit_key)) or (select public.os_is_founder())));
drop policy if exists os_unit_pages_write on public.os_unit_pages;
create policy os_unit_pages_write on public.os_unit_pages for all to authenticated
  using (public.os_unit_lead(unit_key) and (audience <> 'founder' or (select public.os_is_founder())))
  with check (public.os_unit_lead(unit_key) and (audience <> 'founder' or (select public.os_is_founder())));
drop trigger if exists os_unit_pages_audit on public.os_unit_pages;
create trigger os_unit_pages_audit after insert or update or delete on public.os_unit_pages
  for each row execute function public.os_audit_row();
