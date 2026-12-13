-- =============================================================================
-- booking_db (Booking Service) — 5 Tabel (Redis Quota Lock + 2-Step Hold + Inbox)
-- =============================================================================

CREATE TABLE IF NOT EXISTS ticket_quotas (
    ticket_category_id UUID        PRIMARY KEY,
    event_id           UUID        NOT NULL,
    organizer_id       UUID        NOT NULL,
    ticket_name        TEXT        NOT NULL,
    unit_price         BIGINT      NOT NULL CHECK (unit_price >= 0),
    quota              INT         NOT NULL CHECK (quota >= 0),
    reserved           INT         NOT NULL DEFAULT 0,
    sold               INT         NOT NULL DEFAULT 0,
    active             BOOLEAN     NOT NULL DEFAULT TRUE,
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_quota_bounds CHECK (reserved >= 0 AND sold >= 0 AND reserved + sold <= quota)
);

CREATE INDEX IF NOT EXISTS idx_ticket_quotas_event ON ticket_quotas (event_id);

CREATE TABLE IF NOT EXISTS vouchers (
    id             UUID        PRIMARY KEY,
    organizer_id   UUID        NOT NULL,
    event_id       UUID,
    code           TEXT        NOT NULL UNIQUE,
    discount_type  TEXT        NOT NULL CHECK (discount_type IN ('percent', 'flat')),
    discount_value BIGINT      NOT NULL CHECK (discount_value > 0),
    quota          INT         NOT NULL CHECK (quota >= 1),
    used           INT         NOT NULL DEFAULT 0 CHECK (used >= 0 AND used <= quota),
    active         BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at     TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_vouchers_code ON vouchers (UPPER(code)) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS bookings (
    id                   UUID        PRIMARY KEY,
    order_code           TEXT        NOT NULL UNIQUE,
    idempotency_key      TEXT        UNIQUE,
    user_id              UUID,
    organizer_id         UUID        NOT NULL,
    event_id             UUID        NOT NULL,
    ticket_category_id   UUID        NOT NULL,
    ticket_name_snapshot TEXT        NOT NULL,
    buyer_name           TEXT        NOT NULL,
    buyer_email          TEXT        NOT NULL,
    buyer_phone          TEXT        NOT NULL DEFAULT '',
    qty                  INT         NOT NULL CHECK (qty >= 1 AND qty <= 20),
    unit_price           BIGINT      NOT NULL CHECK (unit_price >= 0),
    subtotal             BIGINT      NOT NULL CHECK (subtotal >= 0),
    voucher_id           UUID        REFERENCES vouchers(id),
    voucher_code         TEXT,
    discount             BIGINT      NOT NULL DEFAULT 0 CHECK (discount >= 0),
    service_fee          BIGINT      NOT NULL DEFAULT 0 CHECK (service_fee >= 0),
    total                BIGINT      NOT NULL CHECK (total >= 0),
    status               TEXT        NOT NULL CHECK (status IN ('pending', 'paid', 'expired', 'cancelled', 'failed', 'refund_requested', 'refunded')),
    expires_at           TIMESTAMPTZ NOT NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_email ON bookings (LOWER(buyer_email));
CREATE INDEX IF NOT EXISTS idx_bookings_organizer ON bookings (organizer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_pending_exp ON bookings (expires_at) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS booking_participants (
    id                UUID PRIMARY KEY,
    booking_id        UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    seq_no            INT  NOT NULL,
    participant_name  TEXT NOT NULL,
    participant_email TEXT NOT NULL,
    UNIQUE (booking_id, seq_no)
);

CREATE TABLE IF NOT EXISTS processed_events (
    event_id     UUID        NOT NULL,
    consumer     TEXT        NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (event_id, consumer)
);
