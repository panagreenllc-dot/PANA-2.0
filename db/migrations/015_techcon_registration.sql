-- 015: Treasure Coast Tech Con built-in registration (owner approved option A, 2026-12-31).
-- Additive and backward-compatible with the currently deployed code: it only adds three new tables and changes two
-- Tech Con data values. The deployed code never reads the new tables; the old "Registration opens soon" button keeps
-- working until the new code is deployed. domino_* and every other table are untouched.
--
-- Tables:
--   event_registration_settings  one row per event: open/closed switch and an OPTIONAL capacity (NULL = no cap).
--   event_registrations          one row per adult registrant (guest or signed-in member). Stores the adult's name and
--                                email (needed for the confirmation and event updates), role, optional project,
--                                organization and how-heard, consent timestamps, marketing opt-in, confirmation email
--                                delivery status, and only a SHA-256 hash of the private cancel token.
--   event_registration_minors    minors attending with that adult: first name + age range ONLY. No email, last name,
--                                birth date or any other contact detail can be stored (no such columns).
-- Data changes (guarded so an admin edit made since then is never overwritten):
--   * Tech Con price_text "To be announced" -> "Free" (owner decision 2026-12-31: the event is free).
--   * Tech Con built-in registration is switched ON (is_open = true), with no capacity cap.
-- Applying this migration to production therefore opens registration as soon as the new code is deployed.
-- Rollback: DROP TABLE event_registration_minors, event_registrations, event_registration_settings;
--           UPDATE community_posts SET price_text = 'To be announced' WHERE slug = 'treasure-coast-tech-con-2027' AND price_text = 'Free';

CREATE TABLE IF NOT EXISTS event_registration_settings (
  post_id     uuid PRIMARY KEY REFERENCES community_posts(id) ON DELETE CASCADE,
  is_open     boolean NOT NULL DEFAULT false,
  capacity    integer,
  updated_by  text,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_registration_settings_capacity_check CHECK (capacity IS NULL OR capacity BETWEEN 1 AND 100000)
);

CREATE TABLE IF NOT EXISTS event_registrations (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id               uuid NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  -- Signed-in member who registered (NULL for guests). Deleting the account deletes the registration.
  user_id               text REFERENCES members(user_id) ON DELETE CASCADE,
  full_name             text NOT NULL,
  email                 text NOT NULL,
  email_normalized      text NOT NULL,
  role                  text NOT NULL,
  project               text,
  organization          text,
  how_heard             text,
  adult_attested_at     timestamptz NOT NULL,
  consent_at            timestamptz NOT NULL,
  guardian_confirmed_at timestamptz,
  marketing_opt_in      boolean NOT NULL DEFAULT false,
  status                text NOT NULL DEFAULT 'registered',
  cancel_token_hash     text NOT NULL UNIQUE,
  email_status          text NOT NULL DEFAULT 'queued',
  email_attempts        integer NOT NULL DEFAULT 0,
  email_sent_at         timestamptz,
  email_error           text,
  cancelled_at          timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_registrations_name_check CHECK (char_length(full_name) BETWEEN 2 AND 100),
  CONSTRAINT event_registrations_email_check CHECK (char_length(email) BETWEEN 3 AND 254 AND email_normalized = lower(btrim(email_normalized))),
  CONSTRAINT event_registrations_role_check CHECK (role IN ('builder', 'investor', 'student', 'community')),
  CONSTRAINT event_registrations_optional_check CHECK (coalesce(char_length(project), 0) <= 500 AND coalesce(char_length(organization), 0) <= 120),
  CONSTRAINT event_registrations_heard_check CHECK (how_heard IS NULL OR how_heard IN ('promo_video', 'social', 'friend', 'school', 'pana', 'search', 'other')),
  CONSTRAINT event_registrations_status_check CHECK (status IN ('registered', 'cancelled')),
  CONSTRAINT event_registrations_email_status_check CHECK (email_status IN ('queued', 'sent', 'failed', 'skipped')),
  CONSTRAINT event_registrations_token_check CHECK (cancel_token_hash ~ '^[0-9a-f]{64}$')
);
-- Duplicate prevention: one active registration per email (and per signed-in member) per event.
CREATE UNIQUE INDEX IF NOT EXISTS event_registrations_active_email_idx
  ON event_registrations (post_id, email_normalized) WHERE status = 'registered';
CREATE UNIQUE INDEX IF NOT EXISTS event_registrations_active_user_idx
  ON event_registrations (post_id, user_id) WHERE status = 'registered' AND user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS event_registrations_post_idx ON event_registrations (post_id, created_at DESC);
CREATE INDEX IF NOT EXISTS event_registrations_email_recent_idx ON event_registrations (email_normalized, created_at DESC);

CREATE TABLE IF NOT EXISTS event_registration_minors (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id  uuid NOT NULL REFERENCES event_registrations(id) ON DELETE CASCADE,
  first_name       text NOT NULL,
  age_range        text NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_registration_minors_name_check CHECK (char_length(first_name) BETWEEN 1 AND 40),
  CONSTRAINT event_registration_minors_age_check CHECK (age_range IN ('under_13', '13_15', '16_17'))
);
CREATE INDEX IF NOT EXISTS event_registration_minors_reg_idx ON event_registration_minors (registration_id);

-- Tech Con: free event (owner decision 2026-12-31). Guarded on the old "to be announced" values.
UPDATE community_posts
   SET price_text = 'Free',
       updated_at = now()
 WHERE slug = 'treasure-coast-tech-con-2027'
   AND program = 'techcon'
   AND (price_text IS NULL OR btrim(price_text) ~* '^(to be announced|tba|tbd)\.?$');

-- Tech Con: open built-in registration, no capacity cap. Never re-opens a row an admin has since changed.
INSERT INTO event_registration_settings (post_id, is_open, capacity, updated_by)
SELECT p.id, true, NULL, 'owner-approved:2026-12-31'
  FROM community_posts p
 WHERE p.slug = 'treasure-coast-tech-con-2027'
   AND p.program = 'techcon'
ON CONFLICT (post_id) DO NOTHING;
