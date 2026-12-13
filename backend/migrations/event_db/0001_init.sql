-- =============================================================================
-- event_db (Event Service) — Katalog, Kategori Tiket, Outbox & Idempotent Inbox
-- =============================================================================

CREATE TABLE IF NOT EXISTS categories (
    id         TEXT    PRIMARY KEY,
    label      TEXT    NOT NULL,
    active     BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INT     NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS events (
    id           UUID        PRIMARY KEY,
    organizer_id UUID        NOT NULL,
    category_id  TEXT        NOT NULL REFERENCES categories(id),
    slug         TEXT        NOT NULL UNIQUE,
    title        TEXT        NOT NULL,
    description  TEXT        NOT NULL DEFAULT '',
    start_date   DATE        NOT NULL,
    end_date     DATE        NOT NULL,
    time_label   TEXT        NOT NULL DEFAULT '',
    venue        TEXT        NOT NULL DEFAULT '',
    address      TEXT        NOT NULL DEFAULT '',
    city         TEXT        NOT NULL DEFAULT '',
    poster_from  TEXT        NOT NULL DEFAULT '#2563eb',
    poster_to    TEXT        NOT NULL DEFAULT '#1e3a8a',
    poster_image TEXT,
    banner_image TEXT,
    status       TEXT        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'ongoing', 'completed')),
    featured     BOOLEAN     NOT NULL DEFAULT FALSE,
    trending     BOOLEAN     NOT NULL DEFAULT FALSE,
    terms        JSONB       NOT NULL DEFAULT '[]'::jsonb,
    sponsors     JSONB       NOT NULL DEFAULT '[]'::jsonb,
    version      INT         NOT NULL DEFAULT 1,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at   TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_events_status ON events (status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_events_organizer ON events (organizer_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_events_category ON events (category_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_events_city ON events (LOWER(city)) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS ticket_categories (
    id         UUID        PRIMARY KEY,
    event_id   UUID        NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    name       TEXT        NOT NULL,
    price      BIGINT      NOT NULL CHECK (price >= 0),
    quota      INT         NOT NULL CHECK (quota >= 0),
    sold       INT         NOT NULL DEFAULT 0 CHECK (sold >= 0 AND sold <= quota),
    sale_start DATE        NOT NULL,
    sale_end   DATE        NOT NULL,
    active     BOOLEAN     NOT NULL DEFAULT TRUE,
    perks      JSONB       NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ticket_categories_event ON ticket_categories (event_id) WHERE deleted_at IS NULL;

-- Transactional Outbox untuk sinkronisasi ticket_quota.synced ke booking-service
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

-- Idempotent Inbox untuk sinkronisasi counter `sold` dari payment.completed / refund.approved
CREATE TABLE IF NOT EXISTS processed_events (
    event_id     UUID        NOT NULL,
    consumer     TEXT        NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (event_id, consumer)
);
