import { db } from "../../db/client.ts";

export type JoinWaitlistFailure =
  "not_found" | "sales_closed" | "already_on_waitlist" | "not_sold_out";

export type JoinWaitlistResult =
  { ok: true; position: number } | { ok: false; code: JoinWaitlistFailure };

/**
 * The caller joins a sold-out Ticket Type's Waitlist at the back, in one transaction:
 *
 * 1. The event must be published (FOR SHARE, so it can't be cancelled meanwhile) and own
 *    the ticket type (404), and must not have started (409 `sales_closed`).
 * 2. `expire_overdue_orders` locks the event's ticket types in id order and releases
 *    overdue holds (which may promote people already waiting), so `remaining` is real.
 * 3. Under that lock: a second join is `already_on_waitlist`, units left are
 *    `not_sold_out`. The lock also orders `seq` by commit, so concurrent joiners get
 *    distinct positions, and Promotion never sees the line change under it.
 */
export async function joinWaitlist(
  eventId: string,
  ticketTypeId: string,
  userId: string,
): Promise<JoinWaitlistResult> {
  return db().begin(async (tx): Promise<JoinWaitlistResult> => {
    const [event] = await tx<{ status: string; started: boolean }[]>`
      SELECT status, starts_at <= now() AS started FROM events
      WHERE id = ${eventId} FOR SHARE`;
    if (event?.status !== "published") return { ok: false, code: "not_found" };
    const [owned] = await tx`
      SELECT 1 FROM ticket_types WHERE id = ${ticketTypeId} AND event_id = ${eventId}`;
    if (!owned) return { ok: false, code: "not_found" };
    if (event.started) return { ok: false, code: "sales_closed" };

    await tx`SELECT expire_overdue_orders(${eventId})`;
    const [ticketType] = await tx<{ remaining: number }[]>`
      SELECT quantity - sold - held AS remaining FROM ticket_types
      WHERE id = ${ticketTypeId} FOR UPDATE`;
    if (!ticketType) throw new Error("ticket type disappeared under lock");
    const [joined] = await tx`
      SELECT 1 FROM waitlist_entries
      WHERE ticket_type_id = ${ticketTypeId} AND user_id = ${userId}`;
    if (joined) return { ok: false, code: "already_on_waitlist" };
    if (ticketType.remaining > 0) return { ok: false, code: "not_sold_out" };

    const [entry] = await tx<{ position: number }[]>`
      WITH inserted AS (
        INSERT INTO waitlist_entries (ticket_type_id, user_id)
        VALUES (${ticketTypeId}, ${userId})
        RETURNING seq)
      SELECT (
        SELECT count(*) FROM waitlist_entries
        WHERE ticket_type_id = ${ticketTypeId} AND seq < inserted.seq
      )::integer + 1 AS position
      FROM inserted`;
    if (!entry) throw new Error("waitlist insert returned no row");
    return { ok: true, position: entry.position };
  });
}

/**
 * The caller leaves the line; false if they weren't on it (or the ticket type isn't the
 * event's). The ticket type row is locked first, as Promotion does, so a leave never
 * removes someone from under a Promotion in progress.
 */
export async function leaveWaitlist(
  eventId: string,
  ticketTypeId: string,
  userId: string,
): Promise<boolean> {
  return db().begin(async (tx) => {
    const [owned] = await tx`
      SELECT 1 FROM ticket_types WHERE id = ${ticketTypeId} AND event_id = ${eventId}
      FOR UPDATE`;
    if (!owned) return false;
    const deleted = await tx`
      DELETE FROM waitlist_entries
      WHERE ticket_type_id = ${ticketTypeId} AND user_id = ${userId}
      RETURNING id`;
    return deleted.length === 1;
  });
}

/**
 * The caller's 1-based place in line, or null if they aren't on it. Overdue holds of the
 * event are released first, as for ticket type reads (ADR 0001), so a Promotion they owe
 * has happened.
 */
export async function waitlistPosition(
  eventId: string,
  ticketTypeId: string,
  userId: string,
): Promise<number | null> {
  const sql = db();
  await sql`
    SELECT expire_overdue_orders(${eventId})
    WHERE EXISTS (
      SELECT 1 FROM orders
      WHERE event_id = ${eventId} AND status = 'pending' AND expires_at <= now())`;
  const [row] = await sql<{ position: number }[]>`
    SELECT (
      SELECT count(*) FROM waitlist_entries ahead
      WHERE ahead.ticket_type_id = mine.ticket_type_id AND ahead.seq <= mine.seq
    )::integer AS position
    FROM waitlist_entries mine JOIN ticket_types t ON t.id = mine.ticket_type_id
    WHERE mine.ticket_type_id = ${ticketTypeId} AND mine.user_id = ${userId}
      AND t.event_id = ${eventId}`;
  return row?.position ?? null;
}
