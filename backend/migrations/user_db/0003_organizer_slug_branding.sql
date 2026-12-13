-- =============================================================================
-- user_db: Organizer SEO Slug + Custom Logo & Cover Banner Branding
-- =============================================================================

ALTER TABLE organizers ADD COLUMN IF NOT EXISTS slug TEXT;
ALTER TABLE organizers ADD COLUMN IF NOT EXISTS logo_url TEXT;
ALTER TABLE organizers ADD COLUMN IF NOT EXISTS cover_url TEXT;

UPDATE organizers
   SET slug = COALESCE(
       NULLIF(TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(name), '[^a-z0-9]+', '-', 'g')), ''),
       REPLACE(id::text, '-', '')
   )
 WHERE slug IS NULL OR slug = '';

ALTER TABLE organizers ALTER COLUMN slug SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_organizers_slug
    ON organizers (LOWER(slug)) WHERE deleted_at IS NULL;
