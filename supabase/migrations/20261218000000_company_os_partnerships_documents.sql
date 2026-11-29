-- Company OS: partnership lifecycle, formal-document signing, business streams, guided templates (29 Nov 2026).
--
--   1. Business streams (ported in part from the unmerged PR #76): HQ, IELSco, Elco AI, GIF as LABELS on projects,
--      tasks, partnerships, content, documents, agreements and letters. A stream never decides access; company_code,
--      divisions, sensitivity and grants still do. Existing rows get a stream from their company (GIF for records tied
--      to a GIF project). PR #76's access changes (optional company_code, cross-company membership) are NOT ported.
--   2. Partnership lifecycle: research → qualification → ready → approached → follow-up → meeting → proposal →
--      negotiation → agreement → active → completed, plus declined / unresponsive / on hold / lost. Moving to "ready"
--      or beyond needs the readiness checklist. Every stage change, contact, meeting and follow-up is kept in
--      os_partnership_events; proposals, terms, decks and MoU drafts are append-only versions (never overwritten).
--      Profile fields for research (contact, channel, concept, what we offer / need, strategy, sources).
--   3. Formal documents: numbering rules for MoU (MOU), Partnership Agreement (PKS) and Offering Letter (OL) next to
--      the existing Official Letter (SK); configurable by founders as before. Signing tracking on agreements and
--      letters (parties, signatories, sent / signed dates, final signed file). Nothing is ever marked signed
--      automatically: "signed" needs the signed file, the date and an explicit confirmation by a person.
--      Business can draft an agreement for a partnership it works on; approval and numbering stay with signers.
--   4. Templates: scope (general / division / project / formal), purposes, roles and title examples, for the guided
--      picker. Formal-legal templates keep their existing restrictions.
--   5. Recruiters: the People division (and anyone its manager grants) can screen candidates; founders and managers
--      already could. People's manager can grant or revoke the recruiter grant.
--   6. Elco metrics: the product KPIs whose source was "to be confirmed" are documented as manual entry from the Elco
--      admin dashboard (counts only) with an owner, until the automatic feed exists.
--   7. The Elco GIF-preparation pathway task moves to Business (owner) with Operations supporting.
-- Additive and idempotent.

-- ── 1. Business streams ───────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_streams (
  code        text primary key check (code in ('HQ', 'IEL', 'ELC', 'GIF')),
  slug        text not null unique,
  name        text not null,
  kind        text not null check (kind in ('management', 'business')),
  description text not null,
  sort_order  int not null
);
insert into public.os_streams (code, slug, name, kind, description, sort_order) values
  ('HQ',  'hq',     'HQ',      'management', 'Central management: governance, administration, finance, legal, people and shared resources.', 0),
  ('IEL', 'ielsco', 'IELSco',  'business',   'English education, events, community and related business.', 1),
  ('ELC', 'elco',   'Elco AI', 'business',   'AI products, technology, automation and related business.', 2),
  ('GIF', 'gif',    'GIF',     'business',   'Global Impact Fellowship: Summer, Winter, delegations, partnerships and sponsorships.', 3)
on conflict (code) do nothing;
alter table public.os_streams enable row level security;
revoke all on public.os_streams from anon, authenticated;
grant select on public.os_streams to authenticated;
drop policy if exists os_streams_read on public.os_streams;
create policy os_streams_read on public.os_streams for select to authenticated using ((select public.os_current_person()) is not null);

create or replace function public.os_streams_normalize(p text[]) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array(select s.x from (select distinct upper(trim(u)) as x from unnest(coalesce(p, '{}'::text[])) u where u is not null and trim(u) <> '') s
                        order by coalesce(array_position(array['HQ', 'IEL', 'ELC', 'GIF'], s.x), 99), s.x), '{}')
$$;
create or replace function public.os_streams_valid(p text[]) returns boolean
language sql immutable set search_path = '' as $$
  select p is not null and p <@ array['HQ', 'IEL', 'ELC', 'GIF']::text[] and cardinality(p) = (select count(distinct x) from unnest(p) x)
$$;
create or replace function public.os_streams_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin new.streams := public.os_streams_normalize(new.streams); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['os_projects', 'os_tasks', 'os_partnerships', 'os_campaign_items', 'os_documents', 'os_agreements', 'os_letters'] loop
    execute format('alter table public.%I add column if not exists streams text[] not null default ''{}''', t);
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_streams_check');
    execute format('alter table public.%I add constraint %I check (public.os_streams_valid(streams))', t, t || '_streams_check');
    execute format('drop trigger if exists %I on public.%I', t || '_a0_streams', t);
    execute format('create trigger %I before insert or update of streams on public.%I for each row execute function public.os_streams_before_write()', t || '_a0_streams', t);
    execute format('create index if not exists %I on public.%I using gin (streams)', t || '_streams_idx', t);
    execute format('grant insert (streams), update (streams) on public.%I to authenticated', t);
  end loop;
end $$;

-- Backfill only rows that have no stream yet. GIF = anything tied to a GIF project.
create or replace function public.os_is_gif_project(p_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.os_projects p where p.id = p_id and (p.name ~* '(\mGIF\M|global impact fellowship)'))
$$;
do $$
begin
  alter table public.os_projects disable trigger user;
  update public.os_projects set streams = case when name ~* '(\mGIF\M|global impact fellowship)' then '{GIF}'::text[] else array[company_code] end
   where streams = '{}' and company_code in ('HQ', 'IEL', 'ELC');
  alter table public.os_projects enable trigger user;

  alter table public.os_tasks disable trigger user;
  update public.os_tasks t set streams = case when public.os_is_gif_project(t.project_id) then '{GIF}'::text[] else array[t.company_code] end
   where t.streams = '{}' and t.company_code in ('HQ', 'IEL', 'ELC');
  alter table public.os_tasks enable trigger user;

  alter table public.os_partnerships disable trigger user;
  update public.os_partnerships x set streams = case when public.os_is_gif_project(x.related_project_id) then '{GIF}'::text[] else array[x.company_code] end
   where x.streams = '{}' and x.company_code in ('HQ', 'IEL', 'ELC');
  alter table public.os_partnerships enable trigger user;

  alter table public.os_campaign_items disable trigger user;
  update public.os_campaign_items x set streams = case when public.os_is_gif_project(x.related_project_id) then '{GIF}'::text[] else array[x.company_code] end
   where x.streams = '{}' and x.company_code in ('HQ', 'IEL', 'ELC');
  alter table public.os_campaign_items enable trigger user;

  alter table public.os_documents disable trigger user;
  update public.os_documents x set streams = array[x.company_code] where x.streams = '{}' and x.company_code in ('HQ', 'IEL', 'ELC');
  alter table public.os_documents enable trigger user;

  update public.os_agreements x set streams = case when x.related_type = 'project' and public.os_is_gif_project(x.related_id) then '{GIF}'::text[] else array[x.company_code] end
   where x.streams = '{}' and x.company_code in ('HQ', 'IEL', 'ELC');
  update public.os_letters x set streams = case when x.related_type = 'project' and public.os_is_gif_project(x.related_id) then '{GIF}'::text[] else array[x.company_code] end
   where x.streams = '{}' and x.company_code in ('HQ', 'IEL', 'ELC');
end $$;

-- ── 2. Partnership lifecycle ──────────────────────────────────────────────────────────────────────────────────────
alter table public.os_partnerships
  add column if not exists lifecycle_stage      text not null default 'research',
  add column if not exists country              text,
  add column if not exists website              text,
  add column if not exists rationale            text,
  add column if not exists contact_name         text,
  add column if not exists contact_role         text,
  add column if not exists contact_department   text,
  add column if not exists contact_linkedin     text,
  add column if not exists contact_email        text,
  add column if not exists contact_email_status text not null default 'unknown',
  add column if not exists contact_phone        text,
  add column if not exists channel              text,
  add column if not exists collaboration_concept text,
  add column if not exists we_offer             text,
  add column if not exists we_need              text,
  add column if not exists strategy             text,
  add column if not exists snd                  text,
  add column if not exists source_links         text,
  add column if not exists research_notes       text,
  add column if not exists readiness            jsonb not null default '{}'::jsonb,
  add column if not exists last_contacted_on    date,
  add column if not exists drive_folder_id      text,
  add column if not exists drive_folder_url     text,
  add column if not exists stage_changed_at     timestamptz;
do $$
begin
  alter table public.os_partnerships drop constraint if exists os_partnerships_lifecycle_check;
  alter table public.os_partnerships add constraint os_partnerships_lifecycle_check check (lifecycle_stage in (
    'research', 'qualification', 'ready', 'approached', 'follow_up', 'meeting', 'proposal', 'negotiation', 'agreement', 'active', 'completed',
    'declined', 'unresponsive', 'on_hold', 'lost'));
  alter table public.os_partnerships drop constraint if exists os_partnerships_email_status_check;
  alter table public.os_partnerships add constraint os_partnerships_email_status_check check (contact_email_status in
    ('unknown', 'not_found', 'general_inbox', 'published_official', 'confirmed_by_reply'));
  alter table public.os_partnerships drop constraint if exists os_partnerships_channel_check;
  alter table public.os_partnerships add constraint os_partnerships_channel_check check (channel is null or channel in
    ('email', 'linkedin', 'web_form', 'whatsapp', 'instagram', 'phone', 'in_person', 'referral', 'embassy_channel'));
  alter table public.os_partnerships drop constraint if exists os_partnerships_readiness_check;
  alter table public.os_partnerships add constraint os_partnerships_readiness_check check (jsonb_typeof(readiness) = 'object');
  alter table public.os_partnerships drop constraint if exists os_partnerships_web_check;
  alter table public.os_partnerships add constraint os_partnerships_web_check check (
    (website is null or website ~ '^https?://') and (contact_linkedin is null or contact_linkedin ~ '^https://') and (drive_folder_url is null or drive_folder_url ~ '^https://'));
end $$;
grant insert (country, website, rationale, contact_name, contact_role, contact_department, contact_linkedin, contact_email, contact_email_status, contact_phone,
  channel, collaboration_concept, we_offer, we_need, strategy, snd, source_links, research_notes, readiness, last_contacted_on),
  update (country, website, rationale, contact_name, contact_role, contact_department, contact_linkedin, contact_email, contact_email_status, contact_phone,
  channel, collaboration_concept, we_offer, we_need, strategy, snd, source_links, research_notes, readiness, last_contacted_on)
  on public.os_partnerships to authenticated;

-- Existing records: the lifecycle stage that matches the old stage (only where nothing was set yet).
do $$
begin
  alter table public.os_partnerships disable trigger user;
  update public.os_partnerships set lifecycle_stage = case stage
      when '2 Contacted' then 'approached' when '3 Meeting held' then 'meeting' when '4 Proposal or quotation sent' then 'proposal'
      when '5 Negotiating' then 'negotiation' when '6 Won' then 'active' when '7 Lost' then 'lost' when 'On hold' then 'on_hold' else 'research' end,
    stage_changed_at = coalesce(stage_changed_at, updated_at)
   where lifecycle_stage = 'research' and stage <> '1 Identified';
  alter table public.os_partnerships enable trigger user;
end $$;

-- History: stage changes (written by the trigger), contacts, meetings, follow-ups and notes. Never edited or deleted.
create table if not exists public.os_partnership_events (
  id              bigint generated always as identity primary key,
  partnership_id  text not null references public.os_partnerships (id) on delete cascade,
  kind            text not null check (kind in ('stage', 'contact', 'reply', 'meeting', 'follow_up', 'note', 'version', 'document', 'signing')),
  occurred_on     date not null default ((now() at time zone 'Asia/Jakarta')::date),
  summary         text not null check (length(trim(summary)) between 1 and 4000),
  outcome         text check (outcome is null or length(outcome) <= 2000),
  next_step       text check (next_step is null or length(next_step) <= 1000),
  link            text check (link is null or link ~ '^https://'),
  from_stage      text,
  to_stage        text,
  actor_person_id text references public.os_people (id),
  created_at      timestamptz not null default now()
);
create index if not exists os_partnership_events_idx on public.os_partnership_events (partnership_id, id desc);

-- Proposals, terms, decks, MoU / agreement drafts, offering letters and meeting notes, one row per version.
create table if not exists public.os_partnership_versions (
  id               bigint generated always as identity primary key,
  partnership_id   text not null references public.os_partnerships (id) on delete cascade,
  kind             text not null check (kind in ('proposal', 'terms', 'deck', 'mou', 'agreement', 'offering_letter', 'meeting_notes', 'other')),
  version          int not null check (version >= 1),
  title            text not null check (length(trim(title)) between 1 and 300),
  url              text check (url is null or url ~ '^https://'),
  summary          text check (summary is null or length(summary) <= 4000),
  status           text not null default 'draft' check (status in ('draft', 'sent', 'in_review', 'accepted', 'rejected', 'superseded')),
  created_by       text references public.os_people (id),
  created_at       timestamptz not null default now(),
  status_changed_at timestamptz not null default now(),
  unique (partnership_id, kind, version)
);

create or replace function public.os_partnership_can_view(p_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.os_partnerships x where x.id = p_id and (public.os_can_view(x.company_code, x.division_id, x.sensitivity, 'project', coalesce(x.related_project_id, ''))
    or (public.os_is_staff() and x.owner_person_id = public.os_current_person())))
$$;
create or replace function public.os_partnership_can_edit(p_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.os_partnerships x where x.id = p_id and (public.os_can_edit(x.company_code, x.division_id, x.sensitivity, 'project', coalesce(x.related_project_id, ''))
    or (public.os_is_staff() and x.owner_person_id = public.os_current_person())))
$$;
grant execute on function public.os_partnership_can_view(text) to authenticated;
grant execute on function public.os_partnership_can_edit(text) to authenticated;

alter table public.os_partnership_events enable row level security;
alter table public.os_partnership_versions enable row level security;
revoke all on public.os_partnership_events, public.os_partnership_versions from anon, authenticated;
grant select on public.os_partnership_events, public.os_partnership_versions to authenticated;
grant insert (partnership_id, kind, occurred_on, summary, outcome, next_step, link) on public.os_partnership_events to authenticated;
grant select, insert, update, delete on public.os_partnership_events, public.os_partnership_versions to service_role;
drop policy if exists os_partnership_events_read on public.os_partnership_events;
create policy os_partnership_events_read on public.os_partnership_events for select to authenticated using (public.os_partnership_can_view(partnership_id));
drop policy if exists os_partnership_events_insert on public.os_partnership_events;
create policy os_partnership_events_insert on public.os_partnership_events for insert to authenticated
  with check (kind in ('contact', 'reply', 'meeting', 'follow_up', 'note') and public.os_partnership_can_edit(partnership_id));
drop policy if exists os_partnership_versions_read on public.os_partnership_versions;
create policy os_partnership_versions_read on public.os_partnership_versions for select to authenticated using (public.os_partnership_can_view(partnership_id));

create or replace function public.os_partnership_events_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.actor_person_id := coalesce(public.os_current_person(), new.actor_person_id);
  if coalesce(current_setting('os.partner_flow', true), '') <> '1' then new.from_stage := null; new.to_stage := null; end if;
  return new;
end $$;
drop trigger if exists os_partnership_events_a on public.os_partnership_events;
create trigger os_partnership_events_a before insert on public.os_partnership_events for each row execute function public.os_partnership_events_before();

-- A contact, reply or meeting moves the last-contacted date and, from "ready", the stage to "approached".
create or replace function public.os_partnership_events_after() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind in ('contact', 'reply', 'meeting') then
    update public.os_partnerships set last_contacted_on = greatest(coalesce(last_contacted_on, new.occurred_on), new.occurred_on) where id = new.partnership_id;
  end if;
  return null;
end $$;
drop trigger if exists os_partnership_events_b on public.os_partnership_events;
create trigger os_partnership_events_b after insert on public.os_partnership_events for each row execute function public.os_partnership_events_after();

-- What still blocks "ready to approach". Readiness keys are ticked by the PIC; the rest is checked from the record.
create or replace function public.os_partnership_readiness_gaps(x public.os_partnerships) returns text[]
language sql stable set search_path = '' as $$
  select array_remove(array[
    case when x.owner_person_id is null then 'a PIC' end,
    case when coalesce(trim(x.rationale), '') = '' then 'why this partner (rationale)' end,
    case when coalesce(trim(x.collaboration_concept), '') = '' then 'the collaboration concept' end,
    case when coalesce(trim(x.we_offer), '') = '' then 'what we offer' end,
    case when x.channel is null then 'the approach channel' end,
    case when coalesce(trim(x.contact_email), '') = '' and coalesce(trim(x.contact_linkedin), '') = '' and coalesce(trim(x.website), '') = '' then 'a verified contact route' end,
    case when coalesce(trim(x.next_action), '') = '' then 'the next action' end,
    case when coalesce((x.readiness ->> 'contact_verified')::boolean, false) is not true then 'contact route checked against an official source' end,
    case when coalesce((x.readiness ->> 'deck_ready')::boolean, false) is not true then 'deck or proposal ready' end,
    case when coalesce((x.readiness ->> 'message_approved')::boolean, false) is not true then 'outreach message approved by the Business lead' end
  ], null)
$$;

create or replace function public.os_partnership_stage_rank(p text) returns int language sql immutable set search_path = '' as $$
  select coalesce(array_position(array['research', 'qualification', 'ready', 'approached', 'follow_up', 'meeting', 'proposal', 'negotiation', 'agreement', 'active', 'completed'], p), 0)
$$;

create or replace function public.os_partnerships_lifecycle() returns trigger
language plpgsql security definer set search_path = '' as $$
declare gaps text[];
begin
  if tg_op = 'INSERT' then
    new.lifecycle_stage := coalesce(new.lifecycle_stage, 'research');
    if public.os_partnership_stage_rank(new.lifecycle_stage) >= 3 then
      gaps := public.os_partnership_readiness_gaps(new);
      if cardinality(gaps) > 0 then raise exception 'Not ready to approach yet. Missing: %', array_to_string(gaps, '; ') using errcode = '23514'; end if;
    end if;
    new.stage_changed_at := now();
    return new;
  end if;
  if new.lifecycle_stage is distinct from old.lifecycle_stage then
    if public.os_partnership_stage_rank(new.lifecycle_stage) >= 3 and public.os_partnership_stage_rank(old.lifecycle_stage) < 3 then
      gaps := public.os_partnership_readiness_gaps(new);
      if cardinality(gaps) > 0 then raise exception 'Not ready to approach yet. Missing: %', array_to_string(gaps, '; ') using errcode = '23514'; end if;
    end if;
    if new.lifecycle_stage in ('active', 'completed') and not exists (
         select 1 from public.os_agreements a where a.related_type = 'partnership' and a.related_id = new.id and a.signing_status = 'signed')
       and not exists (select 1 from public.os_partnership_versions v where v.partnership_id = new.id and v.status = 'accepted') then
      raise exception 'Confirmed needs a signed agreement or an accepted proposal / terms version first' using errcode = '23514';
    end if;
    -- The old stage column follows, so existing views and reports keep working.
    new.stage := case new.lifecycle_stage
      when 'research' then '1 Identified' when 'qualification' then '1 Identified' when 'ready' then '1 Identified'
      when 'approached' then '2 Contacted' when 'follow_up' then '2 Contacted' when 'meeting' then '3 Meeting held'
      when 'proposal' then '4 Proposal or quotation sent' when 'negotiation' then '5 Negotiating' when 'agreement' then '5 Negotiating'
      when 'active' then '6 Won' when 'completed' then '6 Won' when 'lost' then '7 Lost' when 'declined' then '7 Lost'
      when 'unresponsive' then 'On hold' when 'on_hold' then 'On hold' else new.stage end;
    if new.lifecycle_stage in ('declined', 'lost', 'completed') and new.closed_on is null then new.closed_on := (now() at time zone 'Asia/Jakarta')::date; end if;
    new.stage_changed_at := now();
  end if;
  return new;
end $$;
drop trigger if exists os_partnerships_c_lifecycle on public.os_partnerships;
create trigger os_partnerships_c_lifecycle before insert or update on public.os_partnerships for each row execute function public.os_partnerships_lifecycle();

create or replace function public.os_partnerships_log_stage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.lifecycle_stage is distinct from old.lifecycle_stage then
    perform set_config('os.partner_flow', '1', true);
    insert into public.os_partnership_events (partnership_id, kind, summary, from_stage, to_stage)
    values (new.id, 'stage', 'Stage: ' || old.lifecycle_stage || ' → ' || new.lifecycle_stage, old.lifecycle_stage, new.lifecycle_stage);
    perform set_config('os.partner_flow', '', true);
  end if;
  return null;
end $$;
drop trigger if exists os_partnerships_y_stage_log on public.os_partnerships;
create trigger os_partnerships_y_stage_log after update on public.os_partnerships for each row execute function public.os_partnerships_log_stage();
grant update (lifecycle_stage) on public.os_partnerships to authenticated;

-- Add a version: the next number of its kind; open earlier versions of that kind become superseded. Nothing is overwritten.
create or replace function public.os_partnership_add_version(p_partnership text, p_kind text, p_title text, p_url text default null, p_summary text default null, p_status text default 'draft')
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare v int; new_id bigint;
begin
  if not public.os_partnership_can_edit(p_partnership) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if coalesce(p_status, 'draft') not in ('draft', 'sent', 'in_review') then raise exception 'A new version starts as draft, sent or in review' using errcode = '22023'; end if;
  perform 1 from public.os_partnerships where id = p_partnership for update;
  select coalesce(max(version), 0) + 1 into v from public.os_partnership_versions where partnership_id = p_partnership and kind = p_kind;
  update public.os_partnership_versions set status = 'superseded', status_changed_at = now()
   where partnership_id = p_partnership and kind = p_kind and status in ('draft', 'sent', 'in_review');
  insert into public.os_partnership_versions (partnership_id, kind, version, title, url, summary, status, created_by)
  values (p_partnership, p_kind, v, trim(p_title), nullif(trim(coalesce(p_url, '')), ''), nullif(trim(coalesce(p_summary, '')), ''), coalesce(p_status, 'draft'), public.os_current_person())
  returning id into new_id;
  insert into public.os_partnership_events (partnership_id, kind, summary, link)
  values (p_partnership, 'version', initcap(replace(p_kind, '_', ' ')) || ' v' || v || ': ' || trim(p_title), nullif(trim(coalesce(p_url, '')), ''));
  return new_id;
end $$;
grant execute on function public.os_partnership_add_version(text, text, text, text, text, text) to authenticated;

create or replace function public.os_partnership_version_status(p_id bigint, p_status text, p_note text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare r public.os_partnership_versions;
begin
  select * into r from public.os_partnership_versions where id = p_id for update;
  if r.id is null or not public.os_partnership_can_edit(r.partnership_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_status not in ('sent', 'in_review', 'accepted', 'rejected') then raise exception 'Unknown status' using errcode = '22023'; end if;
  if r.status in ('superseded', 'accepted', 'rejected') then raise exception 'This version is closed. Add a new version instead' using errcode = '22023'; end if;
  if p_status in ('accepted', 'rejected') and coalesce(trim(p_note), '') = '' then raise exception 'Say who accepted or rejected it, and how (e.g. email of 3 Dec)' using errcode = '22023'; end if;
  update public.os_partnership_versions set status = p_status, status_changed_at = now() where id = p_id;
  insert into public.os_partnership_events (partnership_id, kind, summary, outcome, link)
  values (r.partnership_id, 'version', initcap(replace(r.kind, '_', ' ')) || ' v' || r.version || ' ' || replace(p_status, '_', ' '), nullif(trim(coalesce(p_note, '')), ''), r.url);
end $$;
grant execute on function public.os_partnership_version_status(bigint, text, text) to authenticated;

-- Server-side only: the partnership's Drive folder (created by the Slides-copy route).
create or replace function public.os_partnership_set_drive(p_id text, p_folder_id text, p_folder_url text) returns void
language sql volatile security definer set search_path = '' as $$
  update public.os_partnerships set drive_folder_id = p_folder_id, drive_folder_url = p_folder_url where id = p_id and drive_folder_id is null
$$;
revoke all on function public.os_partnership_set_drive(text, text, text) from public, anon, authenticated;
grant execute on function public.os_partnership_set_drive(text, text, text) to service_role;

-- ── 3. Formal documents: numbering rules and signing ──────────────────────────────────────────────────────────────
do $$
declare c text;
begin
  foreach c in array array['IEL', 'ELC'] loop
    if exists (select 1 from public.os_companies where code = c) then
      insert into public.os_number_rules (company_code, kind, type_code, name, format, reset, active)
      values (c, 'memorandum', 'MOU', 'Memorandum of Understanding (MoU)', '{company}/{type}/{month_roman}/{year}/{seq:3}', 'yearly', true),
             (c, 'agreement', 'PKS', 'Partnership Agreement (Perjanjian Kerja Sama)', '{company}/{type}/{month_roman}/{year}/{seq:3}', 'yearly', true),
             (c, 'outgoing_letter', 'OL', 'Offering Letter', '{company}/{type}/{division}/{month_roman}/{year}/{seq:3}', 'yearly', true)
      on conflict (company_code, kind, type_code) do nothing;
    end if;
  end loop;
end $$;

do $$
declare t text;
begin
  foreach t in array array['os_agreements', 'os_letters'] loop
    execute format('alter table public.%I add column if not exists signing_status text not null default ''not_sent''', t);
    execute format('alter table public.%I add column if not exists parties text', t);
    execute format('alter table public.%I add column if not exists signatories jsonb not null default ''[]''::jsonb', t);
    execute format('alter table public.%I add column if not exists sent_on date', t);
    execute format('alter table public.%I add column if not exists signed_on date', t);
    execute format('alter table public.%I add column if not exists signed_file_url text', t);
    execute format('alter table public.%I add column if not exists signing_outcome text', t);
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_signing_check');
    execute format($c$alter table public.%I add constraint %I check (signing_status in ('not_required', 'not_sent', 'sent', 'partially_signed', 'signed', 'declined', 'cancelled')
      and jsonb_typeof(signatories) = 'array' and (signed_file_url is null or signed_file_url ~ '^https://')
      and (signing_status <> 'signed' or (signed_file_url is not null and signed_on is not null)))$c$, t, t || '_signing_check');
  end loop;
end $$;

create table if not exists public.os_signing_events (
  id            bigint generated always as identity primary key,
  entity_type   text not null check (entity_type in ('agreement', 'letter')),
  entity_id     text not null,
  from_status   text,
  to_status     text not null,
  note          text,
  file_url      text,
  actor_person_id text references public.os_people (id),
  created_at    timestamptz not null default now()
);
create index if not exists os_signing_events_idx on public.os_signing_events (entity_type, entity_id, id desc);
alter table public.os_signing_events enable row level security;
revoke all on public.os_signing_events from anon, authenticated;
grant select on public.os_signing_events to authenticated;
grant select, insert on public.os_signing_events to service_role;
drop policy if exists os_signing_events_read on public.os_signing_events;
create policy os_signing_events_read on public.os_signing_events for select to authenticated using (public.os_leg_can_view(entity_type, entity_id));

-- Signing moves only through this function: Legal staff, or the agreement's owner / drafter. "signed" needs the final
-- signed file, the signing date and p.confirm_signed = true from the person; it is never set automatically.
create or replace function public.os_signing_update(p_type text, p_id text, p jsonb) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare me text := public.os_current_person(); st text; cur text; ok boolean; owner_ok boolean; num text; rel_type text; rel_id text;
  nxt text := nullif(trim(coalesce(p ->> 'status', '')), ''); file text := nullif(trim(coalesce(p ->> 'signed_file_url', '')), '');
  signed date := nullif(p ->> 'signed_on', '')::date; sent date := nullif(p ->> 'sent_on', '')::date; note text := nullif(trim(coalesce(p ->> 'note', '')), '');
begin
  if p_type = 'agreement' then
    select a.status, a.signing_status, a.number, a.related_type, a.related_id, me in (a.owner_person_id, a.created_by)
      into st, cur, num, rel_type, rel_id, owner_ok from public.os_agreements a where a.id = p_id for update;
  elsif p_type = 'letter' then
    select l.status, l.signing_status, l.number, l.related_type, l.related_id, me = l.created_by
      into st, cur, num, rel_type, rel_id, owner_ok from public.os_letters l where l.id = p_id for update;
  else raise exception 'Unknown record' using errcode = '22023';
  end if;
  ok := st is not null and public.os_leg_can_view(p_type, p_id) and (public.os_leg_operate() or coalesce(owner_ok, false));
  if not ok then raise exception 'Not allowed' using errcode = '42501'; end if;
  if nxt is null then nxt := cur; end if;
  if nxt not in ('not_required', 'not_sent', 'sent', 'partially_signed', 'signed', 'declined', 'cancelled') then raise exception 'Unknown signing status' using errcode = '22023'; end if;
  if nxt in ('sent', 'partially_signed', 'signed') and not ((p_type = 'agreement' and st = 'active') or (p_type = 'letter' and st = 'issued')) then
    raise exception 'Send it for signature after it is approved and numbered' using errcode = '22023';
  end if;
  if nxt = 'signed' then
    if file is null or file !~ '^https://' then raise exception 'Attach the final signed file (Drive link)' using errcode = '22023'; end if;
    if signed is null then raise exception 'Give the date it was signed' using errcode = '22023'; end if;
    if signed > (now() at time zone 'Asia/Jakarta')::date then raise exception 'The signing date can''t be in the future' using errcode = '22023'; end if;
    if coalesce((p ->> 'confirm_signed')::boolean, false) is not true then raise exception 'Confirm that every party has signed' using errcode = '22023'; end if;
  end if;
  if nxt in ('declined', 'cancelled') and note is null then raise exception 'Give a reason' using errcode = '22023'; end if;
  if p_type = 'agreement' then
    update public.os_agreements set signing_status = nxt,
      parties = coalesce(nullif(trim(coalesce(p ->> 'parties', '')), ''), parties),
      signatories = case when jsonb_typeof(p -> 'signatories') = 'array' then p -> 'signatories' else signatories end,
      sent_on = coalesce(sent, sent_on, case when nxt = 'sent' then (now() at time zone 'Asia/Jakarta')::date end),
      signed_on = case when nxt = 'signed' then signed else signed_on end,
      signed_file_url = coalesce(file, signed_file_url), signing_outcome = coalesce(note, signing_outcome), updated_at = now() where id = p_id;
  else
    update public.os_letters set signing_status = nxt,
      parties = coalesce(nullif(trim(coalesce(p ->> 'parties', '')), ''), parties),
      signatories = case when jsonb_typeof(p -> 'signatories') = 'array' then p -> 'signatories' else signatories end,
      sent_on = coalesce(sent, sent_on, case when nxt = 'sent' then (now() at time zone 'Asia/Jakarta')::date end),
      signed_on = case when nxt = 'signed' then signed else signed_on end,
      signed_file_url = coalesce(file, signed_file_url), signing_outcome = coalesce(note, signing_outcome), updated_at = now() where id = p_id;
  end if;
  insert into public.os_signing_events (entity_type, entity_id, from_status, to_status, note, file_url, actor_person_id) values (p_type, p_id, cur, nxt, note, file, me);
  if rel_type = 'partnership' and nxt is distinct from cur then
    insert into public.os_partnership_events (partnership_id, kind, summary, outcome, link)
    values (rel_id, 'signing', initcap(p_type) || ' ' || coalesce(num, p_id) || ': ' || replace(nxt, '_', ' '), note, file);
  end if;
  return nxt;
end $$;
grant execute on function public.os_signing_update(text, text, jsonb) to authenticated;

-- Business drafts an MoU / partnership agreement for a partnership it can edit. It is an ordinary draft agreement:
-- Legal staff or a signer approves it (numbering happens on approval), and signing is tracked separately.
create or replace function public.os_partnership_agreement_draft(p_partnership text, p_kind text, p_title text, p_rule uuid default null) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare x public.os_partnerships; new_id text;
begin
  select * into x from public.os_partnerships where id = p_partnership;
  if x.id is null or not public.os_partnership_can_edit(p_partnership) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_kind not in ('mou', 'agreement') then raise exception 'Choose MoU or partnership agreement' using errcode = '22023'; end if;
  perform public.os_leg_check_rule(p_rule, x.company_code, array['agreement', 'memorandum', 'other']);
  new_id := public.os_next_id('AGR');
  insert into public.os_agreements (id, kind, company_code, division_id, title, counterparty, owner_person_id, rule_id, sensitivity, related_type, related_id, created_by, streams)
  values (new_id, p_kind, x.company_code, coalesce(x.division_id, 'DIV-06'), trim(p_title), left(x.organisation, 200), coalesce(x.owner_person_id, public.os_current_person()),
          p_rule, 'Confidential', 'partnership', x.id, public.os_current_person(), x.streams);
  perform public.os_fl_log('agreement', new_id, 'drafted', null, 'draft', 'From partnership ' || x.id);
  insert into public.os_partnership_events (partnership_id, kind, summary) values (x.id, 'document', upper(p_kind) || ' draft ' || new_id || ': ' || trim(p_title));
  return new_id;
end $$;
grant execute on function public.os_partnership_agreement_draft(text, text, text, uuid) to authenticated;

-- ── 4. Template guidance ──────────────────────────────────────────────────────────────────────────────────────────
alter table public.os_doc_templates
  add column if not exists scope          text,
  add column if not exists purposes       text[] not null default '{}',
  add column if not exists roles          text[] not null default '{}',
  add column if not exists project_ids    text[] not null default '{}',
  add column if not exists title_examples text[] not null default '{}';
do $$
begin
  alter table public.os_doc_templates drop constraint if exists os_doc_templates_scope_check;
  alter table public.os_doc_templates add constraint os_doc_templates_scope_check check (scope is null or scope in ('general', 'division', 'project', 'formal'));
  alter table public.os_doc_templates drop constraint if exists os_doc_templates_roles_check;
  alter table public.os_doc_templates add constraint os_doc_templates_roles_check check (roles <@ array['founder', 'manager', 'member', 'associate']::text[]);
  alter table public.os_doc_templates disable trigger user;
  update public.os_doc_templates set scope = case
      when doc_type in ('CTR', 'LET') or legal_status <> 'not_required' or sensitivity = 'Restricted' then 'formal'
      when division_ids is not null and cardinality(division_ids) > 0 then 'division' else 'general' end
   where scope is null;
  update public.os_doc_templates set purposes = case doc_type
      when 'GOV' then '{governance}'::text[] when 'POL' then '{policy}' when 'SOP' then '{process}' when 'TPL' then '{reference}'
      when 'PLN' then '{plan}' when 'PRP' then '{proposal}' when 'RPT' then '{report}' when 'MIN' then '{meeting}' when 'MOM' then '{meeting}'
      when 'CTR' then '{agreement}' when 'FIN' then '{finance}' when 'REF' then '{reference}' when 'LET' then '{letter}' else '{}' end
   where purposes = '{}';
  update public.os_doc_templates set title_examples = case doc_type
      when 'RPT' then array['Monthly Report — <Division> — <Month YYYY>', 'Event Report — <Event> — <Date>']
      when 'MIN' then array['Minutes — <Meeting> — <YYYY-MM-DD>'] when 'MOM' then array['Minutes — <Meeting> — <YYYY-MM-DD>']
      when 'PLN' then array['<Project> Plan — <Quarter YYYY>', 'Content Plan — <Brand> — <Month YYYY>']
      when 'PRP' then array['Partnership Proposal — <Organisation> — <Project>', 'Proposal — <Initiative> — <Month YYYY>']
      when 'SOP' then array['SOP — <Process> (v1.0)'] when 'POL' then array['Policy — <Topic> (v1.0)']
      when 'CTR' then array['MoU — <Organisation> × <IELSco/Elco> — <Project>', 'Partnership Agreement — <Organisation> — <Project>']
      when 'LET' then array['Offering Letter — <Name> — <Role>', 'Official Letter — <Subject> — <Recipient>']
      when 'FIN' then array['Budget — <Project> — <Period>'] else array['<Topic> — <Project> — <Date>'] end
   where title_examples = '{}';
  alter table public.os_doc_templates enable trigger user;
end $$;

-- ── 5. Recruiters ─────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.os_recruitment_access(p_level text default 'view') returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_is_staff() and (
    public.os_is_founder()
    or exists (select 1 from public.os_people p
               where p.id = public.os_current_person() and p.status = 'active' and p.org_role in ('founder', 'manager'))
    or exists (select 1 from public.os_person_divisions pd where pd.person_id = public.os_current_person() and pd.division_id = 'DIV-05')
    or exists (select 1 from public.os_grants g
               where g.person_id = public.os_current_person() and g.resource_type = 'recruitment'
                 and g.resource_id in ('2027', 'ALL') and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())
                 and (p_level = 'view' or g.level = 'edit')))
$$;

-- Founders, or the People manager, give or take back the recruiter grant (screening candidates for the 2027 intake).
create or replace function public.os_recruiter_grant(p_person text, p_level text, p_reason text, p_expires timestamptz default null, p_revoke boolean default false) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me text := public.os_current_person();
begin
  if not (public.os_is_founder() or exists (select 1 from public.os_person_divisions pd where pd.person_id = me and pd.division_id = 'DIV-05' and pd.is_manager)) then
    raise exception 'Only founders or the People manager manage recruiters' using errcode = '42501';
  end if;
  if p_revoke then
    update public.os_grants set revoked_at = now(), revoked_by = me where person_id = p_person and resource_type = 'recruitment' and revoked_at is null;
    return;
  end if;
  if p_level not in ('view', 'edit') then raise exception 'Choose view or edit' using errcode = '22023'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Give a reason' using errcode = '22023'; end if;
  update public.os_grants set revoked_at = now(), revoked_by = me where person_id = p_person and resource_type = 'recruitment' and revoked_at is null;
  insert into public.os_grants (person_id, resource_type, resource_id, level, reason, granted_by, expires_at)
  values (p_person, 'recruitment', '2027', p_level, trim(p_reason), me, p_expires);
end $$;
grant execute on function public.os_recruiter_grant(text, text, text, timestamptz, boolean) to authenticated;

-- ── 6. Elco metrics: manual entry until the feed exists ───────────────────────────────────────────────────────────
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'os_kpis') then
    alter table public.os_kpis disable trigger user;
    update public.os_kpis set
      data_source = 'Elco admin dashboard (PT Elco), aggregate counts only, no personal data',
      collection_method = 'Manual entry: the owner logs the weekly value in Company OS until the automatic Elco metrics feed (TSK elco:5) is live',
      notes = trim(coalesce(notes, '') || ' Manual-input MVP from 29 Nov 2026: owner logs it; source is the Elco admin dashboard.')
     where company_code = 'ELC' and collection_method ilike 'Manual entry%' and data_source ilike '%to be confirmed%';
    alter table public.os_kpis enable trigger user;
  end if;
end $$;

-- ── 7. GIF preparation pathway: Business owns it, Operations supports ────────────────────────────────────────────
do $$
declare tid text;
begin
  select id into tid from public.os_tasks where assignment_key = 'prj-2026-12:elco:6' and owner_person_id = 'PPL-0001';
  if tid is null or not exists (select 1 from public.os_people where id = 'PPL-0004') then return; end if;
  alter table public.os_tasks disable trigger user;
  update public.os_tasks set owner_person_id = 'PPL-0004', division_id = 'DIV-06',
    description = replace(description, 'Owner until the Learning work has a division: Arba.', 'Owner: Business (Shafira). Operations (Ren) supports with the session logistics and the applicant journey.')
   where id = tid;
  alter table public.os_tasks enable trigger user;
  insert into public.os_task_assignees (task_id, person_id) values (tid, 'PPL-0004') on conflict do nothing;
  if exists (select 1 from public.os_people where id = 'PPL-0007') then
    insert into public.os_task_assignees (task_id, person_id) values (tid, 'PPL-0007') on conflict do nothing;
  end if;
end $$;
