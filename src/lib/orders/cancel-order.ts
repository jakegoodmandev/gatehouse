import { db } from "../../db/client.ts";
import { type Order, ORDER_COLUMNS, type OrderItem, type OrderRow, toOrder } from "./orders.ts";

export type CancelOrderFailure = "not_found" | "invalid_order_state";

export type CancelOrderResult =
  { ok: true; order: Order } | { ok: false; code: CancelOrderFailure };

/**
 * The buyer cancels a pending Order in one transaction, releasing its Hold (a Release):
 *
 * 1. Locks the order's event for share, so an Event cancellation waits for this cancel (or
 *    it for the Event cancellation), then the order row, so concurrent cancels and payments
 *    of one order run one at a time.
 * 2. Then, in a separate statement, the conditional transition `pending → cancelled`
 *    (`WHERE status = 'pending' AND expires_at > clock_timestamp()`) is the guard. Postgres
 *    may evaluate a statement's predicate before waiting for a row lock, so the deadline is
 *    only read once the lock is held: a cancel queued behind another session can't land
 *    after the deadline. A paid, cancelled or expired order, or one past `expires_at` that
 *    still shows pending, is 409 `invalid_order_state`.
 * 3. Each item's units leave `held`, with ticket types locked in id order after the order,
 *    the same lock order as payment (see `expire_overdue_orders`).
 * 4. Each of those ticket types promotes from its Waitlist (`promote_from_waitlist`), so the
 *    released units go to the line before they go back on sale.
 */
export async function cancelOrder(orderId: string, buyerId: string): Promise<CancelOrderResult> {
  return db().begin(async (tx): Promise<CancelOrderResult> => {
    // The event before the order, in a statement of its own: see `cancelEvent`.
    const [event] = await tx`
      SELECT e.id FROM orders o JOIN events e ON e.id = o.event_id
      WHERE o.id = ${orderId} AND o.user_id = ${buyerId}
      FOR SHARE OF e`;
    if (!event) return { ok: false, code: "not_found" };
    await tx`SELECT 1 FROM orders WHERE id = ${orderId} FOR UPDATE`;

    const [orderRow] = await tx<OrderRow[]>`
      UPDATE orders SET status = 'cancelled', updated_at = now()
      WHERE id = ${orderId} AND status = 'pending' AND expires_at > clock_timestamp()
      RETURNING ${tx(ORDER_COLUMNS)}`;
    if (!orderRow) return { ok: false, code: "invalid_order_state" };

    const items = await tx<OrderItem[]>`
      SELECT ticket_type_id, quantity, unit_price_cents FROM order_items
      WHERE order_id = ${orderId} ORDER BY position`;
    const byType = items.toSorted((a, b) => (a.ticket_type_id < b.ticket_type_id ? -1 : 1));
    for (const item of byType) {
      const released = await tx`
        UPDATE ticket_types SET held = held - ${item.quantity}, updated_at = now()
        WHERE id = ${item.ticket_type_id} AND held >= ${item.quantity}
        RETURNING id`;
      if (released.length !== 1) throw new Error("held units missing for a pending order");
    }
    for (const item of byType) {
      await tx`SELECT promote_from_waitlist(${item.ticket_type_id})`;
    }

    return { ok: true, order: toOrder(orderRow, items) };
  });
}
