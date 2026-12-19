# Step Up · English for Careers & Internship Readiness

Company OS project **PRJ-0043** (parent PRJ-0042, Product Ecosystem Transformation). Plan documents: DOC-0162..0171 in
Company OS and Drive (`11 IELSco — Programs, Events & Products / Step Up`). Founder decisions: SU-DEC-001..010
(`/os/step-up?tab=decisions`).

## Where things live

| Surface | Path | Who |
|---|---|---|
| Public page | `/step-up` (`src/app/step-up/page.tsx`) | everyone |
| Registration (6 steps, save and resume) | `/dashboard/step-up/register` | signed-in learners |
| Participant home: status, payment, programme, tasks, opportunities, tracker | `/dashboard/step-up` | the registrant |
| Operations workspace | `os.ielsco.com/os/step-up` | founders; people with a PRJ-0043 grant; mentors (own participants only) |

There is no Step Up admin page on www.ielsco.com.

## Launch switches (founders, `/os/step-up?tab=settings`)

All three start **off** (`stepup_settings`):

- `offer_public`: shows packages, prices, early bird and cohort dates on `/step-up`. Before that, the page shows the programme and a "notify me" form, stored as inquiries with kind `step_up`.
- `registration_open`: lets new people start the form. Staff can always preview it.
- `checkout_open`: lets registrants pay. This is real money on the production Midtrans merchant shared with IELScourse.

Turn them on only after SU-DEC-004..010 are decided and the go/no-go checklist (SU-DEC-008) is complete.

## Data and rules (`supabase/migrations/20270111000000_step_up.sql`)

- **Packages and cohorts.** Prices, early-bird percentage and deadline, capacity, and the Elite cap all live in the database. Seeded values are proposals (SU-DEC-004/005).
- **Prices.** The browser never sends a price. `stepup_create_order` (service role only):
  - computes the price, applying the early bird by server time and rounding to Rp1,000;
  - checks the switches, cohort window, capacity and Elite cap under an advisory lock;
  - reuses a live order instead of creating a second one.
- **Payments** follow the IELScourse pattern (`src/lib/stepup/payments.ts`):
  1. Snap payment with order id `IELS-S-YYMMDD-XXXXXXXXXX`.
  2. Notification arrives; its SHA-512 signature is checked.
  3. The status is re-read from Midtrans.
  4. `stepup_apply_payment` runs under a row lock. It is idempotent, flags amount mismatches for review, and ignores stale late notifications.
  5. Events are logged with a dedupe key.
  6. A daily reconcile and expiry runs inside `/api/cron/ielscourse`.
- **Registrations.** Participants change their own registration only through RPCs. A trigger stops mentors changing anything but readiness, and status `paid` can only come from a verified payment.
- **Opportunities.**
  - Verification tiers: `confirmed_partner`, `verified_public`, `external`, `lead`, `pipeline`.
  - Participants see only the first two, and only when the opportunity is open.
  - Applications have 13 stages, and every change is logged in `stepup_application_events`.
- **Elco Pro.** Professional (1 month) and Elite (3 months) get `elco_grant_status = pending` on payment. Staff grant access in Elco and mark it Granted. Automatic granting needs a `step-up` source in Elco's partner-grant API (not built yet).

## Tests

`tests/db/step-up.pglite.mjs` runs the migration on PGlite with stubbed Supabase roles and Company OS helpers. It has 30 checks covering:

- registration;
- consent;
- pricing;
- idempotency;
- capacity;
- visibility;
- staff, mentor and founder access.

To run it, copy it next to a PGlite install and run:

```
node --liftoff-only step-up.pglite.mjs <repo>/supabase/migrations
```

## No-guarantee rule

Copy never promises an internship, job, salary or placement (SU-DEC-003). Do not add countdown timers or scarcity claims beyond the configured early-bird deadline.
