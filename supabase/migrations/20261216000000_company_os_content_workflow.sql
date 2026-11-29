-- Company OS content workflow: Marketing brief → Creative production → Growth distribution → publication proof →
-- archive, on shared records. Additive and re-runnable.
--
--   os_content_pillars        Marketing's pillars (brand, objective, audience, formats, platforms, frequency, projects)
--   os_content_requests       the content fields of a content-brief request (1:1 with os_requests) + its Drive folder
--   os_request_files          files Creative uploaded for a request, per round; the approved round is marked final
--   os_campaign_items.request_id  a calendar item points at its content request (one record, linked views)
--   os_partner_distributions  distribution asks to partners and creators (story, collab, feed, KOL, UGC) with proof
-- Drive writes happen in server routes with the connected account; the database stores ids and links only.

-- ── Pillars ────────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_content_pillars (
  id                  bigint generated always as identity primary key,
  company_code        text not null references public.os_companies (code),
  division_id         text not null default 'DIV-10' references public.os_divisions (id),
  brand               text not null check (brand in ('IELSco', 'Elco AI')),
  code                text not null check (code ~ '^[A-Z0-9-]{1,12}$'),
  name                text not null check (length(trim(name)) between 1 and 120),
  objective           text check (objective is null or length(objective) <= 1000),
  audience            text check (audience is null or length(audience) <= 500),
  formats             text[] not null default '{}',
  platforms           text[] not null default '{}',
  frequency_per_week  numeric check (frequency_per_week is null or (frequency_per_week >= 0 and frequency_per_week <= 21)),
  project_ids         text[] not null default '{}',
  active              boolean not null default true,
  sort                int not null default 0,
  sensitivity         text not null default 'Internal' check (sensitivity in ('Internal', 'Confidential')),
  owner_person_id     text references public.os_people (id) on delete set null,
  created_by          text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (brand, code)
);

-- ── Content request fields ─────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_content_requests (
  request_id          text primary key references public.os_requests (id) on delete cascade,
  project_id          text references public.os_projects (id) on delete set null,
  pillar_id           bigint references public.os_content_pillars (id) on delete set null,
  platform            text check (platform is null or platform in ('Instagram', 'TikTok', 'LinkedIn', 'YouTube', 'X', 'Website', 'WhatsApp', 'Email', 'Other')),
  content_type        text check (content_type is null or length(content_type) <= 80),
  publish_date        date,
  deliverables        text check (deliverables is null or length(deliverables) <= 1000),
  caption             text check (caption is null or length(caption) <= 5000),
  figma_url           text check (figma_url is null or figma_url ~ '^https://'),
  campaign_item_id    text references public.os_campaign_items (id) on delete set null,
  drive_folder_id     text,
  drive_folder_url    text,
  drive_folder_name   text,
  brief_doc_url       text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists os_content_requests_item_idx on public.os_content_requests (campaign_item_id) where campaign_item_id is not null;

create table if not exists public.os_request_files (
  id              bigint generated always as identity primary key,
  request_id      text not null references public.os_requests (id) on delete cascade,
  round           int not null check (round >= 1),
  drive_file_id   text not null,
  url             text not null check (url ~ '^https://'),
  file_name       text not null check (length(file_name) <= 300),
  mime_type       text,
  size_bytes      bigint,
  uploaded_by     text references public.os_people (id),
  uploaded_at     timestamptz not null default now(),
  is_final        boolean not null default false
);
create index if not exists os_request_files_req_idx on public.os_request_files (request_id, round);

alter table public.os_campaign_items add column if not exists request_id text references public.os_requests (id) on delete set null;
create index if not exists os_campaign_items_request_idx on public.os_campaign_items (request_id) where request_id is not null;
grant insert (request_id), update (request_id) on public.os_campaign_items to authenticated;

create table if not exists public.os_partner_distributions (
  id                bigint generated always as identity primary key,
  company_code      text not null references public.os_companies (code),
  division_id       text not null default 'DIV-03' references public.os_divisions (id),
  campaign_item_id  text references public.os_campaign_items (id) on delete set null,
  partnership_id    text references public.os_partnerships (id) on delete set null,
  creator_id        bigint references public.os_growth_creators (id) on delete set null,
  partner_name      text check (partner_name is null or length(partner_name) <= 200),
  kind              text not null default 'story' check (kind in ('story', 'feed', 'collab', 'kol', 'ugc', 'other')),
  requested_content text check (requested_content is null or length(requested_content) <= 1000),
  requested_date    date,
  status            text not null default 'requested' check (status in ('requested', 'confirmed', 'declined', 'published', 'cancelled')),
  owner_person_id   text references public.os_people (id) on delete set null,
  confirmed_on      date,
  proof_url         text check (proof_url is null or proof_url ~ '^https://'),
  notes             text check (notes is null or length(notes) <= 2000),
  sensitivity       text not null default 'Internal' check (sensitivity in ('Internal', 'Confidential')),
  created_by        text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (status <> 'published' or proof_url is not null)
);
create index if not exists os_partner_distributions_item_idx on public.os_partner_distributions (campaign_item_id);

-- ── Access ─────────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare t text;
begin
  -- Division-owned registers: same rules as the Growth registers (20261214000000).
  foreach t in array array['os_content_pillars', 'os_partner_distributions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.os_growth_touch()', t || '_touch', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.os_can_view(company_code, division_id, sensitivity, ''division'', division_id) or (public.os_is_staff() and owner_person_id = public.os_current_person()))', t || '_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.os_can_create(company_code, division_id, sensitivity))', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.os_can_edit(company_code, division_id, sensitivity, ''division'', division_id) or (public.os_is_staff() and owner_person_id = public.os_current_person())) with check (public.os_can_create(company_code, division_id, sensitivity) or (public.os_is_staff() and owner_person_id = public.os_current_person()))', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.os_can_edit(company_code, division_id, sensitivity, ''division'', division_id))', t || '_delete', t);
  end loop;
  -- Request-owned records: readable with the request; written by functions and the server routes only.
  foreach t in array array['os_content_requests', 'os_request_files'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
drop policy if exists os_content_requests_read on public.os_content_requests;
create policy os_content_requests_read on public.os_content_requests for select to authenticated using (exists (select 1 from public.os_requests r where r.id = request_id));
drop policy if exists os_request_files_read on public.os_request_files;
create policy os_request_files_read on public.os_request_files for select to authenticated using (exists (select 1 from public.os_requests r where r.id = request_id));

-- Who may shape a content request: the requester, its owner, the receiving workspace, or a founder.
create or replace function public.os_request_can_shape(p_request text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select public.os_is_founder() or r.requester_person_id = public.os_current_person() or r.owner_person_id = public.os_current_person()
                          or public.os_workspace_access(r.to_division_id, 'edit') or public.os_workspace_access(r.from_division_id, 'edit')
                   from public.os_requests r where r.id = p_request), false)
$$;
grant execute on function public.os_request_can_shape(text) to authenticated;

-- The content fields of a request, set by the people who shape it. Drive fields are only written by the server.
create or replace function public.os_content_request_set(p_request text, p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare ci text := nullif(p ->> 'campaign_item_id', '');
begin
  if not public.os_request_can_shape(p_request) then raise exception 'Only the requester, Creative or a founder can change this request' using errcode = '42501'; end if;
  insert into public.os_content_requests (request_id, project_id, pillar_id, platform, content_type, publish_date, deliverables, caption, figma_url, campaign_item_id)
  values (p_request, nullif(p ->> 'project_id', ''), nullif(p ->> 'pillar_id', '')::bigint, nullif(p ->> 'platform', ''), nullif(p ->> 'content_type', ''),
          nullif(p ->> 'publish_date', '')::date, nullif(p ->> 'deliverables', ''), nullif(p ->> 'caption', ''), nullif(p ->> 'figma_url', ''), ci)
  on conflict (request_id) do update set
    project_id = case when p ? 'project_id' then excluded.project_id else public.os_content_requests.project_id end,
    pillar_id = case when p ? 'pillar_id' then excluded.pillar_id else public.os_content_requests.pillar_id end,
    platform = case when p ? 'platform' then excluded.platform else public.os_content_requests.platform end,
    content_type = case when p ? 'content_type' then excluded.content_type else public.os_content_requests.content_type end,
    publish_date = case when p ? 'publish_date' then excluded.publish_date else public.os_content_requests.publish_date end,
    deliverables = case when p ? 'deliverables' then excluded.deliverables else public.os_content_requests.deliverables end,
    caption = case when p ? 'caption' then excluded.caption else public.os_content_requests.caption end,
    figma_url = case when p ? 'figma_url' then excluded.figma_url else public.os_content_requests.figma_url end,
    campaign_item_id = case when p ? 'campaign_item_id' then excluded.campaign_item_id else public.os_content_requests.campaign_item_id end,
    updated_at = now();
  -- Keep the calendar item pointing back at the request (one link, both directions).
  if ci is not null then update public.os_campaign_items set request_id = p_request where id = ci and request_id is distinct from p_request; end if;
end $$;
revoke all on function public.os_content_request_set(text, jsonb) from public, anon;
grant execute on function public.os_content_request_set(text, jsonb) to authenticated;

-- A person-wide signal from a server route (e.g. Creative uploaded a deliverable).
create or replace function public.os_task_signal_person_for(p_person text, p_signal text) returns int
language sql volatile security definer set search_path = '' as $$ select public.os_task_signal(p_person, p_signal) $$;
revoke all on function public.os_task_signal_person_for(text, text) from public, anon, authenticated;
grant execute on function public.os_task_signal_person_for(text, text) to service_role;

-- When the requester accepts the delivery (request closed), the files of the last round become the final version.
create or replace function public.os_requests_mark_final() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'closed' and old.status is distinct from 'closed' then
    update public.os_request_files set is_final = true
     where request_id = new.id and round = (select max(round) from public.os_request_files where request_id = new.id);
  end if;
  return null;
end $$;
revoke all on function public.os_requests_mark_final() from public, anon, authenticated;
drop trigger if exists os_requests_z_final on public.os_requests;
create trigger os_requests_z_final after update of status on public.os_requests for each row execute function public.os_requests_mark_final();

-- A new pillar is Marketing's planning work (auto-start signal 'content_pillar').
do $$ begin
  drop trigger if exists os_content_pillars_z_signal on public.os_content_pillars;
  create trigger os_content_pillars_z_signal after insert on public.os_content_pillars for each row execute function public.os_signal_trigger('content_pillar', 'created_by');
end $$;

-- ── Starting pillars, from strategy/content-pillars.md (frequencies are Marketing's to set: left empty) ─────────
insert into public.os_content_pillars (company_code, brand, code, name, objective, formats, platforms, sort, owner_person_id)
select v.company, v.brand, v.code, v.name, v.objective, v.formats, v.platforms, v.sort, (select id from public.os_people where id = 'PPL-0008')
from (values
  ('IEL', 'IELSco', 'A', 'Community & event stories', 'First-hand proof of what IELSco does', array['Event recap', 'Participant experience (with consent)', 'Partner activity'], array['Instagram', 'LinkedIn', 'Website'], 1),
  ('IEL', 'IELSco', 'B', 'Global opportunities', 'Help readers apply', array['Scholarship and programme guide (primary sources)'], array['Instagram', 'Website'], 2),
  ('IEL', 'IELSco', 'C', 'Practical English', 'Answer real learner questions', array['Grammar and word-choice guide', 'Interview English'], array['Instagram', 'TikTok', 'Website'], 3),
  ('IEL', 'IELSco', 'D', 'Community & connection', 'Why and how to learn with others', array['How-to guide', 'Cross-cultural piece'], array['Instagram', 'Website'], 4),
  ('ELC', 'Elco AI', 'A', 'Product explainers', 'Show what is real', array['Feature explainer', 'How-to'], array['Instagram', 'TikTok'], 1),
  ('ELC', 'Elco AI', 'B', 'Practice through games', 'Independent value', array['Game clip', 'Challenge'], array['TikTok', 'Instagram'], 2),
  ('ELC', 'Elco AI', 'C', 'Practical English', 'Speaking and vocabulary in context', array['Short lesson', 'Speaking prompt'], array['Instagram', 'TikTok'], 3),
  ('ELC', 'Elco AI', 'D', 'Product updates', 'Only shipped features', array['Changelog post'], array['Instagram', 'LinkedIn'], 4)
) v(company, brand, code, name, objective, formats, platforms, sort)
where exists (select 1 from public.os_divisions where id = 'DIV-10')
on conflict (brand, code) do nothing;
