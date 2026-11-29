-- Company OS: assignments, proof of work, review chains and automatic tracking. Additive and re-runnable.
--
-- Lifecycle on the existing statuses (no new status):
--   Assigned  = Backlog / Ready
--   Started   = In Progress   (os_task_start, or automatically from a real activity linked to the assignment)
--   Submitted = In Review     (os_task_submit; review_state 'submitted')
--   Revision  = In Progress   (review_state 'revision_requested')
--   Approved  = Done          (os_task_review approve at the last step, or os_task_submit when no review is needed)
-- A task that requires a submission can reach In Review or Done only through those functions: a direct status change
-- is refused, for everyone. Cancelling stays possible.
--
--   os_tasks: kind, assignment_key, template_key, submission settings, review chain, auto-start signals, timestamps
--   os_task_submissions (one row per round) + os_task_submission_items (links, files, text)
--   os_task_review_events: every approve / revise / escalate, with the comment
--   os_task_signal(person, signal): starts that person's open assignments listening for the signal
--   notification kinds: tracked (the person's own "You've started / submitted"), submission_new, submission_reviewed

-- ── 1. Task columns ────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.os_tasks add column if not exists kind text not null default 'task';
alter table public.os_tasks add column if not exists assignment_key text;
alter table public.os_tasks add column if not exists template_key text;
alter table public.os_tasks add column if not exists submission_required boolean not null default false;
alter table public.os_tasks add column if not exists submission_types text[] not null default '{}';
alter table public.os_tasks add column if not exists submission_min_files int not null default 0;
alter table public.os_tasks add column if not exists drive_link_required boolean not null default false;
alter table public.os_tasks add column if not exists evidence_required boolean not null default false;
alter table public.os_tasks add column if not exists review_required boolean not null default false;
alter table public.os_tasks add column if not exists review_chain text[] not null default '{}';
alter table public.os_tasks add column if not exists auto_start_on text[] not null default '{}';
alter table public.os_tasks add column if not exists submission_note text;           -- what to submit, in words
alter table public.os_tasks add column if not exists review_step int not null default 0;
alter table public.os_tasks add column if not exists review_state text not null default 'none';
alter table public.os_tasks add column if not exists started_at timestamptz;
alter table public.os_tasks add column if not exists submitted_at timestamptz;
alter table public.os_tasks add column if not exists approved_at timestamptz;
do $$ begin
  alter table public.os_tasks drop constraint if exists os_tasks_kind_check;
  alter table public.os_tasks add constraint os_tasks_kind_check check (kind in ('task', 'assignment', 'report'));
  alter table public.os_tasks drop constraint if exists os_tasks_review_state_check;
  alter table public.os_tasks add constraint os_tasks_review_state_check check (review_state in ('none', 'submitted', 'revision_requested', 'approved'));
  alter table public.os_tasks drop constraint if exists os_tasks_submission_types_check;
  alter table public.os_tasks add constraint os_tasks_submission_types_check check (submission_types <@ array['gdoc', 'gsheet', 'gdrive', 'link', 'pdf', 'word', 'image', 'file', 'text']::text[]);
  alter table public.os_tasks drop constraint if exists os_tasks_min_files_check;
  alter table public.os_tasks add constraint os_tasks_min_files_check check (submission_min_files between 0 and 50);
  alter table public.os_tasks drop constraint if exists os_tasks_auto_start_check;
  alter table public.os_tasks add constraint os_tasks_auto_start_check check (auto_start_on <@ array['report_doc', 'document', 'submission_upload', 'campaign_item', 'content_request', 'content_pillar', 'request_upload', 'partnership', 'recruitment', 'creator', 'checklist']::text[]);
end $$;
create unique index if not exists os_tasks_assignment_key_idx on public.os_tasks (assignment_key) where assignment_key is not null;
create index if not exists os_tasks_kind_idx on public.os_tasks (kind) where kind <> 'task';

-- Settings people may set when creating or editing a task. State columns (review_step, review_state, *_at) are not
-- writable through the API at all.
grant insert (kind, submission_required, submission_types, submission_min_files, drive_link_required, evidence_required, review_required, review_chain, auto_start_on, submission_note),
      update (kind, submission_required, submission_types, submission_min_files, drive_link_required, evidence_required, review_required, review_chain, auto_start_on, submission_note)
  on public.os_tasks to authenticated;

-- ── 2. Submissions ─────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_task_submissions (
  id                   bigint generated always as identity primary key,
  task_id              text not null references public.os_tasks (id) on delete cascade,
  round                int not null,
  submitter_person_id  text not null references public.os_people (id),
  submitted_at         timestamptz not null default now(),
  note                 text check (note is null or length(note) <= 5000),
  status               text not null default 'submitted' check (status in ('submitted', 'approved', 'revision_requested', 'superseded')),
  reviewer_person_id   text references public.os_people (id),
  reviewed_at          timestamptz,
  review_comment       text check (review_comment is null or length(review_comment) <= 5000),
  unique (task_id, round)
);
create index if not exists os_task_submissions_task_idx on public.os_task_submissions (task_id, round desc);

create table if not exists public.os_task_submission_items (
  id              bigint generated always as identity primary key,
  submission_id   bigint not null references public.os_task_submissions (id) on delete cascade,
  kind            text not null check (kind in ('gdoc', 'gsheet', 'gdrive', 'link', 'pdf', 'word', 'image', 'file', 'text')),
  url             text check (url is null or url ~ '^https://'),
  drive_file_id   text,
  file_name       text check (file_name is null or length(file_name) <= 300),
  mime_type       text,
  size_bytes      bigint,
  text_body       text check (text_body is null or length(text_body) <= 10000),
  check (url is not null or text_body is not null)
);
create index if not exists os_task_submission_items_sub_idx on public.os_task_submission_items (submission_id);

create table if not exists public.os_task_review_events (
  id                 bigint generated always as identity primary key,
  task_id            text not null references public.os_tasks (id) on delete cascade,
  submission_id      bigint references public.os_task_submissions (id) on delete set null,
  at                 timestamptz not null default now(),
  actor_person_id    text references public.os_people (id),
  action             text not null check (action in ('started', 'submitted', 'approved', 'revision_requested', 'escalated', 'completed')),
  step               int,
  next_person_id     text references public.os_people (id),
  comment            text check (comment is null or length(comment) <= 5000)
);
create index if not exists os_task_review_events_task_idx on public.os_task_review_events (task_id, at);

-- Readable by anyone who can read the task (the os_tasks policies apply to the subquery). Written only by functions.
do $$
declare t text;
begin
  foreach t in array array['os_task_submissions', 'os_task_submission_items', 'os_task_review_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
drop policy if exists os_task_submissions_read on public.os_task_submissions;
create policy os_task_submissions_read on public.os_task_submissions for select to authenticated
  using (exists (select 1 from public.os_tasks t where t.id = task_id));
drop policy if exists os_task_submission_items_read on public.os_task_submission_items;
create policy os_task_submission_items_read on public.os_task_submission_items for select to authenticated
  using (exists (select 1 from public.os_task_submissions s where s.id = submission_id));
drop policy if exists os_task_review_events_read on public.os_task_review_events;
create policy os_task_review_events_read on public.os_task_review_events for select to authenticated
  using (exists (select 1 from public.os_tasks t where t.id = task_id));

-- ── 3. Notifications: the new kinds ────────────────────────────────────────────────────────────────────────────────
do $$ begin
  alter table public.os_notifications drop constraint if exists os_notifications_kind_check;
  alter table public.os_notifications add constraint os_notifications_kind_check check (kind in
    ('event_invited', 'event_rescheduled', 'event_cancelled', 'task_assigned', 'task_due_changed', 'candidate_new', 'candidate_assigned',
     'access_requested', 'access_decided', 'request_new', 'request_approval', 'request_update', 'finance_update', 'legal_update', 'legal_reminder',
     'mention', 'comment_reply', 'meeting_update', 'tracked', 'submission_new', 'submission_reviewed'));
end $$;

-- The person's own tracking note ("You've started …"). os_notify never notifies the actor, so this one is separate.
-- One per task and event (dedupe key), so a repeated signal never repeats the toast.
create or replace function public.os_track_self(p_person text, p_task text, p_title text, p_key text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_person is null then return; end if;
  insert into public.os_notifications (person_id, kind, entity_type, entity_id, title, body, actor_person_id, dedupe_key)
  values (p_person, 'tracked', 'task', p_task, left(p_title, 200), null, p_person, p_key)
  on conflict (dedupe_key) do nothing;
end $$;
revoke all on function public.os_track_self(text, text, text, text) from public, anon, authenticated;

-- ── 4. Rules ───────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.os_task_is_worker(p_task text, p_person text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.os_tasks t where t.id = p_task and t.owner_person_id = p_person)
      or exists (select 1 from public.os_task_assignees a where a.task_id = p_task and a.person_id = p_person)
$$;
revoke all on function public.os_task_is_worker(text, text) from public, anon, authenticated;

-- The reviewer at the current step: the chain if there is one, else the task's reviewer.
create or replace function public.os_task_current_reviewer(t public.os_tasks) returns text
language sql immutable as $$
  select coalesce(t.review_chain[t.review_step + 1], case when t.review_step = 0 then t.reviewer_person_id end)
$$;

-- Guard: status into In Review / Done and the state columns move only inside the flow functions (which set
-- os.task_flow for their own statement). Submission settings change only for people who direct the work.
create or replace function public.os_tasks_submission_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare flow boolean := coalesce(current_setting('os.task_flow', true), '') = '1';
        me text := public.os_current_person();
begin
  if tg_op = 'INSERT' then
    if not flow then
      new.review_step := 0; new.review_state := 'none'; new.started_at := null; new.submitted_at := null; new.approved_at := null;
      if new.submission_required and new.status in ('In Review', 'Done') then new.status := 'Ready'; end if;
    end if;
    return new;
  end if;
  if not flow then
    new.review_step := old.review_step; new.review_state := old.review_state; new.started_at := old.started_at;
    new.submitted_at := old.submitted_at; new.approved_at := old.approved_at;
    if old.submission_required and new.status is distinct from old.status and new.status in ('In Review', 'Done') then
      raise exception 'This task needs a submission: use Submit work on the task. It is marked done when the work is submitted%.',
        case when old.review_required then ' and approved' else '' end using errcode = '23514';
    end if;
    if (new.submission_required, new.submission_types, new.submission_min_files, new.drive_link_required, new.evidence_required, new.review_required, new.review_chain, new.kind)
       is distinct from (old.submission_required, old.submission_types, old.submission_min_files, old.drive_link_required, old.evidence_required, old.review_required, old.review_chain, old.kind)
       and me is not null and not coalesce(public.os_is_founder() or me = old.created_by or me = old.reviewer_person_id
            or (old.division_id is not null and me is distinct from old.owner_person_id and public.os_workspace_lead(old.division_id)), false) then
      raise exception 'Only the person who set this task, its reviewer, the division lead or a founder can change what must be submitted' using errcode = '42501';
    end if;
    -- Reopening a finished task clears its approval.
    if old.status = 'Done' and new.status <> 'Done' and old.submission_required then new.review_state := 'none'; new.approved_at := null; end if;
  end if;
  return new;
end $$;
revoke all on function public.os_tasks_submission_guard() from public, anon, authenticated;
drop trigger if exists os_tasks_d_submission on public.os_tasks;
create trigger os_tasks_d_submission before insert or update on public.os_tasks for each row execute function public.os_tasks_submission_guard();

create or replace function public.os_task_flow(p_on boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform set_config('os.task_flow', case when p_on then '1' else '' end, true);
end $$;
revoke all on function public.os_task_flow(boolean) from public, anon, authenticated;

-- ── 5. Start ───────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.os_task_start_internal(p_task text, p_person text, p_how text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare t public.os_tasks;
begin
  select * into t from public.os_tasks where id = p_task for update;
  if t.id is null or t.started_at is not null or t.status not in ('Backlog', 'Ready') then return false; end if;
  perform public.os_task_flow(true);
  update public.os_tasks set status = 'In Progress', started_at = now() where id = t.id;
  perform public.os_task_flow(false);
  insert into public.os_task_review_events (task_id, actor_person_id, action, comment) values (t.id, p_person, 'started', p_how);
  perform public.os_track_self(p_person, t.id, 'You''ve started: ' || t.title, 'tracked:started:' || t.id);
  return true;
end $$;
revoke all on function public.os_task_start_internal(text, text, text) from public, anon, authenticated;

-- The person starts their own task (button), or a page that is the work itself calls it.
create or replace function public.os_task_start(p_task text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare me text := public.os_current_person();
begin
  if me is null or not public.os_is_staff() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not public.os_task_is_worker(p_task, me) then raise exception 'Only the person doing this task can start it' using errcode = '42501'; end if;
  return public.os_task_start_internal(p_task, me, 'manual');
end $$;
revoke all on function public.os_task_start(text) from public, anon;
grant execute on function public.os_task_start(text) to authenticated;

-- A real activity happened (a calendar item, a brief, a partner record, a candidate stage, a report document …):
-- start the person's open assignments that listen for it. Never fails the write that triggered it.
create or replace function public.os_task_signal(p_person text, p_signal text) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  if p_person is null then return 0; end if;
  for r in select t.id from public.os_tasks t
           where p_signal = any (t.auto_start_on) and t.started_at is null and t.status in ('Backlog', 'Ready')
             and (t.owner_person_id = p_person or exists (select 1 from public.os_task_assignees a where a.task_id = t.id and a.person_id = p_person))
  loop
    if public.os_task_start_internal(r.id, p_person, 'auto:' || p_signal) then n := n + 1; end if;
  end loop;
  return n;
exception when others then
  return 0;
end $$;
revoke all on function public.os_task_signal(text, text) from public, anon, authenticated;

-- Signals for one specific task (a document linked to it, a file uploaded to it).
create or replace function public.os_task_signal_one(p_task text, p_person text, p_signal text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.os_tasks where id = p_task and (p_signal = any (auto_start_on) or p_signal in ('submission_upload', 'report_doc'))) then return false; end if;
  if not public.os_task_is_worker(p_task, p_person) then return false; end if;
  return public.os_task_start_internal(p_task, p_person, 'auto:' || p_signal);
exception when others then
  return false;
end $$;
revoke all on function public.os_task_signal_one(text, text, text) from public, anon, authenticated;

-- Server routes (service role) call this after creating a report document or uploading a file for the person.
create or replace function public.os_task_signal_for(p_task text, p_person text, p_signal text) returns boolean
language sql volatile security definer set search_path = '' as $$ select public.os_task_signal_one(p_task, p_person, p_signal) $$;
revoke all on function public.os_task_signal_for(text, text, text) from public, anon, authenticated;
grant execute on function public.os_task_signal_for(text, text, text) to service_role;

-- Trigger glue. Each reads who acted from the row (or the session) and passes the signal on.
create or replace function public.os_signal_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
declare who text; sig text := tg_argv[0]; j jsonb := to_jsonb(new);
begin
  who := coalesce(public.os_current_person(), j ->> tg_argv[1]);
  if sig = 'document' then
    if j ->> 'entity_type' = 'task' then perform public.os_task_signal_one(j ->> 'entity_id', who, 'document'); end if;
  elsif sig = 'content_request' then
    if j ->> 'type_code' = 'content_brief' then perform public.os_task_signal(who, 'content_request'); end if;
  else
    perform public.os_task_signal(who, sig);
  end if;
  return null;
exception when others then
  return null;
end $$;
revoke all on function public.os_signal_trigger() from public, anon, authenticated;

do $$ begin
  if to_regclass('public.os_campaign_items') is not null then
    drop trigger if exists os_campaign_items_z_signal on public.os_campaign_items;
    create trigger os_campaign_items_z_signal after insert on public.os_campaign_items for each row execute function public.os_signal_trigger('campaign_item', 'created_by');
  end if;
  if to_regclass('public.os_requests') is not null then
    drop trigger if exists os_requests_z_signal on public.os_requests;
    create trigger os_requests_z_signal after insert on public.os_requests for each row execute function public.os_signal_trigger('content_request', 'requester_person_id');
  end if;
  if to_regclass('public.os_partnerships') is not null then
    drop trigger if exists os_partnerships_z_signal on public.os_partnerships;
    create trigger os_partnerships_z_signal after insert or update on public.os_partnerships for each row execute function public.os_signal_trigger('partnership', 'owner_person_id');
  end if;
  if to_regclass('public.os_recruitment_stage_history') is not null then
    drop trigger if exists os_recruitment_stage_history_z_signal on public.os_recruitment_stage_history;
    create trigger os_recruitment_stage_history_z_signal after insert on public.os_recruitment_stage_history for each row execute function public.os_signal_trigger('recruitment', 'actor_person_id');
  end if;
  if to_regclass('public.os_growth_creators') is not null then
    drop trigger if exists os_growth_creators_z_signal on public.os_growth_creators;
    create trigger os_growth_creators_z_signal after insert on public.os_growth_creators for each row execute function public.os_signal_trigger('creator', 'created_by');
  end if;
  if to_regclass('public.os_document_links') is not null then
    drop trigger if exists os_document_links_z_signal on public.os_document_links;
    create trigger os_document_links_z_signal after insert on public.os_document_links for each row execute function public.os_signal_trigger('document', 'created_by');
  end if;
end $$;

-- ── 6. Submit ──────────────────────────────────────────────────────────────────────────────────────────────────────
-- p_items: [{kind, url?, drive_file_id?, file_name?, mime_type?, size_bytes?, text?}]. Checked against the task's
-- settings; the previous open round is kept and marked superseded.
create or replace function public.os_task_submit(p_task text, p_items jsonb, p_note text default null) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare me text := public.os_current_person(); t public.os_tasks; it jsonb; sid bigint; rnd int;
        kinds text[] := '{}'; files int := 0; nonText int := 0; driveLinks int := 0; k text; reviewer text;
begin
  if me is null or not public.os_is_staff() then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into t from public.os_tasks where id = p_task for update;
  if t.id is null then raise exception 'Unknown task' using errcode = 'P0002'; end if;
  if not public.os_task_is_worker(t.id, me) then raise exception 'Only the person doing this task can submit it' using errcode = '42501'; end if;
  if t.status in ('Done', 'Cancelled') then raise exception 'This task is already closed' using errcode = '22023'; end if;
  if t.review_state = 'submitted' then raise exception 'This work is already waiting for review. Ask the reviewer, or wait for a revision request' using errcode = '22023'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one link, file or explanation' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 60 then raise exception 'Too many items in one submission' using errcode = '22023'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    k := it ->> 'kind';
    if k is null or k not in ('gdoc', 'gsheet', 'gdrive', 'link', 'pdf', 'word', 'image', 'file', 'text') then raise exception 'Unknown submission type' using errcode = '22023'; end if;
    if k = 'text' and coalesce(trim(it ->> 'text'), '') = '' then raise exception 'An explanation can''t be empty' using errcode = '22023'; end if;
    if k <> 'text' and coalesce(it ->> 'url', '') !~ '^https://' then raise exception 'Every link must start with https://' using errcode = '22023'; end if;
    if array_length(t.submission_types, 1) > 0 and not (k = any (t.submission_types) or (k in ('pdf', 'word', 'image') and 'file' = any (t.submission_types))) then
      raise exception 'This task doesn''t accept that kind of submission' using errcode = '22023';
    end if;
    kinds := kinds || k;
    if k in ('pdf', 'word', 'image', 'file') then files := files + 1; end if;
    if k <> 'text' then nonText := nonText + 1; end if;
    if k in ('gdoc', 'gsheet', 'gdrive') then driveLinks := driveLinks + 1; end if;
  end loop;
  if files < t.submission_min_files then raise exception 'This task expects at least % file(s)', t.submission_min_files using errcode = '22023'; end if;
  if t.drive_link_required and driveLinks = 0 then raise exception 'Add the Google Drive link (Doc, Sheet or folder)' using errcode = '22023'; end if;
  if t.evidence_required and nonText = 0 then raise exception 'Add supporting evidence: a link or a file, not only text' using errcode = '22023'; end if;

  update public.os_task_submissions set status = 'superseded' where task_id = t.id and status = 'submitted';
  select coalesce(max(round), 0) + 1 into rnd from public.os_task_submissions where task_id = t.id;
  insert into public.os_task_submissions (task_id, round, submitter_person_id, note) values (t.id, rnd, me, nullif(trim(coalesce(p_note, '')), '')) returning id into sid;
  for it in select * from jsonb_array_elements(p_items) loop
    insert into public.os_task_submission_items (submission_id, kind, url, drive_file_id, file_name, mime_type, size_bytes, text_body)
    values (sid, it ->> 'kind', nullif(it ->> 'url', ''), nullif(it ->> 'drive_file_id', ''), left(nullif(it ->> 'file_name', ''), 300),
            nullif(it ->> 'mime_type', ''), nullif(it ->> 'size_bytes', '')::bigint, nullif(it ->> 'text', ''));
  end loop;

  perform public.os_task_flow(true);
  if t.review_required then
    update public.os_tasks set status = 'In Review', review_state = 'submitted', review_step = 0, submitted_at = now(), started_at = coalesce(started_at, now()) where id = t.id;
  else
    update public.os_tasks set status = 'Done', review_state = 'approved', submitted_at = now(), approved_at = now(), started_at = coalesce(started_at, now()) where id = t.id;
    update public.os_task_submissions set status = 'approved' where id = sid;
  end if;
  perform public.os_task_flow(false);
  insert into public.os_task_review_events (task_id, submission_id, actor_person_id, action, step) values (t.id, sid, me, 'submitted', 0);
  select * into t from public.os_tasks where id = t.id;
  reviewer := public.os_task_current_reviewer(t);
  if t.review_required and reviewer is not null then
    perform public.os_notify(reviewer, 'submission_new', 'task', t.id, 'Review: ' || t.title, 'Round ' || rnd || ' submitted by ' || coalesce((select coalesce(short_name, full_name) from public.os_people where id = me), me) || '.', 'submission:' || sid || ':' || reviewer);
  end if;
  perform public.os_track_self(me, t.id, 'You''ve submitted: ' || t.title, 'tracked:submitted:' || sid);
  return rnd;
end $$;
revoke all on function public.os_task_submit(text, jsonb, text) from public, anon;
grant execute on function public.os_task_submit(text, jsonb, text) to authenticated;

-- ── 7. Review ──────────────────────────────────────────────────────────────────────────────────────────────────────
-- approve: next step of the chain (or p_next, to bring in a Director), else Done.
-- revise:  back to In Progress with the comment; the submission is kept.
create or replace function public.os_task_review(p_task text, p_decision text, p_comment text default null, p_next text default null) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare me text := public.os_current_person(); t public.os_tasks; s public.os_task_submissions; cur text; nxt text;
begin
  if me is null or not public.os_is_staff() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_decision not in ('approve', 'revise') then raise exception 'Choose approve or request a revision' using errcode = '22023'; end if;
  select * into t from public.os_tasks where id = p_task for update;
  if t.id is null or t.review_state <> 'submitted' then raise exception 'This task is not waiting for review' using errcode = 'P0002'; end if;
  cur := public.os_task_current_reviewer(t);
  if not (me = cur or public.os_is_founder()) then raise exception 'Only the reviewer at this step (or a founder) can review this' using errcode = '42501'; end if;
  if me = t.owner_person_id and not public.os_is_founder() then raise exception 'You can''t review your own work' using errcode = '42501'; end if;
  select * into s from public.os_task_submissions where task_id = t.id and status = 'submitted' order by round desc limit 1;
  perform public.os_task_flow(true);
  if p_decision = 'revise' then
    if coalesce(trim(p_comment), '') = '' then perform public.os_task_flow(false); raise exception 'Say what needs to change' using errcode = '22023'; end if;
    update public.os_task_submissions set status = 'revision_requested', reviewer_person_id = me, reviewed_at = now(), review_comment = trim(p_comment) where id = s.id;
    update public.os_tasks set status = 'In Progress', review_state = 'revision_requested', review_step = 0 where id = t.id;
    perform public.os_task_flow(false);
    insert into public.os_task_review_events (task_id, submission_id, actor_person_id, action, step, comment) values (t.id, s.id, me, 'revision_requested', t.review_step, trim(p_comment));
    perform public.os_notify(t.owner_person_id, 'submission_reviewed', 'task', t.id, 'Revision requested: ' || t.title, left(trim(p_comment), 300), 'review:' || s.id || ':revise');
    return 'revision_requested';
  end if;
  -- approve
  nxt := coalesce(nullif(p_next, ''), t.review_chain[t.review_step + 2]);
  if nxt is not null then
    if not exists (select 1 from public.os_people where id = nxt and status in ('active', 'onboarding') and org_role <> 'guest') then
      perform public.os_task_flow(false); raise exception 'Unknown reviewer' using errcode = '22023';
    end if;
    if nullif(p_next, '') is not null then
      -- Bring someone in (for example a Director): they become the next step of this task's chain.
      update public.os_tasks set review_chain = (case when cardinality(review_chain) = 0 then array[coalesce(cur, me)] else review_chain[1:review_step + 1] end) || nxt,
                                 review_step = review_step + 1 where id = t.id;
    else
      update public.os_tasks set review_step = review_step + 1 where id = t.id;
    end if;
    perform public.os_task_flow(false);
    insert into public.os_task_review_events (task_id, submission_id, actor_person_id, action, step, next_person_id, comment) values (t.id, s.id, me, 'escalated', t.review_step, nxt, nullif(trim(coalesce(p_comment, '')), ''));
    perform public.os_notify(nxt, 'submission_new', 'task', t.id, 'Review: ' || t.title, coalesce('Passed on by ' || (select coalesce(short_name, full_name) from public.os_people where id = me), '') || coalesce(': ' || nullif(trim(coalesce(p_comment, '')), ''), '.'), 'submission:' || s.id || ':' || nxt);
    return 'next_reviewer';
  end if;
  update public.os_task_submissions set status = 'approved', reviewer_person_id = me, reviewed_at = now(), review_comment = nullif(trim(coalesce(p_comment, '')), '') where id = s.id;
  update public.os_tasks set status = 'Done', review_state = 'approved', approved_at = now() where id = t.id;
  perform public.os_task_flow(false);
  insert into public.os_task_review_events (task_id, submission_id, actor_person_id, action, step, comment) values (t.id, s.id, me, 'approved', t.review_step, nullif(trim(coalesce(p_comment, '')), ''));
  perform public.os_notify(t.owner_person_id, 'submission_reviewed', 'task', t.id, 'Approved: ' || t.title, nullif(trim(coalesce(p_comment, '')), ''), 'review:' || s.id || ':approve');
  return 'approved';
end $$;
revoke all on function public.os_task_review(text, text, text, text) from public, anon;
grant execute on function public.os_task_review(text, text, text, text) to authenticated;

-- ── 8. Assignment board ────────────────────────────────────────────────────────────────────────────────────────────
create or replace view public.os_assignment_board with (security_invoker = true) as
select t.id, t.title, t.kind, t.assignment_key, t.template_key, t.status, t.priority, t.due_date, t.owner_person_id, t.reviewer_person_id,
       t.division_id, t.department, t.project_id, t.company_code, t.review_state, t.review_step, t.review_chain, t.started_at, t.submitted_at,
       t.approved_at, t.completed_at, t.submission_required, t.review_required,
       coalesce(t.review_chain[t.review_step + 1], case when t.review_step = 0 then t.reviewer_person_id end) as current_reviewer,
       ls.round as last_round, ls.status as last_submission_status, ls.submitted_at as last_submitted_at,
       (select i.url from public.os_task_submission_items i where i.submission_id = ls.id and i.url is not null order by i.id limit 1) as last_link
from public.os_tasks t
left join lateral (select s.id, s.round, s.status, s.submitted_at from public.os_task_submissions s where s.task_id = t.id order by s.round desc limit 1) ls on true
where t.kind in ('assignment', 'report');
grant select on public.os_assignment_board to authenticated;
