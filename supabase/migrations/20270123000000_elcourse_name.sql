-- Elcourse rename (Founder decision, 21 Dec 2026): the paid English classes are called "Elcourse" (full name
-- "Elcourse: Live English Classes (A1-C1)"). Customer-facing text only: plan codes, order ids (IELS-C-...),
-- URLs (/products/courses), tables and function names are unchanged, so payments and links keep working.

update public.course_plans set name = replace(name, 'IELScourse', 'Elcourse'), updated_at = now() where name like '%IELScourse%';
update public.progress_achievement_defs set description = replace(description, 'IELScourse', 'Elcourse') where description like '%IELScourse%';
update public.community_roles set description = replace(description, 'IELScourse', 'Elcourse') where description like '%IELScourse%';
update public.os_fin_categories set name = replace(name, 'IELScourse', 'Elcourse') where name like '%IELScourse%';

-- Order item names, the payment-confirmed notice and the renewal reminder are built inside these functions.
-- Re-create each one with the new name in its text (Postgres identifiers are lower case, so only literals change).
do $$
declare r record; d text;
begin
  for r in select p.oid from pg_proc p join pg_namespace s on s.oid = p.pronamespace
           where s.nspname = 'public' and p.proname in ('course_create_order', 'course_apply_payment', 'course_send_renewal_reminders') loop
    d := pg_get_functiondef(r.oid);
    if position('IELScourse' in d) > 0 then execute replace(d, 'IELScourse', 'Elcourse'); end if;
  end loop;
end $$;
