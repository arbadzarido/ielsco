-- IA redesign (19 Dec 2026, PRJ-0042): one-click member previews and clearer Circle names. Additive.
--
-- member_preview(): what a signed-in member sees when they click another member's name or avatar anywhere (posts,
-- replies, chat, mentions, member lists). It never shows more than the member already allows:
--   * Everyone with an Elco-Pass (connect_ready) has a basic community card: name, avatar, the community roles and
--     badges they chose to show (community_identity), and how long they have been a member.
--   * The full Passport card (bio, languages, interests, goals: only the fields they made public) is added only when
--     they opted in to being discoverable, or the two are connected (the same rule as connect_person).
--   * Blocked pairs and members without an Elco-Pass get nothing.

create or replace function public.member_preview(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  me boolean;
  full_card boolean;
  mp public.member_profiles%rowtype;
  rel text;
begin
  if uid is null or p_user is null then return null; end if;
  me := p_user = uid;
  if not me and (public.connect_blocked(p_user, uid) or not public.connect_ready(p_user)) then return null; end if;
  select * into mp from public.member_profiles where user_id = p_user;
  if not found then return null; end if;
  full_card := me or public.connect_connected(p_user, uid) or mp.connect_discoverable;
  if not me then
    rel := case when public.connect_connected(p_user, uid) then 'connected'
                when exists (select 1 from public.connect_requests r where r.status = 'pending' and r.sender_id = uid and r.recipient_id = p_user) then 'request_sent'
                when exists (select 1 from public.connect_requests r where r.status = 'pending' and r.recipient_id = uid and r.sender_id = p_user) then 'request_received' end;
  end if;
  return jsonb_build_object(
    'id', p_user, 'me', me, 'display_name', mp.display_name, 'avatar_url', mp.avatar_url,
    'member_since', date_trunc('month', mp.created_at),
    'identity', public.community_identity(p_user),
    'posts', (select count(*)::int from public.circle_posts p where p.author_id = p_user and p.parent_id is null and p.removed_at is null
               and public.circle_can_read(p.circle_id, uid)),
    'full', full_card,
    'relation', rel,
    'card', case when full_card then public.connect_card(p_user, uid) end);
end $$;
revoke all on function public.member_preview(uuid) from public, anon;
grant execute on function public.member_preview(uuid) to authenticated;

-- Clearer Circle names. Opportunity listings live in Opportunities; this Circle is where members talk about applying,
-- so its name no longer repeats "Opportunities". Only renamed while staff haven't changed the original names.
update public.circles set name = 'Applications & Advice',
  tagline = 'Talk through applications: scholarships, internships, fellowships and competitions.',
  updated_at = now()
 where id = 'opportunities' and name = 'Opportunities & Global Programs';
update public.circles set name = 'Global Growth', updated_at = now() where id = 'global-growth' and name = 'Global Growth Circle';
