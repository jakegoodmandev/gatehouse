-- Event Scope (ADR 0003). Both functions return the team ids whose events the user Covers
-- or Leads in one org, with every descendant of their teams included, or NULL for "every
-- team". Events with no team are Covered by everyone and Led by nobody; callers add that.

-- The subtrees of the user's teams in the org, optionally only where they are `lead`.
-- Teams nest at most 5 levels, so the walk stops at 5.
CREATE OR REPLACE FUNCTION team_subtree_ids(p_org uuid, p_user uuid, p_leads_only boolean)
RETURNS uuid[] LANGUAGE sql STABLE AS $$
  WITH RECURSIVE down AS (
    SELECT tm.team_id AS id, 1 AS level FROM team_members tm
    WHERE tm.org_id = p_org AND tm.user_id = p_user AND (NOT p_leads_only OR tm.role = 'lead')
    UNION
    SELECT t.id, down.level + 1 FROM teams t JOIN down ON t.parent_team_id = down.id
    WHERE down.level < 5
  )
  SELECT coalesce(array_agg(DISTINCT id), '{}') FROM down
$$;

-- What the user sees: NULL (every team) for Owners and for Staff in no team (Unscoped
-- Staff), otherwise the subtrees of every team they belong to. Non-members get '{}'.
CREATE OR REPLACE FUNCTION covered_team_ids(p_org uuid, p_user uuid)
RETURNS uuid[] LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN m.role IS NULL THEN '{}'::uuid[]
    WHEN m.role = 'owner' THEN NULL
    WHEN NOT EXISTS (
      SELECT 1 FROM team_members WHERE org_id = p_org AND user_id = p_user
    ) THEN NULL
    ELSE team_subtree_ids(p_org, p_user, false)
  END
  FROM (SELECT (SELECT role FROM org_members WHERE org_id = p_org AND user_id = p_user) AS role) m
$$;

-- Where the user acts as a Lead: NULL (every team) for Owners, otherwise the subtrees of
-- the teams they lead. Unscoped Staff lead nothing: seeing everything never implies
-- leading everything.
CREATE OR REPLACE FUNCTION led_team_ids(p_org uuid, p_user uuid)
RETURNS uuid[] LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN m.role IS NULL THEN '{}'::uuid[]
    WHEN m.role = 'owner' THEN NULL
    ELSE team_subtree_ids(p_org, p_user, true)
  END
  FROM (SELECT (SELECT role FROM org_members WHERE org_id = p_org AND user_id = p_user) AS role) m
$$;
