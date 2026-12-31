// Parameterized SQL for Tech Con built-in registration, shared by the app (Neon) and the PGlite tests.
// Emails are selected only where they are needed: sending the confirmation (REG_EMAIL_TARGET_SQL) and the admin-only
// contact export (ADMIN_REG_EXPORT_EMAILS_SQL). The admin list never selects emails.

/** The Tech Con event row (published, public). */
export const REG_EVENT_SQL = `
  SELECT c.id::text AS id, c.slug, c.title, c.body, c.starts_at, c.ends_at, c.location_name, c.address, c.is_online, c.price_text
    FROM community_posts c
   WHERE c.slug = $1 AND c.kind = 'event' AND c.status = 'published' AND c.audience = 'public'`;

/** Settings for an event; no row = closed. */
export const REG_SETTINGS_SQL = `
  SELECT s.post_id::text AS post_id, s.is_open, s.capacity, s.updated_at FROM event_registration_settings s WHERE s.post_id = $1::uuid`;

/** Active attendees = active adult registrations + their minors. $1 post id */
export const REG_COUNTS_SQL = `
  SELECT (SELECT count(*) FROM event_registrations r WHERE r.post_id = $1::uuid AND r.status = 'registered')::int AS adults,
         (SELECT count(*) FROM event_registration_minors m JOIN event_registrations r ON r.id = m.registration_id
           WHERE r.post_id = $1::uuid AND r.status = 'registered')::int AS minors`;

/** Durable spam limits. $1 normalized email */
export const REG_STATS_SQL = `
  SELECT (SELECT count(*) FROM event_registrations WHERE email_normalized = $1 AND created_at > now() - interval '24 hours')::int AS same_email_24h,
         (SELECT count(*) FROM event_registrations WHERE created_at > now() - interval '10 minutes')::int AS burst_10m`;

/** Is this signed-in account banned? $1 user id */
export const REG_MEMBER_STATUS_SQL = `SELECT status FROM members WHERE user_id = $1`;

/**
 * Atomic registration. Runs as ONE statement, so the row lock on the event's settings row serializes concurrent
 * registrations: open check, duplicate check (same email or same signed-in member), optional capacity check
 * (adults + minors) and both inserts happen together.
 * $1 post id, $2 user id or NULL, $3 full name, $4 email, $5 normalized email, $6 role, $7 project, $8 organization,
 * $9 how heard, $10 marketing opt-in, $11 cancel token hash, $12 minor first names[], $13 minor age ranges[],
 * $14 guardian confirmed (boolean), $15 new registration id (uuid)
 * Returns outcome: created | duplicate | closed | full
 */
export const REG_INSERT_SQL = `
  WITH lock AS (
    SELECT post_id, is_open, capacity FROM event_registration_settings WHERE post_id = $1::uuid FOR UPDATE
  ), counts AS (
    SELECT (SELECT count(*) FROM event_registrations r WHERE r.post_id = $1::uuid AND r.status = 'registered')
         + (SELECT count(*) FROM event_registration_minors m JOIN event_registrations r ON r.id = m.registration_id
             WHERE r.post_id = $1::uuid AND r.status = 'registered') AS attendees
  ), dup AS (
    SELECT 1 FROM event_registrations r
     WHERE r.post_id = $1::uuid AND r.status = 'registered'
       AND (r.email_normalized = $5 OR ($2::text IS NOT NULL AND r.user_id = $2::text))
  ), ins AS (
    INSERT INTO event_registrations (id, post_id, user_id, full_name, email, email_normalized, role, project, organization,
                                     how_heard, adult_attested_at, consent_at, guardian_confirmed_at, marketing_opt_in, cancel_token_hash)
    SELECT $15::uuid, lock.post_id,
           CASE WHEN $2::text IS NOT NULL AND EXISTS (SELECT 1 FROM members mm WHERE mm.user_id = $2::text AND mm.status = 'active') THEN $2::text END,
           $3, $4, $5, $6, $7, $8, $9, now(), now(),
           CASE WHEN $14::boolean AND cardinality($12::text[]) > 0 THEN now() END, $10::boolean, $11
      FROM lock, counts
     WHERE lock.is_open
       AND NOT EXISTS (SELECT 1 FROM dup)
       AND (lock.capacity IS NULL OR counts.attendees + 1 + cardinality($12::text[]) <= lock.capacity)
    ON CONFLICT DO NOTHING
    RETURNING id
  ), mins AS (
    INSERT INTO event_registration_minors (registration_id, first_name, age_range)
    SELECT ins.id, t.n, t.a FROM ins, unnest($12::text[], $13::text[]) AS t(n, a)
    RETURNING id
  )
  SELECT CASE
           WHEN EXISTS (SELECT 1 FROM ins) THEN 'created'
           WHEN NOT EXISTS (SELECT 1 FROM lock WHERE is_open) THEN 'closed'
           WHEN EXISTS (SELECT 1 FROM dup) THEN 'duplicate'
           ELSE 'full'
         END AS outcome,
         (SELECT count(*) FROM mins)::int AS minors_saved`;

/** Confirmation email target. $1 registration id */
export const REG_EMAIL_TARGET_SQL = `
  SELECT r.id::text AS id, r.email, r.full_name, r.status, r.email_status,
         (SELECT count(*) FROM event_registration_minors m WHERE m.registration_id = r.id)::int AS minors
    FROM event_registrations r WHERE r.id = $1::uuid`;

/** Record delivery result. $1 id, $2 status (sent|failed|queued|skipped), $3 error or NULL */
export const REG_EMAIL_RESULT_SQL = `
  UPDATE event_registrations SET email_status = $2, email_attempts = email_attempts + 1,
         email_sent_at = CASE WHEN $2 = 'sent' THEN now() ELSE email_sent_at END,
         email_error = $3, updated_at = now()
   WHERE id = $1::uuid RETURNING id`;

/** Cancel-link lookup (no email). $1 token hash */
export const REG_BY_TOKEN_SQL = `
  SELECT r.id::text AS id, r.full_name, r.status, c.title
    FROM event_registrations r JOIN community_posts c ON c.id = r.post_id
   WHERE r.cancel_token_hash = $1`;

/** Cancel by token (POST only). $1 token hash */
export const REG_CANCEL_SQL = `
  UPDATE event_registrations SET status = 'cancelled', cancelled_at = now(), updated_at = now()
   WHERE cancel_token_hash = $1 AND status = 'registered'
  RETURNING id::text AS id`;

// ---------- Admin ----------

const MINORS_JSON = `coalesce((SELECT json_agg(json_build_object('first_name', m.first_name, 'age_range', m.age_range) ORDER BY m.created_at, m.id)
                     FROM event_registration_minors m WHERE m.registration_id = r.id), '[]'::json)`;

/** Admin list WITHOUT emails. $1 post id */
export const ADMIN_REG_LIST_SQL = `
  SELECT r.id::text AS id, r.full_name, r.role, r.organization, r.project, r.how_heard, r.status, r.marketing_opt_in,
         r.email_status, r.email_attempts, r.email_sent_at, r.created_at, r.cancelled_at, (r.user_id IS NOT NULL) AS member,
         ${MINORS_JSON} AS minors
    FROM event_registrations r WHERE r.post_id = $1::uuid
   ORDER BY r.created_at DESC LIMIT 2000`;

/** Admin contact export WITH emails. $1 post id */
export const ADMIN_REG_EXPORT_EMAILS_SQL = `
  SELECT r.created_at, r.full_name, r.email, r.role, r.organization, r.project, r.how_heard, r.status, r.marketing_opt_in,
         r.email_status, (r.user_id IS NOT NULL) AS member, ${MINORS_JSON} AS minors
    FROM event_registrations r WHERE r.post_id = $1::uuid
   ORDER BY r.created_at ASC LIMIT 20000`;

/** Admin export WITHOUT emails. $1 post id */
export const ADMIN_REG_EXPORT_SQL = `
  SELECT r.created_at, r.full_name, r.role, r.organization, r.project, r.how_heard, r.status,
         ${MINORS_JSON} AS minors
    FROM event_registrations r WHERE r.post_id = $1::uuid
   ORDER BY r.created_at ASC LIMIT 20000`;

/** Admin summary. $1 post id */
export const ADMIN_REG_SUMMARY_SQL = `
  SELECT count(*) FILTER (WHERE r.status = 'registered')::int AS active,
         count(*) FILTER (WHERE r.status = 'cancelled')::int AS cancelled,
         count(*) FILTER (WHERE r.status = 'registered' AND r.role = 'builder')::int AS builder,
         count(*) FILTER (WHERE r.status = 'registered' AND r.role = 'investor')::int AS investor,
         count(*) FILTER (WHERE r.status = 'registered' AND r.role = 'student')::int AS student,
         count(*) FILTER (WHERE r.status = 'registered' AND r.role = 'community')::int AS community,
         count(*) FILTER (WHERE r.status = 'registered' AND r.marketing_opt_in)::int AS marketing,
         count(*) FILTER (WHERE r.status = 'registered' AND r.email_status IN ('queued', 'failed'))::int AS email_pending,
         (SELECT count(*) FROM event_registration_minors m JOIN event_registrations x ON x.id = m.registration_id
           WHERE x.post_id = $1::uuid AND x.status = 'registered')::int AS minors
    FROM event_registrations r WHERE r.post_id = $1::uuid`;

/** Queued/failed confirmations to (re)send, oldest first. $1 post id, $2 limit */
export const ADMIN_REG_PENDING_EMAILS_SQL = `
  SELECT r.id::text AS id FROM event_registrations r
   WHERE r.post_id = $1::uuid AND r.status = 'registered' AND r.email_status IN ('queued', 'failed')
   ORDER BY r.created_at ASC LIMIT $2`;

/** Admin open/close + optional capacity. $1 post id, $2 is_open, $3 capacity or NULL, $4 admin id */
export const ADMIN_REG_SETTINGS_SQL = `
  INSERT INTO event_registration_settings (post_id, is_open, capacity, updated_by, updated_at)
  SELECT c.id, $2::boolean, $3::int, $4, now() FROM community_posts c WHERE c.id = $1::uuid AND c.kind = 'event'
  ON CONFLICT (post_id) DO UPDATE SET is_open = EXCLUDED.is_open, capacity = EXCLUDED.capacity,
         updated_by = EXCLUDED.updated_by, updated_at = now()
  RETURNING post_id::text AS post_id`;

/** Admin removes one registration (e.g. a deletion request). $1 registration id, $2 post id */
export const ADMIN_REG_DELETE_SQL = `
  DELETE FROM event_registrations WHERE id = $1::uuid AND post_id = $2::uuid RETURNING id::text AS id`;
