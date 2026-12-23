"""2027 company-wide financial model: IELSco (PT English Space Berkah Indonesia), Elco AI (PT Elco Edukasi Berkah
Indonesia) and the shared HQ cost centre. Three scenarios, monthly, IDR.

Every input lives in ASSUMPTIONS with its basis and evidence label:
  A = actual (production data or bank records), C = committed/published, E = estimate, P = proposal (not approved),
  F = founder target. Nothing here is approved spend or contracted revenue.

Run:  python3 scripts/company-os/plan-2027/model.py <out_dir>
Writes model.json (every monthly line for every scenario) and the workbook 2027-financial-model.xlsx.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
SCEN = ["conservative", "base", "ambitious"]

# (key, label, unit, conservative, base, ambitious, evidence, basis)
ASSUMPTIONS = [
    # ── GIF Summer 2027 (IELSco) ──
    ("gif_sf", "GIF S27 Self-Funded delegates (incl. 3 Super Early Bird already paid)", "delegates", 25, 50, 55, "P", "Budget Proposal v2.0 (DOC-0159): base 50 SF; cohort cap 75 is a founder decision. 3 SEB deposits are actual (A)."),
    ("gif_pf", "GIF S27 Partial-Funded delegates", "delegates", 5, 10, 10, "C", "Published: 10 places at USD 699 / Rp10,999,000."),
    ("gif_ff", "GIF S27 Fully-Funded delegates (no fee)", "delegates", 5, 10, 10, "C", "Published 10 places; reduce to 5 if no Scholarship Partner signs by 30 Apr (Budget v2.0)."),
    ("gif_sf_price", "GIF S27 Self-Funded price", "IDR", 14_999_000, 14_999_000, 14_999_000, "C", "Programme facts: USD 899 / Rp14,999,000."),
    ("gif_seb_price", "GIF S27 Super Early Bird price (3 sold)", "IDR", 13_000_000, 13_000_000, 13_000_000, "A", "3 confirmed delegates, USD 436 deposits collected by 15 Dec 2026."),
    ("gif_pf_price", "GIF S27 Partial-Funded price", "IDR", 10_999_000, 10_999_000, 10_999_000, "C", "Programme facts."),
    ("gif_var", "GIF S27 variable cost per delegate", "IDR", 4_666_441, 4_242_219, 4_242_219, "E", "Budget v2.0: Rp4.24M (rooms, meals, kit, insurance, coach share); +10% in the conservative case."),
    ("gif_fixed", "GIF S27 fixed cost (prize pool, staff travel, venues, production, legal, cashback, contingency)", "IDR", 243_100_000, 221_000_000, 221_000_000, "E", "Budget v2.0: about Rp221M at base; +10% conservative."),
    ("gif_fee_pct", "GIF payment cost", "%", 1.0, 1.0, 1.0, "E", "Mostly bank transfer (Budget v2.0)."),
    ("gif_partner_share", "Share of Self-Funded delegates referred by recruitment partners", "%", 20, 30, 40, "P", "Recruitment Partner Network model (partnership sprint doc 02)."),
    ("gif_partner_incentive", "Flat incentive per partner-referred delegate", "IDR", 750_000, 750_000, 750_000, "P", "Doc 02 option; no commission is approved (A-12 legal review open)."),
    ("gif_sponsor", "GIF sponsorship signed in writing", "IDR", 0, 100_000_000, 362_000_000, "P", "Rp0 secured today; pipeline Rp817.5M, weighted Rp36.1M. Ambitious = the 70% target in Budget v2.0."),
    ("gifw_rev", "GIF Winter 2027 cohort revenue (Nov–Dec, proposal)", "IDR", 0, 70_000_000, 140_000_000, "P", "Winter 2026 collected Rp46.4M (A). Base 1.5x, ambitious 3x. Runs only if S27 Gate 2 passes."),
    ("gifw_margin", "GIF Winter 2027 contribution margin", "%", 40, 40, 40, "E", "No itemised Winter budget yet."),
    # ── Elco AI (Elco) ──
    ("elco_users_end", "Elco AI registered users on 31 Dec 2027", "users", 3_000, 7_500, 15_000, "F", "Founder target 15,000 (ambitious). Today 92 verified users (A, 20 Dec 2026)."),
    ("elco_conv", "New Elco users who buy in their first month", "%", 2.0, 3.0, 4.0, "E", "0 paid production orders today; Elco plan assumption. Replace with actuals."),
    ("elco_repeat", "Paying Elco customers who pay again next month", "%", 50, 65, 75, "P", "Company OS assumption model.churn_pct 50/35/25."),
    ("elco_arpu", "Average Elco B2C order value", "IDR", 110_000, 110_000, 115_000, "E", "Mix of Pro Rp99k, TOEFL pass Rp119k, bundle Rp289k, Starter Rp69k (live prices)."),
    ("elco_unit_cost", "Elco variable cost per order (AI + payment fee)", "IDR", 15_000, 15_000, 15_000, "E", "Elco cost model Oct 2026 + Rp4k fee."),
    ("elco_seats", "Elco campus exam-prep seats sold (B2B)", "seats", 100, 600, 1_500, "P", "Min 20 students a pilot (OD-0112). 0 signed."),
    ("elco_seat_price", "Elco campus seat price, first cohort (launch)", "IDR", 49_000, 49_000, 49_000, "C", "OD-0112 (24 Dec 2026): Rp49k for a campus's first cohort, pilots signed by 30 Jun 2027."),
    ("elco_seat_price_renewal", "Elco campus seat price, later cohorts and renewals", "IDR", 79_000, 79_000, 79_000, "C", "OD-0112: Rp79k from the second cohort; applied to seats from July."),
    ("elco_seat_cost", "Elco cost per campus seat", "IDR", 12_500, 12_500, 12_500, "E", "Rp12.5k AI over 6 months at worst case; invoiced and paid by transfer, so no Midtrans fee."),
    ("elco_licences", "Elco annual campus licences (H2)", "licences", 0, 0, 3, "P", "Upsell noted in os_fin_products; no licence product exists yet."),
    ("elco_licence_price", "Elco annual campus licence value", "IDR", 30_000_000, 30_000_000, 30_000_000, "P", "Placeholder for pricing work; needs founder decision."),
    # ── Elcourse (IELSco) ──
    ("crs_start", "Elcourse paying students in January", "students", 8, 15, 25, "P", "First cohort onboarding 16 Jan (manager plan TSK-0283)."),
    ("crs_end", "Elcourse paying students in December", "students", 30, 100, 250, "P", "Manager plan scenarios 50/100/300 students."),
    ("crs_arpu", "Elcourse revenue per student per month", "IDR", 259_000, 259_000, 259_000, "C", "70% Collective Rp199k / 30% Studio-Plus Rp399k (live prices; manager plan mix)."),
    ("crs_direct_pct", "Elcourse direct cost (tutors + Elco AI)", "%", 36, 33, 33, "E", "Manager plan: 32–35% at Rp50k/session; tutor rate NOT agreed."),
    ("crs_fee_pct", "Elcourse payment fee", "%", 3, 3, 3, "E", "Midtrans planning rate."),
    # ── Step Up: Global Internship (IELSco) ──
    ("su_cohorts", "Step Up readiness cohorts in 2027 (Feb, May, Aug, Nov)", "cohorts", 4, 4, 4, "P", "Cohort 1 SU-2027-01 is drafted for Feb 2027."),
    ("su_participants", "Participants per Step Up cohort", "people", 20, 40, 80, "P", "Cohort 1: min 20 to run, capacity 80."),
    ("su_arpu", "Step Up average price after early bird", "IDR", 160_000, 165_000, 170_000, "P", "Starter Rp100k / Professional Rp200k / Elite Rp500k; mix 60/30/10; 15% early bird."),
    ("su_cohort_cost", "Step Up delivery cost per cohort (facilitators, mentors)", "IDR", 3_000_000, 3_000_000, 4_500_000, "E", "No facilitator rate agreed."),
    ("su_unit_cost", "Step Up cost per participant (Elco Pro months, certificate, fee)", "IDR", 20_000, 20_000, 20_000, "E", "Elco Pro at cost Rp8.7k/month + fee."),
    ("gi_cohorts", "Global Internship placement cohorts (Jul, Oct; proposal)", "cohorts", 0, 1, 2, "P", "New track. Needs legal check on overseas internship rules before any sale."),
    ("gi_participants", "Participants per Global Internship cohort", "people", 0, 15, 25, "P", "Assumption."),
    ("gi_price", "Global Internship programme price", "IDR", 2_500_000, 2_500_000, 3_000_000, "P", "Assumption; benchmark virtual internship programmes."),
    ("gi_cost_pct", "Global Internship delivery cost", "%", 55, 55, 50, "E", "Host coordination, mentors, verification."),
    # ── IELS Circle (IELSco) ──
    ("circle_cap", "IELS Circle monthly cost cap", "IDR", 500_000, 500_000, 500_000, "C", "BUD-0006 approved Rp4M Jan–Aug."),
    ("circle_premium_cohorts", "Circle premium speaking-club cohorts (proposal in TSK-0270)", "cohorts", 0, 0, 3, "P", "Yasmine's event pack lists Rp150k premium income; not approved."),
    ("circle_premium_size", "Members per premium cohort", "people", 0, 0, 50, "P", "Assumption."),
    ("circle_premium_price", "Circle premium price", "IDR", 150_000, 150_000, 150_000, "P", "TSK-0270 submission."),
    # ── Other revenue ──
    ("sponsor_other", "Non-GIF sponsorship (Elco challenge, IELS Connect, Step Up)", "IDR", 0, 25_000_000, 100_000_000, "P", "No sponsor signed."),
    ("inst_contracts", "IELSco institutional programme contracts", "contracts", 0, 4, 12, "P", "Institutional engagement packages (sprint doc 09); none signed."),
    ("inst_value", "Average institutional contract value", "IDR", 10_000_000, 10_000_000, 12_500_000, "P", "Assumption."),
    ("inst_margin", "Institutional contract contribution margin", "%", 50, 50, 55, "E", "Delivery by existing team."),
    # ── Operating costs ──
    ("founder_pay", "Founder pay (2 founders, per founder per month)", "IDR", 2_000_000, 2_000_000, 2_000_000, "P", "CMP-0008/0009 proposal, not approved."),
    ("mgr_q1", "Manager pay Jan–Mar (6 managers, each)", "IDR", 300_000, 300_000, 300_000, "P", "Draft manager agreements (not signed)."),
    ("mgr_later", "Manager pay from April (each)", "IDR", 1_000_000, 1_000_000, 2_000_000, "P", "Draft agreements: Rp1–2M range."),
    ("apprentice_pay", "Associate / apprentice pay (35 people, each per month)", "IDR", 0, 0, 0, "P", "No paid associate compensation is on record. Verify before publishing."),
    ("platform", "Platform & software (HQ: Vercel, Claude, Canva, Supabase)", "IDR/mo", 1_160_000, 1_160_000, 1_160_000, "E", "BUD-0007 Rp9.3M / 8 months."),
    ("elco_hosting", "Elco hosting, database and domains", "IDR/mo", 1_300_000, 1_300_000, 1_300_000, "E", "Financial audit 19 Dec; real invoice to check."),
    ("admin", "Accounting and admin (both companies)", "IDR/mo", 600_000, 600_000, 600_000, "P", "Audit 19 Dec."),
    ("trademark", "Elco trademark filing (Feb)", "IDR", 3_500_000, 3_500_000, 3_500_000, "P", "Audit 19 Dec."),
    ("mkt_iel", "IELSco paid marketing", "IDR/mo", 1_500_000, 4_000_000, 8_000_000, "P", "Q1 plan: Rp5M January test (TSK-0435)."),
    ("mkt_elc", "Elco paid marketing", "IDR/mo", 500_000, 2_000_000, 4_000_000, "P", "Q1 plan: Rp3M February test (TSK-0436); gated on revenue."),
    ("crs_mkt_pct", "Elcourse marketing (share of course revenue)", "%", 15, 15, 15, "P", "Rule: marketing capped at 25% of last month's course revenue."),
    ("events", "Events & activations (Connect, Elco challenge, webinars, Step Up Day)", "IDR/yr", 10_000_000, 40_000_000, 100_000_000, "P", "Events portfolio in the 2027 plan."),
    ("contingency_pct", "Contingency on operating costs", "%", 15, 10, 10, "P", "Company OS assumption model.contingency_pct."),
    ("tax_pct", "Final income tax on gross revenue", "%", 0.5, 0.5, 0.5, "P", "PP 55/2022 small-company rate; eligibility not confirmed by a tax adviser."),
    ("loan_repay", "Andrew loan principal repayment (June, cash only)", "IDR", 12_000_000, 12_000_000, 12_000_000, "C", "BUD-0004 approved."),
    # ── User growth ──
    ("iel_users_end", "IELSco registered users on 31 Dec 2027", "users", 6_000, 15_000, 35_000, "E", "Founder target 50,000. Today 575 verified (A). Q1 commit 3,500 new (DOC-0174)."),
]

A = {row[0]: {"label": row[1], "unit": row[2], "conservative": row[3], "base": row[4], "ambitious": row[5], "evidence": row[6], "basis": row[7]} for row in ASSUMPTIONS}

GIF_SALES_PHASE = [0.15, 0.15, 0.20, 0.20, 0.20, 0.10, 0, 0, 0, 0, 0, 0]        # seats sold by month
ELCO_USER_WEIGHTS = [4, 5, 6, 6, 7, 8, 9, 9, 10, 11, 12, 13]                     # new users by month (sum 100)
IEL_USER_WEIGHTS = [5, 7, 8, 9, 10, 9, 7, 7, 9, 10, 10, 9]                       # GIF-heavy H1, campus Q3–Q4
SEAT_PHASE = [0, 0.15, 0.15, 0.10, 0.05, 0.05, 0, 0.15, 0.15, 0.10, 0.05, 0.05]  # campus seats by semester
SPONSOR_PHASE = [0, 0, 0, 0.10, 0.10, 0.10, 0.15, 0.15, 0.10, 0.10, 0.10, 0.10]
INST_PHASE = [0, 0, 0, 0.10, 0.10, 0.10, 0.05, 0.15, 0.15, 0.15, 0.10, 0.10]
EVENT_PHASE = [0.04, 0.10, 0.08, 0.08, 0.10, 0.06, 0.08, 0.10, 0.10, 0.12, 0.08, 0.06]
SU_MONTHS = [2, 5, 8, 11]
GI_MONTHS = [7, 10]
CIRCLE_PREMIUM_MONTHS = [3, 6, 9]

ELCO_START_USERS = 92
IEL_START_USERS = 575


def run(s: str) -> dict:
    v = {k: A[k][s] for k in A}
    L: dict[str, list[float]] = {}

    def line(name: str) -> list[float]:
        L[name] = [0.0] * 12
        return L[name]

    # GIF Summer 2027: revenue recognised on delivery (July); cash = 1/3 deposit when sold, balance in June.
    seb = 3
    sf_new = max(v["gif_sf"] - seb, 0)
    gif_ticket = seb * v["gif_seb_price"] + sf_new * v["gif_sf_price"] + v["gif_pf"] * v["gif_pf_price"]
    delegates = v["gif_sf"] + v["gif_pf"] + v["gif_ff"]
    rev = line("rev_gif_s27"); rev[6] = gif_ticket
    spn = line("rev_gif_sponsor"); spn[6] = v["gif_sponsor"]
    cg = line("cost_gif_direct")
    cg[6] = delegates * v["gif_var"] + v["gif_fixed"] * 0.7
    for m in range(1, 6):
        cg[m] += v["gif_fixed"] * 0.3 / 5                                       # Feb–Jun: marketing, legal, deposits
    fee = line("cost_gif_fees"); fee[6] = gif_ticket * v["gif_fee_pct"] / 100
    inc = line("cost_gif_partner")
    for m in range(12):
        inc[m] = sf_new * GIF_SALES_PHASE[m] * v["gif_partner_share"] / 100 * v["gif_partner_incentive"]
    gif_cash = line("cash_gif_in")
    sold_value = sf_new * v["gif_sf_price"] + v["gif_pf"] * v["gif_pf_price"]
    for m in range(6):
        gif_cash[m] = sold_value * GIF_SALES_PHASE[m] / 3
    gif_cash[5] += sold_value * 2 / 3 + seb * v["gif_seb_price"] - 8_066_000      # SEB deposits already collected in 2026
    gif_cash[6] += v["gif_sponsor"]

    w = line("rev_gif_winter"); w[11] = v["gifw_rev"]
    wc = line("cost_gif_winter"); wc[11] = v["gifw_rev"] * (1 - v["gifw_margin"] / 100)

    # Elco users and B2C purchases.
    eu = line("elco_users"); en = line("elco_new_users"); ep = line("elco_paid_orders")
    added = v["elco_users_end"] - ELCO_START_USERS
    total, paying = ELCO_START_USERS, 0.0
    for m in range(12):
        new = added * ELCO_USER_WEIGHTS[m] / 100
        total += new
        paying = paying * v["elco_repeat"] / 100 + new * v["elco_conv"] / 100
        en[m], eu[m], ep[m] = new, total, paying
    r = line("rev_elco_b2c"); c = line("cost_elco_b2c")
    for m in range(12):
        r[m] = ep[m] * v["elco_arpu"]; c[m] = ep[m] * v["elco_unit_cost"]
    rs = line("rev_elco_b2b"); cs = line("cost_elco_b2b")
    for m in range(12):
        price = v["elco_seat_price"] if m < 6 else v["elco_seat_price_renewal"]   # launch price H1, renewals H2 (OD-0112)
        rs[m] = v["elco_seats"] * SEAT_PHASE[m] * price; cs[m] = v["elco_seats"] * SEAT_PHASE[m] * v["elco_seat_cost"]
    for m in (8, 9, 10):
        rs[m] += v["elco_licences"] / 3 * v["elco_licence_price"]; cs[m] += v["elco_licences"] / 3 * v["elco_licence_price"] * 0.15

    # IELSco users.
    iu = line("iel_users"); inew = line("iel_new_users")
    added, total = v["iel_users_end"] - IEL_START_USERS, IEL_START_USERS
    for m in range(12):
        n = added * IEL_USER_WEIGHTS[m] / 100; total += n; inew[m], iu[m] = n, total

    # Elcourse.
    st = line("crs_students"); r = line("rev_course"); c = line("cost_course")
    for m in range(12):
        st[m] = v["crs_start"] + (v["crs_end"] - v["crs_start"]) * m / 11
        r[m] = st[m] * v["crs_arpu"]; c[m] = r[m] * (v["crs_direct_pct"] + v["crs_fee_pct"]) / 100

    # Step Up readiness + Global Internship.
    r = line("rev_stepup"); c = line("cost_stepup"); p = line("stepup_participants")
    for mo in SU_MONTHS[: int(v["su_cohorts"])]:
        p[mo - 1] = v["su_participants"]
        r[mo - 1] = v["su_participants"] * v["su_arpu"]
        c[mo - 1] = v["su_cohort_cost"] + v["su_participants"] * v["su_unit_cost"] + r[mo - 1] * 0.03
    r = line("rev_global_internship"); c = line("cost_global_internship")
    for mo in GI_MONTHS[: int(v["gi_cohorts"])]:
        r[mo - 1] = v["gi_participants"] * v["gi_price"]; c[mo - 1] = r[mo - 1] * v["gi_cost_pct"] / 100

    # IELS Circle.
    c = line("cost_circle"); r = line("rev_circle_premium"); cp = line("cost_circle_premium")
    for m in range(12):
        c[m] = v["circle_cap"]
    for mo in CIRCLE_PREMIUM_MONTHS[: int(v["circle_premium_cohorts"])]:
        r[mo - 1] = v["circle_premium_size"] * v["circle_premium_price"]; cp[mo - 1] = r[mo - 1] * 0.6

    # Other revenue.
    r = line("rev_sponsor_other")
    for m in range(12): r[m] = v["sponsor_other"] * SPONSOR_PHASE[m]
    r = line("rev_institutional"); c = line("cost_institutional")
    for m in range(12):
        r[m] = v["inst_contracts"] * v["inst_value"] * INST_PHASE[m]; c[m] = r[m] * (1 - v["inst_margin"] / 100)

    # Operating costs.
    team = line("opex_team")
    for m in range(12):
        team[m] = 2 * v["founder_pay"] + 6 * (v["mgr_q1"] if m < 3 else v["mgr_later"]) + 35 * v["apprentice_pay"]
    plat = line("opex_platform"); mk = line("opex_marketing"); ev = line("opex_events"); adm = line("opex_admin")
    for m in range(12):
        plat[m] = v["platform"] + v["elco_hosting"]
        mk[m] = v["mkt_iel"] + v["mkt_elc"] + L["rev_course"][m] * v["crs_mkt_pct"] / 100
        ev[m] = v["events"] * EVENT_PHASE[m]
        adm[m] = v["admin"] + (v["trademark"] if m == 1 else 0)

    rev_keys = [k for k in L if k.startswith("rev_")]
    direct_keys = ["cost_gif_direct", "cost_gif_fees", "cost_gif_partner", "cost_gif_winter", "cost_elco_b2c", "cost_elco_b2b", "cost_course",
                   "cost_stepup", "cost_global_internship", "cost_circle_premium", "cost_institutional"]
    opex_keys = ["opex_team", "opex_platform", "opex_marketing", "opex_events", "opex_admin", "cost_circle"]
    R = [sum(L[k][m] for k in rev_keys) for m in range(12)]
    D = [sum(L[k][m] for k in direct_keys) for m in range(12)]
    O0 = [sum(L[k][m] for k in opex_keys) for m in range(12)]
    cont = line("opex_contingency")
    for m in range(12): cont[m] = O0[m] * v["contingency_pct"] / 100
    tax = line("tax")
    for m in range(12): tax[m] = R[m] * v["tax_pct"] / 100
    O = [O0[m] + cont[m] for m in range(12)]
    GP = [R[m] - D[m] for m in range(12)]
    NP = [GP[m] - O[m] - tax[m] for m in range(12)]
    L["total_revenue"], L["total_direct"], L["gross_profit"], L["total_opex"], L["net_profit"] = R, D, GP, O, NP

    # Cash flow: revenue recognised at delivery for GIF S27 is replaced by its cash timing; everything else is cash on sale.
    cash = line("net_cash_flow")
    for m in range(12):
        inflow = R[m] - L["rev_gif_s27"][m] - L["rev_gif_sponsor"][m] + gif_cash[m]
        out = D[m] + O[m] + tax[m] + (v["loan_repay"] if m == 5 else 0)
        cash[m] = inflow - out
    return {"scenario": s, "lines": L, "totals": {k: sum(x) for k, x in L.items()}}


def by_company(res: dict) -> dict:
    L = res["lines"]
    t = lambda keys: sum(sum(L[k]) for k in keys)
    elco_rev = t(["rev_elco_b2c", "rev_elco_b2b"])
    elco_direct = t(["cost_elco_b2c", "cost_elco_b2b"])
    elco_opex = 12 * (A["elco_hosting"][res["scenario"]] + A["mkt_elc"][res["scenario"]]) + A["trademark"][res["scenario"]] + 6 * A["admin"][res["scenario"]]
    return {"elco_revenue": elco_rev, "elco_contribution": elco_rev - elco_direct, "elco_direct_opex": elco_opex,
            "elco_operating_result": elco_rev - elco_direct - elco_opex}


def main(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    results = {s: run(s) for s in SCEN}
    for s in SCEN:
        results[s]["company"] = by_company(results[s])
    (out / "model.json").write_text(json.dumps({"assumptions": A, "results": results}, indent=1))
    write_xlsx(out / "2027-financial-model.xlsx", results)
    for s in SCEN:
        T = results[s]["totals"]
        print(f"{s:13s} revenue {T['total_revenue']/1e6:8.1f}M  gross {T['gross_profit']/1e6:8.1f}M  opex {T['total_opex']/1e6:7.1f}M  "
              f"net {T['net_profit']/1e6:8.1f}M  cash {T['net_cash_flow']/1e6:8.1f}M  elco users {results[s]['lines']['elco_users'][-1]:.0f}  "
              f"iel users {results[s]['lines']['iel_users'][-1]:.0f}")


LABELS = {
    "rev_gif_s27": "GIF Summer 2027 delegate fees (recognised on delivery, Jul)",
    "rev_gif_sponsor": "GIF sponsorship (signed only)",
    "rev_gif_winter": "GIF Winter 2027 (proposal)",
    "rev_elco_b2c": "Elco AI B2C plans and passes",
    "rev_elco_b2b": "Elco AI campus seats and licences (B2B)",
    "rev_course": "Elcourse tuition",
    "rev_stepup": "Step Up readiness cohorts",
    "rev_global_internship": "Step Up Global Internship track (proposal)",
    "rev_circle_premium": "IELS Circle premium (proposal)",
    "rev_sponsor_other": "Other sponsorship (Elco challenge, Connect, Step Up)",
    "rev_institutional": "IELSco institutional programmes (B2B)",
    "cost_gif_direct": "GIF S27 delivery (variable + fixed)",
    "cost_gif_fees": "GIF payment costs",
    "cost_gif_partner": "GIF recruitment partner incentives",
    "cost_gif_winter": "GIF Winter 2027 delivery",
    "cost_elco_b2c": "Elco B2C AI and payment costs",
    "cost_elco_b2b": "Elco B2B seat and licence costs",
    "cost_course": "Elcourse tutors, Elco AI and fees",
    "cost_stepup": "Step Up delivery",
    "cost_global_internship": "Global Internship delivery",
    "cost_circle_premium": "Circle premium delivery",
    "cost_institutional": "Institutional programme delivery",
    "opex_team": "Team pay (founders, managers; associates Rp0)",
    "opex_platform": "Platform, software and Elco hosting",
    "opex_marketing": "Paid marketing (IELSco, Elco, Elcourse share)",
    "opex_events": "Events and activations",
    "opex_admin": "Accounting, admin, trademark",
    "cost_circle": "IELS Circle community cost cap",
    "opex_contingency": "Contingency",
    "tax": "Final tax on revenue (0.5%, unconfirmed)",
}


def write_xlsx(path: Path, results: dict) -> None:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    wb = Workbook()
    navy = PatternFill("solid", fgColor="2F4157"); white = Font(color="FFFFFF", bold=True); bold = Font(bold=True)
    idr = '#,##0;[Red]-#,##0'

    ws = wb.active; ws.title = "README"
    rows = [
        ["2027 Financial Projection and Profit Plan · IELSco, Elco AI and HQ"],
        ["Founders only. Draft for Founder review, 21 Dec 2026. Nothing here is approved spend, contracted revenue or a promise to anyone."],
        [""],
        ["How to read it"],
        ["Assumptions: every input, by scenario, with its evidence label (A actual, C committed/published, E estimate, P proposal, F founder target) and basis."],
        ["Conservative / Base / Ambitious: monthly P&L, quarterly and annual totals (formulas), and net cash flow."],
        ["Summary: the three scenarios side by side and the gap to the IDR 1,000,000,000 net profit ambition."],
        ["Revenue = recognised in the month delivered (GIF S27 in July). Cash = when money arrives (GIF deposits Jan–Jun). Contracted revenue today: GIF 3 Super Early Bird seats only."],
        ["IELSco and Elco are separate companies. Elco lines are shown separately in Summary; HQ costs are not moved between companies without an inter-company agreement."],
        ["Engine: scripts/company-os/plan-2027/model.py in the ielsco repo. Change an assumption there (or here, then copy back) and re-run."],
    ]
    for r in rows: ws.append(r)
    ws["A1"].font = Font(bold=True, size=14); ws.column_dimensions["A"].width = 150

    ws = wb.create_sheet("Assumptions")
    ws.append(["Key", "Assumption", "Unit", "Conservative", "Base", "Ambitious", "Evidence", "Basis"])
    for c in ws[1]: c.fill = navy; c.font = white
    for k, a in A.items():
        ws.append([k, a["label"], a["unit"], a["conservative"], a["base"], a["ambitious"], a["evidence"], a["basis"]])
    for col, wdt in zip("ABCDEFGH", [20, 62, 11, 15, 15, 15, 9, 90]): ws.column_dimensions[col].width = wdt
    for row in ws.iter_rows(min_row=2, min_col=4, max_col=6):
        for c in row: c.number_format = '#,##0.##'

    order_rev = [k for k in LABELS if k.startswith("rev_")]
    order_direct = [k for k in LABELS if k.startswith("cost_") and k != "cost_circle"]
    order_opex = ["opex_team", "opex_platform", "opex_marketing", "opex_events", "opex_admin", "cost_circle", "opex_contingency"]
    for s in SCEN:
        L = results[s]["lines"]
        ws = wb.create_sheet(s.capitalize())
        head = ["Line"] + MONTHS + ["Q1", "Q2", "Q3", "Q4", "FY 2027"]
        ws.append(head)
        for c in ws[1]: c.fill = navy; c.font = white
        def put(label, vals=None, formula_rows=None, style=None, sign=1):
            r = ws.max_row + 1
            ws.cell(r, 1, label)
            for m in range(12):
                col = get_column_letter(m + 2)
                if vals is not None: ws.cell(r, m + 2, round(vals[m] * sign))
                elif formula_rows: ws.cell(r, m + 2, formula_rows(col))
            for q in range(4):
                a, b = get_column_letter(2 + 3 * q), get_column_letter(4 + 3 * q)
                ws.cell(r, 14 + q, f"=SUM({a}{r}:{b}{r})")
            ws.cell(r, 18, f"=SUM(B{r}:M{r})")
            for c in ws[r][1:]: c.number_format = idr
            if style:
                for c in ws[r]: c.font = style
            return r
        ws.append(["REVENUE"]); ws.cell(ws.max_row, 1).font = bold
        rr = [put(LABELS[k], L[k]) for k in order_rev]
        R = put("Total revenue", formula_rows=lambda col: f"=SUM({col}{rr[0]}:{col}{rr[-1]})", style=bold)
        ws.append(["DIRECT COSTS"]); ws.cell(ws.max_row, 1).font = bold
        dd = [put(LABELS[k], L[k]) for k in order_direct]
        D = put("Total direct costs", formula_rows=lambda col: f"=SUM({col}{dd[0]}:{col}{dd[-1]})", style=bold)
        GP = put("Gross profit", formula_rows=lambda col: f"={col}{R}-{col}{D}", style=bold)
        ws.append(["OPERATING EXPENSES"]); ws.cell(ws.max_row, 1).font = bold
        oo = [put(LABELS[k], L[k]) for k in order_opex]
        O = put("Total operating expenses", formula_rows=lambda col: f"=SUM({col}{oo[0]}:{col}{oo[-1]})", style=bold)
        T = put(LABELS["tax"], L["tax"])
        put("NET PROFIT", formula_rows=lambda col: f"={col}{GP}-{col}{O}-{col}{T}", style=Font(bold=True, color="2F4157"))
        ws.append([])
        put("Net cash flow (deposits in Jan–Jun, loan repayment in Jun)", L["net_cash_flow"], style=bold)
        ws.append([])
        ws.append(["DRIVERS"]); ws.cell(ws.max_row, 1).font = bold
        for k, lab in [("iel_new_users", "IELSco new registered users"), ("iel_users", "IELSco registered users (end of month)"),
                       ("elco_new_users", "Elco new registered users"), ("elco_users", "Elco registered users (end of month)"),
                       ("elco_paid_orders", "Elco paying customers in month"), ("crs_students", "Elcourse paying students"),
                       ("stepup_participants", "Step Up participants (cohort months)")]:
            r = ws.max_row + 1; ws.cell(r, 1, lab)
            for m in range(12): ws.cell(r, m + 2, round(L[k][m])).number_format = '#,##0'
        ws.column_dimensions["A"].width = 58
        for i in range(2, 19): ws.column_dimensions[get_column_letter(i)].width = 14
        ws.freeze_panes = "B2"

    ws = wb.create_sheet("Summary", 1)
    ws.append(["IDR, FY 2027", "Conservative", "Base", "Ambitious"])
    for c in ws[1]: c.fill = navy; c.font = white
    def tot(s, k): return round(results[s]["totals"][k])
    rows = [("Total revenue", "total_revenue"), ("Gross profit", "gross_profit"), ("Operating expenses", "total_opex"), ("Tax", "tax"),
            ("Net profit", "net_profit"), ("Net cash flow", "net_cash_flow")]
    for lab, k in rows: ws.append([lab] + [tot(s, k) for s in SCEN])
    ws.append(["Gap to IDR 1,000,000,000 net profit"] + [1_000_000_000 - tot(s, "net_profit") for s in SCEN])
    ws.append([])
    ws.append(["Revenue by stream"])
    for k in order_rev: ws.append([LABELS[k]] + [tot(s, k) for s in SCEN])
    ws.append([])
    ws.append(["Elco AI (PT Elco Edukasi Berkah Indonesia) shown separately"])
    for lab, k in [("Elco revenue", "elco_revenue"), ("Elco contribution after AI and fees", "elco_contribution"), ("Elco own operating costs (hosting, paid marketing, trademark, admin share)", "elco_direct_opex"), ("Elco operating result before any HQ share", "elco_operating_result")]:
        ws.append([lab] + [round(results[s]["company"][k]) for s in SCEN])
    ws.append([])
    ws.append(["Users on 31 Dec 2027 (forecast, not target)"])
    ws.append(["IELSco registered users (founder target 50,000)"] + [round(results[s]["lines"]["iel_users"][-1]) for s in SCEN])
    ws.append(["Elco registered users (founder target 15,000)"] + [round(results[s]["lines"]["elco_users"][-1]) for s in SCEN])
    for row in ws.iter_rows(min_row=2, min_col=2, max_col=4):
        for c in row: c.number_format = idr
    ws.column_dimensions["A"].width = 72
    for col in "BCD": ws.column_dimensions[col].width = 18
    wb.save(path)


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else "out"))
