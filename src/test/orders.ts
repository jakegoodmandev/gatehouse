import { randomUUID } from "node:crypto";
import { z } from "zod";
import { registeredUser } from "./auth.ts";
import { createdEventId, createdTicketTypeId, eventAction } from "./events.ts";
import { api } from "./http.ts";
import { orgWithOwner } from "./orgs.ts";

export type OrderLine = { ticket_type_id: string; quantity: number };

/** An order body with one line. */
export const oneLine = (ticketTypeId: string, quantity = 1) => ({
  items: [{ ticket_type_id: ticketTypeId, quantity }],
});

/** A fresh Idempotency-Key. */
export const newKey = () => `key-${randomUUID()}`;

/** POST /events/{eventId}/orders. Pass `key: null` to leave the header out. */
export const createOrder = (
  eventId: string,
  token: string | null,
  body: unknown,
  key: string | null = newKey(),
) =>
  api(`/api/events/${eventId}/orders`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(key !== null ? { "idempotency-key": key } : {}),
    },
    body: JSON.stringify(body),
  });

export const orderBody = z.object({
  order: z.object({
    id: z.string(),
    user_id: z.string(),
    event_id: z.string(),
    status: z.string(),
    total_cents: z.number(),
    expires_at: z.string(),
    card_last4: z.string().nullable(),
    items: z.array(
      z.object({ ticket_type_id: z.string(), quantity: z.number(), unit_price_cents: z.number() }),
    ),
    created_at: z.string(),
  }),
  tickets: z.array(
    z.object({
      id: z.string(),
      order_id: z.string().nullable(),
      event_id: z.string(),
      ticket_type_id: z.string(),
      holder_email: z.string(),
      holder_name: z.string(),
      code: z.string(),
      status: z.string(),
      checked_in_at: z.string().nullable(),
      price_cents: z.number(),
    }),
  ),
});

const publicEventBody = z.object({
  ticket_types: z.array(z.object({ id: z.string(), remaining: z.number() })),
});

/** A Ticket Type's `remaining`, read through the public event detail. */
export async function remainingOf(eventId: string, ticketTypeId: string): Promise<number> {
  const response = await api(`/api/events/${eventId}`);
  const ticketType = publicEventBody
    .parse(response.body)
    .ticket_types.find((t) => t.id === ticketTypeId);
  if (!ticketType) throw new Error("ticket type not listed");
  return ticketType.remaining;
}

/**
 * An org owner, a published event with the given ticket types (each merged over a valid
 * default), and a buyer who isn't a member.
 */
export async function onSale(...ticketTypes: object[]) {
  const { owner, orgId } = await orgWithOwner();
  const eventId = await createdEventId(orgId, owner.token);
  const ticketTypeIds: string[] = [];
  for (const overrides of ticketTypes.length > 0 ? ticketTypes : [{}]) {
    ticketTypeIds.push(await createdTicketTypeId(orgId, eventId, owner.token, overrides));
  }
  const published = await eventAction(orgId, eventId, "publish", owner.token);
  if (published.status !== 200) throw new Error(`publish failed: ${published.status}`);
  const buyer = await registeredUser("Buyer");
  const [ticketTypeId] = ticketTypeIds;
  if (!ticketTypeId) throw new Error("no ticket type");
  return { owner, orgId, eventId, ticketTypeId, ticketTypeIds, buyer };
}

/** The first two ticket type ids of a sale with at least two. */
export function pair(ids: readonly string[]): [string, string] {
  const [first, second] = ids;
  if (!first || !second) throw new Error("expected two ticket types");
  return [first, second];
}

export const GOOD_CARD = "4242424242424242";
export const DECLINED_CARD = "4000000000000002";

/** POST /orders/{orderId}/pay with the given body. */
export const payOrder = (orderId: string, token: string | null, body: unknown) =>
  api(`/api/orders/${orderId}/pay`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

/** Creates an order with the given body and returns its id. */
export async function createdOrderId(eventId: string, token: string, body: unknown) {
  const response = await createOrder(eventId, token, body);
  if (response.status !== 201) throw new Error(`create order failed: ${response.status}`);
  return orderBody.parse(response.body).order.id;
}

/** GET /orders/{orderId}. */
export const getOrder = (orderId: string, token: string | null) =>
  api(`/api/orders/${orderId}`, token ? { headers: { authorization: `Bearer ${token}` } } : {});

/** POST /orders/{orderId}/cancel. */
export const cancelOrder = (orderId: string, token: string | null) =>
  api(`/api/orders/${orderId}/cancel`, {
    method: "POST",
    ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}),
  });
