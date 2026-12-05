-- Ledger entries: one `payment` per paid order, one `refund` per refund. Append-only: the
-- trigger below rejects every UPDATE and DELETE, so the rule holds below the app too.
-- amount_cents is bigint, like orders.total_cents.
CREATE TABLE IF NOT EXISTS ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES orgs (id),
  order_id uuid NOT NULL REFERENCES orders (id),
  type text NOT NULL CHECK (type IN ('payment', 'refund')),
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- The org ledger pages.
CREATE INDEX IF NOT EXISTS ledger_entries_org_page_idx ON ledger_entries (org_id, created_at, id);
CREATE INDEX IF NOT EXISTS ledger_entries_order_idx ON ledger_entries (order_id);
-- At most one payment per order, whatever code path writes it.
CREATE UNIQUE INDEX IF NOT EXISTS ledger_entries_one_payment_idx ON ledger_entries (order_id)
  WHERE type = 'payment';

CREATE OR REPLACE FUNCTION ledger_entries_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ledger entries are append-only';
END;
$$;

CREATE OR REPLACE TRIGGER ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION ledger_entries_append_only();
