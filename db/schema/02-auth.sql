-- Bearer tokens, stored only as SHA-256 hashes. Logout deletes the row.
CREATE TABLE IF NOT EXISTS auth_tokens (
  token_hash bytea PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS auth_tokens_user_id_idx ON auth_tokens (user_id);

-- Failed logins counted by the rate limit, keyed by lowercase email. Rows older than the
-- window are purged periodically.
CREATE TABLE IF NOT EXISTS login_failures (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS login_failures_email_idx ON login_failures (email, attempted_at);
CREATE INDEX IF NOT EXISTS login_failures_attempted_at_idx ON login_failures (attempted_at);
CREATE INDEX IF NOT EXISTS auth_tokens_expires_at_idx ON auth_tokens (expires_at);
