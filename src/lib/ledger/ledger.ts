import { db } from "../../db/client.ts";
import { afterCursor, sortKey } from "../../db/pagination.ts";
import { type EventScope, leadsAnywhere, ledEventsCondition } from "../events/scope.ts";
import { buildPage, type Page, type PageRequest } from "../pagination.ts";

export type LedgerEntry = {
  id: string;
  org_id: string;
  order_id: string;
  type: "payment" | "refund";
  amount_cents: number;
  created_at: string;
};

export type LedgerSummary = { gross_cents: number; refunded_cents: number; net_cents: number };

export type LedgerPage = Page<LedgerEntry> & { summary: LedgerSummary };

type EntryRow = Omit<LedgerEntry, "created_at"> & { created_at: Date; sort_us: number };

/**
 * Whether the caller may read the ledger at all: only if they Lead somewhere (an Owner
 * Leads everything). The one ledger permission check; which entries they read is
 * `readLedger`'s scope filter.
 */
export const mayReadLedger = (scope: EventScope): boolean => leadsAnywhere(scope);

/**
 * A page of an Organization's ledger, oldest first, plus a `summary` of every entry the
 * scope may read, whatever the page: the entries of the events the caller Leads (every
 * event for an Owner). Call `mayReadLedger` first.
 */
export async function readLedger(
  scope: EventScope,
  orgId: string,
  page: PageRequest,
  cursorScope: string,
): Promise<LedgerPage> {
  const sql = db();
  // Leading everything needs no join to the events, so the org index serves the page.
  const inScope = () =>
    scope.led === "all"
      ? sql`FROM ledger_entries l WHERE l.org_id = ${orgId}`
      : sql`
          FROM ledger_entries l
          JOIN orders o ON o.id = l.order_id
          JOIN events e ON e.id = o.event_id
          WHERE l.org_id = ${orgId} ${ledEventsCondition(sql, scope, "e")}`;

  // One statement, so the summary and the page read the same snapshot.
  const rows = await sql<(EntryRow & { gross: number; refunded: number })[]>`
    WITH totals AS (
      SELECT coalesce(sum(l.amount_cents) FILTER (WHERE l.type = 'payment'), 0)::bigint AS gross,
        coalesce(sum(l.amount_cents) FILTER (WHERE l.type = 'refund'), 0)::bigint AS refunded
      ${inScope()}
    ), entries AS (
      SELECT l.id, l.org_id, l.order_id, l.type, l.amount_cents, l.created_at,
        ${sortKey(sql, "l.created_at")}
      ${inScope()} ${afterCursor(sql, page.after, "l")}
      ORDER BY l.created_at, l.id
      LIMIT ${page.limit + 1}
    )
    SELECT entries.*, totals.gross, totals.refunded
    FROM totals LEFT JOIN entries ON TRUE
    ORDER BY entries.created_at, entries.id`;
  const [first] = rows;
  const gross = first?.gross ?? 0;
  const refunded = first?.refunded ?? 0;
  const entries = rows.filter((row) => row.id !== null);
  const built = buildPage(entries, page.limit, cursorScope);
  return {
    items: built.items.map(({ gross: _g, refunded: _r, ...entry }) => ({
      ...entry,
      created_at: entry.created_at.toISOString(),
    })),
    next_cursor: built.next_cursor,
    summary: { gross_cents: gross, refunded_cents: refunded, net_cents: gross - refunded },
  };
}
