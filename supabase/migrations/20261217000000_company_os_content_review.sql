-- Company OS content workflow with review gates (founder brief, 29 Nov 2026). Additive and re-runnable.
--
-- One persistent record per piece of content: the content calendar item (os_campaign_items, Content ID MKT-NNNN, the
-- same ID the TPL-D23 Content Brief template and the Content Calendar use). This file adds the brief fields and a
-- workflow stage on that record, and the history around it:
--
--   draft → brief_review → (brief_revision → brief_review)* → brief_approved → assigned → in_production
--         → delivery_review → (delivery_revision → delivery_review)* → final_approved → scheduled → published
--   plus on_hold (and back), rejected, cancelled.
--
--   os_content_brief_versions  every submitted brief, frozen (a revision never overwrites a submitted version)
--   os_content_events          every step: who, when, from/to, round, comment
--   os_content_files           brief docs, references, working files, deliveries per round, final, publication proof
--
-- Every stage change goes through os_content_act(), which checks who may do it:
--   Marketing (writer, any Marketing member)  create, edit the draft, submit the brief
--   Marketing Manager (DIV-10 lead) or founder  approve / request revision / reject the brief, assign Creative,
--                                               approve / request revision / reject a delivery, allow extra rounds
--   Creative (assigned PIC or DIV-04 member)    start production, upload files, submit a delivery
--   Growth (DIV-03 member or assigned PIC)      assign the distribution PIC, schedule, publish (proof required)
-- Creative gets two revision rounds by default (revision_limit, changeable by the Marketing Manager).
-- The calendar status follows the stage. Items created before this file (stage null) are unaffected.

alter table public.os_campaign_items add column if not exists workflow_stage text;
alter table public.os_campaign_items add column if not exists pillar_id bigint references public.os_content_pillars (id) on delete set null;
alter table public.os_campaign_items add column if not exists content_type text;
alter table public.os_campaign_items add column if not exists key_message text check (key_message is null or length(key_message) <= 1000);
alter table public.os_campaign_items add column if not exists hook text check (hook is null or length(hook) <= 500);
alter table public.os_campaign_items add column if not exists copy_direction text check (copy_direction is null or length(copy_direction) <= 8000);
alter table public.os_campaign_items add column if not exists visual_direction text check (visual_direction is null or length(visual_direction) <= 4000);
alter table public.os_campaign_items add column if not exists reference_links text check (reference_links is null or length(reference_links) <= 3000);
alter table public.os_campaign_items add column if not exists required_assets text check (required_assets is null or length(required_assets) <= 2000);
alter table public.os_campaign_items add column if not exists caption text check (caption is null or length(caption) <= 5000);
alter table public.os_campaign_items add column if not exists account_handles text check (account_handles is null or length(account_handles) <= 200);
alter table public.os_campaign_items add column if not exists creative_person_id text references public.os_people (id) on delete set null;
alter table public.os_campaign_items add column if not exists creative_due date;
alter table public.os_campaign_items add column if not exists growth_person_id text references public.os_people (id) on delete set null;
alter table public.os_campaign_items add column if not exists brief_version int not null default 0;
alter table public.os_campaign_items add column if not exists delivery_round int not null default 0;
alter table public.os_campaign_items add column if not exists revision_limit int not null default 2;
alter table public.os_campaign_items add column if not exists drive_folder_id text;
alter table public.os_campaign_items add column if not exists drive_folder_url text;
alter table public.os_campaign_items add column if not exists drive_folder_name text;
alter table public.os_campaign_items add column if not exists brief_doc_url text;
alter table public.os_campaign_items add column if not exists figma_url text check (figma_url is null or figma_url ~ '^https://');
alter table public.os_campaign_items add column if not exists stage_changed_at timestamptz;
alter table public.os_campaign_items add column if not exists hold_from text;
do $$ begin
  alter table public.os_campaign_items drop constraint if exists os_campaign_items_stage_check;
  alter table public.os_campaign_items add constraint os_campaign_items_stage_check check (workflow_stage is null or workflow_stage in
    ('draft', 'brief_review', 'brief_revision', 'brief_approved', 'assigned', 'in_production', 'delivery_review', 'delivery_revision',
     'final_approved', 'scheduled', 'published', 'on_hold', 'rejected', 'cancelled'));
  alter table public.os_campaign_items drop constraint if exists os_campaign_items_revision_limit_check;
  alter table public.os_campaign_items add constraint os_campaign_items_revision_limit_check check (revision_limit between 0 and 10);
end $$;
create index if not exists os_campaign_items_stage_idx on public.os_campaign_items (workflow_stage) where workflow_stage is not null;

-- Writable brief fields (the draft). Stage, people, rounds and Drive fields move only through os_content_act / routes.
grant insert (pillar_id, content_type, key_message, hook, copy_direction, visual_direction, reference_links, required_assets, caption, account_handles, figma_url),
      update (pillar_id, content_type, key_message, hook, copy_direction, visual_direction, reference_links, required_assets, caption, account_handles, figma_url)
  on public.os_campaign_items to authenticated;

create table if not exists public.os_content_brief_versions (
  id            bigint generated always as identity primary key,
  item_id       text not null references public.os_campaign_items (id) on delete cascade,
  version       int not null,
  snapshot      jsonb not null,
  submitted_by  text references public.os_people (id),
  submitted_at  timestamptz not null default now(),
  decision      text check (decision is null or decision in ('approved', 'revision_requested', 'rejected')),
  decided_by    text references public.os_people (id),
  decided_at    timestamptz,
  comment       text check (comment is null or length(comment) <= 5000),
  doc_url       text,
  unique (item_id, version)
);
create table if not exists public.os_content_events (
  id               bigint generated always as identity primary key,
  item_id          text not null references public.os_campaign_items (id) on delete cascade,
  at               timestamptz not null default now(),
  actor_person_id  text references public.os_people (id),
  action           text not null,
  from_stage       text,
  to_stage         text,
  round            int,
  comment          text check (comment is null or length(comment) <= 5000)
);
create index if not exists os_content_events_item_idx on public.os_content_events (item_id, at);
create table if not exists public.os_content_files (
  id              bigint generated always as identity primary key,
  item_id         text not null references public.os_campaign_items (id) on delete cascade,
  kind            text not null check (kind in ('brief', 'reference', 'working', 'delivery', 'proof')),
  round           int not null default 0,
  drive_file_id   text,
  url             text not null check (url ~ '^https://'),
  file_name       text not null check (length(file_name) <= 300),
  mime_type       text,
  size_bytes      bigint,
  note            text check (note is null or length(note) <= 2000),
  uploaded_by     text references public.os_people (id),
  uploaded_at     timestamptz not null default now(),
  is_final        boolean not null default false
);
create index if not exists os_content_files_item_idx on public.os_content_files (item_id, kind, round);

do $$
declare t text;
begin
  foreach t in array array['os_content_brief_versions', 'os_content_events', 'os_content_files'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (exists (select 1 from public.os_campaign_items c where c.id = item_id))', t || '_read', t);
  end loop;
end $$;

-- The people around a content item can see it, whatever its division (the Creative and Growth PICs work on Marketing's
-- record). Added to the existing read rules; nothing is taken away.
drop policy if exists os_campaign_items_read_pics on public.os_campaign_items;
create policy os_campaign_items_read_pics on public.os_campaign_items for select to authenticated
  using (public.os_is_staff() and workflow_stage is not null and public.os_current_person() in (creative_person_id, growth_person_id, creator_person_id, reviewer_person_id, owner_person_id));

-- ── Roles ──────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.os_content_is_mkt_manager() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_is_founder() or public.os_workspace_lead('DIV-10')
$$;
create or replace function public.os_content_role(p_item text) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare c public.os_campaign_items; me text := public.os_current_person(); r text[] := '{}';
begin
  if me is null or not public.os_is_staff() then return r; end if;
  select * into c from public.os_campaign_items where id = p_item;
  if c.id is null then return r; end if;
  if public.os_is_founder() then r := r || 'founder'::text; end if;
  if public.os_content_is_mkt_manager() or c.reviewer_person_id = me then r := r || 'reviewer'::text; end if;
  if c.creator_person_id = me or c.owner_person_id = me or public.os_workspace_access('DIV-10', 'edit') then r := r || 'marketing'::text; end if;
  if c.creative_person_id = me or public.os_workspace_access('DIV-04', 'edit') then r := r || 'creative'::text; end if;
  if c.growth_person_id = me or public.os_workspace_access('DIV-03', 'edit') then r := r || 'growth'::text; end if;
  return r;
end $$;
grant execute on function public.os_content_is_mkt_manager() to authenticated;
grant execute on function public.os_content_role(text) to authenticated;

-- The calendar status that matches a stage.
create or replace function public.os_content_status_for(p_stage text) returns text
language sql immutable as $$
  select case p_stage
    when 'draft' then 'Idea' when 'brief_review' then 'Planned' when 'brief_revision' then 'Planned' when 'brief_approved' then 'Planned'
    when 'assigned' then 'In production' when 'in_production' then 'In production' when 'delivery_review' then 'In review'
    when 'delivery_revision' then 'In production' when 'final_approved' then 'Ready to publish' when 'scheduled' then 'Ready to publish'
    when 'published' then 'Published' when 'rejected' then 'Cancelled' when 'cancelled' then 'Cancelled' else null end
$$;

-- Stage and the workflow columns move only inside os_content_act (os.content_flow), for everyone. Status of a workflow
-- item follows its stage. Brief fields can be edited only while the brief is a draft or being revised (Marketing),
-- or by the Marketing Manager.
create or replace function public.os_campaign_items_flow_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare flow boolean := coalesce(current_setting('os.content_flow', true), '') = '1';
begin
  if tg_op = 'INSERT' then
    if not flow then
      new.workflow_stage := null; new.brief_version := 0; new.delivery_round := 0; new.revision_limit := 2;
      new.creative_person_id := null; new.creative_due := null; new.growth_person_id := null; new.hold_from := null;
      new.drive_folder_id := null; new.drive_folder_url := null; new.drive_folder_name := null; new.brief_doc_url := null;
    end if;
    return new;
  end if;
  if not flow then
    new.workflow_stage := old.workflow_stage; new.brief_version := old.brief_version; new.delivery_round := old.delivery_round;
    new.revision_limit := old.revision_limit; new.creative_person_id := old.creative_person_id; new.creative_due := old.creative_due;
    new.growth_person_id := old.growth_person_id; new.hold_from := old.hold_from; new.stage_changed_at := old.stage_changed_at;
    new.drive_folder_id := old.drive_folder_id; new.drive_folder_url := old.drive_folder_url; new.drive_folder_name := old.drive_folder_name;
    new.brief_doc_url := old.brief_doc_url;
    if old.workflow_stage is not null then
      if new.status is distinct from old.status then
        raise exception 'This content follows the review workflow: use its actions (submit, approve, deliver, publish) to change the status' using errcode = '23514';
      end if;
      if new.published_link is distinct from old.published_link or new.actual_publish_date is distinct from old.actual_publish_date then
        raise exception 'Publish it with the Publish action and the proof link' using errcode = '23514';
      end if;
      if old.workflow_stage not in ('draft', 'brief_revision') and not public.os_content_is_mkt_manager()
         and (new.title, new.objective, new.audience, new.key_message, new.hook, new.copy_direction, new.visual_direction, new.reference_links, new.required_assets, new.call_to_action, new.channel, new.format, new.content_type, new.pillar_id)
             is distinct from (old.title, old.objective, old.audience, old.key_message, old.hook, old.copy_direction, old.visual_direction, old.reference_links, old.required_assets, old.call_to_action, old.channel, old.format, old.content_type, old.pillar_id) then
        raise exception 'The brief is locked while it is in review or production. Ask the Marketing Manager to request a revision' using errcode = '23514';
      end if;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.os_campaign_items_flow_guard() from public, anon, authenticated;
drop trigger if exists os_campaign_items_d_flow on public.os_campaign_items;
create trigger os_campaign_items_d_flow before insert or update on public.os_campaign_items for each row execute function public.os_campaign_items_flow_guard();

create or replace function public.os_content_flow(p_on boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin perform set_config('os.content_flow', case when p_on then '1' else '' end, true); end $$;
revoke all on function public.os_content_flow(boolean) from public, anon, authenticated;

create or replace function public.os_content_log(p_item text, p_action text, p_from text, p_to text, p_round int, p_comment text) returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.os_content_events (item_id, actor_person_id, action, from_stage, to_stage, round, comment)
  values (p_item, public.os_current_person(), p_action, p_from, p_to, p_round, nullif(trim(coalesce(p_comment, '')), ''))
$$;
revoke all on function public.os_content_log(text, text, text, text, int, text) from public, anon, authenticated;

create or replace function public.os_content_tell(p_person text, p_item text, p_title text, p_body text, p_key text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.os_notify(p_person, 'request_update', 'campaign', p_item, p_title, p_body, p_key);
exception when others then null;
end $$;
revoke all on function public.os_content_tell(text, text, text, text, text) from public, anon, authenticated;

-- ── Create ─────────────────────────────────────────────────────────────────────────────────────────────────────────
-- A Marketing member starts a brief: a draft content item in the Marketing division.
create or replace function public.os_content_create(p_company text, p_title text, p jsonb default '{}'::jsonb) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare me text := public.os_current_person(); nid text; mgr text;
begin
  if me is null or not public.os_is_staff() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not (public.os_is_founder() or public.os_workspace_access('DIV-10', 'edit')) then raise exception 'Only Marketing can start a content brief' using errcode = '42501'; end if;
  if p_company not in ('IEL', 'ELC', 'HQ') then raise exception 'Choose IELSco, Elco AI or HQ' using errcode = '22023'; end if;
  if length(trim(coalesce(p_title, ''))) < 3 then raise exception 'Give the content a working title (at least 3 characters)' using errcode = '22023'; end if;
  select coalesce(d.owner_person_id, (select pd.person_id from public.os_person_divisions pd where pd.division_id = 'DIV-10' and pd.is_manager order by pd.person_id limit 1)) into mgr from public.os_divisions d where d.id = 'DIV-10';
  perform public.os_content_flow(true);
  insert into public.os_campaign_items (company_code, division_id, title, status, workflow_stage, stage_changed_at, creator_person_id, owner_person_id, reviewer_person_id,
    related_project_id, campaign_id, campaign, pillar_id, channel, format, content_type, objective, audience, planned_publish_date, call_to_action, sensitivity)
  values (p_company, 'DIV-10', trim(p_title), 'Idea', 'draft', now(), coalesce(nullif(p ->> 'writer', ''), me), coalesce(nullif(p ->> 'writer', ''), me), coalesce(nullif(p ->> 'reviewer', ''), mgr),
    nullif(p ->> 'project_id', ''), nullif(p ->> 'campaign_id', ''), nullif(p ->> 'campaign', ''), nullif(p ->> 'pillar_id', '')::bigint, nullif(p ->> 'channel', ''),
    nullif(p ->> 'format', ''), nullif(p ->> 'content_type', ''), nullif(p ->> 'objective', ''), nullif(p ->> 'audience', ''), nullif(p ->> 'publish_date', '')::date,
    nullif(p ->> 'cta', ''), 'Internal')
  returning id into nid;
  perform public.os_content_flow(false);
  perform public.os_content_log(nid, 'created', null, 'draft', 0, null);
  return nid;
end $$;
revoke all on function public.os_content_create(text, text, jsonb) from public, anon;
grant execute on function public.os_content_create(text, text, jsonb) to authenticated;

-- ── The workflow ───────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.os_content_act(p_item text, p_action text, p_comment text default null, p jsonb default '{}'::jsonb) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare me text := public.os_current_person(); c public.os_campaign_items; roles text[]; nxt text; v int; files int; used int; who text; due date;
        snap jsonb; link text;
begin
  if me is null or not public.os_is_staff() then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into c from public.os_campaign_items where id = p_item for update;
  if c.id is null or c.workflow_stage is null then raise exception 'This content item is not in the review workflow' using errcode = 'P0002'; end if;
  roles := public.os_content_role(c.id);
  nxt := null;

  if p_action = 'submit_brief' then
    if not ('marketing' = any (roles)) then raise exception 'Only Marketing can submit the brief' using errcode = '42501'; end if;
    if c.workflow_stage not in ('draft', 'brief_revision') then raise exception 'The brief can be submitted from Draft or Revision only' using errcode = '22023'; end if;
    if coalesce(trim(c.objective), '') = '' or coalesce(trim(c.key_message), '') = '' or coalesce(trim(c.audience), '') = '' or c.channel is null or c.planned_publish_date is null then
      raise exception 'Fill in the objective, audience, key message, platform and publication date before submitting' using errcode = '22023';
    end if;
    v := c.brief_version + 1;
    snap := to_jsonb(c) - array['status', 'workflow_stage', 'stage_changed_at', 'updated_at', 'brief_version', 'delivery_round'];
    insert into public.os_content_brief_versions (item_id, version, snapshot, submitted_by, doc_url) values (c.id, v, snap, me, nullif(p ->> 'doc_url', ''));
    nxt := 'brief_review';
    perform public.os_content_flow(true);
    update public.os_campaign_items set workflow_stage = nxt, status = public.os_content_status_for(nxt), brief_version = v, stage_changed_at = now() where id = c.id;
    perform public.os_content_log(c.id, 'brief_submitted', c.workflow_stage, nxt, v, p_comment);
    perform public.os_content_tell(c.reviewer_person_id, c.id, 'Brief to review: ' || c.title, 'Version ' || v || ' submitted.', 'content:' || c.id || ':brief:' || v);

  elsif p_action in ('approve_brief', 'revise_brief', 'reject') and c.workflow_stage = 'brief_review' then
    if not ('reviewer' = any (roles)) then raise exception 'Only the Marketing Manager can review the brief' using errcode = '42501'; end if;
    if me = c.creator_person_id and not public.os_is_founder() then raise exception 'You can''t review your own brief' using errcode = '42501'; end if;
    if p_action <> 'approve_brief' and coalesce(trim(p_comment), '') = '' then raise exception 'Say what needs to change, or why it is rejected' using errcode = '22023'; end if;
    nxt := case p_action when 'approve_brief' then 'brief_approved' when 'revise_brief' then 'brief_revision' else 'rejected' end;
    update public.os_content_brief_versions set decision = case p_action when 'approve_brief' then 'approved' when 'revise_brief' then 'revision_requested' else 'rejected' end,
           decided_by = me, decided_at = now(), comment = nullif(trim(coalesce(p_comment, '')), '') where item_id = c.id and version = c.brief_version;
    perform public.os_content_flow(true);
    update public.os_campaign_items set workflow_stage = nxt, status = public.os_content_status_for(nxt), stage_changed_at = now() where id = c.id;
    perform public.os_content_log(c.id, p_action, c.workflow_stage, nxt, c.brief_version, p_comment);
    perform public.os_content_tell(c.creator_person_id, c.id, case p_action when 'approve_brief' then 'Brief approved: ' when 'revise_brief' then 'Brief revision requested: ' else 'Brief rejected: ' end || c.title, left(coalesce(p_comment, ''), 300), 'content:' || c.id || ':' || p_action || ':' || c.brief_version);

  elsif p_action = 'assign_creative' then
    if not ('reviewer' = any (roles)) then raise exception 'Only the Marketing Manager assigns Creative' using errcode = '42501'; end if;
    if c.workflow_stage not in ('brief_approved', 'assigned') then raise exception 'Approve the brief before assigning Creative' using errcode = '22023'; end if;
    who := nullif(p ->> 'creative', ''); due := nullif(p ->> 'due', '')::date;
    if who is null or not exists (select 1 from public.os_people where id = who and status in ('active', 'onboarding') and org_role <> 'guest') then raise exception 'Choose the Creative PIC' using errcode = '22023'; end if;
    if due is null then raise exception 'Set the deadline for Creative' using errcode = '22023'; end if;
    nxt := 'assigned';
    perform public.os_content_flow(true);
    update public.os_campaign_items set workflow_stage = nxt, status = public.os_content_status_for(nxt), creative_person_id = who, creative_due = due, production_deadline = due, stage_changed_at = now() where id = c.id;
    perform public.os_content_log(c.id, 'creative_assigned', c.workflow_stage, nxt, null, coalesce(p_comment, '') || ' (' || who || ', due ' || due || ')');
    perform public.os_content_tell(who, c.id, 'New Creative assignment: ' || c.title, 'Due ' || due || '.', 'content:' || c.id || ':assigned:' || who || ':' || due);

  elsif p_action = 'start_production' then
    if not ('creative' = any (roles)) then raise exception 'Only Creative can start production' using errcode = '42501'; end if;
    if c.workflow_stage not in ('assigned', 'delivery_revision') then raise exception 'Production starts from an assignment or a revision request' using errcode = '22023'; end if;
    nxt := 'in_production';
    perform public.os_content_flow(true);
    update public.os_campaign_items set workflow_stage = nxt, status = public.os_content_status_for(nxt), delivery_round = greatest(delivery_round, 1), stage_changed_at = now() where id = c.id;
    perform public.os_content_log(c.id, 'production_started', c.workflow_stage, nxt, greatest(c.delivery_round, 1), p_comment);

  elsif p_action = 'submit_delivery' then
    if not ('creative' = any (roles)) then raise exception 'Only Creative can submit a delivery' using errcode = '42501'; end if;
    if c.workflow_stage not in ('in_production', 'assigned', 'delivery_revision') then raise exception 'Nothing to deliver at this stage' using errcode = '22023'; end if;
    v := greatest(c.delivery_round, 1);
    select count(*) into files from public.os_content_files where item_id = c.id and kind = 'delivery' and round = v;
    if files = 0 then raise exception 'Upload the deliverables for round % first', v using errcode = '22023'; end if;
    nxt := 'delivery_review';
    perform public.os_content_flow(true);
    update public.os_campaign_items set workflow_stage = nxt, status = public.os_content_status_for(nxt), delivery_round = v, stage_changed_at = now() where id = c.id;
    perform public.os_content_log(c.id, 'delivery_submitted', c.workflow_stage, nxt, v, p_comment);
    perform public.os_content_tell(c.reviewer_person_id, c.id, 'Delivery to review: ' || c.title, 'Round ' || v || ', ' || files || ' file(s).', 'content:' || c.id || ':delivery:' || v);

  elsif p_action in ('approve_delivery', 'revise_delivery', 'reject') and c.workflow_stage = 'delivery_review' then
    if not ('reviewer' = any (roles)) then raise exception 'Only the Marketing Manager reviews deliveries' using errcode = '42501'; end if;
    if p_action <> 'approve_delivery' and coalesce(trim(p_comment), '') = '' then raise exception 'Say what needs to change, or why it is rejected' using errcode = '22023'; end if;
    if p_action = 'revise_delivery' then
      used := c.delivery_round;                          -- rounds so far; revisions used = rounds - 1
      if used - 1 >= c.revision_limit then
        raise exception 'This content has used its % revision round(s). The Marketing Manager can allow another round first', c.revision_limit using errcode = '22023';
      end if;
      nxt := 'delivery_revision';
      perform public.os_content_flow(true);
      update public.os_campaign_items set workflow_stage = nxt, status = public.os_content_status_for(nxt), delivery_round = c.delivery_round + 1, stage_changed_at = now() where id = c.id;
      perform public.os_content_log(c.id, 'delivery_revision_requested', c.workflow_stage, nxt, c.delivery_round, p_comment);
      perform public.os_content_tell(c.creative_person_id, c.id, 'Revision requested: ' || c.title, left(p_comment, 300), 'content:' || c.id || ':revise:' || c.delivery_round);
    elsif p_action = 'approve_delivery' then
      nxt := 'final_approved';
      perform public.os_content_flow(true);
      update public.os_content_files set is_final = true where item_id = c.id and kind = 'delivery' and round = c.delivery_round;
      select coalesce(d.owner_person_id, (select pd.person_id from public.os_person_divisions pd where pd.division_id = 'DIV-03' and pd.is_manager order by pd.person_id limit 1)) into who from public.os_divisions d where d.id = 'DIV-03';
      update public.os_campaign_items set workflow_stage = nxt, status = public.os_content_status_for(nxt), growth_person_id = coalesce(growth_person_id, who), stage_changed_at = now() where id = c.id;
      perform public.os_content_log(c.id, 'final_approved', c.workflow_stage, nxt, c.delivery_round, p_comment);
      perform public.os_content_tell(c.creative_person_id, c.id, 'Final approved: ' || c.title, null, 'content:' || c.id || ':final');
      perform public.os_content_tell(coalesce(c.growth_person_id, who), c.id, 'Ready to distribute: ' || c.title, 'Publish date ' || coalesce(c.planned_publish_date::text, 'not set') || '.', 'content:' || c.id || ':growth');
    else
      nxt := 'rejected';
      perform public.os_content_flow(true);
      update public.os_campaign_items set workflow_stage = nxt, status = public.os_content_status_for(nxt), stage_changed_at = now() where id = c.id;
      perform public.os_content_log(c.id, 'rejected', c.workflow_stage, nxt, c.delivery_round, p_comment);
      perform public.os_content_tell(c.creative_person_id, c.id, 'Delivery rejected: ' || c.title, left(p_comment, 300), 'content:' || c.id || ':rejected');
    end if;

  elsif p_action = 'allow_round' then
    if not ('reviewer' = any (roles)) then raise exception 'Only the Marketing Manager can allow more revision rounds' using errcode = '42501'; end if;
    v := coalesce(nullif(p ->> 'limit', '')::int, c.revision_limit + 1);
    if v < 0 or v > 10 then raise exception 'Choose between 0 and 10 revision rounds' using errcode = '22023'; end if;
    perform public.os_content_flow(true);
    update public.os_campaign_items set revision_limit = v where id = c.id;
    perform public.os_content_log(c.id, 'revision_limit_changed', c.workflow_stage, c.workflow_stage, c.delivery_round, 'Revision rounds: ' || c.revision_limit || ' → ' || v || coalesce('. ' || nullif(trim(coalesce(p_comment, '')), ''), ''));
    nxt := c.workflow_stage;

  elsif p_action = 'assign_growth' then
    if not ('growth' = any (roles) or 'reviewer' = any (roles)) then raise exception 'Only Growth or the Marketing Manager can assign distribution' using errcode = '42501'; end if;
    who := nullif(p ->> 'growth', '');
    if who is null or not exists (select 1 from public.os_people where id = who and status in ('active', 'onboarding') and org_role <> 'guest') then raise exception 'Choose the distribution PIC' using errcode = '22023'; end if;
    perform public.os_content_flow(true);
    update public.os_campaign_items set growth_person_id = who where id = c.id;
    perform public.os_content_log(c.id, 'growth_assigned', c.workflow_stage, c.workflow_stage, null, who);
    perform public.os_content_tell(who, c.id, 'Distribution assigned: ' || c.title, null, 'content:' || c.id || ':growth:' || who);
    nxt := c.workflow_stage;

  elsif p_action = 'schedule' then
    if not ('growth' = any (roles)) then raise exception 'Only Growth schedules publication' using errcode = '42501'; end if;
    if c.workflow_stage not in ('final_approved', 'scheduled') then raise exception 'Only final approved content can be scheduled' using errcode = '22023'; end if;
    due := coalesce(nullif(p ->> 'date', '')::date, c.planned_publish_date);
    if due is null then raise exception 'Set the publication date' using errcode = '22023'; end if;
    nxt := 'scheduled';
    perform public.os_content_flow(true);
    update public.os_campaign_items set workflow_stage = nxt, status = public.os_content_status_for(nxt), planned_publish_date = due, growth_person_id = coalesce(growth_person_id, me), stage_changed_at = now() where id = c.id;
    perform public.os_content_log(c.id, 'scheduled', c.workflow_stage, nxt, null, 'For ' || due || coalesce('. ' || nullif(trim(coalesce(p_comment, '')), ''), ''));

  elsif p_action = 'publish' then
    if not ('growth' = any (roles)) then raise exception 'Only Growth marks content published' using errcode = '42501'; end if;
    if c.workflow_stage not in ('final_approved', 'scheduled') then raise exception 'Only final approved content can be published' using errcode = '22023'; end if;
    link := nullif(trim(coalesce(p ->> 'url', '')), '');
    if link is null or link !~ '^https://' then raise exception 'Add the live post link (https://…) as proof' using errcode = '22023'; end if;
    nxt := 'published';
    perform public.os_content_flow(true);
    update public.os_campaign_items set workflow_stage = nxt, status = public.os_content_status_for(nxt), published_link = link,
      actual_publish_date = coalesce(nullif(p ->> 'date', '')::date, (now() at time zone 'Asia/Jakarta')::date), growth_person_id = coalesce(growth_person_id, me), stage_changed_at = now() where id = c.id;
    insert into public.os_content_files (item_id, kind, round, url, file_name, uploaded_by) values (c.id, 'proof', 0, link, 'Live post', me);
    perform public.os_content_log(c.id, 'published', c.workflow_stage, nxt, null, link);
    perform public.os_content_tell(c.reviewer_person_id, c.id, 'Published: ' || c.title, link, 'content:' || c.id || ':published');

  elsif p_action = 'hold' then
    if not ('reviewer' = any (roles)) then raise exception 'Only the Marketing Manager can put content on hold' using errcode = '42501'; end if;
    if c.workflow_stage in ('on_hold', 'published', 'rejected', 'cancelled') then raise exception 'This content can''t be put on hold now' using errcode = '22023'; end if;
    nxt := 'on_hold';
    perform public.os_content_flow(true);
    update public.os_campaign_items set workflow_stage = nxt, hold_from = c.workflow_stage, stage_changed_at = now() where id = c.id;
    perform public.os_content_log(c.id, 'on_hold', c.workflow_stage, nxt, null, p_comment);

  elsif p_action = 'resume' then
    if not ('reviewer' = any (roles)) then raise exception 'Only the Marketing Manager can resume it' using errcode = '42501'; end if;
    if c.workflow_stage <> 'on_hold' then raise exception 'It is not on hold' using errcode = '22023'; end if;
    nxt := coalesce(c.hold_from, 'draft');
    perform public.os_content_flow(true);
    update public.os_campaign_items set workflow_stage = nxt, status = public.os_content_status_for(nxt), hold_from = null, stage_changed_at = now() where id = c.id;
    perform public.os_content_log(c.id, 'resumed', 'on_hold', nxt, null, p_comment);

  elsif p_action = 'cancel' then
    if not ('reviewer' = any (roles) or (c.creator_person_id = me and c.workflow_stage in ('draft', 'brief_revision'))) then raise exception 'Only the Marketing Manager can cancel this' using errcode = '42501'; end if;
    if c.workflow_stage in ('published', 'cancelled') then raise exception 'Already closed' using errcode = '22023'; end if;
    if coalesce(trim(p_comment), '') = '' then raise exception 'Give the reason' using errcode = '22023'; end if;
    nxt := 'cancelled';
    perform public.os_content_flow(true);
    update public.os_campaign_items set workflow_stage = nxt, status = public.os_content_status_for(nxt), stage_changed_at = now() where id = c.id;
    perform public.os_content_log(c.id, 'cancelled', c.workflow_stage, nxt, null, p_comment);

  elsif p_action = 'note' then
    if cardinality(roles) = 0 then raise exception 'Not allowed' using errcode = '42501'; end if;
    if coalesce(trim(p_comment), '') = '' then raise exception 'Write the note' using errcode = '22023'; end if;
    perform public.os_content_log(c.id, 'note', c.workflow_stage, c.workflow_stage, c.delivery_round, p_comment);
    nxt := c.workflow_stage;

  else
    raise exception 'That step isn''t possible at this stage' using errcode = '22023';
  end if;

  perform public.os_content_flow(false);
  return nxt;
end $$;
revoke all on function public.os_content_act(text, text, text, jsonb) from public, anon;
grant execute on function public.os_content_act(text, text, text, jsonb) to authenticated;

-- Server routes (service role) record Drive folders, brief docs and uploaded files after checking the caller.
create or replace function public.os_content_set_drive(p_item text, p_folder_id text, p_folder_url text, p_folder_name text, p_brief_url text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.os_content_flow(true);
  update public.os_campaign_items set drive_folder_id = coalesce(p_folder_id, drive_folder_id), drive_folder_url = coalesce(p_folder_url, drive_folder_url),
    drive_folder_name = coalesce(p_folder_name, drive_folder_name), brief_doc_url = coalesce(p_brief_url, brief_doc_url) where id = p_item;
  perform public.os_content_flow(false);
end $$;
revoke all on function public.os_content_set_drive(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.os_content_set_drive(text, text, text, text, text) to service_role;

-- The tracker: one row per workflow item with the next action, counted as the caller (RLS applies).
create or replace view public.os_content_tracker with (security_invoker = true) as
select c.id, c.title, c.company_code, c.related_project_id as project_id, c.campaign, c.campaign_id, c.pillar_id, c.channel, c.format, c.content_type,
       c.workflow_stage, c.status, c.creator_person_id, c.reviewer_person_id, c.creative_person_id, c.growth_person_id, c.creative_due,
       c.planned_publish_date, c.actual_publish_date, c.published_link, c.brief_version, c.delivery_round, c.revision_limit, c.brief_doc_url,
       c.drive_folder_url, c.stage_changed_at, c.updated_at,
       case c.workflow_stage
         when 'draft' then 'Marketing: finish and submit the brief' when 'brief_review' then 'Marketing Manager: review the brief'
         when 'brief_revision' then 'Marketing: revise and resubmit the brief' when 'brief_approved' then 'Marketing Manager: assign Creative'
         when 'assigned' then 'Creative: start production' when 'in_production' then 'Creative: upload and submit the delivery'
         when 'delivery_review' then 'Marketing Manager: review the delivery' when 'delivery_revision' then 'Creative: upload the revision'
         when 'final_approved' then 'Growth: schedule and publish' when 'scheduled' then 'Growth: publish with proof'
         when 'on_hold' then 'On hold' else '—' end as next_action,
       (select f.url from public.os_content_files f where f.item_id = c.id and f.kind = 'delivery' order by f.round desc, f.id desc limit 1) as latest_file_url
from public.os_campaign_items c
where c.workflow_stage is not null;
grant select on public.os_content_tracker to authenticated;
