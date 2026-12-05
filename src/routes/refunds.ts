import { Hono } from "hono";
import { z } from "zod";
import type { MemberEnv } from "../lib/http/require-member.ts";
import { readJson } from "../lib/http/body.ts";
import { ApiError, type ErrorCode } from "../lib/http/errors.ts";
import { mayReadLedger, readLedger } from "../lib/ledger/ledger.ts";
import { parsePageQuery } from "../lib/pagination.ts";
import { refundAccess, refundOrder, type RefundOrderFailure } from "../lib/refunds/refund-order.ts";
import { parseId } from "../lib/validation.ts";

/**
 * Refund and ledger routes, under `/orgs/:orgId`. Owners and Leads only: a Lead refunds
 * orders of events they Lead and reads only those events' ledger entries. Auth and the
 * Member check are mounted in src/app.ts.
 */
export const refundRoutes = new Hono<MemberEnv>();

/** 1 to 255 printable ASCII characters, as for orders. */
const IDEMPOTENCY_KEY = /^[\x20-\x7E]{1,255}$/;

// Ids are checked against the order in the lib. No count cap: the body size cap bounds it.
const refundBody = z.object({ ticket_ids: z.array(z.string().max(64)) });

const FAILURES: Record<RefundOrderFailure, [ErrorCode, string]> = {
  not_found: ["not_found", "Order not found."],
  forbidden: ["forbidden", "Only owners and leads of the order's event can refund."],
  validation_error: ["validation_error", "Every ticket must be a ticket of this order."],
  invalid_order_state: [
    "invalid_order_state",
    "Only a paid or partially refunded order can be refunded.",
  ],
  already_refunded: ["already_refunded", "A ticket is already refunded."],
  ticket_checked_in: ["ticket_checked_in", "A ticket is already checked in."],
  idempotency_conflict: [
    "idempotency_conflict",
    "This Idempotency-Key was used with a different request.",
  ],
};

refundRoutes.post("/orgs/:orgId/orders/:orderId/refunds", async (c) => {
  const orderId = parseId(c.req.param("orderId"));
  const access = orderId ? await refundAccess(c.var.eventScope, c.var.orgId, orderId) : null;
  if (!orderId || !access || access === "not_found") {
    throw new ApiError("not_found", "Order not found.");
  }
  if (access === "forbidden") throw new ApiError(...FAILURES.forbidden);
  const key = c.req.header("idempotency-key");
  if (key === undefined || !IDEMPOTENCY_KEY.test(key)) {
    throw new ApiError(
      "validation_error",
      "Idempotency-Key must be 1 to 255 printable ASCII characters.",
    );
  }
  const body = await readJson(c.req.raw, refundBody);

  const result = await refundOrder({
    orgId: c.var.orgId,
    orderId,
    userId: c.var.user.id,
    idempotencyKey: key,
    ticketIds: body.ticket_ids,
  });
  if (!result.ok) {
    const [code, message] = FAILURES[result.code];
    throw new ApiError(code, message);
  }
  return new Response(result.json, {
    status: 201,
    headers: { "content-type": "application/json" },
  });
});

refundRoutes.get("/orgs/:orgId/ledger", async (c) => {
  const cursorScope = `org-ledger:${c.var.orgId}`;
  // Permission first, so a forbidden caller gets 403 whatever the query.
  if (!mayReadLedger(c.var.eventScope)) {
    throw new ApiError("forbidden", "Only owners and leads can view the ledger.");
  }
  const page = parsePageQuery(c.req.query(), cursorScope);
  return c.json(await readLedger(c.var.eventScope, c.var.orgId, page, cursorScope));
});
