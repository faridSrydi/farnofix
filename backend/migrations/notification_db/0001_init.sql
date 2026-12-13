-- =============================================================================
-- notification_db (Notification Service) — 3 Tabel (Async Log + Contact + Inbox)
-- =============================================================================

CREATE TABLE IF NOT EXISTS notification_logs (
    id              UUID        PRIMARY KEY,
    event_id        UUID,
    event_type      TEXT        NOT NULL,
    recipient_email TEXT        NOT NULL,
    subject         TEXT        NOT NULL,
    payload         JSONB       NOT NULL,
    status          TEXT        NOT NULL CHECK (status IN ('queued', 'sent', 'failed')),
    retry_count     INT         NOT NULL DEFAULT 0,
    last_error      TEXT,
    sent_at         TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notif_logs_created ON notification_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notif_logs_type ON notification_logs (event_type, status);

CREATE TABLE IF NOT EXISTS contact_messages (
    id         UUID        PRIMARY KEY,
    name       TEXT        NOT NULL,
    email      TEXT        NOT NULL,
    topic      TEXT        NOT NULL,
    message    TEXT        NOT NULL,
    status     TEXT        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'replied')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS processed_events (
    event_id     UUID        NOT NULL,
    consumer     TEXT        NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (event_id, consumer)
);
