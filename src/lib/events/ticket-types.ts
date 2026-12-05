import type { TransactionSql } from "postgres";
import { db } from "../../db/client.ts";
import { coveredEventsCondition, lockEventScope } from "./scope.ts";

/** A Ticket Type as returned by the API. `remaining` is quantity − sold − held. */
export type TicketType = {
  id: string;
  event_id: string;
  name: string;
  price_cents: number;
  quantity: number;
  max_per_order: number;
  sales_start: string | null;
  sales_end: string | null;
  remaining: number;
  created_at: string;
};

type TicketTypeRow = {
  id: string;
  event_id: string;
  name: string;
  price_cents: number;
  quantity: number;
  max_per_order: number;
  sales_start: Date | null;
  sales_end: Date | null;
  sold: number;
  held: number;
  created_at: Date;
};

const TICKET_TYPE_COLUMNS = [
  "id",
  "event_id",
  "name",
  "price_cents",
  "quantity",
  "max_per_order",
  "sales_start",
  "sales_end",
  "sold",
  "held",
  "created_at",
] as const;

function toTicketType(row: TicketTypeRow): TicketType {
  return {
    id: row.id,
    event_id: row.event_id,
    name: row.name,
    price_cents: row.price_cents,
    quantity: row.quantity,
    max_per_order: row.max_per_order,
    sales_start: row.sales_start?.toISOString() ?? null,
    sales_end: row.sales_end?.toISOString() ?? null,
    remaining: row.quantity - row.sold - row.held,
    created_at: row.created_at.toISOString(),
  };
}

/** An Event's Ticket Types, oldest first, with overdue holds released (ADR 0001). */
export async function listTicketTypes(eventId: string): Promise<TicketType[]> {
  const sql = db();
  // Only when there is something to expire, so reads usually take no locks. The check
  // uses the partial index on pending orders.
  await sql`
    SELECT expire_overdue_orders(${eventId})
    WHERE EXISTS (
      SELECT 1 FROM orders
      WHERE event_id = ${eventId} AND status = 'pending' AND expires_at <= now())`;
  const rows = await sql<TicketTypeRow[]>`
    SELECT ${sql(TICKET_TYPE_COLUMNS)} FROM ticket_types
    WHERE event_id = ${eventId}
    ORDER BY created_at, id`;
  return rows.map(toTicketType);
}

/** An Event's Ticket Type, or null if it doesn't belong to that Event. */
export async function getTicketType(
  eventId: string,
  ticketTypeId: string,
): Promise<TicketType | null> {
  const sql = db();
  const [row] = await sql<TicketTypeRow[]>`
    SELECT ${sql(TICKET_TYPE_COLUMNS)} FROM ticket_types
    WHERE id = ${ticketTypeId} AND event_id = ${eventId}`;
  return row ? toTicketType(row) : null;
}

/**
 * Locks the org's Event against cancellation, publishing and moves (FOR SHARE, so ticket
 * type changes don't block each other) and returns its status, or null if it isn't in the
 * org or the actor doesn't Cover it. The actor's scope is held by `lockEventScope` first.
 */
async function lockEventStatus(
  tx: TransactionSql,
  orgId: string,
  actorId: string,
  eventId: string,
): Promise<string | null> {
  const scope = await lockEventScope(tx, orgId, actorId);
  const [row] = await tx<{ status: string }[]>`
    SELECT status FROM events
    WHERE id = ${eventId} AND org_id = ${orgId} ${coveredEventsCondition(tx, scope)}
    FOR SHARE`;
  return row?.status ?? null;
}

/**
 * True when a sales window, with either end unset, starts before it ends. This only checks
 * the stored bounds; the effective window (sales always close when the event starts) is
 * enforced when orders are created (`createOrder` in src/lib/orders/create-order.ts).
 */
function isSalesWindowValid(start: string | Date | null, end: string | Date | null): boolean {
  return start === null || end === null || new Date(start) < new Date(end);
}

export type CreateTicketTypeInput = {
  name: string;
  price_cents: number;
  quantity: number;
  max_per_order: number;
  sales_start: string | null;
  sales_end: string | null;
};

export type CreateTicketTypeResult =
  | { ok: true; ticketType: TicketType }
  | { ok: false; code: "not_found" | "validation_error" | "event_cancelled" };

/** Adds a Ticket Type to an Event that isn't cancelled. */
export async function createTicketType(
  orgId: string,
  actorId: string,
  eventId: string,
  input: CreateTicketTypeInput,
): Promise<CreateTicketTypeResult> {
  return db().begin(async (tx): Promise<CreateTicketTypeResult> => {
    const status = await lockEventStatus(tx, orgId, actorId, eventId);
    if (!status) return { ok: false, code: "not_found" };
    // 400 before 409: the input is checked before the event's state.
    if (!isSalesWindowValid(input.sales_start, input.sales_end)) {
      return { ok: false, code: "validation_error" };
    }
    if (status === "cancelled") return { ok: false, code: "event_cancelled" };
    const [row] = await tx<TicketTypeRow[]>`
      INSERT INTO ticket_types (event_id, name, price_cents, quantity, max_per_order,
        sales_start, sales_end)
      VALUES (${eventId}, ${input.name}, ${input.price_cents}, ${input.quantity},
        ${input.max_per_order}, ${input.sales_start}, ${input.sales_end})
      RETURNING ${tx(TICKET_TYPE_COLUMNS)}`;
    if (!row) throw new Error("ticket type insert returned no row");
    return { ok: true, ticketType: toTicketType(row) };
  });
}

/** Fields to change; a sales bound set to null is cleared. */
export type UpdateTicketTypeInput = Partial<CreateTicketTypeInput>;

export type UpdateTicketTypeResult =
  | { ok: true; ticketType: TicketType }
  | {
      ok: false;
      code: "not_found" | "validation_error" | "event_cancelled" | "quantity_below_sold";
    };

/**
 * Changes only the fields given. Overdue holds are released and the row is locked first,
 * and the new quantity is applied only if it still covers `sold + held` (the table's
 * CHECK backs this up).
 */
export async function updateTicketType(
  orgId: string,
  actorId: string,
  eventId: string,
  ticketTypeId: string,
  input: UpdateTicketTypeInput,
): Promise<UpdateTicketTypeResult> {
  return db().begin(async (tx): Promise<UpdateTicketTypeResult> => {
    const status = await lockEventStatus(tx, orgId, actorId, eventId);
    if (!status) return { ok: false, code: "not_found" };
    // Release overdue holds first (ADR 0001), so `held` is the real Hold in the check below.
    // It locks the event's ticket types in id order, this one included.
    await tx`SELECT expire_overdue_orders(${eventId})`;
    const [current] = await tx<TicketTypeRow[]>`
      SELECT ${tx(TICKET_TYPE_COLUMNS)} FROM ticket_types
      WHERE id = ${ticketTypeId} AND event_id = ${eventId}
      FOR UPDATE`;
    if (!current) return { ok: false, code: "not_found" };
    const salesStart = input.sales_start !== undefined ? input.sales_start : current.sales_start;
    const salesEnd = input.sales_end !== undefined ? input.sales_end : current.sales_end;
    if (!isSalesWindowValid(salesStart, salesEnd)) return { ok: false, code: "validation_error" };
    if (status === "cancelled") return { ok: false, code: "event_cancelled" };
    const quantity = input.quantity ?? current.quantity;
    const [row] = await tx<TicketTypeRow[]>`
      UPDATE ticket_types SET
        name = ${input.name ?? current.name},
        price_cents = ${input.price_cents ?? current.price_cents},
        quantity = ${quantity},
        max_per_order = ${input.max_per_order ?? current.max_per_order},
        sales_start = ${salesStart},
        sales_end = ${salesEnd},
        updated_at = now()
      WHERE id = ${ticketTypeId} AND sold + held <= ${quantity}
      RETURNING ${tx(TICKET_TYPE_COLUMNS)}`;
    if (!row) return { ok: false, code: "quantity_below_sold" };
    if (quantity <= current.quantity) return { ok: true, ticketType: toTicketType(row) };
    // Raising quantity is a Release: the new units go to the Waitlist first.
    await tx`SELECT promote_from_waitlist(${ticketTypeId})`;
    const [promoted] = await tx<TicketTypeRow[]>`
      SELECT ${tx(TICKET_TYPE_COLUMNS)} FROM ticket_types WHERE id = ${ticketTypeId}`;
    if (!promoted) throw new Error("ticket type disappeared under lock");
    return { ok: true, ticketType: toTicketType(promoted) };
  });
}
