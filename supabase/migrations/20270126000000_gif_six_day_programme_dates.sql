-- GIF Summer 2027 is 6 days, 5 nights: 27 July – 1 August 2027 (OD-0051, merged in #148).
-- #148 updated the public site copy; the cohort and Company OS programme rows still ended on 3 August.
-- Idempotent: only rows that still carry the old end date are changed.
update gif.cohorts set ends_on = date '2027-08-01'
 where id = 'summer-2027' and ends_on = date '2027-08-03';

update public.os_programmes set ends_on = date '2027-08-01'
 where code = 'GIF' and starts_on = date '2027-07-27' and ends_on = date '2027-08-03';
