import type { TransactionSql } from "postgres";
import { db } from "../../db/client.ts";
import { afterCursor, sortKey } from "../../db/pagination.ts";
import { buildPage, type Page, type PageRequest } from "../pagination.ts";

/** Teams nest at most this many levels; a root team is level 1. */
export const MAX_TEAM_DEPTH = 5;

/** A Team as returned by the API. */
export type Team = { id: string; name: string; parent_team_id: string | null; created_at: string };

type TeamRow = { id: string; name: string; parent_team_id: string | null; created_at: Date };

const toTeam = (row: TeamRow): Team => ({
  id: row.id,
  name: row.name,
  parent_team_id: row.parent_team_id,
  created_at: row.created_at.toISOString(),
});

/**
 * Serializes changes to one org's team tree. Tree changes (create, move, delete) take it
 * exclusively; Team Membership changes take it shared, so the tree can't move under a
 * Lead's permission check. Transaction-scoped: released at commit or rollback.
 */
export async function lockTeamTree(tx: TransactionSql, orgId: string, shared = false) {
  const key = `teams:${orgId}`;
  if (shared) await tx`SELECT pg_advisory_xact_lock_shared(hashtextextended(${key}, 0))`;
  else await tx`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}

/** The team and its ancestors' ids, the team first. Empty if it isn't a team of this org. */
export async function ancestorsOrSelf(
  tx: TransactionSql,
  orgId: string,
  teamId: string,
): Promise<string[]> {
  const rows = await tx<{ id: string }[]>`
    WITH RECURSIVE up AS (
      SELECT id, parent_team_id, 1 AS level FROM teams WHERE id = ${teamId} AND org_id = ${orgId}
      UNION ALL
      SELECT t.id, t.parent_team_id, up.level + 1 FROM teams t JOIN up ON t.id = up.parent_team_id
      WHERE up.level < ${MAX_TEAM_DEPTH + 1}
    )
    SELECT id FROM up ORDER BY level`;
  return rows.map((row) => row.id);
}

/** True when the user is Lead of any of these teams. */
export async function leadsAnyOf(
  tx: TransactionSql,
  userId: string,
  teamIds: readonly string[],
): Promise<boolean> {
  if (teamIds.length === 0) return false;
  const [row] = await tx`
    SELECT 1 FROM team_members
    WHERE user_id = ${userId} AND role = 'lead' AND team_id = ANY(${teamIds}::uuid[])
    LIMIT 1`;
  return row !== undefined;
}

/**
 * The caller's current org role (null if no longer a Member), locked so a concurrent
 * demotion or removal waits until this tree change commits.
 */
async function currentRole(tx: TransactionSql, orgId: string, userId: string) {
  const [row] = await tx<{ role: "owner" | "staff" }[]>`
    SELECT role FROM org_members WHERE org_id = ${orgId} AND user_id = ${userId} FOR SHARE`;
  return row?.role ?? null;
}

/**
 * Whether the caller could manage something here, used only to put 403 before 400 when a
 * body is too malformed to judge: an Owner, or a Lead of the team or an ancestor (or of
 * any team, when no team is named).
 */
export async function mightManageTeams(
  orgId: string,
  actorId: string,
  teamId: string | null,
): Promise<boolean> {
  const [row] = await db()`
    WITH RECURSIVE up AS (
      SELECT id, parent_team_id, 1 AS level FROM teams WHERE id = ${teamId} AND org_id = ${orgId}
      UNION ALL
      SELECT t.id, t.parent_team_id, up.level + 1 FROM teams t JOIN up ON t.id = up.parent_team_id
      WHERE up.level < ${MAX_TEAM_DEPTH + 1}
    )
    SELECT 1 WHERE EXISTS (
      SELECT 1 FROM org_members WHERE org_id = ${orgId} AND user_id = ${actorId} AND role = 'owner'
    ) OR EXISTS (
      SELECT 1 FROM team_members
      WHERE org_id = ${orgId} AND user_id = ${actorId} AND role = 'lead'
        AND (${teamId}::uuid IS NULL OR team_id IN (SELECT id FROM up))
    )`;
  return row !== undefined;
}

/** Levels in the subtree under a team: 1 for a team with no children. */
async function subtreeHeight(tx: TransactionSql, teamId: string): Promise<number> {
  const [row] = await tx<{ height: number }[]>`
    WITH RECURSIVE down AS (
      SELECT id, 1 AS level FROM teams WHERE id = ${teamId}
      UNION ALL
      SELECT t.id, down.level + 1 FROM teams t JOIN down ON t.parent_team_id = down.id
      WHERE down.level <= ${MAX_TEAM_DEPTH}
    )
    SELECT max(level)::int AS height FROM down`;
  return row?.height ?? 1;
}

/**
 * Failures in the order they are checked, which is the API's 404 → 403 → 400 order:
 * `parent_not_found` names a body field (404), `validation_error` is an invalid name.
 */
export type TeamChangeFailure =
  | "not_found"
  | "forbidden"
  | "parent_not_found"
  | "validation_error"
  | "team_cycle"
  | "team_too_deep";

export type TeamResult = { ok: true; team: Team } | { ok: false; code: TeamChangeFailure };

/**
 * Creates a team. Only Owners create root teams; a child needs the Owner role or the Lead
 * role in the parent or any of its ancestors. `name` is null when the body's name was
 * invalid, so a caller without rights still gets 403 before 400.
 */
export async function createTeam(
  orgId: string,
  actorId: string,
  input: { name: string | null; parentTeamId: string | null },
): Promise<TeamResult> {
  return db().begin(async (tx): Promise<TeamResult> => {
    await lockTeamTree(tx, orgId);
    const role = await currentRole(tx, orgId, actorId);
    if (!role) return { ok: false, code: "not_found" };
    let parentLevels = 0;
    if (input.parentTeamId !== null) {
      const ancestors = await ancestorsOrSelf(tx, orgId, input.parentTeamId);
      if (ancestors.length === 0) return { ok: false, code: "parent_not_found" };
      if (role !== "owner" && !(await leadsAnyOf(tx, actorId, ancestors))) {
        return { ok: false, code: "forbidden" };
      }
      parentLevels = ancestors.length;
    } else if (role !== "owner") {
      return { ok: false, code: "forbidden" };
    }
    if (input.name === null) return { ok: false, code: "validation_error" };
    if (parentLevels + 1 > MAX_TEAM_DEPTH) return { ok: false, code: "team_too_deep" };
    const [row] = await tx<TeamRow[]>`
      INSERT INTO teams (org_id, parent_team_id, name)
      VALUES (${orgId}, ${input.parentTeamId}, ${input.name})
      RETURNING id, name, parent_team_id, created_at`;
    if (!row) throw new Error("team insert returned no row");
    return { ok: true, team: toTeam(row) };
  });
}

/** A team of this org, or null. */
export async function getTeam(orgId: string, teamId: string): Promise<Team | null> {
  const [row] = await db()<TeamRow[]>`
    SELECT id, name, parent_team_id, created_at FROM teams
    WHERE id = ${teamId} AND org_id = ${orgId}`;
  return row ? toTeam(row) : null;
}

/** A page of an org's teams, oldest first. */
export async function listTeams(
  orgId: string,
  page: PageRequest,
  scope: string,
): Promise<Page<Team>> {
  const sql = db();
  const rows = await sql<(TeamRow & { sort_us: number })[]>`
    SELECT id, name, parent_team_id, created_at, ${sortKey(sql)}
    FROM teams
    WHERE org_id = ${orgId} ${afterCursor(sql, page.after)}
    ORDER BY created_at, id
    LIMIT ${page.limit + 1}`;
  const built = buildPage(rows, page.limit, scope);
  return { next_cursor: built.next_cursor, items: built.items.map(toTeam) };
}

/**
 * Renames and/or moves a team on behalf of an Owner. `name` undefined keeps it, null means
 * the body's name was invalid; `parentTeamId` undefined keeps the parent, null makes it a
 * root team. Moving under itself or a descendant is `team_cycle`; a move that would put
 * any team below level 5 is `team_too_deep`.
 */
export async function updateTeam(
  orgId: string,
  actorId: string,
  teamId: string,
  input: { name?: string | null; parentTeamId?: string | null },
): Promise<TeamResult> {
  return db().begin(async (tx): Promise<TeamResult> => {
    await lockTeamTree(tx, orgId);
    const role = await currentRole(tx, orgId, actorId);
    if (!role) return { ok: false, code: "not_found" };
    const [current] = await tx<TeamRow[]>`
      SELECT id, name, parent_team_id, created_at FROM teams
      WHERE id = ${teamId} AND org_id = ${orgId}`;
    if (!current) return { ok: false, code: "not_found" };
    let parentTeamId = current.parent_team_id;
    let parentAncestors: string[] = [];
    if (input.parentTeamId !== undefined && input.parentTeamId !== null) {
      parentAncestors = await ancestorsOrSelf(tx, orgId, input.parentTeamId);
      if (parentAncestors.length === 0) return { ok: false, code: "parent_not_found" };
    }
    // An unknown parent is 404 before any 403.
    if (role !== "owner") return { ok: false, code: "forbidden" };
    if (input.name === null) return { ok: false, code: "validation_error" };
    if (input.parentTeamId !== undefined) {
      parentTeamId = input.parentTeamId;
      // The new parent's ancestors include this team when the parent is it or a descendant.
      if (parentAncestors.includes(teamId)) return { ok: false, code: "team_cycle" };
      if (parentAncestors.length + (await subtreeHeight(tx, teamId)) > MAX_TEAM_DEPTH) {
        return { ok: false, code: "team_too_deep" };
      }
    }
    const [row] = await tx<TeamRow[]>`
      UPDATE teams SET name = ${input.name ?? current.name}, parent_team_id = ${parentTeamId}
      WHERE id = ${teamId}
      RETURNING id, name, parent_team_id, created_at`;
    if (!row) throw new Error("team disappeared under the tree lock");
    return { ok: true, team: toTeam(row) };
  });
}

export type DeleteTeamResult =
  { ok: true } | { ok: false; code: "not_found" | "forbidden" | "team_not_empty" };

const FOREIGN_KEY_VIOLATION = "23503";

/**
 * Deletes a team and its Team Memberships on behalf of an Owner. A team with child teams
 * or events in any status is `team_not_empty`. An event given this team concurrently
 * trips the RESTRICT foreign key, which maps to the same code.
 */
export async function deleteTeam(
  orgId: string,
  actorId: string,
  teamId: string,
): Promise<DeleteTeamResult> {
  try {
    return await db().begin(async (tx): Promise<DeleteTeamResult> => {
      await lockTeamTree(tx, orgId);
      const role = await currentRole(tx, orgId, actorId);
      if (!role) return { ok: false, code: "not_found" };
      const [team] = await tx`SELECT 1 FROM teams WHERE id = ${teamId} AND org_id = ${orgId}`;
      if (!team) return { ok: false, code: "not_found" };
      if (role !== "owner") return { ok: false, code: "forbidden" };
      const [inUse] = await tx`
        SELECT 1 WHERE EXISTS (SELECT 1 FROM teams WHERE parent_team_id = ${teamId})
          OR EXISTS (SELECT 1 FROM events WHERE team_id = ${teamId})`;
      if (inUse) return { ok: false, code: "team_not_empty" };
      await tx`DELETE FROM teams WHERE id = ${teamId}`;
      return { ok: true };
    });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === FOREIGN_KEY_VIOLATION) {
      return { ok: false, code: "team_not_empty" };
    }
    throw error;
  }
}
