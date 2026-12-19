-- Connect: the Letter Intro message becomes optional (Phase 3, Company OS PRJ-0042).
-- A member can send a connection request with just a tap; a written note (up to 1,000 characters) is still
-- encouraged in the UI but no longer required. Every other safeguard is unchanged: passport required, blocks,
-- discoverability, one pending request per pair, 2-decline limit, 30-day cooldown, 10/day and 20 pending caps.
-- Additive and safe: existing rows all satisfy the new, looser check.
alter table public.connect_requests alter column message drop not null;
do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.connect_requests'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%message%'
  loop execute format('alter table public.connect_requests drop constraint %I', c); end loop;
end $$;
alter table public.connect_requests add constraint connect_requests_message_check
  check (message is null or char_length(message) between 1 and 1000);

create or replace function public.send_connect_request(p_recipient uuid, p_message text, p_reason text, p_common text, p_topic text)
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); msg text := public.connect_clean(p_message, 1000); declines int; last_decline timestamptz;
begin
  if uid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if not public.connect_ready(uid) then raise exception 'passport_required' using errcode = 'P0001'; end if;
  if p_recipient is null or p_recipient = uid then raise exception 'not_available' using errcode = 'P0001'; end if;
  -- The message is optional: an empty or whitespace-only note is stored as null.
  -- One sender/recipient pair at a time, whichever direction.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(least(uid, p_recipient)::text || greatest(uid, p_recipient)::text));
  if public.connect_blocked(uid, p_recipient)
     or not exists (select 1 from public.member_profiles where user_id = p_recipient and connect_discoverable)
     or not public.connect_ready(p_recipient) then
    raise exception 'not_available' using errcode = 'P0001';
  end if;
  if public.connect_connected(uid, p_recipient) then raise exception 'already_connected' using errcode = 'P0001'; end if;
  if exists (select 1 from public.connect_requests where sender_id = uid and recipient_id = p_recipient and status = 'pending') then
    raise exception 'already_pending' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.connect_requests where sender_id = p_recipient and recipient_id = uid and status = 'pending') then
    raise exception 'they_asked_you' using errcode = 'P0001';
  end if;
  select count(*), max(responded_at) into declines, last_decline
    from public.connect_requests where sender_id = uid and recipient_id = p_recipient and status = 'declined';
  if declines >= 2 then raise exception 'not_available' using errcode = 'P0001'; end if;
  if last_decline > now() - interval '30 days' then raise exception 'cooldown' using errcode = 'P0001'; end if;
  if (select count(*) from public.connect_requests where sender_id = uid and created_at > now() - interval '24 hours') >= 10
     or (select count(*) from public.connect_requests where sender_id = uid and status = 'pending') >= 20 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into public.connect_requests (sender_id, recipient_id, message, reason, common, topic)
  values (uid, p_recipient, msg, public.connect_clean(p_reason, 200), public.connect_clean(p_common, 200), public.connect_clean(p_topic, 200));
  return 'sent';
end $$;
