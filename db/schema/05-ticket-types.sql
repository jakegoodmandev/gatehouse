-- Ticket Types. `sold` and `held` are the inventory counters (ADR 0001): every claim is a
-- conditional UPDATE, and the CHECK makes overselling impossible whatever the app does.
CREATE TABLE IF NOT EXISTS ticket_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  name text NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents BETWEEN 0 AND 100000000),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
  max_per_order integer NOT NULL DEFAULT 10 CHECK (max_per_order BETWEEN 1 AND 1000),
  sales_start timestamptz,
  sales_end timestamptz,
  sold integer NOT NULL DEFAULT 0 CHECK (sold >= 0),
  held integer NOT NULL DEFAULT 0 CHECK (held >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ticket_types_inventory CHECK (sold + held <= quantity),
  CONSTRAINT ticket_types_sales_window CHECK (sales_end > sales_start)
);

CREATE INDEX IF NOT EXISTS ticket_types_event_idx ON ticket_types (event_id, created_at, id);
