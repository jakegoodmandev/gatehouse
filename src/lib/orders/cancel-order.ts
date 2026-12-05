import { db } from "../../db/client.ts";
import { type Order, ORDER_COLUMNS, type OrderItem, type OrderRow, toOrder } from "./orders.ts";

export type CancelOrderFailure = "not_found" | "invalid_order_state";

export type CancelOrderResult =
  { ok: true; order: Order } | { ok: false; code: CancelOrderFailure };

/**
 * The buyer cancels a pending Order in one transaction, releasing its Hold (a Release):
 *
 * 1. The conditional transition `pending → cancelled` (`WHERE status = 'pending' AND
 *    expires_at > clock_timestamp()`) locks the order row and is the guard. The clock is
 *    read after any wait for the row lock, not at transaction start, so a cancel queued
 *    behind a payment can't land after the deadline: a paid, cancelled or
 *    expired order, or one past `expires_at` that still shows pending, is 409
 *    `invalid_order_state`. Concurrent cancels and payments of one order wait on the row
 *    lock; only the first wins.
 * 2. Each item's units leave `held`, with ticket types locked in id order after the order,
 *    the same lock order as payment (see `expire_overdue_orders`).
 */
export async function cancelOrder(orderId: string, buyerId: string): Promise<CancelOrderResult> {
  return db().begin(async (tx): Promise<CancelOrderResult> => {
    const [orderRow] = await tx<OrderRow[]>`
      UPDATE orders SET status = 'cancelled', updated_at = now()
      WHERE id = ${orderId} AND user_id = ${buyerId}
        AND status = 'pending' AND expires_at > clock_timestamp()
      RETURNING ${tx(ORDER_COLUMNS)}`;
    if (!orderRow) {
      const [exists] =
        await tx`SELECT 1 FROM orders WHERE id = ${orderId} AND user_id = ${buyerId}`;
      return { ok: false, code: exists ? "invalid_order_state" : "not_found" };
    }

    const items = await tx<OrderItem[]>`
      SELECT ticket_type_id, quantity, unit_price_cents FROM order_items
      WHERE order_id = ${orderId} ORDER BY position`;
    for (const item of items.toSorted((a, b) => (a.ticket_type_id < b.ticket_type_id ? -1 : 1))) {
      const released = await tx`
        UPDATE ticket_types SET held = held - ${item.quantity}, updated_at = now()
        WHERE id = ${item.ticket_type_id} AND held >= ${item.quantity}
        RETURNING id`;
      if (released.length !== 1) throw new Error("held units missing for a pending order");
    }

    return { ok: true, order: toOrder(orderRow, items) };
  });
}
