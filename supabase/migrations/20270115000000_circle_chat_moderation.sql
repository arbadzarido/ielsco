-- Circle chat + community moderation queue (2026-12-19). Phase 5 of the product transformation (PRJ-0042).
-- Additive; safe to re-run. Needs 20261028000000_connect_core.sql and 20261029000000_circles.sql.
--
-- Circle chat: a lightweight live chat inside each Circle, next to its discussion posts.
--   * Members of the Circle (and site staff) only, the same rule as Circle posts. Sending needs connect_ready().
--   * Short messages (1–500 characters), 20 per 10 minutes per member. Messages from someone either side has blocked
--     are hidden. Authors and staff can remove a message. Clients poll list_circle_chat with p_after; nothing is
--     pushed and nothing is readable through the table itself (RLS on, no grants).
--
-- Moderation queue: reports members file (report_member) were stored but had no screen. Company OS now lists them for
-- the Founder and site admins only (os_is_founder() or is_site_admin()). For group content (Circle posts and chat) the
-- queue shows the reported text, because every Circle member could already read it; for private messages, calls,
-- requests and profiles it shows only the context, never private message text.

create table if not exists public.circle_chat_messages (
  id uuid primary key default gen_random_uuid(),
  circle_id text not null references public.circles(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid
);
create index if not exists circle_chat_circle_idx on public.circle_chat_messages (circle_id, created_at desc) where removed_at is null;
create index if not exists circle_chat_author_idx on public.circle_chat_messages (author_id, created_at desc);
alter table public.circle_chat_messages enable row level security;
revoke all on public.circle_chat_messages from anon, authenticated;

alter table public.connect_reports drop constraint if exists connect_reports_context_check;
alter table public.connect_reports add constraint connect_reports_context_check
  check (context in ('profile', 'request', 'message', 'call', 'room', 'circle', 'circle_chat'));
alter table public.connect_reports add column if not exists review_note text check (char_length(review_note) <= 500);
alter table public.connect_reports add column if not exists reviewed_by uuid;

-- Latest 60 messages (oldest first), or only those newer than p_after (for polling).
create or replace function public.list_circle_chat(p_circle text, p_after timestamptz default null)
returns table (id uuid, author jsonb, body text, created_at timestamptz, mine boolean)
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null or not (public.circle_member(p_circle, uid) or public.is_site_admin()) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  return query
  select * from (
    select m.id,
           jsonb_build_object('id', m.author_id, 'display_name', coalesce(nullif(mp.display_name, ''), 'IELS member'), 'avatar_url', mp.avatar_url),
           m.body, m.created_at, m.author_id = uid
      from public.circle_chat_messages m
      left join public.member_profiles mp on mp.user_id = m.author_id
     where m.circle_id = p_circle and m.removed_at is null
       and not public.connect_blocked(m.author_id, uid)
       and (p_after is null or m.created_at > p_after)
     order by m.created_at desc
     limit 60
  ) t order by t.created_at;
end $$;
revoke all on function public.list_circle_chat(text, timestamptz) from public, anon;
grant execute on function public.list_circle_chat(text, timestamptz) to authenticated;

create or replace function public.send_circle_chat(p_circle text, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); b text := public.connect_clean(p_body, 500); v_id uuid;
begin
  if uid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if not public.connect_ready(uid) then raise exception 'passport_required' using errcode = 'P0001'; end if;
  if not (public.circle_member(p_circle, uid) or public.is_site_admin()) then raise exception 'not_a_member' using errcode = '42501'; end if;
  if not exists (select 1 from public.circles where id = p_circle and status = 'active') then raise exception 'circle_not_found' using errcode = 'P0001'; end if;
  if b is null then raise exception 'empty_message' using errcode = '22023'; end if;
  if (select count(*) from public.circle_chat_messages where author_id = uid and created_at > now() - interval '10 minutes') >= 20 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into public.circle_chat_messages (circle_id, author_id, body) values (p_circle, uid, b) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.send_circle_chat(text, text) from public, anon;
grant execute on function public.send_circle_chat(text, text) to authenticated;

create or replace function public.remove_circle_chat(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  update public.circle_chat_messages set removed_at = now(), removed_by = (select auth.uid())
   where id = p_id and removed_at is null and (author_id = (select auth.uid()) or public.is_site_admin());
  if not found then raise exception 'message_not_found' using errcode = 'P0001'; end if;
  return 'removed';
end $$;
revoke all on function public.remove_circle_chat(uuid) from public, anon;
grant execute on function public.remove_circle_chat(uuid) to authenticated;

-- ── Moderation queue (Company OS) ────────────────────────────────────────────────────────────────────────────────────
create or replace function public.community_moderator() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and (coalesce(public.os_is_founder(), false) or public.is_site_admin())
$$;
revoke all on function public.community_moderator() from public, anon;
grant execute on function public.community_moderator() to authenticated;

create or replace function public.os_community_reports(p_status text default 'open')
returns table (id uuid, created_at timestamptz, status text, context text, context_id text, reason text, details text,
               reporter jsonb, reported jsonb, reported_open_reports int, content text, content_removed boolean, circle_id text,
               reviewed_at timestamptz, review_note text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.community_moderator() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return query
  select r.id, r.created_at, r.status, r.context, r.context_id, r.reason, r.details,
         jsonb_build_object('id', r.reporter_id, 'display_name', coalesce(nullif(rp.display_name, ''), 'IELS member')),
         jsonb_build_object('id', r.reported_id, 'display_name', coalesce(nullif(dp.display_name, ''), 'IELS member')),
         (select count(*)::int from public.connect_reports x where x.reported_id = r.reported_id and x.status in ('open', 'reviewing')),
         case r.context when 'circle' then cp.body when 'circle_chat' then cm.body end,
         case r.context when 'circle' then cp.removed_at is not null when 'circle_chat' then cm.removed_at is not null else false end,
         coalesce(cp.circle_id, cm.circle_id),
         r.reviewed_at, r.review_note
    from public.connect_reports r
    left join public.member_profiles rp on rp.user_id = r.reporter_id
    left join public.member_profiles dp on dp.user_id = r.reported_id
    left join public.circle_posts cp on r.context = 'circle' and cp.id::text = r.context_id
    left join public.circle_chat_messages cm on r.context = 'circle_chat' and cm.id::text = r.context_id
   where p_status = 'all' or r.status = p_status or (p_status = 'open' and r.status = 'reviewing')
   order by (r.status in ('open', 'reviewing')) desc, r.created_at desc
   limit 200;
end $$;
revoke all on function public.os_community_reports(text) from public, anon;
grant execute on function public.os_community_reports(text) to authenticated;

-- Sets a report's status; optionally removes the reported Circle post or chat message (group content only).
create or replace function public.os_review_community_report(p_id uuid, p_status text, p_note text default null, p_remove_content boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare r public.connect_reports%rowtype; uid uuid := (select auth.uid());
begin
  if not public.community_moderator() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_status not in ('reviewing', 'actioned', 'dismissed', 'open') then raise exception 'bad_status' using errcode = '22023'; end if;
  select * into r from public.connect_reports where id = p_id for update;
  if not found then raise exception 'report_not_found' using errcode = 'P0001'; end if;
  if coalesce(p_remove_content, false) then
    if r.context = 'circle' then
      update public.circle_posts set removed_at = now(), removed_by = uid where id::text = r.context_id and removed_at is null;
    elsif r.context = 'circle_chat' then
      update public.circle_chat_messages set removed_at = now(), removed_by = uid where id::text = r.context_id and removed_at is null;
    else
      raise exception 'cannot_remove_private_content' using errcode = 'P0001';
    end if;
  end if;
  update public.connect_reports
     set status = p_status, review_note = public.connect_clean(p_note, 500),
         reviewed_at = case when p_status = 'open' then null else now() end,
         reviewed_by = case when p_status = 'open' then null else uid end
   where id = p_id;
  return p_status;
end $$;
revoke all on function public.os_review_community_report(uuid, text, text, boolean) from public, anon;
grant execute on function public.os_review_community_report(uuid, text, text, boolean) to authenticated;
