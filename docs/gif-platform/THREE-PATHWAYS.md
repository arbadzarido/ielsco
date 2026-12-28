# Three pathways (28 December 2026)

Founder direction, 28 December 2026: show Fully Funded and Mentoring again, follow the Company OS timeline, explain every pathway even before it opens, and lead with Self-Funded because it is the main revenue.

| | Self-Funded | Fully Funded | Project Mentoring |
|---|---|---|---|
| Who | Anyone ready to secure a seat | Applicants who want to compete for funding | Applicants who want help with their project |
| Registration | Open since 20 Nov 2026, closes 5 Jun 2027 | 18 Jan to 28 Feb 2027 | 18 Jan to 13 Mar 2027 |
| Selection | None. Direct admission | Three phases, results 25 Apr 2027 | Skips Phases 1 and 2, goes to Phase 3 |
| Outcome | Confirmed seat on the first payment | 10 Fully Funded and 10 Partial Funded places | 15 online sessions (5 speaker, 10 small-group), no seat included |

## Timeline (Company OS TL-163 to TL-172)

- Phase 1: 18 January to 28 February 2027
- Project Mentoring: 15 sessions between 20 March and 10 April 2027. Fixed Saturdays: 20 March, 27 March, 3 April, 10 April. The other 11 dates are not set
- Phase 2, essay and pitch deck: 4 to 11 April 2027
- Phase 3, interview and project presentation: 15 to 22 April 2027
- Results: 25 April 2027

All dates live in `DEFAULT_SETTINGS.dates` in `apps/gif/src/lib/settings.ts`. ielsco.com keeps a copy in `src/lib/gif-summer-2027.ts`, and `tests/gif-site-integration.test.mjs` fails if they differ.

## Switches

- `campaign.public_pathways`: which pathways the site shows.
- `pathways_open`: registration switch per pathway. The Founder confirmed the Mentoring fee on 28 December 2026 (USD 99 / IDR 1,499,000 for 15 sessions). If `mentoring` is switched off, no page shows its price and nobody can register.
- The Early Bird (USD 79 / IDR 1,199,000) ends on 31 December 2026, before registration opens, so the site does not offer it. Move `mentoring_early_bird_until` past 18 January to bring it back.

## How the site leads people to Self-Funded

Self-Funded comes first on every list, has the largest card, live places left, its price and the only active button. Pages of the other pathways offer it with "Don't want to wait?". Nothing hides the funded route or overstates its difficulty: the comparison lists the real places, dates and conditions.

## Founder decisions still needed

1. Dates of the other 11 mentoring sessions, before registration opens on 18 January 2027.
2. Mentoring closing date: 13 March 2027 is a proposal.
3. Refund dates for Mentoring moved with the sessions. `LEGAL_VERSION` is now `2026-12-28-draft-4`, so applicants accept the terms again before their next payment. Counsel review is still open.
4. Whether the free mentoring for early Self-Funded delegates should be published.
5. Speakers, mentors and final session themes.
6. Interview booking for Phase 3 is not in the portal yet. It is needed before 15 April 2027.
7. The recruitment post URL for the Phase 1 social tasks, before 18 January 2027.
