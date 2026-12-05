import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { ApiError } from "./http/errors.ts";

/**
 * Keyset pagination shared by every list endpoint. Items are ordered oldest first by
 * `(created_at, id)`. A cursor is the last item's key plus the list's scope (for example
 * `org-orders:<orgId>`), HMAC-signed so a list rejects cursors it didn't issue.
 *
 * Lib queries select `sort_us` (created_at in epoch microseconds, see `src/db/pagination.ts`),
 * filter with the parsed `after` key, fetch `limit + 1` rows and pass them to `buildPage`.
 */

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 100;

/** Position after which the next page starts: the last item's created_at and id. */
export type PageCursor = { us: number; id: string };
export type PageRequest = { limit: number; after: PageCursor | null };
export type Page<T> = { items: T[]; next_cursor: string | null };

let cursorKey: Buffer | undefined;

/** Sets the cursor signing key. Called once at boot with the key stored in the database. */
export function setCursorKey(key: Buffer): void {
  cursorKey = key;
}

function sign(payload: string): Buffer {
  if (!cursorKey) throw new Error("cursor key not set");
  return createHmac("sha256", cursorKey).update(payload).digest();
}

const cursorSchema = z.object({
  us: z.number().int().nonnegative(),
  id: z.string().min(1),
  scope: z.string(),
});

function encodeCursor(cursor: PageCursor, scope: string): string {
  const payload = Buffer.from(JSON.stringify({ ...cursor, scope })).toString("base64url");
  return `${payload}.${sign(payload).toString("base64url")}`;
}

function decodeCursor(raw: string, scope: string): PageCursor | null {
  const [payload, signature, ...rest] = raw.split(".");
  if (!payload || !signature || rest.length > 0) return null;
  const expected = sign(payload);
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const parsed = cursorSchema.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString()));
    if (!parsed.success || parsed.data.scope !== scope) return null;
    return { us: parsed.data.us, id: parsed.data.id };
  } catch {
    return null;
  }
}

/**
 * Reads `?limit=` and `?cursor=` for the list named by `scope`. Throws 400
 * `validation_error` on a bad value or a cursor from another list.
 */
export function parsePageQuery(
  query: { limit?: string; cursor?: string },
  scope: string,
): PageRequest {
  let limit = DEFAULT_LIMIT;
  if (query.limit !== undefined) {
    if (!/^-?\d+$/.test(query.limit)) {
      throw new ApiError("validation_error", "limit must be an integer.");
    }
    const parsed = Number(query.limit);
    if (parsed < 1) throw new ApiError("validation_error", "limit must be at least 1.");
    limit = Math.min(parsed, MAX_LIMIT);
  }
  let after: PageCursor | null = null;
  if (query.cursor !== undefined) {
    after = decodeCursor(query.cursor, scope);
    if (!after) throw new ApiError("validation_error", "cursor is invalid.");
  }
  return { limit, after };
}

/**
 * Turns `limit + 1` fetched rows into a page: keeps the first `limit`, drops `sort_us`
 * from each, and issues a cursor when more rows exist.
 */
export function buildPage<T extends { id: string; sort_us: number }>(
  rows: readonly T[],
  limit: number,
  scope: string,
): Page<Omit<T, "sort_us">> {
  const pageRows = rows.slice(0, limit);
  const last = pageRows.at(-1);
  const next_cursor =
    rows.length > limit && last ? encodeCursor({ us: last.sort_us, id: last.id }, scope) : null;
  const items = pageRows.map(({ sort_us: _sortKey, ...item }) => item);
  return { items, next_cursor };
}
