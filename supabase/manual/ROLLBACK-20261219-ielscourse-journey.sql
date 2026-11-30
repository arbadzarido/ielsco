-- Rollback for 20261219000000_ielscourse_journey.sql. Run ONLY before any One monthly / registration-linked order exists
-- (otherwise the constraints below cannot be restored); back up course_registrations first if it holds data.
-- After this script, re-run the FUNCTION sections of 20261210000000_ielscourse_payments.sql (course_create_order,
-- course_self_enrol_one, tutoring_create_enrolment_core, tutoring_create_enrolment, course_apply_payment, course_seats_taken,
-- course_join_waitlist, course_admin_save_cohort and the grants at the end) and of 20261212000000_ielscourse_classroom.sql
-- (course_is_member, course_record_attendance, course_post_announcement, course_add_progress_note, course_roster,
-- course_my_teaching and its grants) to restore their previous definitions.
begin;
drop policy if exists course_cohorts_read_linked on public.course_cohorts;
drop function if exists public.course_create_order(uuid, text, uuid, uuid, text, text, int, boolean, uuid);
drop function if exists public.course_admin_save_cohort(uuid, text, text, int, text, text, date, text, text, text, uuid);
drop function if exists public.course_roster(uuid);
drop function if exists public.course_my_teaching();

alter table public.course_payment_orders drop constraint if exists course_order_shape;
alter table public.course_payment_orders add constraint course_order_shape check (
  (product = 'one' and tutoring_instalment_id is not null and tutoring_enrolment_id is not null and plan_code is null and cohort_id is null)
  or (product in ('collective', 'studio') and plan_code is not null and cohort_id is not null and tutoring_instalment_id is null));
alter table public.course_payment_orders drop column if exists registration_id;
alter table public.course_memberships drop column if exists registration_id;
alter table public.course_memberships drop column if exists tutoring_enrolment_id;
alter table public.course_memberships drop constraint if exists course_memberships_product_check;
alter table public.course_memberships add constraint course_memberships_product_check check (product in ('collective', 'studio'));
alter table public.course_waitlist drop column if exists registration_id;
alter table public.course_waitlist drop column if exists level;
delete from public.course_waitlist where product = 'one';
alter table public.course_waitlist drop constraint if exists course_waitlist_product_check;
alter table public.course_waitlist add constraint course_waitlist_product_check check (product in ('collective', 'studio'));
drop table if exists public.course_registrations;

alter table public.tutoring_enrolments drop constraint if exists tutoring_enrolments_package_code_check;
alter table public.tutoring_enrolments add constraint tutoring_enrolments_package_code_check check (package_code in ('starter', 'growth', 'intensive'));

alter table public.course_cohorts drop constraint if exists course_cohort_public_link;
alter table public.course_cohorts drop column if exists public_cohort_id;
alter table public.course_cohorts drop column if exists level;
drop function if exists public.course_member_cohort_ids(uuid);

delete from public.course_plans where code = 'one_monthly';
alter table public.course_plans drop column if exists extra_format, drop column if exists extra_sessions, drop column if exists public_sessions;
alter table public.course_plans drop constraint if exists course_plans_code_check;
alter table public.course_plans drop constraint if exists course_plans_product_check;
alter table public.course_plans add constraint course_plans_code_check check (code in ('collective_monthly', 'studio_monthly'));
alter table public.course_plans add constraint course_plans_product_check check (product in ('collective', 'studio'));
commit;
