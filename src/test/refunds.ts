import { z } from "zod";
import { api } from "./http.ts";
import { createOrder, GOOD_CARD, newKey, onSale, orderBody, payOrder } from "./orders.ts";
import { authed } from "./orgs.ts";

/** POST /orgs/{orgId}/orders/{orderId}/refunds. Pass `key: null` to leave the header out. */
export const refund = (
  orgId: string,
  orderId: string,
  token: string | null,
  body: unknown,
  key: string | null = newKey(),
) =>
  api(`/api/orgs/${orgId}/orders/${orderId}/refunds`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(key !== null ? { "idempotency-key": key } : {}),
    },
    body: JSON.stringify(body),
  });

export const refundBody = z.object({
  refund: z.object({
    id: z.string(),
    order_id: z.string(),
    amount_cents: z.number(),
    ticket_ids: z.array(z.string()),
    created_at: z.string(),
  }),
  order: orderBody.shape.order,
});

/** GET /orgs/{orgId}/ledger with an optional query string. */
export const ledger = (orgId: string, token: string, query = "") =>
  api(`/api/orgs/${orgId}/ledger${query}`, authed(token));

export const ledgerBody = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      org_id: z.string(),
      order_id: z.string(),
      type: z.enum(["payment", "refund"]),
      amount_cents: z.number(),
      created_at: z.string(),
    }),
  ),
  next_cursor: z.string().nullable(),
  summary: z.object({
    gross_cents: z.number(),
    refunded_cents: z.number(),
    net_cents: z.number(),
  }),
});

/** Creates and pays an order with the given body; returns the paid `{order, tickets}`. */
export async function paidOrder(eventId: string, token: string, body: unknown) {
  const created = await createOrder(eventId, token, body);
  if (created.status !== 201) throw new Error(`create order failed: ${created.status}`);
  const { order } = orderBody.parse(created.body);
  if (order.status === "paid") return orderBody.parse(created.body);
  const paid = await payOrder(order.id, token, { card_number: GOOD_CARD });
  if (paid.status !== 200) throw new Error(`pay failed: ${paid.status}`);
  return orderBody.parse(paid.body);
}

/** A sale (see `onSale`) plus one paid order of `quantity` units of its first ticket type. */
export async function paidSale(ticketType: object = {}, quantity = 3) {
  const sale = await onSale({ price_cents: 1000, quantity: 10, ...ticketType });
  const paid = await paidOrder(sale.eventId, sale.buyer.token, {
    items: [{ ticket_type_id: sale.ticketTypeId, quantity }],
  });
  return { ...sale, order: paid.order, tickets: paid.tickets };
}

/** The ids of tickets, for a refund body. */
export const idsOf = (tickets: readonly { id: string }[]) => tickets.map((t) => t.id);
