import { db } from "../../db/client.ts";
import { cardLast4 } from "./mock-card.ts";
import {
  insertTickets,
  newTicketCode,
  ORDER_COLUMNS,
  type OrderItem,
  type OrderResponse,
  type OrderRow,
  toOrder,
} from "./orders.ts";

export type PayOrderInput = {
  orderId: string;
  /** The buyer, who is the caller; their current name becomes each Ticket's holder name. */
  buyer: { id: string; email: string; name: string };
  /** The card's processor outcome; only an approved card's last four digits reach here. */
  card: { outcome: "approved"; last4: string } | { outcome: "declined" };
};

export type PayOrderFailure = "not_found" | "invalid_order_state" | "payment_declined";

export type PayOrderResult =
  { ok: true; body: OrderResponse } | { ok: false; code: PayOrderFailure };

/** The card part of a PayOrderInput, from the raw approved card number. */
export const approvedCard = (cardNumber: string) =>
  ({ outcome: "approved", last4: cardLast4(cardNumber) }) as const;

/**
 * Pays a pending Order in one transaction:
 *
 * 1. Locks the order's event for share, so an Event cancellation waits for the payment (or
 *    the payment for it), then the order row, so concurrent payments of one order run one
 *    at a time.
 * 2. Then, in separate statements (Postgres may evaluate a statement's expressions before
 *    waiting for a row lock, so the deadline is only read once the lock is held): the order
 *    must be `pending`, not past `expires_at` by `clock_timestamp()`, and its event still
 *    published (409 `invalid_order_state`), checked before the card, so a declined card on
 *    a paid order is still 409.
 * 3. A declined card changes nothing (402), and the order stays pending.
 * 4. The conditional transition `pending → paid` (`WHERE status = 'pending' AND
 *    expires_at > clock_timestamp() AND` the event is published) is the guard, so a deadline
 *    passing since step 2 is still 409; then the held units of each Ticket Type move to
 *    `sold` (types locked in id order, after the order: see `expire_overdue_orders`), one
 *    Ticket is issued per unit at its item's locked-in price, and one `payment` ledger
 *    entry is written for the total, and `order.paid` is queued for the org's Webhooks.
 */
export async function payOrder(input: PayOrderInput): Promise<PayOrderResult> {
  return db().begin(async (tx): Promise<PayOrderResult> => {
    // The event before the order, in a statement of its own: see `cancelEvent`.
    const [event] = await tx`
      SELECT e.id FROM orders o JOIN events e ON e.id = o.event_id
      WHERE o.id = ${input.orderId} AND o.user_id = ${input.buyer.id}
      FOR SHARE OF e`;
    if (!event) return { ok: false, code: "not_found" };
    await tx`SELECT 1 FROM orders WHERE id = ${input.orderId} FOR UPDATE`;

    const [current] = await tx<{ status: string; overdue: boolean; event_status: string }[]>`
      SELECT o.status, o.expires_at <= clock_timestamp() AS overdue, e.status AS event_status
      FROM orders o JOIN events e ON e.id = o.event_id
      WHERE o.id = ${input.orderId}`;
    if (!current) throw new Error("locked order vanished");
    if (current.status !== "pending" || current.overdue || current.event_status !== "published") {
      return { ok: false, code: "invalid_order_state" };
    }
    if (input.card.outcome === "declined") return { ok: false, code: "payment_declined" };

    const [orderRow] = await tx<(OrderRow & { org_id: string })[]>`
      UPDATE orders o SET status = 'paid', card_last4 = ${input.card.last4}, updated_at = now()
      FROM events e
      WHERE o.id = ${input.orderId} AND e.id = o.event_id
        AND o.status = 'pending' AND o.expires_at > clock_timestamp() AND e.status = 'published'
      RETURNING ${tx(ORDER_COLUMNS.map((column) => `o.${column}`))}, e.org_id`;
    if (!orderRow) return { ok: false, code: "invalid_order_state" };

    const items = await tx<OrderItem[]>`
      SELECT ticket_type_id, quantity, unit_price_cents FROM order_items
      WHERE order_id = ${input.orderId} ORDER BY position`;
    for (const item of items.toSorted((a, b) => (a.ticket_type_id < b.ticket_type_id ? -1 : 1))) {
      const moved = await tx`
        UPDATE ticket_types
        SET held = held - ${item.quantity}, sold = sold + ${item.quantity}, updated_at = now()
        WHERE id = ${item.ticket_type_id} AND held >= ${item.quantity}
        RETURNING id`;
      if (moved.length !== 1) throw new Error("held units missing for a pending order");
    }

    const ticketRows = items.flatMap((item) =>
      Array.from({ length: item.quantity }, () => ({
        order_id: orderRow.id,
        event_id: orderRow.event_id,
        ticket_type_id: item.ticket_type_id,
        holder_email: input.buyer.email,
        holder_name: input.buyer.name,
        code: newTicketCode(),
        price_cents: item.unit_price_cents,
      })),
    );
    const tickets = await insertTickets(tx, ticketRows);
    await tx`
      INSERT INTO ledger_entries (org_id, order_id, type, amount_cents)
      VALUES (${orderRow.org_id}, ${orderRow.id}, 'payment', ${orderRow.total_cents})`;

    const order = toOrder(orderRow, items);
    // In this transaction, so the Delivery exists exactly when the payment does (ADR 0002).
    await tx`SELECT enqueue_webhook_deliveries(${orderRow.org_id}, ${orderRow.event_id},
      'order.paid', ${tx.json({ order })})`;
    return { ok: true, body: { order, tickets } };
  });
}
