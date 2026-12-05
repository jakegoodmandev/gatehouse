import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import { getPublishedEvent } from "../lib/events/events.ts";
import { readJson } from "../lib/http/body.ts";
import { ApiError, type ErrorCode } from "../lib/http/errors.ts";
import { type AuthEnv, requireAuth } from "../lib/http/require-auth.ts";
import { createOrder, type CreateOrderFailure } from "../lib/orders/create-order.ts";
import { chargeCard } from "../lib/orders/mock-card.ts";
import { orderAccess } from "../lib/orders/order-access.ts";
import { getOrderView, listBuyerOrders, listHolderTickets } from "../lib/orders/order-views.ts";
import { approvedCard, payOrder, type PayOrderFailure } from "../lib/orders/pay-order.ts";
import { parsePageQuery } from "../lib/pagination.ts";
import { idSchema, parseId } from "../lib/validation.ts";

/** Buyer-side order routes. Every route needs a token. */
export const orderRoutes = new Hono<AuthEnv>();

/** 1 to 255 printable ASCII characters. */
const IDEMPOTENCY_KEY = /^[\x20-\x7E]{1,255}$/;

const createOrderBody = z.object({
  items: z
    .array(
      z.object({
        ticket_type_id: idSchema.transform((id) => id.toLowerCase()),
        // Anything above max_per_order (at most 1000) is max_per_order_exceeded.
        quantity: z.number().int().min(1).max(1_000_000),
      }),
    )
    .min(1)
    .max(100),
});

const FAILURES: Record<CreateOrderFailure, [ErrorCode, string]> = {
  not_found: ["not_found", "Event not found."],
  validation_error: ["validation_error", "A ticket type doesn't belong to this event."],
  max_per_order_exceeded: [
    "max_per_order_exceeded",
    "A ticket type's quantity is over its max_per_order.",
  ],
  sales_closed: ["sales_closed", "Ticket sales are closed."],
  sold_out: ["sold_out", "Not enough tickets left."],
  idempotency_conflict: [
    "idempotency_conflict",
    "This Idempotency-Key was used with a different request.",
  ],
};

orderRoutes.post("/events/:eventId/orders", requireAuth, async (c) => {
  // 404 before 400: the event must be published before the key or body is read.
  const eventId = parseId(c.req.param("eventId"));
  const event = eventId ? await getPublishedEvent(eventId) : null;
  if (!event) throw new ApiError("not_found", "Event not found.");
  const key = c.req.header("idempotency-key");
  if (key === undefined || !IDEMPOTENCY_KEY.test(key)) {
    throw new ApiError(
      "validation_error",
      "Idempotency-Key header must be 1 to 255 printable ASCII characters.",
    );
  }
  const body = await readJson(c.req.raw, createOrderBody);
  const result = await createOrder({
    eventId: event.id,
    buyer: c.var.user,
    idempotencyKey: key,
    lines: body.items,
  });
  if (!result.ok) {
    const [code, message] = FAILURES[result.code];
    throw new ApiError(code, message);
  }
  // Only 201 responses are stored, so a replay is a 201 too.
  return c.json(result.body, 201);
});

/**
 * 404 unless the caller may see the `:orderId` Order; 403 if they may see it but it isn't
 * theirs (Members whose Event Scope covers it). Runs before the body is read: 404 → 403 → 400.
 */
async function ownOrderId(c: Context<AuthEnv>): Promise<string> {
  const orderId = parseId(c.req.param("orderId"));
  const access = orderId ? await orderAccess(c.var.user.id, orderId) : null;
  if (!orderId || !access) throw new ApiError("not_found", "Order not found.");
  if (access !== "buyer") throw new ApiError("forbidden", "Only the buyer can do this.");
  return orderId;
}

// Any `card_number` the processor doesn't know, a missing one included, is `invalid_card`.
const payOrderBody = z.object({ card_number: z.unknown().optional() });

const PAY_FAILURES: Record<PayOrderFailure, [ErrorCode, string]> = {
  not_found: ["not_found", "Order not found."],
  invalid_order_state: [
    "invalid_order_state",
    "Only a pending order that hasn't expired can be paid.",
  ],
  payment_declined: ["payment_declined", "The card was declined."],
};

orderRoutes.post("/orders/:orderId/pay", requireAuth, async (c) => {
  const orderId = await ownOrderId(c);
  const body = await readJson(c.req.raw, payOrderBody);
  const outcome = chargeCard(body.card_number);
  if (outcome === "invalid") throw new ApiError("invalid_card", "Card number is invalid.");
  const result = await payOrder({
    orderId,
    buyer: c.var.user,
    card: outcome === "approved" ? approvedCard(String(body.card_number)) : { outcome },
  });
  if (!result.ok) {
    const [code, message] = PAY_FAILURES[result.code];
    throw new ApiError(code, message);
  }
  return c.json(result.body, 200);
});

/** The buyer always sees their order; Members see it if their Event Scope covers it. */
orderRoutes.get("/orders/:orderId", requireAuth, async (c) => {
  const orderId = parseId(c.req.param("orderId"));
  const access = orderId ? await orderAccess(c.var.user.id, orderId) : null;
  const view = orderId && access ? await getOrderView(orderId) : null;
  if (!view) throw new ApiError("not_found", "Order not found.");
  return c.json(view, 200);
});

orderRoutes.get("/me/orders", requireAuth, async (c) => {
  const cursorScope = `me-orders:${c.var.user.id}`;
  const page = parsePageQuery(c.req.query(), cursorScope);
  return c.json(await listBuyerOrders(c.var.user.id, page, cursorScope));
});

/** Tickets whose Holder is the caller (by email), whoever bought them. */
orderRoutes.get("/me/tickets", requireAuth, async (c) => {
  const cursorScope = `me-tickets:${c.var.user.id}`;
  const page = parsePageQuery(c.req.query(), cursorScope);
  return c.json(await listHolderTickets(c.var.user.email, page, cursorScope));
});
