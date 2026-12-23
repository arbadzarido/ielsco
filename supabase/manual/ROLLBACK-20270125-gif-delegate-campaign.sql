-- ROLLBACK for 20270125000000_gif_delegate_campaign. Export gif_reimbursements first: it is the record of what each delegate is owed.
begin;
drop function if exists public.gif_monitor_snapshot(), public.gif_can_monitor(), public.gif_confirm_reimbursement(uuid), public.gif_admin_set_reimbursement(uuid, boolean, date, text);
drop table if exists public.gif_reimbursements, public.gif_campaigns;
alter table public.gif_eligibility_requirements drop column if exists due_at;
update public.gif_assignments set opens_at = null, due_at = null where edition = 'GIF 2026';
commit;
