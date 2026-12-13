-- =============================================================================
-- user_db: Email OTP verification table (`email_otps`)
-- Stores SHA-256 hashed 6-digit OTP codes with 5-minute TTL & brute-force cap.
-- =============================================================================

CREATE TABLE IF NOT EXISTS email_otps (
    id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    email        TEXT        NOT NULL,
    purpose      TEXT        NOT NULL CHECK (purpose IN ('register', 'login')),
    code_hash    TEXT        NOT NULL,
    attempts     INT         NOT NULL DEFAULT 0,
    max_attempts INT         NOT NULL DEFAULT 5,
    expires_at   TIMESTAMPTZ NOT NULL,
    used_at      TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_otps_lookup
    ON email_otps (LOWER(email), purpose, created_at DESC)
    WHERE used_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_email_otps_user
    ON email_otps (user_id, created_at DESC);
