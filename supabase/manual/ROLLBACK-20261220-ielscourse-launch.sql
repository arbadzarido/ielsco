-- Rollback for 20261220000000_ielscourse_launch.sql. Only safe while the launch groups have no memberships, orders or
-- attendance (check first: select count(*) from course_memberships where cohort_id in (...ids below...)).
begin;
drop function if exists public.course_set_availability(uuid, jsonb, text);
drop table if exists public.course_group_availability;
delete from public.course_class_sessions where cohort_id in ('c0000000-0000-4000-8000-0000000000a1','c0000000-0000-4000-8000-0000000000a2','c0000000-0000-4000-8000-0000000000b1','c0000000-0000-4000-8000-0000000000b2');
delete from public.course_cohorts where id::text like '5c000000-0000-4000-8000-0000000000%';
delete from public.course_cohorts where id in ('c0000000-0000-4000-8000-0000000000a1','c0000000-0000-4000-8000-0000000000a2','c0000000-0000-4000-8000-0000000000b1','c0000000-0000-4000-8000-0000000000b2');
commit;
