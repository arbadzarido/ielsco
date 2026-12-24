-- Elco AI community features on the IELS Circle Discord (Daily Roast, opportunity drops, weekly practice shout-out,
-- /duel). Server-only like discord_links: RLS on, no grants; only the bot's routes (service role) use them.
-- Additive and idempotent.

-- What the bot posted on its own (one roast prompt a day, each opportunity once, one shout-out a week).
create table if not exists public.discord_posts (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('roast', 'opportunity', 'shoutout')),
  ref text not null check (char_length(ref) <= 120),
  content text check (char_length(content) <= 2000),
  channel_id text,
  message_id text,
  created_at timestamptz not null default now(),
  unique (kind, ref)
);
create index if not exists discord_posts_kind_idx on public.discord_posts (kind, created_at desc);
alter table public.discord_posts enable row level security;
revoke all on public.discord_posts from anon, authenticated;

-- /duel: two members answer the same prompt, Elco judges.
create table if not exists public.discord_duels (
  id uuid primary key default gen_random_uuid(),
  channel_id text not null,
  prompt text not null check (char_length(prompt) <= 500),
  challenger_id text not null,
  challenger_name text check (char_length(challenger_name) <= 64),
  challenger_answer text check (char_length(challenger_answer) <= 600),
  opponent_id text not null,
  opponent_name text check (char_length(opponent_name) <= 64),
  opponent_answer text check (char_length(opponent_answer) <= 600),
  verdict text check (char_length(verdict) <= 2000),
  status text not null default 'open' check (status in ('open', 'judged', 'expired')),
  created_at timestamptz not null default now(),
  judged_at timestamptz
);
alter table public.discord_duels enable row level security;
revoke all on public.discord_duels from anon, authenticated;

-- Members can opt out of the weekly practice shout-out (Elco Streak).
alter table public.discord_links add column if not exists shoutout_opt_out boolean not null default false;
