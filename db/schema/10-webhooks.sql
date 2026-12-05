-- Webhooks. `kind` is fixed at creation (DECISIONS "Teams"): an Owner creates an `org`
-- Webhook, a non-owner Lead a `lead` Webhook. The secret is kept as is, since every
-- Delivery Attempt is signed with it; the API returns it only at creation.
CREATE TABLE IF NOT EXISTS webhooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES orgs (id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES users (id),
  kind text NOT NULL CHECK (kind IN ('org', 'lead')),
  url text NOT NULL,
  events text[] NOT NULL,
  secret text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- The webhook list pages, and selection of an org's webhooks for a Delivery.
CREATE INDEX IF NOT EXISTS webhooks_org_page_idx ON webhooks (org_id, created_at, id);

-- Deliveries: the queue table (ADR 0002). One row per occurrence per subscribed Webhook,
-- inserted by `enqueue_webhook_deliveries` in the same transaction as the action. `body`
-- is the exact JSON sent on every attempt; `occurrence_id` is its `id`, shared by every
-- Webhook that receives the occurrence. The worker claims a due row by setting
-- `leased_until`, sends it, then records the attempt and the next due time in one
-- transaction. A crash mid-send leaves the lease to run out, and the row is sent again.
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  webhook_id uuid NOT NULL REFERENCES webhooks (id) ON DELETE CASCADE,
  occurrence_id uuid NOT NULL,
  type text NOT NULL,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  leased_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (webhook_id, occurrence_id)
);

-- The worker's claim: due pending deliveries, oldest due first.
CREATE INDEX IF NOT EXISTS webhook_deliveries_due_idx ON webhook_deliveries (next_attempt_at)
  WHERE status = 'pending';

-- Delivery Attempts: one row per HTTP request made. `status_code` is null when there was
-- no response (timeout, connection error, blocked address).
CREATE TABLE IF NOT EXISTS webhook_delivery_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id uuid NOT NULL REFERENCES webhook_deliveries (id) ON DELETE CASCADE,
  webhook_id uuid NOT NULL REFERENCES webhooks (id) ON DELETE CASCADE,
  attempt integer NOT NULL CHECK (attempt BETWEEN 1 AND 5),
  status_code integer,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (delivery_id, attempt)
);

-- The deliveries list pages, per webhook.
CREATE INDEX IF NOT EXISTS webhook_delivery_attempts_page_idx
  ON webhook_delivery_attempts (webhook_id, created_at, id);
