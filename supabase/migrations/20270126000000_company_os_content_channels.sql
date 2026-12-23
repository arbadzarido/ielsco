-- Content: where each piece goes. One row per channel and account (Instagram, TikTok, LinkedIn, Threads …) with the
-- Instagram collaborators, whether it is already scheduled, and its live link. Once a post is scheduled nobody needs to
-- post it again: the only step left for Growth is adding the live links. Arba, 24 Dec 2026.
--
--   channel_plan: [{"channel":"Instagram","account":"@elco.ai","collab":["@iels.co"],"status":"scheduled",
--                   "at":"2026-12-27T19:00:00+07:00","url":null}]
--   status: planned | scheduled | posted | skipped
--   featured_people: real people shown or tagged, and their consent ("None" when nobody is).

alter table public.os_campaign_items add column if not exists channel_plan jsonb not null default '[]'::jsonb;
alter table public.os_campaign_items add column if not exists featured_people text check (featured_people is null or length(featured_people) <= 500);

create or replace function public.os_channel_plan_valid(p jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare r jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 20 then return false; end if;
  for r in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(r) <> 'object' then return false; end if;
    if length(coalesce(r ->> 'channel', '')) not between 1 and 40 or length(coalesce(r ->> 'account', '')) not between 1 and 80 then return false; end if;
    if coalesce(r ->> 'status', '') not in ('planned', 'scheduled', 'posted', 'skipped') then return false; end if;
    if r ? 'collab' and jsonb_typeof(r -> 'collab') not in ('array', 'null') then return false; end if;
    if nullif(r ->> 'url', '') is not null and ((r ->> 'url') !~ '^https://' or length(r ->> 'url') > 500) then return false; end if;
    if r ->> 'status' = 'posted' and nullif(r ->> 'url', '') is null then return false; end if;
    if nullif(r ->> 'at', '') is not null and (r ->> 'at') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}' then return false; end if;
  end loop;
  return true;
end $$;
alter table public.os_campaign_items drop constraint if exists os_campaign_items_channel_plan_check;
alter table public.os_campaign_items add constraint os_campaign_items_channel_plan_check check (public.os_channel_plan_valid(channel_plan));

-- Marketing, the reviewer and Growth keep the plan. When every channel in use is scheduled or posted, approved content
-- moves to Scheduled by itself. Publishing keeps its own action (a live link is the proof).
create or replace function public.os_content_channels(p_item text, p_plan jsonb, p_people text default null) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare c public.os_campaign_items; roles text[]; nxt text; first_at timestamptz; note text;
begin
  if public.os_current_person() is null or not public.os_is_staff() then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into c from public.os_campaign_items where id = p_item for update;
  if c.id is null then raise exception 'This content item was not found' using errcode = 'P0002'; end if;
  roles := public.os_content_role(c.id);
  if not (roles && array['founder', 'reviewer', 'marketing', 'growth']) then raise exception 'Only Marketing or Growth can change the channels' using errcode = '42501'; end if;
  if not public.os_channel_plan_valid(p_plan) then raise exception 'Give every channel an account, and a live https:// link when it is posted' using errcode = '22023'; end if;
  nxt := c.workflow_stage;
  if c.workflow_stage = 'final_approved'
     and exists (select 1 from jsonb_array_elements(p_plan) r where r ->> 'status' in ('scheduled', 'posted'))
     and not exists (select 1 from jsonb_array_elements(p_plan) r where r ->> 'status' = 'planned') then nxt := 'scheduled'; end if;
  select min((r ->> 'at')::timestamptz) into first_at from jsonb_array_elements(p_plan) r where nullif(r ->> 'at', '') is not null and r ->> 'status' <> 'skipped';
  select string_agg((r ->> 'channel') || ' ' || (r ->> 'account') || ': ' || (r ->> 'status'), ', ') into note from jsonb_array_elements(p_plan) r;
  perform public.os_content_flow(true);
  update public.os_campaign_items set channel_plan = p_plan, featured_people = nullif(trim(coalesce(p_people, '')), ''), workflow_stage = nxt,
    status = case when nxt is distinct from c.workflow_stage then public.os_content_status_for(nxt) else status end,
    stage_changed_at = case when nxt is distinct from c.workflow_stage then now() else stage_changed_at end,
    publish_at = coalesce(first_at, publish_at) where id = c.id;
  perform public.os_content_log(c.id, 'channels_updated', c.workflow_stage, nxt, null, note);
  perform public.os_content_flow(false);
  return nxt;
end $$;
revoke all on function public.os_content_channels(text, jsonb, text) from public, anon;
grant execute on function public.os_content_channels(text, jsonb, text) to authenticated;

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
    when 'final_approved' then 'Growth: schedule and publish'
    when 'scheduled' then case when coalesce(c.publish_at, (c.planned_publish_date + 1)::timestamp at time zone 'Asia/Jakarta') > now() then 'Already scheduled, posts by itself. Nothing to do yet' else 'Growth: add the live links' end
    when 'published' then case p.status when 'awaiting_report' then 'Growth: 7-day performance report' when 'report_submitted' then 'Manager: review the performance report'
                                        when 'reviewed' then 'Growth: share insights with Marketing' else '—' end
    when 'on_hold' then 'On hold' else '—' end as next_action,
  (select f.url from public.os_content_files f where f.item_id = c.id and f.kind = 'delivery' order by f.round desc, f.id desc limit 1) as latest_file_url,
  c.pillar_version,
  (select f.url from public.os_content_files f where f.item_id = c.id and f.kind = 'delivery' and f.is_final order by f.round desc, f.id desc limit 1) as final_file_url,
  p.status as perf_status, p.due_on as perf_due_on, p.below_target,
  c.channel_plan, c.featured_people, c.publish_at
from public.os_campaign_items c
left join public.os_content_performance p on p.item_id = c.id
where c.workflow_stage is not null;
grant select on public.os_content_tracker to authenticated;
