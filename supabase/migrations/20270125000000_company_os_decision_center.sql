-- Company OS: Decision Center.
--
-- One place where founders and managers see every open company decision, answer it by choosing one of its options,
-- and where the OS then updates the records the decision changes, in the same transaction.
--
-- Reused, not duplicated:
--   * os_decisions (OD-xxxx) stays the company decision log and becomes the decision memory. It gains the structure
--     a decision needs before it is made (question, context, options, recommendation, owner, deadline) and after
--     (chosen option, effective date, implementation status, the decision it replaces).
--   * Programme decisions (os_programme_decisions, GIF and Step Up) keep their own register and answer flow
--     (os_programme_decide). The Decision Center lists them beside company decisions and links to their page; the
--     OD row that os_programme_decide writes is tied back to the earlier proposed OD for the same code, so the same
--     decision never appears twice.
--   * Notifications go through os_notify; the weekly update already drafts an item for every decision
--     (os_decisions_capture); row changes are kept by the existing audit and change-history triggers.
--
-- New:
--   * os_decision_impacts: the impact map. One row per record a decision changes once an option is approved: which
--     module, which record, which field, the value before (captured at apply time) and after, whether it is applied
--     automatically or becomes a follow-up task, and whether it is financial.
--   * os_decision_events: append-only history of every action on a decision, with the result of each impact.
--   * os_decision_decide: the only way to answer. Checks the approver, requires explicit confirmation when any
--     financial record changes, applies the impacts, creates follow-up tasks, notifies the people affected, and
--     records everything, in one transaction. A financial impact that cannot be applied rolls the whole decision
--     back; any other impact that cannot be applied safely becomes a follow-up task, never a silent gap.
--   * os_decision_candidates / os_decision_capture: tasks and finance records that look like pending decisions but
--     have no decision record yet, and one-step capture into a structured record (deduplicated by source).
--
-- Additive and idempotent. No company figures are written here: decision content is entered in the OS.

-- ── 1. The decision record ─────────────────────────────────────────────────────────────────────────────────────────

alter table public.os_decisions
  add column if not exists title                 text check (title is null or length(trim(title)) between 1 and 300),
  add column if not exists question              text check (question is null or length(question) <= 2000),
  add column if not exists background            text check (background is null or length(background) <= 6000),
  add column if not exists why_needed            text check (why_needed is null or length(why_needed) <= 3000),
  add column if not exists implications          text check (implications is null or length(implications) <= 4000),
  add column if not exists discussion            text check (discussion is null or length(discussion) <= 4000),
  -- [{key, label, summary, kind: approve|alternative|analysis|reject, financial, operational, budget}]
  add column if not exists options               jsonb not null default '[]'::jsonb,
  add column if not exists recommended_option    text,
  add column if not exists recommendation        text check (recommendation is null or length(recommendation) <= 3000),
  add column if not exists priority              text check (priority is null or priority in ('P1 Critical', 'P2 High', 'P3 Normal', 'P4 Low')),
  add column if not exists due_date              date,
  add column if not exists owner_person_id       text references public.os_people (id) on delete set null,
  add column if not exists proposed_by           text references public.os_people (id) on delete set null,
  add column if not exists approver              text not null default 'founders',
  add column if not exists source_kind           text,
  add column if not exists source_ref            text,
  add column if not exists final_option          text,
  add column if not exists decided_at            timestamptz,
  add column if not exists effective_on          date,
  add column if not exists implementation_status text not null default 'not_started',
  add column if not exists supersedes_id         text references public.os_decisions (id) on delete set null,
  add column if not exists superseded_by_id      text references public.os_decisions (id) on delete set null,
  add column if not exists announcement          text check (announcement is null or length(announcement) <= 6000);

do $$ begin
  alter table public.os_decisions drop constraint if exists os_decisions_status_check;
  alter table public.os_decisions add constraint os_decisions_status_check
    check (status in ('Proposed', 'Under Review', 'Approved', 'Rejected', 'Implemented', 'Superseded'));
  alter table public.os_decisions drop constraint if exists os_decisions_options_check;
  alter table public.os_decisions add constraint os_decisions_options_check check (jsonb_typeof(options) = 'array');
  alter table public.os_decisions drop constraint if exists os_decisions_approver_check;
  alter table public.os_decisions add constraint os_decisions_approver_check check (approver in ('founders', 'division_lead'));
  alter table public.os_decisions drop constraint if exists os_decisions_source_kind_check;
  alter table public.os_decisions add constraint os_decisions_source_kind_check check (source_kind is null or source_kind in
    ('task', 'programme_decision', 'document', 'budget', 'plan_item', 'product', 'request', 'meeting', 'manual'));
  alter table public.os_decisions drop constraint if exists os_decisions_impl_check;
  alter table public.os_decisions add constraint os_decisions_impl_check check (implementation_status in ('not_started', 'in_progress', 'done', 'not_needed'));
end $$;

-- One open decision per source: capturing the same task twice, or a programme decision and its OD copy, is refused.
create unique index if not exists os_decisions_open_source_uq on public.os_decisions (source_kind, source_ref)
  where source_ref is not null and status in ('Proposed', 'Under Review');
create index if not exists os_decisions_status_idx on public.os_decisions (status, due_date);

-- ── 2. The impact map ──────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.os_decision_impacts (
  id              bigint generated always as identity primary key,
  decision_id     text not null references public.os_decisions (id) on delete cascade,
  option_key      text,                        -- null: applies whichever approving option is chosen
  module          text not null check (module in ('finance_product', 'finance_plan_item', 'finance_budget', 'task', 'timeline', 'document', 'kpi', 'followup')),
  target_ref      text,                        -- FPR-0003, TSK-0283, DOC-0194, TL-123 … (null for a plain follow-up)
  field           text,                        -- column changed; checked against the whitelist in os_decision_field_ok
  op              text not null default 'set' check (op in ('set', 'append', 'flag')),
  new_value       jsonb,
  expected_value  jsonb,                       -- value the proposal was based on; if the record changed since, no auto-apply
  mode            text not null default 'auto' check (mode in ('auto', 'task')),
  financial       boolean not null default false,
  label           text not null check (length(trim(label)) between 3 and 300),
  task_title      text check (task_title is null or length(trim(task_title)) between 3 and 300),
  task_owner      text references public.os_people (id) on delete set null,
  task_due        date,
  inform          text[] not null default '{}', -- people who must hear about this change
  status          text not null default 'planned' check (status in ('planned', 'applied', 'task_created', 'skipped', 'failed')),
  previous_value  jsonb,
  applied_value   jsonb,
  applied_at      timestamptz,
  task_id         text references public.os_tasks (id) on delete set null,
  result_note     text,
  sort            int not null default 0,
  created_by      text default public.os_current_person(),
  created_at      timestamptz not null default now()
);
create index if not exists os_decision_impacts_decision_idx on public.os_decision_impacts (decision_id, sort);
create index if not exists os_decision_impacts_task_idx on public.os_decision_impacts (task_id) where task_id is not null;

-- ── 3. History ─────────────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.os_decision_events (
  id           bigint generated always as identity primary key,
  decision_id  text not null references public.os_decisions (id) on delete cascade,
  action       text not null check (action in ('captured', 'created', 'review_started', 'analysis_requested', 'approved', 'rejected',
                 'comment', 'implemented', 'superseded', 'revised', 'impact_applied', 'impact_task', 'impact_skipped', 'notified', 'linked')),
  option_key   text,
  note         text check (note is null or length(note) <= 4000),
  status_from  text,
  status_to    text,
  payload      jsonb,
  person_id    text references public.os_people (id) on delete set null,
  at           timestamptz not null default now()
);
create index if not exists os_decision_events_decision_idx on public.os_decision_events (decision_id, at);

create or replace function public.os_decision_events_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Decision history is permanent' using errcode = '42501';
end $$;
drop trigger if exists os_decision_events_immutable on public.os_decision_events;
create trigger os_decision_events_immutable before update or delete on public.os_decision_events
  for each row when (current_setting('os.decision_purge', true) is distinct from '1') execute function public.os_decision_events_immutable();

-- ── 4. Access ──────────────────────────────────────────────────────────────────────────────────────────────────────

create or replace function public.os_decision_can_view(p_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.os_decisions x where x.id = p_id
                 and public.os_can_view(x.company_code, x.division_id, x.sensitivity, 'project', coalesce(x.project_id, '')))
$$;

-- Who answers: founders for company decisions; for a division decision also that division's manager.
create or replace function public.os_decision_can_decide(p_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.os_decisions x where x.id = p_id
                 and (public.os_is_founder()
                      or (x.approver = 'division_lead' and x.division_id is not null and public.os_is_manager_for(x.company_code, x.division_id))))
$$;

-- Prepare (add options, impacts, start a review): founders, and managers of the decision's division.
create or replace function public.os_decision_can_prepare(p_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.os_decisions x where x.id = p_id
                 and (public.os_is_founder() or public.os_is_manager_for(x.company_code, x.division_id)
                      or x.owner_person_id = public.os_current_person()))
$$;

alter table public.os_decision_impacts enable row level security;
alter table public.os_decision_events enable row level security;
revoke all on public.os_decision_impacts, public.os_decision_events from anon, authenticated;
grant select on public.os_decision_impacts, public.os_decision_events to authenticated;
grant all on public.os_decision_impacts, public.os_decision_events to service_role;

-- Financial impacts carry figures: only people who may read the finance plan see them.
drop policy if exists os_decision_impacts_read on public.os_decision_impacts;
create policy os_decision_impacts_read on public.os_decision_impacts for select to authenticated
  using (public.os_decision_can_view(decision_id) and (not financial or public.os_is_founder() or public.os_fin_view()));
drop policy if exists os_decision_events_read on public.os_decision_events;
create policy os_decision_events_read on public.os_decision_events for select to authenticated
  using (public.os_decision_can_view(decision_id));

-- ── 5. Options ─────────────────────────────────────────────────────────────────────────────────────────────────────

-- A decision recorded before the Decision Center has no options. Its choices are then the proposal itself, more
-- analysis, or a rejection, which is what a single written proposal allows.
create or replace function public.os_decision_options(d public.os_decisions) returns jsonb
language sql stable set search_path = '' as $$
  select case when jsonb_array_length(coalesce(d.options, '[]'::jsonb)) > 0 then d.options else jsonb_build_array(
    jsonb_build_object('key', 'A', 'kind', 'approve', 'label', 'Approve as proposed', 'summary', d.decision),
    jsonb_build_object('key', 'B', 'kind', 'analysis', 'label', 'Request further analysis', 'summary', 'Back to the owner with the questions you write; the decision stays open as Under Review.'),
    jsonb_build_object('key', 'C', 'kind', 'reject', 'label', 'Reject the proposal', 'summary', 'Closes the decision as Rejected; nothing else changes.')) end
$$;

-- ── 6. Reading and applying one impact ─────────────────────────────────────────────────────────────────────────────

-- Fields a decision may change automatically. Anything else becomes a follow-up task.
create or replace function public.os_decision_field_ok(p_module text, p_field text, p_op text) returns boolean
language sql immutable set search_path = '' as $$
  select case p_module
    when 'finance_product' then (p_op = 'set' and p_field = any (array['variable_cost', 'group_cost', 'group_size', 'price', 'recommended_price', 'cost_basis', 'cost_evidence', 'price_status', 'capacity']))
                                 or (p_op = 'append' and p_field = 'notes')
    when 'finance_plan_item' then (p_op = 'set' and p_field = any (array['amount', 'status', 'basis', 'evidence', 'start_on', 'end_on']))
                                 or (p_op = 'append' and p_field = 'notes')
    when 'finance_budget' then (p_op = 'append' and p_field = 'notes')   -- an approved amount changes only by a new approval
    when 'task' then (p_op = 'set' and p_field = any (array['status', 'blocker', 'due_date', 'priority', 'owner_person_id']))
                     or (p_op = 'append' and p_field = 'description')
    when 'timeline' then (p_op = 'set' and p_field = any (array['status', 'due_date'])) or (p_op = 'append' and p_field = 'description')
    when 'document' then p_op = 'flag' and p_field = 'drift_findings'   -- marks the document out of date; Drive text is edited by its owner
    else false end
$$;

create or replace function public.os_decision_table(p_module text) returns text
language sql immutable set search_path = '' as $$
  select case p_module when 'finance_product' then 'os_fin_products' when 'finance_plan_item' then 'os_fin_plan_items'
    when 'finance_budget' then 'os_fin_budgets' when 'task' then 'os_tasks' when 'timeline' then 'os_timeline_items'
    when 'document' then 'os_documents' when 'kpi' then 'os_kpis' end
$$;

create or replace function public.os_decision_read_target(p_module text, p_ref text, p_field text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t text := public.os_decision_table(p_module); r jsonb;
begin
  if t is null or p_ref is null then return null; end if;
  execute format('select to_jsonb(x) from public.%I x where x.id = $1', t) into r using p_ref;
  if r is null then return jsonb_build_object('missing', true); end if;
  return jsonb_build_object('value', case when p_field is null then null else r -> p_field end,
                            'title', coalesce(r ->> 'title', r ->> 'name', r ->> 'decision'));
end $$;
revoke all on function public.os_decision_read_target(text, text, text) from public, anon, authenticated;

-- Follow-up task for an impact that is not applied automatically (or could not be applied safely).
create or replace function public.os_decision_followup(d public.os_decisions, i public.os_decision_impacts, p_why text) returns text
language plpgsql security definer set search_path = '' as $$
declare tid text; owner text; div text; prj text;
begin
  owner := coalesce(i.task_owner, d.owner_person_id, public.os_current_person());
  div := d.division_id; prj := d.project_id;
  if i.module = 'task' and i.target_ref is not null then
    select coalesce(division_id, div), coalesce(project_id, prj) into div, prj from public.os_tasks where id = i.target_ref;
  end if;
  perform set_config('os.task_flow', '1', true);
  perform set_config('os.work_flow', '1', true);
  insert into public.os_tasks (company_code, division_id, project_id, title, description, owner_person_id, status, priority, due_date, sensitivity, origin)
  values (d.company_code, div, prj,
          left(coalesce(i.task_title, 'Update after decision ' || d.id || ': ' || i.label), 300),
          left('Decision ' || d.id || ' (' || coalesce(d.title, left(d.decision, 120)) || ') was approved' ||
               case when d.final_option is not null then ' with option ' || d.final_option else '' end || '.' || E'\n\n' ||
               'What to update: ' || i.label ||
               case when i.target_ref is not null then ' (' || i.target_ref || ')' else '' end ||
               case when i.new_value is not null then E'\nNew value: ' || (case jsonb_typeof(i.new_value) when 'string' then i.new_value #>> '{}' else i.new_value::text end) else '' end ||
               case when p_why is not null then E'\nWhy this is a task: ' || p_why else '' end ||
               E'\n\nMark this task done when the record is updated. The decision shows as Implemented once all its follow-ups are done.' ||
               E'\nDecision Center: /os/decisions/' || d.id, 5000),
          owner, 'Ready', coalesce(d.priority, 'P2 High'),
          coalesce(i.task_due, d.effective_on + 7, (now() at time zone 'Asia/Jakarta')::date + 7),
          d.sensitivity, 'system')
  returning id into tid;
  perform set_config('os.task_flow', '', true);
  perform set_config('os.work_flow', '', true);
  return tid;
end $$;
revoke all on function public.os_decision_followup(public.os_decisions, public.os_decision_impacts, text) from public, anon, authenticated;

-- Apply one impact. Returns its new status. Financial impacts raise on any problem (the caller rolls everything
-- back); other impacts that cannot be applied become follow-up tasks.
create or replace function public.os_decision_apply(d public.os_decisions, i public.os_decision_impacts) returns text
language plpgsql security definer set search_path = '' as $$
declare t text := public.os_decision_table(i.module); cur jsonb; before jsonb; val jsonb; why text; tid text; ok boolean := true;
begin
  if i.mode = 'task' or i.module in ('kpi', 'followup') then
    tid := public.os_decision_followup(d, i, case when i.mode = 'task' then null else 'This module is updated by a person, not automatically.' end);
    update public.os_decision_impacts set status = 'task_created', task_id = tid, applied_at = now(),
      result_note = 'Follow-up task ' || tid where id = i.id;
    insert into public.os_decision_events (decision_id, action, note, payload, person_id)
    values (d.id, 'impact_task', i.label, jsonb_build_object('impact', i.id, 'task', tid), public.os_current_person());
    return 'task_created';
  end if;

  if not public.os_decision_field_ok(i.module, i.field, i.op) then why := 'Field ' || coalesce(i.field, '?') || ' is not changed automatically.'; ok := false; end if;
  if ok then
    cur := public.os_decision_read_target(i.module, i.target_ref, i.field);
    if cur is null or cur ? 'missing' then why := 'Record ' || coalesce(i.target_ref, '?') || ' was not found.'; ok := false; end if;
  end if;
  if ok then
    before := cur -> 'value';
    if i.expected_value is not null and i.op = 'set' and before is distinct from i.expected_value then
      why := 'The record changed after the proposal was written (it was ' || coalesce(i.expected_value::text, 'empty') || ', it is now ' || coalesce(before::text, 'empty') || ').';
      ok := false;
    end if;
  end if;

  if not ok then
    if i.financial then
      raise exception 'Financial change "%" cannot be applied safely: % Nothing was changed. Fix the impact map and try again.', i.label, why using errcode = '23514';
    end if;
    tid := public.os_decision_followup(d, i, why);
    update public.os_decision_impacts set status = 'task_created', task_id = tid, applied_at = now(), result_note = why where id = i.id;
    insert into public.os_decision_events (decision_id, action, note, payload, person_id)
    values (d.id, 'impact_task', i.label || ': ' || why, jsonb_build_object('impact', i.id, 'task', tid), public.os_current_person());
    return 'task_created';
  end if;

  val := case i.op
    when 'set' then i.new_value
    when 'append' then to_jsonb(left(coalesce(nullif(before #>> '{}', '') || ' | ', '') || to_char(now() at time zone 'Asia/Jakarta', 'DD Mon YYYY') || ', ' || d.id || ': ' || (i.new_value #>> '{}'),
                                     case i.module when 'finance_product' then 2000 when 'finance_plan_item' then 2000 when 'finance_budget' then 2000 else 5000 end))
    when 'flag' then coalesce(case when jsonb_typeof(before) = 'array' then before end, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'kind', 'decision', 'decision', d.id, 'at', now(), 'note', coalesce(i.new_value #>> '{}', 'Out of date after decision ' || d.id)))
  end;

  if i.module = 'task' then perform set_config('os.task_flow', '1', true); perform set_config('os.work_flow', '1', true); end if;
  execute format('update public.%I x set %I = (jsonb_populate_record(x, $1)).%I where x.id = $2', t, i.field, i.field)
    using jsonb_build_object(i.field, val), i.target_ref;
  if i.module = 'task' then perform set_config('os.task_flow', '', true); perform set_config('os.work_flow', '', true); end if;

  update public.os_decision_impacts set status = 'applied', previous_value = before, applied_value = val, applied_at = now() where id = i.id;
  insert into public.os_decision_events (decision_id, action, note, payload, person_id)
  values (d.id, 'impact_applied', i.label, jsonb_build_object('impact', i.id, 'module', i.module, 'ref', i.target_ref, 'field', i.field,
          'before', case when i.financial then null else before end, 'after', case when i.financial then null else val end), public.os_current_person());
  return 'applied';
end $$;
revoke all on function public.os_decision_apply(public.os_decisions, public.os_decision_impacts) from public, anon, authenticated;

-- What approving an option would change, with today's values beside the new ones.
create or replace function public.os_decision_preview(p_id text, p_option text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d public.os_decisions; fin boolean := public.os_is_founder() or public.os_fin_view();
begin
  select * into d from public.os_decisions where id = p_id;
  if d.id is null or not public.os_decision_can_view(p_id) then raise exception 'Decision not found' using errcode = 'P0002'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', i.id, 'module', i.module, 'target_ref', i.target_ref, 'field', i.field, 'op', i.op, 'label', i.label, 'mode', i.mode,
      'financial', i.financial, 'option_key', i.option_key, 'task_title', i.task_title, 'task_owner', i.task_owner, 'inform', i.inform,
      'auto_ok', i.mode = 'auto' and public.os_decision_field_ok(i.module, i.field, i.op),
      'current', case when i.financial and not fin then null else public.os_decision_read_target(i.module, i.target_ref, i.field) end,
      'new_value', case when i.financial and not fin then null else i.new_value end,
      'expected_value', case when i.financial and not fin then null else i.expected_value end,
      'stale', i.expected_value is not null and (public.os_decision_read_target(i.module, i.target_ref, i.field) -> 'value') is distinct from i.expected_value)
    order by i.sort, i.id)
    from public.os_decision_impacts i where i.decision_id = p_id and (i.option_key is null or i.option_key = p_option)), '[]'::jsonb);
end $$;

-- ── 7. Who hears about a decision ──────────────────────────────────────────────────────────────────────────────────

-- Founders always; the managers of every division the decision touches; the owner and proposer; the owners of the
-- tasks it changes or creates; anyone named on an impact. Nobody else.
create or replace function public.os_decision_audience(p_id text) returns setof text
language sql stable security definer set search_path = '' as $$
  with d as (select * from public.os_decisions where id = p_id),
  divs as (
    select division_id as div from d where division_id is not null
    union select pr.division_id from d join public.os_projects pr on pr.id = d.project_id where pr.division_id is not null
    union select t.division_id from public.os_decision_impacts i join public.os_tasks t on t.id = coalesce(i.task_id, case when i.module = 'task' then i.target_ref end)
          where i.decision_id = p_id and t.division_id is not null
  )
  select p.id from public.os_people p where p.org_role = 'founder' and p.status = 'active'
  union select x from divs, lateral public.os_access_deciders('division', divs.div) x
  union select owner_person_id from d where owner_person_id is not null
  union select proposed_by from d where proposed_by is not null
  union select t.owner_person_id from public.os_decision_impacts i join public.os_tasks t on t.id = coalesce(i.task_id, case when i.module = 'task' then i.target_ref end)
        where i.decision_id = p_id and t.owner_person_id is not null
  union select unnest(i.inform) from public.os_decision_impacts i where i.decision_id = p_id
$$;
revoke all on function public.os_decision_audience(text) from public, anon, authenticated;

create or replace function public.os_decision_notify(p_id text) returns int
language plpgsql security definer set search_path = '' as $$
declare d public.os_decisions; who text; n int := 0; body text;
begin
  select * into d from public.os_decisions where id = p_id;
  body := left(coalesce(d.announcement, d.decision), 500);
  for who in select * from public.os_decision_audience(p_id) loop
    if who is not null and who is distinct from public.os_current_person() then
      perform public.os_notify(who, 'decision_made', 'decision', d.id,
        'Decided: ' || coalesce(d.title, left(d.decision, 150)), body, 'decision:' || d.id || ':' || d.status || ':' || who);
      n := n + 1;
    end if;
  end loop;
  insert into public.os_decision_events (decision_id, action, note, payload, person_id)
  values (d.id, 'notified', n || ' people notified', jsonb_build_object('people', (select jsonb_agg(x) from public.os_decision_audience(p_id) x)), public.os_current_person());
  return n;
end $$;
revoke all on function public.os_decision_notify(text) from public, anon, authenticated;

do $$
declare k text[];
begin
  select array_agg(x) into k from (
    select unnest(array['access_decided', 'access_requested', 'candidate_assigned', 'candidate_new', 'comment_reply', 'event_cancelled',
      'event_invited', 'event_rescheduled', 'finance_update', 'interview_availability', 'interview_published', 'legal_reminder', 'legal_update',
      'meeting_update', 'mention', 'request_approval', 'request_new', 'request_update', 'review_decided', 'review_overdue', 'review_requested',
      'scorecard', 'submission_new', 'submission_reviewed', 'task_assigned', 'task_due_changed', 'tracked', 'weekly_update', 'decision_made', 'decision_review']) x
    union
    -- keep any kind a later migration added
    select unnest(regexp_matches(pg_get_constraintdef(c.oid), '''([a-z_]+)''', 'g')) from pg_constraint c
     where c.conrelid = 'public.os_notifications'::regclass and c.conname = 'os_notifications_kind_check') y;
  alter table public.os_notifications drop constraint if exists os_notifications_kind_check;
  execute format('alter table public.os_notifications add constraint os_notifications_kind_check check (kind = any (%L::text[]))', k);
end $$;

-- ── 8. Answering ───────────────────────────────────────────────────────────────────────────────────────────────────

create or replace function public.os_decision_announcement(d public.os_decisions, opt jsonb) returns text
language plpgsql stable security definer set search_path = '' as $$
declare changed text; who text; tasks text;
begin
  select string_agg('• ' || i.label || case i.status when 'applied' then ' (updated)' when 'task_created' then ' (follow-up ' || i.task_id || ')' else '' end, E'\n' order by i.sort, i.id)
    into changed from public.os_decision_impacts i where i.decision_id = d.id and i.status in ('applied', 'task_created');
  select string_agg(distinct coalesce(p.short_name, p.full_name), ', ') into who
    from public.os_decision_impacts i join public.os_tasks t on t.id = i.task_id join public.os_people p on p.id = t.owner_person_id
   where i.decision_id = d.id;
  return left(
    'What was decided: ' || coalesce(d.title, '') || case when opt is not null then ' — ' || (opt ->> 'key') || '. ' || (opt ->> 'label') else '' end || E'\n' ||
    'What changes:' || E'\n' || coalesce(changed, '• No other record changes.') || E'\n' ||
    'Why: ' || coalesce(d.rationale, d.recommendation, '') || E'\n' ||
    'Takes effect: ' || to_char(coalesce(d.effective_on, (now() at time zone 'Asia/Jakarta')::date), 'DD Mon YYYY') || E'\n' ||
    'Who implements: ' || coalesce(who, (select coalesce(short_name, full_name) from public.os_people where id = d.owner_person_id), 'The decision owner') || E'\n' ||
    'Where: Company OS › Decisions › ' || d.id, 6000);
end $$;
revoke all on function public.os_decision_announcement(public.os_decisions, jsonb) from public, anon, authenticated;

-- p_action: 'choose' (an option, mapped by its kind), 'start_review', 'comment'. A decision that is closed can be revised:
-- that creates a new decision which supersedes it, so the earlier answer and its history stay.
create or replace function public.os_decision_decide(p_id text, p_action text, p_option text default null, p_note text default null,
  p_confirm boolean default false, p_effective date default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me text := public.os_current_person(); d public.os_decisions; opts jsonb; opt jsonb; kind text; i public.os_decision_impacts;
        res text; applied int := 0; tasks int := 0; fin_count int; note text := nullif(trim(coalesce(p_note, '')), ''); new_status text; n int; v_from text; v_prop text;
begin
  if me is null or not public.os_is_staff() then raise exception 'Only Company OS staff can do this' using errcode = '42501'; end if;
  select * into d from public.os_decisions where id = p_id for update;
  if d.id is null or not public.os_decision_can_view(p_id) then raise exception 'Decision not found' using errcode = 'P0002'; end if;

  if p_action = 'comment' then
    if note is null then raise exception 'Write a comment' using errcode = '22023'; end if;
    insert into public.os_decision_events (decision_id, action, note, status_from, status_to, person_id) values (d.id, 'comment', note, d.status, d.status, me);
    return jsonb_build_object('id', d.id, 'status', d.status);
  end if;

  if p_action = 'start_review' then
    if not public.os_decision_can_prepare(p_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
    if d.status <> 'Proposed' then raise exception 'Only a pending decision can go to review' using errcode = '22023'; end if;
    update public.os_decisions set status = 'Under Review', updated_at = now() where id = d.id;
    insert into public.os_decision_events (decision_id, action, note, status_from, status_to, person_id) values (d.id, 'review_started', note, d.status, 'Under Review', me);
    return jsonb_build_object('id', d.id, 'status', 'Under Review');
  end if;

  if p_action <> 'choose' then raise exception 'Unknown action %', p_action using errcode = '22023'; end if;
  if not public.os_decision_can_decide(p_id) then
    raise exception '%', case when d.approver = 'founders' then 'Only a founder can make this decision' else 'Only a founder or the division manager can make this decision' end using errcode = '42501';
  end if;
  if d.status not in ('Proposed', 'Under Review') then raise exception 'This decision is already %; revise it instead', lower(d.status) using errcode = '22023'; end if;
  opts := public.os_decision_options(d);
  select o into opt from jsonb_array_elements(opts) o where o ->> 'key' = p_option;
  if opt is null then raise exception 'Choose one of the options' using errcode = '22023'; end if;
  kind := coalesce(opt ->> 'kind', 'approve');
  if d.recommended_option is not null and p_option <> d.recommended_option and kind in ('approve', 'alternative') and note is null then
    raise exception 'Say why you chose a different option from the recommendation' using errcode = '22023';
  end if;
  if kind in ('analysis', 'reject') and note is null then
    raise exception '%', case kind when 'analysis' then 'Say what further analysis is needed' else 'Say why the proposal is rejected' end using errcode = '22023';
  end if;

  if kind = 'analysis' then
    update public.os_decisions set status = 'Under Review', updated_at = now() where id = d.id;
    insert into public.os_decision_events (decision_id, action, option_key, note, status_from, status_to, person_id)
    values (d.id, 'analysis_requested', p_option, note, d.status, 'Under Review', me);
    if d.owner_person_id is not null then
      perform public.os_notify(d.owner_person_id, 'decision_review', 'decision', d.id, 'More analysis needed: ' || coalesce(d.title, left(d.decision, 150)),
        left(note, 500), 'decision-review:' || d.id || ':' || (select count(*) from public.os_decision_events where decision_id = d.id));
    end if;
    return jsonb_build_object('id', d.id, 'status', 'Under Review');
  end if;

  if kind = 'reject' then
    update public.os_decisions set status = 'Rejected', final_option = p_option, rationale = note, decided_by = me,
      decided_on = (now() at time zone 'Asia/Jakarta')::date, decided_at = now(), implementation_status = 'not_needed', updated_at = now() where id = d.id;
    insert into public.os_decision_events (decision_id, action, option_key, note, status_from, status_to, person_id)
    values (d.id, 'rejected', p_option, note, d.status, 'Rejected', me);
    select * into d from public.os_decisions where id = p_id;
    update public.os_decisions set announcement = public.os_decision_announcement(d, opt) where id = d.id;
    perform public.os_decision_notify(d.id);
    return jsonb_build_object('id', d.id, 'status', 'Rejected');
  end if;

  -- Approve (the proposal or an alternative).
  v_from := d.status; v_prop := d.decision;
  select count(*) into fin_count from public.os_decision_impacts where decision_id = d.id and (option_key is null or option_key = p_option) and financial;
  if fin_count > 0 and not coalesce(p_confirm, false) then
    raise exception 'This decision changes % financial record(s). Review the changes and confirm to apply them.', fin_count using errcode = 'P0001';
  end if;
  update public.os_decisions set
      status = 'Approved', final_option = p_option,
      decision = left(coalesce(d.title, left(d.decision, 300)) || ': ' || (opt ->> 'label') || case when opt ->> 'summary' is not null and opt ->> 'summary' <> '' then '. ' || (opt ->> 'summary') else '' end, 2000),
      rationale = coalesce(note, d.recommendation, d.rationale), decided_by = me,
      decided_on = (now() at time zone 'Asia/Jakarta')::date, decided_at = now(),
      effective_on = coalesce(p_effective, d.effective_on, (now() at time zone 'Asia/Jakarta')::date), updated_at = now()
    where id = d.id returning * into d;
  insert into public.os_decision_events (decision_id, action, option_key, note, status_from, status_to, payload, person_id)
  values (d.id, 'approved', p_option, coalesce(note, 'Approved the recommendation'), v_from, 'Approved',
          jsonb_build_object('confirmed_financial', fin_count > 0, 'option', opt, 'proposal', v_prop), me);

  for i in select * from public.os_decision_impacts where decision_id = d.id and status = 'planned' and (option_key is null or option_key = p_option) order by sort, id loop
    res := public.os_decision_apply(d, i);
    if res = 'applied' then applied := applied + 1; elsif res = 'task_created' then tasks := tasks + 1; end if;
  end loop;
  -- Impacts of the options not chosen are kept, marked skipped, so the map shows what would have changed.
  update public.os_decision_impacts set status = 'skipped', result_note = 'Option ' || option_key || ' was not chosen'
   where decision_id = d.id and status = 'planned' and option_key is not null and option_key <> p_option;

  new_status := case when tasks = 0 then 'Implemented' else 'Approved' end;
  update public.os_decisions set status = new_status,
         implementation_status = case when tasks = 0 then case when applied = 0 then 'not_needed' else 'done' end else 'in_progress' end
   where id = d.id returning * into d;
  if new_status = 'Implemented' then
    insert into public.os_decision_events (decision_id, action, status_from, status_to, note, person_id)
    values (d.id, 'implemented', 'Approved', 'Implemented', 'Every change was applied when the decision was made.', me);
  end if;
  update public.os_decisions set announcement = public.os_decision_announcement(d, opt) where id = d.id returning * into d;
  n := public.os_decision_notify(d.id);
  return jsonb_build_object('id', d.id, 'status', d.status, 'applied', applied, 'tasks', tasks, 'notified', n,
    'follow_ups', (select coalesce(jsonb_agg(task_id), '[]'::jsonb) from public.os_decision_impacts where decision_id = d.id and task_id is not null));
end $$;

-- Change a closed decision: a new decision supersedes it. The earlier record, its values and its history stay.
create or replace function public.os_decision_revise(p_id text, p_reason text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare me text := public.os_current_person(); d public.os_decisions; nid text;
begin
  select * into d from public.os_decisions where id = p_id for update;
  if d.id is null or not public.os_decision_can_view(p_id) then raise exception 'Decision not found' using errcode = 'P0002'; end if;
  if not public.os_decision_can_decide(p_id) then raise exception 'Only an approver can revise this decision' using errcode = '42501'; end if;
  if d.status not in ('Approved', 'Implemented', 'Rejected') then raise exception 'Only a decided item can be revised' using errcode = '22023'; end if;
  if coalesce(length(trim(p_reason)), 0) < 3 then raise exception 'Say why the decision is being revised' using errcode = '22023'; end if;
  if d.source_kind = 'programme_decision' then raise exception 'Reopen this decision in its programme register (%)', d.source_ref using errcode = '22023'; end if;
  insert into public.os_decisions (company_code, division_id, project_id, decision, rationale, status, source_link, sensitivity, title, question, background,
      why_needed, implications, discussion, options, recommended_option, recommendation, priority, due_date, owner_person_id, proposed_by, approver,
      source_kind, source_ref, supersedes_id, created_by)
  values (d.company_code, d.division_id, d.project_id, coalesce(d.title, left(d.decision, 300)) || ' (revision)', null, 'Proposed', d.source_link, d.sensitivity,
      coalesce(d.title, left(d.decision, 300)), d.question, d.background, d.why_needed, d.implications,
      left(coalesce(d.discussion || E'\n', '') || 'Revision of ' || d.id || ' requested ' || to_char(now() at time zone 'Asia/Jakarta', 'DD Mon YYYY') || ': ' || trim(p_reason), 4000),
      d.options, d.recommended_option, d.recommendation, d.priority, d.due_date, d.owner_person_id, me, d.approver, d.source_kind, d.source_ref, d.id, me)
  returning id into nid;
  -- The new decision gets the same impact map, re-planned against today's values.
  insert into public.os_decision_impacts (decision_id, option_key, module, target_ref, field, op, new_value, expected_value, mode, financial, label,
      task_title, task_owner, task_due, inform, sort)
  select nid, option_key, module, target_ref, field, op, new_value,
         case when op = 'set' and expected_value is not null then public.os_decision_read_target(module, target_ref, field) -> 'value' end,
         mode, financial, label, task_title, task_owner, null, inform, sort
    from public.os_decision_impacts where decision_id = d.id;
  update public.os_decisions set status = 'Superseded', superseded_by_id = nid, updated_at = now() where id = d.id;
  insert into public.os_decision_events (decision_id, action, note, status_from, status_to, payload, person_id)
  values (d.id, 'superseded', trim(p_reason), d.status, 'Superseded', jsonb_build_object('by', nid), me),
         (nid, 'revised', trim(p_reason), null, 'Proposed', jsonb_build_object('supersedes', d.id), me);
  return nid;
end $$;

-- ── 9. Preparing a decision: options and impacts ───────────────────────────────────────────────────────────────────

create or replace function public.os_decision_save(p_id text, p jsonb) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare me text := public.os_current_person(); d public.os_decisions; nid text;
begin
  if me is null or not public.os_is_staff() then raise exception 'Only Company OS staff can do this' using errcode = '42501'; end if;
  if p ? 'options' and jsonb_typeof(p -> 'options') <> 'array' then raise exception 'Options must be a list' using errcode = '22023'; end if;
  if p_id is null then
    if not public.os_is_manager_for(coalesce(p ->> 'company_code', 'HQ'), p ->> 'division_id') then raise exception 'Founders and managers record decisions' using errcode = '42501'; end if;
    insert into public.os_decisions (company_code, division_id, project_id, decision, status, sensitivity, title, question, background, why_needed, implications,
        discussion, options, recommended_option, recommendation, priority, due_date, owner_person_id, proposed_by, approver, source_kind, source_ref, source_link, created_by)
    values (coalesce(p ->> 'company_code', 'HQ'), p ->> 'division_id', p ->> 'project_id', coalesce(p ->> 'decision', p ->> 'title'), 'Proposed',
        coalesce(p ->> 'sensitivity', 'Internal'), p ->> 'title', p ->> 'question', p ->> 'background', p ->> 'why_needed', p ->> 'implications', p ->> 'discussion',
        coalesce(p -> 'options', '[]'::jsonb), p ->> 'recommended_option', p ->> 'recommendation', coalesce(p ->> 'priority', 'P3 Normal'),
        (p ->> 'due_date')::date, p ->> 'owner_person_id', coalesce(p ->> 'proposed_by', me), case when public.os_is_founder() then coalesce(p ->> 'approver', 'founders') else 'founders' end,
        coalesce(p ->> 'source_kind', 'manual'), p ->> 'source_ref', p ->> 'source_link', me)
    returning id into nid;
    insert into public.os_decision_events (decision_id, action, status_to, person_id) values (nid, 'created', 'Proposed', me);
    return nid;
  end if;
  select * into d from public.os_decisions where id = p_id for update;
  if d.id is null or not public.os_decision_can_prepare(p_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if d.status not in ('Proposed', 'Under Review') then raise exception 'A decided item is revised, not edited' using errcode = '22023'; end if;
  update public.os_decisions set
    title = coalesce(p ->> 'title', title), question = coalesce(p ->> 'question', question), background = coalesce(p ->> 'background', background),
    why_needed = coalesce(p ->> 'why_needed', why_needed), implications = coalesce(p ->> 'implications', implications), discussion = coalesce(p ->> 'discussion', discussion),
    options = coalesce(p -> 'options', options), recommended_option = coalesce(p ->> 'recommended_option', recommended_option),
    recommendation = coalesce(p ->> 'recommendation', recommendation), priority = coalesce(p ->> 'priority', priority),
    due_date = coalesce((p ->> 'due_date')::date, due_date), owner_person_id = coalesce(p ->> 'owner_person_id', owner_person_id),
    approver = case when public.os_is_founder() then coalesce(p ->> 'approver', approver) else approver end, updated_at = now()
  where id = d.id;
  insert into public.os_decision_events (decision_id, action, note, person_id) values (d.id, 'comment', 'Decision details updated', me);
  return d.id;
end $$;

create or replace function public.os_decision_add_impact(p_id text, p jsonb) returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare d public.os_decisions; nid bigint; fin boolean;
begin
  select * into d from public.os_decisions where id = p_id;
  if d.id is null or not public.os_decision_can_prepare(p_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if d.status not in ('Proposed', 'Under Review') then raise exception 'The impact map of a decided item is fixed' using errcode = '22023'; end if;
  fin := (p ->> 'module') like 'finance_%' or coalesce((p ->> 'financial')::boolean, false);
  if fin and not (public.os_is_founder() or public.os_fin_operate()) then raise exception 'Only a founder or Finance maps financial changes' using errcode = '42501'; end if;
  insert into public.os_decision_impacts (decision_id, option_key, module, target_ref, field, op, new_value, expected_value, mode, financial, label, task_title, task_owner, task_due, inform, sort)
  values (d.id, p ->> 'option_key', p ->> 'module', p ->> 'target_ref', p ->> 'field', coalesce(p ->> 'op', 'set'), p -> 'new_value',
    case when coalesce(p ->> 'op', 'set') = 'set' and p ->> 'target_ref' is not null then public.os_decision_read_target(p ->> 'module', p ->> 'target_ref', p ->> 'field') -> 'value' end,
    coalesce(p ->> 'mode', 'auto'), fin, p ->> 'label', p ->> 'task_title', p ->> 'task_owner', (p ->> 'task_due')::date,
    coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p -> 'inform', '[]'::jsonb)) x), '{}'), coalesce((p ->> 'sort')::int, 0))
  returning id into nid;
  return nid;
end $$;

create or replace function public.os_decision_remove_impact(p_impact bigint) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare i public.os_decision_impacts; st text;
begin
  select * into i from public.os_decision_impacts where id = p_impact;
  select status into st from public.os_decisions where id = i.decision_id;
  if i.id is null or not public.os_decision_can_prepare(i.decision_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if st not in ('Proposed', 'Under Review') or i.status <> 'planned' then raise exception 'Only a planned impact of an open decision can be removed' using errcode = '22023'; end if;
  if i.financial and not (public.os_is_founder() or public.os_fin_operate()) then raise exception 'Not allowed' using errcode = '42501'; end if;
  delete from public.os_decision_impacts where id = p_impact;
end $$;

-- ── 10. Implementation: closing follow-ups closes the decision ─────────────────────────────────────────────────────

create or replace function public.os_decision_task_closed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare did text;
begin
  if new.status not in ('Done', 'Cancelled') or old.status in ('Done', 'Cancelled') then return null; end if;
  for did in select distinct decision_id from public.os_decision_impacts where task_id = new.id loop
    if not exists (select 1 from public.os_decision_impacts i join public.os_tasks t on t.id = i.task_id
                   where i.decision_id = did and i.status = 'task_created' and t.status not in ('Done', 'Cancelled')) then
      update public.os_decisions set status = 'Implemented', implementation_status = 'done', updated_at = now() where id = did and status = 'Approved';
      if found then
        insert into public.os_decision_events (decision_id, action, status_from, status_to, note, payload, person_id)
        values (did, 'implemented', 'Approved', 'Implemented', 'All follow-up tasks are closed.', jsonb_build_object('last_task', new.id), public.os_current_person());
      end if;
    end if;
  end loop;
  return null;
end $$;
revoke all on function public.os_decision_task_closed() from public, anon, authenticated;
drop trigger if exists os_tasks_decision_closed on public.os_tasks;
create trigger os_tasks_decision_closed after update of status on public.os_tasks for each row execute function public.os_decision_task_closed();

-- ── 11. Programme decisions: one record, not two ───────────────────────────────────────────────────────────────────

-- os_programme_decide writes an Approved OD whose source_link is '/os/gif/decisions/<code>'. Tag it with its source,
-- retire the earlier proposed OD for the same code, close the tasks that only asked for that decision, and tell the
-- people affected.
create or replace function public.os_decisions_programme_tag() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_code text;
begin
  if new.source_kind is null and new.source_link ~ '^/os/[a-z-]+/decisions/[A-Z][A-Z0-9]*-DEC-[0-9]+$' then
    v_code := substring(new.source_link from '([A-Z][A-Z0-9]*-DEC-[0-9]+)$');
    new.source_kind := 'programme_decision';
    new.source_ref := v_code;
    new.title := coalesce(new.title, (select title from public.os_programme_decisions where os_programme_decisions.code = v_code));
    new.decided_at := coalesce(new.decided_at, case when new.status = 'Approved' then now() end);
    new.implementation_status := case when new.status = 'Approved' then 'done' else new.implementation_status end;
  end if;
  return new;
end $$;
revoke all on function public.os_decisions_programme_tag() from public, anon, authenticated;
drop trigger if exists os_decisions_c_programme_tag on public.os_decisions;
create trigger os_decisions_c_programme_tag before insert on public.os_decisions for each row execute function public.os_decisions_programme_tag();

create or replace function public.os_decisions_programme_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare old_id text; t record;
begin
  if new.source_kind <> 'programme_decision' or new.status <> 'Approved' then return null; end if;
  for old_id in select id from public.os_decisions where source_kind = 'programme_decision' and source_ref = new.source_ref
                  and id <> new.id and status in ('Proposed', 'Under Review') loop
    update public.os_decisions set status = 'Superseded', superseded_by_id = new.id, updated_at = now() where id = old_id;
    insert into public.os_decision_events (decision_id, action, status_from, status_to, note, payload, person_id)
    values (old_id, 'superseded', 'Proposed', 'Superseded', 'Decided in the programme register as ' || new.id, jsonb_build_object('by', new.id), public.os_current_person());
    update public.os_decisions set supersedes_id = old_id where id = new.id;
  end loop;
  insert into public.os_decision_events (decision_id, action, status_to, note, person_id)
  values (new.id, 'approved', 'Approved', 'Decided in the programme register (' || new.source_ref || ')', public.os_current_person());
  -- Tasks whose only job was this decision, named by its code in brackets, are done.
  for t in select id, title from public.os_tasks where status not in ('Done', 'Cancelled') and title like '%(' || new.source_ref || ')%' loop
    perform set_config('os.task_flow', '1', true); perform set_config('os.work_flow', '1', true);
    update public.os_tasks set status = 'Done',
      description = left(coalesce(description || E'\n\n', '') || '[' || to_char(now() at time zone 'Asia/Jakarta', 'DD Mon YYYY') || '] Closed by decision ' || new.id || ' (' || new.source_ref || ').', 20000)
     where id = t.id;
    perform set_config('os.task_flow', '', true); perform set_config('os.work_flow', '', true);
    insert into public.os_decision_events (decision_id, action, note, payload, person_id)
    values (new.id, 'impact_applied', 'Closed task ' || t.id || ': ' || t.title, jsonb_build_object('module', 'task', 'ref', t.id, 'field', 'status', 'after', 'Done'), public.os_current_person());
  end loop;
  update public.os_decisions set announcement = left('What was decided: ' || new.decision || E'\nWhy: ' || coalesce(new.rationale, '') ||
    E'\nTakes effect: ' || to_char((now() at time zone 'Asia/Jakarta')::date, 'DD Mon YYYY') || E'\nWhere: Company OS › Decisions › ' || new.id, 6000)
   where id = new.id;
  perform public.os_decision_notify(new.id);
  return null;
end $$;
revoke all on function public.os_decisions_programme_link() from public, anon, authenticated;
drop trigger if exists os_decisions_programme_link on public.os_decisions;
create trigger os_decisions_programme_link after insert on public.os_decisions for each row execute function public.os_decisions_programme_link();

-- Earlier proposed ODs that copy a programme decision (their text starts with the code): tag them.
update public.os_decisions x set source_kind = 'programme_decision', source_ref = substring(x.decision from '^([A-Z][A-Z0-9]*-DEC-[0-9]+)')
 where x.source_kind is null and x.decision ~ '^[A-Z][A-Z0-9]*-DEC-[0-9]+ '
   and exists (select 1 from public.os_programme_decisions p where p.code = substring(x.decision from '^([A-Z][A-Z0-9]*-DEC-[0-9]+)'))
   and not exists (select 1 from public.os_decisions y where y.source_kind = 'programme_decision' and y.source_ref = substring(x.decision from '^([A-Z][A-Z0-9]*-DEC-[0-9]+)')
                   and y.status in ('Proposed', 'Under Review') and x.status in ('Proposed', 'Under Review'));
update public.os_decisions x set source_kind = 'programme_decision', source_ref = substring(x.source_link from '([A-Z][A-Z0-9]*-DEC-[0-9]+)$')
 where x.source_kind is null and x.source_link ~ '^/os/[a-z-]+/decisions/[A-Z][A-Z0-9]*-DEC-[0-9]+$' and x.status not in ('Proposed', 'Under Review');
update public.os_decisions set title = coalesce(title, left(regexp_replace(decision, '^[A-Z][A-Z0-9]*-DEC-[0-9A-Z]+ (\([^)]*\) )?', ''), 300)),
       decided_at = coalesce(decided_at, case when decided_on is not null then decided_on::timestamptz end)
 where title is null;

-- ── 12. One list of everything open ────────────────────────────────────────────────────────────────────────────────

-- Company decisions and programme decisions, in one shape. A programme decision with an OD copy is listed once.
create or replace view public.os_decision_inbox with (security_invoker = true) as
select 'company'::text as kind, d.id as ref, d.id as decision_id, coalesce(d.title, left(d.decision, 300)) as title,
       coalesce(d.question, d.decision) as question,
       case d.status when 'Proposed' then 'Pending' else d.status end as status,
       coalesce(d.priority, 'P3 Normal') as priority, d.due_date, d.owner_person_id, d.proposed_by, d.company_code, d.division_id, d.project_id,
       d.source_kind, d.source_ref, d.recommended_option, jsonb_array_length(d.options) > 0 as structured,
       '/os/decisions/' || d.id as href, d.sensitivity, d.created_at
  from public.os_decisions d
 where d.status in ('Proposed', 'Under Review')
   and not (d.source_kind = 'programme_decision' and exists (select 1 from public.os_programme_decisions p where p.code = d.source_ref))
union all
select 'programme', p.code, p.os_decision_id, p.title, p.question,
       case when p.status in ('Needs Research', 'Needs External Confirmation', 'Awaiting Approval') then 'Under Review' else 'Pending' end,
       case p.priority when 'Critical' then 'P1 Critical' when 'High' then 'P2 High' when 'Medium' then 'P3 Normal' else 'P4 Low' end,
       p.suggested_deadline, p.owner_person_id, p.created_by, pr.company_code, pr.division_id, p.project_id,
       'programme_decision', p.code, p.recommended_option, jsonb_array_length(p.options) > 0,
       case g.code when 'SU' then '/os/step-up/decisions/' else '/os/gif/decisions/' end || p.code, p.sensitivity, p.created_at
  from public.os_programme_decisions p
  join public.os_programmes g on g.project_id = p.project_id
  join public.os_projects pr on pr.id = p.project_id
 where p.status in ('Pending Decision', 'Needs Research', 'Needs External Confirmation', 'Awaiting Approval', 'Revisit Later');
grant select on public.os_decision_inbox to authenticated;

-- ── 13. Finding decisions that have no record yet ──────────────────────────────────────────────────────────────────

create or replace function public.os_decision_candidates() returns table (source_kind text, source_ref text, title text, detail text,
  owner_person_id text, division_id text, project_id text, due_date date, priority text, href text, reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.os_is_founder() or exists (select 1 from public.os_people p where p.id = public.os_current_person() and p.org_role = 'manager' and p.status = 'active')) then
    return;
  end if;
  return query
  select 'task'::text, t.id, t.title, left(coalesce(t.blocker, t.description, ''), 400), t.owner_person_id, t.division_id, t.project_id, t.due_date, t.priority,
         '/os/tasks/' || t.id, case when t.blocker ~* '(founder|decision|go-ahead|approv)' then 'Blocked waiting for a decision' else 'The task asks for a decision' end
    from public.os_tasks t
   where t.status not in ('Done', 'Cancelled')
     and (t.title ~* '^(founder[: ]+)?(decide|decision)' or t.title ~* '\m(decide|decision on|decision for)\M'
          or t.blocker ~* '(founder|decision|go-ahead|approv)')
     and t.title !~* 'weekly .*review'
     and not exists (select 1 from public.os_decisions d where d.source_kind = 'task' and d.source_ref = t.id)
     -- names a programme decision or an OD that already exists: it is that decision, not a new one
     and not exists (select 1 from public.os_programme_decisions p where t.title like '%' || p.code || '%')
     and not exists (select 1 from public.os_decisions d where t.title like '%' || d.id || '%')
     and public.os_can_view(t.company_code, t.division_id, t.sensitivity, 'project', coalesce(t.project_id, ''))
  union all
  select 'budget', b.id, b.name, coalesce(b.notes, ''), b.owner_person_id, b.division_id, b.project_id, b.period_start, 'P2 High',
         '/os/finance/center?tab=budgets', 'A budget waiting for approval'
    from public.os_fin_budgets b
   where b.status = 'proposed'
     and not exists (select 1 from public.os_decisions d where d.source_kind = 'budget' and d.source_ref = b.id)
     and (public.os_is_founder() or public.os_fin_view())
  union all
  select 'product', p.id, p.line || ' · ' || p.name || ': proposed price', coalesce(p.notes, ''), p.owner_person_id, null::text, p.project_id, null::date, 'P2 High',
         '/os/finance/center?tab=revenue', 'A price that is proposed, not live'
    from public.os_fin_products p
   where p.active and p.price_status = 'proposed'
     and not exists (select 1 from public.os_decisions d where d.source_kind = 'product' and d.source_ref = p.id)
     and (public.os_is_founder() or public.os_fin_view());
end $$;

-- Turn a candidate into a decision record. Approving it closes the source task; rejecting it leaves the task to its owner.
create or replace function public.os_decision_capture(p_kind text, p_ref text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare me text := public.os_current_person(); c record; nid text; t public.os_tasks;
begin
  select * into c from public.os_decision_candidates() x where x.source_kind = p_kind and x.source_ref = p_ref;
  if c.source_ref is null then
    select id into nid from public.os_decisions where source_kind = p_kind and source_ref = p_ref order by created_at desc limit 1;
    if nid is not null then return nid; end if;
    raise exception 'Nothing to capture' using errcode = 'P0002';
  end if;
  if p_kind = 'task' then select * into t from public.os_tasks where id = p_ref; end if;
  insert into public.os_decisions (company_code, division_id, project_id, decision, status, sensitivity, title, question, background, why_needed,
      priority, due_date, owner_person_id, proposed_by, source_kind, source_ref, source_link, created_by)
  values (coalesce(t.company_code, (select company_code from public.os_projects where id = c.project_id), 'HQ'), c.division_id, c.project_id,
      left(regexp_replace(c.title, '^(Founder[: ]+)', '', 'i'), 2000), 'Proposed', coalesce(t.sensitivity, 'Internal'),
      left(regexp_replace(c.title, '^(Founder[: ]+)', '', 'i'), 300), regexp_replace(c.title, '^(Founder[: ]+)', '', 'i'),
      left(coalesce(t.description, c.detail), 6000), coalesce(t.blocker, c.reason),
      coalesce(c.priority, 'P3 Normal'), c.due_date, c.owner_person_id, me, p_kind, p_ref, c.href, me)
  returning id into nid;
  if p_kind = 'task' then
    insert into public.os_decision_impacts (decision_id, module, target_ref, field, op, new_value, label, sort)
    values (nid, 'task', p_ref, 'description', 'append', to_jsonb('Decided in the Decision Center as ' || nid || '.'::text), 'Note the decision on ' || p_ref, 1),
           (nid, 'task', p_ref, 'status', 'set', to_jsonb('Done'::text), 'Close ' || p_ref || ' (its job was this decision)', 2);
  end if;
  insert into public.os_decision_events (decision_id, action, note, payload, person_id)
  values (nid, 'captured', c.reason, jsonb_build_object('source_kind', p_kind, 'source_ref', p_ref), me);
  return nid;
end $$;

-- ── 14. Grants ─────────────────────────────────────────────────────────────────────────────────────────────────────

revoke all on function public.os_decision_decide(text, text, text, text, boolean, date) from public, anon;
revoke all on function public.os_decision_revise(text, text) from public, anon;
revoke all on function public.os_decision_save(text, jsonb) from public, anon;
revoke all on function public.os_decision_add_impact(text, jsonb) from public, anon;
revoke all on function public.os_decision_remove_impact(bigint) from public, anon;
revoke all on function public.os_decision_preview(text, text) from public, anon;
revoke all on function public.os_decision_candidates() from public, anon;
revoke all on function public.os_decision_capture(text, text) from public, anon;
revoke all on function public.os_decision_can_view(text) from public, anon;
revoke all on function public.os_decision_can_decide(text) from public, anon;
revoke all on function public.os_decision_can_prepare(text) from public, anon;
grant execute on function public.os_decision_decide(text, text, text, text, boolean, date), public.os_decision_revise(text, text),
  public.os_decision_save(text, jsonb), public.os_decision_add_impact(text, jsonb), public.os_decision_remove_impact(bigint),
  public.os_decision_preview(text, text), public.os_decision_candidates(), public.os_decision_capture(text, text),
  public.os_decision_can_view(text), public.os_decision_can_decide(text), public.os_decision_can_prepare(text),
  public.os_decision_options(public.os_decisions) to authenticated;
