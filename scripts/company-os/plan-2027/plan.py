#!/usr/bin/env python3
"""Generate the 2027 Company Plan seed migration for Company OS.

Reads the financial model output (model.py → model.json) and writes an idempotent SQL migration with:
  - organisation, project, department and channel KPIs (existing KPIs are reused, never duplicated) with year, quarter
    and month targets (target = the path the founders set or approved; forecast = the base scenario of the model);
  - Step Up: Global Internship as the fifth portfolio project, and the HQ project "2027 Company Plan";
  - timeline items for the 2027 master timeline (new workstreams WS11–WS15, GIF gates added to WS10);
  - division-level Q1 2027 assignments (owner = division manager, no individual PICs);
  - the founder decisions from the 20 Dec 2026 directive, and the proposals that still need founder approval;
  - drafts for the first weekly update (a founder publishes them);
  - member-name tidying in os_people (display names only).

Usage: python3 plan.py <model.json> <out.sql>
Labels: every target carries a basis (Founder target, Approved, Proposed, Derived). Nothing here is an actual.
"""
import json
import sys

MODEL = json.load(open(sys.argv[1]))["results"]
OUT = sys.argv[2]
BASE, AMB = MODEL["base"]["lines"], MODEL["ambitious"]["lines"]
MONTHS = [f"2027-{m:02d}" for m in range(1, 13)]


def q(s):
    return "null" if s is None else "'" + str(s).replace("'", "''") + "'"


def num(x):
    return "null" if x is None else (str(int(round(x))) if abs(x) >= 100 or float(x).is_integer() else f"{x:.2f}")


def add(a, b):
    return [x + y for x, y in zip(a, b)]


def minus(a, b):
    return [x - y for x, y in zip(a, b)]


# ── Paths ──────────────────────────────────────────────────────────────────────────────────────────────────────────
# Jan–Jun: the approved June 2027 Channel Plan (DOC-0175, OD-0049). Jul–Dec: straight line to the founder's 31 Dec
# targets (Derived). The Dec values are the founder targets of 20 Dec 2026.
IEL_PATH = [3070, 7570, 14070, 21070, 28070, 35000, 37500, 40000, 42500, 45000, 47500, 50000]
IEL_NEW = [2500, 4500, 6500, 7000, 7000, 6930, 2500, 2500, 2500, 2500, 2500, 2500]
ELC_PATH = [390, 940, 1740, 2740, 3840, 5000, 6670, 8330, 10000, 11670, 13330, 15000]
ELC_NEW = [300, 550, 800, 1000, 1100, 1160, 1670, 1660, 1670, 1670, 1660, 1670]
PATH_BASIS = ["Approved"] * 5 + ["Founder target"] + ["Derived"] * 5 + ["Founder target"]


def path_targets(path, basis=PATH_BASIS):
    return {m: (v, b) for m, v, b in zip(MONTHS, path, basis)}


def monthly(vals, basis):
    return {m: (v, basis) for m, v in zip(MONTHS, vals)}


def flat(v, basis, months=MONTHS):
    return {m: (v, basis) for m in months}


# ── KPI catalogue ──────────────────────────────────────────────────────────────────────────────────────────────────
# Each KPI: key, reuse (existing id or None), tier, company, division, project, name, definition, formula, unit,
# measure (level/flow/rate), direction, frequency, source, responsible division, update owner, sensitivity, auto source,
# baseline (value, date, note), group, link to the business, targets {period: (value, basis)}, forecast {period: value},
# year (value, basis) override, quarters {Qn: (value, basis)} override.
K = []


def kpi(key, name, **kw):
    d = dict(key=key, name=name, reuse=None, tier="organization", company="HQ", division=None, project=None, definition=None,
             formula=None, unit="Count", measure="level", direction="higher", frequency="Monthly", source=None,
             resp=None, owner=None, sens="Internal", auto=None, baseline=None, group=None, link=None, targets={},
             forecast={}, year=None, quarters={})
    d.update(kw)
    K.append(d)


F, A, P, D, MS = "Founder target", "Approved", "Proposed", "Derived", "Manager-set"
ARBA, FARREL, DIDI, SHAFIRA, MOJO, YASMINE, REN, ACHA = (f"PPL-000{i}" for i in range(1, 9))

# Organisation ---------------------------------------------------------------------------------------------------------
kpi("org.iel_users", "IELSco registered users (verified)", reuse="KPI-0069", company="IEL", division="DIV-03", group="Users",
    definition="Verified IELSco website accounts at the end of the period. Excludes internal and test accounts. Historical audiences (28,000+) are not counted.",
    formula="count(auth.users) excluding @ielsco.com, @elcoai.com, test, example and plus-addressed emails", source="IELSco Supabase auth.users (automatic)",
    resp="DIV-03", owner=DIDI, auto="iel_registered_users", baseline=(575, "2026-12-20", "Audited 20 Dec 2026: 578 raw, 575 verified."),
    link="Every product (GIF, Elcourse, Step Up, Circle) sells to registered IELSco users.", targets=path_targets(IEL_PATH),
    forecast=dict(zip(MONTHS, BASE["iel_users"])), year=(50000, F), quarters={"Q2": (35000, F)})
kpi("org.iel_new_users", "IELSco new registered users", company="IEL", division="DIV-03", group="Users", measure="flow",
    definition="New verified IELSco accounts created in the month.", formula="Accounts created in the month (same exclusions).",
    source="IELSco Supabase auth.users (automatic)", resp="DIV-03", owner=DIDI, auto="iel_new_users",
    baseline=(172, "2026-12-20", "Last 30 days to 20 Dec 2026."), link="Monthly pace needed for the 35,000 and 50,000 targets.",
    targets=monthly(IEL_NEW, A) | {m: (v, D) for m, v in zip(MONTHS[6:], IEL_NEW[6:])}, forecast=dict(zip(MONTHS, BASE["iel_new_users"])))
kpi("org.elco_users", "Elco AI registered users (verified)", reuse="KPI-0073", company="ELC", division="DIV-03", group="Users",
    definition="Verified Elco AI accounts at the end of the period, from Elco's own database (a separate company). Historical 1,000+ is not counted.",
    formula="count(auth.users) in the Elco project, same exclusions", source="Elco Supabase (entered by Growth every Monday until a feed exists, TSK-0280)",
    resp="DIV-03", owner=DIDI, baseline=(92, "2026-12-20", "Audited 20 Dec 2026: 94 raw, 92 verified."),
    link="Elco revenue depends on registered learners converting to paid plans.", targets=path_targets(ELC_PATH),
    forecast=dict(zip(MONTHS, BASE["elco_users"])), year=(15000, F), quarters={"Q2": (5000, F)})
kpi("org.elco_new_users", "Elco AI new registered users", company="ELC", division="DIV-03", group="Users", measure="flow",
    definition="New verified Elco accounts created in the month.", source="Elco Supabase (entered weekly by Growth)", resp="DIV-03", owner=DIDI,
    baseline=(32, "2026-12-20", "Last 30 days to 20 Dec 2026."), targets=monthly(ELC_NEW, A) | {m: (v, D) for m, v in zip(MONTHS[6:], ELC_NEW[6:])},
    forecast=dict(zip(MONTHS, BASE["elco_new_users"])))
kpi("org.iel_mau", "IELSco monthly active users", reuse="KPI-0071", company="IEL", division="DIV-03", group="Engagement",
    definition="Verified accounts that signed in during the last 30 days.", source="IELSco Supabase auth.users.last_sign_in_at (automatic)",
    resp="DIV-03", owner=DIDI, auto="iel_signins_30d", baseline=(205, "2026-12-20", "Signed in during the 30 days to 20 Dec 2026."),
    link="Guards against empty growth: registered users who never return do not buy.",
    targets={m: (round(v * 0.15, -1), P) for m, v in zip(MONTHS, IEL_PATH)})
kpi("org.elco_mal", "Elco monthly active learners", reuse="KPI-0076", company="ELC", division="DIV-03", group="Engagement",
    definition="Elco learners with at least one practice session in the last 30 days.", source="Elco Supabase (entered by Growth)", resp="DIV-03", owner=DIDI,
    baseline=(39, "2026-12-20", "Signed in during the 30 days to 20 Dec 2026 (proxy until practice events are counted)."),
    targets={m: (round(v * 0.2, -1), P) for m, v in zip(MONTHS, ELC_PATH)})
kpi("org.iel_optins", "IELSco marketing opt-ins", reuse="KPI-0072", company="IEL", division="DIV-03", group="Engagement",
    definition="IELSco users who gave marketing consent (the only people we email about offers).", source="public.users.marketing_consent (automatic)",
    resp="DIV-03", owner=DIDI, auto="iel_marketing_optins", targets={m: (round(v * 0.2, -1), P) for m, v in zip(MONTHS, IEL_PATH)})
group_rev_t, group_rev_f = AMB["total_revenue"], BASE["total_revenue"]
elc_rev_t, elc_rev_f = add(AMB["rev_elco_b2c"], AMB["rev_elco_b2b"]), add(BASE["rev_elco_b2c"], BASE["rev_elco_b2b"])
kpi("org.revenue", "Group revenue (recognised, IELSco + Elco)", group="Finance", measure="flow", unit="IDR", division="DIV-08", sens="Confidential",
    definition="Revenue recognised in the month for both companies (programme fees when delivered, subscriptions monthly). Not cash, not contracts.",
    formula="Sum of revenue lines in the 2027 financial model; actuals from the Finance ledger.", source="Finance ledger (os_fin_transactions) and Midtrans, monthly close",
    resp="DIV-08", owner=ARBA, link="Drives the Rp1B net profit target.", targets=monthly(group_rev_t, D), forecast=dict(zip(MONTHS, group_rev_f)))
kpi("org.revenue_iel", "IELSco revenue (recognised)", company="IEL", group="Finance", measure="flow", unit="IDR", division="DIV-08", sens="Confidential",
    definition="PT English Space Berkah Indonesia revenue recognised in the month.", source="Finance ledger, monthly close", resp="DIV-08", owner=ARBA,
    targets=monthly(minus(group_rev_t, elc_rev_t), D), forecast=dict(zip(MONTHS, minus(group_rev_f, elc_rev_f))))
kpi("org.revenue_elc", "Elco AI revenue (recognised)", company="ELC", group="Finance", measure="flow", unit="IDR", division="DIV-08", sens="Confidential",
    definition="PT Elco Edukasi Berkah Indonesia revenue recognised in the month (B2C plans and B2B pilots).", source="Elco Midtrans and Finance ledger",
    resp="DIV-08", owner=ARBA, targets=monthly(elc_rev_t, D), forecast=dict(zip(MONTHS, elc_rev_f)))
kpi("org.gross_profit", "Group gross profit", group="Finance", measure="flow", unit="IDR", division="DIV-08", sens="Confidential",
    definition="Revenue minus direct delivery costs (venue, tutors, payment fees, partner incentives).", source="Finance ledger, monthly close",
    resp="DIV-08", owner=ARBA, targets=monthly(AMB["gross_profit"], D), forecast=dict(zip(MONTHS, BASE["gross_profit"])))
kpi("org.net_profit", "Group net profit", group="Finance", measure="flow", unit="IDR", division="DIV-08", sens="Confidential",
    definition="Gross profit minus operating costs (team, platform, marketing, events, admin, contingency) and tax. Founder target: Rp1,000,000,000 in 2027.",
    formula="Net profit = gross profit − opex − tax (model.py).", source="Finance ledger, monthly close", resp="DIV-08", owner=ARBA,
    link="The founders' 2027 profit target. Base forecast Rp388M: the gap is shown, not hidden.",
    targets=monthly(AMB["net_profit"], D), forecast=dict(zip(MONTHS, BASE["net_profit"])), year=(1_000_000_000, F))
kpi("org.net_cash", "Group net cash flow", group="Finance", measure="flow", unit="IDR", division="DIV-08", sens="Confidential",
    definition="Cash received minus cash paid in the month (GIF instalments arrive before the July programme).", source="Bank statements, monthly close",
    resp="DIV-08", owner=ARBA, targets=monthly(AMB["net_cash_flow"], D), forecast=dict(zip(MONTHS, BASE["net_cash_flow"])))
kpi("org.contracted", "New contracted value (B2B, sponsorship, institutions)", group="Finance", measure="flow", unit="IDR", division="DIV-06", sens="Confidential",
    definition="Value of agreements signed in the month (sponsors, campus pilots, institutional contracts). Counted when signed, not when paid.",
    source="Partnerships and agreements in Company OS (os_agreements)", resp="DIV-06", owner=SHAFIRA,
    targets={}, quarters={"Q1": (25_000_000, P), "Q2": (150_000_000, P), "Q3": (100_000_000, P), "Q4": (100_000_000, P)}, year=(375_000_000, P))
kpi("org.active_partners", "Active partner campuses and organisations", group="Partnerships", company="IEL", division="DIV-06",
    definition="Partners that co-hosted at least one session or campaign in the last 90 days.", source="Company OS Partnerships", resp="DIV-06", owner=SHAFIRA,
    targets={"2027-03": (30, A), "2027-06": (60, A), "2027-12": (80, P)})
kpi("org.overdue", "Overdue open tasks", reuse="KPI-0001", direction="lower", group="Execution", source="Company OS tasks (automatic)", auto="os_overdue_tasks",
    resp="DIV-02", owner=REN, targets=flat(10, P))
kpi("org.ontime", "On-time task completion (last 30 days)", reuse="KPI-0002", unit="%", measure="rate", group="Execution", source="Company OS tasks (automatic)",
    auto="os_ontime_completion_30d", resp="DIV-02", owner=REN, targets=flat(85, P))

# Projects ------------------------------------------------------------------------------------------------------------
# IELS Circle (PRJ-0032)
kpi("prj.circle.active", "Circle active members", tier="project", company="IEL", project="PRJ-0032", group="IELS Circle",
    definition="Members who attended at least one Circle session in the month.", source="Circle attendance (circle tables / session register)",
    resp="DIV-05", owner=YASMINE, measure="flow", targets={"2027-03": (80, P), "2027-06": (150, P), "2027-09": (200, P), "2027-12": (300, P)})
kpi("prj.circle.sessions", "Circle sessions held", tier="project", company="IEL", project="PRJ-0032", group="IELS Circle", measure="flow",
    definition="Circle sessions delivered as scheduled in the month.", source="Circle session calendar (TSK-0271)", resp="DIV-02", owner=REN,
    targets=flat(4, P, MONTHS[1:]))
kpi("prj.circle.stories", "Circle stories published with consent", reuse="KPI-0058", tier="project", company="IEL", project="PRJ-0032", group="IELS Circle",
    measure="flow", resp="DIV-05", owner=YASMINE, source="Story intake and consent form (TSK-0272)", targets=flat(4, MS, MONTHS[1:]))
kpi("prj.circle.referrals", "Circle members referred into paid programmes", tier="project", company="IEL", project="PRJ-0032", group="IELS Circle", measure="flow",
    definition="Circle members who register for GIF, Elcourse or Step Up in the month (referral code or Circle UTM).", source="Sign-up attribution (OD-0041)",
    resp="DIV-05", owner=YASMINE, targets=flat(10, P, MONTHS[1:6]) | flat(20, P, MONTHS[6:]))
kpi("prj.circle.spend", "Circle spend", tier="project", company="IEL", project="PRJ-0032", group="IELS Circle", measure="flow", unit="IDR", direction="lower",
    definition="Cash spent on Circle in the month. Approved budget BUD-0006: Rp4,000,000 Jan–Aug (Rp500,000 a month).", source="Finance ledger",
    resp="DIV-05", owner=YASMINE, targets=flat(500_000, A, MONTHS[:8]))
# GIF Summer 2027 (PRJ-0033)
kpi("prj.gif.applications", "GIF Summer 2027 applications submitted", reuse="KPI-0061", tier="project", company="IEL", project="PRJ-0033", group="GIF",
    source="gif.applications, cohort summer-2027 (automatic)", auto="gif_applications_submitted", resp="DIV-02", owner=REN,
    baseline=(5, "2026-12-20", "4 submitted or paid + 1 withdrawn on 20 Dec; 14 drafts."),
    targets={"2027-01": (40, P), "2027-02": (80, P), "2027-03": (130, P), "2027-04": (180, P), "2027-05": (230, P), "2027-06": (250, P)})
kpi("prj.gif.paid", "GIF Summer 2027 confirmed paid delegates", tier="project", company="IEL", project="PRJ-0033", group="GIF",
    definition="Applications with status confirmed_participant (deposit or full payment received).", source="gif.applications (automatic)", auto="gif_paid_delegates",
    resp="DIV-02", owner=REN, baseline=(3, "2026-12-20", "3 Super Early Bird delegates paid (USD 436 deposits)."),
    targets={"2027-01": (8, A), "2027-03": (20, P), "2027-05": (45, P), "2027-06": (60, P)},
    link="Gate 1 (31 Mar) and Gate 2 (31 May) decide whether delivery spend is released (BUD-0002).")
kpi("prj.gif.cash", "GIF Summer 2027 cash collected", tier="project", company="IEL", project="PRJ-0033", group="GIF", measure="flow", unit="IDR",
    sens="Confidential", division="DIV-08", definition="Delegate payments and sponsor cash received in the month.", source="Midtrans and bank, monthly close",
    resp="DIV-08", owner=ARBA, targets=monthly(AMB["cash_gif_in"], D), forecast=dict(zip(MONTHS, BASE["cash_gif_in"])))
kpi("prj.gif.sponsorship", "GIF sponsorship signed", tier="project", company="IEL", project="PRJ-0033", group="GIF", unit="IDR",
    definition="Sponsorship value signed in writing for GIF Summer 2027 (cash or in-kind at agreed value).", source="Agreements (os_agreements)",
    resp="DIV-06", owner=SHAFIRA, targets={"2027-03": (50_000_000, P), "2027-05": (200_000_000, P), "2027-06": (362_000_000, P)},
    forecast={"2027-06": 100_000_000})
kpi("prj.gif.completion", "GIF delegates completing the programme", reuse="KPI-0067", tier="project", company="IEL", project="PRJ-0033", group="GIF",
    resp="DIV-02", owner=REN, targets={"2027-08": (57, P)}, source="Programme attendance register")
kpi("prj.gif.satisfaction", "GIF delegate satisfaction", tier="project", company="IEL", project="PRJ-0033", group="GIF", unit="Score 1–5", measure="rate",
    definition="Average post-programme rating from delegates.", source="Post-programme survey", resp="DIV-05", owner=YASMINE, targets={"2027-08": (4.5, P)})
# Elco AI (PRJ-0037)
kpi("prj.elco.activation", "Elco activated learners", reuse="KPI-0074", tier="project", company="ELC", project="PRJ-0037", group="Elco AI", unit="%", measure="rate",
    resp="DIV-03", owner=DIDI, source="Elco Supabase (entered by Growth)", targets=flat(40, P))
kpi("prj.elco.habit", "Elco 14-day habit rate", reuse="KPI-0075", tier="project", company="ELC", project="PRJ-0037", group="Elco AI", unit="%", measure="rate",
    resp="DIV-03", owner=DIDI, source="Elco Supabase", targets=flat(30, P))
kpi("prj.elco.paying", "Elco paying customers", reuse="KPI-0051", tier="project", company="ELC", project="PRJ-0037", group="Elco AI", measure="flow",
    definition="Paid Elco orders in the month (B2C).", source="Elco Midtrans", resp="DIV-03", owner=DIDI, baseline=(0, "2026-12-20", "0 paid production orders."),
    targets=monthly([round(x) for x in AMB["elco_paid_orders"]], D), forecast=dict(zip(MONTHS, BASE["elco_paid_orders"])))
kpi("prj.elco.free_to_paid", "Elco free-to-paid conversion", reuse="KPI-0052", tier="project", company="ELC", project="PRJ-0037", group="Elco AI", unit="%",
    measure="rate", resp="DIV-03", owner=DIDI, source="Elco Supabase and Midtrans", targets=flat(4, P), forecast={m: 3 for m in MONTHS})
kpi("prj.elco.pilots", "Elco campus exit-test pilots running", tier="project", company="ELC", project="PRJ-0037", group="Elco AI",
    definition="Campuses whose students practise for the exit test on Elco with a campus code.", source="Elco pilot grants (Elco migrations 041/042)",
    resp="DIV-06", owner=SHAFIRA, targets={"2027-03": (2, A), "2027-05": (6, A), "2027-12": (10, P)})
kpi("prj.elco.b2b_revenue", "Elco B2B revenue", tier="project", company="ELC", project="PRJ-0037", group="Elco AI", measure="flow", unit="IDR", sens="Confidential",
    division="DIV-08", source="Elco ledger", resp="DIV-08", owner=ARBA, targets=monthly(AMB["rev_elco_b2b"], D), forecast=dict(zip(MONTHS, BASE["rev_elco_b2b"])))
# Elcourse (PRJ-0038)
kpi("prj.course.students", "Elcourse active paying students", tier="project", company="IEL", project="PRJ-0038", group="Elcourse",
    definition="Students with a paid, current Elcourse enrolment (Collective, Studio or One) at month end.", source="Elcourse enrolments and payments",
    resp="DIV-02", owner=REN, baseline=(0, "2026-12-20", "No verified paid enrolment yet (TSK-0286)."),
    targets=monthly([round(x) for x in AMB["crs_students"]], D), forecast=dict(zip(MONTHS, BASE["crs_students"])))
kpi("prj.course.revenue", "Elcourse revenue", tier="project", company="IEL", project="PRJ-0038", group="Elcourse", measure="flow", unit="IDR",
    source="Midtrans and ledger", resp="DIV-02", owner=REN, targets=monthly(AMB["rev_course"], D), forecast=dict(zip(MONTHS, BASE["rev_course"])))
kpi("prj.course.conversion", "Elcourse lead-to-enrolment conversion", reuse="KPI-0033", tier="project", company="IEL", project="PRJ-0038", group="Elcourse",
    unit="%", measure="rate", resp="DIV-03", owner=DIDI, source="Weekly lead-to-enrolment report (TSK-0288)", targets=flat(10, P))
kpi("prj.course.completion", "Elcourse completion rate", reuse="KPI-0029", tier="project", company="IEL", project="PRJ-0038", group="Elcourse", unit="%",
    measure="rate", resp="DIV-02", owner=REN, source="Class attendance", targets=flat(80, P))
kpi("prj.course.class_min", "Elcourse classes opened at or above the minimum size", tier="project", company="IEL", project="PRJ-0038", group="Elcourse",
    unit="%", measure="rate", definition="Share of classes started with at least the minimum number of paid students (product rule: never open below 5).",
    source="Class schedule and enrolments", resp="DIV-02", owner=REN, targets=flat(100, P))
# Step Up: Global Internship (PRJ-0043)
kpi("prj.stepup.participants", "Step Up participants per cohort", tier="project", company="IEL", project="PRJ-0043", group="Step Up", measure="flow",
    definition="Paid participants who start a cohort (counted in the cohort's start month).", source="Step Up registrations (step_up tables)",
    resp="DIV-02", owner=REN, baseline=(0, "2026-12-20", "Registration not open; all switches off."),
    targets={m: (v, D) for m, v in zip(MONTHS, AMB["stepup_participants"]) if v} | {"2027-02": (40, P)},
    forecast={m: v for m, v in zip(MONTHS, BASE["stepup_participants"]) if v})
kpi("prj.stepup.revenue", "Step Up revenue", tier="project", company="IEL", project="PRJ-0043", group="Step Up", measure="flow", unit="IDR",
    source="Midtrans and ledger", resp="DIV-02", owner=REN, targets={m: (v, D) for m, v in zip(MONTHS, AMB["rev_stepup"]) if v},
    forecast={m: v for m, v in zip(MONTHS, BASE["rev_stepup"]) if v})
kpi("prj.stepup.opportunities", "Step Up verified opportunities per cohort", tier="project", company="IEL", project="PRJ-0043", group="Step Up", measure="flow",
    definition="Internship or job opportunities verified with the host before the cohort starts.", source="Step Up opportunity list", resp="DIV-06",
    owner=SHAFIRA, targets={"2027-01": (10, A), "2027-04": (15, P), "2027-07": (20, P), "2027-10": (20, P)})
kpi("prj.stepup.completion", "Step Up completion rate", tier="project", company="IEL", project="PRJ-0043", group="Step Up", unit="%", measure="rate",
    source="Step Up attendance", resp="DIV-02", owner=REN, targets={m: (80, P) for m in ("2027-02", "2027-05", "2027-08", "2027-11")})
kpi("prj.stepup.outcomes", "Step Up participants with an interview or placement within 90 days", tier="project", company="IEL", project="PRJ-0043",
    group="Step Up", unit="%", measure="rate", definition="Internal outcome measure only. Never published as a promise.", source="90-day follow-up survey",
    resp="DIV-05", owner=YASMINE, targets={"2027-06": (20, P), "2027-12": (25, P)})
kpi("prj.stepup.global_internship", "Global Internship track revenue", tier="project", company="IEL", project="PRJ-0043", group="Step Up", measure="flow",
    unit="IDR", sens="Confidential", division="DIV-08", definition="Placement-track fees. Not sold until the legal review and host agreements exist.",
    source="Ledger", resp="DIV-08", owner=ARBA, targets={m: (v, D) for m, v in zip(MONTHS, AMB["rev_global_internship"]) if v},
    forecast={m: v for m, v in zip(MONTHS, BASE["rev_global_internship"]) if v})

# Departments (targets are proposals: each manager confirms or changes them by 15 Jan) -----------------------------
def dep(key, name, div, owner, **kw):
    kw.setdefault("company", "HQ")
    kpi(key, name, tier="department", division=div, resp=div, owner=owner, **kw)


Q1ON = MONTHS[:]
dep("dep.ops.milestones", "Timeline milestones delivered by their due date", "DIV-02", REN, unit="%", measure="rate", group="Operations",
    source="Company OS timeline", targets=flat(90, P))
dep("dep.ops.reviews", "Weekly operating reviews held", "DIV-02", REN, reuse="KPI-0004", measure="flow", group="Operations",
    definition="Friday Weekly Operating Reviews held with KPI actuals logged.", source="Meeting notes in Company OS", targets=flat(4, P))
dep("dep.ops.events", "Events delivered as planned", "DIV-02", REN, reuse="KPI-0031", unit="%", measure="rate", group="Operations",
    source="Event register", targets=flat(100, P))
dep("dep.ops.ontime", "Operations tasks completed on time", "DIV-02", REN, unit="%", measure="rate", group="Operations",
    source="Company OS tasks (division filter)", targets=flat(85, P))
dep("dep.ppl.retention", "Apprentices and members retained", "DIV-05", YASMINE, unit="%", measure="rate", group="People",
    definition="Active people at month end ÷ active at month start (excludes planned end of apprenticeship).", source="os_people and os_apprenticeships",
    targets=flat(90, P))
dep("dep.ppl.onboarding", "New people onboarded within 7 days", "DIV-05", YASMINE, unit="%", measure="rate", group="People",
    source="Onboarding checklist", targets=flat(100, P))
dep("dep.ppl.training", "Training sessions held", "DIV-05", YASMINE, measure="flow", group="People", source="Training schedule (TSK-0365)", targets=flat(2, P))
dep("dep.ppl.pulse", "Team pulse score", "DIV-05", YASMINE, unit="Score 1–5", measure="rate", group="People", frequency="Quarterly",
    source="Quarterly pulse survey", targets={"2027-03": (4, P), "2027-06": (4, P), "2027-09": (4, P), "2027-12": (4, P)})
dep("dep.biz.sessions", "Partner sessions booked", "DIV-06", SHAFIRA, measure="flow", group="Business", company="IEL",
    definition="Co-hosted sessions with partner campuses and organisations booked for a date (June Channel Plan, channel 1).", source="Partnerships pipeline",
    targets={"2027-01": (5, A)} | flat(8, A, MONTHS[1:6]) | flat(6, P, MONTHS[6:]))
dep("dep.biz.proposals", "Partnership proposals sent", "DIV-06", SHAFIRA, reuse="KPI-0035", measure="flow", group="Business", company="IEL",
    source="Partnerships pipeline", targets=flat(10, P))
dep("dep.biz.confirmed", "Partners formally confirmed in writing", "DIV-06", SHAFIRA, reuse="KPI-0068", measure="flow", group="Business", company="IEL",
    source="Agreements", targets=flat(3, P))
dep("dep.biz.meetings", "Partner meetings held", "DIV-06", SHAFIRA, measure="flow", group="Business", company="IEL", source="Partnerships pipeline",
    targets=flat(12, P))
dep("dep.gro.cps", "Paid cost per verified sign-up (IELSco)", "DIV-03", DIDI, unit="IDR", direction="lower", measure="rate", group="Growth",
    definition="Paid social spend ÷ verified sign-ups attributed to paid. Scale rule: ≤ Rp7,500 (OD-0049).", source="Meta and TikTok ads, sign-up attribution",
    targets=flat(7500, A, MONTHS[:6]))
dep("dep.gro.ambassadors", "Active campus ambassadors", "DIV-03", DIDI, group="Growth", company="IEL", source="Ambassador programme (TSK-0440)",
    targets={"2027-02": (75, A), "2027-03": (150, A), "2027-06": (150, P)})
dep("dep.gro.ambassador_signups", "Sign-ups from ambassador referral links", "DIV-03", DIDI, measure="flow", group="Growth", company="IEL",
    source="Referral codes (OD-0041)", targets={"2027-02": (1100, A), "2027-03": (1100, A), "2027-04": (1100, A), "2027-05": (1100, A), "2027-06": (1100, A)})
dep("dep.gro.attribution", "New sign-ups with a source", "DIV-03", DIDI, unit="%", measure="rate", group="Growth",
    definition="Share of new sign-ups with first-touch UTM or referral code.", source="Sign-up attribution fields", targets=flat(90, P))
dep("dep.mkt.calendar", "Content published as planned", "DIV-10", ACHA, unit="%", measure="rate", group="Marketing", source="Content calendar",
    targets=flat(90, P))
dep("dep.mkt.campaigns", "Conversion campaigns run", "DIV-10", ACHA, measure="flow", group="Marketing",
    definition="Campaigns with a brief, a target and a result report in Company OS (one per business per month).", source="Campaign plans", targets=flat(2, P))
dep("dep.mkt.videos", "Short-form videos published", "DIV-10", ACHA, reuse="KPI-0040", measure="flow", group="Marketing", source="Instagram and TikTok",
    targets=flat(12, P))
dep("dep.cre.ontime", "Creative requests delivered on time", "DIV-04", MOJO, unit="%", measure="rate", group="Creative", source="Creative queue", targets=flat(90, P))
dep("dep.cre.first_pass", "Creative approved within two review rounds", "DIV-04", MOJO, unit="%", measure="rate", group="Creative", source="Review events",
    targets=flat(75, P))
dep("dep.cre.throughput", "Creative assets delivered", "DIV-04", MOJO, measure="flow", group="Creative", source="Creative queue", targets=flat(40, P))
dep("dep.fin.close_iel", "Monthly close on time, IELSco", "DIV-08", ARBA, reuse="KPI-0019", unit="Yes/No", measure="rate", group="Finance",
    sens="Confidential", source="Finance close checklist", targets=flat(1, P))
dep("dep.fin.close_elc", "Monthly close on time, Elco", "DIV-08", ARBA, reuse="KPI-0027", unit="Yes/No", measure="rate", group="Finance",
    sens="Confidential", source="Finance close checklist", targets=flat(1, P))
dep("dep.fin.variance", "Budget variance, IELSco", "DIV-08", ARBA, reuse="KPI-0017", unit="%", measure="rate", direction="lower", group="Finance",
    sens="Confidential", source="Budgets vs ledger", targets=flat(10, P))
dep("dep.leg.reviewed", "Agreements signed after legal review", "DIV-09", ARBA, unit="%", measure="rate", group="Legal", sens="Confidential",
    source="Agreements register", targets=flat(100, P))

# Channels (Growth owns distribution; Marketing owns content) -------------------------------------------------------
CH = [("ig_ielsco", "Instagram @iels.co", "IEL", [300, 300, 400, 600, 600, 600, 400, 400, 400, 400, 400, 400], 3, [150, 200, 250, 250, 250, 250, 200, 200, 200, 200, 200, 200]),
      ("ig_circle", "Instagram @ielsco.inside (Circle)", "IEL", [100] * 12, 5, [20, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]),
      ("ig_elco", "Instagram @elco.ai", "ELC", [300, 300, 400, 500, 500, 500, 500, 500, 500, 500, 500, 500], 3, [100, 150, 200, 200, 200, 250, 250, 250, 250, 250, 250, 250]),
      ("ig_gif", "Instagram @gif.ielsco", "IEL", [300, 400, 500, 500, 500, 300, 200, 100, 100, 100, 100, 100], 3, [150, 150, 200, 200, 200, 100, 0, 0, 0, 0, 0, 0])]
for code, label, co, foll, eng, signups in CH:
    dep(f"ch.{code}.followers", f"{label}: net new followers", "DIV-03", ACHA, company=co, measure="flow", group="Channels",
        definition="Followers at month end minus followers at month start (Instagram Insights).", source="Instagram Insights (entered monthly)",
        baseline=(None, None, "Follower baseline due 28 Dec (TSK-0446)."), targets={m: (v, P) for m, v in zip(MONTHS, foll)})
    dep(f"ch.{code}.reach", f"{label}: accounts reached", "DIV-03", ACHA, company=co, measure="flow", group="Channels",
        definition="Accounts reached in the month (Instagram Insights).", source="Instagram Insights",
        targets=({m: (v, P) for m, v in zip(MONTHS, [20000, 25000, 30000, 40000, 50000, 60000] + [60000] * 6)} if code == "ig_elco" else {}),
        baseline=((17000, "2026-12-13", "17k views in 30 days (13 Dec study); reach to be read from Insights.") if code == "ig_elco"
                  else (None, None, "Reach targets are set once the baseline is logged (TSK-0446).")))
    dep(f"ch.{code}.engagement", f"{label}: engagement rate", "DIV-03", ACHA, company=co, unit="%", measure="rate", group="Channels",
        definition="(Likes + comments + saves + shares) ÷ reach, posts of the month.", source="Instagram Insights", targets=flat(eng, P))
    dep(f"ch.{code}.signups", f"{label}: attributed sign-ups", "DIV-03", DIDI, company=co, measure="flow", group="Channels",
        definition="New accounts whose first touch is this account (UTM or bio link).", source="Sign-up attribution (OD-0041)",
        targets={m: (v, P) for m, v in zip(MONTHS, signups) if v})
dep("ch.linkedin.followers", "LinkedIn (IELSco): followers", "DIV-03", ACHA, reuse="KPI-0038", company="IEL", group="Channels",
    source="LinkedIn page analytics", targets={})
dep("ch.tiktok.followers", "TikTok: followers", "DIV-03", ACHA, reuse="KPI-0039", company="IEL", group="Channels",
    source="TikTok analytics (account handle to confirm in the baseline task)", targets={})
dep("ch.discord.wau", "Discord weekly active members", "DIV-03", YASMINE, reuse="KPI-0042", company="IEL", group="Channels",
    source="Discord server insights", targets={})
dep("ch.email.signups", "Email: sign-ups from opted-in sends", "DIV-03", DIDI, company="IEL", measure="flow", group="Channels",
    definition="Accounts created from re-permission and opted-in emails (no email to anyone without consent; no Elco promotion to IELSco leads).",
    source="UTM utm_medium=email", targets={"2027-01": (350, A)})
dep("ch.web.sessions", "Website sessions (ielsco.com, gif.ielsco.com)", "DIV-03", DIDI, company="IEL", measure="flow", group="Channels",
    definition="Website sessions. No data until Vercel Web Analytics is turned on (founder decision).", source="Vercel Web Analytics (not enabled)", targets={})

# ── SQL ───────────────────────────────────────────────────────────────────────────────────────────────────────────
def period_bounds(label):
    y = 2027
    if label == "2027":
        return "year", "2027-01-01", "2027-12-31"
    if "-Q" in label:
        n = int(label[-1]); s = (n - 1) * 3 + 1
        e = {3: "03-31", 6: "06-30", 9: "09-30", 12: "12-31"}[s + 2]
        return "quarter", f"{y}-{s:02d}-01", f"{y}-{e}"
    m = int(label[5:]); import calendar
    return "month", f"{y}-{m:02d}-01", f"{y}-{m:02d}-{calendar.monthrange(y, m)[1]:02d}"


def periods(k):
    """Month targets as given; quarter and year targets derived (sum for flows, last for levels, last for rates) unless overridden."""
    out = {}
    for m, (v, b) in k["targets"].items():
        out[m] = [v, k["forecast"].get(m), b]
    for qn in range(1, 5):
        ms = MONTHS[(qn - 1) * 3: qn * 3]
        lbl = f"2027-Q{qn}"
        if f"Q{qn}" in k["quarters"]:
            v, b = k["quarters"][f"Q{qn}"]
        else:
            have = [m for m in ms if m in k["targets"]]
            if not have:
                continue
            vals = [k["targets"][m][0] for m in have]
            v = sum(vals) if k["measure"] == "flow" else vals[-1]
            b = D if any(k["targets"][m][1] == D for m in have) or k["measure"] == "flow" else k["targets"][have[-1]][1]
        fc = [k["forecast"][m] for m in ms if m in k["forecast"]]
        f = (sum(fc) if k["measure"] == "flow" else fc[-1]) if fc else None
        out[lbl] = [v, f, b]
    if k["year"]:
        v, b = k["year"]
    elif k["targets"]:
        vals = [k["targets"][m][0] for m in MONTHS if m in k["targets"]]
        qv = [out[f"2027-Q{i}"][0] for i in range(1, 5) if f"2027-Q{i}" in out]
        v = sum(vals) if k["measure"] == "flow" else vals[-1]
        if k["measure"] == "flow" and not vals:
            v = sum(qv)
        b = D if k["measure"] == "flow" else k["targets"][[m for m in MONTHS if m in k["targets"]][-1]][1]
    elif any(lbl.startswith("2027-Q") for lbl in out):
        qv = [out[f"2027-Q{i}"][0] for i in range(1, 5) if f"2027-Q{i}" in out]
        v, b = (sum(qv) if k["measure"] == "flow" else qv[-1]), D
    else:
        v = None
    if v is not None:
        fc = [k["forecast"][m] for m in MONTHS if m in k["forecast"]]
        f = (sum(fc) if k["measure"] == "flow" else fc[-1]) if fc else None
        out["2027"] = [v, f, b]
    return out


L = []
w = L.append
w("-- 2027 Company Plan seed (generated by scripts/company-os/plan-2027/plan.py from the 2027 financial model). Idempotent:")
w("-- KPIs are matched on kpi_key (existing KPIs are reused by id), tasks on assignment_key, timeline items on source->>'key',")
w("-- decisions on source_link, change drafts on related_id. Targets: basis says whether the founders set them (Founder target),")
w("-- approved them earlier (Approved, e.g. OD-0048/OD-0049), or whether they are proposals or derived figures to confirm.")
w("do $seed$")
w("declare v_id text; tid text;")
w("begin")
w("  perform set_config('os.change_reason', '2027 Company Plan (founder directive, 20 Dec 2026): KPI framework and targets', true);")
w("")
w("  -- Step Up becomes the fifth portfolio project (founder directive, 20 Dec 2026).")
w("  alter table public.os_projects drop constraint if exists os_projects_portfolio_key_check;")
w("  alter table public.os_projects add constraint os_projects_portfolio_key_check check (portfolio_key is null or portfolio_key in ('circle', 'gif', 'elco', 'course', 'stepup'));")
w("  update public.os_projects set name = 'Step Up: Global Internship', portfolio_key = 'stepup', portfolio_rank = coalesce(portfolio_rank, 5), due_date = '2027-12-31',")
w("    description = coalesce(description, '') || case when coalesce(description, '') like '%Global Internship%' then '' else E'\\n\\n2027: fifth portfolio project in the IELSco product ecosystem (founder directive 20 Dec 2026). English for Careers and Internship Readiness cohorts (Feb, May, Aug, Nov) plus a Global Internship placement track (subject to legal review and host agreements). Former name: Step Up · English for Careers & Internship Readiness Programme.' end")
w("  where id = 'PRJ-0043' and (portfolio_key is distinct from 'stepup' or name <> 'Step Up: Global Internship');")
w("  if not exists (select 1 from public.os_projects where name = '2027 Company Plan') then")
w("    insert into public.os_projects (id, company_code, name, project_type, description, definition_of_done, success_metric, owner_person_id, status, priority,")
w("      start_date, due_date, sensitivity, next_action, created_by)")
w("    values (public.os_next_id('PRJ'), 'HQ', '2027 Company Plan', 'Internal',")
w("      'Company-wide 2027 strategic plan, annual operating plan, KPI framework (organisation, project, department, channel), financial model, master timeline, risk register and quarterly reviews for IELSco and Elco AI.',")
w("      'Every 2027 objective has a KPI with a target, an owner division, a timeline item and a task; the four quarterly reviews are held and recorded.',")
w("      'Org KPIs on track at each quarterly review; founder decisions recorded.', 'PPL-0001', 'Active', 'P1 Critical', '2026-12-21', '2027-12-31', 'Internal',")
w("      'Founders review the plan and approve the proposed targets by 8 Jan 2027.', 'PPL-0001');")
w("  end if;")
w("")

# KPIs: one compact JSON document, expanded by a plpgsql loop (keeps the migration small enough to review).
BC = {F: "F", A: "A", P: "P", D: "D", MS: "M"}
docs = []
for k in K:
    bl = k["baseline"] or (None, None, None)
    per = []
    for lbl, (v, f, b) in periods(k).items():
        short = "Y" if lbl == "2027" else lbl[5:]
        per.append([short, None if v is None else round(v, 2), None if f is None else round(f, 1), BC[b]])
    docs.append({"k": k["key"], "r": k["reuse"], "t": k["tier"], "c": k["company"], "d": k["division"], "p": k["project"], "n": k["name"],
                 "def": k["definition"], "fx": k["formula"], "u": k["unit"], "m": k["measure"], "dir": k["direction"], "fr": k["frequency"],
                 "src": k["source"], "rd": k["resp"], "o": k["owner"], "s": k["sens"], "a": k["auto"], "bv": bl[0], "bd": bl[1], "bn": bl[2],
                 "g": k["group"], "l": k["link"], "per": per})
doc = json.dumps(docs, ensure_ascii=False, separators=(",", ":"))
assert "$kpis$" not in doc
w("  -- KPIs (existing ones reused by id; new ones matched on kpi_key) and their period targets")
w("  declare j jsonb; e jsonb; begin")
w(f"  j := $kpis${doc}$kpis$::jsonb;")
w("""  for e in select * from jsonb_array_elements(j) loop
    v_id := null;
    if e->>'r' is not null then
      v_id := e->>'r';
      update public.os_kpis set tier = e->>'t', kpi_key = e->>'k', project_id = e->>'p', responsible_division_id = e->>'rd',
        update_owner_person_id = e->>'o', plan_year = 2027, kpi_group = e->>'g', measure = e->>'m', direction = e->>'dir', frequency = e->>'fr',
        auto_source = e->>'a', business_link = coalesce(e->>'l', business_link), division_id = coalesce(e->>'d', division_id),
        sensitivity = e->>'s', definition = coalesce(definition, e->>'def'), data_source = coalesce(e->>'src', data_source),
        baseline_value = coalesce((e->>'bv')::numeric, baseline_value), baseline_date = coalesce((e->>'bd')::date, baseline_date),
        baseline_note = coalesce(e->>'bn', baseline_note)
      where id = v_id and kpi_key is null;
    else
      select id into v_id from public.os_kpis where kpi_key = e->>'k';
      if v_id is null then
        v_id := public.os_next_id('KPI');
        insert into public.os_kpis (id, company_code, division_id, level, name, definition, formula, unit, reporting_period, data_source, owner_person_id,
          target_status, sensitivity, created_by, tier, kpi_key, project_id, responsible_division_id, update_owner_person_id, plan_year, kpi_group, measure,
          direction, frequency, auto_source, business_link, baseline_value, baseline_date, baseline_note)
        values (v_id, e->>'c', e->>'d', case when e->>'t' = 'organization' then 'Company' else 'Function' end, e->>'n', e->>'def', e->>'fx', e->>'u',
          e->>'fr', e->>'src', e->>'o', 'Proposed — awaiting approval', e->>'s', 'PPL-0001', e->>'t', e->>'k', e->>'p', e->>'rd', e->>'o', 2027, e->>'g',
          e->>'m', e->>'dir', e->>'fr', e->>'a', e->>'l', (e->>'bv')::numeric, (e->>'bd')::date, e->>'bn');
      end if;
    end if;
    insert into public.os_kpi_targets (kpi_id, period_type, period_label, period_start, period_end, target_value, forecast_value, target_basis, note, set_by)
    select v_id,
      case when x->>0 = 'Y' then 'year' when x->>0 like 'Q%' then 'quarter' else 'month' end,
      case when x->>0 = 'Y' then '2027' else '2027-' || (x->>0) end,
      case when x->>0 = 'Y' then date '2027-01-01' when x->>0 like 'Q%' then make_date(2027, (right(x->>0, 1)::int - 1) * 3 + 1, 1)
           else make_date(2027, (x->>0)::int, 1) end,
      case when x->>0 = 'Y' then date '2027-12-31' when x->>0 like 'Q%' then (make_date(2027, (right(x->>0, 1)::int - 1) * 3 + 1, 1) + interval '3 months' - interval '1 day')::date
           else (make_date(2027, (x->>0)::int, 1) + interval '1 month' - interval '1 day')::date end,
      (x->>1)::numeric, (x->>2)::numeric,
      case x->>3 when 'F' then 'Founder target' when 'A' then 'Approved' when 'P' then 'Proposed' when 'M' then 'Manager-set' else 'Derived' end,
      'plan-2027 seed', 'PPL-0001'
    from jsonb_array_elements(e->'per') x
    on conflict (kpi_id, period_label) do nothing;
    update public.os_kpis k set target_value = (x->>1)::numeric,
      target_status = case when x->>3 in ('F', 'A') then 'Approved' else 'Proposed — awaiting approval' end
    from jsonb_array_elements(e->'per') x
    where k.id = v_id and x->>0 = 'Y' and k.target_value is distinct from (x->>1)::numeric;
  end loop;
  end;""")
w("")
open(OUT + ".kpis.json", "w").write(json.dumps([{**{x: k[x] for x in ("key", "name", "tier", "company", "division", "project", "unit", "measure",
                                                                    "direction", "frequency", "source", "resp", "owner", "sens", "auto",
                                                                    "group", "reuse", "definition")},
                                                 "baseline": k["baseline"], "periods": periods(k)} for k in K], indent=1))

# Timeline
TL = [
    ("WS11", "2027 Company Plan & governance", "tl27.plan_approval", "Founders approve the 2027 plan and the proposed targets", "2027-01-04", "2027-01-08", None, ARBA, "Founder decision", True, "P1 Critical"),
    ("WS11", "2027 Company Plan & governance", "tl27.dept_kpis", "Managers confirm department KPIs and monthly targets", "2027-01-04", "2027-01-15", "DIV-02", REN, None, False, "P2 High"),
    ("WS11", "2027 Company Plan & governance", "tl27.q1_review", "Q1 quarterly review (KPIs, budget, risks, Q2 plan)", "2027-03-29", "2027-04-02", None, ARBA, "Quarterly review", True, "P1 Critical"),
    ("WS11", "2027 Company Plan & governance", "tl27.q2_review", "Q2 quarterly review and June target verdict (35,000 / 5,000)", "2027-06-28", "2027-07-02", None, ARBA, "Quarterly review", True, "P1 Critical"),
    ("WS11", "2027 Company Plan & governance", "tl27.q3_review", "Q3 quarterly review (post-GIF results, H2 reforecast)", "2027-09-27", "2027-10-01", None, ARBA, "Quarterly review", True, "P1 Critical"),
    ("WS11", "2027 Company Plan & governance", "tl27.q4_review", "Q4 and full-year review; 2028 plan", "2027-12-13", "2027-12-17", None, ARBA, "Quarterly review", True, "P1 Critical"),
    ("WS12", "Elcourse", "tl27.course_first_cohort", "First paid Elcourse cohorts running (Collective and Studio)", "2027-01-04", "2027-01-31", "DIV-02", REN, None, True, "P1 Critical"),
    ("WS12", "Elcourse", "tl27.course_rates", "Founder decision on tutor rates and Elcourse class rules (TSK-0283)", "2027-01-04", "2027-01-15", None, ARBA, "Founder decision", False, "P1 Critical"),
    ("WS12", "Elcourse", "tl27.course_q2_intake", "Q2 intake campaign (after Ramadan and Eid)", "2027-03-15", "2027-04-15", "DIV-10", ACHA, None, False, "P2 High"),
    ("WS12", "Elcourse", "tl27.course_school_partners", "First school or campus partner class contract", "2027-02-01", "2027-05-31", "DIV-06", SHAFIRA, None, False, "P2 High"),
    ("WS13", "Step Up: Global Internship", "tl27.su_c1", "Step Up Cohort 1 (1–28 Feb, registration 10–29 Jan) if the go/no-go passes", "2027-01-10", "2027-02-28", "DIV-02", REN, "Go/no-go 8 Jan", True, "P1 Critical"),
    ("WS13", "Step Up: Global Internship", "tl27.su_c2", "Step Up Cohort 2 (May)", "2027-04-05", "2027-05-31", "DIV-02", REN, None, False, "P2 High"),
    ("WS13", "Step Up: Global Internship", "tl27.su_legal", "Global Internship track: legal review and first host agreements before any sale", "2027-02-01", "2027-04-30", "DIV-06", SHAFIRA, "Founder approval", True, "P1 Critical"),
    ("WS13", "Step Up: Global Internship", "tl27.su_c3", "Step Up Cohort 3 (Aug) with the first Global Internship placements", "2027-07-05", "2027-08-31", "DIV-02", REN, None, False, "P2 High"),
    ("WS13", "Step Up: Global Internship", "tl27.su_c4", "Step Up Cohort 4 (Nov)", "2027-10-04", "2027-11-30", "DIV-02", REN, None, False, "P3 Normal"),
    ("WS14", "IELSco & Elco June growth checkpoints", "tl27.cp_jan", "Checkpoint: IELSco ≥ 2,500, Elco ≥ 300 (OD-0049)", "2027-01-31", "2027-01-31", "DIV-03", DIDI, "Stop rule", False, "P1 Critical"),
    ("WS14", "IELSco & Elco June growth checkpoints", "tl27.cp_feb", "Checkpoint: IELSco ≥ 6,000, Elco ≥ 750", "2027-02-28", "2027-02-28", "DIV-03", DIDI, "Stop rule", False, "P1 Critical"),
    ("WS14", "IELSco & Elco June growth checkpoints", "tl27.cp_mar", "Checkpoint: IELSco ≥ 10,000, Elco ≥ 1,300 (founder: add budget or move the date)", "2027-03-31", "2027-03-31", "DIV-03", DIDI, "Founder decision", True, "P1 Critical"),
    ("WS14", "IELSco & Elco June growth checkpoints", "tl27.cp_apr", "Checkpoint: IELSco ≥ 17,500, Elco ≥ 2,400", "2027-04-30", "2027-04-30", "DIV-03", DIDI, "Stop rule", False, "P1 Critical"),
    ("WS14", "IELSco & Elco June growth checkpoints", "tl27.cp_may", "Checkpoint: IELSco ≥ 26,000, Elco ≥ 3,600", "2027-05-31", "2027-05-31", "DIV-03", DIDI, "Stop rule", False, "P1 Critical"),
    ("WS14", "IELSco & Elco June growth checkpoints", "tl27.cp_jun", "June targets: IELSco 35,000, Elco 5,000 (OD-0048)", "2027-06-30", "2027-06-30", "DIV-03", DIDI, "Founder target", True, "P1 Critical"),
    ("WS14", "IELSco & Elco June growth checkpoints", "tl27.cp_dec", "Year-end targets: IELSco 50,000, Elco 15,000", "2027-12-31", "2027-12-31", "DIV-03", DIDI, "Founder target", True, "P1 Critical"),
    ("WS14", "IELSco & Elco June growth checkpoints", "tl27.competition", "International Opportunity Challenge (free entry, IELSco account)", "2027-03-01", "2027-04-30", "DIV-03", DIDI, "Prize budget approval", False, "P2 High"),
    ("WS15", "Finance & profit plan", "tl27.fin_close", "Monthly close for both companies by the 10th, KPI snapshot taken", "2027-01-04", "2027-12-10", "DIV-08", ARBA, None, False, "P1 Critical"),
    ("WS15", "Finance & profit plan", "tl27.fin_reforecast_q1", "Profit reforecast after Q1 (gap to Rp1B, levers chosen)", "2027-03-29", "2027-04-02", "DIV-08", ARBA, "Founder decision", True, "P1 Critical"),
    ("WS15", "Finance & profit plan", "tl27.fin_loan", "Repay the Rp12M loan (BUD-0004)", "2027-06-01", "2027-06-30", "DIV-08", ARBA, None, False, "P2 High"),
    ("WS15", "Finance & profit plan", "tl27.fin_tax", "Confirm the tax basis for both companies with the accountant (PP55 0.5% assumption)", "2027-01-04", "2027-02-26", "DIV-08", ARBA, "Founder decision", False, "P2 High"),
    ("WS10", "GIF Summer 2027", "tl27.gif_gate1", "GIF Gate 1: paid delegates and sponsor pipeline review before delivery spend (proposed)", "2027-03-24", "2027-03-31", "DIV-02", REN, "Gate 1", True, "P1 Critical"),
    ("WS10", "GIF Summer 2027", "tl27.gif_gate2", "GIF Gate 2: final cohort size, venue and sponsor confirmation (proposed)", "2027-05-24", "2027-05-31", "DIV-02", REN, "Gate 2", True, "P1 Critical"),
    ("WS5", "IELSco Circle & community", "tl27.circle_c_next", "Next Circle cohort starts (after the TSK-0270 revision is approved)", "2027-02-01", "2027-04-30", "DIV-05", YASMINE, None, False, "P2 High"),
    ("WS6", "Elco AI product & conversion journey", "tl27.elco_pilots", "Six campus exit-test pilots running (OD-0049)", "2027-01-15", "2027-05-31", "DIV-06", SHAFIRA, "Pilot price decided (OD-0112)", True, "P1 Critical"),
]
PROJ = {"WS11": None, "WS12": "PRJ-0038", "WS13": "PRJ-0043", "WS14": "PRJ-0044", "WS15": None, "WS10": "PRJ-0033", "WS5": "PRJ-0032", "WS6": "PRJ-0037"}
w("  -- Master timeline items")
w("  begin")
for ws, wsn, key, title, start, due, div, owner, gate, major, prio in TL:
    proj = PROJ[ws] if PROJ[ws] else None
    pe = f"(select id from public.os_projects where name = '2027 Company Plan' limit 1)" if ws in ("WS11", "WS15") else q(proj)
    w(f"  if not exists (select 1 from public.os_timeline_items where source->>'key' = '{key}') then")
    w(f"    insert into public.os_timeline_items (id, company_code, workstream_code, workstream_name, title, owner_person_id, lead_division_id, planned_start, due_date,"
      f" decision_gate, is_major, planning_label, priority, project_id, sensitivity, source, created_by) values (public.os_next_id('TL', 3), 'HQ', '{ws}', {q(wsn)},"
      f" {q(title)}, {q(owner)}, {q(div)}, '{start}', '{due}', {q(gate)}, {str(major).lower()}, '2027 Company Plan', '{prio}', {pe}, 'Internal',"
      f" jsonb_build_object('key', '{key}', 'from', 'plan-2027'), 'PPL-0001');")
    w("  end if;")
w("  end;")
w("")

# Q1 division assignments (division level; managers distribute; no individual PICs)
DUE_KPI = "2027-01-15"
ASSIGN = [
    # key, division, dept, owner, project, title, description, definition of done, due, priority
]
MGR = {"DIV-02": (REN, "operations"), "DIV-05": (YASMINE, "operations"), "DIV-06": (SHAFIRA, "operations"),
       "DIV-03": (DIDI, "growth"), "DIV-10": (ACHA, "growth"), "DIV-04": (MOJO, "growth")}
NAMES = {"DIV-02": "Operations", "DIV-05": "People", "DIV-06": "Business", "DIV-03": "Growth", "DIV-10": "Marketing", "DIV-04": "Creative"}
for div, (owner, dept) in MGR.items():
    nm = NAMES[div]
    ASSIGN.append((f"plan-2027:{div}:kpis", div, dept, owner, "plan", f"{nm}: confirm 2027 department KPIs and January–March targets",
                   f"Open KPIs → Departments → {nm}. Check each proposed KPI and target; change any target that is not realistic (a reason is required and kept in the history), and name who logs each actual. Divide the work among your team as you see fit. Apprentices start guided work on 4 January.",
                   "Every department KPI has a confirmed or changed target for Jan, Feb and Mar and an update owner; January actuals are logged by 5 February.", DUE_KPI, "P1 Critical"))
    ASSIGN.append((f"plan-2027:{div}:q1review", div, dept, owner, "plan", f"{nm}: Q1 review pack (KPIs, deliverables, lessons, Q2 proposals)",
                   "One page per the Quarterly Review Framework: KPI actual vs target with status, what was delivered, what slipped and why, capacity used, and up to three proposals for Q2.",
                   "Review pack linked in Company OS by 27 March, discussed at the Q1 review (29 Mar–2 Apr).", "2027-03-27", "P2 High"))
EXTRA = [
    ("plan-2027:DIV-05:apprentice-continuation", "DIV-05", "Decide which apprentices continue after 16 January, with each manager",
     "The apprenticeships end on 16 Jan. Q1 workload assumes a team after that date. With every manager, record who continues, in which division and role, and who ends.",
     "A continuation list per division agreed with each manager and recorded in People (os_apprenticeships or person status). No offer is sent before founder approval.", "2027-01-12", "P1 Critical", None),
    ("plan-2027:DIV-05:capacity-pulse", "DIV-05", "Q1 team pulse and capacity check",
     "Short pulse survey (workload, clarity, support) for every active member and apprentice; summarise by division without naming individuals.",
     "Pulse summary by division in Company OS; dep.ppl.pulse logged for Q1.", "2027-02-26", "P3 Normal", None),
    ("plan-2027:DIV-02:stepup-delivery", "DIV-02", "Deliver Step Up Cohort 1 sessions and attendance (only if the 8 Jan go/no-go passes)",
     "Runs the cohort planned in TSK-0393: sessions, attendance, participant support and the end-of-cohort report. If the go/no-go fails, close this assignment with the decision link.",
     "Attendance and completion logged; prj.stepup.participants and completion KPIs updated; cohort report linked.", "2027-02-28", "P1 Critical", "PRJ-0043"),
    ("plan-2027:DIV-06:global-internship", "DIV-06", "Global Internship track: host shortlist and legal questions (no commitments)",
     "Shortlist possible host organisations and list the legal and visa questions for counsel. No promise, price or agreement is offered to anyone until the founders approve.",
     "Shortlist of 10 hosts with source, and a question list for legal review, linked in Company OS.", "2027-02-26", "P2 High", "PRJ-0043"),
    ("plan-2027:DIV-06:partner-sessions-febmar", "DIV-06", "Partner session pipeline February–March: 8 booked sessions a month",
     "Continues TSK-0437 (partner kit and first 5 sessions). Book co-hosted sessions with partner campuses and organisations for February and March.",
     "8 sessions booked per month with date, partner and code in Partnerships; dep.biz.sessions logged monthly.", "2027-03-31", "P1 Critical", "PRJ-0044"),
    ("plan-2027:DIV-03:channel-kpis", "DIV-03", "Log channel KPIs monthly for the four Instagram accounts, email and the website",
     "Every month by the 5th: net new followers, reach, engagement rate and attributed sign-ups for @iels.co, @ielsco.inside, @elco.ai and @gif.ielsco. Uses the baselines from TSK-0446.",
     "January, February and March values logged in KPIs → Channels, with Insights screenshots as evidence.", "2027-04-05", "P2 High", "PRJ-0044"),
    ("plan-2027:DIV-10:q2-calendar", "DIV-10", "Q2 cross-project campaign calendar (April–June) with the collision rules",
     "One calendar for GIF, Elcourse, Step Up Cohort 2, Circle, the competition and Elco. Apply the collision rules from DOC-0174 (one main ask per audience per week; no Elco promotion to IELSco leads).",
     "Q2 calendar linked in Company OS and agreed with Growth and Creative.", "2027-03-15", "P2 High", "plan"),
    ("plan-2027:DIV-04:capacity-plan", "DIV-04", "Creative capacity plan for Q1 campaign windows",
     "Map the creative requests expected for GIF, Step Up, Elcourse and Elco in January–March against the team's capacity, with a turnaround standard per asset type.",
     "Capacity plan and turnaround standards linked in Company OS; conflicts raised to Marketing.", "2027-01-22", "P2 High", "plan"),
]
for key, div, title, descr, dod, due, prio, proj in EXTRA:
    owner, dept = MGR[div]
    ASSIGN.append((key, div, dept, owner, proj, title, descr, dod, due, prio))
FOUNDER = [
    ("plan-2027:HQ:approve-targets", "Approve the 2027 plan: targets, scenario and proposed department targets",
     "Review the 2027 Company Plan documents and the KPI dashboard. Approve or change: the forecast scenario, the GIF gates, the proposed KPI targets, and the decisions listed in the Founder briefing.",
     "Decision records (OD) for each item; proposed targets changed to Approved or edited with a reason.", "2027-01-08", "P1 Critical"),
    ("plan-2027:HQ:first-weekly-update", "Publish the first weekly update to managers",
     "Open Updates, check the drafts for the week, edit or withdraw any, then publish. Managers get one notification.",
     "Week published; managers notified once.", "2027-01-04", "P1 Critical"),
    ("plan-2027:HQ:web-analytics", "Decide whether to turn on Vercel Web Analytics for ielsco.com and gif.ielsco.com",
     "Website traffic has no baseline: Web Analytics is not enabled on either Vercel project. Check plan cost against the Rp500k/month software rule before turning it on.",
     "Decision recorded; if yes, enabled and the website KPI starts logging.", "2027-01-08", "P3 Normal"),
]
w("  -- Q1 2027 division assignments (owner = division manager; managers distribute the work)")
w("  declare r record; plan_prj text := (select id from public.os_projects where name = '2027 Company Plan' limit 1); begin")
for key, div, dept, owner, proj, title, descr, dod, due, prio in ASSIGN:
    pe = "plan_prj" if proj == "plan" else q(proj)
    w(f"  if not exists (select 1 from public.os_tasks where assignment_key = '{key}') then tid := public.os_next_id('TSK');")
    w(f"    insert into public.os_tasks (id, company_code, division_id, department, project_id, title, description, definition_of_done, owner_person_id, reviewer_person_id,"
      f" status, priority, due_date, sensitivity, kind, assignment_key, origin, work_category, submission_required, submission_types, review_required, auto_start_on, created_by)"
      f" values (tid, 'HQ', '{div}', '{dept}', {pe}, {q(title)}, {q(descr)}, {q(dod)}, '{owner}', 'PPL-0001', 'Ready', '{prio}', '{due}', 'Internal', 'assignment',"
      f" '{key}', 'founder', 'strategic', true, array['link']::text[], true, '{{}}'::text[], 'PPL-0001');")
    w(f"    insert into public.os_task_assignees (task_id, person_id) values (tid, '{owner}') on conflict do nothing;")
    w("  end if;")
for key, title, descr, dod, due, prio in FOUNDER:
    w(f"  if not exists (select 1 from public.os_tasks where assignment_key = '{key}') then tid := public.os_next_id('TSK');")
    w(f"    insert into public.os_tasks (id, company_code, project_id, title, description, definition_of_done, owner_person_id, status, priority, due_date, sensitivity,"
      f" kind, assignment_key, origin, work_category, created_by) values (tid, 'HQ', plan_prj, {q(title)}, {q(descr)}, {q(dod)}, 'PPL-0001', 'Ready', '{prio}', '{due}',"
      f" 'Internal', 'task', '{key}', 'founder', 'strategic', 'PPL-0001');")
    w("    insert into public.os_task_assignees (task_id, person_id) values (tid, 'PPL-0001') on conflict do nothing;")
    w("  end if;")
w("  end;")
w("")

# Decisions
DEC = [
    ("plan-2027:dec:targets", "Approved", "2027 founder targets (strategic targets, not forecasts): IELSco 35,000 verified registered users by 30 June 2027 (confirms OD-0048) and 50,000 by 31 December 2027; Elco AI 5,000 by 30 June and 15,000 by 31 December; Rp1,000,000,000 group net profit in 2027 across IELSco and Elco.",
     "Founder directive of 20 Dec 2026. Baselines audited the same day: 575 IELSco and 92 Elco verified users. Historical audiences (28,000+ and 1,000+) are kept separate and never added to current counts. The base forecast is Rp388M net profit, so the target needs the levers in the Financial Projection.",
     "KPI targets set on org.iel_users, org.elco_users and org.net_profit with basis 'Founder target'."),
    ("plan-2027:dec:stepup", "Approved", "Step Up becomes the fifth portfolio project, renamed \"Step Up: Global Internship\" (PRJ-0043), in the IELSco product ecosystem with its own strategy, KPIs, budget, timeline and reporting.",
     "Founder directive of 20 Dec 2026.", "PRJ-0043 renamed, portfolio key stepup, due 31 Dec 2027; project KPIs and WS13 timeline added."),
    ("plan-2027:dec:kpi-rules", "Approved", "KPI editing rules: organisation and project KPIs are edited by founders only; department KPIs by that division's manager (founders oversee all); every baseline or target change needs a reason and is kept in the change history.",
     "Founder directive of 20 Dec 2026 (non-negotiable requirement). Enforced in the database, not only in the app.", "Migration 20270124000000."),
    ("plan-2027:dec:plan", "Proposed", "Adopt the 2027 Company Plan v1.0: the base scenario as the forecast, the founder path as the target, the proposed department targets (managers confirm by 15 Jan), the GIF gates on 31 Mar and 31 May, and the weekly update every Monday.",
     "Prepared by Claude on 20–21 Dec 2026 from production data and the managers' existing plans. Needs founder approval.", None),
]
w("  -- Decisions (the directive's decisions are recorded as approved; the plan itself is a proposal)")
w("  begin")
for src, status, dec, why, changes in DEC:
    w(f"  if not exists (select 1 from public.os_decisions where source_link = '{src}') then")
    w(f"    insert into public.os_decisions (id, company_code, project_id, decision, rationale, changes, decided_by, decided_on, status, source_link, sensitivity, created_by)"
      f" values (public.os_next_id('OD'), 'HQ', (select id from public.os_projects where name = '2027 Company Plan' limit 1), {q(dec)}, {q(why)}, {q(changes)},"
      f" {q('PPL-0001' if status == 'Approved' else None)}, {q('2026-12-20' if status == 'Approved' else None)}, '{status}', '{src}', 'Internal', 'PPL-0001');")
    w("  end if;")
w("  end;")
w("")

# Weekly update drafts
CHG = [
    ("plan-2027:chg:kpis", "kpi_target", "New KPI dashboard: organisation, project, department and channel KPIs for 2027",
     "KPIs now have three levels plus channels, with year, quarter and month targets, a forecast, progress and status. Founders edit organisation and project KPIs; each manager edits their own department's KPIs. Every target change needs a reason and is kept in the history.",
     "Founder directive of 20 Dec 2026: one place to see whether 2027 is on track.", "All managers", "Confirm or change your department's proposed targets and name who logs each actual by 15 January.", "2027-01-04"),
    ("plan-2027:chg:stepup", "project", "Step Up is now \"Step Up: Global Internship\", the fifth portfolio project",
     "PRJ-0043 is renamed and runs all year: four cohorts (Feb, May, Aug, Nov) and a Global Internship track that is not sold until legal review and host agreements exist.",
     "Founder directive of 20 Dec 2026.", "Operations, Business, Marketing, Creative", "No change to January tasks. Do not promise placements to anyone.", "2026-12-21"),
    ("plan-2027:chg:assignments", "assignment", "Q1 division assignments are in your division's task list",
     "Each division has a KPI confirmation (15 Jan) and a Q1 review pack (27 Mar), plus a few division-specific assignments. They are assigned to the manager: you decide who in your team does what.",
     "Division-level planning only; no individual targets.", "All managers", "Open your division's tasks and distribute the work from 4 January.", "2027-01-04"),
    ("plan-2027:chg:targets", "strategy", "2027 targets: 35,000 IELSco and 5,000 Elco users by 30 June; 50,000 and 15,000 by 31 December; Rp1B net profit",
     "The founders set these as 2027 targets. Current verified users: 575 IELSco and 92 Elco. The monthly path to June is the approved June Channel Plan (DOC-0175).",
     "Founder directive of 20 Dec 2026.", "All managers", "Use the checkpoints (31 Jan, 28 Feb, 31 Mar) in your planning.", "2026-12-21"),
    ("plan-2027:chg:weekly", "operations", "Weekly update: one message on Mondays instead of many",
     "Changes to strategy, priorities, KPIs, assignments and timeline are collected during the week and published once, with what changed, why, who is affected and what to do.",
     "Founder directive: keep everyone informed without noise.", "All managers", None, "2027-01-04"),
]
w("  -- Drafts for the first weekly update (a founder reviews and publishes them)")
for key, kind, title, what, why, who, action, eff in CHG:
    w(f"  if not exists (select 1 from public.os_change_items where related_id = '{key}') then")
    w(f"    insert into public.os_change_items (id, week_of, kind, title, what_changed, why, who_affected, divisions, audience, action_required, effective_on, links, related_type, related_id, status, source, created_by)"
      f" values (public.os_next_id('CHG'), public.os_week_of(), '{kind}', {q(title)}, {q(what)}, {q(why)}, {q(who)}, '{{}}', 'managers', {q(action)}, '{eff}',"
      f" '[{{\"label\": \"KPIs\", \"href\": \"/os/kpis\"}}]'::jsonb, 'plan', '{key}', 'draft', 'manual', 'PPL-0001');")
    w("  end if;")
w("")
w("  -- Member display names: collapse double spaces; title-case names typed in all capitals or all lower case (mixed case kept).")
w("  update public.os_people set full_name = public.os_tidy_person_name(full_name) where full_name is distinct from public.os_tidy_person_name(full_name);")
w("end $seed$;")
SQL = "\n".join(L) + "\n"


def split(sql):
    """Three migrations (each under ~60 KB so they can be applied one by one): project setup + first half of the KPIs,
    second half of the KPIs, then timeline, assignments, decisions, update drafts and names. Each part is idempotent."""
    i, k = sql.find("  -- KPIs (existing ones"), sql.find("  -- Master timeline items")
    head, pre, kpi, rest = sql[:sql.find("  -- Step Up becomes")], sql[sql.find("  -- Step Up becomes"):i], sql[i:k], sql[k:]
    a = kpi.find("$kpis$") + 6
    b = kpi.find("$kpis$", a)
    arr = json.loads(kpi[a:b])
    n = len(arr) // 2
    blk = lambda part: kpi[:a] + json.dumps(part, ensure_ascii=False, separators=(",", ":")) + kpi[b:]
    close = "end $seed$;\n"
    return head + pre + blk(arr[:n]) + close, head + blk(arr[n:]) + close, head + rest


A, B, C = split(SQL)
open(OUT, "w").write(A)
open(OUT.replace("010000_company_os_2027_plan_seed", "010100_company_os_2027_plan_seed_kpis"), "w").write(B)
open(OUT.replace("010000_company_os_2027_plan_seed", "010200_company_os_2027_plan_seed_plan"), "w").write(C)
print(f"{len(K)} KPIs, {len(TL)} timeline items, {len(ASSIGN) + len(FOUNDER)} tasks, {len(DEC)} decisions, {len(CHG)} change drafts")
