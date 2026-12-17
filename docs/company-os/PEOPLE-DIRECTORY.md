# Organization & People Directory

`/os/people` in Company OS: an **Org chart** (default), a **Directory** of profile cards and the **List** table. Click
anyone for their profile; *Open full profile* goes to `/os/people/<id>` (work, projects, tasks, private employment).

## Where the data comes from (no duplicate people)
| What | Source | Who changes it |
| --- | --- | --- |
| Name, OS role (founder / manager / member), status | `os_people` | Founders (Admin) |
| Job title, reports to | `os_person_profiles.title`, `.manager_person_id` | Founders; a title also by the person's manager |
| Division, division manager | `os_person_divisions` (`is_manager`) | Founders (Admin) |
| Departments and their order | `src/lib/os/org.ts` | Code |
| Work email | `os_people.google_account` | Founders (Admin) |
| Preferred name, short bio, LinkedIn, Instagram, photo | `os_person_directory` | The person (founders can fix text) |
| Photo fallback | the account's Google / Elco-Pass photo | — |

Migration `20270109100000_company_os_people_directory.sql`:
- `os_person_directory` (one row per person, RLS: staff read; no direct writes).
- `os_update_my_directory_profile()` edits only your own row; role, department, manager and status are not parameters.
  `os_set_directory_profile()` lets founders fix someone's text.
- `os_people_directory()` returns everyone active/onboarding with a staff role, to OS staff only (guests, apprentices
  and outsiders get nothing). Bio and social links come only from the directory profile, never from the member's
  public Elco-Pass profile (it has its own privacy settings); *Fill empty fields from my Elco-Pass profile* copies them
  only when the person asks.
- Job title is no longer self-editable: `os_person_profiles_before_write` now allows a title change only by a founder,
  the person's manager, or privileged server code (the reporting line was already founder-only).
- Photos go to the existing public `member-avatars` bucket under the person's own folder (`<user id>/os-<random>.webp`),
  cropped to a square and resized to 512 px in the browser, uploaded with a one-year cache; the old photo is removed
  when it is replaced.

## Org chart rules
- Leadership: founders, the one who reports to no other founder first (CEO), then the others.
- Each department's lead is the founder its division managers report to (falls back to the lead named in `org.ts`).
- Under each division: its manager(s), then members. People in no division are listed under *Not in a division yet*,
  so nobody disappears. Reporting lines are never inferred: "reports to" is always `manager_person_id`.
- Managers get a *My direct reports* filter; everyone can search by name, title, department or division.

## Tests
- `tests/company-os-people-directory.test.mjs` (npm test): chart, filters, names, link normalisation.
- `tests/db/company-os-people-directory.pglite.mjs`: access, self-edit, validation, title and reporting-line guards.
