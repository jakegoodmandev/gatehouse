-- Server-generated secrets that must survive restarts (e.g. the pagination cursor key).
CREATE TABLE IF NOT EXISTS app_secrets (
  name text PRIMARY KEY,
  value bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
