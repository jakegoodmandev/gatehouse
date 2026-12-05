-- An Event's cover image: at most one per event, replaced by each upload. The bytes live
-- here, apart from the events row, so event reads never load them.
CREATE TABLE IF NOT EXISTS event_covers (
  event_id uuid PRIMARY KEY REFERENCES events (id) ON DELETE CASCADE,
  content_type text NOT NULL CHECK (content_type IN ('image/png', 'image/jpeg')),
  bytes bytea NOT NULL CHECK (octet_length(bytes) <= 5242880),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Whether the event has a cover, so event objects can show `cover_url` without a join.
ALTER TABLE events ADD COLUMN IF NOT EXISTS has_cover boolean NOT NULL DEFAULT false;
