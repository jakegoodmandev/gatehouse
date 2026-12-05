import type { TransactionSql } from "postgres";
import type { Role } from "./orgs.ts";
import { db } from "../../db/client.ts";
import { afterCursor, sortKey } from "../../db/pagination.ts";
import { toUser, type User, type UserRow } from "../auth/users.ts";
import { buildPage, type Page, type PageRequest } from "../pagination.ts";

/** A Member as returned by the API. */
export type Member = { user: User; role: Role };

type MemberRow = UserRow & { role: Role };

const toMember = (row: MemberRow): Member => ({ user: toUser(row), role: row.role });

/** A page of an Organization's Members, in the order they joined. */
export async function listMembers(
  orgId: string,
  page: PageRequest,
  scope: string,
): Promise<Page<Member>> {
  const sql = db();
  const rows = await sql<(MemberRow & { sort_us: number })[]>`
    SELECT u.id, u.email, u.name, u.created_at, m.role, ${sortKey(sql, "m.created_at")}
    FROM org_members m JOIN users u ON u.id = m.user_id
    WHERE m.org_id = ${orgId} ${afterCursor(sql, page.after, "m", "user_id")}
    ORDER BY m.created_at, m.user_id
    LIMIT ${page.limit + 1}`;
  const built = buildPage(rows, page.limit, scope);
  return { next_cursor: built.next_cursor, items: built.items.map(toMember) };
}

/** True when the user is a Member of the Organization. */
export async function isMember(orgId: string, userId: string): Promise<boolean> {
  const [row] = await db()`
    SELECT 1 FROM org_members WHERE org_id = ${orgId} AND user_id = ${userId}`;
  return row !== undefined;
}

/**
 * True when `byUserId` changed the actor's role after `since`. The Owner check runs on the
 * role read before the org lock; when two Owners demote each other at once and one request
 * commits before the other reads that role, the loser looks like plain staff. A demotion by
 * the target that landed after the loser's request arrived was concurrent with it, so the
 * request goes on to the locked check, which answers 409 `last_owner`.
 */
export async function wasDemotedDuringRequest(
  orgId: string,
  actorId: string,
  byUserId: string,
  since: Date,
): Promise<boolean> {
  const [row] = await db()`
    SELECT 1 FROM org_members
    WHERE org_id = ${orgId} AND user_id = ${actorId} AND role = 'staff'
      AND role_changed_by = ${byUserId} AND role_changed_at >= ${since}`;
  return row !== undefined;
}

/**
 * Locks the Organization so changes that could drop its last Owner run one at a time,
 * then returns the target's and the actor's current roles (null if not a Member).
 * FOR NO KEY UPDATE doesn't block rows elsewhere that reference the org.
 */
async function lockOrgRoles(tx: TransactionSql, orgId: string, targetId: string, actorId: string) {
  await tx`SELECT 1 FROM orgs WHERE id = ${orgId} FOR NO KEY UPDATE`;
  const rows = await tx<{ user_id: string; role: Role }[]>`
    SELECT user_id, role FROM org_members
    WHERE org_id = ${orgId} AND user_id IN (${targetId}, ${actorId})`;
  const roleOf = (id: string) => rows.find((row) => row.user_id === id)?.role ?? null;
  return { target: roleOf(targetId), actor: roleOf(actorId) };
}

async function isLastOwner(tx: TransactionSql, orgId: string): Promise<boolean> {
  const [row] = await tx<{ owners: number }[]>`
    SELECT count(*)::int AS owners FROM org_members WHERE org_id = ${orgId} AND role = 'owner'`;
  return (row?.owners ?? 0) <= 1;
}

/**
 * Codes for a change that could drop an Owner. The actor's Owner role was checked before
 * the lock; it is checked again under it, after `last_owner`, so when two Owners demote or
 * remove each other at once the loser gets 409 `last_owner` (as the spec says) rather than
 * 403, or 404 for a caller who was removed.
 */
export type MemberChangeFailure = "not_found" | "last_owner" | "forbidden";

export type ChangeRoleResult =
  { ok: true; member: Member } | { ok: false; code: MemberChangeFailure };

/** Changes a Member's role on behalf of an Owner. Demoting the last Owner fails with `last_owner`. */
export async function changeMemberRole(
  orgId: string,
  actorId: string,
  userId: string,
  role: Role,
): Promise<ChangeRoleResult> {
  return db().begin(async (tx): Promise<ChangeRoleResult> => {
    const current = await lockOrgRoles(tx, orgId, userId, actorId);
    if (!current.target) return { ok: false, code: "not_found" };
    if (current.target === "owner" && role !== "owner" && (await isLastOwner(tx, orgId))) {
      return { ok: false, code: "last_owner" };
    }
    if (!current.actor) return { ok: false, code: "not_found" };
    if (current.actor !== "owner") return { ok: false, code: "forbidden" };
    const [row] = await tx<MemberRow[]>`
      WITH updated AS (
        UPDATE org_members
        SET role = ${role}, role_changed_by = ${actorId}, role_changed_at = ${new Date()}
        WHERE org_id = ${orgId} AND user_id = ${userId}
        RETURNING user_id, role
      )
      SELECT u.id, u.email, u.name, u.created_at, updated.role
      FROM updated JOIN users u ON u.id = updated.user_id`;
    if (!row) throw new Error("locked member row disappeared");
    return { ok: true, member: toMember(row) };
  });
}

export type RemoveMemberResult = { ok: true } | { ok: false; code: MemberChangeFailure };

/** Removes a Member on behalf of an Owner. Removing the last Owner fails with `last_owner`. */
export async function removeMember(
  orgId: string,
  actorId: string,
  userId: string,
): Promise<RemoveMemberResult> {
  return db().begin(async (tx): Promise<RemoveMemberResult> => {
    const current = await lockOrgRoles(tx, orgId, userId, actorId);
    if (!current.target) return { ok: false, code: "not_found" };
    if (current.target === "owner" && (await isLastOwner(tx, orgId))) {
      return { ok: false, code: "last_owner" };
    }
    if (!current.actor) return { ok: false, code: "not_found" };
    if (current.actor !== "owner") return { ok: false, code: "forbidden" };
    await tx`DELETE FROM org_members WHERE org_id = ${orgId} AND user_id = ${userId}`;
    return { ok: true };
  });
}

export type AddMemberResult =
  { ok: true; member: Member } | { ok: false; code: "not_found" | "already_member" | "forbidden" };

/** Adds the user with this (lowercase) email to the Organization on behalf of an Owner. */
export async function addMember(
  orgId: string,
  actorId: string,
  email: string,
  role: Role,
): Promise<AddMemberResult> {
  return db().begin(async (tx): Promise<AddMemberResult> => {
    // Under the org lock, so an Owner demoted a moment ago can't still add members.
    const { actor } = await lockOrgRoles(tx, orgId, actorId, actorId);
    if (!actor) return { ok: false, code: "not_found" };
    if (actor !== "owner") return { ok: false, code: "forbidden" };
    const [user] = await tx<UserRow[]>`
      SELECT id, email, name, created_at FROM users WHERE email = ${email}`;
    if (!user) return { ok: false, code: "not_found" };
    const [added] = await tx`
      INSERT INTO org_members (org_id, user_id, role) VALUES (${orgId}, ${user.id}, ${role})
      ON CONFLICT (org_id, user_id) DO NOTHING
      RETURNING role`;
    if (!added) return { ok: false, code: "already_member" };
    return { ok: true, member: { user: toUser(user), role } };
  });
}
