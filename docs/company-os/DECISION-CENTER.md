# Company OS: Decision Center

`/os/decisions` is where founders and managers see every open company decision, answer it by choosing one of its
options, and where the OS then updates every record the decision changes. Company figures never go into this file,
code or migrations: decision content is entered in the OS.

## What existed before (audit, 23 Dec 2026)

| Store | What it held | What was missing |
|---|---|---|
| `os_decisions` (OD-xxxx) | The company decision log: text, rationale, status Proposed/Approved/Rejected/Superseded | No options, no owner or deadline, no link to what the decision changes, no history |
| `os_programme_decisions` (GIF, Step Up) | Structured decisions with options, a recommendation, a founder answer flow, fact updates and released tasks | Only inside each programme page; writes an OD when decided, which duplicated earlier proposed ODs |
| `os_plan_decisions` | A manager accepting or rejecting a planning suggestion | Division planning only |
| `os_approvals` | Approvals of cross-division requests | Request workflow only |
| Tasks | Many tasks were really decisions ("Decide…", "Founder: decide…", blocked "waiting for the Founder") | Nothing tied the answer back to the task |

## Design

Nothing is duplicated. `os_decisions` stays the one company decision record and becomes the decision memory; the
programme registers keep their own answer flow and are listed beside it.

```
os_decisions (OD)  ──<  os_decision_impacts   what changes when an option is approved
        │          ──<  os_decision_events    permanent history (cannot be edited or deleted)
        │
        ├── source: task · programme decision · budget · product price · manual
        └── supersedes / superseded_by          a changed decision never overwrites the old one

os_decision_inbox (view)  = open ODs ∪ open programme decisions, one row per decision
os_decision_candidates()  = tasks and finance records that look like decisions but have no record yet
```

### A decision record

Title, question, background, why it is needed, implications, relevant discussion, who proposed it, who is
responsible, deadline, priority, department, project, who approves (founders, or founders and the department
manager), and the options. Each option has a kind:

| Kind | What choosing it does |
|---|---|
| approve / alternative | Approves; applies the impact map for that option |
| analysis | Status Under Review; the owner is told what is missing |
| reject | Status Rejected; nothing else changes |

A decision recorded before the Decision Center (no options) gets three: approve as proposed, request further
analysis, reject.

Statuses: Pending (stored as `Proposed`), Under Review, Approved, Implemented, Rejected, Superseded.

### The impact map

One row per record that must change. Modules and what may change automatically:

| Module | Automatic | Otherwise |
|---|---|---|
| Finance products (unit costs, prices) | cost, group cost, price, cost basis, evidence, note | — |
| Finance plan lines | amount, status, basis, note | — |
| Budgets | a note only | an approved amount changes only through a new budget approval |
| Tasks | status, blocker, deadline, priority, owner, note | — |
| Timeline | status, deadline, note | — |
| Documents (Drive) | marked out of date (`drift_findings`) | the owner edits the text: follow-up task |
| KPIs, anything else | — | follow-up task |

When an impact is added, the current value is stored as `expected_value`. At approval the OS compares it with the
value then. The 12-month plan, margins and break-even in the Financial Command Center are calculated from the
product and plan records, so they recalculate as soon as those change.

### Answering: `os_decision_decide`

One database function, one transaction:

1. Checks the approver (founders; a department manager only where the decision says so).
2. Requires a reason when the choice is not the recommendation, or is analysis or rejection.
3. If any financial record changes, refuses until the person confirms (`p_confirm`).
4. Applies each impact. A **financial** impact that cannot be applied safely (record missing, or changed since the
   proposal) **rolls the whole decision back**: nothing is half-applied. Any other impact that cannot be applied
   becomes a **follow-up task** for the person named, with what to update and why.
5. Records the chosen option, rationale, who, when, effective date, the original proposal text, and each previous
   and new value.
6. Writes the announcement (what was decided, what changed, why, when it takes effect, who implements, where) and
   notifies only: founders, managers of each department the decision touches, the owner and proposer, owners of
   the tasks it changes or creates, and anyone named on an impact.
7. Status becomes Implemented at once if nothing is left to do, otherwise when the last follow-up task is closed.

The weekly update already drafts an item for every decision (`os_decisions_capture`), and row changes appear in
Change history.

### Programme decisions

GIF and Step Up decisions are answered on their own pages (they update programme facts and release tasks). When one
is decided, the OD it writes is tagged with its code, an earlier proposed OD for the same code is marked Superseded,
tasks named "(CODE)" are closed, and the same people are notified.

### Revising

`os_decision_revise` opens a new pending decision with the same options and an impact map re-based on today's
values. The old one is marked Superseded and keeps everything it changed.

## Who can do what

| | Founder | Department manager | Finance | Others |
|---|---|---|---|---|
| See decisions | All | Their company's, per sensitivity | Per sensitivity | Per sensitivity |
| Record or capture | Yes | In their department | — | No |
| Map non-financial impacts | Yes | Their department's decisions | — | Owner only |
| Map financial impacts | Yes | No | Yes | No |
| See financial values in the map | Yes | No | Yes | No |
| Answer | Yes | Only decisions marked for the department manager | No | No |

Row-level security and the functions enforce this, not the page.

## Code

- `supabase/migrations/20270125000000_company_os_decision_center.sql`
- `src/lib/os/decisions.ts` (filters, defaults, display; no database)
- `src/components/os/decisions.tsx`, `src/app/os/(app)/decisions/`

## Tests

```bash
node --test tests/company-os-decisions.test.mjs
node tests/db/company-os-decision-center.pglite.mjs supabase/migrations   # copy next to a PGlite install
```
