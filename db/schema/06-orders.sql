-- Orders. A pending order's Order Items are its Hold, counted in ticket_types.held until
-- it is paid, cancelled or expired (ADR 0001). total_cents is bigint: price × quantity
-- across several items can pass 2^31.
CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN
    ('pending', 'paid', 'cancelled', 'expired', 'partially_refunded', 'refunded')),
  total_cents bigint NOT NULL CHECK (total_cents >= 0),
  expires_at timestamptz NOT NULL,
  card_last4 text CHECK (card_last4 ~ '^[0-9]{4}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- The event's org, copied on insert so the org's order list pages off one index instead of
-- joining every order to its event. Events never change org. No foreign key: the event's
-- already covers deletes, and one would make every order insert share-lock the org row.
-- Volumes created before the key was dropped still have it.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS org_id uuid;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_org_id_fkey;

CREATE OR REPLACE FUNCTION orders_set_org_id() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  SELECT org_id INTO NEW.org_id FROM events WHERE id = NEW.event_id;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER orders_set_org_id
  BEFORE INSERT ON orders
  FOR EACH ROW EXECUTE FUNCTION orders_set_org_id();

UPDATE orders o SET org_id = e.org_id FROM events e WHERE o.org_id IS NULL AND e.id = o.event_id;
ALTER TABLE orders ALTER COLUMN org_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS orders_org_page_idx ON orders (org_id, created_at, id);
-- The buyer's order list pages.
CREATE INDEX IF NOT EXISTS orders_user_page_idx ON orders (user_id, created_at, id);
-- The org's order list pages, by event.
CREATE INDEX IF NOT EXISTS orders_event_page_idx ON orders (event_id, created_at, id);
-- Finding overdue holds to expire.
CREATE INDEX IF NOT EXISTS orders_pending_expiry_idx ON orders (event_id, expires_at)
  WHERE status = 'pending';

-- Order Items: one per Ticket Type in an order (request lines for the same type are
-- merged), with the unit price locked in at creation. `position` keeps request order.
CREATE TABLE IF NOT EXISTS order_items (
  order_id uuid NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  ticket_type_id uuid NOT NULL REFERENCES ticket_types (id) ON DELETE CASCADE,
  position integer NOT NULL,
  quantity integer NOT NULL CHECK (quantity >= 1),
  unit_price_cents integer NOT NULL CHECK (unit_price_cents >= 0),
  PRIMARY KEY (order_id, ticket_type_id)
);

CREATE INDEX IF NOT EXISTS order_items_ticket_type_idx ON order_items (ticket_type_id);
