import type { TransactionSql } from "postgres";
import { randomBytes } from "node:crypto";

/** Order statuses, as the spec names them. */
export type OrderStatus =
  "pending" | "paid" | "cancelled" | "expired" | "partially_refunded" | "refunded";

/** An Order Item: a Ticket Type, a quantity and the unit price locked in at creation. */
export type OrderItem = { ticket_type_id: string; quantity: number; unit_price_cents: number };

/** An Order as returned by the API. */
export type Order = {
  id: string;
  user_id: string;
  event_id: string;
  status: OrderStatus;
  total_cents: number;
  expires_at: string;
  card_last4: string | null;
  items: OrderItem[];
  created_at: string;
};

export type TicketStatus = "valid" | "checked_in" | "void";

/** A Ticket as returned to an authorized caller (the code included; see DECISIONS.md). */
export type Ticket = {
  id: string;
  order_id: string | null;
  event_id: string;
  ticket_type_id: string;
  holder_email: string;
  holder_name: string;
  code: string;
  status: TicketStatus;
  checked_in_at: string | null;
  price_cents: number;
  created_at: string;
};

export type OrderRow = {
  id: string;
  user_id: string;
  event_id: string;
  status: OrderStatus;
  total_cents: number;
  expires_at: Date;
  card_last4: string | null;
  created_at: Date;
};

export const ORDER_COLUMNS = [
  "id",
  "user_id",
  "event_id",
  "status",
  "total_cents",
  "expires_at",
  "card_last4",
  "created_at",
] as const;

/**
 * A pending order past `expires_at` is `expired` (spec: "Paying or cancelling after
 * expires_at returns 409 … even if the order still shows pending"), whether or not
 * `expire_overdue_orders` has released it yet. Views show it as expired straight away.
 */
const effectiveStatus = (row: OrderRow): OrderStatus =>
  row.status === "pending" && row.expires_at.getTime() <= Date.now() ? "expired" : row.status;

export function toOrder(row: OrderRow, items: OrderItem[]): Order {
  return {
    id: row.id,
    user_id: row.user_id,
    event_id: row.event_id,
    status: effectiveStatus(row),
    total_cents: row.total_cents,
    expires_at: row.expires_at.toISOString(),
    card_last4: row.card_last4,
    items,
    created_at: row.created_at.toISOString(),
  };
}

export type TicketRow = Omit<Ticket, "checked_in_at" | "created_at"> & {
  checked_in_at: Date | null;
  created_at: Date;
};

export const TICKET_COLUMNS = [
  "id",
  "order_id",
  "event_id",
  "ticket_type_id",
  "holder_email",
  "holder_name",
  "code",
  "status",
  "checked_in_at",
  "price_cents",
  "created_at",
] as const;

export function toTicket(row: TicketRow): Ticket {
  return {
    ...row,
    checked_in_at: row.checked_in_at?.toISOString() ?? null,
    created_at: row.created_at.toISOString(),
  };
}

/** The `{order, tickets}` body of order creation, payment and `GET /orders/{id}`. */
export type OrderResponse = { order: Order; tickets: Ticket[] };

/** A ticket code: 144 random bits, base64url (24 characters). */
export const newTicketCode = () => randomBytes(18).toString("base64url");

/** A Ticket to insert: everything but the generated id, status and timestamps. */
export type NewTicket = Omit<Ticket, "id" | "status" | "checked_in_at" | "created_at">;

/** Postgres allows 65,535 parameters per statement; a ticket row takes 7. */
const TICKET_BATCH = 5000;

/**
 * Inserts Tickets in batches (an order can have 100,000 units) inside the caller's
 * transaction, and returns them in insertion order.
 */
export async function insertTickets(
  sql: TransactionSql,
  tickets: readonly NewTicket[],
): Promise<Ticket[]> {
  const inserted: Ticket[] = [];
  for (let start = 0; start < tickets.length; start += TICKET_BATCH) {
    const rows = await sql<TicketRow[]>`
      INSERT INTO tickets ${sql(tickets.slice(start, start + TICKET_BATCH))}
      RETURNING ${sql(TICKET_COLUMNS)}`;
    inserted.push(...rows.map(toTicket));
  }
  return inserted;
}
