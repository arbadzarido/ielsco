# Manager assignments: January 2027 Revenue Sprint (16 Dec 2026 – 31 Jan 2027)

Source of the structure: the Company OS handbook (`src/content/os/handbook.ts`) and the OS people records (PPL-0001…0008). Production has 2 founders and 6 managers (12 Dec). **No one outside this list is assigned.** Roles from the directive's framework that have no manager today are covered as follows:
- **Product (Elco):** Arba, with Claude for build work. No product manager exists.
- **Project (GIF):** Ren (Operations) runs programme readiness; Farrel is the department lead.
- **Community:** the Community division (DIV-01) is inactive. Yasmine (People) covers delegate and community care, as the handbook already says.
- **Finance:** Farrel (COO) for tracking; Arba owns the finance KPIs in Company OS (KPI-0012…0027).
- **Legal / administration:** founders. The decision on whether to involve a strategic partner for legal review is listed in the approval queue.

Each assignment is loaded into Company OS as one task (`assignment_key jan-sprint-2027:<CODE>`) with proof of work and department-lead review, the same way as the 7 December division assignments. Load file: `supabase/migrations/20261227000000_company_os_january_sprint.sql` on branch `feat/os-january-sprint` (not merged; see APPROVAL-QUEUE A-02).

---

## Ren: Operations Manager (DIV-02) · reviewer Farrel
**Objective:** make GIF sales measurable and the programme deliverable at the price we sell it.
**Why it matters:** we can't sell responsibly without knowing how many seats are paid and what one seat costs us.
**Deliverables:**
1. **GIF funnel report, every Mon/Wed/Fri from 16 Dec:** drafts, submitted, deposits paid, deposits verified, seats left, cash received. Taken from the GIF admin and entered in the sprint dashboard.
2. **Info-session run sheet + registration form by 20 Dec.** First session Sat 10 Jan 19:00 WIB, second Sat 24 Jan.
3. **Vendor quote list by 10 Jan** (accommodation per city, coach Singapore → Malaysia, Malaysia → Hat Yai transport (coach or flight, not decided), venues), with at least 2 quotes per line. This is the input to the GIF cost budget (with Farrel, due 31 Jan).
4. **Run the Weekly Operating Review every Friday** (agenda: numbers, blockers, next 3 actions per division).

**KPIs:** funnel report on time 100%; 2 info sessions held; ≥ 2 quotes for each major cost line by 10 Jan.
**Dependencies:** GIF admin access; decisions GIF-DEC-002/003 (city, transport).
**Done when:** the reports are in Company OS on schedule, the quote sheet is linked and the cost budget draft exists.

## Shafira: Business Manager (DIV-06) · reviewer Farrel
**Objective:** turn the researched institutions into meetings, proposals and the first agreements.
**Why it matters:** institutions bring groups of delegates and students, and they are the only route to sponsorship.
**Deliverables:**
1. **By 18 Dec:** load the W1 + W2 organisations from the sprint pipeline into Company OS Partnerships (one record each, stage Research → Contacted).
2. **From 16 Dec:** send the founder-approved personalised emails (W1: UGM OIA, UI, IPB, Untirta, Polinema, ITS GLC); one follow-up at D+7.
3. **By 31 Jan:** **6 meetings held** (4 GIF, 2 Elco), **3 proposals sent** (at least 1 sponsor), **1 Elco campus pilot agreed in writing** at the founder-approved price.
4. Same-day recap after every meeting, stored in the partner record.

**KPIs:** meetings held; proposals sent; pilots agreed; response rate per segment.
**Dependencies:** founder approval of the emails (A-OUT), pilot price (ELC-001), group terms (GIF-003).
**Done when:** the numbers are visible in Company OS Partnerships with dated history.

## Yasmine: People Manager (DIV-05) · reviewer Farrel
**Objective:** turn our own community (GIF 2026 delegates, IELSco members) into referrals and buyers, and make sure no applicant or learner waits for an answer.
**Why it matters:** warm people convert in days; everyone else takes weeks.
**Deliverables:**
1. **By 18 Dec:** launch the "Bawa Timmu" referral programme with the 12 GIF 2026 delegates (messages ready; reward as decided by the founder). Log every referral.
2. **By 16 Dec:** post the Elco TOEFL ITP announcement in IELSco member channels (after approval).
3. **By 24 Jan:** **2 online sessions with student organisations** (AIESEC / FPCI chapters / English clubs), with registrations captured with consent.
4. **Every day:** answer GIF and Elco questions within 24 hours using the FAQ documents; follow up GIF applicants who have not paid a deposit on day 2 and day 5 (only where they agreed to be contacted).
5. **By 31 Dec:** collect **3 consented GIF 2026 delegate stories** (Media Consent form signed).

**KPIs:** referral-sourced applications; consented stories; response time; applicant → deposit conversion.
**Done when:** the referral log, consent records and session lists are linked in Company OS.

## Didi: Growth Manager (DIV-03) · reviewer Arba
**Objective:** distribute the sprint campaigns where buyers are, and open the creator channel for Elco.
**Why it matters:** the TOEFL demand lives on TikTok and in creators' comments; GIF's audience lives on @iels.co.
**Deliverables:**
1. **By 16 Dec:** profile fixes live (TikTok @elco_ai link, @elco.ai, @gif.ielsco, @iels.co Linktree) using the approved texts.
2. **From 16 Dec:** distribute **3 Elco + 3 GIF approved posts a week** (collabs with @iels.co where possible), each tracked to link clicks.
3. **By 20 Dec:** submit GIF to 5 opportunity media (IkutLomba.id, Indonesia Mengglobal, Youth Opportunities, Opportunity Desk, indbeasiswa).
4. **By 10 Jan:** verify the 6 shortlisted TOEFL creators and get **3 creator partnerships** agreed on the founder-approved terms, using tracked links.
5. **Every Friday:** a distribution report with clicks to /toefl-itp and gif.ielsco.com, and passes or deposits attributed where possible.

**KPIs:** link clicks; creator-attributed passes; posts published on schedule.
**Done when:** the reports are in Company OS and the creator records are in Partnerships (category Media/Creator).

## Acha: Marketing Manager (DIV-10) · reviewer Arba
**Objective:** one conversion-focused campaign per business, planned in Company OS.
**Why it matters:** without one plan, Creative and Growth produce disconnected posts.
**Deliverables:**
1. **By 18 Dec:** both campaign plans ("Kompetisi, bukan trip" for GIF; "Skor kurang untuk sidang?" for Elco) entered in the OS content calendar, 16 Dec – 31 Jan.
2. **By 18 Dec:** 6 content briefs to Creative (GIF-CR-1..3, ELC-CR-1..3) through the OS brief workflow.
3. **Every Friday:** a performance report with the conversion metrics (deposits, passes, clicks), not reach alone, plus one change for next week.
4. **By 10 Jan:** update the FAQ answers with the real objections heard by People and Business.

**KPIs:** briefs on time; posts tied to one CTA; week-on-week clicks to the landing pages.
**Done when:** the calendar and briefs are in Company OS and the weekly reports are submitted.

## Mojo: Creative Manager (DIV-04) · reviewer Arba
**Objective:** the visual assets sales needs.
**Why it matters:** proposals and posts are judged on first sight.
**Deliverables:**
1. **By 21 Dec:** 6 priority creatives from Acha's briefs (3 GIF, 3 Elco), approved, final files in Drive.
2. **By 10 Jan:** the GIF institutional presentation (10 slides, outline ready) and a one-page PDF for each of GIF and Elco, in the locked IELSco header/footer system.
3. **By 24 Jan:** the info-session slide template.

**KPIs:** on-time delivery; revision rounds ≤ 2.
**Done when:** the files are delivered through the OS creative workflow with final links.

## Founders
- **Arba (CEO, Growth dept):** answer the founder decisions within 48 hours (inclusions, awards, group terms, referral reward, pilot price, creator terms); send the warm messages (alumni, Tasfia, GDM, Mr. Andrew); approve outreach batches; Elco product owner.
- **Farrel (COO, Operations dept):** finance tracking (cash collected, outstanding installments, direct costs) in the restricted Finance Control; the GIF cost budget with Ren by 31 Jan; reviewer for Operations-department assignments.
