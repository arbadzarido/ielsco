# IELScourse learner journey (30 Nov 2026)

Discover → Understand → Choose CEFR level → Select package → Register → Pay (Midtrans) → My Courses → Learn.

## 1. Audit (before this change)

| Area | Found | Problem |
|---|---|---|
| `/products/courses` | Three product cards, then a long One (private tutoring) sales page with Starter/Growth/Intensive packages, deposits and WhatsApp booking | Led with prices; One looked like a different product; Collective "3 a week", Studio "4 a month", One "from Rp179,000 per package" did not match the new structure |
| Course grouping | Goal-based copy (IELTS, scholarship, career…) | No CEFR framework; no way to find a level |
| Registration | None: "Join" went straight to My Courses (pick a cohort, pay) or WhatsApp | No level, purpose, skill or schedule captured before payment |
| Payments | `src/lib/ielscourse/payments.ts` + `course_*` tables, reused from Elco AI (docs/IELSCOURSE-PAYMENTS.md), production Midtrans on Elco's merchant, `IELS-C-` order ids, signed notification → status re-read → `course_apply_payment` | Sound; kept. Only Collective/Studio were monthly; One was instalment-based |
| Dashboard | `/dashboard/courses`: membership cards, join forms, payments | Read like an admin list; no profile, CEFR level, progress or one schedule view |

## 2. Benchmark notes (from general product knowledge, not a live crawl)

British Council English Online, EF English Live, Cambly/Preply and Wall Street English share patterns we adopted, without copying: a level test or "which sounds like you" before pricing; CEFR shown as a simple ladder; group classes as the base with private time as an add-on; one short registration before checkout; a learner dashboard centred on the next class and progress rather than on invoices. What we avoided: countdown discounts, invented "students enrolled" counters, testimonials we cannot verify.

## 3. Package structure (founder, 30 Nov 2026)

| | Collective | Studio | One |
|---|---|---|---|
| Price | Rp199,000/month | Rp399,000/month | Rp549,000/month |
| Public group class sessions | 8/month | 8/month | 8/month |
| Extra sessions | none | 4 semi-private (3–5 students) | 4 private 1-on-1 |
| Elco AI | while active | while active | 1 month |
| IELS Circle | included | included | included |

Source of truth in code: `src/components/courses/products.ts`; in the database: `course_plans` (migration `20261219000000_ielscourse_journey.sql`). `tests/ielscourse-journey.test.mjs` fails if they diverge.

## 4. Data model (migration 20261219000000, additive; rollback in supabase/manual/ROLLBACK-20261219-ielscourse-journey.sql)

- A `collective` cohort is now a **public class group** that all packages attend; a `studio` cohort is a **semi-private group** linked to its public class (`public_cohort_id`). Both have a CEFR `level`.
- Collective and One buy a seat in a public class; Studio buys a seat in a semi-private group, which also takes a seat in its public class. Seats are counted across both (`course_member_cohort_ids`, `course_seats_taken`), under the same row locks.
- One = monthly membership + a paid tutoring enrolment (`package_code = 'one_monthly'`, 4 sessions) created by `course_apply_payment`; it reuses the existing tutoring workspace (propose times, mentor confirms). Its tutoring invoice/receipt carry the order's ICS/ICR numbers.
- `course_registrations`: name, email, WhatsApp, level / placement result, transition, purpose, skill, package, preferred schedule. Server-written only; learners read their own, admins all.
- Legacy One packages are no longer sold (`course_self_enrol_one` refuses); open instalments of existing ones stay payable.
- Classroom functions (attendance, announcements, progress notes, roster) include semi-private members in their public class.

## 5. Flow and security

`/products/courses/register` (public; sign-in required before the summary, draft kept in localStorage) → `POST /api/ielscourse/registrations` (same-site, zod, service role) → `POST /api/ielscourse/checkout {product, cohort_id, registration_id}` → Snap. The browser never sends a price; `course_create_order` takes it from `course_plans`. Payment is applied only from a signed notification whose status is re-read from Midtrans; duplicates are idempotent; amount mismatch is refused; a late payment is honoured and flagged. No group open for the level → waiting list, nothing charged.

Placement check: 20 original questions (`placementQuestions.ts`), 4 per level; placed at the highest level passed (≥3/4) working upwards. A recommendation only; the tutor confirms.

## 6. Tests

- `tests/db/ielscourse-journey.pglite.mjs`: 63 scenarios (plans, cohort rules, registration RLS, One fulfilment, Studio seats across linked groups, classroom membership, renewal, refund, legacy instalment). Payments 63/63 and classroom 28/28 unchanged.
- `tests/ielscourse-journey.test.mjs` in `npm test`.

## 7. Going live

1. Merge (the Supabase integration applies the migration). No new environment variables; Midtrans configuration is unchanged.
2. Admin → `/dashboard/admin/payments`: create public class groups per CEFR level with confirmed schedules (open), and semi-private groups linked to them. Until then every registration goes to the waiting list.
3. Founder decisions (30 Nov 2026): unused One private sessions never expire and stay bookable until used (the tutoring workspace shows the oldest package with sessions left first and lets the learner switch). Elco AI stays a manual grant; it never blocks registration, payment or class access. The team sees who is eligible, by package and end date, under "Elco AI eligibility" in /dashboard/admin/payments.
4. No waiting list in registration (30 Nov 2026): a learner must choose an open class with a free seat; if none is free for their level the page points them to WhatsApp.
