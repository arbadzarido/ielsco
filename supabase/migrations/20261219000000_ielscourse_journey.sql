-- IELScourse learner journey (30 Nov 2026): one monthly structure for all three packages, CEFR levels, registration.
-- docs/IELSCOURSE-JOURNEY.md. Builds on 20261210000000_ielscourse_payments.sql and 20261212000000_ielscourse_classroom.sql;
-- the Midtrans path (order -> signed notification -> status re-read -> course_apply_payment) is unchanged.
-- Rollback: supabase/manual/ROLLBACK-20261219-ielscourse-journey.sql.
--
-- Package structure (founder, 30 Nov 2026):
--   Collective Rp199,000/month = 8 public group class sessions.
--   Studio     Rp399,000/month = the same 8 public sessions + 4 semi-private sessions in a group of 3-5.
--   One        Rp549,000/month = the same 8 public sessions + 4 private 1-on-1 sessions with a mentor.
-- Model:
--   * A 'collective' cohort is a PUBLIC CLASS GROUP (open to every package). A 'studio' cohort is a SEMI-PRIVATE GROUP and is
--     linked to the public class group its members attend (public_cohort_id).
--   * Collective and One buy a seat in a public class group; Studio buys a seat in a semi-private group, which also takes a
--     seat in its linked public class group. Seats are counted across both, under the same row locks as before.
--   * One's 4 private sessions per paid month are a tutoring enrolment (package 'one_monthly'), created on payment, so the
--     existing tutoring workspace (propose times, mentor confirms, feedback) is reused. Its invoice/receipt numbers are the
--     course order's, so a student sees one number per payment everywhere.
--   * The legacy One packages (Starter/Growth/Intensive) are no longer sold; their open instalments can still be paid.

-- ── Plans ─────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.course_plans drop constraint if exists course_plans_code_check;
alter table public.course_plans drop constraint if exists course_plans_product_check;
alter table public.course_plans add constraint course_plans_code_check check (code in ('collective_monthly', 'studio_monthly', 'one_monthly'));
alter table public.course_plans add constraint course_plans_product_check check (product in ('collective', 'studio', 'one'));
alter table public.course_plans add column if not exists public_sessions int not null default 8 check (public_sessions between 0 and 31);
alter table public.course_plans add column if not exists extra_sessions int not null default 0 check (extra_sessions between 0 and 31);
alter table public.course_plans add column if not exists extra_format text not null default 'none' check (extra_format in ('none', 'semi_private', 'private'));

update public.course_plans set public_sessions = 8, extra_sessions = 0, extra_format = 'none', updated_at = now() where code = 'collective_monthly';
update public.course_plans set public_sessions = 8, extra_sessions = 4, extra_format = 'semi_private', updated_at = now() where code = 'studio_monthly';
insert into public.course_plans (code, product, name, price_idr, period_months, capacity_max, public_sessions, extra_sessions, extra_format)
  values ('one_monthly', 'one', 'IELScourse One - 1 month', 549000, 1, 1, 8, 4, 'private')
  on conflict (code) do update set price_idr = excluded.price_idr, public_sessions = 8, extra_sessions = 4, extra_format = 'private', updated_at = now();

-- ── Cohorts: CEFR level + the semi-private group's public class ───────────────────────────────────────────────────
alter table public.course_cohorts add column if not exists level text check (level in ('A1-A2', 'A2-B1', 'B1-B2', 'B2-C1'));
alter table public.course_cohorts add column if not exists public_cohort_id uuid references public.course_cohorts(id);
do $$ begin
  alter table public.course_cohorts add constraint course_cohort_public_link check (public_cohort_id is null or product = 'studio');
exception when duplicate_object then null; end $$;

-- ── Registrations (what the learner told us before paying) ────────────────────────────────────────────────────────
create table if not exists public.course_registrations (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users(id) on delete restrict,
  full_name text not null check (length(trim(full_name)) between 2 and 120),
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  whatsapp text not null check (whatsapp ~ '^\+?[0-9][0-9 ()-]{6,22}$'),
  current_level text not null check (current_level in ('A1', 'A2', 'B1', 'B2', 'C1', 'unsure')),
  placement_level text check (placement_level in ('A1', 'A2', 'B1', 'B2', 'C1')),
  placement_score int check (placement_score between 0 and 100),
  transition text not null check (transition in ('A1-A2', 'A2-B1', 'B1-B2', 'B2-C1')),
  purpose text not null check (purpose in ('study', 'work', 'daily', 'personal', 'other')),
  purpose_other text check (purpose_other is null or length(purpose_other) <= 200),
  main_skill text not null check (main_skill in ('speaking', 'listening', 'reading', 'writing', 'grammar', 'overall')),
  package text not null check (package in ('collective', 'studio', 'one')),
  preferred_schedule text check (preferred_schedule is null or length(preferred_schedule) <= 300),
  status text not null default 'submitted' check (status in ('submitted', 'waitlisted', 'paid', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists course_registrations_student on public.course_registrations (student_id, created_at desc);
alter table public.course_registrations enable row level security;
revoke all on public.course_registrations from anon, authenticated;
grant select on public.course_registrations to authenticated;
create policy course_registrations_read on public.course_registrations for select to authenticated using (student_id = (select auth.uid()) or public.tutoring_is_admin());

-- ── Memberships, waitlist and orders for all three packages ───────────────────────────────────────────────────────
alter table public.course_memberships drop constraint if exists course_memberships_product_check;
alter table public.course_memberships add constraint course_memberships_product_check check (product in ('collective', 'studio', 'one'));
alter table public.course_memberships add column if not exists tutoring_enrolment_id uuid references public.tutoring_enrolments(id);
alter table public.course_memberships add column if not exists registration_id uuid references public.course_registrations(id);

alter table public.course_waitlist drop constraint if exists course_waitlist_product_check;
alter table public.course_waitlist add constraint course_waitlist_product_check check (product in ('collective', 'studio', 'one'));
alter table public.course_waitlist add column if not exists level text check (level in ('A1-A2', 'A2-B1', 'B1-B2', 'B2-C1'));
alter table public.course_waitlist add column if not exists registration_id uuid references public.course_registrations(id);

alter table public.course_payment_orders add column if not exists registration_id uuid references public.course_registrations(id);
alter table public.course_payment_orders drop constraint if exists course_order_shape;
alter table public.course_payment_orders add constraint course_order_shape check (
  -- legacy One package instalment
  (product = 'one' and tutoring_instalment_id is not null and tutoring_enrolment_id is not null and plan_code is null and cohort_id is null)
  -- monthly membership, any package
  or (plan_code is not null and cohort_id is not null and tutoring_instalment_id is null));

-- One's private sessions as a tutoring enrolment.
alter table public.tutoring_enrolments drop constraint if exists tutoring_enrolments_package_code_check;
alter table public.tutoring_enrolments add constraint tutoring_enrolments_package_code_check check (package_code in ('starter', 'growth', 'intensive', 'one_monthly'));

-- ── Seats and membership across a public class group and its semi-private groups ───────────────────────────────────
-- Cohorts whose members count as members of p_cohort: itself, plus (for a public class group) its semi-private groups.
create or replace function public.course_member_cohort_ids(p_cohort uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p_cohort union select s.id from public.course_cohorts s where s.public_cohort_id = p_cohort
$$;
revoke all on function public.course_member_cohort_ids(uuid) from public, anon;
grant execute on function public.course_member_cohort_ids(uuid) to authenticated, service_role;

create or replace function public.course_seats_taken(p_cohort uuid, p_except_student uuid default null) returns int
language sql stable security definer set search_path = '' as $$
  with ids as (select public.course_member_cohort_ids(p_cohort) as id),
  members as (select distinct m.student_id from public.course_memberships m
              where m.cohort_id in (select id from ids) and m.status = 'active' and m.period_end > now() - interval '3 days')
  select (select count(*) from members where student_id is distinct from p_except_student)
       + (select count(distinct h.student_id) from public.course_seat_holds h
           where h.cohort_id in (select id from ids) and h.released_at is null and h.converted_at is null and h.expires_at > now()
             and h.student_id is distinct from p_except_student
             and h.student_id not in (select student_id from members))::int
$$;
grant execute on function public.course_seats_taken(uuid, uuid) to authenticated;

create or replace function public.course_is_member(p_cohort uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.course_memberships m where m.cohort_id in (select public.course_member_cohort_ids(p_cohort))
    and m.student_id = (select auth.uid()) and m.status = 'active' and m.period_end > now())
$$;

-- Members of a semi-private group can read its public class (schedule, link) too.
drop policy if exists course_cohorts_read_linked on public.course_cohorts;
create policy course_cohorts_read_linked on public.course_cohorts for select to authenticated using (public.course_is_member(id));

-- ── Order creation ────────────────────────────────────────────────────────────────────────────────────────────────
drop function if exists public.course_create_order(uuid, text, uuid, uuid, text, text, int, boolean);
-- Monthly (any package): p_cohort required (public class group for Collective/One, semi-private group for Studio), p_instalment null.
-- Legacy One package: p_instalment required. Returns the order row; an unexpired open order for the same purchase is returned
-- instead of a new one (Continue payment).
create or replace function public.course_create_order(
  p_student uuid, p_product text, p_cohort uuid, p_instalment uuid, p_order_id text, p_environment text, p_ttl_min int,
  p_agreed boolean default false, p_registration uuid default null
) returns public.course_payment_orders language plpgsql security definer set search_path = '' as $$
declare c public.course_cohorts; pc public.course_cohorts; pl public.course_plans; cur public.course_memberships; i public.tutoring_instalments;
  e public.tutoring_enrolments; o public.course_payment_orders; v_amount bigint; v_item text; v_inv text; v_pkg text; v_monthly boolean;
begin
  if p_environment not in ('production', 'local_test') then raise exception 'bad_environment'; end if;
  if p_ttl_min not between 15 and 1440 then raise exception 'bad_ttl'; end if;
  if p_product not in ('collective', 'studio', 'one') then raise exception 'unknown_product'; end if;
  perform pg_advisory_xact_lock(hashtext('ielscourse-order:' || p_student::text));
  v_monthly := p_instalment is null;
  if p_registration is not null and not exists (select 1 from public.course_registrations r where r.id = p_registration and r.student_id = p_student) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if v_monthly then
    select * into pl from public.course_plans where product = p_product;
    if pl.code is null or not pl.billing_enabled then raise exception 'plan_unavailable'; end if;
    select * into c from public.course_cohorts where id = p_cohort for update;
    if c.id is null then raise exception 'unknown_cohort'; end if;
    if (p_product = 'studio') <> (c.product = 'studio') then raise exception 'unknown_cohort'; end if;
    if p_product = 'studio' then
      if c.public_cohort_id is null then raise exception 'cohort_not_ready'; end if;
      select * into pc from public.course_cohorts where id = c.public_cohort_id for update;
    end if;
    select * into cur from public.course_memberships m where m.student_id = p_student and m.product = p_product and m.status = 'active'
      and m.period_end > now() - interval '3 days' order by m.period_end desc limit 1;
    if cur.id is not null and cur.cohort_id <> p_cohort then raise exception 'member_of_other_cohort'; end if;
    if cur.id is null then
      if c.status <> 'open' then raise exception 'cohort_not_open'; end if;
      if pc.id is not null and pc.status <> 'open' then raise exception 'cohort_not_open'; end if;
    elsif c.status = 'closed' then raise exception 'cohort_closed';
    end if;
    v_amount := pl.price_idr;
    v_item := pl.name;
    select * into o from public.course_payment_orders x where x.student_id = p_student and x.cohort_id = p_cohort and x.product = p_product
      and x.environment = p_environment and x.status in ('created', 'pending') order by x.created_at desc limit 1;
  else
    if p_product <> 'one' then raise exception 'unknown_product'; end if;
    select * into i from public.tutoring_instalments where id = p_instalment for update;
    if i.id is null then raise exception 'unknown_instalment'; end if;
    select * into e from public.tutoring_enrolments where id = i.enrolment_id;
    if e.student_id <> p_student then raise exception 'forbidden' using errcode = '42501'; end if;
    if e.package_code = 'one_monthly' then raise exception 'unknown_instalment'; end if; -- paid through its monthly order only
    if e.status in ('cancelled', 'completed') then raise exception 'enrolment_closed'; end if;
    if i.status = 'verified' then raise exception 'already_paid'; end if;
    if exists (select 1 from public.tutoring_instalments x where x.enrolment_id = e.id and x.seq < i.seq and x.status <> 'verified') then raise exception 'earlier_instalment_outstanding'; end if;
    if e.agreement_confirmed_at is null then
      if not p_agreed then raise exception 'agreement_required'; end if;
      update public.tutoring_enrolments set agreement_confirmed_at = now() where id = e.id;
      insert into public.tutoring_audit (actor, action, entity, entity_id, detail) values (p_student, 'agreement_recorded', 'enrolment', e.id, '{"via":"online_checkout"}');
    end if;
    v_amount := i.amount_idr;
    v_pkg := initcap(e.package_code);
    v_item := 'IELScourse One ' || v_pkg || ' - ' || case i.kind when 'full' then 'full payment' when 'deposit' then 'deposit' when 'instalment_1' then 'instalment 1' else 'instalment 2' end;
    select * into o from public.course_payment_orders x where x.tutoring_instalment_id = p_instalment and x.environment = p_environment
      and x.status in ('created', 'pending') order by x.created_at desc limit 1;
  end if;

  if o.id is not null then
    if o.snap_token is null and o.status = 'created' and o.created_at > now() - interval '1 minute' then raise exception 'in_progress'; end if;
    if o.snap_token is not null and o.expires_at > now() + interval '1 minute' and o.amount_idr = v_amount then return o; end if;
  end if;

  -- Seats: only for a new member (a renewing member keeps their seat). Studio needs room in both of its groups.
  if v_monthly and cur.id is null then
    if public.course_seats_taken(p_cohort, p_student) >= c.capacity then raise exception 'cohort_full'; end if;
    if pc.id is not null and public.course_seats_taken(pc.id, p_student) >= pc.capacity then raise exception 'cohort_full'; end if;
  end if;

  if not v_monthly then
    select invoice_no || '-' || i.seq into v_inv from public.tutoring_invoices where enrolment_id = e.id;
    if exists (select 1 from public.course_payment_orders where invoice_no = v_inv) then
      v_inv := v_inv || '-' || (select count(*) + 1 from public.course_payment_orders where tutoring_instalment_id = p_instalment);
    end if;
  else
    v_inv := 'ICS-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.course_invoice_seq')::text, 5, '0');
  end if;

  insert into public.course_payment_orders (order_id, product, student_id, plan_code, cohort_id, renewal_of, tutoring_enrolment_id, tutoring_instalment_id,
    item_name, amount_idr, environment, invoice_no, expires_at, registration_id)
  values (p_order_id, p_product, p_student, pl.code, case when v_monthly then p_cohort end, cur.id, e.id, i.id,
    v_item, v_amount, p_environment, v_inv, now() + make_interval(mins => p_ttl_min), p_registration)
  returning * into o;
  if v_monthly and cur.id is null then
    update public.course_seat_holds set released_at = now() where student_id = p_student and cohort_id = p_cohort and released_at is null and converted_at is null;
    insert into public.course_seat_holds (cohort_id, student_id, order_id, expires_at) values (p_cohort, p_student, p_order_id, now() + make_interval(mins => p_ttl_min + 5));
  end if;
  perform public.course_audit_log(p_student, 'order_created', 'order', p_order_id, jsonb_build_object('product', p_product, 'amount', v_amount, 'renewal', cur.id is not null, 'monthly', v_monthly));
  return o;
end $$;
revoke all on function public.course_create_order(uuid, text, uuid, uuid, text, text, int, boolean, uuid) from public, anon, authenticated;
grant execute on function public.course_create_order(uuid, text, uuid, uuid, text, text, int, boolean, uuid) to service_role;

-- Legacy One packages are no longer sold (existing unpaid ones can still be paid by instalment).
create or replace function public.course_self_enrol_one(p_student uuid, p_package text, p_option text, p_exam_deadline date default null) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'plan_unavailable';
end $$;
revoke all on function public.course_self_enrol_one(uuid, text, text, date) from public, anon, authenticated;

-- Enrolment core: adds 'one_monthly' (4 private sessions, the price of the One plan). Other packages unchanged.
create or replace function public.tutoring_create_enrolment_core(
  p_student uuid, p_mentor uuid, p_package text, p_option text, p_exam_deadline date, p_final_two_start date, p_actor uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_sessions int; v_price bigint; v_e uuid; v_dep bigint; v_i1 bigint; v_i2 bigint;
begin
  if p_package = 'one_monthly' then
    select extra_sessions, price_idr into v_sessions, v_price from public.course_plans where code = 'one_monthly';
  else
    select s, p into v_sessions, v_price from (values ('starter', 2, 179000), ('growth', 4, 329000), ('intensive', 8, 599000)) as t(c, s, p) where c = p_package;
  end if;
  if v_sessions is null then raise exception 'unknown_package'; end if;
  if p_option not in ('full', 'deposit') then raise exception 'bad_option'; end if;
  if p_option = 'deposit' and (v_sessions <= 4 or p_package = 'one_monthly') then raise exception 'deposit_not_available'; end if;
  insert into public.tutoring_enrolments (student_id, mentor_id, package_code, sessions_total, total_price_idr, payment_option, exam_deadline, created_by)
    values (p_student, p_mentor, p_package, v_sessions, v_price, p_option, p_exam_deadline, p_actor) returning id into v_e;
  insert into public.tutoring_invoices (enrolment_id, invoice_no, total_idr)
    values (v_e, 'TUT-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.tutoring_invoice_seq')::text, 4, '0'), v_price);
  if p_option = 'full' then
    insert into public.tutoring_instalments (enrolment_id, seq, kind, pct, amount_idr, trigger_text) values (v_e, 1, 'full', 100, v_price, 'Before your first session is scheduled');
  else
    v_dep := round(v_price * 0.5); v_i1 := round(v_price * 0.25); v_i2 := v_price - v_dep - v_i1;
    insert into public.tutoring_instalments (enrolment_id, seq, kind, pct, amount_idr, trigger_text, due_date) values
      (v_e, 1, 'deposit', 50, v_dep, 'Before your first session is scheduled', null),
      (v_e, 2, 'instalment_1', 25, v_i1, 'After your 2nd completed session, before the 3rd', null),
      (v_e, 3, 'instalment_2', 25, v_i2, case when p_exam_deadline is null then 'Before your final two sessions' else 'Before your final two sessions, or before your exam/application deadline, whichever comes first' end,
        least(p_final_two_start, p_exam_deadline));
  end if;
  insert into public.tutoring_audit (actor, action, entity, entity_id, detail) values (p_actor, 'enrolment_created', 'enrolment', v_e, jsonb_build_object('package', p_package, 'option', p_option));
  return v_e;
end $$;
revoke all on function public.tutoring_create_enrolment_core(uuid, uuid, text, text, date, date, uuid) from public, anon, authenticated;
grant execute on function public.tutoring_create_enrolment_core(uuid, uuid, text, text, date, date, uuid) to service_role;

-- Admins create legacy packages only; One monthly enrolments come from a paid order.
create or replace function public.tutoring_create_enrolment(
  p_student uuid, p_mentor uuid, p_package text, p_option text, p_exam_deadline date default null, p_final_two_start date default null
) returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if not public.tutoring_is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_package = 'one_monthly' then raise exception 'unknown_package'; end if;
  return public.tutoring_create_enrolment_core(p_student, p_mentor, p_package, p_option, p_exam_deadline, p_final_two_start, (select auth.uid()));
end $$;

-- ── Payment state machine + fulfilment ────────────────────────────────────────────────────────────────────────────
create or replace function public.course_apply_payment(
  p_order_id text, p_result text, p_gross_amount numeric, p_currency text,
  p_transaction_id text, p_payment_type text, p_transaction_status text, p_fraud_status text
) returns text language plpgsql security definer set search_path = '' as $$
declare o public.course_payment_orders; pl public.course_plans; v_start timestamptz; v_end timestamptz; v_m uuid; v_hold public.course_seat_holds;
  v_over boolean := false; v_pay uuid; v_rcp text; c public.course_cohorts; v_mentor uuid; v_e uuid; v_inst uuid; v_review text;
begin
  select * into o from public.course_payment_orders where order_id = p_order_id for update;
  if o.id is null then return 'unknown_order'; end if;
  if p_gross_amount is null or round(p_gross_amount) <> o.amount_idr or coalesce(p_currency, 'IDR') <> 'IDR' then
    update public.course_payment_orders set needs_review = true, review_reason = 'amount_mismatch', updated_at = now() where id = o.id;
    perform public.course_audit_log(null, 'amount_mismatch', 'order', p_order_id, jsonb_build_object('gross', p_gross_amount, 'currency', p_currency));
    return 'amount_mismatch';
  end if;
  update public.course_payment_orders set midtrans_transaction_id = coalesce(p_transaction_id, midtrans_transaction_id), payment_type = coalesce(p_payment_type, payment_type),
    last_transaction_status = p_transaction_status, fraud_status = p_fraud_status, updated_at = now() where id = o.id;

  if p_result = 'paid' then
    if o.status in ('paid', 'partially_refunded') then return 'already_paid'; end if;
    if o.status = 'refunded' or (o.status = 'cancelled' and o.paid_at is not null) then return 'ignored_after_' || o.status; end if;
    v_rcp := 'ICR-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.course_receipt_seq')::text, 5, '0');
    if o.plan_code is not null then
      select * into pl from public.course_plans where code = o.plan_code;
      select * into c from public.course_cohorts where id = o.cohort_id for update;
      select * into v_hold from public.course_seat_holds where order_id = o.order_id;
      if o.renewal_of is null and (v_hold.id is null or v_hold.released_at is not null or v_hold.expires_at < now()) then
        v_over := public.course_seats_taken(o.cohort_id, o.student_id) >= c.capacity
          or (c.public_cohort_id is not null and public.course_seats_taken(c.public_cohort_id, o.student_id) >= (select capacity from public.course_cohorts where id = c.public_cohort_id));
      end if;
      select greatest(now(), coalesce(max(m.period_end), now())) into v_start from public.course_memberships m
        where m.student_id = o.student_id and m.product = o.product and m.status = 'active' and m.period_end > now();
      v_end := v_start + make_interval(months => pl.period_months);
      insert into public.course_memberships (student_id, product, plan_code, cohort_id, order_id, period_start, period_end, renewal_of, registration_id)
        values (o.student_id, o.product, o.plan_code, o.cohort_id, o.order_id, v_start, v_end, o.renewal_of, o.registration_id)
        on conflict (order_id) do nothing returning id into v_m;
      if v_m is not null then
        insert into public.course_entitlements (membership_id, student_id, kind, status, ends_at) values
          (v_m, o.student_id, 'circle', 'active', v_end), (v_m, o.student_id, 'elco_ai', 'pending_activation', v_end)
          on conflict (membership_id, kind) do nothing;
        -- One: this month's private sessions, as a paid tutoring enrolment with the order's invoice and receipt numbers.
        if pl.extra_format = 'private' then
          select user_id into v_mentor from public.tutoring_mentors where is_active order by created_at limit 1;
          if v_mentor is null then
            v_review := 'no_mentor_for_private_sessions';
          else
            v_e := public.tutoring_create_enrolment_core(o.student_id, v_mentor, 'one_monthly', 'full', null, null, null);
            update public.tutoring_enrolments set agreement_confirmed_at = now() where id = v_e;
            select id into v_inst from public.tutoring_instalments where enrolment_id = v_e and seq = 1;
            v_pay := public.tutoring_record_payment_core(v_inst, coalesce(p_transaction_id, o.order_id), 'midtrans:' || coalesce(p_payment_type, 'unknown'), null, o.order_id);
            update public.tutoring_invoices set invoice_no = o.invoice_no where enrolment_id = v_e;
            update public.tutoring_receipts set receipt_no = v_rcp where payment_id = v_pay;
            update public.course_memberships set tutoring_enrolment_id = v_e where id = v_m;
            update public.course_payment_orders set tutoring_enrolment_id = v_e where id = o.id;
          end if;
        end if;
      end if;
      update public.course_seat_holds set converted_at = now() where order_id = o.order_id and converted_at is null;
      update public.course_waitlist set status = 'joined' where student_id = o.student_id and product = o.product and status in ('waiting', 'offered');
      if o.registration_id is not null then update public.course_registrations set status = 'paid', updated_at = now() where id = o.registration_id; end if;
      v_review := case when v_over then 'paid_over_capacity' else v_review end;
      update public.course_payment_orders set status = 'paid', paid_at = now(), receipt_no = v_rcp, fulfilled_at = now(),
        fulfilment = 'membership:' || coalesce(v_m::text, 'existing'), needs_review = needs_review or v_review is not null,
        review_reason = coalesce(v_review, review_reason), updated_at = now() where id = o.id;
      -- One already got the tutoring core's "payment verified" notice for the same payment; don't send a second one.
      if v_e is null then
        insert into public.tutoring_notifications (user_id, kind, body) values (o.student_id, 'payment_verified',
          'Your IELScourse ' || initcap(o.product) || ' payment is confirmed. Receipt ' || v_rcp || '. Your classes are in My Courses.');
      end if;
    else
      -- Legacy One package instalment.
      begin
        v_pay := public.tutoring_record_payment_core(o.tutoring_instalment_id, coalesce(p_transaction_id, o.order_id), 'midtrans:' || coalesce(p_payment_type, 'unknown'), null, o.order_id);
        select receipt_no into v_rcp from public.tutoring_receipts where payment_id = v_pay;
        update public.course_payment_orders set status = 'paid', paid_at = now(), receipt_no = v_rcp, fulfilled_at = now(), fulfilment = 'tutoring_payment:' || v_pay, updated_at = now() where id = o.id;
      exception when others then
        if sqlerrm <> 'already_verified' then raise; end if;
        update public.course_payment_orders set status = 'paid', paid_at = now(), receipt_no = v_rcp, needs_review = true, review_reason = 'duplicate_payment_refund_needed', updated_at = now() where id = o.id;
        perform public.course_audit_log(null, 'duplicate_payment', 'order', o.order_id, '{}');
        return 'duplicate';
      end;
    end if;
    perform public.course_audit_log(null, 'payment_paid', 'order', o.order_id, jsonb_build_object('amount', o.amount_idr, 'type', p_payment_type, 'over_capacity', v_over));
    return case when v_over then 'activated_over_capacity' else 'activated' end;
  end if;

  if p_result in ('refunded', 'cancelled') and o.status in ('paid', 'partially_refunded') then
    update public.course_payment_orders set status = p_result, needs_review = true, review_reason = 'payment_' || p_result || '_after_paid', updated_at = now() where id = o.id;
    if o.plan_code is not null then
      update public.course_memberships set status = case when p_result = 'refunded' then 'refunded' else 'cancelled' end,
        period_end = greatest(period_start + interval '1 second', least(period_end, now())) where order_id = o.order_id;
      update public.course_entitlements set status = 'ended', ends_at = least(ends_at, now()), updated_at = now()
        where membership_id = (select id from public.course_memberships where order_id = o.order_id);
      -- One: private sessions already delivered need a human decision; the package is held for review, not deleted.
      update public.tutoring_enrolments set status = 'payment_review' where id = o.tutoring_enrolment_id and status = 'active';
    else
      update public.tutoring_enrolments set status = 'payment_review' where id = o.tutoring_enrolment_id and status = 'active';
    end if;
    perform public.course_audit_log(null, 'payment_' || p_result, 'order', o.order_id, '{}');
    return 'revoked';
  end if;
  if p_result = 'partially_refunded' and o.status = 'paid' then
    update public.course_payment_orders set status = 'partially_refunded', needs_review = true, review_reason = 'partial_refund', updated_at = now() where id = o.id;
    return 'partial_refund_recorded';
  end if;
  if o.status in ('paid', 'partially_refunded', 'refunded') then return 'ignored_stale'; end if;
  if p_result in ('pending', 'failed', 'expired', 'cancelled') then
    update public.course_payment_orders set status = p_result, updated_at = now() where id = o.id;
    if p_result <> 'pending' then
      update public.course_seat_holds set released_at = now() where order_id = o.order_id and released_at is null and converted_at is null;
    end if;
    return p_result;
  end if;
  return 'unknown_status';
end $$;
revoke all on function public.course_apply_payment(text, text, numeric, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.course_apply_payment(text, text, numeric, text, text, text, text, text) to service_role;

-- ── Classroom: members of a public class group include its semi-private groups' members ───────────────────────────
create or replace function public.course_record_attendance(p_session uuid, p_student uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.course_class_sessions;
begin
  select * into s from public.course_class_sessions where id = p_session;
  if s.id is null then raise exception 'not_found'; end if;
  if not public.course_can_teach(s.cohort_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_status not in ('present', 'late', 'absent', 'excused') then raise exception 'bad_status'; end if;
  if not exists (select 1 from public.course_memberships m where m.cohort_id in (select public.course_member_cohort_ids(s.cohort_id)) and m.student_id = p_student
                 and m.status = 'active' and m.period_start <= s.starts_at and m.period_end > s.starts_at) then raise exception 'not_enrolled'; end if;
  insert into public.course_attendance (session_id, student_id, status, note, recorded_by)
    values (p_session, p_student, p_status, nullif(trim(p_note), ''), (select auth.uid()))
    on conflict (session_id, student_id) do update set status = excluded.status, note = excluded.note, recorded_by = excluded.recorded_by, recorded_at = now();
  update public.course_class_sessions set status = 'held' where id = p_session and status = 'scheduled';
end $$;

create or replace function public.course_post_announcement(p_cohort uuid, p_title text, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; r record;
begin
  if not public.course_can_teach(p_cohort) then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.course_announcements (cohort_id, title, body, created_by) values (p_cohort, trim(p_title), trim(p_body), (select auth.uid())) returning id into v;
  for r in select distinct m.student_id from public.course_memberships m where m.cohort_id in (select public.course_member_cohort_ids(p_cohort))
           and m.status = 'active' and m.period_end > now() loop
    perform public.tutoring_notify(r.student_id, 'course_announcement', 'New announcement in your class: ' || left(trim(p_title), 100));
  end loop;
  return v;
end $$;

create or replace function public.course_add_progress_note(p_cohort uuid, p_student uuid, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not public.course_can_teach(p_cohort) then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.course_memberships m where m.cohort_id in (select public.course_member_cohort_ids(p_cohort))
                 and m.student_id = p_student and m.status = 'active') then raise exception 'not_enrolled'; end if;
  insert into public.course_progress_notes (cohort_id, student_id, note, created_by) values (p_cohort, p_student, trim(p_note), (select auth.uid())) returning id into v;
  perform public.tutoring_notify(p_student, 'course_progress', 'Your tutor added feedback on your progress.');
  return v;
end $$;

drop function if exists public.course_roster(uuid);
create or replace function public.course_roster(p_cohort uuid) returns table (student_id uuid, student_name text, paid_until timestamptz, package text, level text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.course_can_teach(p_cohort) then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select m.student_id, coalesce(nullif(u.full_name, ''), split_part(au.email, '@', 1))::text, max(m.period_end),
    string_agg(distinct m.product, ', ')::text,
    (select r.transition from public.course_registrations r where r.student_id = m.student_id order by r.created_at desc limit 1)::text
  from public.course_memberships m join auth.users au on au.id = m.student_id left join public.users u on u.id = m.student_id
  where m.cohort_id in (select public.course_member_cohort_ids(p_cohort)) and m.status = 'active' and m.period_end > now() - interval '7 days'
  group by m.student_id, u.full_name, au.email order by 2;
end $$;

drop function if exists public.course_my_teaching();
create or replace function public.course_my_teaching() returns table (id uuid, product text, name text, status text, schedule_text text, starts_on date,
  meeting_url text, capacity int, tutor_id uuid, tutor_name text, level text, public_cohort_id uuid)
language sql stable security definer set search_path = '' as $$
  select c.id, c.product, c.name, c.status, c.schedule_text, c.starts_on, c.meeting_url, c.capacity, c.tutor_id, c.tutor_name, c.level, c.public_cohort_id
  from public.course_cohorts c where public.course_can_teach(c.id) order by c.status, c.name
$$;

-- ── Admin: cohorts with level and the semi-private group's public class ───────────────────────────────────────────
drop function if exists public.course_admin_save_cohort(uuid, text, text, int, text, text, date, text, text);
create or replace function public.course_admin_save_cohort(p_id uuid, p_product text, p_name text, p_capacity int, p_status text,
  p_schedule text, p_starts_on date, p_meeting_url text, p_tutor_name text, p_level text default null, p_public_cohort uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid := p_id; v_pub public.course_cohorts;
begin
  if not public.tutoring_is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_product <> 'studio' and p_public_cohort is not null then raise exception 'bad_public_cohort'; end if;
  if p_public_cohort is not null then
    select * into v_pub from public.course_cohorts where id = p_public_cohort;
    if v_pub.id is null or v_pub.product <> 'collective' then raise exception 'bad_public_cohort'; end if;
  end if;
  -- A semi-private group is sold only with the public class its members attend.
  if p_product = 'studio' and p_status = 'open' and p_public_cohort is null then raise exception 'studio_needs_public_class'; end if;
  if v is null then
    insert into public.course_cohorts (product, name, capacity, status, schedule_text, starts_on, meeting_url, tutor_name, created_by, level, public_cohort_id)
      values (p_product, p_name, p_capacity, p_status, nullif(trim(p_schedule), ''), p_starts_on, nullif(trim(p_meeting_url), ''), nullif(trim(p_tutor_name), ''),
        (select auth.uid()), p_level, p_public_cohort)
      returning id into v;
  else
    if p_capacity < (select count(distinct student_id) from public.course_memberships where cohort_id = v and status = 'active' and period_end > now()) then
      raise exception 'capacity_below_members';
    end if;
    update public.course_cohorts set name = p_name, capacity = p_capacity, status = p_status, schedule_text = nullif(trim(p_schedule), ''),
      starts_on = p_starts_on, meeting_url = nullif(trim(p_meeting_url), ''), tutor_name = nullif(trim(p_tutor_name), ''), level = p_level,
      public_cohort_id = p_public_cohort, updated_at = now()
      where id = v and product = p_product;
    if not found then raise exception 'not_found'; end if;
  end if;
  perform public.course_audit_log((select auth.uid()), 'cohort_saved', 'cohort', v::text, jsonb_build_object('status', p_status, 'capacity', p_capacity, 'level', p_level));
  return v;
end $$;

create or replace function public.course_join_waitlist(p_product text, p_preferred text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if (select auth.uid()) is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_product not in ('collective', 'studio', 'one') then raise exception 'unknown_product'; end if;
  select id into v from public.course_waitlist where product = p_product and student_id = (select auth.uid()) and status = 'waiting';
  if v is not null then
    update public.course_waitlist set preferred_times = left(p_preferred, 300) where id = v;
    return v;
  end if;
  insert into public.course_waitlist (product, student_id, preferred_times) values (p_product, (select auth.uid()), left(p_preferred, 300)) returning id into v;
  return v;
end $$;

do $$
declare f text;
begin
  foreach f in array array['course_record_attendance(uuid,uuid,text,text)', 'course_post_announcement(uuid,text,text)', 'course_add_progress_note(uuid,uuid,text)',
    'course_roster(uuid)', 'course_my_teaching()', 'course_is_member(uuid)', 'course_join_waitlist(text,text)',
    'course_admin_save_cohort(uuid,text,text,int,text,text,date,text,text,text,uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
