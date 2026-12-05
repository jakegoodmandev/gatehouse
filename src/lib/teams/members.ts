import type { TransactionSql } from "postgres";
import { db } from "../../db/client.ts";
import { afterCursor, sortKey } from "../../db/pagination.ts";
import { toUser, type User, type UserRow } from "../auth/users.ts";
import { buildPage, type Page, type PageRequest } from "../pagination.ts";
import { ancestorsOrSelf, leadsAnyOf, lockTeamTree } from "./teams.ts";

export type TeamRole = "lead" | "member";

/** A Team Membership as listed under a team. */
export type TeamMember = { user: User; role: TeamRole };

type TeamMemberRow = UserRow & { role: TeamRole };

const toTeamMember = (row: TeamMemberRow): TeamMember => ({
  user: toUser(row),
  role: row.role,
});

/** A page of a team's members, in the order they joined it. */
export async function listTeamMembers(
  teamId: string,
  page: PageRequest,
  scope: string,
): Promise<Page<TeamMember>> {
  const sql = db();
  const rows = await sql<(TeamMemberRow & { sort_us: number })[]>`
    SELECT u.id, u.email, u.name, u.created_at, m.role, ${sortKey(sql, "m.created_at")}
    FROM team_members m JOIN users u ON u.id = m.user_id
    WHERE m.team_id = ${teamId} ${afterCursor(sql, page.after, "m", "user_id")}
    ORDER BY m.created_at, m.user_id
    LIMIT ${page.limit + 1}`;
  const built = buildPage(rows, page.limit, scope);
  return { next_cursor: built.next_cursor, items: built.items.map(toTeamMember) };
}

/**
 * Starts a Team Membership change: takes the team tree lock shared (so no team moves while
 * we judge the Subtree), then locks the caller's and the target's `org_members` rows in
 * user id order. The target's lock serializes every change to their memberships, so two
 * Leads can't each remove them from one of their last two teams. Returns the current org
 * roles (null when not a Member) and whether the team still exists in this org.
 */
async function lockMembershipChange(
  tx: TransactionSql,
  orgId: string,
  teamId: string,
  actorId: string,
  userId: string,
) {
  await lockTeamTree(tx, orgId, true);
  const rows = await tx<{ user_id: string; role: "owner" | "staff" }[]>`
    SELECT user_id, role FROM org_members
    WHERE org_id = ${orgId} AND user_id IN (${actorId}, ${userId})
    ORDER BY user_id
    FOR UPDATE`;
  const roleOf = (id: string) => rows.find((row) => row.user_id === id)?.role ?? null;
  const [team] = await tx`SELECT 1 FROM teams WHERE id = ${teamId} AND org_id = ${orgId}`;
  return { actor: roleOf(actorId), target: roleOf(userId), teamExists: team !== undefined };
}

/** How many teams of this org the user belongs to. */
async function teamCount(tx: TransactionSql, orgId: string, userId: string): Promise<number> {
  const [row] = await tx<{ teams: number }[]>`
    SELECT count(*)::int AS teams FROM team_members WHERE org_id = ${orgId} AND user_id = ${userId}`;
  return row?.teams ?? 0;
}

/**
 * True when the actor leads some ancestor-or-self A of the team and the user already
 * belongs to a team in A's Subtree. Only that Subtree authorises adding them.
 */
async function canLeadAdd(
  tx: TransactionSql,
  orgId: string,
  teamId: string,
  actorId: string,
  userId: string,
): Promise<boolean> {
  const ancestors = await ancestorsOrSelf(tx, orgId, teamId);
  const [row] = await tx`
    WITH RECURSIVE led AS (
      SELECT team_id AS id FROM team_members
      WHERE user_id = ${actorId} AND role = 'lead' AND team_id = ANY(${ancestors}::uuid[])
    ), subtree AS (
      SELECT id FROM led
      UNION
      SELECT t.id FROM teams t JOIN subtree s ON t.parent_team_id = s.id
    )
    SELECT 1 FROM team_members
    WHERE user_id = ${userId} AND team_id IN (SELECT id FROM subtree)
    LIMIT 1`;
  return row !== undefined;
}

/** Failures in the API's check order: 404 → 403 → 400 → 409. */
export type AddTeamMemberFailure =
  "not_found" | "forbidden" | "validation_error" | "already_member";

export type AddTeamMemberResult =
  | { ok: true; membership: { team_id: string; user: User; role: TeamRole } }
  | { ok: false; code: AddTeamMemberFailure };

/**
 * Adds an org Member to a team. Owners may add anyone. A Lead of the team or an ancestor
 * may add only users already in that Lead's Subtree, so only an Owner can give someone
 * their first team. `role` is null when the body's role was invalid, so 403 comes first.
 */
export async function addTeamMember(
  orgId: string,
  actorId: string,
  teamId: string,
  userId: string,
  role: TeamRole | null,
): Promise<AddTeamMemberResult> {
  return db().begin(async (tx): Promise<AddTeamMemberResult> => {
    const current = await lockMembershipChange(tx, orgId, teamId, actorId, userId);
    if (!current.actor || !current.teamExists || !current.target) {
      return { ok: false, code: "not_found" };
    }
    if (current.actor !== "owner" && !(await canLeadAdd(tx, orgId, teamId, actorId, userId))) {
      return { ok: false, code: "forbidden" };
    }
    if (role === null) return { ok: false, code: "validation_error" };
    const [added] = await tx`
      INSERT INTO team_members (team_id, org_id, user_id, role)
      VALUES (${teamId}, ${orgId}, ${userId}, ${role})
      ON CONFLICT (team_id, user_id) DO NOTHING
      RETURNING role`;
    if (!added) return { ok: false, code: "already_member" };
    const [user] = await tx<UserRow[]>`
      SELECT id, email, name, created_at FROM users WHERE id = ${userId}`;
    if (!user) throw new Error("locked member has no user row");
    return { ok: true, membership: { team_id: teamId, user: toUser(user), role } };
  });
}

export type RemoveTeamMemberResult = { ok: true } | { ok: false; code: "not_found" | "forbidden" };

/**
 * Removes a user from a team. Owners may remove anyone. A Lead of the team or an ancestor
 * may remove anyone (themselves included) who keeps at least one other team: only an
 * Owner can take away someone's last team, which widens their access to the whole org.
 */
export async function removeTeamMember(
  orgId: string,
  actorId: string,
  teamId: string,
  userId: string,
): Promise<RemoveTeamMemberResult> {
  return db().begin(async (tx): Promise<RemoveTeamMemberResult> => {
    const current = await lockMembershipChange(tx, orgId, teamId, actorId, userId);
    if (!current.actor || !current.teamExists || !current.target) {
      return { ok: false, code: "not_found" };
    }
    const [membership] = await tx`
      SELECT 1 FROM team_members WHERE team_id = ${teamId} AND user_id = ${userId}`;
    if (!membership) return { ok: false, code: "not_found" };
    if (current.actor !== "owner") {
      const leads = await leadsAnyOf(tx, actorId, await ancestorsOrSelf(tx, orgId, teamId));
      if (!leads || (await teamCount(tx, orgId, userId)) <= 1) {
        return { ok: false, code: "forbidden" };
      }
    }
    await tx`DELETE FROM team_members WHERE team_id = ${teamId} AND user_id = ${userId}`;
    return { ok: true };
  });
}
