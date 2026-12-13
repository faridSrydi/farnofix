-- =============================================================================
-- event_db: Dynamic Storefront Visual Assets (Promo Banners, Farnovix Screen,
-- Featured Cities, Footer Payment Logos) — 100% DB-backed & Admin manageable
-- =============================================================================

CREATE TABLE IF NOT EXISTS storefront_assets (
    id          UUID        PRIMARY KEY,
    section     TEXT        NOT NULL CHECK (section IN ('promo_banner', 'screen_movie', 'featured_city', 'payment_method')),
    title       TEXT        NOT NULL,
    subtitle    TEXT        NOT NULL DEFAULT '',
    image_url   TEXT        NOT NULL,
    mobile_url  TEXT,
    link_url    TEXT        NOT NULL DEFAULT '/explore',
    meta        JSONB       NOT NULL DEFAULT '{}'::jsonb,
    sort_order  INT         NOT NULL DEFAULT 0,
    active      BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_storefront_section_order
    ON storefront_assets (section, sort_order) WHERE active = TRUE;
