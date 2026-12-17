-- Company OS: Organization & People Directory (17 Dec 2026).
--
-- * os_person_directory: the self-service part of a person's work profile (preferred name, short bio, LinkedIn,
--   Instagram, photo). One row per os_people record, so there are no duplicate people: identity stays in os_people,
--   role and reporting line stay in os_person_profiles, departments in os_person_divisions.
-- * Writes go only through os_update_my_directory_profile() (your own row) or os_set_directory_profile() (founders).
--   Nobody writes the table directly.
-- * os_people_directory(): one read for the org chart and the directory, for OS staff only (the same people who can
--   already read os_people). It adds the work email and a photo: the uploaded one, else the Google / Elco-Pass photo
--   already on the account. Social links and bio come only from the directory profile, never from the member's
--   public Elco-Pass profile (that has its own privacy settings).
-- * Job title is now controlled like the reporting line: a person can't change their own title. Founders and the
--   person's manager can. Responsibilities and location stay self-editable.
-- Photos use the existing member-avatars bucket (public, own folder only, 2 MB, webp/jpg/png): no new bucket.
-- Idempotent: safe to run twice.

create table if not exists public.os_person_directory (
  person_id text primary key references public.os_people (id) on delete cascade,
  preferred_name text check (preferred_name is null or char_length(preferred_name) between 1 and 60),
  bio text check (bio is null or char_length(bio) <= 600),
  linkedin_url text check (linkedin_url is null or linkedin_url ~* '^https://([a-z]{2,3}\.)?(www\.)?linkedin\.com/[^\s]{1,200}$'),
  instagram_url text check (instagram_url is null or instagram_url ~* '^https://(www\.)?instagram\.com/[A-Za-z0-9._]{1,30}/?$'),
  photo_path text check (photo_path is null or photo_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(webp|jpg|jpeg|png)$'),
  updated_at timestamptz not null default now(),
  updated_by text
);

alter table public.os_person_directory enable row level security;
revoke all on public.os_person_directory from anon;
revoke insert, update, delete, truncate on public.os_person_directory from authenticated;
grant select on public.os_person_directory to authenticated;
grant all on public.os_person_directory to service_role;

drop policy if exists os_person_directory_read on public.os_person_directory;
create policy os_person_directory_read on public.os_person_directory for select to authenticated
  using ((select public.os_is_staff()) or person_id = (select public.os_current_person()));

drop trigger if exists os_person_directory_audit on public.os_person_directory;
create trigger os_person_directory_audit after insert or update or delete on public.os_person_directory
  for each row execute function public.os_audit_row();

-- Normalise a social link: trims, adds https://, accepts a bare Instagram handle. Empty means "remove".
create or replace function public.os_directory_link(p_kind text, p_value text) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := nullif(btrim(coalesce(p_value, '')), '');
begin
  if v is null then return null; end if;
  if p_kind = 'instagram' then
    v := regexp_replace(v, '^@', '');
    if v ~ '^[A-Za-z0-9._]{1,30}$' then return 'https://www.instagram.com/' || v || '/'; end if;
  end if;
  if v !~* '^https?://' then v := 'https://' || v; end if;
  v := regexp_replace(v, '^http://', 'https://', 'i');
  v := regexp_replace(v, '[?#].*$', '');
  if p_kind = 'linkedin' and v !~* '^https://([a-z]{2,3}\.)?(www\.)?linkedin\.com/[^\s]{1,200}$' then
    raise exception 'Use a LinkedIn profile link, like https://www.linkedin.com/in/your-name' using errcode = '22023';
  end if;
  if p_kind = 'instagram' and v !~* '^https://(www\.)?instagram\.com/[A-Za-z0-9._]{1,30}/?$' then
    raise exception 'Use your Instagram handle or profile link, like @yourname' using errcode = '22023';
  end if;
  return v;
end $$;

-- Shared writer. p_clear_photo removes the uploaded photo (the account photo shows again).
create or replace function public.os_directory_write(p_person text, p_preferred_name text, p_bio text, p_linkedin text,
  p_instagram text, p_photo_path text, p_clear_photo boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid;
  v_photo text := nullif(btrim(coalesce(p_photo_path, '')), '');
  v_name text := nullif(btrim(regexp_replace(coalesce(p_preferred_name, ''), '\s+', ' ', 'g')), '');
  v_bio text := nullif(btrim(coalesce(p_bio, '')), '');
begin
  select user_id into v_owner from public.os_people where id = p_person;
  if not found then raise exception 'Unknown person' using errcode = '22023'; end if;
  -- An uploaded photo must sit in the owner's own avatar folder (the bucket only lets people write there).
  if v_photo is not null and (v_owner is null or split_part(v_photo, '/', 1) <> v_owner::text) then
    raise exception 'The photo must be uploaded from this person''s own account' using errcode = '42501';
  end if;
  insert into public.os_person_directory as d (person_id, preferred_name, bio, linkedin_url, instagram_url, photo_path, updated_at, updated_by)
  values (p_person, v_name, v_bio, public.os_directory_link('linkedin', p_linkedin), public.os_directory_link('instagram', p_instagram),
          v_photo, now(), public.os_current_person())
  on conflict (person_id) do update set
    preferred_name = excluded.preferred_name, bio = excluded.bio, linkedin_url = excluded.linkedin_url,
    instagram_url = excluded.instagram_url,
    photo_path = case when p_clear_photo then null else coalesce(excluded.photo_path, d.photo_path) end,
    updated_at = now(), updated_by = excluded.updated_by;
end $$;
revoke all on function public.os_directory_write(text, text, text, text, text, text, boolean) from public, anon, authenticated;

-- Your own profile. Role, department, manager and status are not parameters, so they can't be changed here.
create or replace function public.os_update_my_directory_profile(p_preferred_name text, p_bio text, p_linkedin text,
  p_instagram text, p_photo_path text default null, p_clear_photo boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me text := public.os_current_person();
begin
  if v_me is null then raise exception 'Only Company OS members can edit a directory profile' using errcode = '42501'; end if;
  perform public.os_directory_write(v_me, p_preferred_name, p_bio, p_linkedin, p_instagram, p_photo_path, p_clear_photo);
end $$;

-- Founders can fix someone's links or bio (for example, to remove something inappropriate). Photos stay the owner's.
create or replace function public.os_set_directory_profile(p_person text, p_preferred_name text, p_bio text, p_linkedin text,
  p_instagram text, p_clear_photo boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.os_is_founder() then raise exception 'Only a founder can edit someone else''s directory profile' using errcode = '42501'; end if;
  perform public.os_directory_write(p_person, p_preferred_name, p_bio, p_linkedin, p_instagram, null, p_clear_photo);
end $$;

-- The directory: everyone active or onboarding with a staff role, for OS staff. Guests and apprentices are left out
-- (they are not on the org chart), and apprentices/guests can't call it.
create or replace function public.os_people_directory() returns table (
  person_id text, full_name text, preferred_name text, org_role text, status text, title text, manager_person_id text,
  work_email text, bio text, linkedin_url text, instagram_url text, photo_path text, account_photo_url text, updated_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.full_name, d.preferred_name, p.org_role, p.status, pr.title, pr.manager_person_id,
         p.google_account, d.bio, d.linkedin_url, d.instagram_url, d.photo_path,
         case when coalesce(mp.avatar_url, u.avatar_url) ~* '^https://' then coalesce(mp.avatar_url, u.avatar_url) end,
         greatest(d.updated_at, pr.updated_at)
  from public.os_people p
  left join public.os_person_profiles pr on pr.person_id = p.id
  left join public.os_person_directory d on d.person_id = p.id
  left join public.member_profiles mp on mp.user_id = p.user_id
  left join public.users u on u.id = p.user_id
  where public.os_is_staff()
    and p.status in ('active', 'onboarding')
    and p.org_role not in ('guest', 'apprentice')
  order by p.full_name
$$;

revoke all on function public.os_update_my_directory_profile(text, text, text, text, text, boolean) from public, anon;
revoke all on function public.os_set_directory_profile(text, text, text, text, text, boolean) from public, anon;
revoke all on function public.os_people_directory() from public, anon;
grant execute on function public.os_update_my_directory_profile(text, text, text, text, text, boolean) to authenticated, service_role;
grant execute on function public.os_set_directory_profile(text, text, text, text, text, boolean) to authenticated, service_role;
grant execute on function public.os_people_directory() to authenticated, service_role;

-- Job title: like the reporting line, not self-assigned. Founders, the person's manager (os_manages_person excludes
-- yourself) and privileged server code can set it.
create or replace function public.os_person_profiles_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (tg_op = 'INSERT' and new.manager_person_id is not null) or (tg_op = 'UPDATE' and new.manager_person_id is distinct from old.manager_person_id) then
    if not public.os_is_founder() and not public.os_caller_is_privileged() then
      raise exception 'Only a founder can change who someone reports to' using errcode = '42501';
    end if;
  end if;
  if (tg_op = 'INSERT' and new.title is not null) or (tg_op = 'UPDATE' and new.title is distinct from old.title) then
    if not public.os_is_founder() and not public.os_manages_person(new.person_id) and not public.os_caller_is_privileged() then
      raise exception 'Only a founder or your manager can change a job title' using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
