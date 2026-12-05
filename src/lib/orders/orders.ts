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

export function toOrder(row: OrderRow, items: OrderItem[]): Order {
  return {
    id: row.id,
    user_id: row.user_id,
    event_id: row.event_id,
    status: row.status,
    total_cents: row.total_cents,
    expires_at: row.expires_at.toISOString(),
    card_last4: row.card_last4,
    items,
    created_at: row.created_at.toISOString(),
  };
}

export type TicketRow = Omit<Ticket, "created_at"> & { created_at: Date };

export const TICKET_COLUMNS = [
  "id",
  "order_id",
  "event_id",
  "ticket_type_id",
  "holder_email",
  "holder_name",
  "code",
  "status",
  "price_cents",
  "created_at",
] as const;

export function toTicket(row: TicketRow): Ticket {
  return { ...row, created_at: row.created_at.toISOString() };
}

/** The `{order, tickets}` body of order creation, payment and `GET /orders/{id}`. */
export type OrderResponse = { order: Order; tickets: Ticket[] };

/** A ticket code: 144 random bits, base64url (24 characters). */
export const newTicketCode = () => randomBytes(18).toString("base64url");
