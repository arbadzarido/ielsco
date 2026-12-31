-- Guarantee Track: list price Rp1,200,000 and the cohort early-bird discount applies, like the other packages.
-- The course fee stays Rp425,000; the refundable part is whatever was paid above it.
update public.stepup_packages set price_idr = 1200000,
  benefits = '["Everything in Elite","Ranked selection for 35 guaranteed internship placements","Paid remote internship, SGD 600 to 900 a month","Not placed? Everything above the Rp425,000 course fee is refunded","3 months of Elco Pro"]'::jsonb
where code = 'guarantee';

do $mig$
declare d text := pg_get_functiondef('public.stepup_create_order(uuid,uuid,text,text,integer)'::regprocedure);
begin
  d := replace(d, $a$eb := p.code <> 'guarantee' and c.early_bird_ends_at is not null$a$, $b$eb := c.early_bird_ends_at is not null$b$);
  execute d;
end $mig$;
