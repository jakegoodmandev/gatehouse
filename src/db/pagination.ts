import type { PendingQuery, Row } from "postgres";
import type { PageCursor } from "../lib/pagination.ts";
import type { Sql } from "./client.ts";

/**
 * SQL pieces for keyset pagination (see `src/lib/pagination.ts`). A list query looks like:
 *
 *   SELECT o.id, o.created_at, ${sortKey(sql, "o.created_at")}
 *   FROM orders o
 *   WHERE o.org_id = ${orgId} ${afterCursor(sql, page.after, "o")}
 *   ORDER BY o.created_at, o.id
 *   LIMIT ${page.limit + 1}
 *
 * Back each listed table with an index on `(…filters, created_at, id)`.
 */

/** Selects created_at as exact epoch microseconds, aliased `sort_us`. */
export function sortKey(sql: Sql, createdAtColumn = "created_at"): PendingQuery<Row[]> {
  return sql`(extract(epoch FROM ${sql(createdAtColumn)}) * 1000000)::bigint AS sort_us`;
}

/** `AND (created_at, id) > cursor`, or nothing on the first page. */
export function afterCursor(
  sql: Sql,
  after: PageCursor | null,
  tableAlias?: string,
  idColumn = "id",
): PendingQuery<Row[]> {
  if (!after) return sql``;
  const column = (name: string) => sql(tableAlias ? `${tableAlias}.${name}` : name);
  return sql`AND (${column("created_at")}, ${column(idColumn)}) >
    (timestamptz 'epoch' + ${after.us} * interval '1 microsecond', ${after.id}::uuid)`;
}
