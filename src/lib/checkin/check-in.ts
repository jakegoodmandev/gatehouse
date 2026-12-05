import { db } from "../../db/client.ts";
import { type Ticket, TICKET_COLUMNS, type TicketRow, toTicket } from "../orders/orders.ts";

export type CheckInInput = { orgId: string; eventId: string; code: string };

export type CheckInFailure = "not_found" | "already_checked_in" | "ticket_void";

export type CheckInResult = { ok: true; ticket: Ticket } | { ok: false; code: CheckInFailure };

/**
 * Checks in the Event's Ticket with this code, exactly once, in one transaction:
 *
 * 1. The conditional transition `valid → checked_in` (`WHERE status = 'valid'`) is the
 *    guard. Concurrent scans of one code queue on the row lock; the first commits, and the
 *    others re-check the condition, match nothing and fall through to step 2.
 * 2. With no match, the Ticket's current status picks the failure: a code that names no
 *    Ticket of this Event is `not_found`, otherwise `already_checked_in` or `ticket_void`.
 * 3. `ticket.checked_in` is queued for the org's Webhooks in the same transaction
 *    (ADR 0002), with the Ticket but not its code.
 */
export async function checkInTicket(input: CheckInInput): Promise<CheckInResult> {
  return db().begin(async (tx): Promise<CheckInResult> => {
    const [row] = await tx<TicketRow[]>`
      UPDATE tickets SET status = 'checked_in', checked_in_at = now(), updated_at = now()
      WHERE code = ${input.code} AND event_id = ${input.eventId} AND status = 'valid'
      RETURNING ${tx(TICKET_COLUMNS)}`;
    if (!row) {
      const [current] = await tx<{ status: Ticket["status"] }[]>`
        SELECT status FROM tickets WHERE code = ${input.code} AND event_id = ${input.eventId}`;
      if (!current) return { ok: false, code: "not_found" };
      return { ok: false, code: current.status === "void" ? "ticket_void" : "already_checked_in" };
    }
    const ticket = toTicket(row);
    const { code: _code, ...withoutCode } = ticket;
    await tx`SELECT enqueue_webhook_deliveries(${input.orgId}, ${input.eventId},
      'ticket.checked_in', ${tx.json({ ticket: withoutCode })})`;
    return { ok: true, ticket };
  });
}
