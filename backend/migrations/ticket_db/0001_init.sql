-- =============================================================================
-- ticket_db (Ticket Service) — 3 Tabel (HMAC QR + Atomic Scan + Idempotent Inbox)
-- =============================================================================

CREATE TABLE IF NOT EXISTS tickets (
    id                 UUID        PRIMARY KEY,
    ticket_code        TEXT        NOT NULL UNIQUE,
    order_code         TEXT        NOT NULL,
    booking_id         UUID,
    owner_user_id      UUID,
    organizer_id       UUID        NOT NULL,
    event_id           UUID        NOT NULL,
    ticket_category_id UUID        NOT NULL,
    ticket_name        TEXT        NOT NULL,
    is_invitation      BOOLEAN     NOT NULL DEFAULT FALSE,
    buyer_email        TEXT        NOT NULL,
    attendee_name      TEXT        NOT NULL,
    attendee_email     TEXT        NOT NULL,
    qr_signature       TEXT        NOT NULL,
    payment_status     TEXT        NOT NULL DEFAULT 'paid' CHECK (payment_status IN ('paid', 'refunded')),
    checked_in         BOOLEAN     NOT NULL DEFAULT FALSE,
    checked_in_at      TIMESTAMPTZ,
    checked_in_by      UUID,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tickets_owner ON tickets (owner_user_id) WHERE owner_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tickets_buyer_email ON tickets (LOWER(buyer_email));
CREATE INDEX IF NOT EXISTS idx_tickets_order_code ON tickets (UPPER(order_code));
CREATE INDEX IF NOT EXISTS idx_tickets_event ON tickets (event_id);
CREATE INDEX IF NOT EXISTS idx_tickets_organizer ON tickets (organizer_id);

CREATE TABLE IF NOT EXISTS scan_logs (
    id            UUID        PRIMARY KEY,
    ticket_id     UUID        REFERENCES tickets(id),
    ticket_code   TEXT        NOT NULL,
    attendee_name TEXT        NOT NULL,
    event_id      UUID        NOT NULL,
    staff_id      UUID        NOT NULL,
    result        TEXT        NOT NULL CHECK (result IN ('valid', 'used', 'invalid')),
    scanned_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scan_logs_staff ON scan_logs (staff_id, scanned_at DESC);
CREATE INDEX IF NOT EXISTS idx_scan_logs_event ON scan_logs (event_id, scanned_at DESC);

CREATE TABLE IF NOT EXISTS processed_events (
    event_id     UUID        NOT NULL,
    consumer     TEXT        NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (event_id, consumer)
);
