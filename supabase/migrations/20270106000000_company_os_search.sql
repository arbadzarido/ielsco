-- Company OS universal search.
--
-- One index row per searchable record (tasks, assignments, reports, projects, objectives, milestones, documents, people,
-- candidates, period reports, reviews, events, meetings, partnerships, requests, KPIs, divisions, campaigns, content,
-- agreements, letters and feedback items). Triggers keep it current; a full rebuild runs nightly and on demand.
--
-- Permissions: nobody reads the index directly. public.os_search() (security invoker) asks a private matcher for
-- ranked candidates, then keeps only rows the caller can already read in the source table under that table's own RLS
-- (public.os_search_visible). The index can never show more than the record itself would.
--
-- Matching is deterministic: weighted full-text (title/ID > names/project/division > description > document text),
-- exact ID and title matches, prefix matches and trigram similarity for typos. No AI call is involved.

-- ── Extensions (pg_trgm for fuzzy matching, unaccent for accent-insensitive matching) ──────────────────────────────────
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
do $$ begin create extension if not exists unaccent with schema extensions;
exception when others then raise notice 'unaccent unavailable: %', sqlerrm; end $$;
-- Everything below names extensions.* explicitly; if either was enabled earlier in another schema, move it there
-- (Supabase roles have extensions on their search_path, so unqualified uses elsewhere keep working).
do $$ declare e text; begin
  foreach e in array array['pg_trgm', 'unaccent'] loop
    if exists (select 1 from pg_extension where extname = e and extnamespace <> 'extensions'::regnamespace) then
      execute format('alter extension %I set schema extensions', e);
    end if;
  end loop;
end $$;

create schema if not exists os_private;
revoke all on schema os_private from public, anon;
grant usage on schema os_private to authenticated, service_role;

-- Lower-case, accent-free, single-spaced text. Immutable so it can feed indexes.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'unaccent' and extnamespace = 'extensions'::regnamespace) then
    execute $f$create or replace function os_private.search_norm(t text) returns text language sql immutable parallel safe
      set search_path = '' as $b$ select regexp_replace(lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, ''))), '\s+', ' ', 'g') $b$ $f$;
  else
    execute $f$create or replace function os_private.search_norm(t text) returns text language sql immutable parallel safe
      set search_path = '' as $b$ select regexp_replace(lower(coalesce(t, '')), '\s+', ' ', 'g') $b$ $f$;
  end if;
end $$;

-- Status families shared by every entity, so one filter works everywhere.
create or replace function os_private.search_state(s text) returns text language sql immutable set search_path = '' as $$
  select case
    when s is null then null
    when s ~* '^(done|completed|closed|achieved|partly achieved|missed|dropped|delivered|accepted|approved|held|signed|superseded|archived|hired|converted)' then 'closed'
    when s ~* '(cancel|declined|lost|withdrawn|rejected|not selected|void)' then 'closed'
    when s ~* '(block|on hold|info_needed)' then 'blocked'
    when s ~* '^(draft|proposed)' then 'draft'
    else 'open' end
$$;

-- ── The index ─────────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_search_index (
  entity_type     text not null,
  entity_id       text not null,
  title           text not null,
  subtitle        text,
  keywords        text,
  body            text,
  content         text,
  content_indexed boolean not null default false,
  company_code    text,
  division_id     text,
  project_id      text,
  owner_person_id text,
  people_ids      text[] not null default '{}',
  status          text,
  state           text,
  priority        text,
  due_date        date,
  when_at         timestamptz,
  file_type       text,
  url             text not null,
  updated_at      timestamptz,
  norm_title      text not null default '',
  norm_all        text not null default '',
  norm_key        text not null default '',
  tsv             tsvector,
  indexed_at      timestamptz not null default now(),
  primary key (entity_type, entity_id)
);
alter table public.os_search_index add column if not exists norm_key text not null default '';
alter table public.os_search_index enable row level security;
revoke all on public.os_search_index from public, anon, authenticated;
grant all on public.os_search_index to service_role;

create index if not exists os_search_index_tsv on public.os_search_index using gin (tsv);
create index if not exists os_search_index_type on public.os_search_index (entity_type);
create index if not exists os_search_index_division on public.os_search_index (division_id);
create index if not exists os_search_index_owner on public.os_search_index (owner_person_id);
create index if not exists os_search_index_project on public.os_search_index (project_id);
create index if not exists os_search_index_when on public.os_search_index (when_at);
create index if not exists os_search_index_due on public.os_search_index (due_date);
create index if not exists os_search_index_updated on public.os_search_index (updated_at desc nulls last);
create index if not exists os_search_index_id on public.os_search_index (lower(entity_id));
create index if not exists os_search_index_title_trgm on public.os_search_index using gin (norm_title extensions.gin_trgm_ops);
create index if not exists os_search_index_all_trgm on public.os_search_index using gin (norm_all extensions.gin_trgm_ops);
create index if not exists os_search_index_key_trgm on public.os_search_index using gin (norm_key extensions.gin_trgm_ops);

-- Extracted document text, written by the server-side indexer (service role). Never readable over the API: its text
-- reaches users only through the document's own index row, which is checked against os_documents RLS.
create table if not exists public.os_search_doc_text (
  document_id       text primary key references public.os_documents (id) on delete cascade,
  status            text not null default 'pending' check (status in ('pending', 'indexed', 'metadata_only', 'failed')),
  reason            text,
  text              text,
  chars             int,
  mime_type         text,
  drive_modified_at timestamptz,
  attempts          int not null default 0,
  extracted_at      timestamptz,
  updated_at        timestamptz not null default now()
);
alter table public.os_search_doc_text enable row level security;
revoke all on public.os_search_doc_text from public, anon, authenticated;
grant all on public.os_search_doc_text to service_role;

-- Founder-managed aliases ("GIF" = "Global Impact Fellowship"). Read by staff so the query parser can use them.
create table if not exists public.os_search_aliases (
  id          bigint generated always as identity primary key,
  term        text not null check (length(trim(term)) between 1 and 60),
  expands_to  text[] not null check (cardinality(expands_to) between 1 and 8),
  note        text,
  created_by  text,
  created_at  timestamptz not null default now(),
  unique (term)
);
alter table public.os_search_aliases enable row level security;
revoke all on public.os_search_aliases from public, anon, authenticated;
grant select on public.os_search_aliases to authenticated;
grant insert (term, expands_to, note), update (term, expands_to, note), delete on public.os_search_aliases to authenticated;
drop policy if exists os_search_aliases_read on public.os_search_aliases;
create policy os_search_aliases_read on public.os_search_aliases for select to authenticated using ((select public.os_is_staff()));
drop policy if exists os_search_aliases_write on public.os_search_aliases;
create policy os_search_aliases_write on public.os_search_aliases for all to authenticated
  using ((select public.os_is_founder())) with check ((select public.os_is_founder()));

insert into public.os_search_aliases (term, expands_to, note) values
  ('gif', array['global impact fellowship'], 'Programme name'),
  ('global impact fellowship', array['gif'], 'Programme name'),
  ('elco', array['elco ai'], 'Company name'),
  ('iels', array['ielsco'], 'Company name'),
  ('mou', array['memorandum of understanding'], 'Agreement type'),
  ('nda', array['non disclosure'], 'Agreement type'),
  ('kpi', array['key performance indicator'], 'Metric'),
  ('okr', array['objective', 'key result'], 'Planning'),
  ('bd', array['business development', 'partnership'], 'Business'),
  ('hr', array['people'], 'Division')
on conflict (term) do nothing;

-- Search analytics: normalised query (max 80 chars), counts and timing; no result titles. Kept 90 days. Founders only.
create table if not exists public.os_search_events (
  id            bigint generated always as identity primary key,
  person_id     text,
  query         text,
  types         text[],
  result_count  int,
  duration_ms   int,
  opened_type   text,
  opened_id     text,
  opened_rank   int,
  created_at    timestamptz not null default now()
);
create index if not exists os_search_events_created on public.os_search_events (created_at desc);
alter table public.os_search_events enable row level security;
revoke all on public.os_search_events from public, anon, authenticated;
drop policy if exists os_search_events_read on public.os_search_events;
create policy os_search_events_read on public.os_search_events for select to authenticated using ((select public.os_is_founder()));
grant select on public.os_search_events to authenticated;

-- ── Building one index row ────────────────────────────────────────────────────────────────────────────────────────────
create or replace function os_private.search_person_name(p text) returns text language sql stable security definer
  set search_path = '' as $$ select full_name from public.os_people where id = p $$;

create or replace function os_private.search_build(p_type text, p_id text) returns void language plpgsql security definer
  set search_path = '' as $$
declare
  r public.os_search_index%rowtype;
  found_row boolean := false;
  v_kind text;
begin
  if p_id is null then return; end if;
  r.entity_id := p_id;
  if p_type in ('task', 'assignment', 'report') then
    select coalesce(t.kind, 'task') into v_kind from public.os_tasks t where t.id = p_id;
    delete from public.os_search_index where entity_id = p_id and entity_type in ('task', 'assignment', 'report') and entity_type <> coalesce(v_kind, '');
    if v_kind is null then return; end if;
    select v_kind, t.title,
           concat_ws(' · ', d.name, p.name),
           concat_ws(' ', t.id, ow.full_name, ow.short_name, rv.full_name, p.id, p.name, d.name, d.code, t.department, t.priority, t.assignment_key, array_to_string(t.streams, ' ')),
           left(concat_ws(' ', t.description, t.definition_of_done, t.purpose, t.expected_outcome, t.blocker,
                (select string_agg(c.body, ' ' order by c.created_at desc) from (select body, created_at from public.os_comments
                   where entity_type = 'task' and entity_id = t.id and deleted_at is null order by created_at desc limit 40) c)), 12000),
           t.company_code, t.division_id, t.project_id, t.owner_person_id,
           array_remove(array[t.owner_person_id, t.reviewer_person_id] || coalesce((select array_agg(a.person_id) from public.os_task_assignees a where a.task_id = t.id), '{}'), null),
           t.status, t.priority, t.due_date, t.due_date::timestamptz, '/os/tasks/' || t.id, t.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_tasks t
      left join public.os_people ow on ow.id = t.owner_person_id
      left join public.os_people rv on rv.id = t.reviewer_person_id
      left join public.os_projects p on p.id = t.project_id
      left join public.os_divisions d on d.id = t.division_id
     where t.id = p_id;
    found_row := found;
  elsif p_type = 'project' then
    select 'project', x.name, concat_ws(' · ', d.name, x.project_type),
           concat_ws(' ', x.id, ow.full_name, d.name, d.code, x.portfolio_key, x.priority, array_to_string(x.streams, ' '),
                     (select string_agg(pp.full_name, ' ') from public.os_project_members m join public.os_people pp on pp.id = m.person_id where m.project_id = x.id)),
           left(concat_ws(' ', x.description, x.definition_of_done, x.success_metric, x.next_action), 12000),
           x.company_code, x.division_id, x.id, x.owner_person_id,
           array_remove(array[x.owner_person_id] || coalesce((select array_agg(m.person_id) from public.os_project_members m where m.project_id = x.id), '{}'), null),
           x.status, x.priority, x.due_date, x.due_date::timestamptz, '/os/projects/' || x.id, x.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_projects x
      left join public.os_people ow on ow.id = x.owner_person_id
      left join public.os_divisions d on d.id = x.division_id
     where x.id = p_id;
    found_row := found;
  elsif p_type = 'objective' then
    select 'objective', x.title, concat_ws(' · ', 'Objective', x.period, d.name),
           concat_ws(' ', x.id, ow.full_name, d.name, x.period,
                     (select string_agg(k.title, ' ') from public.os_key_results k where k.objective_id = x.id)),
           left(x.description, 8000), x.company_code, x.division_id, null, x.owner_person_id,
           array_remove(array[x.owner_person_id], null), x.status, null, null, x.updated_at, '/os/okrs', x.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_objectives x
      left join public.os_people ow on ow.id = x.owner_person_id
      left join public.os_divisions d on d.id = x.division_id
     where x.id = p_id;
    found_row := found;
  elsif p_type = 'milestone' then
    select 'milestone', x.title, concat_ws(' · ', 'Milestone', x.workstream_name, d.name),
           concat_ws(' ', x.id, coalesce(ow.full_name, x.owner_name), d.name, x.lead_division, x.workstream_code, x.workstream_name, p.name, x.priority),
           left(concat_ws(' ', x.deliverable, x.description, x.evidence, x.risk), 8000),
           x.company_code, x.lead_division_id, x.project_id, x.owner_person_id,
           array_remove(array[x.owner_person_id], null), x.status, x.priority, x.due_date, x.due_date::timestamptz, '/os/timeline/' || x.id, x.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_timeline_items x
      left join public.os_people ow on ow.id = x.owner_person_id
      left join public.os_divisions d on d.id = x.lead_division_id
      left join public.os_projects p on p.id = x.project_id
     where x.id = p_id;
    found_row := found;
  elsif p_type = 'document' then
    select 'document', x.title,
           concat_ws(' · ', x.doc_type, x.reference_number, d.name),
           concat_ws(' ', x.id, x.reference_number, x.doc_type, x.category, ow.full_name, d.name, x.version,
                     case x.doc_type when 'SOP' then 'sop guide procedure' when 'TPL' then 'template' when 'RPT' then 'report'
                       when 'PRP' then 'proposal' when 'CTR' then 'contract' when 'MIN' then 'minutes' when 'MOM' then 'minutes meeting'
                       when 'POL' then 'policy' when 'PLN' then 'plan' when 'LET' then 'letter' when 'FIN' then 'finance' when 'GOV' then 'governance' else null end,
                     (select string_agg(coalesce(pp.name, l.entity_id), ' ') from public.os_document_links l
                        left join public.os_projects pp on l.entity_type = 'project' and pp.id = l.entity_id where l.document_id = x.id)),
           left(x.notes, 8000),
           (select left(t.text, 200000) from public.os_search_doc_text t where t.document_id = x.id and t.status = 'indexed'),
           x.company_code, x.division_id,
           (select l.entity_id from public.os_document_links l where l.document_id = x.id and l.entity_type = 'project' limit 1),
           x.owner_person_id, array_remove(array[x.owner_person_id, x.approver_person_id], null),
           x.status, null, null, coalesce(x.drive_modified_at, x.updated_at),
           case
             when x.drive_mime_type = 'application/pdf' then 'pdf'
             when x.drive_mime_type = 'application/vnd.google-apps.document' then 'gdoc'
             when x.drive_mime_type = 'application/vnd.google-apps.spreadsheet' then 'gsheet'
             when x.drive_mime_type = 'application/vnd.google-apps.presentation' then 'gslides'
             when x.drive_mime_type like '%wordprocessingml%' or x.drive_mime_type = 'application/msword' then 'docx'
             when x.drive_mime_type like '%spreadsheetml%' or x.drive_mime_type = 'application/vnd.ms-excel' then 'xlsx'
             when x.drive_mime_type like '%presentationml%' or x.drive_mime_type = 'application/vnd.ms-powerpoint' then 'pptx'
             when x.drive_mime_type is null then null else 'other' end,
           '/os/documents/' || x.id, x.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.content, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.file_type, r.url, r.updated_at
      from public.os_documents x
      left join public.os_people ow on ow.id = x.owner_person_id
      left join public.os_divisions d on d.id = x.division_id
     where x.id = p_id;
    found_row := found;
    r.content_indexed := r.content is not null;
  elsif p_type = 'person' then
    select 'person', x.full_name,
           concat_ws(' · ', coalesce(pr.title, initcap(x.org_role)),
                     (select string_agg(d.name, ', ' order by d.name) from public.os_person_divisions pd join public.os_divisions d on d.id = pd.division_id where pd.person_id = x.id)),
           concat_ws(' ', x.id, x.short_name, x.google_account, x.org_role, case x.org_role when 'member' then 'associate team member' when 'manager' then 'division manager' else null end,
                     pr.title, pr.location, mg.full_name,
                     (select string_agg(concat_ws(' ', d.name, d.code), ' ') from public.os_person_divisions pd join public.os_divisions d on d.id = pd.division_id where pd.person_id = x.id)),
           left(pr.responsibilities, 4000), null,
           (select pd.division_id from public.os_person_divisions pd where pd.person_id = x.id order by pd.is_manager desc limit 1),
           null, x.id, array[x.id], x.status, null, null, x.updated_at, '/os/people/' || x.id, x.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_people x
      left join public.os_person_profiles pr on pr.person_id = x.id
      left join public.os_people mg on mg.id = pr.manager_person_id
     where x.id = p_id;
    found_row := found;
  elsif p_type = 'candidate' then
    select 'candidate', a.full_name, concat_ws(' · ', 'Candidate', c.assigned_role, d.name),
           concat_ws(' ', a.email, a.university, a.domicile_country, a.domicile_city, a.division, c.assigned_role, d.name, c.stage, c.interview_status,
                     c.interview_format, case when c.video_submitted_at is not null then 'video submitted' end, 'applicant candidate'),
           null, null, c.assigned_division_id, null, c.reviewer_person_id, array_remove(array[c.reviewer_person_id], null),
           c.stage, null, null, c.updated_at, '/os/recruitment/' || c.application_id, c.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_recruitment_candidates c
      join public.career_applications a on a.id = c.application_id
      left join public.os_divisions d on d.id = c.assigned_division_id
     where c.application_id::text = p_id;
    found_row := found;
  elsif p_type = 'period_report' then
    select 'period_report', concat_ws(' · ', 'Period report', pp.full_name, x.period_key),
           concat_ws(' · ', x.period_key, x.status),
           concat_ws(' ', pp.full_name, x.period_key, 'weekly monthly report'),
           left(concat_ws(' ', x.accomplishments, x.outstanding, x.next_priorities), 6000), null, null, null, x.person_id,
           array[x.person_id], x.status, null, null, x.period_end::timestamptz, '/os/assignments?tab=reports&p=' || x.period_key, x.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_period_reports x join public.os_people pp on pp.id = x.person_id
     where x.id::text = p_id;
    found_row := found;
  elsif p_type = 'review' then
    select 'review', concat_ws(' · ', 'Review', pp.full_name, cy.name), concat_ws(' · ', cy.name, x.status),
           concat_ws(' ', x.id, pp.full_name, rv.full_name, cy.name, 'performance review'),
           null, cy.company_code, null, null, x.person_id, array_remove(array[x.person_id, x.reviewer_person_id], null),
           x.status, null, cy.manager_due, x.updated_at, '/os/reviews/' || x.id, x.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_reviews x
      join public.os_people pp on pp.id = x.person_id
      left join public.os_people rv on rv.id = x.reviewer_person_id
      left join public.os_review_cycles cy on cy.id = x.cycle_id
     where x.id = p_id;
    found_row := found;
  elsif p_type = 'event' then
    select 'event', x.title, concat_ws(' · ', initcap(replace(x.category, '_', ' ')), to_char(x.starts_at at time zone coalesce(x.timezone, 'Asia/Jakarta'), 'DD Mon YYYY HH24:MI'), x.location),
           concat_ws(' ', x.id, x.category, x.location, p.name, d.name, 'meeting event calendar',
                     (select string_agg(pp.full_name, ' ') from public.os_event_attendees ea join public.os_people pp on pp.id = ea.person_id where ea.event_id = x.id)),
           left(x.description, 6000), x.company_code, x.division_id, x.project_id, x.created_by,
           coalesce((select array_agg(ea.person_id) from public.os_event_attendees ea where ea.event_id = x.id), '{}'),
           x.status, null, (x.starts_at at time zone 'Asia/Jakarta')::date, x.starts_at,
           '/os/calendar?event=' || x.id || '&d=' || to_char(x.starts_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD'), x.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_events x
      left join public.os_projects p on p.id = x.project_id
      left join public.os_divisions d on d.id = x.division_id
     where x.id = p_id;
    found_row := found;
    r.due_date := null; -- events are dated by when_at, not by a deadline
  elsif p_type = 'meeting' then
    select 'meeting', x.title, concat_ws(' · ', 'Meeting', initcap(replace(x.meeting_type, '_', ' ')), to_char(x.held_on, 'DD Mon YYYY')),
           concat_ws(' ', x.id, x.meeting_type, fa.full_name, d.name, p.name, 'meeting minutes'),
           left(concat_ws(' ', x.agenda, x.objectives, x.decisions, x.notes), 12000), x.company_code, x.division_id, x.project_id,
           x.facilitator_person_id, array_remove(array[x.facilitator_person_id, x.reviewer_person_id], null),
           x.status, null, null, x.held_on::timestamptz, '/os/meetings/' || x.id, x.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_meetings x
      left join public.os_people fa on fa.id = x.facilitator_person_id
      left join public.os_divisions d on d.id = x.division_id
      left join public.os_projects p on p.id = x.project_id
     where x.id = p_id;
    found_row := found;
  elsif p_type = 'partnership' then
    select 'partnership', x.organisation, concat_ws(' · ', 'Partnership', initcap(replace(coalesce(x.partner_category, x.opportunity_type), '_', ' ')), x.country, x.lifecycle_stage),
           concat_ws(' ', x.id, x.contact_name, x.contact_role, x.country, x.partner_category, x.opportunity_type, x.channel, ow.full_name, d.name, p.name,
                     array_to_string(x.streams, ' '), 'partner partnership strategic partner'),
           left(concat_ws(' ', x.collaboration_concept, x.next_action, x.we_offer, x.we_need, x.rationale, x.notes), 8000),
           x.company_code, x.division_id, x.related_project_id, x.owner_person_id, array_remove(array[x.owner_person_id], null),
           coalesce(x.lifecycle_stage, x.stage), null, x.follow_up_date, coalesce(x.follow_up_date::timestamptz, x.updated_at),
           '/os/partnerships?open=' || x.id, x.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_partnerships x
      left join public.os_people ow on ow.id = x.owner_person_id
      left join public.os_divisions d on d.id = x.division_id
      left join public.os_projects p on p.id = x.related_project_id
     where x.id = p_id;
    found_row := found;
  elsif p_type = 'request' then
    select 'request', x.title, concat_ws(' · ', 'Request', fd.name || ' → ' || td.name),
           concat_ws(' ', x.id, x.type_code, rq.full_name, ow.full_name, fd.name, td.name, x.priority),
           left(x.brief, 8000), x.company_code, x.to_division_id, null, x.owner_person_id,
           array_remove(array[x.owner_person_id, x.requester_person_id], null), x.status, x.priority, x.due_date, x.due_date::timestamptz,
           '/os/requests/' || x.id, x.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_requests x
      left join public.os_people rq on rq.id = x.requester_person_id
      left join public.os_people ow on ow.id = x.owner_person_id
      left join public.os_divisions fd on fd.id = x.from_division_id
      left join public.os_divisions td on td.id = x.to_division_id
     where x.id = p_id;
    found_row := found;
  elsif p_type = 'kpi' then
    select 'kpi', x.name, concat_ws(' · ', 'KPI', d.name, x.reporting_period),
           concat_ws(' ', x.id, x.function, x.level, x.unit, d.name, coalesce(ow.full_name, x.owner_text), 'kpi metric indicator'),
           left(concat_ws(' ', x.business_purpose, x.definition, x.formula, x.notes), 6000), x.company_code, x.division_id, null,
           x.owner_person_id, array_remove(array[x.owner_person_id], null), x.data_status, null, null, x.updated_at, '/os/kpis/' || x.id, x.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_kpis x
      left join public.os_people ow on ow.id = x.owner_person_id
      left join public.os_divisions d on d.id = x.division_id
     where x.id = p_id;
    found_row := found;
  elsif p_type = 'division' then
    select 'division', x.name, concat_ws(' · ', 'Division', initcap(x.department)),
           concat_ws(' ', x.id, x.code, x.department, ow.full_name, 'division department team workspace',
                     (select string_agg(s.name, ' ') from public.os_subdivisions s where s.division_id = x.id and s.active)),
           left(x.purpose, 4000), null, x.id, null, x.owner_person_id, array_remove(array[x.owner_person_id], null),
           case when x.active then 'Active' else 'Inactive' end, null, null, null, '/os/d/' || lower(x.code), null
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_divisions x left join public.os_people ow on ow.id = x.owner_person_id
     where x.id = p_id;
    found_row := found;
  elsif p_type = 'campaign' then
    select 'campaign', x.name, concat_ws(' · ', 'Campaign', d.name),
           concat_ws(' ', x.id, ow.full_name, d.name, p.name, 'campaign marketing'),
           left(concat_ws(' ', x.objective, x.description), 6000), x.company_code, x.division_id, x.project_id, x.owner_person_id,
           array_remove(array[x.owner_person_id], null), x.status, null, x.end_date, coalesce(x.start_date::timestamptz, x.updated_at),
           '/os/campaigns/' || x.id, x.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_campaigns x
      left join public.os_people ow on ow.id = x.owner_person_id
      left join public.os_divisions d on d.id = x.division_id
      left join public.os_projects p on p.id = x.project_id
     where x.id = p_id;
    found_row := found;
  elsif p_type = 'content' then
    select 'content', x.title, concat_ws(' · ', 'Content', x.channel, x.format, x.workflow_stage),
           concat_ws(' ', x.id, x.campaign, x.channel, x.format, x.content_type, x.pillar, ow.full_name, cr.full_name, d.name, 'content post'),
           left(concat_ws(' ', x.objective, x.key_message, x.hook, x.brief, x.caption), 8000), x.company_code, x.division_id,
           x.related_project_id, x.owner_person_id,
           array_remove(array[x.owner_person_id, x.creator_person_id, x.reviewer_person_id, x.creative_person_id, x.growth_person_id], null),
           coalesce(x.workflow_stage, x.status), null, coalesce(x.production_deadline, x.planned_publish_date),
           coalesce(x.publish_at, x.planned_publish_date::timestamptz, x.updated_at), '/os/content/' || x.id, x.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_campaign_items x
      left join public.os_people ow on ow.id = x.owner_person_id
      left join public.os_people cr on cr.id = x.creator_person_id
      left join public.os_divisions d on d.id = x.division_id
     where x.id = p_id;
    found_row := found;
  elsif p_type = 'agreement' then
    select 'agreement', x.title, concat_ws(' · ', upper(x.kind), x.counterparty, x.number),
           concat_ws(' ', x.id, x.number, x.kind, x.counterparty, ow.full_name, case x.kind when 'mou' then 'memorandum of understanding' when 'nda' then 'non disclosure' else null end, 'agreement contract'),
           left(x.notes, 4000), x.company_code, x.division_id, null, x.owner_person_id, array_remove(array[x.owner_person_id], null),
           x.status, null, x.end_date, x.updated_at, '/os/legal/' || x.id, x.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_agreements x left join public.os_people ow on ow.id = x.owner_person_id
     where x.id = p_id;
    found_row := found;
  elsif p_type = 'letter' then
    select 'letter', x.subject, concat_ws(' · ', 'Letter', initcap(x.direction), x.counterparty, x.number),
           concat_ws(' ', x.id, x.number, x.direction, x.counterparty, 'letter'),
           left(x.notes, 4000), x.company_code, x.division_id, null, null, '{}'::text[],
           x.status, null, null, coalesce(x.letter_date::timestamptz, x.updated_at), '/os/legal/' || x.id, x.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_letters x
     where x.id = p_id;
    found_row := found;
  elsif p_type = 'improvement' then
    select 'improvement', concat_ws(' — ', upper(x.item_key), left(coalesce(x.problem, x.original_feedback), 140)),
           concat_ws(' · ', 'Manager feedback', d.name, replace(x.decision, '_', ' ')),
           concat_ws(' ', x.id, x.item_key, d.name, au.full_name, x.decision, x.where_in_os, 'manager feedback improvement suggestion'),
           left(concat_ws(' ', x.original_feedback, x.problem, x.proposed_solution, x.benefit, x.decision_note), 8000),
           null, x.division_id, null, x.author_person_id, array_remove(array[x.author_person_id], null),
           x.status, x.priority, null, x.updated_at, '/os/improvements?q=' || x.item_key, x.updated_at
      into r.entity_type, r.title, r.subtitle, r.keywords, r.body, r.company_code, r.division_id, r.project_id, r.owner_person_id,
           r.people_ids, r.status, r.priority, r.due_date, r.when_at, r.url, r.updated_at
      from public.os_improvement_items x
      left join public.os_divisions d on d.id = x.division_id
      left join public.os_people au on au.id = x.author_person_id
     where x.id = p_id;
    found_row := found;
  else
    return;
  end if;

  if not found_row then
    delete from public.os_search_index where entity_type = p_type and entity_id = p_id;
    return;
  end if;

  r.title := left(coalesce(nullif(trim(r.title), ''), r.entity_id), 300);
  r.state := os_private.search_state(r.status);
  r.people_ids := coalesce(r.people_ids, '{}');
  r.content_indexed := coalesce(r.content_indexed, false);
  r.norm_title := os_private.search_norm(r.title);
  r.norm_all := left(os_private.search_norm(concat_ws(' ', r.title, r.entity_id, r.keywords, r.subtitle, r.body)), 20000);
  r.norm_key := left(os_private.search_norm(concat_ws(' ', r.title, r.entity_id, r.keywords)), 600);
  r.tsv := setweight(to_tsvector('simple', os_private.search_norm(concat_ws(' ', r.title, r.entity_id))), 'A')
        || setweight(to_tsvector('simple', os_private.search_norm(r.keywords)), 'B')
        || setweight(to_tsvector('simple', os_private.search_norm(concat_ws(' ', r.subtitle, r.body))), 'C')
        || setweight(to_tsvector('simple', os_private.search_norm(r.content)), 'D');
  r.indexed_at := now();

  insert into public.os_search_index select r.*
  on conflict (entity_type, entity_id) do update set
    title = excluded.title, subtitle = excluded.subtitle, keywords = excluded.keywords, body = excluded.body,
    content = excluded.content, content_indexed = excluded.content_indexed, company_code = excluded.company_code,
    division_id = excluded.division_id, project_id = excluded.project_id, owner_person_id = excluded.owner_person_id,
    people_ids = excluded.people_ids, status = excluded.status, state = excluded.state, priority = excluded.priority,
    due_date = excluded.due_date, when_at = excluded.when_at, file_type = excluded.file_type, url = excluded.url,
    updated_at = excluded.updated_at, norm_title = excluded.norm_title, norm_all = excluded.norm_all, norm_key = excluded.norm_key, tsv = excluded.tsv,
    indexed_at = excluded.indexed_at;
end $$;

-- ── Keeping the index current ─────────────────────────────────────────────────────────────────────────────────────────
-- Generic row trigger: tg_argv[0] = entity type, tg_argv[1] = id column. Indexing never blocks the write itself.
create or replace function os_private.search_on_change() returns trigger language plpgsql security definer
  set search_path = '' as $$
declare v_old text; v_new text;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old) ->> tg_argv[1]; end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new) ->> tg_argv[1]; end if;
  begin
    if v_old is not null and v_old is distinct from v_new then perform os_private.search_build(tg_argv[0], v_old); end if;
    if v_new is not null then perform os_private.search_build(tg_argv[0], v_new); end if;
  exception when others then raise warning 'search index (% %): %', tg_argv[0], coalesce(v_new, v_old), sqlerrm;
  end;
  return null;
end $$;

-- Comments are indexed with their task.
create or replace function os_private.search_on_comment() returns trigger language plpgsql security definer
  set search_path = '' as $$
declare v_type text; v_id text;
begin
  if tg_op = 'DELETE' then v_type := old.entity_type; v_id := old.entity_id; else v_type := new.entity_type; v_id := new.entity_id; end if;
  if v_type = 'task' then
    begin perform os_private.search_build('task', v_id);
    exception when others then raise warning 'search index (comment): %', sqlerrm; end;
  end if;
  return null;
end $$;

-- Renaming a person or project refreshes the work that shows their name.
create or replace function os_private.search_on_rename() returns trigger language plpgsql security definer
  set search_path = '' as $$
declare v text;
begin
  begin
    if tg_table_name = 'os_people' then
      for v in select id from public.os_tasks where owner_person_id = new.id or reviewer_person_id = new.id loop perform os_private.search_build('task', v); end loop;
      for v in select id from public.os_projects where owner_person_id = new.id loop perform os_private.search_build('project', v); end loop;
    elsif tg_table_name = 'os_projects' then
      for v in select id from public.os_tasks where project_id = new.id loop perform os_private.search_build('task', v); end loop;
    end if;
  exception when others then raise warning 'search index (rename): %', sqlerrm; end;
  return null;
end $$;

do $$
declare t record;
begin
  for t in select * from (values
    ('os_tasks', 'task', 'id'), ('os_task_assignees', 'task', 'task_id'),
    ('os_projects', 'project', 'id'), ('os_project_members', 'project', 'project_id'),
    ('os_objectives', 'objective', 'id'), ('os_key_results', 'objective', 'objective_id'),
    ('os_timeline_items', 'milestone', 'id'),
    ('os_documents', 'document', 'id'), ('os_document_links', 'document', 'document_id'), ('os_search_doc_text', 'document', 'document_id'),
    ('os_people', 'person', 'id'), ('os_person_profiles', 'person', 'person_id'), ('os_person_divisions', 'person', 'person_id'),
    ('os_recruitment_candidates', 'candidate', 'application_id'), ('career_applications', 'candidate', 'id'),
    ('os_period_reports', 'period_report', 'id'), ('os_reviews', 'review', 'id'),
    ('os_events', 'event', 'id'), ('os_event_attendees', 'event', 'event_id'),
    ('os_meetings', 'meeting', 'id'), ('os_partnerships', 'partnership', 'id'), ('os_requests', 'request', 'id'),
    ('os_kpis', 'kpi', 'id'), ('os_divisions', 'division', 'id'), ('os_subdivisions', 'division', 'division_id'),
    ('os_campaigns', 'campaign', 'id'), ('os_campaign_items', 'content', 'id'),
    ('os_agreements', 'agreement', 'id'), ('os_letters', 'letter', 'id'), ('os_improvement_items', 'improvement', 'id')
  ) as v(tbl, typ, col) loop
    if to_regclass('public.' || t.tbl) is not null then
      execute format('drop trigger if exists os_search_sync on public.%I', t.tbl);
      execute format('create trigger os_search_sync after insert or update or delete on public.%I for each row execute function os_private.search_on_change(%L, %L)', t.tbl, t.typ, t.col);
    end if;
  end loop;
end $$;
drop trigger if exists os_search_sync on public.os_comments;
create trigger os_search_sync after insert or update or delete on public.os_comments for each row execute function os_private.search_on_comment();
drop trigger if exists os_search_rename on public.os_people;
create trigger os_search_rename after update of full_name on public.os_people for each row
  when (new.full_name is distinct from old.full_name) execute function os_private.search_on_rename();
drop trigger if exists os_search_rename on public.os_projects;
create trigger os_search_rename after update of name on public.os_projects for each row
  when (new.name is distinct from old.name) execute function os_private.search_on_rename();

-- Full rebuild: re-reads every record. Nightly via cron, or a founder's button.
create or replace function os_private.search_reindex_all() returns int language plpgsql security definer
  set search_path = '' as $$
declare v record; n int := 0;
begin
  delete from public.os_search_index;
  for v in
    select 'task' t, id from public.os_tasks
    union all select 'project', id from public.os_projects
    union all select 'objective', id from public.os_objectives
    union all select 'milestone', id from public.os_timeline_items
    union all select 'document', id from public.os_documents
    union all select 'person', id from public.os_people
    union all select 'candidate', application_id::text from public.os_recruitment_candidates
    union all select 'period_report', id::text from public.os_period_reports
    union all select 'review', id from public.os_reviews
    union all select 'event', id from public.os_events
    union all select 'meeting', id from public.os_meetings
    union all select 'partnership', id from public.os_partnerships
    union all select 'request', id from public.os_requests
    union all select 'kpi', id from public.os_kpis
    union all select 'division', id from public.os_divisions
    union all select 'campaign', id from public.os_campaigns
    union all select 'content', id from public.os_campaign_items
    union all select 'agreement', id from public.os_agreements
    union all select 'letter', id from public.os_letters
    union all select 'improvement', id from public.os_improvement_items
  loop
    begin perform os_private.search_build(v.t, v.id); n := n + 1;
    exception when others then raise warning 'search reindex (% %): %', v.t, v.id, sqlerrm; end;
  end loop;
  return n;
end $$;

create or replace function public.os_search_reindex() returns int language plpgsql security definer
  set search_path = '' as $$
begin
  if not (public.os_caller_is_privileged() or public.os_is_founder()) then
    raise exception 'Only founders can rebuild the search index' using errcode = '42501';
  end if;
  return os_private.search_reindex_all();
end $$;

-- ── Visibility: the caller's own RLS on the source table decides ──────────────────────────────────────────────────────
-- Security INVOKER on purpose: every exists() below runs as the signed-in user, under that table's policies.
create or replace function public.os_search_visible(p_type text, p_id text) returns boolean language plpgsql stable
  set search_path = '' as $$
-- plpgsql (not SQL) so each branch's plan is cached per session instead of re-planned on every call.
begin
  if p_type = 'task' then return exists (select 1 from public.os_tasks x where x.id = p_id);
  elsif p_type = 'assignment' then return exists (select 1 from public.os_tasks x where x.id = p_id);
  elsif p_type = 'report' then return exists (select 1 from public.os_tasks x where x.id = p_id);
  elsif p_type = 'project' then return exists (select 1 from public.os_projects x where x.id = p_id);
  elsif p_type = 'objective' then return exists (select 1 from public.os_objectives x where x.id = p_id);
  elsif p_type = 'milestone' then return exists (select 1 from public.os_timeline_items x where x.id = p_id);
  elsif p_type = 'document' then return exists (select 1 from public.os_documents x where x.id = p_id);
  elsif p_type = 'person' then return exists (select 1 from public.os_people x where x.id = p_id);
  elsif p_type = 'candidate' then return exists (select 1 from public.os_recruitment_candidates x where x.application_id::text = p_id);
  elsif p_type = 'period_report' then return exists (select 1 from public.os_period_reports x where x.id::text = p_id);
  elsif p_type = 'review' then return exists (select 1 from public.os_reviews x where x.id = p_id);
  elsif p_type = 'event' then return exists (select 1 from public.os_events x where x.id = p_id);
  elsif p_type = 'meeting' then return exists (select 1 from public.os_meetings x where x.id = p_id);
  elsif p_type = 'partnership' then return exists (select 1 from public.os_partnerships x where x.id = p_id);
  elsif p_type = 'request' then return exists (select 1 from public.os_requests x where x.id = p_id);
  elsif p_type = 'kpi' then return exists (select 1 from public.os_kpis x where x.id = p_id);
  elsif p_type = 'division' then return exists (select 1 from public.os_divisions x where x.id = p_id);
  elsif p_type = 'campaign' then return exists (select 1 from public.os_campaigns x where x.id = p_id);
  elsif p_type = 'content' then return exists (select 1 from public.os_campaign_items x where x.id = p_id);
  elsif p_type = 'agreement' then return exists (select 1 from public.os_agreements x where x.id = p_id);
  elsif p_type = 'letter' then return exists (select 1 from public.os_letters x where x.id = p_id);
  elsif p_type = 'improvement' then return exists (select 1 from public.os_improvement_items x where x.id = p_id);
  end if;
  return false;
end $$;

-- ── Matching and ranking (private; only reachable through public.os_search) ───────────────────────────────────────────
do $$ begin if to_regtype('os_private.search_hit') is null then
create type os_private.search_hit as (entity_type text, entity_id text, score real, title text, subtitle text, url text,
  company_code text, division_id text, project_id text, owner_person_id text, status text, state text, priority text,
  due_date date, when_at timestamptz, file_type text, updated_at timestamptz, content_indexed boolean);
end if; end $$;

-- LIKE patterns: what people type is matched literally (%, _ and \ are not wildcards).
create or replace function os_private.search_like_escape(p text) returns text language sql immutable parallel safe
  set search_path = '' as $$ select replace(replace(replace(coalesce(p, ''), '\', '\\'), '%', '\%'), '_', '\_') $$;

create or replace function os_private.search_candidates(
  p_q text, p_tsq text, p_types text[], p_company text, p_division text, p_project text, p_owner text, p_state text,
  p_from timestamptz, p_to timestamptz, p_file_types text[], p_overdue boolean, p_sort text, p_limit int)
returns setof os_private.search_hit
-- Trigram and full-text checks are costly per row in a way the planner does not model, so it would rather scan the
-- table; with seq scans discouraged it combines the indexes instead (15 ms instead of 400 ms on 20,000 rows).
language plpgsql stable security definer set search_path = '' set enable_seqscan = off as $$
declare
  nq text := left(os_private.search_norm(trim(coalesce(p_q, ''))), 200);
  tq tsquery;
  tq_any tsquery;
  fuzzy boolean;
  precise int := 0;
  match text[] := '{}';
  filt text := '';
  score text;
  ord text;
  sql text;
begin
  if coalesce(current_setting('os.search.ctx', true), '') <> '1' then
    raise exception 'search candidates are only available through os_search' using errcode = '42501';
  end if;
  if coalesce(p_tsq, '') <> '' then
    begin tq := to_tsquery('simple', p_tsq); exception when others then tq := plainto_tsquery('simple', nq); end;
  elsif nq <> '' then tq := plainto_tsquery('simple', nq);
  end if;
  if tq is not null and numnode(tq) = 0 then tq := null; end if;

  -- Filters: only the ones in use, so the planner can pick the right index. Values are passed as parameters ($n).
  if p_types is not null then filt := filt || ' and i.entity_type = any ($3)'; end if;
  if p_company is not null then filt := filt || ' and i.company_code = $4'; end if;
  if p_division is not null then filt := filt || ' and i.division_id = $5'; end if;
  if p_project is not null then filt := filt || ' and (i.project_id = $6 or (i.entity_type = ''project'' and i.entity_id = $6))'; end if;
  if p_owner is not null then filt := filt || ' and (i.owner_person_id = $7 or $7 = any (i.people_ids))'; end if;
  if p_state is not null then filt := filt || ' and i.state = $8'; end if;
  if p_from is not null then filt := filt || ' and i.when_at >= $9'; end if;
  if p_to is not null then filt := filt || ' and i.when_at < $10'; end if;
  if p_file_types is not null then filt := filt || ' and i.file_type = any ($11)'; end if;
  if coalesce(p_overdue, false) then filt := filt || ' and i.due_date < current_date and i.state in (''open'', ''blocked'')'; end if;

  -- Ways a record can match. Each one is served by its own index; together they become one bitmap OR.
  if nq ~ '^[a-z]{2,5}-[0-9]{2,}$' then
    -- A query shaped like a record ID ("tsk-0108") finds that record, not records that mention the number.
    match := match || 'lower(i.entity_id) = $1'::text;
    score := '100::real';
  elsif nq <> '' then
    match := match || 'lower(i.entity_id) = $1'::text;
    if tq is not null then match := match || 'i.tsv @@ $2'::text; end if;
    if length(nq) >= 3 then match := match || 'i.norm_all like ''%'' || $12 || ''%'''::text; end if;
    -- Fallbacks, only when exact, prefix and full-text matching find little (and never for IDs):
    --   several words → records with any of the words, best overlap first;
    --   one word (or still little) → similar spelling (trigrams), for typos.
    fuzzy := length(nq) >= 4 and nq !~ '^[a-z]{2,5}-[0-9]{2,}$';
    if fuzzy then
      execute 'select count(*) from (select 1 from public.os_search_index i where (' || array_to_string(match, ' or ') || ')' || filt || ' limit 5) z'
        into precise using nq, tq, p_types, p_company, p_division, p_project, p_owner, p_state, p_from, p_to, p_file_types, os_private.search_like_escape(nq);
      fuzzy := precise < 5;
    end if;
    if fuzzy and tq is not null and strpos(nq, ' ') > 0 then
      begin tq_any := to_tsquery('simple', replace(replace(tq::text, ' & ', ' | '), ' <-> ', ' | ')); exception when others then tq_any := null; end;
      if tq_any is not null then
        match := match || 'i.tsv @@ $13'::text;
        execute 'select count(*) from (select 1 from public.os_search_index i where (' || array_to_string(match, ' or ') || ')' || filt || ' limit 5) z'
          into precise using nq, tq, p_types, p_company, p_division, p_project, p_owner, p_state, p_from, p_to, p_file_types, os_private.search_like_escape(nq), tq_any;
        fuzzy := precise < 5;
      end if;
    end if;
    if fuzzy then
      match := match || 'i.norm_title operator(extensions.%) $1'::text || '$1 operator(extensions.<%) i.norm_key'::text;
    end if;
    score := '(case when lower(i.entity_id) = $1 then 100 else 0 end)
      + (case when i.norm_title = $1 then 80 when i.norm_title like $12 || ''%'' then 45 when strpos(i.norm_title, $1) > 0 then 30 else 0 end)'
      || case when tq is not null then ' + ts_rank(''{0.15, 0.35, 0.7, 1.0}'', i.tsv, $2) * 40' else '' end
      || case when tq_any is not null then ' + ts_rank(''{0.15, 0.35, 0.7, 1.0}'', i.tsv, $13) * 25' else '' end
      || case when fuzzy then ' + extensions.similarity(i.norm_title, $1) * 20 + extensions.word_similarity($1, i.norm_key) * 10' else '' end
      || ' + (case i.state when ''open'' then 2 when ''blocked'' then 2 else 0 end)
      + 3 * exp(-greatest(0, extract(epoch from now() - coalesce(i.updated_at, i.indexed_at))) / 86400.0 / 90.0)';
  else
    -- Browsing with filters only: newest first (served by the updated_at index), open work slightly ahead.
    score := '(case i.state when ''open'' then 2 when ''blocked'' then 2 else 0 end)::real';
  end if;

  ord := case p_sort
    when 'recent' then 'i.updated_at desc nulls last'
    when 'alpha' then 'i.norm_title asc, i.entity_id'
    when 'deadline' then 'coalesce(i.due_date, i.when_at::date) asc nulls last, 3 desc'
    else case when nq = '' then 'i.updated_at desc nulls last' else '3 desc, i.updated_at desc nulls last' end
  end;

  sql := 'select i.entity_type, i.entity_id, (' || score || ')::real, i.title, i.subtitle, i.url, i.company_code, i.division_id,
      i.project_id, i.owner_person_id, i.status, i.state, i.priority, i.due_date, i.when_at, i.file_type, i.updated_at, i.content_indexed
    from public.os_search_index i
    where ' || case when cardinality(match) = 0 then 'true' else '(' || array_to_string(match, ' or ') || ')' end || filt || '
    order by ' || ord || '
    limit ' || greatest(1, least(coalesce(p_limit, 300), 500));
  return query execute sql using nq, tq, p_types, p_company, p_division, p_project, p_owner, p_state, p_from, p_to, p_file_types,
    os_private.search_like_escape(nq), tq_any;
end $$;

-- A short excerpt around the match, cut from stored text by ts_headline (never invented). «» mark the matched words.
create or replace function os_private.search_snippet(p_type text, p_id text, p_q text, p_tsq text)
returns table (snippet text, matched text)
language plpgsql stable security definer set search_path = '' as $$
declare
  i public.os_search_index%rowtype;
  nq text := os_private.search_norm(trim(coalesce(p_q, '')));
  tq tsquery;
  opts text := 'StartSel=«, StopSel=», MaxWords=26, MinWords=10, MaxFragments=1, ShortWord=2';
begin
  if coalesce(current_setting('os.search.ctx', true), '') <> '1' then
    raise exception 'search snippets are only available through os_search' using errcode = '42501';
  end if;
  if nq = '' then return; end if;
  select * into i from public.os_search_index x where x.entity_type = p_type and x.entity_id = p_id;
  if not found then return; end if;
  begin tq := case when coalesce(p_tsq, '') <> '' then to_tsquery('simple', p_tsq) else plainto_tsquery('simple', nq) end;
  exception when others then tq := plainto_tsquery('simple', nq); end;
  if tq is not null and numnode(tq) = 0 then tq := null; end if;

  if lower(i.entity_id) = nq then snippet := null; matched := 'id'; return next; return; end if;
  if strpos(i.norm_title, nq) > 0 or (tq is not null and to_tsvector('simple', i.norm_title) @@ tq) then
    matched := 'title'; snippet := null; return next; return;
  end if;
  if tq is not null and i.keywords is not null and to_tsvector('simple', os_private.search_norm(i.keywords)) @@ tq then
    matched := 'details'; snippet := null; return next; return;
  end if;
  if tq is not null and i.body is not null and to_tsvector('simple', os_private.search_norm(i.body)) @@ tq then
    matched := 'description'; snippet := ts_headline('simple', i.body, tq, opts); return next; return;
  end if;
  if tq is not null and i.content is not null and to_tsvector('simple', os_private.search_norm(i.content)) @@ tq then
    matched := 'document text'; snippet := ts_headline('simple', i.content, tq, opts); return next; return;
  end if;
  matched := 'similar'; snippet := null; return next;
end $$;

-- ── Public API ────────────────────────────────────────────────────────────────────────────────────────────────────────
-- The same check for many records of one type in one statement, so the RLS helpers' per-statement work (who is
-- signed in, session checks) runs once per batch instead of once per record. Returns the ids the caller can read.
create or replace function public.os_search_visible_many(p_type text, p_ids text[]) returns setof text language plpgsql stable
  set search_path = '' as $$
-- Static statements (not EXECUTE) so each type's plan is cached for the session.
begin
  if coalesce(cardinality(p_ids), 0) = 0 then return; end if;
  if p_type = 'task' then return query select x.id::text from public.os_tasks x where x.id = any (p_ids);
  elsif p_type = 'assignment' then return query select x.id::text from public.os_tasks x where x.id = any (p_ids);
  elsif p_type = 'report' then return query select x.id::text from public.os_tasks x where x.id = any (p_ids);
  elsif p_type = 'project' then return query select x.id::text from public.os_projects x where x.id = any (p_ids);
  elsif p_type = 'objective' then return query select x.id::text from public.os_objectives x where x.id = any (p_ids);
  elsif p_type = 'milestone' then return query select x.id::text from public.os_timeline_items x where x.id = any (p_ids);
  elsif p_type = 'document' then return query select x.id::text from public.os_documents x where x.id = any (p_ids);
  elsif p_type = 'person' then return query select x.id::text from public.os_people x where x.id = any (p_ids);
  elsif p_type = 'candidate' then return query select x.application_id::text from public.os_recruitment_candidates x where x.application_id = any (p_ids::uuid[]);
  elsif p_type = 'period_report' then return query select x.id::text from public.os_period_reports x where x.id = any (p_ids::bigint[]);
  elsif p_type = 'review' then return query select x.id::text from public.os_reviews x where x.id = any (p_ids);
  elsif p_type = 'event' then return query select x.id::text from public.os_events x where x.id = any (p_ids);
  elsif p_type = 'meeting' then return query select x.id::text from public.os_meetings x where x.id = any (p_ids);
  elsif p_type = 'partnership' then return query select x.id::text from public.os_partnerships x where x.id = any (p_ids);
  elsif p_type = 'request' then return query select x.id::text from public.os_requests x where x.id = any (p_ids);
  elsif p_type = 'kpi' then return query select x.id::text from public.os_kpis x where x.id = any (p_ids);
  elsif p_type = 'division' then return query select x.id::text from public.os_divisions x where x.id = any (p_ids);
  elsif p_type = 'campaign' then return query select x.id::text from public.os_campaigns x where x.id = any (p_ids);
  elsif p_type = 'content' then return query select x.id::text from public.os_campaign_items x where x.id = any (p_ids);
  elsif p_type = 'agreement' then return query select x.id::text from public.os_agreements x where x.id = any (p_ids);
  elsif p_type = 'letter' then return query select x.id::text from public.os_letters x where x.id = any (p_ids);
  elsif p_type = 'improvement' then return query select x.id::text from public.os_improvement_items x where x.id = any (p_ids);
  end if;
end $$;

create or replace function public.os_search(
  p_q text default '', p_tsq text default null, p_types text[] default null, p_company text default null,
  p_division text default null, p_project text default null, p_owner text default null, p_state text default null,
  p_from timestamptz default null, p_to timestamptz default null, p_file_types text[] default null,
  p_overdue boolean default false, p_sort text default 'relevance', p_limit int default 20, p_offset int default 0)
returns table (entity_type text, entity_id text, title text, subtitle text, url text, company_code text, division_id text,
  division_name text, project_id text, project_name text, owner_person_id text, owner_name text, status text, state text,
  priority text, due_date date, when_at timestamptz, file_type text, updated_at timestamptz, content_indexed boolean,
  score real, snippet text, matched text, total bigint, capped boolean)
language plpgsql volatile set search_path = '' as $$
declare
  cap constant int := 400;          -- ranked candidates considered at most
  count_budget constant int := 50;  -- candidates checked for an exact count before we say "N+"
  lim int := least(greatest(coalesce(p_limit, 20), 1), 100);
  off int := greatest(coalesce(p_offset, 0), 0);
  hit os_private.search_hit;
  cands os_private.search_hit[];
  chunk os_private.search_hit[];
  vis text[];
  t text;
  i int := 1;
  n int;
  page os_private.search_hit[] := '{}';
  checked int := 0;
  seen int := 0;
  exhausted boolean := true;
  names jsonb := '{}';
  k text;
  v text;
begin
  if auth.uid() is null then raise exception 'Sign in to search' using errcode = '42501'; end if;
  perform set_config('os.search.ctx', '1', true);
  -- array(...) keeps the function's output order (best first).
  cands := array(select c from os_private.search_candidates(p_q, p_tsq, p_types, p_company, p_division, p_project, p_owner,
                   p_state, p_from, p_to, p_file_types, p_overdue, p_sort, cap) c);
  n := cardinality(cands);
  -- Walk the ranked candidates best first, 50 at a time, and keep only what the caller can read in the source tables.
  -- Checking stops once the page is full and the count budget is spent, so cost follows what is shown, not what matched.
  while i <= n loop
    if seen >= off + lim and checked >= count_budget then exhausted := false; exit; end if;
    chunk := cands[i : i + 49];
    vis := '{}';
    for t in select distinct h.entity_type from unnest(chunk) h loop
      vis := vis || array(select t || ':' || ok.vid from public.os_search_visible_many(t,
                            array(select h.entity_id from unnest(chunk) h where h.entity_type = t)) as ok(vid));
    end loop;
    foreach hit in array chunk loop
      checked := checked + 1;
      if (hit.entity_type || ':' || hit.entity_id) = any (vis) then
        seen := seen + 1;
        if seen > off and seen <= off + lim then page := page || hit; end if;
      end if;
    end loop;
    i := i + 50;
  end loop;
  if checked >= cap then exhausted := false; end if;

  -- Division, project and owner names, looked up one id at a time under the caller's RLS (a join would make Postgres
  -- check the policies on every row of those tables). A name the caller can't read stays empty.
  for k in select distinct x from (select h.division_id x from unnest(page) h union select h.project_id from unnest(page) h
                                     union select h.owner_person_id from unnest(page) h) z where x is not null loop
    v := null;
    if k like 'DIV-%' then select d.name into v from public.os_divisions d where d.id = k;
    elsif k like 'PRJ-%' then select pr.name into v from public.os_projects pr where pr.id = k;
    elsif k like 'PPL-%' then select pe.full_name into v from public.os_people pe where pe.id = k;
    end if;
    if v is not null then names := names || jsonb_build_object(k, v); end if;
  end loop;

  return query
  select h.entity_type, h.entity_id, h.title, h.subtitle, h.url, h.company_code, h.division_id, names ->> h.division_id, h.project_id,
         names ->> h.project_id, h.owner_person_id, names ->> h.owner_person_id, h.status, h.state, h.priority, h.due_date, h.when_at,
         h.file_type, h.updated_at, h.content_indexed, h.score, sn.snippet, sn.matched, seen::bigint, not exhausted
    from unnest(page) with ordinality as h
    left join lateral os_private.search_snippet(h.entity_type, h.entity_id, p_q, p_tsq) sn on true
   order by h.ordinality;
  perform set_config('os.search.ctx', '', true);
end $$;

-- Records connected to a result through real foreign keys and link tables, under the caller's RLS.
create or replace function public.os_search_related(p_type text, p_id text)
returns table (entity_type text, entity_id text, title text, url text, status text, relation text)
language plpgsql stable set search_path = '' as $$
begin
  if p_type = 'project' then
    return query select coalesce(t.kind, 'task'), t.id, t.title, '/os/tasks/' || t.id, t.status, 'Task in this project'::text
      from public.os_tasks t where t.project_id = p_id
      order by (t.status in ('Done', 'Cancelled')), t.due_date nulls last limit 8;
    return query select 'milestone'::text, m.id, m.title, '/os/timeline/' || m.id, m.status, 'Milestone'::text
      from public.os_timeline_items m where m.project_id = p_id order by m.due_date nulls last limit 5;
    return query select 'document'::text, d.id, d.title, '/os/documents/' || d.id, d.status, 'Document'::text
      from public.os_document_links l join public.os_documents d on d.id = l.document_id
     where l.entity_type = 'project' and l.entity_id = p_id order by d.updated_at desc limit 6;
    return query select 'partnership'::text, x.id, x.organisation, '/os/partnerships?open=' || x.id, coalesce(x.lifecycle_stage, x.stage), 'Partnership'::text
      from public.os_partnerships x where x.related_project_id = p_id order by x.updated_at desc limit 6;
    return query select 'event'::text, e.id, e.title, '/os/calendar?event=' || e.id, e.status, to_char(e.starts_at at time zone 'Asia/Jakarta', 'DD Mon YYYY')
      from public.os_events e where e.project_id = p_id and e.starts_at >= now() - interval '30 days' order by e.starts_at limit 5;
    return query select 'meeting'::text, m.id, m.title, '/os/meetings/' || m.id, m.status, 'Meeting'::text
      from public.os_meetings m where m.project_id = p_id order by m.held_on desc nulls last limit 4;
    return query select 'campaign'::text, c.id, c.name, '/os/campaigns/' || c.id, c.status, 'Campaign'::text
      from public.os_campaigns c where c.project_id = p_id limit 4;
  elsif p_type in ('task', 'assignment', 'report') then
    return query select 'project'::text, p.id, p.name, '/os/projects/' || p.id, p.status, 'Project'::text
      from public.os_tasks t join public.os_projects p on p.id = t.project_id where t.id = p_id;
    return query select coalesce(pt.kind, 'task'), pt.id, pt.title, '/os/tasks/' || pt.id, pt.status, 'Parent task'::text
      from public.os_tasks t join public.os_tasks pt on pt.id = t.parent_task_id where t.id = p_id;
    return query select coalesce(st.kind, 'task'), st.id, st.title, '/os/tasks/' || st.id, st.status, 'Subtask'::text
      from public.os_tasks st where st.parent_task_id = p_id limit 8;
    return query select 'document'::text, d.id, d.title, '/os/documents/' || d.id, d.status, 'Document'::text
      from public.os_document_links l join public.os_documents d on d.id = l.document_id
     where l.entity_type = 'task' and l.entity_id = p_id limit 6;
  elsif p_type = 'person' then
    return query select coalesce(t.kind, 'task'), t.id, t.title, '/os/tasks/' || t.id, t.status, 'Open work'::text
      from public.os_tasks t where t.owner_person_id = p_id and t.status not in ('Done', 'Cancelled')
      order by t.due_date nulls last limit 8;
    return query select 'project'::text, p.id, p.name, '/os/projects/' || p.id, p.status, 'Owns project'::text
      from public.os_projects p where p.owner_person_id = p_id and p.status not in ('Completed', 'Cancelled') limit 5;
  elsif p_type = 'document' then
    return query select 'project'::text, p.id, p.name, '/os/projects/' || p.id, p.status, 'Linked project'::text
      from public.os_document_links l join public.os_projects p on l.entity_type = 'project' and p.id = l.entity_id where l.document_id = p_id;
    return query select coalesce(t.kind, 'task'), t.id, t.title, '/os/tasks/' || t.id, t.status, 'Linked task'::text
      from public.os_document_links l join public.os_tasks t on l.entity_type = 'task' and t.id = l.entity_id where l.document_id = p_id;
  elsif p_type = 'partnership' then
    return query select 'project'::text, p.id, p.name, '/os/projects/' || p.id, p.status, 'Project'::text
      from public.os_partnerships x join public.os_projects p on p.id = x.related_project_id where x.id = p_id;
    return query select 'event'::text, e.id, e.title, '/os/calendar?event=' || e.id, e.status, 'Meeting with partner'::text
      from public.os_events e where e.partnership_id = p_id order by e.starts_at desc limit 5;
  elsif p_type = 'division' then
    return query select 'project'::text, p.id, p.name, '/os/projects/' || p.id, p.status, 'Division project'::text
      from public.os_projects p where p.division_id = p_id and p.status not in ('Completed', 'Cancelled') order by p.due_date nulls last limit 8;
  end if;
end $$;

-- Analytics: one row per finished search or opened result. Query text is normalised and cut to 80 characters.
create or replace function public.os_search_log(p_query text, p_types text[], p_count int, p_ms int,
  p_opened_type text default null, p_opened_id text default null, p_rank int default null)
returns void language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person();
begin
  if me is null then return; end if;
  insert into public.os_search_events (person_id, query, types, result_count, duration_ms, opened_type, opened_id, opened_rank)
  values (me, left(os_private.search_norm(trim(coalesce(p_query, ''))), 80), p_types[1:12], p_count,
          least(greatest(coalesce(p_ms, 0), 0), 600000), left(p_opened_type, 30), left(p_opened_id, 60), p_rank);
  if random() < 0.02 then delete from public.os_search_events where created_at < now() - interval '90 days'; end if;
end $$;

create or replace function public.os_search_insights(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 90)));
begin
  if not public.os_is_founder() then raise exception 'Founders only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'searches', (select count(*) from public.os_search_events where created_at >= since and opened_id is null),
    'people', (select count(distinct person_id) from public.os_search_events where created_at >= since),
    'opened', (select count(*) from public.os_search_events where created_at >= since and opened_id is not null),
    'median_ms', (select percentile_disc(0.5) within group (order by duration_ms) from public.os_search_events where created_at >= since and opened_id is null),
    'p95_ms', (select percentile_disc(0.95) within group (order by duration_ms) from public.os_search_events where created_at >= since and opened_id is null),
    'top', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (select query, count(*) n from public.os_search_events
             where created_at >= since and opened_id is null and query <> '' group by query order by count(*) desc limit 15) x),
    'zero', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (select query, count(*) n from public.os_search_events
             where created_at >= since and opened_id is null and result_count = 0 and query <> '' group by query order by count(*) desc limit 15) x),
    'opened_types', (select coalesce(jsonb_object_agg(opened_type, n), '{}') from (select opened_type, count(*) n from public.os_search_events
             where created_at >= since and opened_type is not null group by opened_type) x),
    'index', (select coalesce(jsonb_object_agg(entity_type, n), '{}') from (select entity_type, count(*) n from public.os_search_index group by entity_type) x),
    'documents', jsonb_build_object(
       'total', (select count(*) from public.os_documents),
       'with_file', (select count(*) from public.os_documents where drive_file_id is not null),
       'indexed', (select count(*) from public.os_search_doc_text where status = 'indexed'),
       'metadata_only', (select count(*) from public.os_search_doc_text where status = 'metadata_only'),
       'failed', (select count(*) from public.os_search_doc_text where status = 'failed'),
       'last_indexed', (select max(extracted_at) from public.os_search_doc_text)));
end $$;

-- Founders: documents whose text could not be read (status and reason only, never the text).
create or replace function public.os_search_doc_problems()
returns table (document_id text, title text, status text, reason text, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.os_is_founder() then raise exception 'Founders only' using errcode = '42501'; end if;
  return query select t.document_id, d.title, t.status, t.reason, t.updated_at
    from public.os_search_doc_text t join public.os_documents d on d.id = t.document_id
   where t.status in ('failed', 'metadata_only') order by (t.status = 'failed') desc, t.updated_at desc limit 200;
end $$;

-- ── Grants ────────────────────────────────────────────────────────────────────────────────────────────────────────────
revoke all on all functions in schema os_private from public, anon, authenticated;
grant execute on function os_private.search_norm(text) to authenticated, service_role;
grant execute on function os_private.search_like_escape(text) to authenticated, service_role;
grant execute on function os_private.search_candidates(text, text, text[], text, text, text, text, text, timestamptz, timestamptz, text[], boolean, text, int) to authenticated;
grant execute on function os_private.search_snippet(text, text, text, text) to authenticated;
revoke all on function public.os_search(text, text, text[], text, text, text, text, text, timestamptz, timestamptz, text[], boolean, text, int, int) from public, anon;
grant execute on function public.os_search(text, text, text[], text, text, text, text, text, timestamptz, timestamptz, text[], boolean, text, int, int) to authenticated;
revoke all on function public.os_search_visible(text, text) from public, anon;
revoke all on function public.os_search_visible_many(text, text[]) from public, anon;
grant execute on function public.os_search_visible_many(text, text[]) to authenticated;
grant execute on function public.os_search_visible(text, text) to authenticated;
revoke all on function public.os_search_related(text, text) from public, anon;
grant execute on function public.os_search_related(text, text) to authenticated;
revoke all on function public.os_search_log(text, text[], int, int, text, text, int) from public, anon;
grant execute on function public.os_search_log(text, text[], int, int, text, text, int) to authenticated;
revoke all on function public.os_search_insights(int) from public, anon;
grant execute on function public.os_search_insights(int) to authenticated;
revoke all on function public.os_search_doc_problems() from public, anon;
grant execute on function public.os_search_doc_problems() to authenticated;
revoke all on function public.os_search_reindex() from public, anon;
grant execute on function public.os_search_reindex() to authenticated, service_role;

-- ── First fill ────────────────────────────────────────────────────────────────────────────────────────────────────────
select os_private.search_reindex_all();
