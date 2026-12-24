-- IELS Circle Discord integration (OD-0032 / COM-DEC-D6, docs/community/COMMUNITY-ECOSYSTEM-AND-DISCORD.md §8).
--
-- * discord_links: one Discord account per IELSco member, linked through Discord OAuth (identify scope only).
-- * discord_sync_log: append-only record of every Discord role the Elco AI bot added or removed, and why.
--
-- Both tables are server-only: RLS on and no grants, so only the service role (the bot's API routes and the nightly
-- cron) can read or write them. Paid membership never maps to a Discord role; only community roles granted by people
-- in member_community_roles do, through the allow-list in src/lib/discord/roles.ts.
-- Additive and idempotent.

create table if not exists public.discord_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  discord_user_id text not null unique check (discord_user_id ~ '^[0-9]{5,25}$'),
  discord_username text check (char_length(discord_username) <= 64),
  linked_at timestamptz not null default now(),
  last_synced_at timestamptz,
  last_sync_status text check (char_length(last_sync_status) <= 200)
);
alter table public.discord_links enable row level security;
revoke all on public.discord_links from anon, authenticated;

create table if not exists public.discord_sync_log (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  discord_user_id text not null,
  action text not null check (action in ('add', 'remove', 'role_created', 'not_in_server', 'error', 'linked', 'unlinked')),
  role_name text check (char_length(role_name) <= 100),
  reason text check (char_length(reason) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists discord_sync_log_user_idx on public.discord_sync_log (user_id, created_at desc);
alter table public.discord_sync_log enable row level security;
revoke all on public.discord_sync_log from anon, authenticated;
