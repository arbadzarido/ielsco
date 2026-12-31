-- Step Up Guarantee Track: a fourth package at a fixed price (no early-bird discount, so the refundable
-- guarantee fee is always the same). Inserted INACTIVE: row-level security hides it from visitors and members
-- until a Founder activates it. Activation is the publish step:
--   update public.stepup_packages set active = true where code = 'guarantee';
-- Terms: /step-up/guarantee-terms.

alter table public.stepup_packages drop constraint if exists stepup_packages_code_check;
alter table public.stepup_packages add constraint stepup_packages_code_check check (code in ('starter', 'professional', 'elite', 'guarantee'));

insert into public.stepup_packages (code, name, tagline, price_idr, benefits, elco_pro_months, sort, active) values
  ('guarantee', 'Guarantee Track', 'Top performers get a paid remote internship', 1500000,
   '["Everything in Elite","Ranked selection for 35 guaranteed internship placements","Paid remote internship, SGD 600 to 900 a month","Guarantee fee of Rp1,075,000 refunded if you are not placed (see the guarantee terms)","3 months of Elco Pro"]'::jsonb,
   3, 4, false)
on conflict (code) do nothing;

alter table public.stepup_sessions alter column packages set default '{starter,professional,elite,guarantee}';
alter table public.stepup_assignments alter column packages set default '{starter,professional,elite,guarantee}';
update public.stepup_sessions set packages = array_append(packages, 'guarantee') where 'elite' = any (packages) and not ('guarantee' = any (packages));
update public.stepup_assignments set packages = array_append(packages, 'guarantee') where 'elite' = any (packages) and not ('guarantee' = any (packages));

create or replace function public.stepup_save_registration(p_cohort uuid, p_step integer, p_answers jsonb) returns public.stepup_registrations
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); r public.stepup_registrations; c public.stepup_cohorts; a jsonb;
  arr text[]; s public.stepup_settings;
begin
  if uid is null then raise exception 'sign_in_required' using errcode = '42501'; end if;
  select * into s from public.stepup_settings where id;
  select * into c from public.stepup_cohorts where id = p_cohort;
  if c.id is null then raise exception 'unknown_cohort' using errcode = 'P0001'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or octet_length(p_answers::text) > 30000 then raise exception 'invalid_answers' using errcode = '22023'; end if;
  if p_step is null or p_step not between 1 and 7 then raise exception 'invalid_step' using errcode = '22023'; end if;
  select * into r from public.stepup_registrations where user_id = uid and cohort_id = p_cohort for update;
  if r.id is null then
    if not s.registration_open and not public.stepup_staff('view') then raise exception 'registration_closed' using errcode = 'P0001'; end if;
    if c.status not in ('open', 'draft') then raise exception 'cohort_closed' using errcode = 'P0001'; end if;
    insert into public.stepup_registrations (user_id, cohort_id, email) values (uid, p_cohort, (select lower(email) from auth.users where id = uid)) returning * into r;
  end if;
  if r.status not in ('draft', 'submitted') then raise exception 'locked' using errcode = 'P0001'; end if;
  a := r.answers || p_answers;
  update public.stepup_registrations set answers = a, current_step = greatest(current_step, p_step),
    full_name = nullif(left(trim(coalesce(a ->> 'full_name', '')), 120), ''),
    whatsapp = nullif(left(regexp_replace(coalesce(a ->> 'whatsapp', ''), '[^0-9+]', '', 'g'), 20), ''),
    country = nullif(left(coalesce(a ->> 'country', ''), 60), ''), city = nullif(left(coalesce(a ->> 'city', ''), 80), ''),
    timezone = nullif(left(coalesce(a ->> 'timezone', ''), 60), ''), education_status = nullif(left(coalesce(a ->> 'education_status', ''), 60), ''),
    institution = nullif(left(coalesce(a ->> 'institution', ''), 160), ''), english_level = nullif(left(coalesce(a ->> 'english_level', ''), 40), ''),
    industries = coalesce((select array_agg(left(x, 60)) from jsonb_array_elements_text(case when jsonb_typeof(a -> 'industries') = 'array' then a -> 'industries' else '[]' end) x), '{}'),
    roles = coalesce((select array_agg(left(x, 80)) from jsonb_array_elements_text(case when jsonb_typeof(a -> 'roles') = 'array' then a -> 'roles' else '[]' end) x), '{}'),
    countries = coalesce((select array_agg(left(x, 60)) from jsonb_array_elements_text(case when jsonb_typeof(a -> 'countries') = 'array' then a -> 'countries' else '[]' end) x), '{}'),
    work_mode = nullif(left(coalesce(a ->> 'work_mode', ''), 20), ''),
    package_code = case when a ->> 'package' in ('starter', 'professional', 'elite', 'guarantee') then a ->> 'package' else package_code end
  where id = r.id returning * into r;
  return r;
end $$;

create or replace function public.stepup_submit_registration(p_id uuid, p_package text, p_terms boolean, p_data boolean, p_comms boolean, p_matching boolean, p_marketing boolean)
returns public.stepup_registrations
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); r public.stepup_registrations; missing text;
begin
  select * into r from public.stepup_registrations where id = p_id and user_id = uid for update;
  if r.id is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  if r.status not in ('draft', 'submitted') then raise exception 'locked' using errcode = 'P0001'; end if;
  if p_package not in ('starter', 'professional', 'elite', 'guarantee') or not exists (select 1 from public.stepup_packages where code = p_package and active) then
    raise exception 'invalid: package' using errcode = '22023';
  end if;
  if not coalesce(p_terms, false) or not coalesce(p_data, false) or not coalesce(p_comms, false) then raise exception 'consent_required' using errcode = '22023'; end if;
  missing := case
    when r.full_name is null then 'full_name' when r.whatsapp is null or r.whatsapp !~ '^\+?[0-9]{8,16}$' then 'whatsapp'
    when r.country is null then 'country' when r.education_status is null then 'education_status'
    when r.english_level is null then 'english_level' when coalesce(array_length(r.industries, 1), 0) = 0 then 'industries'
    when r.work_mode is null then 'work_mode' else null end;
  if missing is not null then raise exception 'invalid: %', missing using errcode = '22023'; end if;
  update public.stepup_registrations set package_code = p_package, status = 'submitted', current_step = 7, submitted_at = coalesce(submitted_at, now()),
    terms_accepted_at = now(), data_consent_at = now(), comms_consent_at = now(),
    matching_consent_at = case when coalesce(p_matching, false) then now() else null end, marketing_opt_in = coalesce(p_marketing, false)
  where id = r.id returning * into r;
  return r;
end $$;

create or replace function public.stepup_create_order(p_user uuid, p_registration uuid, p_order_id text, p_environment text, p_ttl_min integer)
returns public.stepup_orders
language plpgsql security definer set search_path = '' as $$
declare r public.stepup_registrations; c public.stepup_cohorts; p public.stepup_packages; s public.stepup_settings; o public.stepup_orders;
  eb boolean; amt integer;
begin
  perform pg_advisory_xact_lock(hashtext('stepup-order:' || p_registration::text));
  select * into s from public.stepup_settings where id;
  select * into r from public.stepup_registrations where id = p_registration and user_id = p_user for update;
  if r.id is null then raise exception 'not_found'; end if;
  if r.status in ('paid', 'completed') then raise exception 'already_paid'; end if;
  if r.status <> 'submitted' or r.package_code is null then raise exception 'not_submitted'; end if;
  select * into c from public.stepup_cohorts where id = r.cohort_id for update;
  if not s.checkout_open then raise exception 'checkout_closed'; end if;
  if c.status <> 'open' or (c.registration_closes_at is not null and now() > c.registration_closes_at)
     or (c.registration_opens_at is not null and now() < c.registration_opens_at) then raise exception 'cohort_not_open'; end if;
  select * into p from public.stepup_packages where code = r.package_code and active;
  if p.code is null then raise exception 'package_unavailable'; end if;
  -- A live order for the same package continues ("Continue payment").
  select * into o from public.stepup_orders where registration_id = r.id and status in ('created', 'pending') and expires_at > now() and package_code = p.code
    order by created_at desc limit 1;
  if o.id is not null then return o; end if;
  update public.stepup_orders set status = 'cancelled', updated_at = now() where registration_id = r.id and status in ('created', 'pending') and package_code <> p.code
    and midtrans_transaction_id is null;
  if public.stepup_seats_taken(c.id, null, r.id) >= c.capacity then raise exception 'cohort_full'; end if;
  if p.code = 'elite' and public.stepup_seats_taken(c.id, 'elite', r.id) >= c.elite_cap then raise exception 'elite_full'; end if;
  eb := p.code <> 'guarantee' and c.early_bird_ends_at is not null and now() <= c.early_bird_ends_at and c.early_bird_percent > 0;
  amt := case when eb then (round(p.price_idr * (100 - c.early_bird_percent) / 100.0 / 1000) * 1000)::integer else p.price_idr end;
  insert into public.stepup_orders (order_id, registration_id, user_id, package_code, item_name, list_price_idr, amount_idr, early_bird, environment, invoice_no, expires_at)
  values (p_order_id, r.id, p_user, p.code, 'Step Up ' || p.name || ' · ' || c.name, p.price_idr, amt, eb, p_environment,
    'SUI-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.stepup_invoice_seq')::text, 5, '0'), now() + make_interval(mins => p_ttl_min))
  returning * into o;
  return o;
end $$;
