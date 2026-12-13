-- =============================================================================
-- payment_db (Payment Service) — 9 Tabel (Midtrans Dual-Mode + Wallet Ledger)
-- =============================================================================

CREATE TABLE IF NOT EXISTS payments (
    id                   UUID        PRIMARY KEY,
    booking_id           UUID        NOT NULL UNIQUE,
    order_code           TEXT        NOT NULL UNIQUE,
    idempotency_key      TEXT        UNIQUE,
    owner_user_id        UUID,
    organizer_id         UUID        NOT NULL,
    event_id             UUID        NOT NULL,
    ticket_category_id   UUID        NOT NULL,
    ticket_name          TEXT        NOT NULL,
    qty                  INT         NOT NULL CHECK (qty >= 1),
    buyer_name           TEXT        NOT NULL,
    buyer_email          TEXT        NOT NULL,
    participants         JSONB       NOT NULL DEFAULT '[]'::jsonb,
    provider             TEXT        NOT NULL CHECK (provider IN ('midtrans', 'mock')),
    provider_tx_id       TEXT        UNIQUE,
    payment_method       TEXT        NOT NULL,
    payment_channel      TEXT        NOT NULL,
    payment_code         TEXT,
    payment_url          TEXT,
    snap_token           TEXT,
    gross_amount         BIGINT      NOT NULL CHECK (gross_amount >= 0),
    service_fee          BIGINT      NOT NULL DEFAULT 0 CHECK (service_fee >= 0),
    platform_commission  BIGINT      NOT NULL DEFAULT 0 CHECK (platform_commission >= 0),
    net_organizer_amount BIGINT      NOT NULL DEFAULT 0 CHECK (net_organizer_amount >= 0),
    status               TEXT        NOT NULL CHECK (status IN ('pending', 'paid', 'expired', 'failed', 'cancelled', 'refund_requested', 'refunded')),
    raw_gateway_response JSONB,
    expires_at           TIMESTAMPTZ NOT NULL,
    paid_at              TIMESTAMPTZ,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payments_organizer ON payments (organizer_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments (status);
CREATE INDEX IF NOT EXISTS idx_payments_created ON payments (created_at DESC);

-- Audit log mentah setiap webhook Midtrans / Mock (wajib standar fintech)
CREATE TABLE IF NOT EXISTS payment_webhook_logs (
    id                 UUID        PRIMARY KEY,
    provider           TEXT        NOT NULL,
    order_code         TEXT        NOT NULL,
    provider_event_key TEXT        NOT NULL,
    signature_valid    BOOLEAN     NOT NULL,
    raw_payload        JSONB       NOT NULL,
    processing_status  TEXT        NOT NULL CHECK (processing_status IN ('processed', 'ignored_duplicate', 'rejected_signature', 'error')),
    received_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_webhook_logs_order ON payment_webhook_logs (order_code, received_at DESC);

-- Saldo Organizer (tidak boleh negatif — kebal concurrent withdrawal)
CREATE TABLE IF NOT EXISTS organizer_wallets (
    organizer_id      UUID        PRIMARY KEY,
    available_balance BIGINT      NOT NULL DEFAULT 0 CHECK (available_balance >= 0),
    pending_balance   BIGINT      NOT NULL DEFAULT 0 CHECK (pending_balance >= 0),
    total_withdrawn   BIGINT      NOT NULL DEFAULT 0 CHECK (total_withdrawn >= 0),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Buku besar mutasi uang Organizer (immutable: hanya INSERT, tidak pernah UPDATE/DELETE)
CREATE TABLE IF NOT EXISTS wallet_ledgers (
    id            UUID        PRIMARY KEY,
    organizer_id  UUID        NOT NULL REFERENCES organizer_wallets(organizer_id),
    entry_type    TEXT        NOT NULL CHECK (entry_type IN ('credit_sale', 'debit_refund', 'debit_withdrawal', 'credit_withdrawal_rejected')),
    amount        BIGINT      NOT NULL CHECK (amount > 0),
    balance_after BIGINT      NOT NULL CHECK (balance_after >= 0),
    reference_id  UUID        NOT NULL,
    description   TEXT        NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wallet_ledgers_org ON wallet_ledgers (organizer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS refunds (
    id              UUID        PRIMARY KEY,
    payment_id      UUID        NOT NULL REFERENCES payments(id),
    order_code      TEXT        NOT NULL,
    idempotency_key TEXT        UNIQUE,
    requested_by    UUID,
    amount          BIGINT      NOT NULL CHECK (amount >= 0),
    reason          TEXT        NOT NULL DEFAULT '',
    status          TEXT        NOT NULL CHECK (status IN ('requested', 'approved', 'rejected')),
    decided_by      UUID,
    decided_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_refunds_status ON refunds (status, created_at DESC);

CREATE TABLE IF NOT EXISTS withdrawals (
    id                  UUID        PRIMARY KEY,
    organizer_id        UUID        NOT NULL,
    organizer_name      TEXT        NOT NULL,
    amount              BIGINT      NOT NULL CHECK (amount > 0),
    bank_code           TEXT        NOT NULL,
    account_number      TEXT        NOT NULL,
    account_holder_name TEXT        NOT NULL,
    payout_reference    TEXT,
    status              TEXT        NOT NULL CHECK (status IN ('pending', 'processed', 'rejected')),
    processed_by        UUID,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    processed_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_withdrawals_org ON withdrawals (organizer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS platform_settings (
    id                     SMALLINT    PRIMARY KEY CHECK (id = 1),
    commission_pct         DOUBLE PRECISION NOT NULL DEFAULT 5.0 CHECK (commission_pct >= 0 AND commission_pct <= 30),
    service_fee_per_ticket BIGINT      NOT NULL DEFAULT 5000 CHECK (service_fee_per_ticket >= 0),
    min_withdraw           BIGINT      NOT NULL DEFAULT 100000 CHECK (min_withdraw >= 10000),
    support_email          TEXT        NOT NULL DEFAULT 'support@farnovix.id',
    require_otp            BOOLEAN     NOT NULL DEFAULT TRUE,
    auto_approve_event     BOOLEAN     NOT NULL DEFAULT FALSE,
    maintenance_mode       BOOLEAN     NOT NULL DEFAULT FALSE,
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Transactional Outbox untuk payment.completed & refund.approved
CREATE TABLE IF NOT EXISTS outbox_events (
    id           UUID        PRIMARY KEY,
    event_type   TEXT        NOT NULL,
    payload      JSONB       NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_at TIMESTAMPTZ,
    attempts     INT         NOT NULL DEFAULT 0,
    last_error   TEXT
);

CREATE INDEX IF NOT EXISTS idx_outbox_unpublished
    ON outbox_events (created_at, id) WHERE published_at IS NULL;

CREATE TABLE IF NOT EXISTS processed_events (
    event_id     UUID        NOT NULL,
    consumer     TEXT        NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (event_id, consumer)
);
