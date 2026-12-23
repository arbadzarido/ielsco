#!/usr/bin/env python3
"""Write the 2027 Company Plan documents as Markdown (uploaded to Drive as Google Docs).

Usage: python3 docs.py <model.json> <kpis.json> <out-dir>
Every number comes from the financial model (model.py), the KPI seed (plan.py) or the production audit of 20 Dec 2026.
Labels: [FACT] verified in production or Company OS; [ASSUMPTION] a planning number; [PROPOSAL] needs founder approval;
[DECISION] recorded founder decision.
"""
import json
import os
import sys

R = json.load(open(sys.argv[1]))["results"]
A = json.load(open(sys.argv[1]))["assumptions"]
KP = json.load(open(sys.argv[2]))
OUT = sys.argv[3]
os.makedirs(OUT, exist_ok=True)
S = ["conservative", "base", "ambitious"]
MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
DIVN = {"DIV-02": "Operations", "DIV-03": "Growth", "DIV-04": "Creative", "DIV-05": "People", "DIV-06": "Business", "DIV-08": "Finance",
        "DIV-09": "Legal", "DIV-10": "Marketing", None: "Founders"}
PEOPLE = {"PPL-0001": "Arba (Founder)", "PPL-0002": "Farrel (Founder)", "PPL-0003": "Didi (Growth)", "PPL-0004": "Shafira (Business)",
          "PPL-0005": "Mojo (Creative)", "PPL-0006": "Yasmine (People)", "PPL-0007": "Ren (Operations)", "PPL-0008": "Acha (Marketing)", None: "—"}
PRJ = {"PRJ-0032": "IELS Circle", "PRJ-0033": "GIF Summer 2027", "PRJ-0037": "Elco AI", "PRJ-0038": "Elcourse", "PRJ-0043": "Step Up: Global Internship"}
HEAD = "Version 1.0 (draft for founder review) · 21 Dec 2026 · Prepared by Claude for Arba and Farrel · Company OS: PRJ-0045 2027 Company Plan\n\n" \
       "Labels: **[FACT]** verified in production or Company OS on 20–21 Dec 2026 · **[ASSUMPTION]** planning number to replace with actuals · " \
       "**[PROPOSAL]** needs founder approval · **[DECISION]** recorded founder decision.\n\n"


def m(x):
    return ("−" if x < 0 else "") + f"Rp{abs(x) / 1e6:,.1f}M"


def tot(s, k):
    return R[s]["totals"][k]


def q(s, k):
    L = R[s]["lines"][k]
    return [sum(L[i * 3:(i + 1) * 3]) for i in range(4)]


def table(head, rows):
    out = "| " + " | ".join(head) + " |\n|" + "---|" * len(head) + "\n"
    for r in rows:
        out += "| " + " | ".join(str(c) for c in r) + " |\n"
    return out + "\n"


def fmt(v, unit):
    if v is None:
        return "—"
    if unit == "IDR":
        return m(v)
    if unit == "%":
        return f"{v:g}%"
    return f"{v:,.0f}" if abs(v) >= 100 else f"{v:g}"


def kpi_table(rows):
    out = []
    for k in rows:
        p = k["periods"]
        bl = k["baseline"]
        base = "—" if not bl or bl[0] is None else f"{fmt(bl[0], k['unit'])} ({bl[1]})"
        y = p.get("2027")
        qs = " / ".join(fmt(p[f"2027-Q{i}"][0], k["unit"]) if f"2027-Q{i}" in p else "—" for i in range(1, 5))
        months = " / ".join(fmt(p[f"2027-{i:02d}"][0], k["unit"]) if f"2027-{i:02d}" in p else "·" for i in range(1, 4))
        out.append([f"**{k['name']}**<br>{k['definition'] or ''}", k["unit"] + (" (lower is better)" if k["direction"] == "lower" else ""),
                    k["measure"], base, fmt(y[0], k["unit"]) + f" ({y[2]})" if y else "—", qs, months,
                    k["source"] or "—", DIVN.get(k["resp"], k["resp"]), "Automatic" if k["auto"] else PEOPLE.get(k["owner"], k["owner"]),
                    k["sens"]])
    return table(["KPI and definition", "Unit", "Type", "Baseline", "2027 target (basis)", "Q1 / Q2 / Q3 / Q4", "Jan / Feb / Mar", "Data source",
                  "Responsible", "Logs actuals", "Visibility"], out)


DOCS = {}

# ── 1. Strategic plan ─────────────────────────────────────────────────────────────────────────────────────────────────
b, a, c = "base", "ambitious", "conservative"
DOCS["01 2027 Company-Wide Strategic Plan"] = HEAD + f"""# 2027 Company-Wide Strategic Plan: IELSco and Elco AI

## 1. Where we start (20 Dec 2026) [FACT]

| | IELSco (PT English Space Berkah Indonesia) | Elco AI (PT Elco Edukasi Berkah Indonesia) |
|---|---|---|
| Verified registered users | 575 (578 raw) | 92 (94 raw) |
| New in the last 30 days | 172 | 32 |
| Signed in during the last 30 days | 205 | 39 |
| Historical audience (reference only, never added to counts) | 28,000+ | 1,000+ |
| Paying today | GIF S27: 3 delegates paid deposits (USD 436); Elcourse: no verified payment yet; Step Up: switches off | 0 paid production orders |

Team: 43 people. 2 founders, 6 division managers and 35 apprentices (apprenticeships run until 16 Jan 2027). Finance and Legal divisions are active but have no members.

## 2. Founder targets for 2027 [DECISION, 20 Dec 2026]

- IELSco: **35,000** verified registered users by 30 Jun 2027 (confirms OD-0048) and **50,000** by 31 Dec 2027.
- Elco AI: **5,000** by 30 Jun 2027 and **15,000** by 31 Dec 2027.
- **Rp1,000,000,000 net profit** in 2027, across both companies.

These are strategic targets, not forecasts. The plan shows them next to what the evidence supports.

## 3. What the evidence supports [ASSUMPTION, financial model v1.0]

| Scenario | Revenue | Gross profit | Net profit | IELSco users 31 Dec | Elco users 31 Dec |
|---|---|---|---|---|---|
| Conservative | {m(tot(c, 'total_revenue'))} | {m(tot(c, 'gross_profit'))} | {m(tot(c, 'net_profit'))} | 6,000 | 3,000 |
| Base (forecast) | {m(tot(b, 'total_revenue'))} | {m(tot(b, 'gross_profit'))} | **{m(tot(b, 'net_profit'))}** | 15,000 | 7,500 |
| Ambitious | {m(tot(a, 'total_revenue'))} | {m(tot(a, 'gross_profit'))} | {m(tot(a, 'net_profit'))} | 35,000 | 15,000 |

**The gap.** The base case misses the profit target by about **{m(1e9 - tot(b, 'net_profit'))}**. The ambitious case reaches it, but only if every lever works at once (section 5). No scenario reaches 35,000 IELSco users by June from today's channels alone. The approved June Channel Plan (DOC-0175, OD-0049) is the route to try, and its 31 March checkpoint (≥ 10,000 IELSco, ≥ 1,300 Elco) is the honest test.

## 4. Strategy in five lines

1. **Two separate B2C engines.** IELSco grows as the free opportunity platform. Elco grows as the AI practice and test-prep app. They are separate companies with separate data, emails and promotions. Cross-promotion happens in-product only (OD-0047).
2. **GIF pays for the year.** GIF (Summer, Winter and sponsorship) is about {round(100*(tot(b,'rev_gif_s27')+tot(b,'rev_gif_sponsor')+tot(b,'rev_gif_winter'))/tot(b,'total_revenue'))}% of base revenue. Protect it with two gates: Gate 1 on 31 Mar and Gate 2 on 31 May [PROPOSAL].
3. **Recurring revenue** from Elcourse classes, Elco subscriptions and Step Up cohorts carries the months between GIF cycles.
4. **B2B in parallel:** campus exit-test pilots for Elco, institutional and sponsor contracts for IELSco, and partner campuses for user growth.
5. **One operating system:** every objective has a KPI, an owner division, a timeline item and a task in Company OS. The weekly update tells managers what changed.

## 5. What must change to reach Rp1B (levers, in order of size) [PROPOSAL]

| Lever (base → ambitious) | What has to be true | Extra revenue | Decision |
|---|---|---|---|
| GIF sponsorship | Rp100M → Rp362M signed in writing | {m(tot(a,'rev_gif_sponsor')-tot(b,'rev_gif_sponsor'))} | Sponsor pipeline from Jan; founders approve the sponsor deck |
| Elcourse | 100 → 250 paying students by Dec | {m(tot(a,'rev_course')-tot(b,'rev_course'))} | Tutor rates (TSK-0283), cohort calendar |
| Elco B2B | 600 → 1,500 campus seats, plus 3 annual licences | {m(tot(a,'rev_elco_b2b')-tot(b,'rev_elco_b2b'))} | Pilot price set in OD-0112 (Rp49k launch, Rp79k renewals); terms page |
| Elco B2C | 7,500 → 15,000 users, 3% → 4% first-month conversion | {m(tot(a,'rev_elco_b2c')-tot(b,'rev_elco_b2c'))} | Paid test results in Feb |
| Institutional and other sponsorship | 4 → 12 contracts; Rp25M → Rp100M | {m(tot(a,'rev_institutional')+tot(a,'rev_sponsor_other')-tot(b,'rev_institutional')-tot(b,'rev_sponsor_other'))} | Business pipeline |
| Global Internship | 1 → 2 placement cohorts | {m(tot(a,'rev_global_internship')-tot(b,'rev_global_internship'))} | Legal review and host agreements first |
| GIF Summer + Winter | 60 → 65 paying delegates; Winter Rp70M → Rp140M | {m(tot(a,'rev_gif_s27')+tot(a,'rev_gif_winter')-tot(b,'rev_gif_s27')-tot(b,'rev_gif_winter'))} | Cohort cap; Winter go/no-go after Summer |

The ambitious case also spends more (marketing, events, manager pay). The net gain is {m(tot(a,'net_profit')-tot(b,'net_profit'))}, not the sum of the revenue column. Together these close the gap only if most of them land. The plan treats Rp1B as the stretch target and the base as the forecast. It reviews the gap at every quarterly review.

## 6. Portfolio (five projects)

| Project | Role in 2027 | Lead division | Plan |
|---|---|---|---|
| IELS Circle (independent community) | Free community; feeds every paid product | People | Circle project plan |
| Global Impact Fellowship | The year's main revenue (July) | Operations | GIF project plan |
| Elco AI (independent AI product, separate company) | B2C subscriptions + B2B campus pilots | Growth (product: founders) | Elco AI project plan |
| Elcourse (IELSco product ecosystem) | Recurring class revenue | Operations | Elcourse project plan |
| Step Up: Global Internship (IELSco product ecosystem, new) | Quarterly cohorts + placement track | Operations | Step Up project plan |

## 7. Quarterly objectives

| Quarter | Objective | Key results (organisation KPIs) |
|---|---|---|
| Q1 | Build the channels and sell GIF | IELSco 14,070 and Elco 1,740 users by 31 Mar (path); GIF ≥ 20 paid; first Elcourse cohorts and payments; Step Up Cohort 1 |
| Q2 | Hit the June user targets; lock GIF | 35,000 / 5,000 users; GIF 60 paid and sponsors signed; 6 Elco campus pilots |
| Q3 | Deliver GIF; convert alumni | GIF delivered (27 Jul–1 Aug); Step Up Cohort 3 with first placements; H2 reforecast |
| Q4 | Recurring revenue and 2028 | 50,000 / 15,000 users; Elcourse 250 students (ambitious); 2028 plan |

## 8. What the founders decide now

See the Founder briefing. In short: approve the targets' status (stretch versus forecast), the GIF gates, the proposed department KPIs, compensation proposals CMP-0008..0027, tutor rates, whether to turn on Vercel Web Analytics, the Global Internship legal review, and the Circle premium inter-company basis.
"""

# ── 2. Annual operating plan ────────────────────────────────────────────────────────────────────────────────────────
months_rows = []
for i in range(12):
    months_rows.append([MN[i], m(R[b]["lines"]["total_revenue"][i]), m(R[b]["lines"]["net_profit"][i]), f"{R[b]['lines']['iel_users'][i]:,.0f}",
                        f"{R[b]['lines']['elco_users'][i]:,.0f}"])
DOCS["02 Annual Operating Plan 2027"] = HEAD + """# Annual Operating Plan 2027

How the strategic plan turns into monthly work. Company OS is the source of truth: every line below links to a KPI (`/os/kpis`), a timeline item (`/os/timeline`, workstreams WS5, WS6, WS10–WS15) and division tasks.

## 1. Operating rhythm [PROPOSAL]

| When | What | Owner |
|---|---|---|
| Every Monday | Weekly update published (`/os/updates`): what changed, why, who is affected, what to do | Founders |
| Every Monday | Growth snapshot IELSco and Elco, separately (TSK-0413) | Growth |
| Every Friday | Weekly Operating Review: KPI actuals logged, blockers, next actions (Founder Direction Jan 2027) | Operations (Ren) |
| By the 5th | Department and channel KPI actuals for the previous month | Each manager |
| By the 10th | Monthly close for both companies; KPI snapshot saved | Founders (Finance) |
| End of quarter | Quarterly review (Quarterly Review Framework) | Founders + managers |

## 2. Month by month (base forecast) [ASSUMPTION]

""" + table(["Month", "Revenue (base)", "Net profit (base)", "IELSco users (base)", "Elco users (base)"], months_rows) + """
Targets per month are in Company OS (KPIs → Organisation). The base forecast is lower than the founder path because the model only counts channels with evidence.

## 3. Q1 in detail (work starts 4 January)

**January: build and launch.** Apprentices start guided work on 4 Jan. Their apprenticeships end on 16 Jan, and People decides who continues by 12 Jan. Deadlines before 8 Jan are for managers and founders only.
- Founders: approve the plan and targets (8 Jan); publish the first weekly update (4 Jan); Step Up go/no-go (8 Jan); tutor rates (15 Jan).
- Growth: re-permission email ramp (4–11 Jan); ambassador programme (24 Jan); channel KPI baselines.
- Business: partner kit and the first 5 partner sessions (31 Jan); Elco campus pilot proposals.
- Operations: first Elcourse cohorts; Step Up Cohort 1 calendar; GIF January sprint.
- Marketing and Creative: January calendar from 4 Jan; Step Up and Elcourse campaigns; Elco "know your level" Reels.
- People: apprentice continuation (12 Jan); training schedule; Circle story intake.

**February: scale what works.** Two free IELSco sessions a week. Eight partner sessions. Step Up Cohort 1 (1–28 Feb). Elco paid test (Rp3M). Ramadan starts about 8 Feb, so plan lighter evening sessions.

**March: prove the path.** Competition design (Mar–Apr). 31 Mar checkpoint: IELSco ≥ 10,000 and Elco ≥ 1,300, or the founders decide to add budget or move the date. GIF Gate 1. Q1 review packs from every division (27 Mar). Eid is about 10 Mar.

## 4. Budget envelope [FACT for approved budgets, PROPOSAL for the rest]

Approved budgets (BUD-0001..0008): GIF pre-gate Rp20M; GIF delivery Rp497.6M (released after Gate 1); Elco Rp18.2M; Andrew loan Rp12M; Elcourse Rp6M; Circle Rp4M; Platform Rp9.3M; January Sprint Rp1M. June Channel Plan (OD-0049): Rp8M committed, up to Rp48.5M with gates. Software stays under Rp500k a month without approval.
"""

# ── 3. Portfolio plan ─────────────────────────────────────────────────────────────────────────────────────────────
DOCS["03 Integrated Project Portfolio Plan 2027"] = HEAD + """# Integrated Project Portfolio Plan 2027

## 1. The five projects

| | IELS Circle | GIF | Elco AI | Elcourse | Step Up: Global Internship |
|---|---|---|---|---|---|
| Company | IELSco | IELSco | Elco (separate legal entity) | IELSco | IELSco |
| Stream | Independent community | Flagship programme | Independent AI product | IELSco product ecosystem | IELSco product ecosystem |
| Company OS | PRJ-0032 | PRJ-0033 | PRJ-0037 | PRJ-0038 | PRJ-0043 |
| Lead division | People | Operations | Growth (founders own product) | Operations | Operations |
| 2027 revenue (base / ambitious) | Rp0 / Rp22.5M | Rp1,024M / Rp1,431M | Rp103M / Rp398M | Rp179M / Rp427M | Rp64M / Rp204M |
| Main KPI | Active members | Paid delegates | Registered users, paying customers | Active paying students | Participants per cohort |

## 2. How they work together (synergies) [PROPOSAL]

- **Circle → paid products.** Circle members get early access to Step Up and Elcourse, and GIF applicant education. Measured by "Circle members referred into paid programmes".
- **GIF ↔ Elco.** The GIF Fully Funded requirement includes Elco Pro. The planned GIF-preparation pathway (TL-074/075) has consent and referral handoff. Elco is a separate company, so data moves only with consent.
- **Elcourse ↔ Elco.** Elcourse includes Elco while active. Any bundle needs a written inter-company basis (price split, invoicing).
- **Step Up ↔ GIF and Elcourse.** Step Up graduates are a warm audience for GIF and for Elcourse "One" coaching.
- **IELSco → Elco in-product card** (TSK-0443): the only cross-promotion inside IELSco. No joint emails.

## 3. Shared infrastructure

IELSco account and dashboard (all IELSco products). Midtrans merchant (Elcourse and Step Up share it). Company OS (tasks, KPIs, weekly update). Drive structure (11 IELSco Programs, 21 Elco Programs). First-touch attribution (F-5, PR #140) for every channel.

## 4. Dependencies and conflicts

| Dependency | Affects | Owner | Due |
|---|---|---|---|
| F-5 attribution live | All paid tests, ambassadors, channel KPIs | Arba | 3 Jan |
| Tutor rates (TSK-0283 revision) | Elcourse cohorts, One pricing | Ren → Founders | 15 Jan |
| Step Up go/no-go SU-DEC-008 | Step Up Cohort 1 | Founders | 8 Jan |
| Pilot price (decided 24 Dec, OD-0112: Rp49k launch) | Elco campus pilots | Founders | Done |
| GIF Gate 1 | GIF delivery spend | Founders | 31 Mar |
| Legal review | Global Internship sales, Circle premium | Founders + counsel | 30 Apr |

**Collision rules** (from DOC-0174): one main ask per audience per week. Elco is never promoted to IELSco email leads. GIF, Step Up and Elcourse campaigns are staggered in the campaign calendar. In January, GIF has priority in week 1–2, Step Up registration runs 10–29 Jan, and Elcourse runs after the first cohort exists.
"""

# ── 4. Master timeline and campaign calendar (with channels and audiences) ──────────────────────────────────────────
tl = [("4 Jan", "Work starts; first weekly update; January calendar live", "All"), ("4–11 Jan", "Re-permission email ramp R1–R5 (3,254 eligible)", "Growth"),
      ("8 Jan", "Founders approve 2027 plan; Step Up go/no-go", "Founders"), ("10–29 Jan", "Step Up Cohort 1 registration (early bird to 24 Jan)", "Ops, Marketing"),
      ("12 Jan", "Apprentice continuation decided", "People"), ("15 Jan", "Department KPIs confirmed; tutor rates decided", "Managers, Founders"),
      ("24 Jan", "Campus Ambassador programme live", "Growth"), ("31 Jan", "Checkpoint: IELSco ≥ 2,500 / Elco ≥ 300; GIF ≥ 8 paid", "Growth, Ops"),
      ("1–28 Feb", "Step Up Cohort 1", "Ops"), ("Feb", "Two free IELSco sessions a week; 8 partner sessions; Elco paid test", "Ops, Business, Growth"),
      ("~8 Feb–9 Mar", "Ramadan (lighter, evening sessions)", "All"), ("28 Feb", "Checkpoint: IELSco ≥ 6,000 / Elco ≥ 750", "Growth"),
      ("~10 Mar", "Eid", "All"), ("Mar–Apr", "International Opportunity Challenge (free entry)", "Growth"),
      ("31 Mar", "Checkpoint IELSco ≥ 10,000 / Elco ≥ 1,300; GIF Gate 1; Q1 review (29 Mar–2 Apr)", "Founders"),
      ("Apr", "Elcourse Q2 intake; Step Up Cohort 2 campaign", "Marketing"), ("30 Apr", "Global Internship legal review done", "Business, Founders"),
      ("May", "Step Up Cohort 2; 6 Elco campus pilots", "Ops, Business"), ("31 May", "GIF Gate 2", "Founders"),
      ("30 Jun", "June targets 35,000 / 5,000; Q2 review", "Founders"), ("27 Jul–1 Aug", "GIF Summer 2027 (6 days, 5 nights, OD-0051)", "Ops"),
      ("Aug", "Step Up Cohort 3 with first placements; GIF alumni conversion", "Ops, Business"), ("Sep–Oct", "Q3 review; H2 reforecast; GIF Winter 2027 decision", "Founders"),
      ("Nov", "Step Up Cohort 4", "Ops"), ("13–17 Dec", "Q4 review and 2028 plan", "Founders"), ("31 Dec", "Year-end targets 50,000 / 15,000; Rp1B stretch", "All")]
DOCS["04 Master Timeline and Campaign Calendar 2027"] = HEAD + "# Master Timeline and Campaign Calendar 2027\n\nThe live version is the Company OS timeline (WS5, WS6, WS10–WS15). This document explains it.\n\n## 1. Master timeline\n\n" + \
    table(["When", "Milestone", "Who"], tl) + """## 2. Campaign windows and audience overlap

| Window | Campaign | Audience | Overlap risk | Rule |
|---|---|---|---|---|
| 4–24 Jan | GIF January Revenue Sprint | Students 17–25, prior GIF interest | High with Step Up | GIF owns IELSco email in week 1–2 |
| 10–29 Jan | Step Up Cohort 1 | Students and fresh graduates | High with GIF | Instagram and partner sessions; email only to opted-in |
| From first cohort | Elcourse | Learners wanting guided classes | Medium with Elco | Only after a cohort exists (TSK-0287) |
| Continuous | Elco "know your level" | Exam takers, campus exit-test | Low (separate company, separate channels) | English only (OD-0043); never in IELSco email |
| Feb–Jun | Free IELSco sessions + partner sessions | New students | Feeds all | Account required (growth) |
| Mar–Apr | Opportunity Challenge | Students nationwide | Medium with GIF | Prizes need approval |
| Apr–May, Jul–Aug, Oct–Nov | Step Up Cohorts 2–4 | Students, graduates | Medium | Two weeks' gap from GIF pushes |
| Aug–Sep | GIF alumni conversion | GIF delegates | Low | Elco only with consent |

**Cannibalisation.** The main risk is GIF and Step Up selling to the same student in the same week. The rule: one main ask per audience per week, set in the campaign calendar. Elcourse and Elco both sell English learning. Elco is self-serve and Elcourse is mentor-led. Do not discount one to sell the other.

## 3. Audience segments

| Segment | Size today [FACT] | Products | Channel |
|---|---|---|---|
| IELSco registered users | 575 verified | GIF, Step Up, Elcourse, Circle | Dashboard, opted-in email, @iels.co |
| Re-permission leads | 3,254 eligible (of 12,902 unique) | IELSco only | One re-permission email (F-1) |
| Circle members | see Circle live stats | Step Up, Elcourse, GIF education | @ielsco.inside, Discord, WhatsApp community |
| GIF applicants and interest list | 19 S27 applications (3 paid) | GIF, then Elco with consent | @gif.ielsco, dashboard |
| Elco learners | 92 verified | Elco plans | @elco.ai, in-app |
| Partner campuses and organisations | 286 institution records | Sessions, pilots | Business outreach |

## 4. Channel strategy (only channels that exist)

| Channel | Audience | Positioning and pillars | Formats and frequency [PROPOSAL] | Monthly targets (Jan → Jun) |
|---|---|---|---|---|
| Instagram @iels.co | Indonesian and SEA students | Opportunities, scholarships, internships, GIF, sessions | 4 feed + daily Stories; 2 Reels/week | +300 → +600 followers; 3% engagement; 150 → 250 attributed sign-ups |
| Instagram @ielsco.inside | Circle members | Community life, member stories (with consent), session recaps | 3 posts/week; Stories after each session | +100 followers; 5% engagement; 20–30 sign-ups |
| Instagram @elco.ai | Exam takers, learners | Know your level, exam practice, practical English, product updates (English only) | 1 Reel/day target; creators from Feb | +300 → +500 followers; reach 20k → 60k; 100 → 250 sign-ups |
| Instagram @gif.ielsco | GIF applicants | Programme, delegates, deadlines, partners | 3–4 posts/week to June; lighter after | +300 → +500 followers to May; 150–200 sign-ups |
| LinkedIn (IELSco) | Partners, sponsors, graduates | Partnerships, impact, Step Up | 2 posts/week | Followers logged monthly (baseline TSK-0446) |
| TikTok | Students | Short-form versions of Reels | Reuse Reels | Followers logged (handle to confirm) |
| WhatsApp community, Discord | Circle members | Session reminders, community | As sessions run | Weekly active members |
| Email (opted-in only) | IELSco users with consent | Sessions, programmes | Max 1 promotional email a week | 350 sign-ups from re-permission in Jan |
| Websites | All | ielsco.com, gif.ielsco.com, elcoai.com | — | No data until Web Analytics is on (decision) |

Follower and reach targets other than @elco.ai are proposals. Acha and Didi confirm them once the baselines are logged (TSK-0446, 28 Dec). Every channel KPI is in Company OS under KPIs → Channels.

**Cross-promotion rules.** IELSco accounts may share Circle and GIF content. @elco.ai stays English-only and is never promoted in IELSco email. Collaborations (creators, partners) are briefed in Company OS. Nothing is published on @elco.ai without the creative approval gate (OD-0045).
"""

# ── 5. Financial projection ─────────────────────────────────────────────────────────────────────────────────────────
streams = [("GIF Summer 2027 fees", "rev_gif_s27"), ("GIF sponsorship", "rev_gif_sponsor"), ("GIF Winter 2027 [PROPOSAL]", "rev_gif_winter"),
           ("Elco B2C subscriptions", "rev_elco_b2c"), ("Elco B2B campus pilots", "rev_elco_b2b"), ("Elcourse", "rev_course"), ("Step Up cohorts", "rev_stepup"),
           ("Global Internship track [PROPOSAL]", "rev_global_internship"), ("Circle premium [PROPOSAL]", "rev_circle_premium"),
           ("Other sponsorship", "rev_sponsor_other"), ("Institutional contracts", "rev_institutional")]
fin_rows = [[n] + [m(tot(s, k)) for s in S] for n, k in streams]
fin_rows += [["**Total revenue**"] + [f"**{m(tot(s, 'total_revenue'))}**" for s in S], ["Direct costs"] + [m(tot(s, 'total_direct')) for s in S],
             ["**Gross profit**"] + [f"**{m(tot(s, 'gross_profit'))}**" for s in S]]
for n, k in [("Team", "opex_team"), ("Platform and software", "opex_platform"), ("Marketing", "opex_marketing"), ("Events", "opex_events"),
             ("Admin, legal, trademark", "opex_admin"), ("Contingency", "opex_contingency"), ("Tax (PP55 0.5%, to confirm)", "tax")]:
    fin_rows.append([n] + [m(tot(s, k)) for s in S])
fin_rows += [["**Net profit**"] + [f"**{m(tot(s, 'net_profit'))}**" for s in S], ["Net cash flow"] + [m(tot(s, 'net_cash_flow')) for s in S]]
qrows = []
for s in S:
    for k, lab in [("total_revenue", "Revenue"), ("net_profit", "Net profit")]:
        qrows.append([s.title(), lab] + [m(x) for x in q(s, k)])
assum = [[v["label"], v["unit"], f"{v['conservative']:,}" if isinstance(v['conservative'], (int, float)) else v['conservative'],
          f"{v['base']:,}" if isinstance(v['base'], (int, float)) else v['base'], f"{v['ambitious']:,}" if isinstance(v['ambitious'], (int, float)) else v['ambitious'],
          v["evidence"], v["basis"]] for v in A.values()]
DOCS["05 Financial Projection and Profit Plan 2027"] = HEAD + f"""# Financial Projection and Profit Plan 2027 (Restricted)

The model is in the spreadsheet "2027 Financial Model" (same folder). It has a sheet per scenario with formula totals and an assumptions sheet. Source: `scripts/company-os/plan-2027/model.py`. Revenue is recognised when delivered. **Cash** is when paid. **Contracted** is signed but not yet delivered. **Forecast** is a model output. IELSco and Elco are separate companies: the group view adds them up for the founders' target, and each company keeps its own books.

## 1. Full year by scenario

""" + table(["Line", "Conservative", "Base (forecast)", "Ambitious"], fin_rows) + f"""
**Gap to Rp1B:** base {m(1e9 - tot(b, 'net_profit'))} short. Ambitious {m(tot(a, 'net_profit') - 1e9)} over, with no margin for one lever failing. Conservative loses {m(-tot(c, 'net_profit'))}: GIF at 35 delegates does not cover the year's fixed costs.

## 2. By quarter

""" + table(["Scenario", "Line", "Q1", "Q2", "Q3", "Q4"], qrows) + f"""
Q1–Q2 lose money in every scenario: costs run before GIF revenue is recognised in July. GIF instalments arrive as cash from January (base cash in Jan–Jun about {m(sum(R[b]['lines']['cash_gif_in'][:6]))}), but that is delegates' money for July. Treat it as restricted until delivery.

## 3. Elco AI on its own (separate company)

| | Conservative | Base | Ambitious |
|---|---|---|---|
| Revenue | {m(R[c]['company']['elco_revenue'])} | {m(R[b]['company']['elco_revenue'])} | {m(R[a]['company']['elco_revenue'])} |
| Contribution | {m(R[c]['company']['elco_contribution'])} | {m(R[b]['company']['elco_contribution'])} | {m(R[a]['company']['elco_contribution'])} |
| Direct opex | {m(R[c]['company']['elco_direct_opex'])} | {m(R[b]['company']['elco_direct_opex'])} | {m(R[a]['company']['elco_direct_opex'])} |
| Operating result | {m(R[c]['company']['elco_operating_result'])} | {m(R[b]['company']['elco_operating_result'])} | {m(R[a]['company']['elco_operating_result'])} |

## 4. Bottlenecks

1. **GIF concentration:** about {round(100*(tot(b,'rev_gif_s27')+tot(b,'rev_gif_sponsor')+tot(b,'rev_gif_winter'))/tot(b,'total_revenue'))}% of base revenue in one week in July. A visa, venue or safety problem removes most of the year's profit.
2. **Sponsorship:** Rp0 is signed today. The base assumes Rp100M.
3. **Elco conversion:** 0 paid orders today. The 3% first-month conversion is an assumption.
4. **Team pay:** apprentices are Rp0. Manager pay rises from April are proposals (CMP-0008..0027, not approved). Higher pay lowers profit one for one.
5. **No traffic data:** websites have no analytics.

## 5. Founder decisions

- Adopt base as the forecast and Rp1B as the stretch target, or change the target.
- GIF cohort cap and gates (31 Mar, 31 May).
- Founder and manager pay from April (the model uses Rp2M per founder a month, managers Rp300k Jan–Mar then Rp1M).
- Tax basis for both companies with an accountant (TSK-0111).

## 6. Assumptions (all of them)

Evidence: A actual · C confirmed price or decision · E estimate from evidence · P proposal · F founder target.

""" + table(["Assumption", "Unit", "Conservative", "Base", "Ambitious", "Evidence", "Basis"], assum)

# ── 6–8. KPI frameworks ───────────────────────────────────────────────────────────────────────────────────────────
intro_kpi = "How KPIs work in Company OS (`/os/kpis`). Each KPI has a definition, formula, baseline, targets per year, quarter and month, a forecast, the data source, the responsible division, who logs actuals, progress and status. Status is ≥ 90% on track, ≥ 70% at risk, otherwise off track. Who edits: founders edit organisation and project KPIs; each division's manager edits their own department's KPIs; every baseline or target change needs a reason and is kept in the change history; target changes go into the weekly update. Target basis: Founder target, Approved (earlier recorded decision), Proposed (to confirm), Manager-set, Derived (from the plan or model). No individual targets.\n\n"
org = [k for k in KP if k["tier"] == "organization"]
DOCS["06 Organizational KPI Framework 2027"] = HEAD + "# Organizational KPI Framework 2027\n\n" + intro_kpi + kpi_table(org) + \
    "Finance KPIs are Confidential (founders only). Monthly targets for every KPI are in Company OS.\n"
txt = "# Project KPI Framework 2027\n\n" + intro_kpi
for pid, pn in PRJ.items():
    txt += f"## {pn} ({pid})\n\n" + kpi_table([k for k in KP if k["tier"] == "project" and k["project"] == pid])
DOCS["07 Project KPI Framework 2027"] = HEAD + txt
txt = "# Department KPI Framework 2027\n\n" + intro_kpi + "Department targets are **Proposed**. Each manager confirms or changes them by 15 January (assignment in each division's task list).\n\n"
for d in ["DIV-02", "DIV-05", "DIV-06", "DIV-03", "DIV-10", "DIV-04", "DIV-08", "DIV-09"]:
    rows = [k for k in KP if k["tier"] == "department" and k["division"] == d and k["group"] != "Channels"]
    if rows:
        txt += f"## {DIVN[d]}\n\n" + kpi_table(rows)
txt += "## Channels (Growth with Marketing)\n\n" + kpi_table([k for k in KP if k["group"] == "Channels"])
DOCS["08 Department KPI Framework 2027"] = HEAD + txt

# ── 9. Resource and workload ────────────────────────────────────────────────────────────────────────────────────
DOCS["09 Resource and Workload Plan Q1 2027"] = HEAD + """# Resource and Workload Plan (Q1 2027, division level)

**Scope:** division-level only. Managers decide who does what. No individual targets or OKRs.

## 1. Capacity [FACT, 20 Dec 2026]

| Division | Manager | Apprentices (active + invited) | Roles |
|---|---|---|---|
| Operations | Ren | 6 + 2 | Project Manager, Delegate Experience |
| Growth | Didi | 3 + 2 | Social Growth, KOL/UGC |
| Creative | Mojo | 5 | Graphic Designers |
| People | Yasmine | 4 + 1 | People Development and Branding |
| Business | Shafira | 4 + 4 | Corporate, Media, Academic Partnerships |
| Marketing | Acha | 2 + 2 | Content Writer and Creator |
| Finance, Legal | — | 0 | Founders cover |

Apprenticeships end 16 Jan 2027. From 17 Jan, capacity depends on the continuation decision (People, 12 Jan).

## 2. Load by division (open tasks with a due date in Q1, plus new plan assignments)

| Division | Existing Q1 load (main items) | New 2027-plan assignments | Balance |
|---|---|---|---|
| Operations | GIF (about 120 tasks across 2027), Elcourse cohorts, Step Up calendar, Circle calendar | KPI confirmation, Step Up Cohort 1 delivery, Q1 review | Heaviest. Keep the new items to delivery that already depends on Ops. |
| Growth | Lead ramp, ambassadors, weekly snapshots, Q1 growth reviews | KPI and channel baselines, monthly channel KPI logging, Q1 review | Heavy. Paid ads stay with Arba. |
| Business | Partner kit and sessions, campus pilots, templates (overdue) | KPI confirmation, partner sessions Feb–Mar, Global Internship shortlist, Q1 review | Medium. Clear the overdue templates first. |
| Marketing | January calendar, Step Up campaign, webinar series, Elco pillars | KPI confirmation, Q2 campaign calendar, Q1 review | Medium. |
| Creative | Elco visual kit, Step Up visuals, Elcourse poster | KPI confirmation, capacity plan, Q1 review | Medium. The capacity plan protects it. |
| People | Training, apprentice timeline, Circle story intake and onboarding | KPI confirmation, apprentice continuation, pulse, Q1 review | Medium. |

Nothing new is due before 8 Jan for apprentice teams. KPI confirmation is due 15 Jan. Review packs are due 27 Mar.

## 3. Recurring responsibilities

Weekly update (founders, Monday). Growth snapshot (Growth, Monday). Weekly Operating Review (Operations, Friday). Monthly KPI actuals (each manager, by the 5th). Monthly close (founders, by the 10th). Quarterly review packs (each manager).
"""

# ── 10. Risk register ─────────────────────────────────────────────────────────────────────────────────────────
risks = [("R-01", "GIF under-sells (fewer than 40 paid by 31 May)", "High", "High", "Gates on 31 Mar and 31 May; delivery spend released only after Gate 1", "Ops / Founders"),
         ("R-02", "June user targets missed (channels underdeliver)", "High", "High", "OD-0049 checkpoints and stop rule; reallocate budget monthly", "Growth"),
         ("R-03", "Profit target missed (base Rp388M)", "High", "High", "Lever plan; quarterly reforecast", "Founders"),
         ("R-04", "Promising placements, scores or outcomes we can't deliver", "Medium", "High", "Legal review before Global Internship sales; claims checklist", "Business / Legal"),
         ("R-05", "Inter-company mixing (IELSco and Elco data, money, promotions)", "Medium", "High", "Separate ledgers; written basis for bundles; consent for data", "Founders"),
         ("R-06", "Apprentice capacity drops after 16 Jan", "High", "Medium", "Continuation decision by 12 Jan; division-level assignments", "People"),
         ("R-07", "Personal data of minors (Circle, GIF high schoolers)", "Medium", "High", "Consent and guardian rules; restricted access", "People / Legal"),
         ("R-08", "Elco paid conversion stays at 0", "Medium", "Medium", "Placement test funnel; price tests; B2B pilots", "Growth"),
         ("R-09", "No website analytics", "High", "Low", "Turn on Vercel Web Analytics (decision)", "Founders"),
         ("R-10", "Email deliverability (Hostinger limits) during ramps", "Medium", "Medium", "Batches; F-4 decision on the mail plan; Resend for opted-in", "Arba"),
         ("R-11", "Ramadan and Eid lower February–March activity", "High", "Low", "Lighter, evening sessions; plan around 8 Feb–10 Mar", "Marketing / Ops"),
         ("R-12", "Founder bandwidth (many tasks owned by Arba)", "High", "Medium", "Weekly update; delegate to managers; decisions batched", "Founders"),
         ("R-13", "Vercel preview deployments blocked on PR #145 ('Account is blocked')", "Medium", "Medium", "Check the Vercel account; production deploys from main still worked on 20 Dec", "Arba")]
DOCS["10 Risk Register 2027"] = HEAD + "# Risk Register 2027\n\nLive risks also go into Company OS (Risks). Reviewed at every quarterly review.\n\n" + \
    table(["ID", "Risk", "Likelihood", "Impact", "Mitigation", "Owner"], risks)

# ── 11. Quarterly review framework ──────────────────────────────────────────────────────────────────────────────
DOCS["11 Quarterly Review Framework"] = HEAD + """# Quarterly Review Framework

**Dates:** Q1 29 Mar–2 Apr · Q2 28 Jun–2 Jul · Q3 27 Sep–1 Oct · Q4 13–17 Dec (Company OS timeline WS11).

## Before the review (each manager, 3 working days before)

One page per division, linked in the division's "Q1 review pack" assignment:
1. KPI table: actual vs target and status, from KPIs → Departments (save the snapshot).
2. What was delivered (links), and what slipped and why.
3. Capacity used versus available. Who joined and who left (counts, not names).
4. Up to three proposals for next quarter: what, why, cost, and which KPI it moves.

## Founders prepare

Organisation and project KPI snapshot. Profit reforecast against Rp1B with the levers. Risk register update. Decisions needed.

## The review (90 minutes)

1. Organisation KPIs and the profit gap (20 min).
2. Projects (5 × 8 min).
3. Divisions: only items off track or needing a decision (20 min).
4. Decisions and next quarter's priorities (10 min).

## After

Decisions recorded in Company OS (OD). Target changes made with reasons, which feed the weekly update. Next quarter's division assignments created. Everything is published in the next Monday's weekly update.
"""

# ── 12. December founder report ─────────────────────────────────────────────────────────────────────────────────
DOCS["12 December 2026 Founder Activity and Decision Report"] = HEAD + """# December 2026 Founder Activity and Decision Report

Covers 1–21 Dec 2026, from Company OS records (decisions, tasks, change history, documents). Facts only. Proposals are marked.

## 1. Decisions recorded [FACT]

| ID | Decision | Status |
|---|---|---|
| OD-0037 | F-1 one IELSco re-permission email to 3,419 relationship contacts | Approved |
| OD-0038 | F-2 Elco Q1 pain point: "I need a provable English level or score" | Approved |
| OD-0039 | F-3 user targets dated 31 Dec 2027 | Superseded by OD-0048 |
| OD-0040 | F-4 confirm the Hostinger mail plan | **Still proposed** |
| OD-0041 | F-5 first-touch UTM and referral code on sign-up | Approved (PR #140 shipped) |
| OD-0042 | Release approval 19 Dec: 16 pull requests to production | Approved |
| OD-0043–0045 | Elco content English-only; one voice; strict creative gate | Approved |
| OD-0046 | MKT-0003 carousel and MKT-0004 reel approved | Approved |
| OD-0047 | Q1 direction: two separate B2C engines | Approved |
| OD-0048 | 35,000 IELSco / 5,000 Elco by 30 Jun 2027 | Approved |
| OD-0049 | June 2027 Channel Plan and budget (Rp8M now, up to Rp48.5M with gates) | Approved |
| OD-0050 | Product name "Elcourse: Live English Classes (A1–C1)" | Approved |
| OD-0051 | GIF Summer 2027 runs 6 days, 5 nights (27 Jul–1 Aug) | Recorded 20 Dec |
| New (21 Dec) | 2027 founder targets; Step Up as fifth project; KPI editing rules | Recorded as approved (founder directive) |
| New (21 Dec) | Adopt the 2027 Company Plan v1.0 | **Proposed** |

## 2. What was built and shipped [FACT]

Q1 2027 Growth Plan (DOC-0174) and June Channel Plan (DOC-0175). Step Up platform (switches off). Elcourse rename (PR #143, #144). Sign-up attribution (PR #140). Apprentice workspaces (PR #141). 2027 KPI framework and weekly update (PR #145, awaiting production migration approval).

## 3. Reviews done on the founder's behalf (21 Dec)

- TSK-0270 (Circle next cohort, Yasmine): revision requested, 7 points (budget fit, date options, roles, minors, inter-company premium).
- TSK-0283 (tutor rates, Ren): revision requested, 8 points (rate options, One rate, session length, class minimum, cashback).
- TSK-0355 and TSK-0356 (Farrel, due 16 Dec, no description): status check comment. Nothing changed.

## 4. Open founder decisions

1. Adopt the 2027 plan: base as forecast, Rp1B as stretch target, proposed department targets (by 8 Jan).
2. Apply the production migrations for PR #145, then merge.
3. Step Up SU-DEC-004..010 and go/no-go (8 Jan).
4. Tutor rates after the TSK-0283 revision (15 Jan).
5. Elco pilot price: decided 24 Dec (OD-0112, Rp49k a student for the first cohort).
6. Compensation proposals CMP-0008..0027.
7. GIF cohort cap and gates (31 Mar, 31 May).
8. F-4 Hostinger plan.
9. Turn on Vercel Web Analytics.
10. Global Internship legal review; Circle premium inter-company basis.
11. Name the sessions lead for February (TSK-0439 is blocked on this).
12. Fiscal year and accountant (TSK-0108, TSK-0111).
"""

# ── Project plans ──────────────────────────────────────────────────────────────────────────────────────────────
def proj_doc(pid, name, body):
    ks = [k for k in KP if k["tier"] == "project" and k["project"] == pid]
    return HEAD + f"# {name}: 2027 Project Plan\n\n" + body + "\n## KPIs (live in Company OS → KPIs → Projects)\n\n" + kpi_table(ks)


DOCS["P1 IELS Circle 2027 Project Plan"] = proj_doc("PRJ-0032", "IELS Circle", f"""**Identity:** free English speaking community for young people in Southeast Asia (independent community stream). Lead: People (Yasmine). Company OS PRJ-0032.

**2027 strategy.** Keep Circle free. Make it the warm entry point for every paid product. Run cohorts with a published host roster. Collect consented member stories every month. Measure attendance, not followers.

**Plan.**
- Q1: next cohort proposal revised (TSK-0270), session calendar Jan–Mar (TSK-0271), story intake (TSK-0272), onboarding flow (TSK-0273).
- Q2: next cohort runs; campus and country pilot (TSK-0274); GIF applicant education (TSK-0275).
- Q3–Q4: alumni and GIF delegates join Circle.

**Budget [FACT]:** BUD-0006 Rp4M for Jan–Aug (about Rp500k a month). A premium tier (Rp150k) is a [PROPOSAL]. It needs an inter-company basis if it includes Elco.

**Synergies:** referrals into Step Up, Elcourse and GIF (tracked KPI). Stories feed IELSco marketing.

**Risks:** minors' data and consent; volunteer host fatigue.
""")
DOCS["P2 Global Impact Fellowship 2027 Project Plan"] = proj_doc("PRJ-0033", "Global Impact Fellowship Summer 2027", f"""**Identity:** international programme, 27 Jul–1 Aug 2027, 6 days and 5 nights (OD-0051). Lead: Operations (Ren). Company OS PRJ-0033 (about 120 tasks, WS10).

**Status [FACT]:** 3 paid (Super Early Bird deposits USD 436), 1 awaiting payment, 14 drafts, 1 withdrawn. Budgets approved: pre-gate Rp20M; delivery Rp497.6M after Gate 1.

**2027 strategy.** Sell Self-Funded places first. Sign sponsors for Fully Funded places. Gate spending on paid delegates.

**Gates [PROPOSAL]:** Gate 1 on 31 Mar (≥ 20 paid and a credible sponsor pipeline, or reduce scope). Gate 2 on 31 May (final size, venue, sponsors).

**Revenue (model):** base fees Rp854M plus Rp100M sponsorship. Ambitious Rp929M plus Rp362M. GIF Winter 2027 is a [PROPOSAL], decided after Summer.

**Synergies:** account-first funnel grows IELSco users (about 4,000 in the June plan). Alumni go to Circle, Step Up and Elco (with consent).

**Risks:** concentration (about 70% of base revenue), visas, safety of minors, partner reliability.
""")
DOCS["P3 Elco AI 2027 Project Plan"] = proj_doc("PRJ-0037", "Elco AI", f"""**Identity:** AI English practice and test-prep app (www.elcoai.com), PT Elco Edukasi Berkah Indonesia, separate from IELSco. Independent AI product. Company OS PRJ-0037.

**Status [FACT]:** 92 verified users, 0 paid production orders, /toefl-itp live, 17k views in 30 days on @elco.ai.

**Targets [DECISION]:** 5,000 users by 30 Jun, 15,000 by 31 Dec. Path from DOC-0175.

**Plan.**
- Q1: bio link to the placement test (TSK-0415); "know your level" Reels and creators; 2 campus exit-test pilot proposals at Rp49k a student (OD-0112); in-product card from IELSco (TSK-0443).
- Q2: 6 campus pilots; paid test Rp3M.
- H2: subscription conversion and B2B renewals.

**Revenue (model):** base Rp103M (B2C Rp55M, B2B Rp47M). Ambitious Rp398M.

**Rules:** English-only content (OD-0043). No Elco promotion in IELSco email. Data shared only with consent. Separate books.

**Risks:** conversion unknown; exam content rights; separate data needs an aggregate feed to Company OS (TSK-0280).
""")
DOCS["P4 Elcourse 2027 Project Plan"] = proj_doc("PRJ-0038", "Elcourse: Live English Classes (A1–C1)", f"""**Identity:** IELSco's live English classes: Collective, Studio and One (name: OD-0050). IELSco product ecosystem. Lead: Operations (Ren). Company OS PRJ-0038.

**Status [FACT]:** checkout live; no cohort with a schedule yet; first payment not yet verified (TSK-0286); tutor-rate proposal sent back for revision (TSK-0283).

**Plan.**
- Q1: decide tutor rates (15 Jan); first Collective and Studio cohorts (TSK-0285); onboard tutors (TSK-0284); campaign only after a cohort exists (TSK-0287); weekly lead-to-enrolment report (TSK-0288).
- Q2: intake after Eid; school partner classes.
- H2: grow to 100 (base) or 250 (ambitious) active students.

**Revenue (model):** base Rp179M, ambitious Rp427M. Budget BUD-0005 Rp6M.

**Rules:** never open a class below 5 paid students. Unit economics checked against the tutor rate.
""")
DOCS["P5 Step Up Global Internship 2027 Project Plan"] = proj_doc("PRJ-0043", "Step Up: Global Internship", f"""**Identity:** English for careers and internship readiness, plus a Global Internship placement track. Fifth portfolio project from 20 Dec 2026 [DECISION]. IELSco product ecosystem. Lead: Operations. Company OS PRJ-0043 (renamed from "Step Up · English for Careers & Internship Readiness Programme").

**Status [FACT]:** packages Starter Rp100k, Professional Rp200k, Elite Rp500k (proposals SU-DEC-004). Cohort SU-2027-01: 1–28 Feb, registration 10–29 Jan, capacity 80, minimum 20. All switches off; 0 registrations.

**Plan.** Four cohorts: Feb, May, Aug, Nov.
- Global Internship track: legal review and first host agreements by 30 Apr. No sales or promises before then [PROPOSAL].
- First placements are planned with Cohort 3 (Aug).

**Revenue (model):** cohorts base Rp26M (40 per cohort), ambitious Rp54M (80). Global Internship base Rp37.5M, ambitious Rp150M.

**Synergies:** Circle members get early access. Graduates go to Elcourse One and GIF.

**Risks:** placement promises (internal outcome KPI only, never advertised); Cohort 1 timing overlaps GIF and Ramadan.
""")

# ── Cleanup and names report ──────────────────────────────────────────────────────────────────────────────────
DOCS["13 Overdue and Data Cleanup Report (21 Dec 2026)"] = HEAD + """# Overdue and Data Cleanup Report (21 Dec 2026)

Rule: nothing is marked Done without evidence, and no manager's decision is overwritten. Items were reviewed, commented on or listed.

## 1. Reviews done

| Task | Owner | Action |
|---|---|---|
| TSK-0270 Next Circle cohort | Yasmine | Revision requested (7 points). Owner notified. |
| TSK-0283 Tutor rates and session length | Ren | Revision requested (8 points). Owner notified. |
| TSK-0355 Review Growth Plan for ELCO & ELCOURSE (due 16 Dec, no description) | Farrel | Status check comment; no change |
| TSK-0356 Review IELS Circle Event Plan (due 16 Dec, no description) | Farrel | Status check comment; no change |

## 2. Overdue open tasks (due before 21 Dec)

| Task | Owner | Due | Status | Note |
|---|---|---|---|---|
| TSK-0260 Improvement report: People | Yasmine | 18 Dec | In Progress | Ask for a date |
| TSK-0258 Improvement report: Creative | Mojo | 18 Dec | In Progress | Ask for a date |
| TSK-0267 Partnership pipeline framework | Shafira | 18 Dec | In Progress | Revision was requested 9 Dec |
| TSK-0290..0294 Approach templates (5) | Shafira | 18 Dec | In Progress | **Inconsistent:** filed under Operations (DIV-02) though owned by Business. Move to DIV-06 if Shafira agrees. |
| TSK-0107 Research NUS, UTM, PSU | Shafira | 18 Dec | Backlog | Re-date or cancel |
| TSK-0277 KOL/UGC shortlist for Elco | Didi | 18 Dec | Ready | Not started |
| TSK-0276 Propose Elco 2027 targets | Didi | 19 Dec | Ready | Founder targets now set (15,000). Use it to propose paying-user and MRR targets. |
| TSK-0367 Elcourse product facts to Marketing | Ren | 19 Dec | Ready | Blocks the Elcourse poster |
| TSK-0381 Sheet calendar to OS | Didi | 20 Dec | Ready | |
| TSK-0370 Elcourse poster brief | Acha | 20 Dec | Ready | |

## 3. In Review without a submission

TSK-0404, TSK-0432 and TSK-0412 (all Arba) are In Review but have no submission record. TSK-0412 shipped in PR #140, so mark it done with that link. Submit the documents for the other two, or move them back to In Progress.

## 4. Blocked

TSK-0081 and TSK-0341 have no blocker text (add one or close). TSK-0439 is waiting for a sessions lead (founder). TSK-0419 is waiting for pilot price A-06. TSK-0435, 0436 and 0440 are waiting for F-5: PR #140 is merged, so check it is live and unblock them.

## 5. Other checks

7 open tasks have no due date. No open task is missing an owner. No exact duplicate titles. Timeline conflict: legacy TL-051 "GIF 2027 event (seven days)" on 11 Jul conflicts with WS10 TL-128 (27 Jul–1 Aug) and OD-0051 (6 days). Mark TL-051 superseded (founder or Operations).

## 6. Member directory standardization

Display names in Company OS (os_people) are tidied by the new migration: double spaces collapsed, and all-capitals or all-lower-case names title-cased. Mixed case is kept as typed. Emails, usernames, IDs and account names are not changed.

| Person | Before | After |
|---|---|---|
| PPL-0017 | cantik julaizanedi | Cantik Julaizanedi |
| PPL-0018 | christine hamdani | Christine Hamdani |
| PPL-0022 | ELSADIAN HANA SASMAYA | Elsadian Hana Sasmaya |
| PPL-0026 | RIZKYKA AYUDIA APSARI | Rizkyka Ayudia Apsari |
| PPL-0035 | FIDYAH CAHYANING HAYATI | Fidyah Cahyaning Hayati |
| PPL-0014 | Ida Ayu··Divya Intan Vamanadevi (double space) | Ida Ayu Divya Intan Vamanadevi |
| PPL-0042 | Noru Raihan··Ibrahimmovic (double space) | Noru Raihan Ibrahimmovic |

Not changed, to check with the person: PPL-0034 "Fatimah HI" (HI may be initials). Website account names (public.users) differ from the directory for 15 people, for example "renitakeis" or "Akun utama Heze". Those are names people chose for their own accounts, so they are left as they are.
"""

for name, body in DOCS.items():
    open(os.path.join(OUT, name + ".md"), "w").write(body)
print(len(DOCS), "documents written to", OUT)
