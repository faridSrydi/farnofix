-- =============================================================================
-- event_db: Dynamic Most Searched / Trending Search Queries
-- Tracks real user search frequency so "Most Searched" is 100% DB-driven.
-- =============================================================================

CREATE TABLE IF NOT EXISTS search_queries (
    id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    query            TEXT        NOT NULL,
    normalized_query TEXT        NOT NULL UNIQUE,
    search_count     INT         NOT NULL DEFAULT 1,
    last_searched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_search_queries_trending
    ON search_queries (search_count DESC, last_searched_at DESC);

INSERT INTO search_queries (query, normalized_query, search_count)
VALUES
    ('Jakarta Jazz Night 2027', 'jakarta jazz night 2027', 142),
    ('Bandung Design Week', 'bandung design week', 118),
    ('Konser Akustik Kota Tua', 'konser akustik kota tua', 96),
    ('Jakarta Bay Run 10K', 'jakarta bay run 10k', 89),
    ('Kompetisi Robotik', 'kompetisi robotik', 74),
    ('Workshop Fotografi', 'workshop fotografi', 68),
    ('Pameran Otomotif Klasik', 'pameran otomotif klasik', 55)
ON CONFLICT (normalized_query) DO NOTHING;
