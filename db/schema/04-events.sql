-- Events. The local times and time zone are what staff entered and are the source of truth;
-- starts_at and ends_at are the UTC instants computed from them (src/lib/events/local-time.ts).
CREATE TABLE IF NOT EXISTS events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES orgs (id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  timezone text NOT NULL,
  starts_at_local text NOT NULL,
  ends_at_local text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT events_ends_after_starts CHECK (ends_at > starts_at)
);

-- The org's event list pages.
CREATE INDEX IF NOT EXISTS events_org_page_idx ON events (org_id, created_at, id);

-- The public list of published events, across orgs and per org.
CREATE INDEX IF NOT EXISTS events_published_page_idx ON events (created_at, id)
  WHERE status = 'published';
CREATE INDEX IF NOT EXISTS events_org_published_page_idx ON events (org_id, created_at, id)
  WHERE status = 'published';
