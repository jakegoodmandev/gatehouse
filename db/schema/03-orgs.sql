-- Organizations. Slug format is checked in the API and again here.
CREATE TABLE IF NOT EXISTS orgs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9-]{3,40}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS orgs_slug_key ON orgs (slug);

-- Members: one role per user per org. Changes that could drop the last owner lock the
-- org row first (see src/lib/orgs/members.ts).
CREATE TABLE IF NOT EXISTS org_members (
  org_id uuid NOT NULL REFERENCES orgs (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'staff')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, user_id)
);

-- Who last changed this Member's role, and when (app clock). Lets an Owner demoted by a
-- concurrent request get 409 last_owner instead of 403 (see src/routes/orgs.ts).
ALTER TABLE org_members ADD COLUMN IF NOT EXISTS role_changed_by uuid;
ALTER TABLE org_members ADD COLUMN IF NOT EXISTS role_changed_at timestamptz;

-- Member list pages, and the caller's org list.
CREATE INDEX IF NOT EXISTS org_members_org_page_idx ON org_members (org_id, created_at, user_id);
CREATE INDEX IF NOT EXISTS org_members_user_idx ON org_members (user_id);
