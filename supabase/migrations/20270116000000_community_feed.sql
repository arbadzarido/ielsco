-- Community feed, Circle channels, reactions, mentions, follows, notifications and unread (2026-12-19).
-- Community Ecosystem workstream, Phase 1 (PRJ-0042). Additive; safe to re-run.
-- Needs 20261028000000_connect_core.sql, 20261029000000_circles.sql, 20270115000000_circle_chat_moderation.sql.
--
-- What changes for members
--   * Circles get a visibility: 'open' Circles can be read by every signed-in member (the three starting Circles become
--     open, so the feed is not empty for people who haven't joined yet); 'members' Circles stay members-only.
--     Posting, replying, chatting and reacting still need connect_ready() (display name, guidelines, 18+), and posting in
--     an open Circle joins it.
--   * Each Circle has channels (staff-managed from Company OS). Every existing post and chat message moves to its
--     Circle's "general" channel; nothing is deleted.
--   * One feed across every Circle a member can read, filterable by Circle and channel, sorted by newest or most active.
--   * Reactions from a fixed set of six emoji. Mentions (max 5 per message) of people who can read the Circle and
--     haven't blocked either way. Following a thread. Notifications for mentions, replies to your post and replies in
--     threads you follow — one unread row per thread and reason (later replies bump it), never for your own actions,
--     never across a block, and only for the reasons the member left switched on.
--   * Unread counts per channel (posts and chat since the member last opened it).
-- Everything is read and written through security-definer functions; the new tables have RLS on and no grants.

-- ── Circles: visibility ─────────────────────────────────────────────────────────────────────────────────────────────
alter table public.circles add column if not exists visibility text not null default 'members';
alter table public.circles drop constraint if exists circles_visibility_check;
alter table public.circles add constraint circles_visibility_check check (visibility in ('open', 'members'));

-- ── Channels ────────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.circle_channels (
  id uuid primary key default gen_random_uuid(),
  circle_id text not null references public.circles(id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(name) between 2 and 40),
  topic text check (char_length(topic) <= 200),
  sort int not null default 0,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  unique (circle_id, slug)
);
alter table public.circle_channels enable row level security;
revoke all on public.circle_channels from anon, authenticated;

-- First run only (no channels yet): the three starting Circles become open. Re-running never undoes a staff change.
update public.circles set visibility = 'open'
 where id in ('global-growth', 'opportunities', 'cross-cultural') and not exists (select 1 from public.circle_channels);

insert into public.circle_channels (circle_id, slug, name, topic, sort)
select c.id, 'general', 'General', 'Anything about ' || c.name || '.', 0 from public.circles c
on conflict (circle_id, slug) do nothing;
insert into public.circle_channels (circle_id, slug, name, topic, sort) values
  ('global-growth', 'leadership-growth', 'Leadership & Growth', 'Confidence, leading projects, learning in public and accountability.', 1),
  ('global-growth', 'international-perspectives', 'International Perspectives', 'Studying, working and living across countries.', 2),
  ('opportunities', 'internships-jobs', 'Internships & Jobs', 'Share and discuss internships and jobs. Link the official source.', 1),
  ('opportunities', 'scholarships-fellowships', 'Scholarships & Fellowships', 'Applications, essays, deadlines and results.', 2),
  ('opportunities', 'competitions-events', 'Competitions & Events', 'Competitions, conferences and exchange programmes.', 3),
  ('cross-cultural', 'language-practice', 'Language Practice', 'Practise English and the languages you are learning.', 1),
  ('cross-cultural', 'cultural-exchange', 'Cultural Exchange', 'Food, traditions, everyday life and festivals.', 2)
on conflict (circle_id, slug) do nothing;

-- Existing posts and chat go to their Circle's general channel.
alter table public.circle_posts add column if not exists channel_id uuid references public.circle_channels(id) on delete set null;
alter table public.circle_posts add column if not exists link_path text check (link_path is null or (char_length(link_path) <= 200 and link_path ~ '^/[A-Za-z0-9/_\-]*$'));
alter table public.circle_chat_messages add column if not exists channel_id uuid references public.circle_channels(id) on delete set null;
update public.circle_posts p set channel_id = ch.id from public.circle_channels ch where p.channel_id is null and ch.circle_id = p.circle_id and ch.slug = 'general';
update public.circle_chat_messages m set channel_id = ch.id from public.circle_channels ch where m.channel_id is null and ch.circle_id = m.circle_id and ch.slug = 'general';
create index if not exists circle_posts_channel_idx on public.circle_posts (channel_id, created_at desc) where removed_at is null and parent_id is null;
create index if not exists circle_posts_feed_idx on public.circle_posts (created_at desc) where removed_at is null and parent_id is null;
create index if not exists circle_chat_channel_idx on public.circle_chat_messages (channel_id, created_at desc) where removed_at is null;

-- ── Reactions, follows, reads, notifications, preferences ───────────────────────────────────────────────────────────
create table if not exists public.community_reactions (
  kind text not null check (kind in ('post', 'chat')),
  target_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('👍', '❤️', '😂', '🎉', '🙌', '💡')),
  created_at timestamptz not null default now(),
  primary key (kind, target_id, user_id, emoji)
);
create index if not exists community_reactions_user_idx on public.community_reactions (user_id, created_at desc);
alter table public.community_reactions enable row level security;
revoke all on public.community_reactions from anon, authenticated;

create table if not exists public.community_follows (
  post_id uuid not null references public.circle_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.community_follows enable row level security;
revoke all on public.community_follows from anon, authenticated;

create table if not exists public.community_reads (
  user_id uuid not null references auth.users(id) on delete cascade,
  channel_id uuid not null references public.circle_channels(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (user_id, channel_id)
);
alter table public.community_reads enable row level security;
revoke all on public.community_reads from anon, authenticated;

create table if not exists public.community_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  reason text not null check (reason in ('mention', 'reply', 'thread')),
  circle_id text not null references public.circles(id) on delete cascade,
  channel_id uuid references public.circle_channels(id) on delete set null,
  post_id uuid references public.circle_posts(id) on delete cascade,      -- thread root (null for chat mentions)
  chat_id uuid references public.circle_chat_messages(id) on delete cascade,
  count int not null default 1,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
-- One unread row per member, thread and reason; chat mentions are one row per channel.
create unique index if not exists community_notifications_open_uidx on public.community_notifications
  (user_id, reason, coalesce(post_id, channel_id)) where read_at is null;
create index if not exists community_notifications_user_idx on public.community_notifications (user_id, created_at desc);
alter table public.community_notifications enable row level security;
revoke all on public.community_notifications from anon, authenticated;

create table if not exists public.community_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  notify_mentions boolean not null default true,
  notify_replies boolean not null default true,
  notify_following boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.community_prefs enable row level security;
revoke all on public.community_prefs from anon, authenticated;

-- ── Helpers ─────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.circle_can_read(p_circle text, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user is not null and exists (select 1 from public.circles c where c.id = p_circle and c.status = 'active'
     and (c.visibility = 'open' or public.circle_member(c.id, p_user) or public.is_site_admin()))
$$;
revoke all on function public.circle_can_read(text, uuid) from public, anon, authenticated;

-- Members can write when they can read and their Passport is ready; posting in an open Circle joins it.
create or replace function public.circle_writer(p_circle text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); vis text;
begin
  if uid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  select visibility into vis from public.circles where id = p_circle and status = 'active';
  if not found then raise exception 'circle_not_found' using errcode = 'P0001'; end if;
  if not public.connect_ready(uid) then raise exception 'passport_required' using errcode = 'P0001'; end if;
  if not (public.circle_member(p_circle, uid) or public.is_site_admin()) then
    if vis = 'open' then insert into public.circle_members (circle_id, user_id) values (p_circle, uid) on conflict do nothing;
    else raise exception 'not_a_member' using errcode = '42501'; end if;
  end if;
  return uid;
end $$;
revoke all on function public.circle_writer(text) from public, anon, authenticated;

create or replace function public.circle_channel_for(p_circle text, p_channel uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  if p_channel is null then
    select id into v from public.circle_channels where circle_id = p_circle and slug = 'general';
  else
    select id into v from public.circle_channels where id = p_channel and circle_id = p_circle and status = 'active';
    if v is null then raise exception 'channel_not_found' using errcode = 'P0001'; end if;
  end if;
  return v;
end $$;
revoke all on function public.circle_channel_for(text, uuid) from public, anon, authenticated;

create or replace function public.community_reaction_json(p_kind text, p_target uuid, p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('emoji', x.emoji, 'count', x.n, 'mine', x.mine) order by x.first), '[]'::jsonb)
    from (select r.emoji, count(*)::int n, bool_or(r.user_id = p_user) mine, min(r.created_at) first
            from public.community_reactions r
           where r.kind = p_kind and r.target_id = p_target and not public.connect_blocked(r.user_id, p_user)
           group by r.emoji) x
$$;
revoke all on function public.community_reaction_json(text, uuid, uuid) from public, anon, authenticated;

create or replace function public.community_author(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p_user, 'display_name', coalesce(nullif(mp.display_name, ''), 'IELS member'), 'avatar_url', mp.avatar_url)
    from (select p_user u) x left join public.member_profiles mp on mp.user_id = x.u
$$;
revoke all on function public.community_author(uuid) from public, anon, authenticated;

-- Writes one notification, merged into the open row for the same thread and reason. Skips self, blocks, people who
-- can't read the Circle, and reasons the member switched off.
create or replace function public.community_notify(p_user uuid, p_actor uuid, p_reason text, p_circle text, p_channel uuid, p_post uuid, p_chat uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare pref public.community_prefs%rowtype;
begin
  if p_user is null or p_user = p_actor or public.connect_blocked(p_user, p_actor) or not public.circle_can_read(p_circle, p_user) then return; end if;
  select * into pref from public.community_prefs where user_id = p_user;
  if found and ((p_reason = 'mention' and not pref.notify_mentions) or (p_reason = 'reply' and not pref.notify_replies)
                or (p_reason = 'thread' and not pref.notify_following)) then return; end if;
  insert into public.community_notifications (user_id, actor_id, reason, circle_id, channel_id, post_id, chat_id)
  values (p_user, p_actor, p_reason, p_circle, p_channel, p_post, p_chat)
  on conflict (user_id, reason, (coalesce(post_id, channel_id))) where read_at is null
  do update set count = public.community_notifications.count + 1, actor_id = excluded.actor_id, chat_id = excluded.chat_id, created_at = now();
end $$;
revoke all on function public.community_notify(uuid, uuid, text, text, uuid, uuid, uuid) from public, anon, authenticated;

-- Mentions: at most 5 distinct people who can read the Circle and haven't blocked either way. Returns who was notified.
create or replace function public.community_mention(p_actor uuid, p_mentions uuid[], p_circle text, p_channel uuid, p_post uuid, p_chat uuid)
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare m uuid; out uuid[] := '{}';
begin
  if p_mentions is null then return out; end if;
  if cardinality(p_mentions) > 5 then raise exception 'too_many_mentions' using errcode = '22023'; end if;
  foreach m in array (select array_agg(distinct x) from unnest(p_mentions) x) loop
    if m is not null and m <> p_actor and public.circle_can_read(p_circle, m) and not public.connect_blocked(m, p_actor) then
      perform public.community_notify(m, p_actor, 'mention', p_circle, p_channel, p_post, p_chat);
      out := out || m;
    end if;
  end loop;
  return out;
end $$;
revoke all on function public.community_mention(uuid, uuid[], text, uuid, uuid, uuid) from public, anon, authenticated;

-- ── Channels (read) ─────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.list_circle_channels(p_circle text)
returns table (id uuid, slug text, name text, topic text, sort int, unread int)
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if not public.circle_can_read(p_circle, uid) then raise exception 'not_a_member' using errcode = '42501'; end if;
  return query
  select ch.id, ch.slug, ch.name, ch.topic, ch.sort,
         case when public.circle_member(p_circle, uid) then (
           (select count(*) from public.circle_posts p where p.channel_id = ch.id and p.removed_at is null and p.author_id <> uid
              and p.created_at > coalesce((select r.last_read_at from public.community_reads r where r.user_id = uid and r.channel_id = ch.id), '-infinity'::timestamptz)
              and not public.connect_blocked(p.author_id, uid))
         + (select count(*) from public.circle_chat_messages m where m.channel_id = ch.id and m.removed_at is null and m.author_id <> uid
              and m.created_at > coalesce((select r.last_read_at from public.community_reads r where r.user_id = uid and r.channel_id = ch.id), '-infinity'::timestamptz)
              and not public.connect_blocked(m.author_id, uid)))::int else 0 end
    from public.circle_channels ch
   where ch.circle_id = p_circle and ch.status = 'active'
   order by ch.sort, ch.name;
end $$;
revoke all on function public.list_circle_channels(text) from public, anon;
grant execute on function public.list_circle_channels(text) to authenticated;

create or replace function public.mark_channel_read(p_channel uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); c text;
begin
  select circle_id into c from public.circle_channels where id = p_channel;
  if c is null or not public.circle_can_read(c, uid) then raise exception 'channel_not_found' using errcode = 'P0001'; end if;
  insert into public.community_reads (user_id, channel_id, last_read_at) values (uid, p_channel, now())
  on conflict (user_id, channel_id) do update set last_read_at = now();
end $$;
revoke all on function public.mark_channel_read(uuid) from public, anon;
grant execute on function public.mark_channel_read(uuid) to authenticated;

-- ── Lists (circles, posts, feed, thread) ────────────────────────────────────────────────────────────────────────────
drop function if exists public.list_circles();
create or replace function public.list_circles() returns table (
  id text, name text, tagline text, description text, color text, room_categories text[], members int, posts_7d int,
  last_post_at timestamptz, is_member boolean, visibility text, unread int
)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name, c.tagline, c.description, c.color, c.room_categories,
         (select count(*)::int from public.circle_members m where m.circle_id = c.id),
         (select count(*)::int from public.circle_posts p where p.circle_id = c.id and p.removed_at is null and p.created_at > now() - interval '7 days'),
         (select max(p.created_at) from public.circle_posts p where p.circle_id = c.id and p.removed_at is null),
         public.circle_member(c.id, (select auth.uid())), c.visibility,
         case when public.circle_member(c.id, (select auth.uid())) then
           (select coalesce(sum(x.unread), 0)::int from public.list_circle_channels(c.id) x) else 0 end
    from public.circles c
   where (select auth.uid()) is not null and c.status = 'active'
   order by c.sort, c.name
$$;
revoke all on function public.list_circles() from public, anon;
grant execute on function public.list_circles() to authenticated;

-- One row per top-level post. p_circle / p_channel filter; p_sort 'new' (newest) or 'active' (latest activity);
-- p_announcements = only posts the IELS team pinned as prompts/announcements.
create or replace function public.community_feed(p_circle text default null, p_channel uuid default null, p_before timestamptz default null,
  p_limit int default 20, p_sort text default 'new', p_announcements boolean default false)
returns table (id uuid, circle jsonb, channel jsonb, author jsonb, body text, link_path text, is_prompt boolean, created_at timestamptz,
  last_activity_at timestamptz, reply_count int, mine boolean, following boolean, reactions jsonb, latest_replies jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if p_circle is not null and not public.circle_can_read(p_circle, uid) then raise exception 'not_a_member' using errcode = '42501'; end if;
  return query
  with base as (
    select p.*, coalesce((select max(r.created_at) from public.circle_posts r where r.parent_id = p.id and r.removed_at is null), p.created_at) as act
      from public.circle_posts p
      join public.circles c on c.id = p.circle_id and c.status = 'active'
     where p.parent_id is null and p.removed_at is null
       and (p_circle is null or p.circle_id = p_circle)
       and (p_channel is null or p.channel_id = p_channel)
       and (not coalesce(p_announcements, false) or p.is_prompt)
       and public.circle_can_read(p.circle_id, uid)
       and not public.connect_blocked(p.author_id, uid)
  )
  select b.id,
         jsonb_build_object('id', c.id, 'name', c.name, 'color', c.color),
         case when ch.id is null then null else jsonb_build_object('id', ch.id, 'slug', ch.slug, 'name', ch.name) end,
         public.community_author(b.author_id), b.body, b.link_path, b.is_prompt, b.created_at, b.act,
         (select count(*)::int from public.circle_posts r where r.parent_id = b.id and r.removed_at is null and not public.connect_blocked(r.author_id, uid)),
         b.author_id = uid,
         exists (select 1 from public.community_follows f where f.post_id = b.id and f.user_id = uid),
         public.community_reaction_json('post', b.id, uid),
         coalesce((select jsonb_agg(x.j order by x.created_at) from (
             select r.created_at, jsonb_build_object('id', r.id, 'body', r.body, 'created_at', r.created_at, 'mine', r.author_id = uid,
                      'author', public.community_author(r.author_id), 'reactions', public.community_reaction_json('post', r.id, uid)) j
               from public.circle_posts r where r.parent_id = b.id and r.removed_at is null and not public.connect_blocked(r.author_id, uid)
              order by r.created_at desc limit 2) x), '[]'::jsonb)
    from base b
    join public.circles c on c.id = b.circle_id
    left join public.circle_channels ch on ch.id = b.channel_id
   where p_before is null or (case when p_sort = 'active' then b.act else b.created_at end) < p_before
   order by b.is_prompt and coalesce(p_announcements, false) desc, case when p_sort = 'active' then b.act else b.created_at end desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
end $$;
revoke all on function public.community_feed(text, uuid, timestamptz, int, text, boolean) from public, anon;
grant execute on function public.community_feed(text, uuid, timestamptz, int, text, boolean) to authenticated;

create or replace function public.community_thread(p_post uuid)
returns table (id uuid, circle jsonb, channel jsonb, author jsonb, body text, link_path text, is_prompt boolean, created_at timestamptz,
  mine boolean, following boolean, reactions jsonb, replies jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); p public.circle_posts%rowtype;
begin
  select * into p from public.circle_posts where circle_posts.id = p_post and parent_id is null and removed_at is null;
  if not found or not public.circle_can_read(p.circle_id, uid) or public.connect_blocked(p.author_id, uid) then
    raise exception 'post_not_found' using errcode = 'P0001';
  end if;
  return query
  select p.id, jsonb_build_object('id', c.id, 'name', c.name, 'color', c.color),
         case when ch.id is null then null else jsonb_build_object('id', ch.id, 'slug', ch.slug, 'name', ch.name) end,
         public.community_author(p.author_id), p.body, p.link_path, p.is_prompt, p.created_at, p.author_id = uid,
         exists (select 1 from public.community_follows f where f.post_id = p.id and f.user_id = uid),
         public.community_reaction_json('post', p.id, uid),
         coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'body', r.body, 'created_at', r.created_at, 'mine', r.author_id = uid,
                     'author', public.community_author(r.author_id), 'reactions', public.community_reaction_json('post', r.id, uid)) order by r.created_at)
                     from public.circle_posts r where r.parent_id = p.id and r.removed_at is null and not public.connect_blocked(r.author_id, uid)), '[]'::jsonb)
    from public.circles c left join public.circle_channels ch on ch.id = p.channel_id
   where c.id = p.circle_id;
end $$;
revoke all on function public.community_thread(uuid) from public, anon;
grant execute on function public.community_thread(uuid) to authenticated;

-- Kept for the Circle page: same shape as before plus channel, reactions and link. Readable for open Circles too.
drop function if exists public.list_circle_posts(text, timestamptz, int);
drop function if exists public.list_circle_posts(text, timestamptz, int, uuid);
create or replace function public.list_circle_posts(p_circle text, p_before timestamptz default null, p_limit int default 20, p_channel uuid default null)
returns table (id uuid, author jsonb, body text, is_prompt boolean, created_at timestamptz, mine boolean, replies jsonb,
  channel_id uuid, link_path text, reactions jsonb, following boolean)
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if not public.circle_can_read(p_circle, uid) then raise exception 'not_a_member' using errcode = '42501'; end if;
  return query
  select p.id, public.community_author(p.author_id), p.body, p.is_prompt, p.created_at, p.author_id = uid,
         coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'body', r.body, 'created_at', r.created_at, 'mine', r.author_id = uid,
                     'author', public.community_author(r.author_id), 'reactions', public.community_reaction_json('post', r.id, uid)) order by r.created_at)
                     from public.circle_posts r where r.parent_id = p.id and r.removed_at is null and not public.connect_blocked(r.author_id, uid)), '[]'::jsonb),
         p.channel_id, p.link_path, public.community_reaction_json('post', p.id, uid),
         exists (select 1 from public.community_follows f where f.post_id = p.id and f.user_id = uid)
    from public.circle_posts p
   where p.circle_id = p_circle and p.parent_id is null and p.removed_at is null
     and (p_channel is null or p.channel_id = p_channel)
     and not public.connect_blocked(p.author_id, uid)
     and (p_before is null or p.created_at < p_before)
   order by p.is_prompt desc, p.created_at desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
end $$;
revoke all on function public.list_circle_posts(text, timestamptz, int, uuid) from public, anon;
grant execute on function public.list_circle_posts(text, timestamptz, int, uuid) to authenticated;

-- ── Writing posts and replies ───────────────────────────────────────────────────────────────────────────────────────
-- link_path: an internal IELSco page to attach (an opportunity, programme or event), so posts point at the canonical
-- record instead of copying it.
create or replace function public.community_link_ok(p text) returns boolean
language sql immutable set search_path = '' as $$
  select p is null or p ~ '^/(opportunities|dashboard/discover/opportunities|events|step-up|gif|ielscourse|programs|dashboard/events|dashboard/circle|stories)(/[A-Za-z0-9_\-]+)*/?$'
$$;
revoke all on function public.community_link_ok(text) from public, anon, authenticated;

drop function if exists public.post_circle(text, text, uuid, boolean);
drop function if exists public.post_circle(text, text, uuid, boolean, uuid, uuid[], text);
create or replace function public.post_circle(p_circle text, p_body text, p_parent uuid default null, p_prompt boolean default false,
  p_channel uuid default null, p_mentions uuid[] default null, p_link text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.circle_writer(p_circle); b text := public.connect_clean(p_body, 2000); v_id uuid; parent public.circle_posts%rowtype;
        ch uuid; f record; mentioned uuid[];
begin
  if b is null then raise exception 'empty_message' using errcode = '22023'; end if;
  if not public.community_link_ok(p_link) then raise exception 'bad_link' using errcode = '22023'; end if;
  if p_parent is not null then
    select * into parent from public.circle_posts where id = p_parent;
    if not found or parent.circle_id <> p_circle or parent.parent_id is not null or parent.removed_at is not null then
      raise exception 'post_not_found' using errcode = 'P0001';
    end if;
    if public.connect_blocked(parent.author_id, uid) then raise exception 'not_available' using errcode = 'P0001'; end if;
    ch := parent.channel_id;
  else
    ch := public.circle_channel_for(p_circle, p_channel);
  end if;
  if (select count(*) from public.circle_posts where author_id = uid and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into public.circle_posts (circle_id, author_id, parent_id, body, is_prompt, channel_id, link_path)
  values (p_circle, uid, p_parent, b, coalesce(p_prompt, false) and p_parent is null and public.is_site_admin(), ch, case when p_parent is null then p_link end)
  returning id into v_id;
  -- Authors follow their own threads; repliers follow the thread they joined.
  insert into public.community_follows (post_id, user_id) values (coalesce(p_parent, v_id), uid) on conflict do nothing;
  mentioned := public.community_mention(uid, p_mentions, p_circle, ch, coalesce(p_parent, v_id), null);
  if p_parent is not null then
    if not (parent.author_id = any(mentioned)) then
      perform public.community_notify(parent.author_id, uid, 'reply', p_circle, ch, p_parent, null);
    end if;
    for f in select fl.user_id from public.community_follows fl where fl.post_id = p_parent and fl.user_id <> parent.author_id and not (fl.user_id = any(mentioned)) loop
      perform public.community_notify(f.user_id, uid, 'thread', p_circle, ch, p_parent, null);
    end loop;
  end if;
  return v_id;
end $$;
revoke all on function public.post_circle(text, text, uuid, boolean, uuid, uuid[], text) from public, anon;
grant execute on function public.post_circle(text, text, uuid, boolean, uuid, uuid[], text) to authenticated;

create or replace function public.follow_post(p_post uuid, p_follow boolean default true) returns boolean
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); c text;
begin
  select circle_id into c from public.circle_posts where id = p_post and parent_id is null and removed_at is null;
  if c is null or not public.circle_can_read(c, uid) then raise exception 'post_not_found' using errcode = 'P0001'; end if;
  if coalesce(p_follow, true) then insert into public.community_follows (post_id, user_id) values (p_post, uid) on conflict do nothing;
  else delete from public.community_follows where post_id = p_post and user_id = uid; end if;
  return coalesce(p_follow, true);
end $$;
revoke all on function public.follow_post(uuid, boolean) from public, anon;
grant execute on function public.follow_post(uuid, boolean) to authenticated;

-- ── Chat (channels + mentions + reactions) ──────────────────────────────────────────────────────────────────────────
drop function if exists public.list_circle_chat(text, timestamptz);
drop function if exists public.list_circle_chat(text, timestamptz, uuid);
create or replace function public.list_circle_chat(p_circle text, p_after timestamptz default null, p_channel uuid default null)
returns table (id uuid, author jsonb, body text, created_at timestamptz, mine boolean, channel_id uuid, reactions jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); ch uuid;
begin
  if not public.circle_can_read(p_circle, uid) then raise exception 'not_a_member' using errcode = '42501'; end if;
  ch := public.circle_channel_for(p_circle, p_channel);
  return query
  select * from (
    select m.id, public.community_author(m.author_id), m.body, m.created_at, m.author_id = uid, m.channel_id,
           public.community_reaction_json('chat', m.id, uid)
      from public.circle_chat_messages m
     where m.circle_id = p_circle and m.channel_id = ch and m.removed_at is null
       and not public.connect_blocked(m.author_id, uid)
       and (p_after is null or m.created_at > p_after)
     order by m.created_at desc
     limit 60
  ) t order by t.created_at;
end $$;
revoke all on function public.list_circle_chat(text, timestamptz, uuid) from public, anon;
grant execute on function public.list_circle_chat(text, timestamptz, uuid) to authenticated;

drop function if exists public.send_circle_chat(text, text);
drop function if exists public.send_circle_chat(text, text, uuid, uuid[]);
create or replace function public.send_circle_chat(p_circle text, p_body text, p_channel uuid default null, p_mentions uuid[] default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.circle_writer(p_circle); b text := public.connect_clean(p_body, 500); v_id uuid; ch uuid;
begin
  if b is null then raise exception 'empty_message' using errcode = '22023'; end if;
  ch := public.circle_channel_for(p_circle, p_channel);
  if (select count(*) from public.circle_chat_messages where author_id = uid and created_at > now() - interval '10 minutes') >= 20 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into public.circle_chat_messages (circle_id, author_id, body, channel_id) values (p_circle, uid, b, ch) returning id into v_id;
  perform public.community_mention(uid, p_mentions, p_circle, ch, null, v_id);
  -- Sending in a channel means you've read it.
  insert into public.community_reads (user_id, channel_id, last_read_at) values (uid, ch, now())
  on conflict (user_id, channel_id) do update set last_read_at = now();
  return v_id;
end $$;
revoke all on function public.send_circle_chat(text, text, uuid, uuid[]) from public, anon;
grant execute on function public.send_circle_chat(text, text, uuid, uuid[]) to authenticated;

-- ── Reactions ───────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.toggle_reaction(p_kind text, p_target uuid, p_emoji text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); c text; author uuid;
begin
  if uid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if not public.connect_ready(uid) then raise exception 'passport_required' using errcode = 'P0001'; end if;
  if p_kind = 'post' then select circle_id, author_id into c, author from public.circle_posts where id = p_target and removed_at is null;
  elsif p_kind = 'chat' then select circle_id, author_id into c, author from public.circle_chat_messages where id = p_target and removed_at is null;
  else raise exception 'bad_kind' using errcode = '22023'; end if;
  if c is null or not public.circle_can_read(c, uid) or public.connect_blocked(author, uid) then raise exception 'post_not_found' using errcode = 'P0001'; end if;
  if p_emoji not in ('👍', '❤️', '😂', '🎉', '🙌', '💡') then raise exception 'bad_emoji' using errcode = '22023'; end if;
  if exists (select 1 from public.community_reactions where kind = p_kind and target_id = p_target and user_id = uid and emoji = p_emoji) then
    delete from public.community_reactions where kind = p_kind and target_id = p_target and user_id = uid and emoji = p_emoji;
  else
    if (select count(*) from public.community_reactions where user_id = uid and created_at > now() - interval '1 hour') >= 120 then
      raise exception 'rate_limited' using errcode = 'P0001';
    end if;
    insert into public.community_reactions (kind, target_id, user_id, emoji) values (p_kind, p_target, uid, p_emoji);
  end if;
  return public.community_reaction_json(p_kind, p_target, uid);
end $$;
revoke all on function public.toggle_reaction(text, uuid, text) from public, anon;
grant execute on function public.toggle_reaction(text, uuid, text) to authenticated;

-- ── Mention autocomplete ────────────────────────────────────────────────────────────────────────────────────────────
-- Only people who joined this Circle or are connected with you, have a ready Passport, and no block either way.
create or replace function public.community_mention_search(p_circle text, p_q text)
returns table (id uuid, display_name text, avatar_url text)
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); q text := lower(btrim(coalesce(p_q, '')));
begin
  if not public.circle_can_read(p_circle, uid) then raise exception 'not_a_member' using errcode = '42501'; end if;
  return query
  select mp.user_id, mp.display_name, mp.avatar_url
    from public.member_profiles mp
   where mp.user_id <> uid and nullif(mp.display_name, '') is not null
     and (exists (select 1 from public.circle_members m where m.circle_id = p_circle and m.user_id = mp.user_id) or public.connect_connected(uid, mp.user_id))
     and public.connect_ready(mp.user_id) and not public.connect_blocked(mp.user_id, uid)
     and (q = '' or lower(mp.display_name) like '%' || replace(replace(q, '%', ''), '_', '') || '%')
   order by (lower(mp.display_name) like replace(replace(q, '%', ''), '_', '') || '%') desc, mp.display_name
   limit 8;
end $$;
revoke all on function public.community_mention_search(text, text) from public, anon;
grant execute on function public.community_mention_search(text, text) to authenticated;

-- ── Notifications + preferences ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public.community_notifications_list(p_limit int default 30)
returns table (id uuid, reason text, count int, created_at timestamptz, read_at timestamptz, actor jsonb, circle jsonb, channel jsonb,
  post_id uuid, chat_id uuid, snippet text)
language sql stable security definer set search_path = '' as $$
  select n.id, n.reason, n.count, n.created_at, n.read_at, case when n.actor_id is null then null else public.community_author(n.actor_id) end,
         jsonb_build_object('id', c.id, 'name', c.name), case when ch.id is null then null else jsonb_build_object('id', ch.id, 'name', ch.name) end,
         n.post_id, n.chat_id, left(coalesce(cm.body, p.body), 140)
    from public.community_notifications n
    join public.circles c on c.id = n.circle_id
    left join public.circle_channels ch on ch.id = n.channel_id
    left join public.circle_posts p on p.id = n.post_id and p.removed_at is null
    left join public.circle_chat_messages cm on cm.id = n.chat_id and cm.removed_at is null
   where n.user_id = (select auth.uid()) and public.circle_can_read(n.circle_id, n.user_id)
     and (n.actor_id is null or not public.connect_blocked(n.actor_id, n.user_id))
   order by n.read_at is null desc, n.created_at desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100)
$$;
revoke all on function public.community_notifications_list(int) from public, anon;
grant execute on function public.community_notifications_list(int) to authenticated;

create or replace function public.community_notifications_read(p_id uuid default null) returns int
language sql security definer set search_path = '' as $$
  with u as (update public.community_notifications set read_at = now()
              where user_id = (select auth.uid()) and read_at is null and (p_id is null or id = p_id) returning 1)
  select count(*)::int from u
$$;
revoke all on function public.community_notifications_read(uuid) from public, anon;
grant execute on function public.community_notifications_read(uuid) to authenticated;

create or replace function public.community_get_prefs() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('notify_mentions', coalesce(p.notify_mentions, true), 'notify_replies', coalesce(p.notify_replies, true),
                            'notify_following', coalesce(p.notify_following, true))
    from (select (select auth.uid()) uid) me left join public.community_prefs p on p.user_id = me.uid
   where me.uid is not null
$$;
revoke all on function public.community_get_prefs() from public, anon;
grant execute on function public.community_get_prefs() to authenticated;

create or replace function public.community_set_prefs(p_mentions boolean, p_replies boolean, p_following boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  insert into public.community_prefs (user_id, notify_mentions, notify_replies, notify_following, updated_at)
  values (uid, coalesce(p_mentions, true), coalesce(p_replies, true), coalesce(p_following, true), now())
  on conflict (user_id) do update set notify_mentions = excluded.notify_mentions, notify_replies = excluded.notify_replies,
    notify_following = excluded.notify_following, updated_at = now();
  return public.community_get_prefs();
end $$;
revoke all on function public.community_set_prefs(boolean, boolean, boolean) from public, anon;
grant execute on function public.community_set_prefs(boolean, boolean, boolean) to authenticated;

-- Sidebar/home badge numbers.
create or replace function public.community_summary() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ready', public.connect_ready(me.uid),
    'notifications', (select count(*)::int from public.community_notifications n where n.user_id = me.uid and n.read_at is null
                        and public.circle_can_read(n.circle_id, me.uid) and (n.actor_id is null or not public.connect_blocked(n.actor_id, me.uid))),
    'unread', (select coalesce(sum(c.unread), 0)::int from public.list_circles() c where c.is_member))
  from (select (select auth.uid()) as uid) me where me.uid is not null
$$;
revoke all on function public.community_summary() from public, anon;
grant execute on function public.community_summary() to authenticated;

-- ── Company OS: channel management (Founder + site admins) ──────────────────────────────────────────────────────────
create or replace function public.os_circle_channels() returns table (id uuid, circle_id text, circle_name text, slug text, name text, topic text, sort int, status text, posts int, chats int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.community_moderator() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return query select ch.id, ch.circle_id, c.name, ch.slug, ch.name, ch.topic, ch.sort, ch.status,
    (select count(*)::int from public.circle_posts p where p.channel_id = ch.id and p.removed_at is null),
    (select count(*)::int from public.circle_chat_messages m where m.channel_id = ch.id and m.removed_at is null)
    from public.circle_channels ch join public.circles c on c.id = ch.circle_id order by c.sort, ch.sort, ch.name;
end $$;
revoke all on function public.os_circle_channels() from public, anon;
grant execute on function public.os_circle_channels() to authenticated;

-- Creates (p_id null) or updates a channel. The general channel can't be archived or renamed away from 'general'.
create or replace function public.os_save_circle_channel(p_id uuid, p_circle text, p_name text, p_topic text, p_sort int, p_status text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; s text := trim(both '-' from regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9]+', '-', 'g'));
begin
  if not public.community_moderator() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_name, ''))) < 2 or char_length(s) < 2 then raise exception 'name_required' using errcode = '22023'; end if;
  if coalesce(p_status, 'active') not in ('active', 'archived') then raise exception 'bad_status' using errcode = '22023'; end if;
  if p_id is null then
    if not exists (select 1 from public.circles where id = p_circle) then raise exception 'circle_not_found' using errcode = 'P0001'; end if;
    insert into public.circle_channels (circle_id, slug, name, topic, sort, status)
    values (p_circle, left(s, 40), left(btrim(p_name), 40), public.connect_clean(p_topic, 200), coalesce(p_sort, 10), coalesce(p_status, 'active'))
    returning id into v;
  else
    update public.circle_channels set name = left(btrim(p_name), 40), topic = public.connect_clean(p_topic, 200), sort = coalesce(p_sort, sort),
           status = case when slug = 'general' then 'active' else coalesce(p_status, status) end
     where id = p_id returning id into v;
    if v is null then raise exception 'channel_not_found' using errcode = 'P0001'; end if;
  end if;
  return v;
end $$;
revoke all on function public.os_save_circle_channel(uuid, text, text, text, int, text) from public, anon;
grant execute on function public.os_save_circle_channel(uuid, text, text, text, int, text) to authenticated;
