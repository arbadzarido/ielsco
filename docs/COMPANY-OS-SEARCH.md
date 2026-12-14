# Company OS search

One search box for the whole Company OS: Ctrl+K / ⌘K / `/`, the sidebar's **Search…** entry, or the magnifier in the
phone top bar. No external search service and no AI call per query.

## Architecture

```
SearchPalette (client)                      Postgres (Supabase)
  parseQuery()  ── deterministic intent ──►  public.os_search(...)            SECURITY INVOKER
  Help + handbook matched in the browser       └ os_private.search_candidates   SECURITY DEFINER, ranked matches from
                                                 │                               public.os_search_index (no user access)
                                                 └ public.os_search_visible      per candidate, re-reads the source row
                                                                                 under the caller's own RLS
  os_search_related(type, id)                SECURITY INVOKER, real foreign keys only
  os_search_log(...)                         analytics, normalised query ≤ 80 chars, 90-day retention
```

* **Index**: `public.os_search_index`, one row per record, kept current by `os_search_sync` triggers on 30 source
  tables (insert/update/delete), plus renames of people and projects. `os_private.search_build(type, id)` builds a row;
  `os_search_reindex()` (founders; nightly cron) rebuilds everything. Triggers never block the original write.
* **Permissions**: the index has RLS on, no policies and no grants for `anon`/`authenticated`. The matcher only runs
  inside `os_search` (guarded by a transaction-local setting, and `os_private` is not exposed through the API). Every
  candidate is checked with `os_search_visible`, which selects the source row as the caller, so a result appears if and
  only if the caller can already open that record. Counts are of visible rows only ("N+" when not all were checked).
* **Document text**: `public.os_search_doc_text` (no user access). `src/lib/os/search-indexer.ts` reads Drive files
  registered as Company OS documents with the founders' Drive connection; Google Docs/Slides are exported as text, Sheets
  as CSV, PDF/DOCX/XLSX/PPTX are parsed in memory by `src/lib/os/doc-text.ts`. Files are never changed, moved or copied.
  Over 15 MB, scanned, encrypted or unsupported files are stored as `metadata_only` with a reason; read errors as `failed`
  (retried up to 3 times, 6 h apart). Text is capped at 200,000 characters. Re-read when Drive's modified time changes.
  Runs nightly (`/api/cron/os-search`, 19:00 UTC = 02:00 WIB) and from Admin → Search → "Index documents now".

## Entities

Tasks, assignments and reports (`os_tasks.kind`), projects, objectives, milestones (timeline items), documents,
agreements, letters, people, divisions, recruitment candidates, period reports, performance reviews, calendar events,
meetings, partnerships, requests, KPIs, campaigns, content items and feedback-matrix improvements. Help Center articles
and handbook guides are searched in the browser from the same lists (and audience rules) the Help Center uses.

## Ranking

| Signal | Points |
| --- | --- |
| Exact ID | 100 |
| Exact title / title starts with / title contains | 80 / 45 / 30 |
| Full-text rank (weights: title+ID A, owner/project/division/keywords B, description C, file text D) | up to 40 |
| Any-word fallback (several words, few full matches) | up to 25 |
| Similar spelling (trigram, only when precise matching finds fewer than 5) | up to 30 |
| Open or blocked work | +2 |
| Recency (90-day decay) | up to +3 |

Sort can also be Most recent, A to Z or Deadline. Browsing with filters only sorts newest first.

## Query understanding (no AI)

`src/lib/os/search.ts` turns words into removable filters, only when other words remain (so "tasks" alone is a search
with a "look in Tasks" suggestion):

| Query | Read as |
| --- | --- |
| overdue tasks Ren | Tasks · Overdue · Owner: Ren |
| GIF Bangladesh delegates | gif OR "global impact fellowship", bangladesh, delegate(s)/participant |
| manager feedback | Reports (incl. feedback matrix) · manager/lead |
| how to submit a report | Help first; "Reports" offered as another place to look |
| Elco investor proposal | Workspace Elco AI · Documents · investor |
| blocked growth projects | Projects · Blocked · Division Growth |
| pdf contracts this week | Documents · PDF · this week |
| TSK-0342 | that record only |

Ambiguous names (two people called Andi) are searched as text, never guessed. Aliases are managed by founders in
Admin → Search and only widen matching. A few Bahasa Indonesia words are understood (tugas, laporan, rapat, terlambat…).

## Analytics

Founders see searches, people searching, opened results, median/p95 time, top searches and searches with no results
(Admin → Search). Stored: person, normalised query (≤ 80 chars), categories, result count, duration, opened type/id and
rank. Kept 90 days. Nothing is created from a search.

## Performance

Indexes: GIN on the tsvector, GIN trigram on title / all text / key, B-tree on type, division, owner, project, dates,
`lower(id)`, `updated_at`. The matcher builds only the conditions a query needs and runs with seq scans discouraged so
the indexes are combined. Visibility is checked in batches of 50 per type (`os_search_visible_many`). On 20,000 extra index rows, as an associate
(median of 5): ID ~40 ms, rare word ~80–200 ms, browse
about 400 ms, typo ~225 ms, common words ~140–260 ms (machine-load dependent). The palette debounces typing (160 ms) and drops stale responses.

## Tests

* `tests/company-os-search.test.mjs`: parser intents, tsquery sanitising, highlights, dates, PDF/DOCX/XLSX/PPTX
  extraction, the re-index queue.
* `tests/db/company-os-search.pg.mjs` (real Postgres, rolled back): guards, results equal to what each role can open
  in the source tables for every type (founder, co-founder, manager, associate, apprentice, Elco-only, Business manager,
  offboarded, no OS record), explicit leak checks, document text, filters, paging, triggers, related, analytics,
  20,000-row timing.
* `tests/e2e/company-os-search.e2e.mjs`: the palette in Chromium on desktop and 360 px.

## Known limits

* Fuzzy matching is for single words; a typo inside a multi-word query falls back to the other words.
* Text from image-only PDFs needs OCR, which is not done; those files stay "name and details only".
* Document text is read nightly or on demand, not the moment a file changes in Drive.
* Excerpts from a file follow Company OS document access (the `os_documents` row, including Restricted and named
  access), not each file's own Drive sharing list.
* Broad searches that match thousands of records spend most of their time in the source tables' RLS policies
  (re-checked for every record shown): about 150–450 ms on 20,000 extra rows, versus 40–250 ms for IDs, rare words and
  typos.
