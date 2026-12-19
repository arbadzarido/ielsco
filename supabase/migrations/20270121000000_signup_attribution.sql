-- First-touch sign-up attribution (founder decision F-5, OD-0041, 20 Dec 2026).
-- Records which campaign link first brought a new member: utm_source / utm_medium / utm_campaign, a partner,
-- ambassador or referral code, and the landing path. Campaign labels only; no new personal data.
-- Email sign-up passes it as user metadata (signup_attribution); Google sign-up sets it once from /auth/callback.
-- Set once, then fixed: the trigger ignores later changes, so a member can't be relabelled after the first touch.
-- Additive: nullable columns and one trigger; existing rows keep NULL (source unknown).
-- Rollback: drop trigger users_signup_attribution on public.users; drop function public.users_signup_attribution();
--           drop function public.clean_campaign_label(text, int);
--           alter table public.users drop column signup_utm_source, drop column signup_utm_medium,
--             drop column signup_utm_campaign, drop column signup_ref, drop column signup_landing_path,
--             drop column signup_attributed_at;

alter table public.users add column if not exists signup_utm_source text;
alter table public.users add column if not exists signup_utm_medium text;
alter table public.users add column if not exists signup_utm_campaign text;
alter table public.users add column if not exists signup_ref text;
alter table public.users add column if not exists signup_landing_path text;
alter table public.users add column if not exists signup_attributed_at timestamptz;

-- Same rule as src/lib/attribution.ts: lower-case campaign labels, a short safe character set, capped length.
create or replace function public.clean_campaign_label(v text, max_len int default 100) returns text
language sql immutable set search_path = '' as $$
  select nullif(left(regexp_replace(lower(coalesce(v, '')), '[^a-z0-9._:/+~-]', '', 'g'), max_len), '')
$$;

create or replace function public.users_signup_attribution() returns trigger
language plpgsql security definer set search_path = '' as $$
declare meta jsonb;
begin
  if tg_op = 'UPDATE' and old.signup_attributed_at is not null then
    -- Already attributed: first touch wins.
    new.signup_utm_source := old.signup_utm_source;
    new.signup_utm_medium := old.signup_utm_medium;
    new.signup_utm_campaign := old.signup_utm_campaign;
    new.signup_ref := old.signup_ref;
    new.signup_landing_path := old.signup_landing_path;
    new.signup_attributed_at := old.signup_attributed_at;
    return new;
  end if;

  if tg_op = 'INSERT' then
    select u.raw_user_meta_data -> 'signup_attribution' into meta from auth.users u where u.id = new.id;
    if meta is not null and jsonb_typeof(meta) = 'object' then
      new.signup_utm_source := coalesce(new.signup_utm_source, meta ->> 'utm_source');
      new.signup_utm_medium := coalesce(new.signup_utm_medium, meta ->> 'utm_medium');
      new.signup_utm_campaign := coalesce(new.signup_utm_campaign, meta ->> 'utm_campaign');
      new.signup_ref := coalesce(new.signup_ref, meta ->> 'ref');
      new.signup_landing_path := coalesce(new.signup_landing_path, meta ->> 'landing_path');
    end if;
  end if;

  new.signup_utm_source := public.clean_campaign_label(new.signup_utm_source);
  new.signup_utm_medium := public.clean_campaign_label(new.signup_utm_medium);
  new.signup_utm_campaign := public.clean_campaign_label(new.signup_utm_campaign);
  new.signup_ref := public.clean_campaign_label(new.signup_ref, 64);
  new.signup_landing_path := public.clean_campaign_label(new.signup_landing_path, 200);

  if coalesce(new.signup_utm_source, new.signup_utm_medium, new.signup_utm_campaign, new.signup_ref) is not null then
    new.signup_attributed_at := now();
  else
    new.signup_landing_path := null;
    new.signup_attributed_at := null;
  end if;
  return new;
end $$;

drop trigger if exists users_signup_attribution on public.users;
create trigger users_signup_attribution before insert or update on public.users
  for each row execute function public.users_signup_attribution();

create index if not exists users_signup_campaign_idx on public.users (signup_utm_campaign) where signup_utm_campaign is not null;
create index if not exists users_signup_ref_idx on public.users (signup_ref) where signup_ref is not null;

comment on column public.users.signup_utm_source is 'First-touch utm_source at sign-up (F-5). NULL = unknown (before 2027-01 or plain visit).';
comment on column public.users.signup_ref is 'Partner, ambassador or referral code from ?ref= / ?partner= / ?code= on the first campaign visit (F-5).';
comment on column public.users.signup_attributed_at is 'When the first-touch attribution was recorded; once set, the signup_* columns no longer change.';
