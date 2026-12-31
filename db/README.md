# Database & migrations

The app uses the Vercel-managed Neon database `neon-bisque-book` (`DATABASE_URL`).

**Preview database (D2).** Previews must use Neon *preview branching*: each Vercel Preview deployment gets its own
copy-on-write Neon branch (`preview/<git-branch>`), and its connection variables are injected at deploy time.
Production keeps the main branch. To enable it (owner, Vercel dashboard): Storage → `neon-bisque-book` → Projects →
`pana-2-0` → Edit/Connect → Advanced Options → Deployments Configuration → turn on **Preview** (and "Resource must be
active before deployment"). Until this is on, Preview shares the production database, and the runner refuses to
migrate there (see below).

## Files
- `schema-baseline.sql`: exact structure of the live database as of 2026-10-18 (structure only, no data).
  Use it to create an empty development or test database.
- `migrations/NNN_short_name.sql`: numbered, forward-only changes, applied in order.
  - `001_moderation.sql` is already applied to production (included in the baseline).

## Runner (`db/migrate.mjs`)
- `npm run build` runs `node db/migrate.mjs --preview-build` first. That step **only** applies migrations when
  `VERCEL_ENV=preview` **and** the database is not the production endpoint (`PRODUCTION_DB_ENDPOINTS` in the
  script). In every other case it logs a message and exits without touching anything. Production builds never migrate.
- `npm run db:migrate:dry` / `npm run db:migrate`: manual runs (uses `DATABASE_URL_UNPOOLED`, then `DATABASE_URL`).
  Refuses production unless `--allow-production` is passed, which needs John's written approval.
- Each file runs in its own transaction together with its `schema_migrations` row, under an advisory lock.
  Applied files are checksummed, and editing one after it was applied is an error. `001` is recorded as pre-applied.
- Tests: `npm test` (uses an in-memory Postgres via PGlite, loaded from `schema-baseline.sql`).

## Process for a new migration
1. **Number:** take the next number (`002_`, `003_`…), one concern per file, lowercase snake_case name.
2. **Write it to be safe to re-run:** `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, guarded `DO $$` blocks for
   constraints. Do **not** add `BEGIN/COMMIT` (the runner wraps each file). Prefer additive changes (add columns or tables). Destructive changes
   (drop or rename) go in their own later migration, after the code no longer uses the old shape.
3. **Header comment:** purpose, PR link, whether it is backward-compatible with the currently deployed code, and a
   rollback note (the SQL to undo it, or "restore from Neon branch").
4. **Test first:** `npm test`, then the PR's Preview deployment (its own Neon preview branch) applies it automatically.
   Never test migrations on the production branch.
5. **Owner approval:** every migration that changes production needs John's explicit OK, recorded in the PR.
6. **Apply to production:** take a Neon restore point or branch snapshot first, then run the file in the Neon SQL Editor
   or with `npm run db:migrate -- --allow-production`. Apply **before** merging
   code that needs it, so migrations must stay backward-compatible with the deployed code.
7. **Record it:** add a row to the log below and refresh `schema-baseline.sql` from a read-only introspection.

The runner creates and maintains `schema_migrations(version, name, checksum, applied_at)` in each database.

## Applied log
| # | File | Applied to production | By | Notes |
|---|------|-----------------------|----|-------|
| 001 | 001_moderation.sql | before 2026-10-18 | owner (Neon SQL Editor) | status/user_id/review columns |
| 002–005 | members/audit, profiles/reports, ideas v2, collaboration | 2026-10-19 16:40 EDT | runner `--allow-production` (owner approved in writing) | Phase 2 PR 1. Backup taken first (logical JSON dump, LSN 0/6524B60) |
| 006 | 006_collab_delivery.sql | 2026-10-19 19:39 EDT (from `schema_migrations`) | runner `--allow-production` | Collaboration delivery columns + browse index (Phase 2 PR #6). |
| 007 | 007_blank_legacy_project_emails.sql | 2026-10-19 19:39 EDT (from `schema_migrations`) | runner `--allow-production` | Blanked legacy `projects.email` copies (0 rows at the time). |
| 008 | domino_* tables (PANA Domino Royale Phase 1) | 2026-10-21 16:56 EDT | runner `runMigrations` over Neon WebSocket/HTTPS (port 5432 blocked from the box), owner approved in writing 2026-10-21 16:52 EDT | Backup first: `pana-prod-pre-008-20261021-205302.json` (LSN 0/6BFF9F8). Existing data verified identical afterwards. |
| 009 | 009_incubator.sql (Phase 3 P3-1, PR #9) | 2026-11-22 12:20 PM EST | runner `runMigrations` over Neon WebSocket (port 5432 blocked from the box), owner approved in writing 2026-11-22 ("merge it") | Backup first: `pana-prod-pre-009-20261122-172023.json` (logical JSON dump, LSN 0/DD49D60, taken 12:20 PM EST). Dry run showed only 009 pending. Existing tables, columns and data (incl. `domino_*`) verified identical afterwards. Additive: `incubator_cohorts`, `incubator_applications`. |
| 010 | 010_partners_offers_badges.sql (Phase 3 P3-2a, PR #10) | 2026-11-22 1:36 PM EST | runner `runMigrations` over Neon WebSocket (port 5432 blocked from the box), owner approved in writing 2026-11-22 ("merge it") | Backup first: `pana-prod-pre-010-20261122-183627.json` (logical JSON dump, LSN 0/DDBA1B8, taken 1:36 PM EST). Dry run showed only 010 pending. Existing tables, columns, indexes, constraints and data (incl. `domino_*`) verified identical afterwards. Additive: `partners`, `partner_inquiries`, `resource_offers`, `incubator_credentials`. `BADGE_TOKEN_SECRET` (Sensitive) added to Production the same day. Rollback: drop the four tables. |
| 011 | 011_needs_help_requests.sql (Phase 3 P3-2b, PR #11) | 2026-11-22 3:47 PM EST | runner `runMigrations` over Neon WebSocket (port 5432 blocked from the box), owner approved in writing 2026-11-22 ("merge it") | Backup first: `pana-prod-pre-011-20261122-204650.json` (logical JSON dump, LSN 0/DE70B48, taken 3:46 PM EST). Dry run showed only 011 pending. Existing tables, columns, indexes, constraints and data (incl. `domino_*`) verified identical afterwards. Additive: `project_needs`, `help_offers`, `offer_requests`, `partner_contacts`, plus nullable `partners.pending_changes`. Rollback: `DROP TABLE help_offers, project_needs, offer_requests, partner_contacts; ALTER TABLE partners DROP COLUMN pending_changes;` |
| 012 | 012_mentors_investors.sql (Phase 3 P3-3, PR #12) | 2026-11-22 6:28 PM EST | runner `runMigrations` over Neon WebSocket (port 5432 blocked from the box), owner approved in writing 2026-11-22 ("Merge it") | Backup first: `pana-prod-pre-012-20261122-232751.json` (logical JSON dump, LSN 0/DEDB078, taken 6:27 PM EST). Dry run showed only 012 pending. Existing tables, columns, indexes, constraints and data (incl. `domino_*`) verified identical afterwards, except the intended changes: new `projects.investor_interest_open` (NOT NULL DEFAULT false) and a wider `reports_target_type_check`. Additive: `mentor_profiles`, `investor_profiles`, `mentorship_requests`, `investor_interests`. Rollback: `DROP TABLE investor_interests, mentorship_requests, investor_profiles, mentor_profiles; ALTER TABLE projects DROP COLUMN investor_interest_open;` and restore the old reports check (`profile`, `idea`, `request`). |
| 013 | 013_community_posts.sql (Phase 3 P3-4, PR #13) | 2026-11-23 9:58 AM EST | owner approved in writing 2026-11-23 ("merge it") | Backup first: `pana-prod-pre-013-20261123-145748.json` (logical JSON dump, LSN 0/E20AEB8, taken 9:57 AM EST). Dry run showed only 013 pending. Existing tables, columns and data (incl. `domino_*`) verified afterwards, except the intended changes (see below). Additive: `community_posts`, `event_agenda_items`, `event_speakers`, `member_posts`, `member_post_replies`, `community_digests`, `community_digest_recipients`, plus a wider `reports_target_type_check`. |
| 014 | 014_techcon_venue_tbd.sql (Tech Con venue to TBD, PR #18) | 2026-12-14 6:33 PM EST | runner `runMigrations` over Neon WebSocket (port 5432 blocked from the box), owner approved in writing 2026-12-14 ("merge it") | Backup first: `pana-prod-pre-014-20261214-233302.json` (logical JSON dump, LSN 0/15BDFF10, taken 6:33 PM EST). Dry run showed only 014 pending. Data only: the Tech Con row `treasure-coast-tech-con-2027` changed `location_name` from `Havert L. Fenn Center` to `TBD` and `address` from `2000 Virginia Avenue, Fort Pierce, FL 34982` to NULL (1 row). Date and time unchanged (May 30, 2027, 10:30 AM to 5:00 PM ET). Schema unchanged; every other table and row, including `domino_*`, verified identical afterwards (only `schema_migrations` gained the 014 row). Rollback: restore the two old values on that row (saved in the backup). Log row corrected on 2026-12-31 (it previously said "not yet"; confirmed from production `schema_migrations`, where 014 is recorded at 2026-12-14 23:33:09 UTC). |
| 015 | 015_techcon_registration.sql (Tech Con built-in registration, PR #23) | 2026-12-31 2:40 AM EST | runner `runMigrations` over Neon WebSocket (port 5432 blocked from the box), owner approved in writing 2026-12-31 ("MERGE IT") | Backup first: `pana-prod-pre-015-20261231-074026.json` (logical JSON dump, LSN 0/1BE05EB0, taken 2:40 AM EST). Dry run showed only 015 pending (013 and 014 already applied). Adds `event_registration_settings` (1 row: Tech Con registration open, no capacity cap), `event_registrations` (0 rows) and `event_registration_minors` (0 rows). Tech Con `price_text` "To be announced" → "Free" (1 row). Every other table and row, including `domino_*`, verified identical to the backup afterwards (only `schema_migrations` gained the 015 row). Rollback: DROP TABLE event_registration_minors, event_registrations, event_registration_settings; restore the Tech Con price from the backup. |

> **014 log discrepancy (resolved 2026-12-31):** the 014 row above used to say "not yet" applied. Production `schema_migrations` shows 014 applied on 2026-12-14 at 6:33 PM EST, matching the unmerged branch `docs/db-log-014` (commit 8286cdc). The row now records that.

## Preview seed (`db/seed-preview.mjs`)
`npm run build` also runs `node db/seed-preview.mjs`, with the same guard as the runner: it only acts on a Vercel Preview
build whose database is **not** production. It inserts an always-open "PANA Incubator" program (slug `cohort-1-spring-2027`,
no application window). It never overwrites a row John created; it only updates rows previously inserted by this seed
(`created_by = 'seed:preview'`). Production is never seeded.

Open enrollment (Nov 26, 2026) did not need a schema migration: the existing `incubator_cohorts` /
`incubator_applications` tables are unchanged. Status `open` accepts applications year-round; leftover date columns
are not used for gating and are not shown on the public site. After merge, the production program row can be renamed
and have its dates cleared in **Admin → Incubator** (optional tidy-up; the public site already hides "Cohort 1" and the old window).

It also resets the Clerk **dev** test member `pana-terms+clerk_test@example.com` (code 424242) to the pre-Phase-3 Terms
version (`2026-10-draft`) on every preview build, so the "We updated our Terms" banner can be tested. Only
`+clerk_test@example.com` addresses are accepted by that step; real members are never touched.

Note: a Neon preview branch starts as a copy of production data, so it contains real members' emails. Never add a shared
test address (like `+clerk_test`) to a preview's `ADMIN_EMAILS` on a deployment that has a share link.


## Badge secret (`BADGE_TOKEN_SECRET`)

Badge QR codes are derived as HMAC-SHA256(`BADGE_TOKEN_SECRET`, nonce); the database stores only the nonce and a
SHA-256 hash of the code, never the code itself. Set it per environment as a Sensitive env var (e.g. `openssl rand -base64 48`).
Without it badges are simply switched off. Changing it invalidates every printed badge (members can open /me/badge for a new one).

## Requests and introductions (`lib/requests*.ts`, P3-2b)
Collaboration requests, help offers on needs, and "Request through PANA" offer requests share one flow: a short note with
no contact details → the responder accepts or declines (30-day expiry, 10 requests/day across all kinds) → on accept,
ONE introduction email shares both addresses. Rules are in `lib/requests.ts` (pure), SQL in `lib/requests-sql.ts`
(PGlite-tested in `db/needs.test.mjs`), delivery in `lib/requests-repo.ts`. List/detail queries never select an email;
only the `PARTIES_SQL` queries do, for the notice and the introduction. Offer requests on a partner with no linked
contacts are answered by PANA (admin), and the introduction then goes to the PANA inbox (`ADMIN_NOTIFY_EMAIL`).

P3-3 adds two kinds to the same flow: **mentorship requests** (mentee → an approved mentor; max 5/day, and a mentor's
`max_open_mentees` caps pending + accepted-in-the-last-90-days requests) and **investor interest** (an approved investor →
the owner of an idea with `projects.investor_interest_open = true`; max 10/day). Both also count toward the shared 10/day.
Mentor/investor roles live in `mentor_profiles` / `investor_profiles` (SQL in `lib/mentors-sql.ts`, PGlite-tested in
`db/mentors.test.mjs`); John approves, declines or revokes each one in Admin → Mentors & Investors (audited).

**012 (`012_mentors_investors.sql`) is on production** (applied 2026-11-22 6:28 PM EST, before PR #12 was merged; see the log above).

## Community feed, events and member board (`lib/community*.ts`, P3-4)

**013 (`013_community_posts.sql`) is on production** (applied 2026-11-23 9:58 AM EST; see the log above).

- `community_posts` + `event_agenda_items` + `event_speakers`: John's announcements and events (Admin → Community). Times are
  typed in ET (`parseEasternLocal`) and stored in UTC. Price (`price_text`) and the registration link/note are plain fields,
  so "To be announced" → "Free" or adding a link later is an admin edit, not a code change.
- `member_posts` + `member_post_replies`: the members-only board. A member's first post or reply is `pending`; once one is
  approved, later ones publish straight away (decided in SQL, `POST_INSERT_SQL` / `REPLY_INSERT_SQL`). Limits: 5 posts and 30
  replies a day. Contact details and money amounts are rejected in `lib/community.ts`. Three distinct open reports set
  `hidden_by_reports` until John reviews. Rows cascade when a member is deleted.
- `community_digests` + `community_digest_recipients`: the opt-in digest (`email_prefs.community_digest`, off by default) of
  John's posts only; at most one every 14 days, sent 90 per day. `DIGEST_TARGETS_SQL` is the only query that reads emails.
- `reports_target_type_check` is widened with `member_post` and `member_reply`.

**Data changes inside 013 (already applied on production, guarded on the old values so re-runs are no-ops):**
- Incubator cohort `cohort-1-spring-2027` (prod id `7fe7aedf-2f8c-40c2-9f6a-9b91186c16d0`): `capacity` 10 → NULL (no fixed
  spots; the column becomes nullable), `announce_on` 2027-02-21 → 2027-02-26 (date decisions are emailed by),
  `announce_note` "…announced at Treasure Coast Tech Con" → NULL. Application and program dates are unchanged.
- Seeds the Tech Con event `treasure-coast-tech-con-2027`: Sun May 30, 2027, 10:30 AM–5:00 PM ET, Havert L. Fenn Center,
  price "To be announced", "Registration opens soon", speaker Professor Joseph Ali (Keiser University · Guest speaker).
  Migration 014 later changes that venue to TBD (address cleared) while John compares locations.

Rollback: `DROP TABLE community_digest_recipients, community_digests, member_post_replies, member_posts, event_speakers,
event_agenda_items, community_posts;` restore the 012 reports check; put the cohort values back and `SET NOT NULL DEFAULT 10`
on `incubator_cohorts.capacity` (after filling NULLs). Existing tables, including `domino_*`, are untouched (PGlite test).

## Tech Con registration (`lib/event-registration*.ts`, `app/techcon/register`)

**015 (`015_techcon_registration.sql`) is on production** (applied 2026-12-31 2:40 AM EST, before PR #23 was merged; see the log above).
Production builds never migrate.

- `event_registration_settings`: one row per event with `is_open` (admin open/closed toggle) and an optional `capacity`
  (NULL = no cap, the current choice). Capacity counts attendees: adult registrations plus the minors they bring.
- `event_registrations`: adult registrants, guests or signed-in members (`user_id`, NULL for guests; cascades when the
  member is deleted). Partial unique indexes allow one active registration per normalized email, and per member, per event.
  Only the SHA-256 hash of the private cancel token is stored. `email_status` records confirmation delivery
  (`queued` / `sent` / `failed` / `skipped`); queued or failed confirmations can be re-sent from Admin → Community → event → Registrations.
- `event_registration_minors`: minors attending with the adult registrant. First name and age range
  (`under_13`, `13_15`, `16_17`) only; there are no columns for a minor's email or other contact details.
- Admin list never selects emails. The default CSV has no emails; the contact CSV (`?contact=1`) includes emails, is
  admin-only and audited.

**Data changes inside 015 (applied when 015 runs; guarded):**
- Tech Con `price_text` "To be announced" → "Free" (only if it is still NULL or a to-be-announced value).
- Tech Con built-in registration switched ON (`is_open` true, `capacity` NULL). Applying 015 to production opened
  registration as soon as the new code went live.

Rollback: DROP the three new tables (minors, registrations, settings) and set the Tech Con
`price_text` back to "To be announced" if wanted. `domino_*` and all existing tables are untouched (PGlite test).
