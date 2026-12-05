import { db } from "../../db/client.ts";
import { afterCursor, sortKey } from "../../db/pagination.ts";
import { buildPage, type Page, type PageRequest } from "../pagination.ts";

export type Role = "owner" | "staff";

/** An Organization as returned by the API. */
export type Org = { id: string; name: string; slug: string; created_at: string };

type OrgRow = { id: string; name: string; slug: string; created_at: Date };

function toOrg(row: OrgRow): Org {
  return { id: row.id, name: row.name, slug: row.slug, created_at: row.created_at.toISOString() };
}

export type CreateOrgResult = { ok: true; org: Org } | { ok: false; code: "slug_taken" };

/** Creates an Organization with its creator as the first Owner. */
export async function createOrg(
  creatorId: string,
  input: { name: string; slug: string },
): Promise<CreateOrgResult> {
  return db().begin(async (tx): Promise<CreateOrgResult> => {
    // The unique index decides concurrent creations with one slug.
    const [row] = await tx<OrgRow[]>`
      INSERT INTO orgs (name, slug) VALUES (${input.name}, ${input.slug})
      ON CONFLICT (slug) DO NOTHING
      RETURNING id, name, slug, created_at`;
    if (!row) return { ok: false, code: "slug_taken" };
    await tx`INSERT INTO org_members (org_id, user_id, role) VALUES (${row.id}, ${creatorId}, 'owner')`;
    return { ok: true, org: toOrg(row) };
  });
}

/** The caller's role in an Organization, or null if they aren't a Member (or it doesn't exist). */
export async function findRole(orgId: string, userId: string): Promise<Role | null> {
  const [row] = await db()<{ role: Role }[]>`
    SELECT role FROM org_members WHERE org_id = ${orgId} AND user_id = ${userId}`;
  return row?.role ?? null;
}

/** An Organization by id, or null. Callers check membership first. */
export async function getOrg(orgId: string): Promise<Org | null> {
  const [row] = await db()<
    OrgRow[]
  >`SELECT id, name, slug, created_at FROM orgs WHERE id = ${orgId}`;
  return row ? toOrg(row) : null;
}

export type OrgWithRole = Org & { role: Role };

/** A page of the Organizations a user belongs to, each with their role, oldest org first. */
export async function listOrgsForUser(
  userId: string,
  page: PageRequest,
  scope: string,
): Promise<Page<OrgWithRole>> {
  const sql = db();
  const rows = await sql<(OrgRow & { role: Role; sort_us: number })[]>`
    SELECT o.id, o.name, o.slug, o.created_at, m.role, ${sortKey(sql, "o.created_at")}
    FROM org_members m JOIN orgs o ON o.id = m.org_id
    WHERE m.user_id = ${userId} ${afterCursor(sql, page.after, "o")}
    ORDER BY o.created_at, o.id
    LIMIT ${page.limit + 1}`;
  const built = buildPage(rows, page.limit, scope);
  return {
    next_cursor: built.next_cursor,
    items: built.items.map((row) => ({ ...toOrg(row), role: row.role })),
  };
}
