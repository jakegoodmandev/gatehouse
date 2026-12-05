import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import { getPublishedEvent } from "../lib/events/events.ts";
import { parseJsonBody, readJson } from "../lib/http/body.ts";
import { ApiError, type ErrorCode } from "../lib/http/errors.ts";
import { type AuthEnv, requireAuth } from "../lib/http/require-auth.ts";
import { cancelOrder } from "../lib/orders/cancel-order.ts";
import {
  createOrder,
  type CreateOrderFailure,
  findStoredOrder,
} from "../lib/orders/create-order.ts";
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

function failure(code: CreateOrderFailure): ApiError {
  const [errorCode, message] = FAILURES[code];
  return new ApiError(errorCode, message);
}

/** The stored response, sent verbatim so a replay is byte-identical to the original. */
const created = (json: string) =>
  new Response(json, { status: 201, headers: { "content-type": "application/json" } });

orderRoutes.post("/events/:eventId/orders", requireAuth, async (c) => {
  const eventId = parseId(c.req.param("eventId"));
  if (!eventId) throw new ApiError("not_found", "Event not found.");
  const key = c.req.header("idempotency-key");
  const validKey = key !== undefined && IDEMPOTENCY_KEY.test(key) ? key : null;
  const body = await parseJsonBody(c.req.raw, createOrderBody);

  // A used key answers first: the original response even if the event has since been
  // cancelled, or a conflict. Otherwise 404 → 400 as usual.
  if (validKey && body.ok) {
    const stored = await findStoredOrder(c.var.user.id, validKey, eventId, body.data.items);
    if (stored?.ok) return created(stored.json);
    if (stored) throw failure(stored.code);
  }
  const event = await getPublishedEvent(eventId);
  if (!event) throw failure("not_found");
  if (!validKey) {
    throw new ApiError(
      "validation_error",
      "Idempotency-Key header must be 1 to 255 printable ASCII characters.",
    );
  }
  if (!body.ok) throw body.error;

  const result = await createOrder({
    eventId: event.id,
    buyer: c.var.user,
    idempotencyKey: validKey,
    lines: body.data.items,
  });
  if (!result.ok) throw failure(result.code);
  return created(result.json);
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

// Any parseable body without a card the processor knows (no body, `[]`, a missing or
// non-string `card_number`) is `invalid_card`; only malformed JSON is `validation_error`.
const payOrderBody = z.unknown();

const cardNumberOf = (body: unknown): unknown =>
  typeof body === "object" && body !== null && "card_number" in body ? body.card_number : undefined;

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
  const cardNumber = cardNumberOf(body);
  const outcome = chargeCard(cardNumber);
  if (outcome === "invalid") throw new ApiError("invalid_card", "Card number is invalid.");
  const result = await payOrder({
    orderId,
    buyer: c.var.user,
    card: outcome === "approved" ? approvedCard(String(cardNumber)) : { outcome },
  });
  if (!result.ok) {
    const [code, message] = PAY_FAILURES[result.code];
    throw new ApiError(code, message);
  }
  return c.json(result.body, 200);
});

orderRoutes.post("/orders/:orderId/cancel", requireAuth, async (c) => {
  const orderId = await ownOrderId(c);
  const result = await cancelOrder(orderId, c.var.user.id);
  if (!result.ok) {
    if (result.code === "not_found") throw new ApiError("not_found", "Order not found.");
    throw new ApiError(
      "invalid_order_state",
      "Only a pending order that hasn't expired can be cancelled.",
    );
  }
  return c.json({ order: result.order }, 200);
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
