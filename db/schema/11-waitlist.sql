-- Ticket codes issued inside plpgsql (free Promotions) use pgcrypto's gen_random_bytes.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Waitlist Entries: one per person per sold-out Ticket Type. `seq` is the line order. It is
-- taken at insert while the join holds the ticket type's row lock, so it follows commit
-- order (created_at is transaction start, which doesn't). A position is the count of
-- entries up to and including one's own, so leaving or Promotion closes the gap.
CREATE TABLE IF NOT EXISTS waitlist_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigint GENERATED ALWAYS AS IDENTITY,
  ticket_type_id uuid NOT NULL REFERENCES ticket_types (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT waitlist_entries_once UNIQUE (ticket_type_id, user_id)
);

CREATE INDEX IF NOT EXISTS waitlist_entries_line_idx ON waitlist_entries (ticket_type_id, seq);
