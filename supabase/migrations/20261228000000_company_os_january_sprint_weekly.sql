-- January 2027 Revenue Sprint: weekly targets for the six sprint assignments (founder instruction, 13 Dec 2026: every
-- assignment needs measurable weekly targets tied to business outcomes). Appends a "Weekly targets" block to the description
-- of each jan-sprint-2027:<CODE> task. Idempotent: a description that already has the block is left alone. Nothing else changes.
-- Weeks: W1 14–20 Dec · W2 21–27 Dec · W3 28 Dec–3 Jan · W4 4–10 Jan · W5 11–17 Jan · W6 18–24 Jan · W7 25–31 Jan.

update public.os_tasks t set description = t.description || E'\n\n' || v.block, updated_at = now()
from (values
  ('jan-sprint-2027:OPS', $t$Weekly targets (sprint goal: 8 new verified GIF deposits by 31 Jan; you report them, the whole team earns them)
Every week: 3 funnel reports (Mon/Wed/Fri) with deposits verified vs the weekly pace of 1–2; the Friday Weekly Operating Review held.
W1: run sheet + registration form for the 10 Jan info session. W2: quote requests sent to ≥ 6 vendors (accommodation per city, coach, flight, venues).
W3: ≥ 6 quotes logged. W4: ≥ 2 quotes per major cost line; info session 1 on 10 Jan with ≥ 20 registrants.
W5: cost-per-seat draft with Farrel. W6: info session 2 on 24 Jan. W7: GIF cost budget and contribution margin per seat final (with Farrel).$t$),
  ('jan-sprint-2027:PAR', $t$Weekly targets (sprint goal: 6 meetings, 3 proposals, 1 paid Elco pilot by 31 Jan)
W1: W1 organisations in Partnerships; the 6 W1 emails sent and logged. W2: every reply logged; D+7 follow-ups sent.
W3 (holiday week): W2 batch (≥ 12 organisations) personalised and ready. W4: W2 batch sent; ≥ 2 meetings booked.
W5: ≥ 2 meetings held; ≥ 1 proposal sent. W6: ≥ 2 more meetings held; ≥ 2 proposals sent in total.
W7: 6 meetings held, 3 proposals sent, 1 Elco pilot agreed in writing at the founder-approved price.$t$),
  ('jan-sprint-2027:PPL', $t$Weekly targets (sprint goal: referrals and community buyers; every question answered within 24 hours)
Every week: all GIF and Elco questions answered within 24 h; every GIF applicant without a deposit followed up on day 2 and day 5 (with consent).
W1: referral programme launched with the 12 GIF 2026 delegates; referral log started; Elco announcement posted in member channels.
W2: ≥ 3 referral leads logged; ≥ 1 consented delegate story. W3: 3 consented stories by 31 Dec.
W4: student-organisation session 1 booked. W5: session 1 held (≥ 25 registrants). W6: session 2 held by 24 Jan. W7: referral results reported (leads → applications → deposits).$t$),
  ('jan-sprint-2027:GRO', $t$Weekly targets (sprint goal: clicks that become Elco TOEFL passes and GIF applications; ≥ 10 creator-attributed passes by 31 Jan)
Every week: 3 Elco + 3 GIF approved posts distributed; Friday report with clicks to elcoai.com/toefl-itp and gif.ielsco.com and attributed sales.
W1: profile fixes checked live; GIF submitted to 5 opportunity media. W2: the 6 shortlisted creators verified (type, audience, business contact).
W3–W4: 3 creator partnerships agreed on the approved terms, each with a tracked link. W5–W7: creator posts live; ≥ 10 creator-attributed passes in total.$t$),
  ('jan-sprint-2027:MKT', $t$Weekly targets (sprint goal: every post has one CTA that leads to a deposit, a purchase or a meeting)
Every week: next week's post set sent to the founder for approval on Monday; Friday performance report (deposits, passes, clicks, plus one change for next week).
W1: both campaign plans in the content calendar; 6 briefs to Creative. W4: FAQ answers updated with the objections heard by People and Business.
W5–W7: double down on the 2 best-converting formats from the Friday reports.$t$),
  ('jan-sprint-2027:CRE', $t$Weekly targets (sprint goal: sales materials ready before the January meetings)
W1: 3 of the 6 priority creatives approved. W2: all 6 approved by 21 Dec. W3: GIF institutional deck first draft.
W4: GIF deck (10 slides) + GIF and Elco one-page PDFs final by 10 Jan. W6: info-session slide template by 24 Jan.
Every delivery: ≤ 2 revision rounds; no university logos; GIF inclusions exactly as published on gif.ielsco.com/self-funded.$t$)
) v(akey, block)
where t.assignment_key = v.akey and position('Weekly targets' in t.description) = 0;
