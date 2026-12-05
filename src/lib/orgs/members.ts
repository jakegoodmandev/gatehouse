import type { TransactionSql } from "postgres";
import type { Role } from "./orgs.ts";
import { db } from "../../db/client.ts";
import { sortKey } from "../../db/pagination.ts";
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
    WHERE m.org_id = ${orgId}
      ${page.after ? sql`AND (m.created_at, m.user_id) > (timestamptz 'epoch' + ${page.after.us} * interval '1 microsecond', ${page.after.id}::uuid)` : sql``}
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

export type AddMemberResult =
  { ok: true; member: Member } | { ok: false; code: "not_found" | "already_member" };

/** Adds the user with this (lowercase) email to the Organization. */
export async function addMember(
  orgId: string,
  email: string,
  role: Role,
): Promise<AddMemberResult> {
  const sql = db();
  const [user] = await sql<UserRow[]>`
    SELECT id, email, name, created_at FROM users WHERE email = ${email}`;
  if (!user) return { ok: false, code: "not_found" };
  // The primary key decides concurrent adds of one user.
  const [added] = await sql`
    INSERT INTO org_members (org_id, user_id, role) VALUES (${orgId}, ${user.id}, ${role})
    ON CONFLICT (org_id, user_id) DO NOTHING
    RETURNING role`;
  if (!added) return { ok: false, code: "already_member" };
  return { ok: true, member: { user: toUser(user), role } };
}

/**
 * Locks the Organization so changes that could drop its last Owner run one at a time,
 * then returns the target's current role (null if they aren't a Member). FOR NO KEY UPDATE
 * doesn't block rows elsewhere that reference the org.
 */
async function lockOrgAndFindRole(
  tx: TransactionSql,
  orgId: string,
  userId: string,
): Promise<Role | null> {
  await tx`SELECT 1 FROM orgs WHERE id = ${orgId} FOR NO KEY UPDATE`;
  const [row] = await tx<{ role: Role }[]>`
    SELECT role FROM org_members WHERE org_id = ${orgId} AND user_id = ${userId}`;
  return row?.role ?? null;
}

async function isLastOwner(tx: TransactionSql, orgId: string): Promise<boolean> {
  const [row] = await tx<{ owners: number }[]>`
    SELECT count(*)::int AS owners FROM org_members WHERE org_id = ${orgId} AND role = 'owner'`;
  return (row?.owners ?? 0) <= 1;
}

export type ChangeRoleResult =
  { ok: true; member: Member } | { ok: false; code: "not_found" | "last_owner" };

/** Changes a Member's role. Demoting the last Owner fails with `last_owner`. */
export async function changeMemberRole(
  orgId: string,
  userId: string,
  role: Role,
): Promise<ChangeRoleResult> {
  return db().begin(async (tx): Promise<ChangeRoleResult> => {
    const current = await lockOrgAndFindRole(tx, orgId, userId);
    if (!current) return { ok: false, code: "not_found" };
    if (current === "owner" && role !== "owner" && (await isLastOwner(tx, orgId))) {
      return { ok: false, code: "last_owner" };
    }
    const [row] = await tx<MemberRow[]>`
      WITH updated AS (
        UPDATE org_members SET role = ${role}
        WHERE org_id = ${orgId} AND user_id = ${userId}
        RETURNING user_id, role
      )
      SELECT u.id, u.email, u.name, u.created_at, updated.role
      FROM updated JOIN users u ON u.id = updated.user_id`;
    if (!row) throw new Error("locked member row disappeared");
    return { ok: true, member: toMember(row) };
  });
}

export type RemoveMemberResult = { ok: true } | { ok: false; code: "not_found" | "last_owner" };

/** Removes a Member. Removing the last Owner fails with `last_owner`. */
export async function removeMember(orgId: string, userId: string): Promise<RemoveMemberResult> {
  return db().begin(async (tx): Promise<RemoveMemberResult> => {
    const current = await lockOrgAndFindRole(tx, orgId, userId);
    if (!current) return { ok: false, code: "not_found" };
    if (current === "owner" && (await isLastOwner(tx, orgId))) {
      return { ok: false, code: "last_owner" };
    }
    await tx`DELETE FROM org_members WHERE org_id = ${orgId} AND user_id = ${userId}`;
    return { ok: true };
  });
}
