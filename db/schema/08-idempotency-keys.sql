-- Idempotency keys, scoped per user and endpoint. Only successful responses are stored,
-- in the same transaction as the work, so a failed request leaves its key unused.
-- `request_hash` is SHA-256 of the canonical request (target id plus normalized body).
-- `response` is the serialized body as text, so a replay is byte-identical (jsonb would
-- reorder keys).
CREATE TABLE IF NOT EXISTS idempotency_keys (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  endpoint text NOT NULL,
  key text NOT NULL,
  request_hash text NOT NULL,
  status_code integer NOT NULL,
  response text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, endpoint, key)
);

-- Databases created when `response` was jsonb.
DO $$
BEGIN
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_name = 'idempotency_keys' AND column_name = 'response') = 'jsonb' THEN
    ALTER TABLE idempotency_keys ALTER COLUMN response TYPE text USING response::text;
  END IF;
END $$;
