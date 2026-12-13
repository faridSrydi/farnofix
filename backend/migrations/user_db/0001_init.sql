-- =============================================================================
-- user_db (User Service) — 5 Tabel Standar Industri
-- =============================================================================

CREATE TABLE IF NOT EXISTS users (
    id                UUID        PRIMARY KEY,
    name              TEXT        NOT NULL,
    email             TEXT        NOT NULL UNIQUE,
    password_hash     TEXT        NOT NULL,
    phone             TEXT        NOT NULL DEFAULT '',
    role              TEXT        NOT NULL CHECK (role IN ('customer', 'organizer', 'staff', 'admin')),
    google_id         TEXT        UNIQUE,
    is_suspended      BOOLEAN     NOT NULL DEFAULT FALSE,
    email_verified_at TIMESTAMPTZ,
    last_login_at     TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email)) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_users_role ON users (role) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS organizers (
    id             UUID        PRIMARY KEY,
    user_id        UUID        NOT NULL UNIQUE REFERENCES users(id),
    name           TEXT        NOT NULL,
    city           TEXT        NOT NULL DEFAULT 'Jakarta',
    description    TEXT        NOT NULL DEFAULT '',
    verified       BOOLEAN     NOT NULL DEFAULT FALSE,
    notify_sale    BOOLEAN     NOT NULL DEFAULT TRUE,
    notify_checkin BOOLEAN     NOT NULL DEFAULT TRUE,
    notify_weekly  BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at     TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS staff_members (
    id           UUID        PRIMARY KEY,
    user_id      UUID        NOT NULL UNIQUE REFERENCES users(id),
    organizer_id UUID        NOT NULL REFERENCES organizers(id),
    active       BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at   TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_staff_organizer ON staff_members (organizer_id) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS staff_event_assignments (
    staff_id    UUID        NOT NULL REFERENCES staff_members(id) ON DELETE CASCADE,
    event_id    UUID        NOT NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (staff_id, event_id)
);

CREATE INDEX IF NOT EXISTS idx_staff_assignments_event ON staff_event_assignments (event_id);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id         UUID        PRIMARY KEY,
    user_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT        NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_password_reset_expires ON password_reset_tokens (expires_at) WHERE used_at IS NULL;
