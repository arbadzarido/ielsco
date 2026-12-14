-- Company OS: monthly scorecards, evidence-based SWOT and action plans (performance release, Dec 2026).
--
-- One row per person per month. The OS drafts it from recorded work (the app computes the draft; the database keeps what
-- was drafted, what the reviewer decided and what the person said). Who can do what:
--   * read: the person, their manager, founders, the People lead (os_can_view_person_private). Nobody else, ever.
--   * create / edit scores, SWOT, plan: the person's manager or a founder; never the person themself.
--   * finalise: the manager for an Associate; ONLY a founder for a manager's or founder's scorecard.
--   * self-reflection, added context and a challenge: only the person, at any time before it is closed.
--   * acknowledge: only the person, once finalised. Reopening a finalised scorecard: founders only.
-- No money, payout or ranking lives here. Reward readiness is a founder-only simulation computed in the app.
-- Idempotent.

create table if not exists public.os_scorecards (
  id               bigint generated always as identity primary key,
  person_id        text not null references public.os_people (id) on delete cascade,
  month            date not null check (extract(day from month) = 1),
  role             text not null default 'associate' check (role in ('associate', 'manager')),
  status           text not null default 'draft' check (status in ('draft', 'finalised', 'acknowledged')),
  draft            jsonb not null default '{}'::jsonb,         -- the OS draft: dimensions, evidence, confidence
  scores           jsonb not null default '{}'::jsonb,         -- the reviewer's 0-100 per dimension
  impact_note      text check (impact_note is null or length(impact_note) <= 3000),
  reviewer_summary text check (reviewer_summary is null or length(reviewer_summary) <= 5000),
  overall          numeric check (overall is null or overall between 0 and 100),
  band             text check (band is null or band in ('Needs Attention', 'Developing', 'On Track', 'Strong', 'Excellent')),
  swot             jsonb not null default '{}'::jsonb,
  action_plan      jsonb not null default '{}'::jsonb,
  open_concern     boolean not null default false,
  self_reflection  text check (self_reflection is null or length(self_reflection) <= 5000),
  person_context   text check (person_context is null or length(person_context) <= 5000),
  challenge_note   text check (challenge_note is null or length(challenge_note) <= 3000),
  reviewer_person_id text references public.os_people (id) on delete set null,
  finalised_by     text references public.os_people (id) on delete set null,
  finalised_at     timestamptz,
  acknowledged_at  timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (person_id, month)
);
create index if not exists os_scorecards_month_idx on public.os_scorecards (month);

alter table public.os_scorecards enable row level security;
revoke all on public.os_scorecards from anon, authenticated;
grant select on public.os_scorecards to authenticated;
grant insert (person_id, month, role, draft, scores, impact_note, reviewer_summary, overall, band, swot, action_plan, open_concern)
  on public.os_scorecards to authenticated;
grant update (role, status, draft, scores, impact_note, reviewer_summary, overall, band, swot, action_plan, open_concern,
              self_reflection, person_context, challenge_note)
  on public.os_scorecards to authenticated;
grant all on public.os_scorecards to service_role;

drop policy if exists os_scorecards_read on public.os_scorecards;
create policy os_scorecards_read on public.os_scorecards for select to authenticated
  using (public.os_can_view_person_private(person_id));
drop policy if exists os_scorecards_insert on public.os_scorecards;
create policy os_scorecards_insert on public.os_scorecards for insert to authenticated
  with check (public.os_is_founder() or public.os_manages_person(person_id));
drop policy if exists os_scorecards_update on public.os_scorecards;
create policy os_scorecards_update on public.os_scorecards for update to authenticated
  using (public.os_can_view_person_private(person_id)) with check (public.os_can_view_person_private(person_id));

-- Who may change which part, enforced row by row.
create or replace function public.os_scorecards_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me text := public.os_current_person();
  founder boolean := public.os_is_founder();
  is_self boolean := new.person_id = coalesce(me, '');
  reviewer boolean := not is_self and (founder or public.os_manages_person(new.person_id));
  subject_role text;
begin
  new.updated_at := now();
  if public.os_caller_is_privileged() then return new; end if;
  select org_role into subject_role from public.os_people where id = new.person_id;
  -- A manager's or founder's scorecard is always the manager kind.
  if subject_role in ('manager', 'founder') then new.role := 'manager'; end if;

  if tg_op = 'INSERT' then
    if is_self then raise exception 'You cannot create your own scorecard' using errcode = '42501'; end if;
    new.status := 'draft'; new.reviewer_person_id := me;
    new.finalised_by := null; new.finalised_at := null; new.acknowledged_at := null;
    new.self_reflection := null; new.person_context := null; new.challenge_note := null;
    return new;
  end if;

  -- The person's own words: only the person writes them.
  if not is_self and (new.self_reflection is distinct from old.self_reflection or new.person_context is distinct from old.person_context
                      or new.challenge_note is distinct from old.challenge_note) then
    raise exception 'Only % can write their reflection or context', new.person_id using errcode = '42501';
  end if;

  if is_self then
    -- The person may add words and acknowledge a finalised scorecard; nothing else.
    if new.role is distinct from old.role or new.draft is distinct from old.draft or new.scores is distinct from old.scores
       or new.impact_note is distinct from old.impact_note or new.reviewer_summary is distinct from old.reviewer_summary
       or new.overall is distinct from old.overall or new.band is distinct from old.band or new.swot is distinct from old.swot
       or new.action_plan is distinct from old.action_plan or new.open_concern is distinct from old.open_concern then
      raise exception 'Your scorecard is written by your reviewer; add your reflection or context instead' using errcode = '42501';
    end if;
    if new.status is distinct from old.status then
      if not (old.status = 'finalised' and new.status = 'acknowledged') then
        raise exception 'You can only acknowledge a finalised scorecard' using errcode = '42501';
      end if;
      new.acknowledged_at := now();
    end if;
    return new;
  end if;

  if not reviewer then raise exception 'Only the person''s manager or a founder can change this scorecard' using errcode = '42501'; end if;
  if old.status <> 'draft' and not founder then
    -- After finalising, the reviewer's part is locked; a founder can reopen it.
    if new.draft is distinct from old.draft or new.scores is distinct from old.scores or new.overall is distinct from old.overall
       or new.band is distinct from old.band or new.swot is distinct from old.swot or new.action_plan is distinct from old.action_plan
       or new.impact_note is distinct from old.impact_note or new.reviewer_summary is distinct from old.reviewer_summary
       or new.status is distinct from old.status then
      raise exception 'This scorecard is finalised; a founder can reopen it' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.status is distinct from old.status then
    if new.status = 'finalised' and old.status = 'draft' then
      if new.role = 'manager' and not founder then
        raise exception 'A manager''s scorecard is finalised by a founder' using errcode = '42501';
      end if;
      if new.overall is null then raise exception 'Set the overall score before finalising' using errcode = '23514'; end if;
      new.finalised_by := me; new.finalised_at := now();
    elsif new.status = 'draft' and founder then
      new.finalised_by := null; new.finalised_at := null; new.acknowledged_at := null;
    elsif new.status = 'acknowledged' then
      raise exception 'Only % can acknowledge their scorecard', new.person_id using errcode = '42501';
    else
      raise exception 'That status change is not allowed' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists os_scorecards_guard on public.os_scorecards;
create trigger os_scorecards_guard before insert or update on public.os_scorecards for each row execute function public.os_scorecards_guard();

-- Scorecard notices need their own notification kind and entity type (same pattern as earlier migrations).
do $$
declare def text;
begin
  select pg_get_constraintdef(oid) into def from pg_constraint where conname = 'os_notifications_kind_check' and conrelid = 'public.os_notifications'::regclass;
  if def is not null and position('''scorecard''' in def) = 0 and right(def, 4) = ']))' || ')' then
    execute 'alter table public.os_notifications drop constraint os_notifications_kind_check';
    execute 'alter table public.os_notifications add constraint os_notifications_kind_check ' || left(def, length(def) - 4) || ', ''scorecard''::text])))';
  end if;
  select pg_get_constraintdef(oid) into def from pg_constraint where conname = 'os_notifications_entity_type_check' and conrelid = 'public.os_notifications'::regclass;
  if def is not null and position('''scorecard''' in def) = 0 and right(def, 4) = ']))' || ')' then
    execute 'alter table public.os_notifications drop constraint os_notifications_entity_type_check';
    execute 'alter table public.os_notifications add constraint os_notifications_entity_type_check ' || left(def, length(def) - 4) || ', ''scorecard''::text])))';
  end if;
end $$;

-- Tell the person when their scorecard is finalised, and the reviewer when the person challenges it.
create or replace function public.os_scorecards_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if new.status = 'finalised' and old.status = 'draft' then
      perform public.os_notify(new.person_id, 'scorecard', 'scorecard', new.id::text,
        'Your ' || to_char(new.month, 'FMMonth YYYY') || ' scorecard is ready', 'Read it, add your reflection and acknowledge it.', 'scorecard:' || new.id || ':final:' || coalesce(new.finalised_at::text, ''));
    end if;
    if new.challenge_note is not null and new.challenge_note is distinct from old.challenge_note and new.reviewer_person_id is not null then
      perform public.os_notify(new.reviewer_person_id, 'scorecard', 'scorecard', new.id::text,
        'A scorecard was challenged', left(new.challenge_note, 200), 'scorecard:' || new.id || ':challenge:' || md5(new.challenge_note));
    end if;
  exception when others then null; end;
  return null;
end $$;
drop trigger if exists os_scorecards_notify on public.os_scorecards;
create trigger os_scorecards_notify after update on public.os_scorecards for each row execute function public.os_scorecards_notify();
