-- Company OS: quality control (QC) on top of the existing task review machinery. Additive and re-runnable.
--
-- Nothing here is a parallel module. A review request is a round in os_task_submissions (the table assignments
-- already use for proof of work), its evidence goes in os_task_submission_items, and every step is a row in
-- os_task_review_events. What is new:
--
--   Two ways to finish a task
--     Direct:  the person doing it sets Done. Nobody is asked. The task records who completed it and how
--              (completion_path 'direct') and an audit event is written.
--     Review:  the person asks a specific question (os_task_request_review). The task goes to In Review, the reviewers
--              are notified once, and only a reviewer's decision moves it on (completion_path 'review').
--   A task with review_required can never be set Done directly: only its reviewer completes it.
--   In Review is reached only through a request with a question, so nobody gets "please review" with nothing to check.
--
--   Reviewers come from the real organisation: the task's own reviewer or review chain, the requester's supervisor
--   (apprenticeship) or manager (profile), the managers of the task's division, its owner, or the founders. A Manager's
--   or Founder's request goes to the founders by default. review_mode says whether any one reviewer decides ('any'),
--   every tagged reviewer must give input ('all'), or one named person decides ('decider').
--
--   Decisions (os_task_review_decide): accept, revise, clarify (answer; keep open or hand back), escalate (new
--   reviewers, same question), cancel (with a reason). Nobody reviews their own work.
--
--   Sources of truth (os_task_sources): the approved documents, decisions and records around a task, ranked by a
--   context-aware hierarchy, with drafts labelled and conflicts shown instead of resolved. Requests and decisions can
--   cite them; citations are checked against what the person can actually open.
--
--   Notifications: review_requested, review_decided, review_overdue: one per event and person (dedupe keys).
--   Reporting: os_qc_metrics for founders and managers. Search: review questions and decisions are indexed with
--   their task, and "in review" is a search state.

-- ── 1. Columns ────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.os_tasks add column if not exists completion_path text;
alter table public.os_tasks add column if not exists completed_by text references public.os_people (id);
alter table public.os_tasks add column if not exists qc_reviewers text[] not null default '{}';
do $$ begin
  alter table public.os_tasks drop constraint if exists os_tasks_completion_path_check;
  alter table public.os_tasks add constraint os_tasks_completion_path_check check (completion_path is null or completion_path in ('direct', 'review'));
end $$;

alter table public.os_task_submissions add column if not exists request_kind text not null default 'submission';
alter table public.os_task_submissions add column if not exists question text;
alter table public.os_task_submissions add column if not exists completed_summary text;
alter table public.os_task_submissions add column if not exists context text;
alter table public.os_task_submissions add column if not exists reviewers text[] not null default '{}';
alter table public.os_task_submissions add column if not exists review_mode text not null default 'any';
alter table public.os_task_submissions add column if not exists decider_person_id text references public.os_people (id);
alter table public.os_task_submissions add column if not exists due_at timestamptz;
alter table public.os_task_submissions add column if not exists closed_at timestamptz;
alter table public.os_task_submissions add column if not exists close_reason text;
alter table public.os_task_submissions add column if not exists escalation_level int not null default 0;
alter table public.os_task_submissions add column if not exists source_refs jsonb not null default '[]';
do $$ begin
  alter table public.os_task_submissions drop constraint if exists os_task_submissions_status_check;
  alter table public.os_task_submissions add constraint os_task_submissions_status_check
    check (status in ('submitted', 'approved', 'revision_requested', 'superseded', 'answered', 'cancelled'));
  alter table public.os_task_submissions drop constraint if exists os_task_submissions_request_kind_check;
  alter table public.os_task_submissions add constraint os_task_submissions_request_kind_check check (request_kind in ('submission', 'qc'));
  alter table public.os_task_submissions drop constraint if exists os_task_submissions_review_mode_check;
  alter table public.os_task_submissions add constraint os_task_submissions_review_mode_check check (review_mode in ('any', 'all', 'decider'));
  alter table public.os_task_submissions drop constraint if exists os_task_submissions_text_check;
  alter table public.os_task_submissions add constraint os_task_submissions_text_check check (
    (question is null or length(question) <= 2000) and (completed_summary is null or length(completed_summary) <= 3000)
    and (context is null or length(context) <= 3000) and (close_reason is null or length(close_reason) <= 2000)
    and cardinality(reviewers) <= 8 and jsonb_typeof(source_refs) = 'array');
end $$;
create index if not exists os_task_submissions_open_idx on public.os_task_submissions (task_id) where status = 'submitted';
create index if not exists os_task_submissions_reviewers_idx on public.os_task_submissions using gin (reviewers);
create index if not exists os_task_submissions_submitter_idx on public.os_task_submissions (submitter_person_id, submitted_at desc);

alter table public.os_task_review_events add column if not exists meta jsonb not null default '{}';
alter table public.os_task_review_events add column if not exists source_refs jsonb not null default '[]';
alter table public.os_task_review_events alter column submission_id drop not null;
do $$ begin
  alter table public.os_task_review_events drop constraint if exists os_task_review_events_action_check;
  alter table public.os_task_review_events add constraint os_task_review_events_action_check check (action in (
    'started', 'submitted', 'approved', 'revision_requested', 'escalated', 'completed',
    'qc_requested', 'clarified', 'input', 'cancelled', 'reopened'));
end $$;
create index if not exists os_task_review_events_task_idx on public.os_task_review_events (task_id, at);
create index if not exists os_task_review_events_submission_idx on public.os_task_review_events (submission_id) where submission_id is not null;

-- Notification kinds for QC, appended to whatever is allowed now (other migrations add kinds too).
do $$
declare def text; kinds text[];
begin
  select pg_get_constraintdef(oid) into def from pg_constraint where conname = 'os_notifications_kind_check' and conrelid = 'public.os_notifications'::regclass;
  kinds := array(select distinct m[1] from regexp_matches(coalesce(def, ''), '''([a-z0-9_]+)''', 'g') m);
  if def is not null and not kinds @> array['review_requested', 'review_decided', 'review_overdue'] then
    kinds := array(select distinct k from unnest(kinds || array['review_requested', 'review_decided', 'review_overdue']) k order by k);
    alter table public.os_notifications drop constraint os_notifications_kind_check;
    execute format('alter table public.os_notifications add constraint os_notifications_kind_check check (kind in (%s))',
                   (select string_agg(quote_literal(k), ', ' order by k) from unnest(kinds) k));
  end if;
end $$;

-- Open rounds from before this migration get their reviewer list, so they show in the new queues.
update public.os_task_submissions s
   set reviewers = array[public.os_task_current_reviewer(t)],
       due_at = coalesce(s.due_at, s.submitted_at + interval '3 days')
  from public.os_tasks t
 where t.id = s.task_id and s.status = 'submitted' and s.reviewers = '{}' and public.os_task_current_reviewer(t) is not null;
update public.os_tasks t set qc_reviewers = s.reviewers
  from public.os_task_submissions s
 where s.task_id = t.id and s.status = 'submitted' and t.review_state = 'submitted' and t.qc_reviewers = '{}' and s.reviewers <> '{}';

-- ── 2. Small helpers ──────────────────────────────────────────────────────────────────────────────────────────────────
create schema if not exists os_private;

-- A question must ask something a reviewer can check or decide. "Please review", "Done", "Check this" are refused.
-- Mirrored in src/lib/os/qc.ts so the form can say so before sending.
create or replace function os_private.qc_question_ok(p text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(
    length(btrim(p)) >= 15
    and array_length(regexp_split_to_array(btrim(p), '\s+'), 1) >= 4
    and lower(btrim(regexp_replace(p, '[[:punct:]]+', ' ', 'g'))) !~
        '^\s*(please|pls|plz|tolong|mohon)?\s*(review|check|cek|approve|approval|look|see|done|finished|selesai|ready|need approval|needs approval|ready for review|for review|review please|please check)(\s+(this|it|ini|please|pls|thanks|thank you|now|asap|again|my work|the task|this task|for me))*\s*$',
    false)
$$;

create or replace function os_private.qc_name(p text) returns text language sql stable security definer set search_path = '' as $$
  select coalesce(short_name, full_name, p) from public.os_people where id = p
$$;

-- What level someone works at: founder, manager, apprentice or associate.
create or replace function os_private.qc_level(p text) returns text language sql stable security definer set search_path = '' as $$
  select case when x.org_role = 'founder' then 'founder'
              when x.org_role = 'manager' or exists (select 1 from public.os_person_divisions d where d.person_id = p and d.is_manager) then 'manager'
              when x.org_role = 'apprentice' then 'apprentice'
              else 'associate' end
    from public.os_people x where x.id = p
$$;

-- Notifications for QC, written directly so a sweep (no signed-in person) can send them too.
create or replace function os_private.qc_notify(p_person text, p_kind text, p_task text, p_title text, p_body text, p_key text, p_actor text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_person is null or p_person = p_actor then return; end if;
  if not exists (select 1 from public.os_people where id = p_person and status in ('active', 'onboarding') and org_role <> 'guest') then return; end if;
  insert into public.os_notifications (person_id, kind, entity_type, entity_id, title, body, actor_person_id, dedupe_key)
  values (p_person, p_kind, 'task', p_task, left(p_title, 200), left(p_body, 500), p_actor, p_key)
  on conflict (dedupe_key) do nothing;
end $$;

-- ── 3. Who reviews ────────────────────────────────────────────────────────────────────────────────────────────────────
-- Candidates for a task and requester, with the reason. rk orders them; "suggested" marks the default choice:
--   the task's own reviewer / review chain if it has one (founder-assigned work follows its designated reviewer);
--   otherwise a Manager's or Founder's request goes to the founders;
--   otherwise an Associate's or Apprentice's goes to their supervisor, manager or division manager (founders if none).
create or replace function os_private.qc_candidates(t public.os_tasks, p_me text)
returns table (person_id text, reason text, rk int, suggested boolean) language plpgsql stable security definer set search_path = '' as $$
declare lvl text := os_private.qc_level(p_me);
begin
  return query
  with c as (
    select t.review_chain[t.review_step + 1] as pid, 'Next in this task''s review chain' as reason, 1 as rk where cardinality(t.review_chain) > t.review_step
    union all select t.reviewer_person_id, 'Reviewer set on this task', case when cardinality(t.review_chain) > t.review_step then 5 else 1 end where t.reviewer_person_id is not null
    union all select a.manager_person_id, 'Your supervisor (apprenticeship)', 2 from public.os_apprenticeships a
               where a.person_id = p_me and a.status in ('accepted', 'active', 'in_review') and a.manager_person_id is not null
    union all select pr.manager_person_id, 'Your manager', 3 from public.os_person_profiles pr where pr.person_id = p_me and pr.manager_person_id is not null
    union all select d.person_id, 'Manages ' || coalesce(dv.name, d.division_id), 4 from public.os_person_divisions d
               join public.os_people p on p.id = d.person_id left join public.os_divisions dv on dv.id = d.division_id
               where t.division_id is not null and d.division_id = t.division_id and d.is_manager and p.org_role in ('manager', 'founder')
    union all select t.owner_person_id, 'Owns this task', 5 where t.owner_person_id is not null
    union all select p.id, 'Founder', 9 from public.os_people p where p.org_role = 'founder' and p.status = 'active'
  ), ok as (
    select distinct on (c.pid) c.pid, c.reason, c.rk from c
      join public.os_people p on p.id = c.pid and p.status in ('active', 'onboarding') and p.org_role not in ('guest', 'apprentice')
     where c.pid <> p_me and not public.os_task_is_worker(t.id, c.pid)
     order by c.pid, c.rk
  ), pick as (
    select case
      when exists (select 1 from ok where ok.rk = 1) then 1
      when lvl in ('founder', 'manager') then 9
      when exists (select 1 from ok where ok.rk between 2 and 5) then (select min(ok.rk) from ok where ok.rk between 2 and 5)
      else 9 end as r
  )
  select ok.pid, ok.reason, ok.rk, ok.rk = (select r from pick) from ok order by ok.rk, ok.pid;
end $$;

-- The reviewers a request will go to: the person's choice ('founders' = every active founder) or the suggestion.
-- Refuses self-review, unknown people, and, for Confidential or Restricted tasks, anyone who is not a founder, the
-- task's reviewer or a manager of its division (a request must not open a task to someone who could not see it).
create or replace function os_private.qc_pick_reviewers(t public.os_tasks, p_requester text, p_people text[])
returns text[] language plpgsql stable security definer set search_path = '' as $$
declare out text[] := '{}'; x text;
begin
  if p_people is null or cardinality(p_people) = 0 then
    out := array(select c.person_id from os_private.qc_candidates(t, p_requester) c where c.suggested order by c.person_id);
  else
    foreach x in array p_people loop
      if x = 'founders' then
        out := out || array(select p.id from public.os_people p where p.org_role = 'founder' and p.status = 'active' and p.id <> p_requester order by p.id);
      elsif nullif(trim(x), '') is not null then out := out || trim(x);
      end if;
    end loop;
  end if;
  out := array(select v from unnest(out) with ordinality u(v, o) group by v order by min(o));
  if cardinality(out) = 0 then raise exception 'Choose who should review this' using errcode = '22023'; end if;
  if cardinality(out) > 6 then raise exception 'Ask at most six people' using errcode = '22023'; end if;
  foreach x in array out loop
    if x = p_requester or public.os_task_is_worker(t.id, x) then
      raise exception 'Nobody reviews their own work: choose someone who is not working on this task' using errcode = '42501';
    end if;
    if not exists (select 1 from public.os_people p where p.id = x and p.status in ('active', 'onboarding') and p.org_role not in ('guest', 'apprentice')) then
      raise exception 'Unknown reviewer' using errcode = '22023';
    end if;
    if t.sensitivity <> 'Internal' and not (
         exists (select 1 from public.os_people p where p.id = x and p.org_role = 'founder')
         or x is not distinct from t.reviewer_person_id or coalesce(x = any (t.review_chain), false)   -- never null: a null would skip the refusal
         or exists (select 1 from public.os_person_divisions d where d.person_id = x and d.division_id = t.division_id and d.is_manager)) then
      raise exception 'This task is %: choose a founder, its reviewer or a manager of its division', lower(t.sensitivity) using errcode = '42501';
    end if;
  end loop;
  return out;
end $$;

-- For the request form: who can review this task, why, and the default. Only for a task the caller can see.
create or replace function public.os_qc_reviewers(p_task text)
returns table (person_id text, name text, reason text, suggested boolean, is_founder boolean)
language plpgsql stable security definer set search_path = '' as $$
declare me text := public.os_current_person(); t public.os_tasks;
begin
  if me is null then return; end if;
  select * into t from public.os_tasks where id = p_task;
  if t.id is null or not public.os_task_row_visible(t.id, t.project_id, t.company_code, t.division_id, t.sensitivity, t.owner_person_id, t.reviewer_person_id) then return; end if;
  return query select c.person_id, os_private.qc_name(c.person_id), c.reason, c.suggested,
                      exists (select 1 from public.os_people p where p.id = c.person_id and p.org_role = 'founder')
                 from os_private.qc_candidates(t, me) c order by c.suggested desc, c.rk, 2;
end $$;

-- ── 4. Sources of truth ───────────────────────────────────────────────────────────────────────────────────────────────
-- Citations [{type, id}] checked as the caller: only records the person can open are accepted, and nothing that
-- doesn't exist. Runs with the caller's rights (RLS), so it cannot confirm what a person isn't allowed to see.
create or replace function public.os_qc_check_sources(p_refs jsonb) returns jsonb language plpgsql stable set search_path = '' as $$
declare r jsonb; out jsonb := '[]'; ty text; rid text; ok boolean;
begin
  if p_refs is null or jsonb_typeof(p_refs) <> 'array' then return '[]'; end if;
  if jsonb_array_length(p_refs) > 12 then raise exception 'Cite at most 12 sources' using errcode = '22023'; end if;
  for r in select * from jsonb_array_elements(p_refs) loop
    ty := r ->> 'type'; rid := r ->> 'id';
    ok := case ty
      when 'document' then exists (select 1 from public.os_documents x where x.id = rid)
      when 'decision' then exists (select 1 from public.os_decisions x where x.id = rid)
      when 'project' then exists (select 1 from public.os_projects x where x.id = rid)
      when 'task' then exists (select 1 from public.os_tasks x where x.id = rid)
      when 'milestone' then exists (select 1 from public.os_timeline_items x where x.id = rid)
      else false end;
    if not coalesce(ok, false) then raise exception 'A cited source is not available: %', coalesce(rid, '?') using errcode = '22023'; end if;
    if not out @> jsonb_build_array(jsonb_build_object('type', ty, 'id', rid)) then out := out || jsonb_build_object('type', ty, 'id', rid); end if;
  end loop;
  return out;
end $$;

-- The records that should govern a task, ranked. Tier 1 = current approved policy or formal decision; 2 = approved
-- strategy / scope; 3 = approved SOP, plan or brief; 4 = verified system records; 5 = drafts and proposals (not
-- approved); 6 = external references; 7 = superseded (shown only when linked directly, never to rely on).
-- Context: for money questions an approved finance record outranks plans (tier 1); for partner and legal questions a
-- signed agreement does. Conflicts (two current approved documents of the same kind for the same scope) are flagged
-- with the conflict group, never resolved here. Runs with the caller's rights: only what they can open is listed.
create or replace function public.os_task_sources(p_task text)
returns table (kind text, id text, title text, status text, tier int, tier_label text, detail text, url text,
               version text, approved_at timestamptz, updated_at timestamptz, flag text, conflict text, linked boolean)
language plpgsql stable set search_path = '' as $$
#variable_conflict use_column
declare t record; ctx text; divname text;
begin
  select x.id, x.title, x.project_id, x.division_id, x.company_code, coalesce(x.description, '') as d into t from public.os_tasks x where x.id = p_task;
  if t.id is null then return; end if;
  select dv.name into divname from public.os_divisions dv where dv.id = t.division_id;
  ctx := case when coalesce(divname, '') ~* 'financ' or (t.title || ' ' || t.d) ~* '(payment|invoice|budget|refund|transfer|reimburse|pembayaran|anggaran)' then 'finance'
              when (t.title || ' ' || t.d) ~* '(partner|agreement|contract|mou|moa|kerja ?sama|perjanjian)' then 'legal'
              else 'general' end;
  return query
  with docs as (
    -- Governance columns (review and publication state, class) are read when they exist.
    select x.id, x.title, x.status, x.doc_type, x.drive_url, x.version, x.approved_at, x.updated_at, x.next_review_date, x.division_id, to_jsonb(x) as j,
           exists (select 1 from public.os_document_links l where l.document_id = x.id and l.entity_type = 'task' and l.entity_id = t.id) as on_task,
           (t.project_id is not null and exists (select 1 from public.os_document_links l where l.document_id = x.id and l.entity_type = 'project' and l.entity_id = t.project_id)) as on_project
      from public.os_documents x
  ), near as (
    select d.*, d.on_task or d.on_project as direct, coalesce(d.j ->> 'doc_class', case when d.doc_type = 'TPL' then 'template' else 'work' end) as cls,
           (d.status in ('Superseded', 'Archived') or coalesce(d.j ->> 'publication_status', '') in ('superseded', 'archived')) as old
      from docs d
     where d.on_task or d.on_project
        or (d.status = 'Approved' and d.doc_type in ('GOV', 'POL', 'SOP')
            and ((t.division_id is not null and d.division_id = t.division_id) or (d.division_id is null and d.doc_type in ('GOV', 'POL'))))
  ), ranked as (
    select 'document'::text as kind, x.id, x.title, x.status,
      case
        when x.old then 7
        when x.status in ('Draft', 'In Review') then 5
        when x.cls = 'reference' or x.doc_type = 'REF' then 6
        when x.cls = 'template' then 3
        when x.cls = 'record' and x.doc_type in ('MIN', 'MOM') then 4
        when x.status <> 'Approved' then 5
        when ctx = 'finance' and x.doc_type = 'FIN' then 1
        when ctx = 'legal' and x.doc_type = 'CTR' then 1
        when x.doc_type in ('GOV', 'POL') then 1
        when x.doc_type in ('PLN', 'PRP') then 2
        when x.doc_type = 'SOP' then 3
        else 4 end as tier,
      x.cls, x.doc_type, x.drive_url, x.version, x.approved_at, x.updated_at, x.next_review_date, x.direct, x.j,
      case when x.on_project then t.project_id else coalesce(x.division_id, 'company') end as scope
      from near x where x.direct or not x.old
  )
  select r.kind, r.id, r.title, r.status, r.tier,
         case r.tier when 1 then case when ctx = 'finance' and r.doc_type = 'FIN' then 'Verified finance record (authoritative for actual figures)'
                                      when ctx = 'legal' and r.doc_type = 'CTR' then 'Signed agreement (authoritative for terms)'
                                      else 'Approved policy or governance' end
                     when 2 then 'Approved strategy or scope' when 3 then case when r.cls = 'template' then 'Template: the format, not a decision' else 'Approved SOP or working procedure' end
                     when 4 then 'Record' when 5 then 'Working draft: not approved' when 6 then 'External reference'
                     else 'Superseded: do not rely on it' end,
         concat_ws(' · ', r.doc_type, case when r.direct then 'linked here' else 'applies to this division' end),
         r.drive_url, r.version, r.approved_at, r.updated_at,
         case when r.j ->> 'review_state' = 'approved_with_conditions' then 'Approved with conditions: ' || coalesce(r.j ->> 'approval_conditions', 'see the document')
              when r.tier = 7 and r.j ->> 'superseded_by' is not null then 'Replaced by ' || (r.j ->> 'superseded_by')
              when r.tier <= 4 and r.next_review_date is not null and r.next_review_date < current_date then 'Review date passed: check it is still current'
              when r.tier = 5 and exists (select 1 from ranked a where a.tier between 1 and 4 and a.doc_type = r.doc_type and a.scope = r.scope)
                then 'A newer draft: the approved version still applies until this one is approved' end,
         case when r.tier between 1 and 3 and r.doc_type in ('GOV', 'POL', 'PLN') and r.direct and (select count(*) from ranked b where b.direct and b.tier = r.tier and b.doc_type = r.doc_type and b.scope = r.scope) > 1
              then 'Two or more approved ' || case r.doc_type when 'GOV' then 'governance documents' when 'POL' then 'policies' else 'plans' end || ' apply here: confirm which one is current before deciding' end,
         r.direct
    from ranked r
  union all
  select 'decision', x.id, left(x.decision, 200), x.status,
         case x.status when 'Approved' then 1 when 'Proposed' then 5 else 7 end,
         case x.status when 'Approved' then 'Formal decision' when 'Proposed' then 'Proposed decision: not decided' else 'Superseded decision' end,
         concat_ws(' · ', 'Decided by ' || (select coalesce(pp.short_name, pp.full_name) from public.os_people pp where pp.id = x.decided_by), to_char(x.decided_on, 'DD Mon YYYY')),
         case when x.source_link ~ '^https://' then x.source_link end, null, x.decided_on::timestamptz, x.updated_at, null, null,
         x.project_id is not null and x.project_id = t.project_id
    from public.os_decisions x
   where x.status in ('Approved', 'Proposed')
     and ((t.project_id is not null and x.project_id = t.project_id) or (x.project_id is null and t.division_id is not null and x.division_id = t.division_id))
  union all
  select 'project', p.id, p.name, p.status, 4, 'Project record', concat_ws(' · ', 'Owner ' || (select coalesce(pp.short_name, pp.full_name) from public.os_people pp where pp.id = p.owner_person_id), 'Due ' || p.due_date),
         null, null, null, p.updated_at, null, null, true
    from public.os_projects p where p.id = t.project_id
  order by 5, 11 desc nulls last
  limit 60;
end $$;

-- ── 5. Requesting a review ────────────────────────────────────────────────────────────────────────────────────────────
-- Public entry (caller's rights): checks citations as the caller, then hands over to the apply step, which only runs
-- inside this call (os.qc.ctx), so it can't be called on its own.
create or replace function public.os_task_request_review(
  p_task text, p_question text, p_completed text default null, p_context text default null, p_reviewers text[] default null,
  p_mode text default 'any', p_decider text default null, p_items jsonb default '[]', p_sources jsonb default '[]')
returns bigint language plpgsql set search_path = '' as $$
declare refs jsonb := public.os_qc_check_sources(p_sources);
begin
  perform set_config('os.qc.ctx', '1', true);
  return public.os_qc_request_apply(p_task, p_question, p_completed, p_context, p_reviewers, p_mode, p_decider, p_items, refs);
end $$;

create or replace function public.os_qc_request_apply(
  p_task text, p_question text, p_completed text, p_context text, p_reviewers text[], p_mode text, p_decider text, p_items jsonb, p_sources jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person(); t public.os_tasks; sid bigint; rnd int; revs text[]; it jsonb; k text;
        nonText int := 0; q text := nullif(btrim(coalesce(p_question, '')), ''); done text := nullif(btrim(coalesce(p_completed, '')), '');
        mode text := coalesce(nullif(p_mode, ''), 'any'); r text; proj text; who text;
begin
  if coalesce(current_setting('os.qc.ctx', true), '') <> '1' then raise exception 'Use os_task_request_review' using errcode = '42501'; end if;
  perform set_config('os.qc.ctx', '', true);
  if me is null or not exists (select 1 from public.os_people where id = me and org_role <> 'guest' and status in ('active', 'onboarding')) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into t from public.os_tasks where id = p_task for update;
  if t.id is null or not public.os_task_row_visible(t.id, t.project_id, t.company_code, t.division_id, t.sensitivity, t.owner_person_id, t.reviewer_person_id) then
    raise exception 'Unknown task' using errcode = 'P0002';
  end if;
  if not public.os_task_is_worker(t.id, me) then raise exception 'Only the people doing this task can ask for its review' using errcode = '42501'; end if;
  if t.status in ('Done', 'Cancelled') then raise exception 'This task is closed. Reopen it first' using errcode = '22023'; end if;
  if t.review_state = 'submitted' then raise exception 'A review is already open on this task. Wait for the reviewer, or withdraw the request' using errcode = '22023'; end if;
  if t.submission_required then raise exception 'This assignment takes a submission: use Submit work, and add your question there' using errcode = '22023'; end if;
  if t.review_required and q is null then
    if done is null then raise exception 'Say what you completed, or ask the reviewer a question' using errcode = '22023'; end if;
  elsif not os_private.qc_question_ok(q) then
    raise exception 'Ask a specific question: what should the reviewer check or decide? For example: "Does this brief follow the approved Q1 campaign direction?"' using errcode = '22023';
  end if;
  if length(coalesce(q, '')) > 2000 or length(coalesce(done, '')) > 3000 or length(coalesce(p_context, '')) > 3000 then
    raise exception 'Keep the question under 2,000 characters and the notes under 3,000' using errcode = '22023';
  end if;
  if p_items is not null and jsonb_typeof(p_items) = 'array' then
    if jsonb_array_length(p_items) > 20 then raise exception 'Add at most 20 links or files' using errcode = '22023'; end if;
    for it in select * from jsonb_array_elements(p_items) loop
      k := it ->> 'kind';
      if k is null or k not in ('gdoc', 'gsheet', 'gdrive', 'link', 'pdf', 'word', 'image', 'file', 'text') then raise exception 'Unknown evidence type' using errcode = '22023'; end if;
      if k = 'text' and coalesce(btrim(it ->> 'text'), '') = '' then raise exception 'An explanation can''t be empty' using errcode = '22023'; end if;
      if k <> 'text' and coalesce(it ->> 'url', '') !~ '^https://' then raise exception 'Every link must start with https://' using errcode = '22023'; end if;
      if k <> 'text' then nonText := nonText + 1; end if;
    end loop;
  end if;
  if t.evidence_required and nonText = 0 then raise exception 'Add the deliverable or evidence: a link or a file' using errcode = '22023'; end if;

  revs := os_private.qc_pick_reviewers(t, me, p_reviewers);
  if mode not in ('any', 'all', 'decider') then raise exception 'Unknown review mode' using errcode = '22023'; end if;
  if mode = 'all' and cardinality(revs) < 2 then mode := 'any'; end if;
  if mode = 'decider' and (p_decider is null or not p_decider = any (revs)) then raise exception 'The decision-maker must be one of the reviewers' using errcode = '22023'; end if;

  select coalesce(max(round), 0) + 1 into rnd from public.os_task_submissions where task_id = t.id;
  insert into public.os_task_submissions (task_id, round, submitter_person_id, note, request_kind, question, completed_summary, context,
                                          reviewers, review_mode, decider_person_id, due_at, source_refs)
  values (t.id, rnd, me, null, 'qc', q, done, nullif(btrim(coalesce(p_context, '')), ''), revs, mode,
          case when mode = 'decider' then p_decider end,
          now() + case when t.priority ~ '^P1' then interval '1 day' when t.priority ~ '^P2' then interval '2 days' else interval '3 days' end,
          coalesce(p_sources, '[]'))
  returning id into sid;
  if p_items is not null and jsonb_typeof(p_items) = 'array' then
    for it in select * from jsonb_array_elements(p_items) loop
      insert into public.os_task_submission_items (submission_id, kind, url, drive_file_id, file_name, mime_type, size_bytes, text_body)
      values (sid, it ->> 'kind', nullif(it ->> 'url', ''), nullif(it ->> 'drive_file_id', ''), left(nullif(it ->> 'file_name', ''), 300),
              nullif(it ->> 'mime_type', ''), nullif(it ->> 'size_bytes', '')::bigint, nullif(it ->> 'text', ''));
    end loop;
  end if;

  perform public.os_task_flow(true);
  update public.os_tasks set status = 'In Review', review_state = 'submitted', review_step = 0, submitted_at = now(),
                             started_at = coalesce(started_at, now()), qc_reviewers = revs where id = t.id;
  perform public.os_task_flow(false);
  insert into public.os_task_review_events (task_id, submission_id, actor_person_id, action, step, comment, meta, source_refs)
  values (t.id, sid, me, 'qc_requested', 0, coalesce(q, done),
          jsonb_build_object('reviewers', revs, 'mode', mode, 'decider', case when mode = 'decider' then p_decider end, 'from_status', t.status),
          coalesce(p_sources, '[]'));

  who := os_private.qc_name(me);
  select name into proj from public.os_projects where id = t.project_id;
  foreach r in array revs loop
    perform os_private.qc_notify(r, 'review_requested', t.id, 'Review requested: ' || t.title,
      who || ' asks: ' || coalesce(q, 'Please confirm this is complete. ' || done) || coalesce(' · ' || proj, ''),
      'qcreq:' || sid || ':' || r || ':0', me);
  end loop;
  return sid;
end $$;

-- ── 6. Submissions (proof of work) feed the same review engine ────────────────────────────────────────────────────────
-- Same rules as before; new: an optional question, the reviewer list on the round, a default reviewer when the
-- assignment has none set (it used to wait for nobody), review_requested notifications.
drop function if exists public.os_task_submit(text, jsonb, text);
create or replace function public.os_task_submit(p_task text, p_items jsonb, p_note text default null, p_question text default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person(); t public.os_tasks; it jsonb; sid bigint; rnd int;
        files int := 0; nonText int := 0; driveLinks int := 0; k text; revs text[] := '{}'; r text; q text := nullif(btrim(coalesce(p_question, '')), '');
begin
  if me is null or not exists (select 1 from public.os_people where id = me and org_role <> 'guest' and status in ('active', 'onboarding')) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into t from public.os_tasks where id = p_task for update;
  if t.id is null then raise exception 'Unknown task' using errcode = 'P0002'; end if;
  if not public.os_task_is_worker(t.id, me) then raise exception 'Only the person doing this task can submit it' using errcode = '42501'; end if;
  if t.status in ('Done', 'Cancelled') then raise exception 'This task is already closed' using errcode = '22023'; end if;
  if t.review_state = 'submitted' then raise exception 'This work is already waiting for review. Ask the reviewer, or wait for a revision request' using errcode = '22023'; end if;
  if q is not null and not os_private.qc_question_ok(q) then
    raise exception 'Ask a specific question, or leave the question empty' using errcode = '22023';
  end if;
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
    if k in ('pdf', 'word', 'image', 'file') then files := files + 1; end if;
    if k <> 'text' then nonText := nonText + 1; end if;
    if k in ('gdoc', 'gsheet', 'gdrive') then driveLinks := driveLinks + 1; end if;
  end loop;
  if files < t.submission_min_files then raise exception 'This task expects at least % file(s)', t.submission_min_files using errcode = '22023'; end if;
  if t.drive_link_required and driveLinks = 0 then raise exception 'Add the Google Drive link (Doc, Sheet or folder)' using errcode = '22023'; end if;
  if t.evidence_required and nonText = 0 then raise exception 'Add supporting evidence: a link or a file, not only text' using errcode = '22023'; end if;
  if t.review_required then
    r := public.os_task_current_reviewer(t);
    revs := os_private.qc_pick_reviewers(t, me, case when r is not null then array[r] else null end);
  end if;

  update public.os_task_submissions set status = 'superseded', closed_at = now() where task_id = t.id and status = 'submitted';
  select coalesce(max(round), 0) + 1 into rnd from public.os_task_submissions where task_id = t.id;
  insert into public.os_task_submissions (task_id, round, submitter_person_id, note, request_kind, question, reviewers, due_at)
  values (t.id, rnd, me, nullif(trim(coalesce(p_note, '')), ''), 'submission', q, revs,
          case when t.review_required then now() + case when t.priority ~ '^P1' then interval '1 day' when t.priority ~ '^P2' then interval '2 days' else interval '3 days' end end)
  returning id into sid;
  for it in select * from jsonb_array_elements(p_items) loop
    insert into public.os_task_submission_items (submission_id, kind, url, drive_file_id, file_name, mime_type, size_bytes, text_body)
    values (sid, it ->> 'kind', nullif(it ->> 'url', ''), nullif(it ->> 'drive_file_id', ''), left(nullif(it ->> 'file_name', ''), 300),
            nullif(it ->> 'mime_type', ''), nullif(it ->> 'size_bytes', '')::bigint, nullif(it ->> 'text', ''));
  end loop;

  perform public.os_task_flow(true);
  if t.review_required then
    update public.os_tasks set status = 'In Review', review_state = 'submitted', review_step = 0, submitted_at = now(),
                               started_at = coalesce(started_at, now()), qc_reviewers = revs where id = t.id;
  else
    update public.os_tasks set status = 'Done', review_state = 'approved', submitted_at = now(), approved_at = now(),
                               started_at = coalesce(started_at, now()), completion_path = 'direct', completed_by = me where id = t.id;
    update public.os_task_submissions set status = 'approved', closed_at = now() where id = sid;
  end if;
  perform public.os_task_flow(false);
  insert into public.os_task_review_events (task_id, submission_id, actor_person_id, action, step, comment, meta)
  values (t.id, sid, me, 'submitted', 0, q, jsonb_build_object('reviewers', revs));
  foreach r in array revs loop
    perform os_private.qc_notify(r, 'review_requested', t.id, 'Review: ' || t.title,
      'Round ' || rnd || ' submitted by ' || os_private.qc_name(me) || coalesce(': ' || q, '.'), 'qcreq:' || sid || ':' || r || ':0', me);
  end loop;
  perform public.os_track_self(me, t.id, 'You''ve submitted: ' || t.title, 'tracked:submitted:' || sid);
  return rnd;
end $$;

-- ── 7. Deciding ───────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.os_task_review_decide(
  p_task text, p_decision text, p_comment text default null, p_reviewers text[] default null, p_keep_open boolean default false,
  p_mode text default null, p_sources jsonb default '[]')
returns text language plpgsql set search_path = '' as $$
declare refs jsonb := public.os_qc_check_sources(p_sources);
begin
  perform set_config('os.qc.ctx', '1', true);
  return public.os_qc_decide_apply(p_task, p_decision, p_comment, p_reviewers, p_keep_open, p_mode, refs);
end $$;

create or replace function public.os_qc_decide_apply(
  p_task text, p_decision text, p_comment text, p_reviewers text[], p_keep_open boolean, p_mode text, p_sources jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person(); t public.os_tasks; s public.os_task_submissions; c text := nullif(btrim(coalesce(p_comment, '')), '');
        is_rev boolean; founder boolean; revs text[]; nxt text; r text; eid bigint; missing text[]; since bigint; who text; mode text;
begin
  if coalesce(current_setting('os.qc.ctx', true), '') <> '1' then raise exception 'Use os_task_review_decide' using errcode = '42501'; end if;
  perform set_config('os.qc.ctx', '', true);
  if me is null or not exists (select 1 from public.os_people where id = me and org_role <> 'guest' and status in ('active', 'onboarding')) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into t from public.os_tasks where id = p_task for update;
  if t.id is null then raise exception 'Unknown task' using errcode = 'P0002'; end if;
  select * into s from public.os_task_submissions where task_id = t.id and status = 'submitted' order by round desc limit 1 for update;
  if s.id is null or t.review_state <> 'submitted' then raise exception 'This task is not waiting for review' using errcode = 'P0002'; end if;
  if c is not null and length(c) > 5000 then raise exception 'Keep the comment under 5,000 characters' using errcode = '22023'; end if;
  is_rev := me = any (s.reviewers);
  founder := exists (select 1 from public.os_people where id = me and org_role = 'founder' and status = 'active');
  who := os_private.qc_name(me);

  -- Cancel: the requester withdraws, or a reviewer or founder closes a request that is invalid or no longer needed.
  if p_decision = 'cancel' then
    if not (me = s.submitter_person_id or public.os_task_is_worker(t.id, me) or is_rev or founder) then
      raise exception 'Only the requester, a reviewer or a founder can cancel this review' using errcode = '42501';
    end if;
    if c is null then raise exception 'Give a reason for cancelling the review' using errcode = '22023'; end if;
    update public.os_task_submissions set status = 'cancelled', closed_at = now(), close_reason = c, reviewer_person_id = me, reviewed_at = now() where id = s.id;
    perform public.os_task_flow(true);
    update public.os_tasks set status = case when status = 'In Review' then 'In Progress' else status end, review_state = 'none', qc_reviewers = '{}' where id = t.id;
    perform public.os_task_flow(false);
    insert into public.os_task_review_events (task_id, submission_id, actor_person_id, action, step, comment, source_refs)
    values (t.id, s.id, me, 'cancelled', t.review_step, c, p_sources) returning id into eid;
    if me = s.submitter_person_id or public.os_task_is_worker(t.id, me) then
      foreach r in array s.reviewers loop
        perform os_private.qc_notify(r, 'review_decided', t.id, 'Review withdrawn: ' || t.title, who || ': ' || c, 'qcdec:' || eid || ':' || r, me);
      end loop;
    else
      perform os_private.qc_notify(s.submitter_person_id, 'review_decided', t.id, 'Review cancelled: ' || t.title, who || ': ' || c, 'qcdec:' || eid || ':' || s.submitter_person_id, me);
    end if;
    return 'cancelled';
  end if;

  if public.os_task_is_worker(t.id, me) or me = s.submitter_person_id then
    raise exception 'You can''t review your own work' using errcode = '42501';
  end if;
  if not (is_rev or founder) then raise exception 'Only the reviewers on this request, or a founder, can respond' using errcode = '42501'; end if;

  if p_decision = 'clarify' then
    if c is null or length(c) < 5 then raise exception 'Write the answer' using errcode = '22023'; end if;
    insert into public.os_task_review_events (task_id, submission_id, actor_person_id, action, step, comment, meta, source_refs)
    values (t.id, s.id, me, 'clarified', t.review_step, c, jsonb_build_object('keep_open', coalesce(p_keep_open, false)), p_sources) returning id into eid;
    if not coalesce(p_keep_open, false) then
      update public.os_task_submissions set status = 'answered', closed_at = now(), reviewer_person_id = me, reviewed_at = now(), review_comment = c where id = s.id;
      perform public.os_task_flow(true);
      update public.os_tasks set status = 'In Progress', review_state = 'none', qc_reviewers = '{}' where id = t.id;
      perform public.os_task_flow(false);
    end if;
    perform os_private.qc_notify(s.submitter_person_id, 'review_decided', t.id, 'Answer on ' || t.title, who || ': ' || c, 'qcdec:' || eid || ':' || s.submitter_person_id, me);
    return case when coalesce(p_keep_open, false) then 'clarified' else 'answered' end;
  end if;

  if p_decision = 'escalate' then
    if c is null then raise exception 'Say why this needs someone else' using errcode = '22023'; end if;
    revs := os_private.qc_pick_reviewers(t, s.submitter_person_id, coalesce(p_reviewers, array['founders']));
    mode := coalesce(nullif(p_mode, ''), 'any');
    if mode not in ('any', 'all') then mode := 'any'; end if;
    if mode = 'all' and cardinality(revs) < 2 then mode := 'any'; end if;
    update public.os_task_submissions set reviewers = revs, review_mode = mode, decider_person_id = null, escalation_level = escalation_level + 1,
                                          due_at = now() + interval '2 days' where id = s.id;
    perform public.os_task_flow(true);
    update public.os_tasks set qc_reviewers = revs where id = t.id;
    perform public.os_task_flow(false);
    insert into public.os_task_review_events (task_id, submission_id, actor_person_id, action, step, next_person_id, comment, meta, source_refs)
    values (t.id, s.id, me, 'escalated', t.review_step, revs[1], c, jsonb_build_object('reviewers', revs, 'from', s.reviewers, 'mode', mode), p_sources) returning id into eid;
    foreach r in array revs loop
      perform os_private.qc_notify(r, 'review_requested', t.id, 'Escalated for review: ' || t.title,
        who || ' escalated ' || os_private.qc_name(s.submitter_person_id) || '''s question: ' || coalesce(s.question, s.completed_summary, t.title) || ' · Why: ' || c,
        'qcreq:' || s.id || ':' || r || ':' || (s.escalation_level + 1), me);
    end loop;
    perform os_private.qc_notify(s.submitter_person_id, 'review_decided', t.id, 'Your review went to ' || array_to_string(array(select os_private.qc_name(x) from unnest(revs) x), ', '),
      who || ': ' || c, 'qcdec:' || eid || ':' || s.submitter_person_id, me);
    return 'escalated';
  end if;

  if p_decision not in ('accept', 'revise') then raise exception 'Choose accept, request a revision, answer, escalate or cancel' using errcode = '22023'; end if;
  if p_decision = 'revise' and (c is null or length(c) < 10) then raise exception 'Say what needs to change, specifically' using errcode = '22023'; end if;

  -- Input that doesn't decide: someone other than the named decision-maker, or one of several required reviewers.
  if (s.review_mode = 'decider' and me is distinct from s.decider_person_id)
     or (s.review_mode = 'all' and p_decision = 'accept') then
    if s.review_mode = 'all' and not is_rev then raise exception 'Each tagged reviewer gives their own input on this request' using errcode = '42501'; end if;
    insert into public.os_task_review_events (task_id, submission_id, actor_person_id, action, step, comment, meta, source_refs)
    values (t.id, s.id, me, 'input', t.review_step, c, jsonb_build_object('stance', p_decision), p_sources) returning id into eid;
    if s.review_mode = 'all' then
      select max(e.id) into since from public.os_task_review_events e where e.submission_id = s.id and e.action = 'escalated';
      missing := array(select x from unnest(s.reviewers) x where not exists (
        select 1 from public.os_task_review_events e where e.submission_id = s.id and e.action = 'input' and e.actor_person_id = x
           and e.meta ->> 'stance' = 'accept' and e.id > coalesce(since, 0)));
      if cardinality(missing) > 0 then
        perform os_private.qc_notify(s.submitter_person_id, 'review_decided', t.id, who || ' accepted: ' || t.title,
          'Waiting for ' || array_to_string(array(select os_private.qc_name(x) from unnest(missing) x), ', ') || coalesce('. ' || c, ''),
          'qcdec:' || eid || ':' || s.submitter_person_id, me);
        return 'input';
      end if;
      -- Everyone has accepted: fall through and complete.
    else
      perform os_private.qc_notify(s.decider_person_id, 'review_decided', t.id, who || ' gave input on ' || t.title,
        initcap(p_decision) || coalesce(': ' || c, ''), 'qcdec:' || eid || ':' || s.decider_person_id, me);
      perform os_private.qc_notify(s.submitter_person_id, 'review_decided', t.id, who || ' gave input on ' || t.title,
        initcap(p_decision) || coalesce(': ' || c, ''), 'qcdec:' || eid || ':' || s.submitter_person_id, me);
      return 'input';
    end if;
  end if;

  if p_decision = 'revise' then
    update public.os_task_submissions set status = 'revision_requested', reviewer_person_id = me, reviewed_at = now(), closed_at = now(), review_comment = c where id = s.id;
    perform public.os_task_flow(true);
    update public.os_tasks set status = 'In Progress', review_state = 'revision_requested', review_step = 0, qc_reviewers = '{}' where id = t.id;
    perform public.os_task_flow(false);
    insert into public.os_task_review_events (task_id, submission_id, actor_person_id, action, step, comment, source_refs)
    values (t.id, s.id, me, 'revision_requested', t.review_step, c, p_sources) returning id into eid;
    perform os_private.qc_notify(s.submitter_person_id, 'review_decided', t.id, 'Revision requested: ' || t.title, who || ': ' || c, 'qcdec:' || eid || ':' || s.submitter_person_id, me);
    if t.owner_person_id is distinct from s.submitter_person_id then
      perform os_private.qc_notify(t.owner_person_id, 'review_decided', t.id, 'Revision requested: ' || t.title, who || ': ' || c, 'qcdec:' || eid || ':' || t.owner_person_id, me);
    end if;
    return 'revision_requested';
  end if;

  -- Accept. A proof-of-work round with a further step in its review chain passes on to that step.
  nxt := case when s.request_kind = 'submission' then t.review_chain[t.review_step + 2] end;
  if nxt is not null then
    revs := os_private.qc_pick_reviewers(t, s.submitter_person_id, array[nxt]);
    update public.os_task_submissions set reviewers = revs, due_at = now() + interval '2 days' where id = s.id;
    perform public.os_task_flow(true);
    update public.os_tasks set review_step = review_step + 1, qc_reviewers = revs where id = t.id;
    perform public.os_task_flow(false);
    insert into public.os_task_review_events (task_id, submission_id, actor_person_id, action, step, next_person_id, comment, source_refs)
    values (t.id, s.id, me, 'escalated', t.review_step, nxt, c, p_sources) returning id into eid;
    perform os_private.qc_notify(nxt, 'review_requested', t.id, 'Review: ' || t.title, 'Passed on by ' || who || coalesce(': ' || c, '.'), 'qcreq:' || s.id || ':' || nxt || ':s' || (t.review_step + 1), me);
    return 'next_reviewer';
  end if;
  update public.os_task_submissions set status = 'approved', reviewer_person_id = me, reviewed_at = now(), closed_at = now(), review_comment = c where id = s.id;
  perform public.os_task_flow(true);
  update public.os_tasks set status = 'Done', review_state = 'approved', approved_at = now(), qc_reviewers = '{}',
                             completion_path = 'review', completed_by = s.submitter_person_id where id = t.id;
  perform public.os_task_flow(false);
  insert into public.os_task_review_events (task_id, submission_id, actor_person_id, action, step, comment, source_refs)
  values (t.id, s.id, me, 'approved', t.review_step, c, p_sources) returning id into eid;
  perform os_private.qc_notify(s.submitter_person_id, 'review_decided', t.id, 'Accepted: ' || t.title, who || coalesce(': ' || c, ' accepted it.'), 'qcdec:' || eid || ':' || s.submitter_person_id, me);
  if t.owner_person_id is distinct from s.submitter_person_id then
    perform os_private.qc_notify(t.owner_person_id, 'review_decided', t.id, 'Accepted: ' || t.title, who || coalesce(': ' || c, ' accepted it.'), 'qcdec:' || eid || ':' || t.owner_person_id, me);
  end if;
  return 'approved';
end $$;

-- The earlier review call keeps working and goes through the same engine.
create or replace function public.os_task_review(p_task text, p_decision text, p_comment text default null, p_next text default null)
returns text language plpgsql set search_path = '' as $$
begin
  if nullif(p_next, '') is not null then
    return public.os_task_review_decide(p_task, 'escalate', coalesce(nullif(btrim(coalesce(p_comment, '')), ''), 'Passed on for the next review step'), array[p_next]);
  end if;
  if p_decision = 'approve' then return public.os_task_review_decide(p_task, 'accept', p_comment); end if;
  if p_decision = 'revise' then return public.os_task_review_decide(p_task, 'revise', p_comment); end if;
  raise exception 'Choose approve or request a revision' using errcode = '22023';
end $$;

-- ── 8. Status rules on the task itself ────────────────────────────────────────────────────────────────────────────────
create or replace function public.os_tasks_qc_rules() returns trigger language plpgsql security definer set search_path = '' as $$
declare flow boolean := coalesce(current_setting('os.task_flow', true), '') = '1';
        priv boolean := public.os_caller_is_privileged(); me text := public.os_current_person();
begin
  if tg_op = 'INSERT' then
    if not flow then
      new.qc_reviewers := '{}';
      if new.review_required and new.status in ('In Review', 'Done') and not priv then new.status := 'Ready'; end if;
      if new.status = 'In Review' and not priv then new.status := 'In Progress'; end if;
    end if;
    if new.status = 'Done' then new.completion_path := coalesce(new.completion_path, 'direct'); new.completed_by := coalesce(new.completed_by, me);
    else new.completion_path := null; new.completed_by := null; end if;
    return new;
  end if;

  if not flow then
    new.completion_path := old.completion_path; new.completed_by := old.completed_by; new.qc_reviewers := old.qc_reviewers;
    if new.status is distinct from old.status and not priv then
      if new.status = 'In Review' then
        raise exception 'Use Request review on the task: say what the reviewer should check, and they are notified' using errcode = '23514';
      end if;
      if old.review_state = 'submitted' and new.status <> 'Cancelled' then
        raise exception 'This task is waiting for review. The reviewer accepts it or sends it back; you can withdraw the request on the task' using errcode = '23514';
      end if;
      if new.status = 'Done' and old.review_required then
        raise exception 'This task needs review before it is done: use Request review. Only its reviewer can complete it' using errcode = '23514';
      end if;
    end if;
    if new.status = 'Cancelled' and old.review_state = 'submitted' then new.review_state := 'none'; new.qc_reviewers := '{}'; end if;
    if new.status = 'Done' and old.status <> 'Done' then new.completion_path := 'direct'; new.completed_by := me; end if;
  end if;
  if new.status <> 'Done' and old.status = 'Done' then new.completion_path := null; new.completed_by := null; end if;
  return new;
end $$;
drop trigger if exists os_tasks_e_qc on public.os_tasks;
create trigger os_tasks_e_qc before insert or update on public.os_tasks for each row execute function public.os_tasks_qc_rules();

-- Audit: direct completion, reopening, and a request closed because its task was cancelled. History is never rewritten.
create or replace function public.os_tasks_qc_log() returns trigger language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person(); sid bigint;
begin
  if new.status = 'Done' and old.status <> 'Done' and new.completion_path = 'direct' then
    insert into public.os_task_review_events (task_id, actor_person_id, action, step, meta)
    values (new.id, me, 'completed', 0, jsonb_build_object('path', 'direct', 'from_status', old.status));
  elsif old.status = 'Done' and new.status <> 'Done' then
    insert into public.os_task_review_events (task_id, actor_person_id, action, step, meta)
    values (new.id, me, 'reopened', 0, jsonb_build_object('from_status', old.status, 'to_status', new.status, 'previous_path', old.completion_path));
  end if;
  if new.status = 'Cancelled' and old.review_state = 'submitted' then
    update public.os_task_submissions set status = 'cancelled', closed_at = now(), close_reason = 'The task was cancelled'
     where task_id = new.id and status = 'submitted' returning id into sid;
    if sid is not null then
      insert into public.os_task_review_events (task_id, submission_id, actor_person_id, action, step, comment)
      values (new.id, sid, me, 'cancelled', 0, 'The task was cancelled');
    end if;
  end if;
  return null;
end $$;
drop trigger if exists os_tasks_qc_log on public.os_tasks;
create trigger os_tasks_qc_log after update of status on public.os_tasks for each row
  when (new.status is distinct from old.status) execute function public.os_tasks_qc_log();

-- Reviewers can open the task they were asked to review (and keep seeing what they reviewed).
create or replace function public.os_task_row_visible(p_id text, p_project text, p_company text, p_division text, p_sensitivity text, p_owner text, p_reviewer text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.os_can_view(p_company, p_division, p_sensitivity, 'project', coalesce(p_project, ''))
      or (public.os_current_person() is not null
          and (p_owner = public.os_current_person() or p_reviewer = public.os_current_person()
               or exists (select 1 from public.os_task_assignees a where a.task_id = p_id and a.person_id = public.os_current_person())
               or exists (select 1 from public.os_task_submissions s where s.task_id = p_id and public.os_current_person() = any (s.reviewers))))
      or (p_project is not null and p_sensitivity <> 'Restricted' and public.os_is_staff() and public.os_is_project_member(p_project))
$$;

-- ── 9. Overdue reviews ────────────────────────────────────────────────────────────────────────────────────────────────
-- Past its due time: each reviewer is told once per escalation level. Three days later the requester is told they can
-- escalate or withdraw. Nothing is escalated automatically. Run by the nightly cron and when a queue opens.
create or replace function public.os_qc_sweep() returns int language plpgsql security definer set search_path = '' as $$
declare s record; r text; n int := 0;
begin
  for s in select x.*, t.title from public.os_task_submissions x join public.os_tasks t on t.id = x.task_id
            where x.status = 'submitted' and x.due_at is not null and x.due_at < now() and t.review_state = 'submitted' loop
    foreach r in array s.reviewers loop
      perform os_private.qc_notify(r, 'review_overdue', s.task_id, 'Review overdue: ' || s.title,
        os_private.qc_name(s.submitter_person_id) || ' asked: ' || coalesce(s.question, s.completed_summary, 'Please review'),
        'qcdue:' || s.id || ':' || r || ':' || s.escalation_level, null);
      n := n + 1;
    end loop;
    if s.due_at < now() - interval '3 days' then
      perform os_private.qc_notify(s.submitter_person_id, 'review_overdue', s.task_id, 'Still waiting for review: ' || s.title,
        'You can escalate it to someone else or withdraw the request on the task.', 'qcstale:' || s.id || ':' || s.escalation_level, null);
    end if;
  end loop;
  return n;
end $$;

-- ── 10. Reporting ─────────────────────────────────────────────────────────────────────────────────────────────────────
-- Founders see everything; managers see what RLS lets them see (their divisions). Runs with the caller's rights.
create or replace function public.os_qc_metrics(p_from date, p_to date) returns jsonb language plpgsql stable set search_path = '' as $$
declare me text := public.os_current_person(); res jsonb; f timestamptz := p_from::timestamptz; tt timestamptz := (p_to + 1)::timestamptz;
begin
  if me is null or not (public.os_is_founder() or exists (select 1 from public.os_person_divisions d where d.person_id = me and d.is_manager)) then
    raise exception 'Quality reports are for founders and managers' using errcode = '42501';
  end if;
  with tasks as (select * from public.os_tasks where status <> 'Cancelled'),
  subs as (select s.*, t.division_id from public.os_task_submissions s join tasks t on t.id = s.task_id where s.reviewers <> '{}' or s.request_kind = 'qc'),
  inrange as (select * from subs where submitted_at >= f and submitted_at < tt),
  closed as (select * from subs where coalesce(closed_at, reviewed_at) >= f and coalesce(closed_at, reviewed_at) < tt and status in ('approved', 'revision_requested', 'answered', 'cancelled')),
  open as (select * from subs where status = 'submitted')
  select jsonb_build_object(
    'direct_done', (select count(*) from tasks where completed_at >= f and completed_at < tt and completion_path = 'direct'),
    'review_done', (select count(*) from tasks where completed_at >= f and completed_at < tt and (completion_path = 'review' or (approved_at is not null and review_required))),
    'done_unknown', (select count(*) from tasks where completed_at >= f and completed_at < tt and completion_path is null and not (approved_at is not null and review_required)),
    'requested', (select count(*) from inrange),
    'requested_qc', (select count(*) from inrange where request_kind = 'qc'),
    'accepted', (select count(*) from closed where status = 'approved'),
    'revised', (select count(*) from closed where status = 'revision_requested'),
    'answered', (select count(*) from closed where status = 'answered'),
    'cancelled', (select count(*) from closed where status = 'cancelled'),
    'first_pass_accepted', (select count(*) from closed c where c.status = 'approved' and not exists (
        select 1 from public.os_task_submissions p where p.task_id = c.task_id and p.round < c.round and p.status = 'revision_requested')),
    'escalated', (select count(*) from public.os_task_review_events e join tasks t on t.id = e.task_id where e.action = 'escalated' and e.at >= f and e.at < tt),
    'avg_turnaround_hours', (select round(avg(extract(epoch from (coalesce(closed_at, reviewed_at) - submitted_at)) / 3600)::numeric, 1) from closed where status <> 'cancelled'),
    'open', (select count(*) from open),
    'overdue', (select count(*) from open where due_at < now()),
    'reopened', (select count(*) from public.os_task_review_events e join tasks t on t.id = e.task_id where e.action = 'reopened' and e.at >= f and e.at < tt),
    'mandatory_done', (select count(*) from tasks where review_required and completed_at >= f and completed_at < tt),
    'mandatory_open', (select count(*) from tasks where review_required and status not in ('Done', 'Cancelled')),
    'pending_by_reviewer', coalesce((select jsonb_agg(x order by x.n desc) from (
        select r as person_id, (select coalesce(pp.short_name, pp.full_name) from public.os_people pp where pp.id = r) as name, count(*) as n, count(*) filter (where o.due_at < now()) as overdue, min(o.submitted_at) as oldest
          from open o, unnest(o.reviewers) r group by r) x), '[]'),
    'by_division', coalesce((select jsonb_agg(x order by x.requests desc) from (
        select coalesce(s.division_id, '') as division_id, coalesce(d.name, 'No division') as name, count(*) as requests,
               count(*) filter (where s.status = 'revision_requested') as revised,
               count(*) filter (where s.status = 'submitted') as pending,
               count(*) filter (where s.status = 'submitted' and s.due_at < now()) as overdue,
               round(avg(extract(epoch from (coalesce(s.closed_at, s.reviewed_at) - s.submitted_at)) / 3600) filter (where s.status in ('approved', 'revision_requested', 'answered'))::numeric, 1) as avg_hours
          from subs s left join public.os_divisions d on d.id = s.division_id
         where s.submitted_at >= f and s.submitted_at < tt or s.status = 'submitted'
         group by 1, 2) x), '[]')
  ) into res;
  return res;
end $$;

-- ── 11. Board view: who reviews now, and the open question ────────────────────────────────────────────────────────────
create or replace view public.os_assignment_board with (security_invoker = true) as
 select t.id, t.title, t.kind, t.assignment_key, t.template_key, t.status, t.priority, t.due_date, t.owner_person_id, t.reviewer_person_id,
        t.division_id, t.department, t.project_id, t.company_code, t.review_state, t.review_step, t.review_chain, t.started_at, t.submitted_at,
        t.approved_at, t.completed_at, t.submission_required, t.review_required,
        coalesce(t.qc_reviewers[1], t.review_chain[t.review_step + 1], case when t.review_step = 0 then t.reviewer_person_id end) as current_reviewer,
        ls.round as last_round, ls.status as last_submission_status, ls.submitted_at as last_submitted_at,
        (select i.url from public.os_task_submission_items i where i.submission_id = ls.id and i.url is not null order by i.id limit 1) as last_link,
        t.work_category, t.effort, t.origin, t.created_at, t.blocker, t.quality_rating,
        greatest(coalesce(ls.round, 0) - 1, 0) as revision_rounds,
        t.qc_reviewers, ls.question as last_question, ls.due_at as review_due_at, t.completion_path
   from public.os_tasks t
   left join lateral (select s.id, s.round, s.status, s.submitted_at, s.question, s.due_at from public.os_task_submissions s
                       where s.task_id = t.id order by s.round desc limit 1) ls on true
  where t.kind in ('assignment', 'report');

-- ── 12. Search: review questions and decisions are found with their task; "in review" is a state ──────────────────────
create or replace function os_private.search_state(s text) returns text language sql immutable set search_path = '' as $$
  select case
    when s is null then null
    when s ~* '^in review' then 'review'
    when s ~* '^(done|completed|closed|achieved|partly achieved|missed|dropped|delivered|accepted|approved|held|signed|superseded|archived|hired|converted)' then 'closed'
    when s ~* '(cancel|declined|lost|withdrawn|rejected|not selected|void)' then 'closed'
    when s ~* '(block|on hold|info_needed)' then 'blocked'
    when s ~* '^(draft|proposed)' then 'draft'
    else 'open' end
$$;

-- Work in review is still open work: the Open and Overdue filters and the ranking keep including it.
do $$
declare fn record; def text;
begin
  for fn in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.prosrc like '%os_search_index i%' and p.prosrc like '%and i.state = $8%' loop
    def := pg_get_functiondef(fn.oid);
    def := replace(def, 'and i.state = $8''', 'and (i.state = $8 or ($8 = ''''open'''' and i.state = ''''review''''))''');
    def := replace(def, 'i.state in (''''open'''', ''''blocked'''')', 'i.state in (''''open'''', ''''review'''', ''''blocked'''')');
    def := replace(def, 'when ''''open'''' then 2 when ''''blocked'''' then 2', 'when ''''open'''' then 2 when ''''review'''' then 2 when ''''blocked'''' then 2');
    execute def;
  end loop;
end $$;

do $$ begin
  if to_regclass('public.os_search_index') is not null then
    execute $f$
      create or replace function os_private.search_add_reviews() returns trigger language plpgsql security definer set search_path = '' as $b$
      declare extra text; keys text;
      begin
        if new.entity_type in ('task', 'assignment', 'report') then
          select string_agg(concat_ws(' ', s.question, s.completed_summary, s.review_comment, s.close_reason), ' ' order by s.round desc),
                 string_agg(distinct case s.status when 'submitted' then 'review requested qc' when 'approved' then 'accepted after review'
                                       when 'revision_requested' then 'revision requested' else null end, ' ')
            into extra, keys
            from public.os_task_submissions s where s.task_id = new.entity_id and (s.question is not null or s.review_comment is not null or s.reviewers <> '{}');
          extra := concat_ws(' ', extra, (select string_agg(e.comment, ' ') from public.os_task_review_events e
                                           where e.task_id = new.entity_id and e.action in ('clarified', 'input', 'escalated') and e.comment is not null));
        elsif new.entity_type = 'document' then
          keys := lower(new.status);
        end if;
        if coalesce(extra, '') = '' and coalesce(keys, '') = '' then return new; end if;
        new.keywords := concat_ws(' ', new.keywords, keys);
        new.body := left(concat_ws(' ', new.body, extra), 16000);
        new.norm_all := left(os_private.search_norm(concat_ws(' ', new.title, new.entity_id, new.keywords, new.subtitle, new.body)), 20000);
        new.norm_key := left(os_private.search_norm(concat_ws(' ', new.title, new.entity_id, new.keywords)), 600);
        new.tsv := setweight(to_tsvector('simple', os_private.search_norm(concat_ws(' ', new.title, new.entity_id))), 'A')
                || setweight(to_tsvector('simple', os_private.search_norm(new.keywords)), 'B')
                || setweight(to_tsvector('simple', os_private.search_norm(concat_ws(' ', new.subtitle, new.body))), 'C')
                || setweight(to_tsvector('simple', os_private.search_norm(new.content)), 'D');
        return new;
      end $b$;
    $f$;
    execute 'drop trigger if exists os_search_reviews on public.os_search_index';
    execute 'create trigger os_search_reviews before insert or update on public.os_search_index for each row execute function os_private.search_add_reviews()';
    execute 'drop trigger if exists os_search_sync on public.os_task_submissions';
    execute $t$create trigger os_search_sync after insert or update or delete on public.os_task_submissions for each row execute function os_private.search_on_change('task', 'task_id')$t$;
    execute 'drop trigger if exists os_search_sync on public.os_task_review_events';
    execute $t$create trigger os_search_sync after insert on public.os_task_review_events for each row execute function os_private.search_on_change('task', 'task_id')$t$;
    update public.os_search_index set state = os_private.search_state(status) where state is distinct from os_private.search_state(status);
    -- Re-index tasks that already have review history, and documents (status keyword).
    perform os_private.search_build('task', s.task_id) from (select distinct task_id from public.os_task_submissions) s;
    perform os_private.search_build('document', d.id) from public.os_documents d;
  end if;
end $$;

-- ── 13. Grants ────────────────────────────────────────────────────────────────────────────────────────────────────────
revoke all on function os_private.qc_question_ok(text) from public;
revoke all on function os_private.qc_name(text) from public;
revoke all on function os_private.qc_level(text) from public;
revoke all on function os_private.qc_notify(text, text, text, text, text, text, text) from public;
revoke all on function os_private.qc_candidates(public.os_tasks, text) from public;
revoke all on function os_private.qc_pick_reviewers(public.os_tasks, text, text[]) from public;
revoke all on function public.os_qc_reviewers(text) from public, anon;
revoke all on function public.os_qc_check_sources(jsonb) from public, anon;
revoke all on function public.os_task_sources(text) from public, anon;
revoke all on function public.os_task_request_review(text, text, text, text, text[], text, text, jsonb, jsonb) from public, anon;
revoke all on function public.os_qc_request_apply(text, text, text, text, text[], text, text, jsonb, jsonb) from public, anon;
revoke all on function public.os_task_submit(text, jsonb, text, text) from public, anon;
revoke all on function public.os_task_review_decide(text, text, text, text[], boolean, text, jsonb) from public, anon;
revoke all on function public.os_qc_decide_apply(text, text, text, text[], boolean, text, jsonb) from public, anon;
revoke all on function public.os_task_review(text, text, text, text) from public, anon;
revoke all on function public.os_qc_sweep() from public, anon;
revoke all on function public.os_qc_metrics(date, date) from public, anon;
grant execute on function public.os_qc_reviewers(text) to authenticated;
grant execute on function public.os_qc_check_sources(jsonb) to authenticated;
grant execute on function public.os_task_sources(text) to authenticated;
grant execute on function public.os_task_request_review(text, text, text, text, text[], text, text, jsonb, jsonb) to authenticated;
grant execute on function public.os_qc_request_apply(text, text, text, text, text[], text, text, jsonb, jsonb) to authenticated;
grant execute on function public.os_task_submit(text, jsonb, text, text) to authenticated;
grant execute on function public.os_task_review_decide(text, text, text, text[], boolean, text, jsonb) to authenticated;
grant execute on function public.os_qc_decide_apply(text, text, text, text[], boolean, text, jsonb) to authenticated;
grant execute on function public.os_task_review(text, text, text, text) to authenticated;
grant execute on function public.os_qc_sweep() to authenticated, service_role;
grant execute on function public.os_qc_metrics(date, date) to authenticated;
grant select on public.os_assignment_board to authenticated;
