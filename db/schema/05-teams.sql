-- Teams: a tree inside one org, at most 5 levels deep (checked in src/lib/teams/teams.ts
-- under a per-org advisory lock). The composite keys keep a parent, a Team Membership
-- and an event's team in the same org as the row that points at it.
CREATE TABLE IF NOT EXISTS teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES orgs (id) ON DELETE CASCADE,
  parent_team_id uuid,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT teams_org_id_id_key UNIQUE (org_id, id),
  -- A team with children can't be deleted (409 team_not_empty).
  CONSTRAINT teams_parent_fkey FOREIGN KEY (org_id, parent_team_id)
    REFERENCES teams (org_id, id) ON DELETE RESTRICT
);

-- The org's team list pages, and child lookups.
CREATE INDEX IF NOT EXISTS teams_org_page_idx ON teams (org_id, created_at, id);
CREATE INDEX IF NOT EXISTS teams_parent_idx ON teams (parent_team_id);

-- Team Memberships: one role per user per team. Removing someone from the org removes
-- their memberships; deleting a team deletes its memberships.
CREATE TABLE IF NOT EXISTS team_members (
  team_id uuid NOT NULL,
  org_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('lead', 'member')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, user_id),
  CONSTRAINT team_members_team_fkey FOREIGN KEY (org_id, team_id)
    REFERENCES teams (org_id, id) ON DELETE CASCADE,
  CONSTRAINT team_members_member_fkey FOREIGN KEY (org_id, user_id)
    REFERENCES org_members (org_id, user_id) ON DELETE CASCADE
);

-- A team's member list pages, and a user's teams in an org.
CREATE INDEX IF NOT EXISTS team_members_page_idx ON team_members (team_id, created_at, user_id);
CREATE INDEX IF NOT EXISTS team_members_user_idx ON team_members (org_id, user_id);

-- An event's team: none, or a team of the same org. A team with events can't be deleted.
ALTER TABLE events ADD COLUMN IF NOT EXISTS team_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'events_team_fkey') THEN
    ALTER TABLE events ADD CONSTRAINT events_team_fkey FOREIGN KEY (org_id, team_id)
      REFERENCES teams (org_id, id) ON DELETE RESTRICT;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS events_team_idx ON events (team_id);
-- Team-scoped event lookups and the (org_id, team_id) foreign key check.
CREATE INDEX IF NOT EXISTS events_org_team_idx ON events (org_id, team_id);
