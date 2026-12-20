-- Company OS: apprentices work in their own division's workspace and appear in the People directory. Idempotent.
--
-- Founder decision (20 Dec 2026): apprentices get access to the workspace of the division they were placed in, and
-- their names are listed on People (org chart, directory, list).
--
-- Access model change
--   * os_has_grant(): an apprentice whose apprenticeship is live (active or in review) holds an implicit EDIT grant on
--     the division of that apprenticeship. Every rule that already honours division grants (os_workspace_access,
--     os_can_view, os_can_edit) now opens that one workspace to them, and nothing else. Restricted records stay closed,
--     exactly as for any other division grant. The grant ends by itself when the apprenticeship is converted (they
--     become a division member) or ended. Invited apprentices get it once they accept the confidentiality undertaking.
--   * os_my_workspaces(): apprentices see the workspaces they can open (only theirs), so the sidebar can list it.
--   * os_people_directory(): lists apprentices with a live apprenticeship (invited, accepted, active, in review) with
--     the division, role title and manager from their apprenticeship. Readers are unchanged: OS staff only.

-- ── 1. Implicit division grant for live apprentices ────────────────────────────────────────────────────────────────
create or replace function public.os_has_grant(p_type text, p_id text, p_level text default 'view') returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.os_grants g
                 where g.person_id = public.os_current_person()
                   and g.resource_type = p_type and g.resource_id = p_id
                   and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())
                   and (p_level = 'view' or g.level = 'edit'))
      or (p_type = 'division' and exists (
            select 1 from public.os_apprenticeships a
            join public.os_people p on p.id = a.person_id
            where a.person_id = public.os_current_person() and a.division_id = p_id
              and a.status in ('active', 'in_review')
              and p.org_role = 'apprentice' and p.status in ('active', 'onboarding')))
$$;

-- ── 2. Workspaces an apprentice can open ───────────────────────────────────────────────────────────────────────────
create or replace function public.os_my_workspaces()
returns table (division_id text, code text, name text, privacy text, access text, roles text[], is_member boolean, is_manager boolean, is_lead boolean)
language sql stable security definer set search_path = '' as $$
  select d.id, d.code, d.name, d.privacy,
         case when public.os_workspace_access(d.id, 'edit') then 'edit' when public.os_workspace_access(d.id, 'view') then 'view' else 'none' end,
         coalesce(array(select r.role from public.os_workspace_roles r where r.person_id = public.os_current_person() and r.division_id = d.id
                          and r.revoked_at is null and (r.expires_at is null or r.expires_at > now()) order by r.role), '{}'),
         public.os_in_division(d.id), public.os_manages_division(d.id), public.os_workspace_lead(d.id)
  from public.os_divisions d
  where public.os_current_person() is not null and d.active
    and (public.os_is_staff() or (public.os_is_apprentice() and public.os_workspace_access(d.id, 'view')))
  order by d.id
$$;

-- ── 3. People directory with apprentices ───────────────────────────────────────────────────────────────────────────
-- The return type gains division_id (the apprenticeship division), so the function is dropped and recreated.
drop function if exists public.os_people_directory();
create function public.os_people_directory() returns table (
  person_id text, full_name text, preferred_name text, org_role text, status text, title text, manager_person_id text,
  work_email text, bio text, linkedin_url text, instagram_url text, photo_path text, account_photo_url text, updated_at timestamptz,
  division_id text
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.full_name, d.preferred_name, p.org_role, p.status,
         coalesce(pr.title, a.role_title), coalesce(pr.manager_person_id, a.manager_person_id),
         p.google_account, d.bio, d.linkedin_url, d.instagram_url, d.photo_path,
         case when coalesce(mp.avatar_url, u.avatar_url) ~* '^https://' then coalesce(mp.avatar_url, u.avatar_url) end,
         greatest(d.updated_at, pr.updated_at),
         a.division_id
  from public.os_people p
  left join public.os_person_profiles pr on pr.person_id = p.id
  left join public.os_person_directory d on d.person_id = p.id
  left join public.member_profiles mp on mp.user_id = p.user_id
  left join public.users u on u.id = p.user_id
  left join lateral (
    select x.division_id, x.role_title, x.manager_person_id from public.os_apprenticeships x
    where x.person_id = p.id and p.org_role = 'apprentice' and x.status in ('invited', 'accepted', 'active', 'in_review')
    order by x.invited_at desc nulls last limit 1
  ) a on true
  where public.os_is_staff()
    and p.status in ('active', 'onboarding', 'invited')
    and p.org_role <> 'guest'
    and (p.org_role <> 'apprentice' or a.division_id is not null)
    and (p.status <> 'invited' or p.org_role = 'apprentice')
  order by p.full_name
$$;

revoke all on function public.os_people_directory() from public, anon;
grant execute on function public.os_people_directory() to authenticated, service_role;

-- ── 4. What the workspace needs to show names ──────────────────────────────────────────────────────────────────────
-- Division names are not sensitive. People rows: a live apprentice reads the people of their own division (members,
-- managers, fellow apprentices) and their manager, so tasks and meetings show names instead of ids. Nothing else.
create or replace function public.os_apprentice_sees_person(p_person text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.os_apprenticeships a
    join public.os_people me on me.id = a.person_id
    where a.person_id = public.os_current_person() and a.status in ('active', 'in_review')
      and me.org_role = 'apprentice' and me.status in ('active', 'onboarding')
      and (p_person = a.manager_person_id
           or exists (select 1 from public.os_person_divisions d where d.person_id = p_person and d.division_id = a.division_id)
           or exists (select 1 from public.os_apprenticeships o where o.person_id = p_person and o.division_id = a.division_id
                        and o.status in ('invited', 'accepted', 'active', 'in_review'))))
$$;
revoke all on function public.os_apprentice_sees_person(text) from public, anon;
grant execute on function public.os_apprentice_sees_person(text) to authenticated, service_role;

drop policy if exists os_people_apprentice_read on public.os_people;
create policy os_people_apprentice_read on public.os_people for select to authenticated
  using ((select public.os_is_apprentice()) and public.os_apprentice_sees_person(id));

drop policy if exists os_divisions_apprentice_read on public.os_divisions;
create policy os_divisions_apprentice_read on public.os_divisions for select to authenticated
  using ((select public.os_is_apprentice()));
