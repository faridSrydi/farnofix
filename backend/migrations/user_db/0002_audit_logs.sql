-- =============================================================================
-- user_db: Immutable Admin Audit Log (Governance & Compliance Trail)
-- =============================================================================

CREATE TABLE IF NOT EXISTS audit_logs (
    id          UUID        PRIMARY KEY,
    actor_id    UUID        NOT NULL,
    actor_email TEXT        NOT NULL,
    actor_role  TEXT        NOT NULL,
    action      TEXT        NOT NULL,
    target_type TEXT        NOT NULL,
    target_id   TEXT        NOT NULL DEFAULT '',
    summary     TEXT        NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs (action);
