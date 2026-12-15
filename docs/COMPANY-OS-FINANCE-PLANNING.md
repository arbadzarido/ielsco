# Company OS: Financial Command Center

One plan for both companies at `/os/finance/center`. It answers: what do we have, what do we owe each month, what must we
sell, and when does it pay for itself.

This repository is public. Company figures, bank lines, pay and loans never go into code, migrations, tests or pull
requests. They are entered in the OS.

## Rules the system follows

- **Proven, agreed, estimated, proposed and unknown stay apart.** Every cost carries one of these labels. An unknown cost
  has no amount. It is named beside each total and is never counted as zero.
- **Cash is typed, not calculated.** There are two sources: the Midtrans balance and the PT bank account. Someone copies
  the real balance in, with its date. Older balances stay in the history.
- **Only lines marked Business count.** Unclear bank lines wait under Needs review and change no total.
- **Loans, owner money and reimbursements are not sales or costs.** They appear in their own columns.
- **Nothing here changes a live price, pays a bill or sends money.** Prices and pay in the plan are advice until they are
  approved and changed where they live.

## Tabs

| Tab | Use |
|---|---|
| Overview | Cash, monthly bills, the three scenarios, what needs attention |
| Transactions | Sort bank lines, add, edit, delete and restore. Totals recalculate at once |
| Expenses | What is due, recurring costs, a 12-month calendar, a payment request from a bill |
| Revenue | Products, margin per sale, break-even, planned sales by month, a price calculator |
| Budgets | Approved, spent, committed, remaining, expected and difference. A change needs a new approval |
| Plan | 12-month profit and cash, "what if only half of sales happen", assumptions, plan import |
| Pay | Founders only: proposed, agreed in writing, paid |
| Investments | Worst, expected and best return. No return is shown when sales can't be traced |
| Reports | Management report, real cash flow, profit and loss, projects, budgets, CSV and print |

## Who sees what

| | Founder | Finance | Division lead | Others |
|---|---|---|---|---|
| Plan, products, budgets | Edit | By Finance role | Own division's budgets, on Expenses and income | No |
| Business transactions | Edit | Read, without founder-only lines | No | No |
| Lines that need review, or are personal | Edit | No | No | No |
| Loans marked founder-only | Edit | No | No | No |
| Pay per person | Edit | Monthly total only | No | No |

Row-level security in Postgres decides this, not the page. Deleting a transaction marks it Deleted, so it stops counting
but can be restored, and each change is in the audit log.

## Where the code is

- `supabase/migrations/20270108000000_company_os_financial_planning.sql`: tables, policies, functions
- `src/lib/os/fpa.ts`: all the maths, with no database or React
- `src/components/os/fpa/`: the tabs
- `src/app/os/(app)/finance/center/page.tsx`: the page

## How the projection works

- It starts next month and runs 12 months, from the latest typed balances.
- Revenue counts when it is earned: at the sale, spread over months, or on delivery. Cash counts when customers pay.
- Bills that repeat less often than monthly hit cash in the month they are due.
- Contingency, tax, churn, the exchange rate and the reserve are assumptions with three values each. Edit them in Plan.
- "Sales needed" uses the margin of everyday sales. A programme delivered once is left out, because its money pays its
  own costs first.

## Import

A founder can load a JSON file in Plan with `plan_items`, `compensation`, `products` (each with a `forecast`),
`investments` and `records`. Every row has a `ref`. Loading the same file again adds nothing twice, and rows edited in the
OS are kept unless "replace" is chosen.

## Tests

```bash
node --test tests/company-os-fpa.test.mjs       # the maths
node tests/db/company-os-fpa.pg.mjs             # permissions and behaviour on a real Postgres
node tests/e2e/company-os-fpa.e2e.mjs           # in a browser; stack in tests/e2e/company-os/README.md
```
