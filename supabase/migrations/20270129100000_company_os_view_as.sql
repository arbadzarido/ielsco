-- Founders' "View as" (26 Dec 2026). A founder, still signed in with their own Google account, can look at Company OS
-- exactly as one manager, team member/associate, apprentice or guest sees it, then go back to the founder view.
--
-- How it works: every OS access rule keys off public.os_current_person(). While a founder has an active preview, that
-- function returns the previewed person, but only in read-only transactions. PostgREST runs every GET and HEAD, and
-- every RPC on a STABLE or IMMUTABLE function, read-only; inserts, updates, deletes and VOLATILE RPCs run read-write.
-- So:
--   * every read (lists, pages, counts, stable access checks such as os_is_founder) is answered as the previewed
--     person, by the same RLS that answers that person;
--   * every write still runs as the founder, with founder rights, and is recorded as the founder. Nothing is ever
--     saved or logged in the previewed person's name.
-- Only an active founder whose session passed two-step verification can start a preview, a preview can only show what
-- that founder could already open (founders read everything), and it ends by itself after at most 8 hours.
--
-- The few things that belong to one person only (their notifications, Elco Assistant chats, tour progress, and draft
-- or private recruitment notes) stay with the real signed-in person, so a preview never shows another person's
-- private items. Starting and ending a preview is written to the audit log.
-- Additive: outside a preview os_current_person() returns exactly what it returned before.

create table if not exists public.os_view_as (
  user_id           uuid primary key,
  founder_person_id text not null references public.os_people(id) on delete cascade,
  as_person_id      text not null references public.os_people(id) on delete cascade,
  started_at        timestamptz not null default now(),
  expires_at        timestamptz not null,
  check (as_person_id <> founder_person_id),
  check (expires_at > started_at and expires_at <= started_at + interval '8 hours')
);
alter table public.os_view_as enable row level security;
-- No policies: read and written only through the functions below.
revoke all on table public.os_view_as from public, anon, authenticated;

-- The signed-in person, ignoring any preview. Same rule os_current_person() always had.
create or replace function public.os_real_person() returns text
language sql stable security definer set search_path = '' as $$
  select p.id from public.os_people p
  where p.user_id = (select auth.uid())
    and p.status in ('onboarding', 'active')
    and p.google_account is not null
    and p.google_account = public.os_google_email(p.user_id)
    and exists (select 1 from public.os_person_companies c where c.person_id = p.id)
    and public.os_session_ok(p.sessions_revoked_at)
$$;
revoke all on function public.os_real_person() from public, anon;
grant execute on function public.os_real_person() to authenticated;

-- The signed-in person is an active founder with a two-step verified session (os_is_founder without any preview).
create or replace function public.os_real_is_founder() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((auth.jwt() ->> 'aal') = 'aal2', false)
     and exists (select 1 from public.os_people p
                 where p.id = public.os_real_person() and p.status = 'active' and p.org_role = 'founder')
$$;
revoke all on function public.os_real_is_founder() from public, anon;
grant execute on function public.os_real_is_founder() to authenticated;

-- Who may be previewed: anyone who could use Company OS themselves (onboarding or active, in at least one company),
-- except founders.
create or replace function public.os_view_as_target_ok(p_person text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.os_people t
                 where t.id = p_person and t.status in ('onboarding', 'active') and t.org_role <> 'founder'
                   and exists (select 1 from public.os_person_companies c where c.person_id = t.id))
$$;
revoke all on function public.os_view_as_target_ok(text) from public, anon, authenticated;

-- The previewed person for this read-only request, or null.
create or replace function public.os_view_as_person() returns text
language sql stable security definer set search_path = '' as $$
  select v.as_person_id from public.os_view_as v
  where coalesce(current_setting('transaction_read_only', true), 'off') = 'on'
    and v.user_id = (select auth.uid())
    and v.expires_at > now()
    and v.founder_person_id = public.os_real_person()
    and public.os_real_is_founder()
    and public.os_view_as_target_ok(v.as_person_id)
$$;
revoke all on function public.os_view_as_person() from public, anon, authenticated;

create or replace function public.os_current_person() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(public.os_view_as_person(), public.os_real_person())
$$;

-- True while this request is answered as someone else.
create or replace function public.os_previewing() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.os_view_as_person() is not null
$$;
revoke all on function public.os_previewing() from public, anon;
grant execute on function public.os_previewing() to authenticated;

-- ── Start, end, status and the people list ─────────────────────────────────────────────────────────────────────────

create or replace function public.os_view_as_start(p_person text, p_minutes int default 120) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := public.os_real_person();
  mins int := least(greatest(coalesce(p_minutes, 120), 5), 480);
  t public.os_people%rowtype;
begin
  if me is null or not public.os_real_is_founder() then
    raise exception 'Only founders can view Company OS as someone else.' using errcode = '42501';
  end if;
  if not public.os_view_as_target_ok(p_person) then
    raise exception 'Choose an active manager, team member, apprentice or guest.' using errcode = '22023';
  end if;
  select * into t from public.os_people where id = p_person;
  insert into public.os_view_as (user_id, founder_person_id, as_person_id, started_at, expires_at)
  values ((select auth.uid()), me, p_person, now(), now() + make_interval(mins => mins))
  on conflict (user_id) do update set founder_person_id = excluded.founder_person_id, as_person_id = excluded.as_person_id,
    started_at = excluded.started_at, expires_at = excluded.expires_at;
  insert into public.os_audit_log (actor_person_id, action, target_type, target_id, detail)
  values (me, 'view_as_start', 'os_people', p_person, jsonb_build_object('org_role', t.org_role, 'minutes', mins));
  return jsonb_build_object('as_person_id', p_person, 'expires_at', now() + make_interval(mins => mins));
end $$;
revoke all on function public.os_view_as_start(text, int) from public, anon;
grant execute on function public.os_view_as_start(text, int) to authenticated;

-- Always allowed for the signed-in account, so a founder can never be stuck in a preview.
create or replace function public.os_view_as_stop() returns void
language plpgsql security definer set search_path = '' as $$
declare v public.os_view_as%rowtype;
begin
  delete from public.os_view_as where user_id = (select auth.uid()) returning * into v;
  if found then
    insert into public.os_audit_log (actor_person_id, action, target_type, target_id, detail)
    values (v.founder_person_id, 'view_as_stop', 'os_people', v.as_person_id, '{}'::jsonb);
  end if;
end $$;
revoke all on function public.os_view_as_stop() from public, anon;
grant execute on function public.os_view_as_stop() to authenticated;

-- The active preview of the signed-in founder (with the founder's own record, which an apprentice's view cannot read), or null.
create or replace function public.os_view_as_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('as_person_id', t.id, 'full_name', t.full_name, 'short_name', t.short_name,
                            'org_role', t.org_role, 'expires_at', v.expires_at,
                            'founder', jsonb_build_object('id', f.id, 'user_id', f.user_id, 'full_name', f.full_name, 'short_name', f.short_name,
                                                          'org_role', f.org_role, 'status', f.status, 'google_account', f.google_account))
  from public.os_view_as v join public.os_people t on t.id = v.as_person_id join public.os_people f on f.id = v.founder_person_id
  where v.user_id = (select auth.uid()) and v.expires_at > now()
    and v.founder_person_id = public.os_real_person() and public.os_real_is_founder()
    and public.os_view_as_target_ok(v.as_person_id)
$$;
revoke all on function public.os_view_as_status() from public, anon;
grant execute on function public.os_view_as_status() to authenticated;

-- People a founder can preview, with their divisions (managed ones flagged). Empty for anyone else.
create or replace function public.os_view_as_candidates()
returns table (person_id text, full_name text, short_name text, org_role text, status text, divisions jsonb)
language sql stable security definer set search_path = '' as $$
  select t.id, t.full_name, t.short_name, t.org_role, t.status,
         coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'manager', pd.is_manager) order by pd.is_manager desc, d.name)
                   from public.os_person_divisions pd join public.os_divisions d on d.id = pd.division_id
                   where pd.person_id = t.id), '[]'::jsonb)
  from public.os_people t
  where public.os_real_is_founder() and public.os_view_as_target_ok(t.id)
  order by case t.org_role when 'manager' then 1 when 'member' then 2 when 'apprentice' then 3 else 4 end, t.full_name
$$;
revoke all on function public.os_view_as_candidates() from public, anon;
grant execute on function public.os_view_as_candidates() to authenticated;

-- ── One person's own items stay with the real signed-in person ─────────────────────────────────────────────────────

drop policy if exists os_notifications_read on public.os_notifications;
create policy os_notifications_read on public.os_notifications for select to authenticated
  using (person_id = public.os_real_person());

drop policy if exists os_ai_conversations_own on public.os_ai_conversations;
create policy os_ai_conversations_own on public.os_ai_conversations for all to authenticated
  using (person_id = (select public.os_real_person()))
  with check (person_id = (select public.os_real_person()) and (select public.os_is_staff()));

drop policy if exists os_ai_messages_own on public.os_ai_messages;
create policy os_ai_messages_own on public.os_ai_messages for select to authenticated
  using (exists (select 1 from public.os_ai_conversations c where c.id = conversation_id and c.person_id = public.os_real_person()));

drop policy if exists os_tour_read on public.os_tour_progress;
create policy os_tour_read on public.os_tour_progress for select to authenticated
  using (person_id = public.os_real_person());

drop policy if exists os_recruitment_evaluations_read on public.os_recruitment_evaluations;
create policy os_recruitment_evaluations_read on public.os_recruitment_evaluations for select to authenticated
  using (author_person_id = (select public.os_real_person())
         or (status = 'submitted' and public.os_recruitment_sees_assessments(application_id)));

drop policy if exists os_reh_read on public.os_recruitment_evaluation_history;
create policy os_reh_read on public.os_recruitment_evaluation_history for select to authenticated
  using (author_person_id = (select public.os_real_person())
         or (coalesce(status, 'submitted') = 'submitted' and public.os_recruitment_sees_assessments(application_id)));

drop policy if exists os_recruitment_notes_read on public.os_recruitment_notes;
create policy os_recruitment_notes_read on public.os_recruitment_notes for select to authenticated
  using (author_person_id = (select public.os_real_person())
         or (visibility = 'team' and public.os_recruitment_sees_assessments(application_id)));
