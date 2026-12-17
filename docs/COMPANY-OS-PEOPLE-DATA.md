# Company OS: confidential people database

Status: implemented December 2026. **Recommended: review by an Indonesian lawyer familiar with UU PDP No. 27/2022 before relying on these texts.** Nothing here claims legal penalties.

## Who can see it

| Who | Access |
| --- | --- |
| Founders (two-step verified session) | Everything, including reveal and erasure |
| People division manager (DIV-05) | List, reveal (logged), edit admin fields |
| Someone a founder grants the `people` / `HQ` grant to | Same as the People manager, while the grant is live |
| Other managers, Associates, Apprentices | Nothing. The table returns no rows, the API returns 403 |
| The person themself | Submit or replace their own answers; sees only "submitted on …" |

Enforced in the database (`os_people_db_access()`, RLS on `os_people_private`, no insert/delete policy, security-definer RPCs) and again in the API routes. Hiding menu links is only convenience.

## Fields and why they are collected

| Field | Required | Why | Stored |
| --- | --- | --- | --- |
| Legal name | Yes | Agreements and certificates | Plain |
| Preferred name | No | How to address the person | Plain |
| WhatsApp number | Yes | Contact about work, team groups | Encrypted |
| Personal email | No | Backup contact | Encrypted |
| University, faculty, major, status, semester | No | Campus programmes, workload planning | Plain |
| City | No | Offline events, time zones (no street address) | Plain |
| LinkedIn, Instagram | No | Directory, tagging in features | Plain |
| Date of birth | No | Only to know if guardian consent applies (under 18) | Encrypted; `is_minor` derived |
| Emergency contact | No | Emergencies during IELSco activities | Encrypted |
| Agreement sent/signed, certificate, batch, admin notes | Admin only | Team administration (as in the Batch 3 register) | Plain |

Not collected: bank account details, national ID / passport numbers, religion, health data. If payments ever need bank details, that is a separate, founder-approved process, not this form.

## Protection

- Encrypted fields are sealed on the server with AES-256-GCM using a key derived (HKDF, purpose `people-private-v1`) from `OS_PEOPLE_DATA_KEY` (falls back to the server sealing secret). Set a dedicated `OS_PEOPLE_DATA_KEY` in Vercel; rotating it requires re-encrypting rows first.
- The list API never sends encrypted values, only whether each is filled. "Reveal" decrypts one person's fields and is logged.
- Every list, reveal, edit, submission and erasure is written to `os_people_private_access` (founders can read it). `os_people_private_alerts()` flags anyone with 25+ views in 24 hours.
- Change history for this table stores column names only, never values.
- No export or bulk download. Pages carry a name watermark (this discourages sharing; it cannot prevent screenshots).
- Not in search, profile pages, AI assistant context or public APIs.

## Retention and rights

- Kept while the person is on the team; when their status becomes offboarded/revoked, `retain_until` is set to 12 months later.
- People can ask People/HR to see, correct or delete their information or withdraw consent. Founders erase with a reason (`os_people_private_erase`).
- Consent version and time are stored with each submission (`people_data_notice`, version `2026-12-v1`).
