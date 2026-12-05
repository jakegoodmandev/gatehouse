-- Tickets: one per unit of a paid order, or a Complimentary Ticket (no order). `code` is
-- 144 random bits, base64url (unique, so check-in finds a Ticket by it). `price_cents` is
-- the unit price the order locked in.
CREATE TABLE IF NOT EXISTS tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid REFERENCES orders (id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  ticket_type_id uuid NOT NULL REFERENCES ticket_types (id) ON DELETE CASCADE,
  holder_email text NOT NULL CHECK (holder_email = lower(holder_email)),
  holder_name text NOT NULL,
  code text NOT NULL UNIQUE,
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  status text NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'checked_in', 'void')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Set once by check-in. Kept when a checked-in Ticket is later voided.
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS checked_in_at timestamptz
  CHECK (status <> 'checked_in' OR checked_in_at IS NOT NULL);

CREATE INDEX IF NOT EXISTS tickets_order_idx ON tickets (order_id, created_at, id);
CREATE INDEX IF NOT EXISTS tickets_holder_page_idx ON tickets (holder_email, created_at, id);
CREATE INDEX IF NOT EXISTS tickets_event_page_idx ON tickets (event_id, created_at, id);
