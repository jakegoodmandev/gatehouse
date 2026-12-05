import { db } from "../../db/client.ts";
import { afterCursor, sortKey } from "../../db/pagination.ts";
import { type Ticket, TICKET_COLUMNS, type TicketRow, toTicket } from "../orders/orders.ts";
import { buildPage, type Page, type PageRequest } from "../pagination.ts";

/** A LIKE pattern matching `text` as a literal substring: `\`, `%` and `_` are escaped. */
export function containsPattern(text: string): string {
  return `%${text.replaceAll(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/**
 * A page of an Event's Tickets in every status, oldest first, codes included. `search`, when
 * given, keeps Tickets whose holder name or email contains it, ignoring case.
 */
export async function listAttendees(
  eventId: string,
  search: string | null,
  page: PageRequest,
  cursorScope: string,
): Promise<Page<Ticket>> {
  const sql = db();
  const pattern = search ? containsPattern(search) : null;
  const rows = await sql<(TicketRow & { sort_us: number })[]>`
    SELECT ${sql(TICKET_COLUMNS)}, ${sortKey(sql)} FROM tickets
    WHERE event_id = ${eventId}
      ${pattern ? sql`AND (holder_name ILIKE ${pattern} OR holder_email ILIKE ${pattern})` : sql``}
      ${afterCursor(sql, page.after)}
    ORDER BY created_at, id
    LIMIT ${page.limit + 1}`;
  const built = buildPage(rows, page.limit, cursorScope);
  return { next_cursor: built.next_cursor, items: built.items.map(toTicket) };
}
