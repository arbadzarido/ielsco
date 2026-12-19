-- Community Ecosystem, Phase 3 (PRJ-0042, 19 Dec 2026): the community as the layer that connects programmes and
-- opportunities. Additive; nothing is copied between systems: programme spaces read the programmes' own enrolment
-- records, and opportunity discussions/alerts point at the canonical opportunities row.
--
--  * Programme Circles (GIF delegates, Step Up participants, Elcourse learners): membership comes from the programme's
--    own records (confirmed GIF seat, paid/completed Step Up registration, active Elcourse membership), checked live
--    in circle_member(), so a refund, withdrawal or expiry removes access at once. Created OFF (archived); only the
--    Founder switches each one on in Company OS (decision D8).
--  * Opportunity discussions: posts that link an opportunity are listed on that opportunity's page.
--  * Opportunity alerts: members opt in per category (off by default); one grouped notification per channel, never
--    one per member per post, and never for an opportunity whose deadline has passed.

-- ── Programme Circles ────────────────────────────────────────────────────────────────────────────────────────────
alter table public.circles add column if not exists programme text check (programme in ('gif', 'stepup', 'elcourse'));

-- Whether a member belongs to a programme right now, from the programme's own records. plpgsql so a missing programme
-- schema (local stacks) just answers false.
create or replace function public.programme_eligible(p_programme text, p_user uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_user is null then return false; end if;
  if p_programme = 'gif' then
    if to_regclass('gif.participants') is null then return false; end if;
    return exists (select 1 from gif.participants p join gif.accounts a on a.id = p.account_id
                    where a.ielsco_user_id = p_user and p.seat_status = 'confirmed' and p.withdrawn_at is null);
  elsif p_programme = 'stepup' then
    if to_regclass('public.stepup_registrations') is null then return false; end if;
    return exists (select 1 from public.stepup_registrations r where r.user_id = p_user and r.status in ('paid', 'completed'));
  elsif p_programme = 'elcourse' then
    if to_regclass('public.course_memberships') is null then return false; end if;
    return exists (select 1 from public.course_memberships m where m.student_id = p_user and m.status = 'active'
                      and m.period_start <= now() and m.period_end > now());
  end if;
  return false;
end $$;
revoke all on function public.programme_eligible(text, uuid) from public, anon, authenticated;

create or replace function public.programme_member_count(p_programme text) returns int
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_programme = 'gif' and to_regclass('gif.participants') is not null then
    return (select count(distinct a.ielsco_user_id)::int from gif.participants p join gif.accounts a on a.id = p.account_id
             where a.ielsco_user_id is not null and p.seat_status = 'confirmed' and p.withdrawn_at is null);
  elsif p_programme = 'stepup' and to_regclass('public.stepup_registrations') is not null then
    return (select count(distinct r.user_id)::int from public.stepup_registrations r where r.status in ('paid', 'completed'));
  elsif p_programme = 'elcourse' and to_regclass('public.course_memberships') is not null then
    return (select count(distinct m.student_id)::int from public.course_memberships m
             where m.status = 'active' and m.period_start <= now() and m.period_end > now());
  end if;
  return 0;
end $$;
revoke all on function public.programme_member_count(text) from public, anon, authenticated;

-- One membership rule for every Circle: programme Circles follow the programme records (a stored membership row
-- never outlives a refund or expiry); other Circles keep their membership rows.
create or replace function public.circle_member(p_circle text, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user is not null and exists (
    select 1 from public.circles c where c.id = p_circle and
      case when c.programme is not null then public.programme_eligible(c.programme, p_user)
           else exists (select 1 from public.circle_members m where m.circle_id = c.id and m.user_id = p_user) end)
$$;
revoke all on function public.circle_member(text, uuid) from public, anon, authenticated;

-- Programme Circles are listed only to their members (and staff); they now say which programme they belong to.
drop function if exists public.list_circles();
create or replace function public.list_circles() returns table (
  id text, name text, tagline text, description text, color text, room_categories text[], members int, posts_7d int,
  last_post_at timestamptz, is_member boolean, visibility text, unread int, programme text
)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name, c.tagline, c.description, c.color, c.room_categories,
         case when c.programme is null then (select count(*)::int from public.circle_members m where m.circle_id = c.id)
              else public.programme_member_count(c.programme) end,
         (select count(*)::int from public.circle_posts p where p.circle_id = c.id and p.removed_at is null and p.created_at > now() - interval '7 days'),
         (select max(p.created_at) from public.circle_posts p where p.circle_id = c.id and p.removed_at is null),
         public.circle_member(c.id, (select auth.uid())), c.visibility,
         case when public.circle_member(c.id, (select auth.uid())) then
           (select coalesce(sum(x.unread), 0)::int from public.list_circle_channels(c.id) x) else 0 end,
         c.programme
    from public.circles c
   where (select auth.uid()) is not null and c.status = 'active'
     and (c.programme is null or public.circle_member(c.id, (select auth.uid())) or public.is_site_admin())
   order by c.programme nulls first, c.sort, c.name
$$;
revoke all on function public.list_circles() from public, anon;
grant execute on function public.list_circles() to authenticated;

-- The three programme Circles, created OFF. Re-running never switches one on or off.
insert into public.circles (id, name, tagline, description, color, sort, status, visibility, programme) values
  ('gif-delegates', 'GIF Delegates', 'For confirmed Global Impact Fellowship delegates.',
   'Pre-programme questions, introductions and networking for confirmed GIF delegates. Official programme information stays in your GIF workspace.',
   'teal', 20, 'archived', 'members', 'gif'),
  ('step-up', 'Step Up Participants', 'For Step Up participants and graduates.',
   'Career readiness, CV and interview practice, and internship experiences for Step Up participants and graduates.',
   'navy', 21, 'archived', 'members', 'stepup'),
  ('elcourse', 'Elcourse Learners', 'For learners with an active Elcourse membership.',
   'Study groups, class questions and learning wins for Elcourse learners. Class materials and tutor announcements stay in your classroom.',
   'violet', 22, 'archived', 'members', 'elcourse')
on conflict (id) do nothing;
insert into public.circle_channels (circle_id, slug, name, topic, sort) values
  ('gif-delegates', 'general', 'General', 'Introductions and questions for fellow delegates.', 0),
  ('gif-delegates', 'pre-departure', 'Pre-departure', 'Travel, packing, visas and preparation. Check official details in your GIF workspace.', 1),
  ('gif-delegates', 'alumni', 'Alumni', 'Stay in touch after the programme.', 2),
  ('step-up', 'general', 'General', 'Introductions and questions for Step Up participants.', 0),
  ('step-up', 'cv-interview', 'CV & Interviews', 'Share CV drafts and practise interview answers. Never post personal contact details.', 1),
  ('step-up', 'internships', 'Internship Stories', 'Applications, offers and life at work.', 2),
  ('elcourse', 'general', 'General', 'Introductions and questions for Elcourse learners.', 0),
  ('elcourse', 'study-groups', 'Study Groups', 'Find study partners and plan practice together.', 1),
  ('elcourse', 'wins', 'Learning Wins', 'Share progress and celebrate each other.', 2)
on conflict (circle_id, slug) do nothing;

-- Company OS: the programme Circles and the Founder's on/off switch.
create or replace function public.os_programme_circles() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.community_moderator() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return jsonb_build_object('can_switch', public.os_is_founder(), 'circles', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'programme', c.programme, 'status', c.status,
             'members', public.programme_member_count(c.programme),
             'posts', (select count(*) from public.circle_posts p where p.circle_id = c.id and p.removed_at is null)) order by c.sort)
      from public.circles c where c.programme is not null), '[]'::jsonb));
end $$;
revoke all on function public.os_programme_circles() from public, anon;
grant execute on function public.os_programme_circles() to authenticated;

create or replace function public.os_set_programme_circle(p_circle text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.os_is_founder() then raise exception 'founder_only' using errcode = '42501'; end if;
  update public.circles set status = case when p_on then 'active' else 'archived' end, updated_at = now()
   where id = p_circle and programme is not null;
  if not found then raise exception 'circle_not_found' using errcode = 'P0001'; end if;
  return public.os_programme_circles();
end $$;
revoke all on function public.os_set_programme_circle(text, boolean) from public, anon;
grant execute on function public.os_set_programme_circle(text, boolean) to authenticated;

-- Links: programme dashboards are valid targets too.
create or replace function public.community_link_ok(p text) returns boolean
language sql immutable set search_path = '' as $$
  select p is null or p ~ '^/(opportunities|dashboard/discover/opportunities|dashboard/opportunities|events|step-up|dashboard/step-up|gif|dashboard/gif|ielscourse|dashboard/courses|programs|dashboard/programs|dashboard/events|dashboard/circle|stories)(/[A-Za-z0-9_\-]+)*/?$'
$$;
revoke all on function public.community_link_ok(text) from public, anon, authenticated;

-- ── Opportunity discussions ──────────────────────────────────────────────────────────────────────────────────────
-- Discussions linking one IELSco page (e.g. /opportunities/<slug>), limited to Circles the viewer can read.
create or replace function public.community_link_discussions(p_path text, p_limit int default 3) returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select (select auth.uid()) uid),
  hits as (
    select p.id, p.circle_id, p.channel_id, p.author_id, p.body, p.created_at,
           (select count(*)::int from public.circle_posts r where r.parent_id = p.id and r.removed_at is null) replies
      from public.circle_posts p, me
     where me.uid is not null and p.parent_id is null and p.removed_at is null
       and rtrim(p.link_path, '/') = rtrim(p_path, '/')
       and public.circle_can_read(p.circle_id, me.uid)
       and not public.connect_blocked(p.author_id, me.uid))
  select jsonb_build_object('count', (select count(*) from hits), 'posts', coalesce((
    select jsonb_agg(x order by x->>'created_at' desc) from (
      select jsonb_build_object('id', h.id, 'snippet', left(h.body, 160), 'created_at', h.created_at, 'replies', h.replies,
               'author', public.community_author(h.author_id), 'circle', h.circle_id,
               'channel', (select ch.name from public.circle_channels ch where ch.id = h.channel_id)) x
        from hits h order by h.created_at desc limit least(greatest(coalesce(p_limit, 3), 1), 10)) s), '[]'::jsonb))
  where public.community_link_ok(p_path) and p_path is not null
$$;
revoke all on function public.community_link_discussions(text, int) from public, anon;
grant execute on function public.community_link_discussions(text, int) to authenticated;

-- ── Opportunity alerts (opt-in per category) ─────────────────────────────────────────────────────────────────────
alter table public.community_prefs add column if not exists opportunity_alerts text[] not null default '{}'
  check (opportunity_alerts <@ array['scholarship', 'fellowship', 'exchange', 'competition', 'conference', 'internship', 'volunteering', 'program']);

alter table public.community_notifications drop constraint if exists community_notifications_reason_check;
alter table public.community_notifications add constraint community_notifications_reason_check check (reason in ('mention', 'reply', 'thread', 'opportunity'));
alter table public.community_notifications add column if not exists opportunity_id uuid references public.opportunities(id) on delete cascade;

-- Each opportunity alerts once, even if it is unpublished and published again.
create table if not exists public.community_opportunity_alerts (
  opportunity_id uuid primary key references public.opportunities(id) on delete cascade,
  recipients int not null default 0,
  sent_at timestamptz not null default now()
);
alter table public.community_opportunity_alerts enable row level security;
revoke all on public.community_opportunity_alerts from anon, authenticated;

create or replace function public.community_opportunity_channel(p_category text) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select ch.id from public.circle_channels ch where ch.circle_id = 'opportunities' and ch.status = 'active' and ch.slug =
       case when p_category in ('internship', 'volunteering') then 'internships-jobs'
            when p_category in ('competition', 'conference') then 'competitions-events'
            else 'scholarships-fellowships' end),
    (select ch.id from public.circle_channels ch where ch.circle_id = 'opportunities' and ch.slug = 'general'))
$$;
revoke all on function public.community_opportunity_channel(text) from public, anon, authenticated;

create or replace function public.community_opportunity_published() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ch uuid; n int;
begin
  if new.status <> 'published' or (tg_op = 'UPDATE' and old.status = 'published') then return null; end if;
  if new.deadline is not null and new.deadline < current_date then return null; end if;
  if exists (select 1 from public.community_opportunity_alerts a where a.opportunity_id = new.id) then return null; end if;
  if not exists (select 1 from public.circles c where c.id = 'opportunities' and c.status = 'active') then return null; end if;
  ch := public.community_opportunity_channel(new.category);
  begin
    insert into public.community_notifications (user_id, reason, circle_id, channel_id, opportunity_id)
    select p.user_id, 'opportunity', 'opportunities', ch, new.id
      from public.community_prefs p
     where new.category = any(p.opportunity_alerts)
    on conflict (user_id, reason, (coalesce(post_id, channel_id))) where read_at is null
    do update set count = public.community_notifications.count + 1, opportunity_id = excluded.opportunity_id, created_at = now();
    get diagnostics n = row_count;
    insert into public.community_opportunity_alerts (opportunity_id, recipients) values (new.id, n) on conflict do nothing;
  exception when others then raise warning 'community opportunity alert: %', sqlerrm;  -- never block publishing
  end;
  return null;
end $$;
drop trigger if exists community_opportunity_published on public.opportunities;
create trigger community_opportunity_published after insert or update of status on public.opportunities
  for each row execute function public.community_opportunity_published();
-- Opportunities already published before this migration never alert.
insert into public.community_opportunity_alerts (opportunity_id, recipients)
select o.id, 0 from public.opportunities o where o.status = 'published' on conflict do nothing;

create or replace function public.community_get_prefs() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('notify_mentions', coalesce(p.notify_mentions, true), 'notify_replies', coalesce(p.notify_replies, true),
                            'notify_following', coalesce(p.notify_following, true), 'opportunity_alerts', coalesce(to_jsonb(p.opportunity_alerts), '[]'::jsonb))
    from (select (select auth.uid()) uid) me left join public.community_prefs p on p.user_id = me.uid
   where me.uid is not null
$$;
revoke all on function public.community_get_prefs() from public, anon;
grant execute on function public.community_get_prefs() to authenticated;

create or replace function public.community_set_opportunity_alerts(p_categories text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); cats text[];
begin
  if uid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  select coalesce(array_agg(distinct c), '{}') into cats from unnest(coalesce(p_categories, '{}')) c;
  if not cats <@ array['scholarship', 'fellowship', 'exchange', 'competition', 'conference', 'internship', 'volunteering', 'program'] then
    raise exception 'bad_category' using errcode = 'P0001';
  end if;
  insert into public.community_prefs (user_id, opportunity_alerts, updated_at) values (uid, cats, now())
  on conflict (user_id) do update set opportunity_alerts = excluded.opportunity_alerts, updated_at = now();
  return public.community_get_prefs();
end $$;
revoke all on function public.community_set_opportunity_alerts(text[]) from public, anon;
grant execute on function public.community_set_opportunity_alerts(text[]) to authenticated;

-- Notifications now carry the opportunity they point to (published ones only).
drop function if exists public.community_notifications_list(int);
create or replace function public.community_notifications_list(p_limit int default 30)
returns table (id uuid, reason text, count int, created_at timestamptz, read_at timestamptz, actor jsonb, circle jsonb, channel jsonb,
  post_id uuid, chat_id uuid, snippet text, opportunity jsonb)
language sql stable security definer set search_path = '' as $$
  select n.id, n.reason, n.count, n.created_at, n.read_at, case when n.actor_id is null then null else public.community_author(n.actor_id) end,
         jsonb_build_object('id', c.id, 'name', c.name), case when ch.id is null then null else jsonb_build_object('id', ch.id, 'name', ch.name) end,
         n.post_id, n.chat_id, left(coalesce(cm.body, p.body), 140),
         case when o.id is null then null else jsonb_build_object('slug', o.slug, 'title', o.title, 'organizer', o.organizer, 'deadline', o.deadline) end
    from public.community_notifications n
    join public.circles c on c.id = n.circle_id
    left join public.circle_channels ch on ch.id = n.channel_id
    left join public.circle_posts p on p.id = n.post_id and p.removed_at is null
    left join public.circle_chat_messages cm on cm.id = n.chat_id and cm.removed_at is null
    left join public.opportunities o on o.id = n.opportunity_id and o.status = 'published'
   where n.user_id = (select auth.uid()) and public.circle_can_read(n.circle_id, n.user_id)
     and (n.actor_id is null or not public.connect_blocked(n.actor_id, n.user_id))
     and (n.reason <> 'opportunity' or o.id is not null)
   order by n.read_at is null desc, n.created_at desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100)
$$;
revoke all on function public.community_notifications_list(int) from public, anon;
grant execute on function public.community_notifications_list(int) to authenticated;

-- Unread count matches the list: alerts for opportunities that are no longer published don't count.
create or replace function public.community_summary() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ready', public.connect_ready(me.uid),
    'notifications', (select count(*)::int from public.community_notifications n where n.user_id = me.uid and n.read_at is null
                        and public.circle_can_read(n.circle_id, me.uid) and (n.actor_id is null or not public.connect_blocked(n.actor_id, me.uid))
                        and (n.reason <> 'opportunity' or exists (select 1 from public.opportunities o where o.id = n.opportunity_id and o.status = 'published'))),
    'unread', (select coalesce(sum(c.unread), 0)::int from public.list_circles() c where c.is_member),
    'sound', (select p.sound from public.community_identity_prefs p where p.user_id = me.uid))
  from (select (select auth.uid()) as uid) me where me.uid is not null
$$;
revoke all on function public.community_summary() from public, anon;
grant execute on function public.community_summary() to authenticated;
