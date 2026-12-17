-- Company OS division workflows (Dec 2026 redesign). Extends the existing registers instead of adding parallel ones:
--   Marketing/Growth/Creative: pillar versions and archive, the 7-day performance report lifecycle with configurable
--     targets, community distribution checklist, follower counts, monthly reports, experiments with a validity check.
--   Operations/People: shared speaker tracker (one record per person, outreach history per programme) with TOR links.
--   People: member goals; member stories and opportunities (existing site tables) gain the OS workflow fields;
--     IELS Circle programme sessions from the People Manager's concept (IEL-PLN-2026-004).
--   Business: the seven-stage partnership framework (Partnership Pipeline and Outreach Framework v1.0) on the existing
--     partnership records: fit score, status (active / nurture / closed), touches.
-- Idempotent. Depends on 20270110000000_company_os_org_access_history.sql.

create or replace function public.os_speakers_access(p_level text default 'view') returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_is_leadership() or public.os_workspace_access('DIV-02', p_level) or public.os_workspace_access('DIV-05', p_level)
      or (p_level = 'view' and public.os_workspace_access('DIV-06', 'view'))
$$;
revoke all on function public.os_speakers_access(text) from public, anon;
grant execute on function public.os_speakers_access(text) to authenticated;

-- ── Workflow history for the new registers (stage moves, reviews, shares). Finance/Legal keep os_record_events. ──
create table if not exists public.os_workflow_events (
  id              bigint generated always as identity primary key,
  entity_type     text not null check (entity_type in ('content_performance', 'speaker_approach', 'member_story', 'circle_session', 'monthly_report')),
  entity_id       text not null,
  at              timestamptz not null default now(),
  actor_person_id text,
  action          text not null check (length(action) between 2 and 60),
  from_status     text,
  to_status       text,
  note            text check (note is null or length(note) <= 500)
);
create index if not exists os_workflow_events_entity on public.os_workflow_events (entity_type, entity_id, at);
alter table public.os_workflow_events enable row level security;
revoke all on public.os_workflow_events from anon, authenticated;
grant select on public.os_workflow_events to authenticated;
grant all on public.os_workflow_events to service_role;
drop policy if exists os_workflow_events_read on public.os_workflow_events;
create policy os_workflow_events_read on public.os_workflow_events for select to authenticated using (
  public.os_is_leadership()
  or (entity_type = 'speaker_approach' and public.os_speakers_access('view'))
  or (entity_type <> 'speaker_approach' and public.os_is_staff()));

-- ════════════════════════════════════════ CONTENT ════════════════════════════════════════

-- ── Pillars: archive instead of delete, versions with effective dates ──────────────────────────────────────────────
alter table public.os_content_pillars add column if not exists description text check (description is null or length(description) <= 4000);
alter table public.os_content_pillars add column if not exists version int not null default 1;
alter table public.os_content_pillars add column if not exists effective_from date;
alter table public.os_content_pillars add column if not exists archived_at timestamptz;
alter table public.os_content_pillars add column if not exists archived_by text;
alter table public.os_content_pillars add column if not exists source_note text check (source_note is null or length(source_note) <= 500);
update public.os_content_pillars set effective_from = coalesce(effective_from, created_at::date) where effective_from is null;

create table if not exists public.os_content_pillar_versions (
  pillar_id    bigint not null references public.os_content_pillars (id) on delete cascade,
  version      int not null,
  snapshot     jsonb not null,
  valid_from   date,
  valid_to     date not null,
  changed_by   text,
  changed_at   timestamptz not null default now(),
  primary key (pillar_id, version)
);
alter table public.os_content_pillar_versions enable row level security;
revoke all on public.os_content_pillar_versions from anon, authenticated;
grant select on public.os_content_pillar_versions to authenticated;
grant all on public.os_content_pillar_versions to service_role;
drop policy if exists os_pillar_versions_read on public.os_content_pillar_versions;
create policy os_pillar_versions_read on public.os_content_pillar_versions for select to authenticated
  using (exists (select 1 from public.os_content_pillars p where p.id = pillar_id));

create or replace function public.os_content_pillar_version() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.name, new.code, coalesce(new.objective, ''), coalesce(new.audience, ''), coalesce(new.description, ''), coalesce(new.formats, '{}'), coalesce(new.platforms, '{}'))
     is distinct from (old.name, old.code, coalesce(old.objective, ''), coalesce(old.audience, ''), coalesce(old.description, ''), coalesce(old.formats, '{}'), coalesce(old.platforms, '{}')) then
    insert into public.os_content_pillar_versions (pillar_id, version, snapshot, valid_from, valid_to, changed_by)
    values (old.id, old.version, jsonb_build_object('name', old.name, 'code', old.code, 'objective', old.objective, 'audience', old.audience,
            'description', old.description, 'formats', old.formats, 'platforms', old.platforms), old.effective_from, (now() at time zone 'Asia/Jakarta')::date, public.os_current_person())
    on conflict do nothing;
    new.version := old.version + 1;
    new.effective_from := (now() at time zone 'Asia/Jakarta')::date;
  end if;
  if new.active is distinct from old.active then
    new.archived_at := case when new.active then null else now() end;
    new.archived_by := case when new.active then null else public.os_current_person() end;
  end if;
  return new;
end $$;
drop trigger if exists os_content_pillar_version on public.os_content_pillars;
create trigger os_content_pillar_version before update on public.os_content_pillars for each row execute function public.os_content_pillar_version();

-- A pillar that content already uses is archived, never deleted, so historical reports keep their labels.
create or replace function public.os_content_pillar_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.os_campaign_items c where c.pillar_id = old.id) then
    raise exception 'Content already uses this pillar. Archive it instead (it stays in history and reports).' using errcode = '23503';
  end if;
  return old;
end $$;
drop trigger if exists os_content_pillar_guard on public.os_content_pillars;
create trigger os_content_pillar_guard before delete on public.os_content_pillars for each row execute function public.os_content_pillar_guard();

-- Each content item remembers the pillar version it was planned under; the version is frozen once published.
alter table public.os_campaign_items add column if not exists pillar_version int;
create or replace function public.os_content_pillar_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.pillar_id is null then new.pillar_version := null;
  elsif tg_op = 'INSERT' or new.pillar_id is distinct from old.pillar_id or (new.pillar_version is null) then
    if tg_op = 'UPDATE' and old.workflow_stage = 'published' and new.pillar_id is not distinct from old.pillar_id then return new; end if;
    select p.version into new.pillar_version from public.os_content_pillars p where p.id = new.pillar_id;
  end if;
  return new;
end $$;
drop trigger if exists os_content_pillar_stamp on public.os_campaign_items;
create trigger os_content_pillar_stamp before insert or update of pillar_id on public.os_campaign_items for each row execute function public.os_content_pillar_stamp();
update public.os_campaign_items c set pillar_version = p.version from public.os_content_pillars p where p.id = c.pillar_id and c.pillar_version is null;

-- ── Results: the full metric set, source and evidence ──────────────────────────────────────────────────────────────
alter table public.os_content_results add column if not exists platform text check (platform is null or length(platform) <= 40);
alter table public.os_content_results add column if not exists likes int check (likes is null or likes between 0 and 100000000);
alter table public.os_content_results add column if not exists comments int check (comments is null or comments between 0 and 100000000);
alter table public.os_content_results add column if not exists shares int check (shares is null or shares between 0 and 100000000);
alter table public.os_content_results add column if not exists saves int check (saves is null or saves between 0 and 100000000);
alter table public.os_content_results add column if not exists impressions int check (impressions is null or impressions between 0 and 1000000000);
alter table public.os_content_results add column if not exists views int check (views is null or views between 0 and 1000000000);
alter table public.os_content_results add column if not exists profile_visits int check (profile_visits is null or profile_visits between 0 and 100000000);
alter table public.os_content_results add column if not exists follows int check (follows is null or follows between 0 and 10000000);
alter table public.os_content_results add column if not exists extra jsonb check (extra is null or jsonb_typeof(extra) = 'object');
alter table public.os_content_results add column if not exists source text not null default 'manual' check (source in ('platform_insights', 'manual', 'api', 'third_party'));
alter table public.os_content_results add column if not exists evidence_url text check (evidence_url is null or (evidence_url ~ '^https://' and length(evidence_url) <= 1000));
alter table public.os_content_results add column if not exists is_seven_day boolean not null default false;
grant insert (item_id, measured_on, reach, engagements, clicks, leads, insights_link, note, platform, likes, comments, shares, saves, impressions, views,
  profile_visits, follows, extra, source, evidence_url, is_seven_day) on public.os_content_results to authenticated;

-- ── The 7-day performance lifecycle ────────────────────────────────────────────────────────────────────────────────
-- published → awaiting_report (due 7 days after publication) → report_submitted → reviewed → insights_shared.
-- "Published" alone is never "done": the content tracker shows the item as open until the report is reviewed.
create table if not exists public.os_content_performance (
  item_id        text primary key references public.os_campaign_items (id) on delete cascade,
  published_on   date not null,
  due_on         date not null,
  status         text not null default 'awaiting_report' check (status in ('awaiting_report', 'report_submitted', 'reviewed', 'insights_shared')),
  result_id      bigint references public.os_content_results (id) on delete set null,
  target_likes   numeric,
  below_target   boolean,
  context_note   text check (context_note is null or length(context_note) <= 1000),
  submitted_by   text, submitted_at timestamptz,
  reviewed_by    text, reviewed_at timestamptz, review_note text check (review_note is null or length(review_note) <= 2000),
  shared_by      text, shared_at timestamptz, insight text check (insight is null or length(insight) <= 2000),
  updated_at     timestamptz not null default now()
);
create index if not exists os_content_perf_due on public.os_content_performance (status, due_on);
alter table public.os_content_performance enable row level security;
revoke all on public.os_content_performance from anon, authenticated;
grant select on public.os_content_performance to authenticated;
grant all on public.os_content_performance to service_role;
drop policy if exists os_content_perf_read on public.os_content_performance;
create policy os_content_perf_read on public.os_content_performance for select to authenticated
  using (exists (select 1 from public.os_campaign_items c where c.id = item_id));

create or replace function public.os_content_perf_open() returns trigger
language plpgsql security definer set search_path = '' as $$
declare d date;
begin
  if new.workflow_stage = 'published' and (tg_op = 'INSERT' or old.workflow_stage is distinct from 'published') then
    d := coalesce(new.actual_publish_date, (now() at time zone 'Asia/Jakarta')::date);
    insert into public.os_content_performance (item_id, published_on, due_on) values (new.id, d, d + 7)
    on conflict (item_id) do update set published_on = excluded.published_on, due_on = excluded.due_on
      where public.os_content_performance.status = 'awaiting_report';
  end if;
  return new;
end $$;
drop trigger if exists os_content_perf_open on public.os_campaign_items;
create trigger os_content_perf_open after insert or update of workflow_stage on public.os_campaign_items for each row execute function public.os_content_perf_open();
insert into public.os_content_performance (item_id, published_on, due_on)
select c.id, coalesce(c.actual_publish_date, c.updated_at::date), coalesce(c.actual_publish_date, c.updated_at::date) + 7
from public.os_campaign_items c where c.workflow_stage = 'published' on conflict do nothing;

-- A result marked as the 7-day report submits the report and compares likes with the target in force on that day.
create or replace function public.os_content_perf_from_result() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t numeric;
begin
  if new.is_seven_day then
    t := public.os_target('content_min_likes', coalesce(lower(new.platform), 'all'), new.measured_on);
    update public.os_content_performance set status = case when status = 'awaiting_report' then 'report_submitted' else status end,
      result_id = new.id, target_likes = t, below_target = case when t is null or new.likes is null then null else new.likes < t end,
      submitted_by = coalesce(new.recorded_by, public.os_current_person()), submitted_at = now(), updated_at = now()
    where item_id = new.item_id;
  end if;
  return new;
end $$;
drop trigger if exists os_content_perf_from_result on public.os_content_results;
create trigger os_content_perf_from_result after insert on public.os_content_results for each row execute function public.os_content_perf_from_result();

-- Review and share. Reviewers: Growth or Marketing managers and founders (any manager may correct). Sharing makes the
-- insight visible to Marketing and notifies the Marketing Manager. A below-target flag is context, not a penalty: a
-- reviewer records the context (format, reach, objective) next to it.
create or replace function public.os_content_perf_action(p_item text, p_action text, p_note text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.os_content_performance; me text := public.os_current_person(); c public.os_campaign_items; mkt text;
begin
  if me is null or not public.os_is_staff() then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into r from public.os_content_performance where item_id = p_item for update;
  if not found then raise exception 'This content has no performance report yet' using errcode = 'P0002'; end if;
  select * into c from public.os_campaign_items where id = p_item;
  if p_action = 'context' then
    if not (public.os_is_leadership() or public.os_workspace_access('DIV-03', 'edit') or c.growth_person_id = me) then raise exception 'Not allowed' using errcode = '42501'; end if;
    update public.os_content_performance set context_note = left(trim(coalesce(p_note, '')), 1000), updated_at = now() where item_id = p_item;
  elsif p_action = 'review' then
    if not (public.os_is_leadership() or public.os_workspace_lead('DIV-03') or public.os_workspace_lead('DIV-10')) then raise exception 'Only a manager or founder reviews performance reports' using errcode = '42501'; end if;
    if r.status <> 'report_submitted' then raise exception 'Submit the 7-day report first' using errcode = '22023'; end if;
    update public.os_content_performance set status = 'reviewed', reviewed_by = me, reviewed_at = now(), review_note = nullif(left(trim(coalesce(p_note, '')), 2000), ''), updated_at = now() where item_id = p_item;
  elsif p_action = 'share' then
    if not (public.os_is_leadership() or public.os_workspace_access('DIV-03', 'edit')) then raise exception 'Not allowed' using errcode = '42501'; end if;
    if r.status not in ('reviewed', 'report_submitted') then raise exception 'Review the report before sharing insights' using errcode = '22023'; end if;
    if length(trim(coalesce(p_note, ''))) < 10 then raise exception 'Write the insight for Marketing' using errcode = '22023'; end if;
    update public.os_content_performance set status = 'insights_shared', insight = left(trim(p_note), 2000), shared_by = me, shared_at = now(),
      reviewed_by = coalesce(reviewed_by, me), reviewed_at = coalesce(reviewed_at, now()), updated_at = now() where item_id = p_item;
    select coalesce(c.reviewer_person_id, (select pd.person_id from public.os_person_divisions pd where pd.division_id = 'DIV-10' and pd.is_manager order by 1 limit 1)) into mkt;
    perform public.os_notify(mkt, 'request_update', 'campaign', p_item, 'Performance insight: ' || c.title, left(trim(p_note), 300), 'content:' || p_item || ':insight');
  elsif p_action = 'reopen' then
    if not public.os_is_leadership() then raise exception 'Only founders and managers can reopen a report' using errcode = '42501'; end if;
    update public.os_content_performance set status = case when result_id is null then 'awaiting_report' else 'report_submitted' end, reviewed_at = null, reviewed_by = null, shared_at = null, shared_by = null, updated_at = now() where item_id = p_item;
  else
    raise exception 'Unknown action' using errcode = '22023';
  end if;
  insert into public.os_workflow_events (entity_type, entity_id, actor_person_id, action, from_status, to_status, note)
  values ('content_performance', p_item, me, p_action, r.status, (select status from public.os_content_performance where item_id = p_item), left(p_note, 500));
  return (select status from public.os_content_performance where item_id = p_item);
end $$;
revoke all on function public.os_content_perf_action(text, text, text) from public, anon;
grant execute on function public.os_content_perf_action(text, text, text) to authenticated;

-- Daily reminders (pg_cron, 08:00 WIB): due today → the Growth PIC; 3 days overdue → the PIC and the Growth Manager.
create or replace function public.os_content_perf_reminders() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0; today date := (now() at time zone 'Asia/Jakarta')::date; gm text;
begin
  select pd.person_id into gm from public.os_person_divisions pd where pd.division_id = 'DIV-03' and pd.is_manager order by 1 limit 1;
  for r in select p.item_id, p.due_on, c.title, c.growth_person_id from public.os_content_performance p join public.os_campaign_items c on c.id = p.item_id
           where p.status = 'awaiting_report' and p.due_on <= today loop
    perform public.os_notify(coalesce(r.growth_person_id, gm), 'request_update', 'campaign', r.item_id, '7-day performance report due: ' || r.title,
      'Published ' || (r.due_on - 7) || '. Record the metrics available on the platform, with the source and a screenshot link.', 'content:' || r.item_id || ':perf_due');
    if today - r.due_on >= 3 then
      perform public.os_notify(coalesce(r.growth_person_id, gm), 'request_update', 'campaign', r.item_id, 'Overdue: 7-day report for ' || r.title, null, 'content:' || r.item_id || ':perf_overdue');
      perform public.os_notify(gm, 'request_update', 'campaign', r.item_id, 'Overdue performance report: ' || r.title, null, 'content:' || r.item_id || ':perf_overdue_mgr');
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.os_content_perf_reminders() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'os-content-perf-reminders';
    perform cron.schedule('os-content-perf-reminders', '0 1 * * *', 'select public.os_content_perf_reminders()');
  end if;
exception when others then raise notice 'pg_cron schedule skipped: %', sqlerrm;
end $$;

-- The shared tracker view gains the pillar version, the final file for Growth and the report state.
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
    when 'published' then case p.status when 'awaiting_report' then 'Growth: 7-day performance report' when 'report_submitted' then 'Manager: review the performance report'
                                        when 'reviewed' then 'Growth: share insights with Marketing' else '—' end
    when 'on_hold' then 'On hold' else '—' end as next_action,
  (select f.url from public.os_content_files f where f.item_id = c.id and f.kind = 'delivery' order by f.round desc, f.id desc limit 1) as latest_file_url,
  c.pillar_version,
  (select f.url from public.os_content_files f where f.item_id = c.id and f.kind = 'delivery' and f.is_final order by f.round desc, f.id desc limit 1) as final_file_url,
  p.status as perf_status, p.due_on as perf_due_on, p.below_target
from public.os_campaign_items c
left join public.os_content_performance p on p.item_id = c.id
where c.workflow_stage is not null;
grant select on public.os_content_tracker to authenticated;

-- ── Community distribution (WhatsApp, Discord, Instagram broadcast channel, Instagram Stories …) ──────────────────
create table if not exists public.os_distribution_channels (
  key        text primary key check (key ~ '^[a-z0-9_]{2,40}$'),
  label      text not null check (length(label) between 2 and 80),
  kind       text not null check (kind in ('whatsapp', 'discord', 'instagram_broadcast', 'instagram_story', 'telegram', 'linkedin', 'email', 'other')),
  link       text check (link is null or (link ~ '^https://' and length(link) <= 500)),
  active     boolean not null default true,
  sort       int not null default 0,
  created_by text default public.os_current_person(),
  created_at timestamptz not null default now()
);
alter table public.os_distribution_channels enable row level security;
revoke all on public.os_distribution_channels from anon, authenticated;
grant select, insert, update on public.os_distribution_channels to authenticated;
grant all on public.os_distribution_channels to service_role;
drop policy if exists os_dist_channels_read on public.os_distribution_channels;
create policy os_dist_channels_read on public.os_distribution_channels for select to authenticated using (public.os_is_staff());
drop policy if exists os_dist_channels_write on public.os_distribution_channels;
create policy os_dist_channels_write on public.os_distribution_channels for all to authenticated
  using (public.os_is_leadership() or public.os_workspace_access('DIV-03', 'edit')) with check (public.os_is_leadership() or public.os_workspace_access('DIV-03', 'edit'));
insert into public.os_distribution_channels (key, label, kind, sort, created_by) values
  ('whatsapp_community', 'WhatsApp community groups', 'whatsapp', 10, null),
  ('discord_community', 'Discord community channels', 'discord', 20, null),
  ('ig_broadcast', 'Instagram broadcast channel', 'instagram_broadcast', 30, null),
  ('ig_story', 'Instagram Stories', 'instagram_story', 40, null)
on conflict (key) do nothing;

-- Which channels a campaign uses is decided per campaign (not every post goes everywhere).
alter table public.os_campaigns add column if not exists distribution_channels text[] not null default '{}';

create table if not exists public.os_content_distributions (
  id             bigint generated always as identity primary key,
  item_id        text references public.os_campaign_items (id) on delete cascade,
  campaign_id    text references public.os_campaigns (id) on delete cascade,
  channel_key    text not null references public.os_distribution_channels (key),
  target_label   text check (target_label is null or length(target_label) <= 120),
  pic_person_id  text references public.os_people (id) on delete set null,
  status         text not null default 'planned' check (status in ('planned', 'done', 'skipped')),
  planned_on     date,
  distributed_on date,
  evidence_url   text check (evidence_url is null or (evidence_url ~ '^https://' and length(evidence_url) <= 1000)),
  note           text check (note is null or length(note) <= 500),
  created_by     text default public.os_current_person(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (item_id is not null or campaign_id is not null),
  check (status <> 'done' or distributed_on is not null)
);
create unique index if not exists os_content_dist_unique on public.os_content_distributions (coalesce(item_id, ''), coalesce(campaign_id, ''), channel_key, coalesce(target_label, ''));
alter table public.os_content_distributions enable row level security;
revoke all on public.os_content_distributions from anon, authenticated;
grant select, insert, update, delete on public.os_content_distributions to authenticated;
grant all on public.os_content_distributions to service_role;
drop policy if exists os_content_dist_read on public.os_content_distributions;
create policy os_content_dist_read on public.os_content_distributions for select to authenticated using (public.os_is_staff());
drop policy if exists os_content_dist_write on public.os_content_distributions;
create policy os_content_dist_write on public.os_content_distributions for all to authenticated
  using (public.os_is_leadership() or public.os_workspace_access('DIV-03', 'edit') or (public.os_is_staff() and pic_person_id = public.os_current_person()))
  with check (public.os_is_leadership() or public.os_workspace_access('DIV-03', 'edit') or (public.os_is_staff() and pic_person_id = public.os_current_person()));
drop trigger if exists os_track_changes on public.os_content_distributions;
create trigger os_track_changes after insert or update or delete on public.os_content_distributions for each row execute function public.os_track_changes('id');

-- ── Follower counts (monthly) ──────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_follower_counts (
  id             bigint generated always as identity primary key,
  platform       text not null check (platform in ('instagram', 'linkedin', 'tiktok', 'youtube', 'x', 'whatsapp_channel', 'discord', 'other')),
  account_handle text not null check (length(account_handle) between 2 and 60),
  month          date not null check (extract(day from month) = 1),
  followers      int not null check (followers between 0 and 100000000),
  measured_on    date not null default (now() at time zone 'Asia/Jakarta')::date,
  source         text not null default 'platform_insights' check (source in ('platform_insights', 'manual', 'api', 'third_party')),
  evidence_url   text check (evidence_url is null or (evidence_url ~ '^https://' and length(evidence_url) <= 1000)),
  note           text check (note is null or length(note) <= 500),
  recorded_by    text default public.os_current_person(),
  created_at     timestamptz not null default now(),
  unique (platform, account_handle, month)
);
alter table public.os_follower_counts enable row level security;
revoke all on public.os_follower_counts from anon, authenticated;
grant select, insert, update, delete on public.os_follower_counts to authenticated;
grant all on public.os_follower_counts to service_role;
drop policy if exists os_followers_read on public.os_follower_counts;
create policy os_followers_read on public.os_follower_counts for select to authenticated using (public.os_is_staff());
drop policy if exists os_followers_write on public.os_follower_counts;
create policy os_followers_write on public.os_follower_counts for all to authenticated
  using (public.os_is_leadership() or public.os_workspace_access('DIV-03', 'edit')) with check (public.os_is_leadership() or public.os_workspace_access('DIV-03', 'edit'));
drop trigger if exists os_track_changes on public.os_follower_counts;
create trigger os_track_changes after insert or update or delete on public.os_follower_counts for each row execute function public.os_track_changes('id');

-- ── Monthly reports (Growth, Marketing, People …), one per division and month ────────────────────────────────────
create table if not exists public.os_monthly_reports (
  id              bigint generated always as identity primary key,
  division_id     text not null references public.os_divisions (id),
  month           date not null check (extract(day from month) = 1),
  status          text not null default 'draft' check (status in ('draft', 'submitted', 'reviewed')),
  metrics         jsonb not null default '{}'::jsonb,       -- snapshot of the figures the report was written from
  highlights      text check (highlights is null or length(highlights) <= 4000),
  learnings       text check (learnings is null or length(learnings) <= 4000),
  recommendations text check (recommendations is null or length(recommendations) <= 4000),
  best_item_ids   text[] not null default '{}',
  lowest_item_ids text[] not null default '{}',
  submitted_by    text, submitted_at timestamptz,
  reviewed_by     text, reviewed_at timestamptz, review_note text check (review_note is null or length(review_note) <= 2000),
  created_by      text default public.os_current_person(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (division_id, month)
);
alter table public.os_monthly_reports enable row level security;
revoke all on public.os_monthly_reports from anon, authenticated;
grant select, insert, update on public.os_monthly_reports to authenticated;
grant all on public.os_monthly_reports to service_role;
drop policy if exists os_monthly_reports_read on public.os_monthly_reports;
create policy os_monthly_reports_read on public.os_monthly_reports for select to authenticated using (public.os_is_staff());
drop policy if exists os_monthly_reports_write on public.os_monthly_reports;
create policy os_monthly_reports_write on public.os_monthly_reports for all to authenticated
  using (public.os_is_leadership() or public.os_workspace_access(division_id, 'edit')) with check (public.os_is_leadership() or public.os_workspace_access(division_id, 'edit'));
drop trigger if exists os_track_changes on public.os_monthly_reports;
create trigger os_track_changes after insert or update or delete on public.os_monthly_reports for each row execute function public.os_track_changes('id');

-- One calculation for Marketing and Growth: what was published in a month and how it performed (7-day reports).
-- Read with the caller's rights, so it only counts content they can see.
create or replace function public.os_content_month_summary(p_month date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with m as (select date_trunc('month', p_month)::date s, (date_trunc('month', p_month) + interval '1 month')::date e),
  items as (
    select c.id, c.title, c.channel, c.pillar_id, c.campaign_id, c.content_type, c.format, c.actual_publish_date, c.published_link
    from public.os_campaign_items c, m where c.workflow_stage = 'published' and c.actual_publish_date >= m.s and c.actual_publish_date < m.e),
  res as (
    select distinct on (r.item_id) r.* from public.os_content_results r join items i on i.id = r.item_id
    order by r.item_id, r.is_seven_day desc, r.measured_on desc, r.id desc),
  j as (select i.*, r.likes, r.comments, r.shares, r.saves, r.reach, r.impressions, r.views, r.follows, r.engagements,
               case when coalesce(r.reach, 0) > 0 then round(100.0 * (coalesce(r.likes, 0) + coalesce(r.comments, 0) + coalesce(r.shares, 0) + coalesce(r.saves, 0)) / r.reach, 2) end er,
               p.status perf_status, p.below_target
        from items i left join res r on r.item_id = i.id left join public.os_content_performance p on p.item_id = i.id)
  select jsonb_build_object(
    'month', (select s from m),
    'published', (select count(*) from j),
    'reported', (select count(*) from j where perf_status in ('report_submitted', 'reviewed', 'insights_shared')),
    'awaiting_report', (select count(*) from j where perf_status = 'awaiting_report'),
    'below_target', (select count(*) from j where below_target),
    'min_likes_target', public.os_target('content_min_likes', 'all', (select e - 1 from m)),
    'totals', (select jsonb_build_object('likes', sum(likes), 'comments', sum(comments), 'shares', sum(shares), 'saves', sum(saves), 'reach', sum(reach), 'impressions', sum(impressions), 'views', sum(views)) from j),
    'by_platform', coalesce((select jsonb_agg(x) from (select coalesce(channel, 'Unspecified') platform, count(*) posts, sum(likes) likes, sum(reach) reach, round(avg(er), 2) avg_er from j group by 1 order by 2 desc) x), '[]'),
    'by_pillar', coalesce((select jsonb_agg(x) from (select j.pillar_id, coalesce(p.name, 'No pillar') pillar, count(*) posts, sum(likes) likes, round(avg(likes), 1) avg_likes, sum(reach) reach, round(avg(er), 2) avg_er from j left join public.os_content_pillars p on p.id = j.pillar_id group by 1, 2 order by 5 desc nulls last) x), '[]'),
    'by_format', coalesce((select jsonb_agg(x) from (select coalesce(content_type, format, 'Unspecified') format, count(*) posts, round(avg(likes), 1) avg_likes, round(avg(er), 2) avg_er from j group by 1 order by 3 desc nulls last) x), '[]'),
    'by_campaign', coalesce((select jsonb_agg(x) from (select j.campaign_id, coalesce(cp.name, 'No campaign') campaign, count(*) posts, sum(likes) likes, sum(reach) reach from j left join public.os_campaigns cp on cp.id = j.campaign_id group by 1, 2 order by 4 desc nulls last) x), '[]'),
    'best', coalesce((select jsonb_agg(x) from (select id, title, channel, likes, reach, er from j where likes is not null order by likes desc, reach desc nulls last limit 3) x), '[]'),
    'lowest', coalesce((select jsonb_agg(x) from (select id, title, channel, likes, reach, er from j where likes is not null order by likes asc, reach asc nulls first limit 3) x), '[]'),
    'followers', coalesce((select jsonb_agg(x) from (
        select f.platform, f.account_handle, f.followers, f.followers - prev.followers as growth,
               public.os_target('follower_growth_monthly', f.platform, (select s from m)) as growth_target
        from public.os_follower_counts f, m
        left join lateral (select pf.followers from public.os_follower_counts pf where pf.platform = f.platform and pf.account_handle = f.account_handle and pf.month = (m.s - interval '1 month')::date) prev on true
        where f.month = m.s) x), '[]'))
$$;
revoke all on function public.os_content_month_summary(date) from public, anon;
grant execute on function public.os_content_month_summary(date) to authenticated;

-- ── Experiments: a learning loop that refuses to call a weak comparison an A/B test ────────────────────────────────
alter table public.os_growth_experiments add column if not exists method text not null default 'observation' check (method in ('ab_test', 'before_after', 'observation'));
alter table public.os_growth_experiments add column if not exists variable_tested text check (variable_tested is null or length(variable_tested) <= 200);
alter table public.os_growth_experiments add column if not exists variant_a text check (variant_a is null or length(variant_a) <= 500);
alter table public.os_growth_experiments add column if not exists variant_b text check (variant_b is null or length(variant_b) <= 500);
alter table public.os_growth_experiments add column if not exists control_item_ids text[] not null default '{}';
alter table public.os_growth_experiments add column if not exists test_item_ids text[] not null default '{}';
alter table public.os_growth_experiments add column if not exists comparison_valid boolean not null default false;
alter table public.os_growth_experiments add column if not exists validity_note text check (validity_note is null or length(validity_note) <= 1000);
alter table public.os_growth_experiments add column if not exists result_a numeric;
alter table public.os_growth_experiments add column if not exists result_b numeric;
alter table public.os_growth_experiments add column if not exists recommendation text check (recommendation is null or recommendation in ('continue', 'modify', 'discontinue'));
alter table public.os_growth_experiments add column if not exists learning text check (learning is null or length(learning) <= 2000);
alter table public.os_growth_experiments add column if not exists pillar_id bigint;
create or replace function public.os_experiment_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.method = 'ab_test' then
    if cardinality(new.control_item_ids) = 0 or cardinality(new.test_item_ids) = 0 then
      raise exception 'An A/B test needs content in both groups (A and B). Otherwise record it as a before/after comparison or an observation.' using errcode = '23514';
    end if;
    if new.status in ('Won', 'Lost') and not new.comparison_valid then
      raise exception 'Mark the comparison as valid (same period, format, audience and reporting window) before calling a winner, or record it as Inconclusive.' using errcode = '23514';
    end if;
  end if;
  if new.comparison_valid and length(trim(coalesce(new.validity_note, ''))) < 10 then
    raise exception 'Say why the comparison is valid' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists os_experiment_guard on public.os_growth_experiments;
create trigger os_experiment_guard before insert or update on public.os_growth_experiments for each row execute function public.os_experiment_guard();

-- ════════════════════════════════════════ OPERATIONS + PEOPLE: SPEAKERS ════════════════════════════════════════
-- Shared by Operations (DIV-02) and People (DIV-05). One speaker record per person (no duplicates); one approach per
-- speaker and programme, with its own history. Contact details of external people: visible to these two divisions,
-- managers and founders only (Confidential).

create table if not exists public.os_speakers (
  id             text primary key default public.os_next_id('SPK'),
  full_name      text not null check (length(trim(full_name)) between 2 and 160),
  name_key       text generated always as (lower(regexp_replace(trim(full_name), '\s+', ' ', 'g'))) stored,
  expertise      text check (expertise is null or length(expertise) <= 500),
  background     text check (background is null or length(background) <= 1000),
  position       text check (position is null or length(position) <= 200),
  organization   text check (organization is null or length(organization) <= 200),
  linkedin_url   text check (linkedin_url is null or (linkedin_url ~ '^https://' and length(linkedin_url) <= 500)),
  contact_phone  text check (contact_phone is null or length(contact_phone) <= 60),
  contact_email  text check (contact_email is null or length(contact_email) <= 200),
  source         text check (source is null or length(source) <= 300),
  referred_by_partnership_id text references public.os_partnerships (id) on delete set null,
  notes          text check (notes is null or length(notes) <= 2000),
  created_by     text default public.os_current_person(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create unique index if not exists os_speakers_linkedin_unique on public.os_speakers (lower(regexp_replace(linkedin_url, '[/?#].*$|/$', ''))) where linkedin_url is not null;
create index if not exists os_speakers_name_key on public.os_speakers (name_key);
alter table public.os_speakers enable row level security;
revoke all on public.os_speakers from anon, authenticated;
grant select, insert, update, delete on public.os_speakers to authenticated;
grant all on public.os_speakers to service_role;
drop policy if exists os_speakers_read on public.os_speakers;
create policy os_speakers_read on public.os_speakers for select to authenticated using (public.os_speakers_access('view'));
drop policy if exists os_speakers_write on public.os_speakers;
create policy os_speakers_write on public.os_speakers for insert to authenticated with check (public.os_speakers_access('edit'));
drop policy if exists os_speakers_update on public.os_speakers;
create policy os_speakers_update on public.os_speakers for update to authenticated using (public.os_speakers_access('edit')) with check (public.os_speakers_access('edit'));
drop policy if exists os_speakers_delete on public.os_speakers;
create policy os_speakers_delete on public.os_speakers for delete to authenticated using (public.os_is_leadership());

-- Same name + same organisation is treated as the same person (a second record is refused, with the existing ID).
create or replace function public.os_speaker_dedupe() returns trigger
language plpgsql security definer set search_path = '' as $$
declare dup text;
begin
  new.updated_at := now();
  select s.id into dup from public.os_speakers s
  where s.id <> new.id and s.name_key = lower(regexp_replace(trim(new.full_name), '\s+', ' ', 'g'))
    and (lower(coalesce(s.organization, '')) = lower(coalesce(new.organization, '')) or s.organization is null or new.organization is null) limit 1;
  if dup is not null then raise exception 'This speaker is already in the tracker as %', dup using errcode = '23505'; end if;
  return new;
end $$;
drop trigger if exists os_speaker_dedupe on public.os_speakers;
create trigger os_speaker_dedupe before insert or update of full_name, organization on public.os_speakers for each row execute function public.os_speaker_dedupe();
drop trigger if exists os_track_changes on public.os_speakers;
create trigger os_track_changes after insert or update or delete on public.os_speakers for each row execute function public.os_track_changes('id');

create table if not exists public.os_speaker_approaches (
  id                  text primary key default public.os_next_id('SPA'),
  speaker_id          text not null references public.os_speakers (id) on delete cascade,
  programme           text not null check (length(trim(programme)) between 2 and 160),  -- e.g. "IELS Insight Series", "IELS Circle"
  project_id          text references public.os_projects (id) on delete set null,
  event_id            text references public.os_events (id) on delete set null,
  session_label       text check (session_label is null or length(session_label) <= 200),
  topic               text check (topic is null or length(topic) <= 300),
  responsible_division text not null default 'DIV-02' check (responsible_division in ('DIV-02', 'DIV-05')),
  pic_person_id       text references public.os_people (id) on delete set null,
  manager_person_id   text references public.os_people (id) on delete set null,
  channel             text check (channel is null or channel in ('whatsapp', 'email', 'linkedin', 'instagram', 'referral', 'call', 'other')),
  stage               text not null default 'research' check (stage in ('research', 'to_approach', 'approached', 'follow_up', 'interested', 'meeting', 'confirmed', 'completed', 'declined', 'unresponsive', 'on_hold')),
  outreach_date       date,
  follow_up_date      date,
  meeting_on          date,
  confirmation_status text not null default 'not_confirmed' check (confirmation_status in ('not_confirmed', 'tentative', 'confirmed', 'cancelled')),
  fee_basis           text check (fee_basis is null or length(fee_basis) <= 120),
  tor_status          text not null default 'none' check (tor_status in ('none', 'drafting', 'sent', 'agreed')),
  tor_document_id     text references public.os_documents (id) on delete set null,
  tor_url             text check (tor_url is null or (tor_url ~ '^https://' and length(tor_url) <= 500)),
  next_action         text check (next_action is null or length(next_action) <= 300),
  notes               text check (notes is null or length(notes) <= 2000),
  created_by          text default public.os_current_person(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (speaker_id, programme, session_label)
);
create index if not exists os_spa_stage on public.os_speaker_approaches (stage, follow_up_date);
alter table public.os_speaker_approaches enable row level security;
revoke all on public.os_speaker_approaches from anon, authenticated;
grant select, insert, update, delete on public.os_speaker_approaches to authenticated;
grant all on public.os_speaker_approaches to service_role;
drop policy if exists os_spa_read on public.os_speaker_approaches;
create policy os_spa_read on public.os_speaker_approaches for select to authenticated using (public.os_speakers_access('view') or (public.os_is_staff() and pic_person_id = public.os_current_person()));
drop policy if exists os_spa_insert on public.os_speaker_approaches;
create policy os_spa_insert on public.os_speaker_approaches for insert to authenticated with check (public.os_speakers_access('edit'));
drop policy if exists os_spa_update on public.os_speaker_approaches;
create policy os_spa_update on public.os_speaker_approaches for update to authenticated
  using (public.os_speakers_access('edit') or (public.os_is_staff() and pic_person_id = public.os_current_person()))
  with check (public.os_speakers_access('edit') or (public.os_is_staff() and pic_person_id = public.os_current_person()));
drop policy if exists os_spa_delete on public.os_speaker_approaches;
create policy os_spa_delete on public.os_speaker_approaches for delete to authenticated using (public.os_is_leadership());

-- Stage history (outreach log) in os_workflow_events, plus the change log for every field.
create or replace function public.os_speaker_approach_events() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' or new.stage is distinct from old.stage then
    insert into public.os_workflow_events (entity_type, entity_id, actor_person_id, action, from_status, to_status, note)
    values ('speaker_approach', new.id, public.os_current_person(), case when tg_op = 'INSERT' then 'created' else 'stage' end,
            case when tg_op = 'UPDATE' then old.stage end, new.stage, left(new.next_action, 300));
    if new.stage = 'approached' and new.outreach_date is null then new.outreach_date := (now() at time zone 'Asia/Jakarta')::date; end if;
    if new.stage = 'confirmed' and new.confirmation_status = 'not_confirmed' then new.confirmation_status := 'confirmed'; end if;
  end if;
  return new;
end $$;
drop trigger if exists os_speaker_approach_events on public.os_speaker_approaches;
create trigger os_speaker_approach_events before insert or update on public.os_speaker_approaches for each row execute function public.os_speaker_approach_events();
drop trigger if exists os_track_changes on public.os_speaker_approaches;
create trigger os_track_changes after insert or update or delete on public.os_speaker_approaches for each row execute function public.os_track_changes('id');

-- ════════════════════════════════════════ PEOPLE ════════════════════════════════════════
-- ── Member goals and development (linked to existing tasks; not a second task system) ──────────────────────────────
create table if not exists public.os_member_goals (
  id               bigint generated always as identity primary key,
  person_id        text not null references public.os_people (id) on delete cascade,
  kind             text not null default 'goal' check (kind in ('goal', 'monthly_objective')),
  period_month     date check (period_month is null or extract(day from period_month) = 1),
  title            text not null check (length(trim(title)) between 3 and 200),
  description      text check (description is null or length(description) <= 2000),
  status           text not null default 'active' check (status in ('draft', 'active', 'achieved', 'partly_achieved', 'not_achieved', 'dropped')),
  progress         int not null default 0 check (progress between 0 and 100),
  progress_note    text check (progress_note is null or length(progress_note) <= 2000),
  achievement      text check (achievement is null or length(achievement) <= 2000),
  evidence_url     text check (evidence_url is null or (evidence_url ~ '^https://' and length(evidence_url) <= 1000)),
  manager_feedback text check (manager_feedback is null or length(manager_feedback) <= 2000),
  development_recommendation text check (development_recommendation is null or length(development_recommendation) <= 2000),
  recognition      boolean not null default false,          -- People: consider for recognition or a member story
  task_ids         text[] not null default '{}',
  created_by       text default public.os_current_person(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists os_member_goals_person on public.os_member_goals (person_id, period_month);
alter table public.os_member_goals enable row level security;
revoke all on public.os_member_goals from anon, authenticated;
grant select, insert, update, delete on public.os_member_goals to authenticated;
grant all on public.os_member_goals to service_role;
-- The person, their manager (reporting line), People, managers and founders.
create or replace function public.os_member_goal_access(p_person text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_current_person() is not null and (
    p_person = public.os_current_person() or public.os_is_leadership() or public.os_workspace_access('DIV-05', 'edit')
    or exists (select 1 from public.os_person_profiles pp where pp.person_id = p_person and pp.manager_person_id = public.os_current_person()))
$$;
revoke all on function public.os_member_goal_access(text) from public, anon;
grant execute on function public.os_member_goal_access(text) to authenticated;
drop policy if exists os_member_goals_rw on public.os_member_goals;
create policy os_member_goals_rw on public.os_member_goals for all to authenticated using (public.os_member_goal_access(person_id)) with check (public.os_member_goal_access(person_id));
-- Manager feedback and recommendations are written by the manager side only.
create or replace function public.os_member_goal_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if new.person_id = public.os_current_person() and not public.os_is_leadership() and not public.os_workspace_access('DIV-05', 'edit') then
    if tg_op = 'INSERT' then new.manager_feedback := null; new.development_recommendation := null; new.recognition := false;
    else new.manager_feedback := old.manager_feedback; new.development_recommendation := old.development_recommendation; new.recognition := old.recognition; end if;
  end if;
  return new;
end $$;
drop trigger if exists os_member_goal_guard on public.os_member_goals;
create trigger os_member_goal_guard before insert or update on public.os_member_goals for each row execute function public.os_member_goal_guard();
drop trigger if exists os_track_changes on public.os_member_goals;
create trigger os_track_changes after insert or update or delete on public.os_member_goals for each row execute function public.os_track_changes('id');

-- ── Member stories: the existing site records gain the People workflow (no copies, publication history kept) ──────
alter table public.member_stories add column if not exists os_stage text check (os_stage is null or os_stage in ('nominated', 'gathering', 'interview', 'drafting', 'editorial_review', 'approved', 'published', 'declined'));
alter table public.member_stories add column if not exists subject_type text check (subject_type is null or subject_type in ('internal', 'circle', 'external'));
alter table public.member_stories add column if not exists subject_person_id text references public.os_people (id) on delete set null;
alter table public.member_stories add column if not exists nominated_by text;
alter table public.member_stories add column if not exists pic_person_id text references public.os_people (id) on delete set null;
alter table public.member_stories add column if not exists achievement text check (achievement is null or length(achievement) <= 2000);
alter table public.member_stories add column if not exists materials_url text check (materials_url is null or (materials_url ~ '^https://' and length(materials_url) <= 1000));
alter table public.member_stories add column if not exists interview_status text check (interview_status is null or interview_status in ('not_needed', 'to_schedule', 'scheduled', 'done'));
alter table public.member_stories add column if not exists consent_status text not null default 'not_requested' check (consent_status in ('not_requested', 'requested', 'granted', 'declined', 'withdrawn'));
alter table public.member_stories add column if not exists consent_scope text check (consent_scope is null or length(consent_scope) <= 500);
alter table public.member_stories add column if not exists consent_evidence_url text check (consent_evidence_url is null or (consent_evidence_url ~ '^https://' and length(consent_evidence_url) <= 1000));
alter table public.member_stories add column if not exists consent_at timestamptz;
alter table public.member_stories add column if not exists editorial_reviewer text;
alter table public.member_stories add column if not exists approved_by text;
alter table public.member_stories add column if not exists approved_at timestamptz;
alter table public.member_stories add column if not exists instagram_url text check (instagram_url is null or (instagram_url ~ '^https://' and length(instagram_url) <= 500));
alter table public.member_stories add column if not exists instagram_published_on date;
alter table public.member_stories add column if not exists target_month date;
alter table public.member_stories add column if not exists content_item_id text references public.os_campaign_items (id) on delete set null;
-- Stories published before this workflow keep their existing authorisation; consent is recorded as granted for them.
update public.member_stories set consent_status = 'granted', os_stage = coalesce(os_stage, 'published') where status = 'published' and publication_authorized and consent_status = 'not_requested';
update public.member_stories set os_stage = coalesce(os_stage, 'drafting') where status <> 'published' and os_stage is null;

-- People workspace (edit) and leadership manage stories in the OS. The site's own admin policy is unchanged.
create or replace function public.os_people_editor() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_is_leadership() or public.os_workspace_access('DIV-05', 'edit')
$$;
revoke all on function public.os_people_editor() from public, anon;
grant execute on function public.os_people_editor() to authenticated;
drop policy if exists member_stories_os_people on public.member_stories;
create policy member_stories_os_people on public.member_stories for all to authenticated using (public.os_people_editor()) with check (public.os_people_editor());
grant select, insert, update on public.member_stories to authenticated;

-- Consent before publication, on every path (OS or site admin): a story cannot go live, or carry an Instagram link,
-- without recorded consent. Already-published stories are not re-checked.
create or replace function public.member_stories_consent_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published'))
     or (new.instagram_url is not null and (tg_op = 'INSERT' or old.instagram_url is null)) then
    if new.consent_status <> 'granted' and not (coalesce(new.publication_authorized, false) and tg_op = 'UPDATE' and old.publication_authorized) then
      raise exception 'Record the subject''s consent (granted) before publishing this story' using errcode = '23514';
    end if;
  end if;
  if new.consent_status = 'granted' and (tg_op = 'INSERT' or old.consent_status is distinct from 'granted') then
    new.consent_at := coalesce(new.consent_at, now());
    new.publication_authorized := true;
  end if;
  if new.consent_status in ('declined', 'withdrawn') then new.publication_authorized := false; end if;
  if new.status = 'published' then new.os_stage := 'published'; end if;
  return new;
end $$;
drop trigger if exists member_stories_consent_guard on public.member_stories;
create trigger member_stories_consent_guard before insert or update on public.member_stories for each row execute function public.member_stories_consent_guard();

-- ── Opportunities: People manages the existing records in the OS ───────────────────────────────────────────────────
alter table public.opportunities add column if not exists audience text check (audience is null or audience in ('internal', 'circle', 'external', 'all'));
alter table public.opportunities add column if not exists pic_person_id text references public.os_people (id) on delete set null;
alter table public.opportunities add column if not exists announcement_status text not null default 'not_planned' check (announcement_status in ('not_planned', 'planned', 'announced'));
alter table public.opportunities add column if not exists announced_on date;
alter table public.opportunities add column if not exists announcement_url text check (announcement_url is null or (announcement_url ~ '^https://' and length(announcement_url) <= 500));
alter table public.opportunities add column if not exists content_item_id text references public.os_campaign_items (id) on delete set null;
alter table public.opportunities add column if not exists os_notes text check (os_notes is null or length(os_notes) <= 2000);
drop policy if exists opportunities_os_people on public.opportunities;
create policy opportunities_os_people on public.opportunities for all to authenticated using (public.os_people_editor()) with check (public.os_people_editor());
-- Staff can read every opportunity (drafts too) in the OS.
drop policy if exists opportunities_os_staff_read on public.opportunities;
create policy opportunities_os_staff_read on public.opportunities for select to authenticated using (public.os_is_staff());
grant select, insert, update on public.opportunities to authenticated;

-- ── IELS Circle programme (People + Operations) ────────────────────────────────────────────────────────────────────
-- From the People Manager's concept IEL-PLN-2026-004: 6 weeks, 2 sessions a week (A: Learn & Practice, Wednesday;
-- B: Speak & Connect, Saturday), 90 minutes, online. Times in the concept are PROPOSED, so sessions carry no date until
-- People or Operations schedule them. Optimistic locking (version) stops one division overwriting the other's edit.
create table if not exists public.os_circle_cohorts (
  id           text primary key default public.os_next_id('CIR'),
  title        text not null check (length(title) between 3 and 160),
  status       text not null default 'planning' check (status in ('planning', 'open', 'running', 'completed', 'cancelled')),
  starts_on    date,
  capacity     int check (capacity is null or capacity between 1 and 10000),
  platform     text check (platform is null or length(platform) <= 120),
  concept_doc_url text check (concept_doc_url is null or concept_doc_url ~ '^https://'),
  registration_url text check (registration_url is null or registration_url ~ '^https://'),
  owner_person_id text references public.os_people (id) on delete set null,
  notes        text check (notes is null or length(notes) <= 2000),
  created_by   text default public.os_current_person(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create table if not exists public.os_circle_sessions (
  id             bigint generated always as identity primary key,
  cohort_id      text not null references public.os_circle_cohorts (id) on delete cascade,
  week           int not null check (week between 1 and 52),
  session_no     int not null check (session_no between 1 and 200),
  kind           text not null check (kind in ('A', 'B', 'special')),
  week_theme     text check (week_theme is null or length(week_theme) <= 200),
  title          text not null check (length(title) between 2 and 200),
  focus          text check (focus is null or length(focus) <= 1000),
  activity       text check (activity is null or length(activity) <= 500),
  starts_at      timestamptz,
  duration_min   int not null default 90 check (duration_min between 15 and 600),
  facilitator    text check (facilitator is null or length(facilitator) <= 200),
  speaker_approach_id text references public.os_speaker_approaches (id) on delete set null,
  pic_person_id  text references public.os_people (id) on delete set null,
  ops_person_id  text references public.os_people (id) on delete set null,
  status         text not null default 'proposed' check (status in ('proposed', 'confirmed', 'done', 'cancelled')),
  comms_status   text not null default 'not_started' check (comms_status in ('not_started', 'drafted', 'announced', 'reminder_sent')),
  meeting_url    text check (meeting_url is null or meeting_url ~ '^https://'),
  registrants    int check (registrants is null or registrants >= 0),
  attendees      int check (attendees is null or attendees >= 0),
  feedback_score numeric check (feedback_score is null or feedback_score between 1 and 5),
  feedback_note  text check (feedback_note is null or length(feedback_note) <= 2000),
  proposal_note  text check (proposal_note is null or length(proposal_note) <= 2000),
  version        int not null default 1,
  updated_by     text,
  updated_at     timestamptz not null default now(),
  unique (cohort_id, session_no)
);
alter table public.os_circle_cohorts enable row level security;
alter table public.os_circle_sessions enable row level security;
revoke all on public.os_circle_cohorts, public.os_circle_sessions from anon, authenticated;
grant select, insert, update, delete on public.os_circle_cohorts, public.os_circle_sessions to authenticated;
grant all on public.os_circle_cohorts, public.os_circle_sessions to service_role;
create or replace function public.os_circle_editor() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_is_leadership() or public.os_workspace_access('DIV-05', 'edit') or public.os_workspace_access('DIV-02', 'edit')
$$;
revoke all on function public.os_circle_editor() from public, anon;
grant execute on function public.os_circle_editor() to authenticated;
drop policy if exists os_circle_cohorts_read on public.os_circle_cohorts;
create policy os_circle_cohorts_read on public.os_circle_cohorts for select to authenticated using (public.os_is_staff());
drop policy if exists os_circle_cohorts_write on public.os_circle_cohorts;
create policy os_circle_cohorts_write on public.os_circle_cohorts for all to authenticated using (public.os_circle_editor()) with check (public.os_circle_editor());
drop policy if exists os_circle_sessions_read on public.os_circle_sessions;
create policy os_circle_sessions_read on public.os_circle_sessions for select to authenticated using (public.os_is_staff());
drop policy if exists os_circle_sessions_write on public.os_circle_sessions;
create policy os_circle_sessions_write on public.os_circle_sessions for all to authenticated using (public.os_circle_editor()) with check (public.os_circle_editor());
create or replace function public.os_circle_session_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.version <> old.version then
      raise exception 'Someone else updated this session a moment ago. Reload to see their change, then edit again.' using errcode = '40001';
    end if;
    new.version := old.version + 1;
  end if;
  new.updated_at := now(); new.updated_by := public.os_current_person();
  return new;
end $$;
drop trigger if exists os_circle_session_touch on public.os_circle_sessions;
create trigger os_circle_session_touch before insert or update on public.os_circle_sessions for each row execute function public.os_circle_session_touch();
drop trigger if exists os_track_changes on public.os_circle_sessions;
create trigger os_track_changes after insert or update or delete on public.os_circle_sessions for each row execute function public.os_track_changes('id');

-- Seed the first cohort from the concept document (all sessions "proposed", no dates).
insert into public.os_circle_cohorts (id, title, status, capacity, platform, concept_doc_url, owner_person_id, notes, created_by)
select 'CIR-0001', 'IELS Circle — six-week speaking programme (cohort 1)', 'planning', 100, 'Online (Discord / Zoom)',
       'https://docs.google.com/document/d/1TVHIrfDyddcSHqlTASjNAlyf0I68gwiXwHgQLzEoVe8/edit',
       (select id from public.os_people where id = 'PPL-0006'), 'From IEL-PLN-2026-004 (v0.1, People Manager). Days and times are proposed in the concept (Session A Wednesday 20.00 WIB, Session B Saturday 13.00 WIB) and need confirming before scheduling. Eligibility, registration links and award categories are TBC in the concept.', null
where not exists (select 1 from public.os_circle_cohorts where id = 'CIR-0001');
insert into public.os_id_counters (prefix, last) values ('CIR', 1) on conflict (prefix) do update set last = greatest(public.os_id_counters.last, 1);
insert into public.os_circle_sessions (cohort_id, week, session_no, kind, week_theme, title, focus, activity)
select 'CIR-0001', v.w, v.n, v.k, v.t, v.title, v.focus, v.act from (values
  (1, 1, 'A', 'Building Speaking Confidence', 'Let''s Break the Ice!', 'Self-introduction, basic expressions, conversation starters; introduce yourself and get to know participants.', 'Two Truths and a Lie'),
  (1, 2, 'B', 'Building Speaking Confidence', 'Express Yourself!', 'Expressing opinions, likes, dislikes, and preferences; share interests and experiences.', 'Find Someone Who…'),
  (2, 3, 'A', 'Everyday Communication', 'English in Everyday Life', 'Daily expressions, common vocabulary, natural conversations; ordering food, asking directions, making plans.', 'Real-life roleplay'),
  (2, 4, 'B', 'Everyday Communication', 'Tell Me Your Story!', 'Storytelling techniques and sequencing words; share memorable experiences.', '2-minute storytelling challenge'),
  (3, 5, 'A', 'Critical Thinking & Discussion', 'Agree to Disagree', 'Agreeing, disagreeing, and supporting opinions; discuss social issues and everyday opinions.', 'Mini debate'),
  (3, 6, 'B', 'Critical Thinking & Discussion', 'Think, Speak, Discuss!', 'Critical thinking, follow-up questions, active listening; group discussions about trending issues.', 'Collaborative problem-solving'),
  (4, 7, 'A', 'Academic & Global Opportunities', 'Your Gateway to Scholarships', 'Scholarship vocabulary and introducing achievements; discuss educational goals and scholarship experiences.', 'Scholarship interview simulation'),
  (4, 8, 'B', 'Academic & Global Opportunities', 'Studying Abroad: Are You Ready?', 'Academic discussion and presentation expressions; discuss international education and cultural adaptation.', 'Study Abroad or Stay Local?'),
  (5, 9, 'A', 'Professional English & Career Development', 'English for Your Future Career', 'Professional vocabulary and workplace communication; introduce professional backgrounds and career aspirations.', 'Networking simulation'),
  (5, 10, 'B', 'Professional English & Career Development', 'Ace Your Interview!', 'Common interview questions and STAR answers; job interview practice.', 'Mock interview with a speaking buddy'),
  (6, 11, 'A', 'Cross-Cultural Communication & Final Challenge', 'One ASEAN, Many Stories', 'Cross-cultural communication and cultural awareness; share traditions and perspectives.', 'Cultural exchange discussion'),
  (6, 12, 'B', 'Cross-Cultural Communication & Final Challenge', 'Speak Up! Final Speaking Challenge', 'Presentation structure and public-speaking techniques; short individual or small-group presentations; audience Q&A, peer and mentor feedback; closing reflection and recognition (award categories TBC).', 'Final speaking challenge and awarding')
) v(w, n, k, t, title, focus, act)
on conflict (cohort_id, session_no) do nothing;

-- ════════════════════════════════════════ BUSINESS ════════════════════════════════════════
-- Partnership Pipeline and Outreach Framework v1.0 (Partnership Manager, Dec 2026) on the existing records.
alter table public.os_partnerships add column if not exists fit_mission int check (fit_mission is null or fit_mission between 0 and 4);
alter table public.os_partnerships add column if not exists fit_audience int check (fit_audience is null or fit_audience between 0 and 4);
alter table public.os_partnerships add column if not exists fit_value int check (fit_value is null or fit_value between 0 and 4);
alter table public.os_partnerships add column if not exists fit_capacity int check (fit_capacity is null or fit_capacity between 0 and 4);
alter table public.os_partnerships add column if not exists fit_risk int check (fit_risk is null or fit_risk between 0 and 4);
alter table public.os_partnerships add column if not exists pipeline_status text not null default 'active' check (pipeline_status in ('active', 'nurture', 'closed'));
alter table public.os_partnerships add column if not exists nurture_until date;
alter table public.os_partnerships add column if not exists close_reason text check (close_reason is null or length(close_reason) <= 500);
alter table public.os_partnerships add column if not exists decision_pending text check (decision_pending is null or length(decision_pending) <= 500);
alter table public.os_partnerships add column if not exists review_due_on date;
update public.os_partnerships set pipeline_status = 'closed' where lifecycle_stage in ('lost', 'declined', 'completed') and pipeline_status = 'active';
update public.os_partnerships set pipeline_status = 'nurture' where lifecycle_stage in ('on_hold', 'unresponsive') and pipeline_status = 'active';

-- The framework's seven stages, mapped from the existing (finer) lifecycle so no record is rewritten.
create or replace function public.os_partnership_framework_stage(p_lifecycle text) returns text
language sql immutable set search_path = '' as $$
  select case p_lifecycle
    when 'research' then '1_identify' when 'qualification' then '2_qualify'
    when 'ready' then '3_outreach' when 'approached' then '3_outreach' when 'follow_up' then '3_outreach'
    when 'meeting' then '4_discovery'
    when 'proposal' then '5_propose' when 'negotiation' then '5_propose' when 'agreement' then '5_propose'
    when 'active' then '6_activate' when 'completed' then '7_review'
    else 'closed' end
$$;
grant execute on function public.os_partnership_framework_stage(text) to authenticated;

-- Touches of the four-touch sequence are the existing contact events (os_partnership_events kind 'contact').
create or replace view public.os_partnership_pipeline with (security_invoker = true) as
select p.id, p.organisation, p.partner_category as subdivision, p.lifecycle_stage, public.os_partnership_framework_stage(p.lifecycle_stage) as framework_stage,
  p.pipeline_status, p.owner_person_id, p.next_action, p.follow_up_date, p.last_contacted_on, p.nurture_until, p.decision_pending, p.review_due_on,
  p.we_offer as give_line, p.we_need as get_line, p.related_project_id, p.company_code, p.stage_changed_at, p.updated_at,
  case when p.fit_mission is null and p.fit_audience is null and p.fit_value is null and p.fit_capacity is null and p.fit_risk is null then null
       else coalesce(p.fit_mission, 0) + coalesce(p.fit_audience, 0) + coalesce(p.fit_value, 0) + coalesce(p.fit_capacity, 0) + coalesce(p.fit_risk, 0) end as fit_score,
  (select count(*) from public.os_partnership_events e where e.partnership_id = p.id and e.kind = 'contact') as touches,
  (p.pipeline_status = 'active' and ((p.follow_up_date is null and coalesce(p.stage_changed_at, p.updated_at) < now() - interval '14 days')
    or p.follow_up_date < (now() at time zone 'Asia/Jakarta')::date - 14)) as stalled
from public.os_partnerships p;
grant select on public.os_partnership_pipeline to authenticated;
