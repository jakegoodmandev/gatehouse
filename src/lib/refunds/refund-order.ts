import type { TransactionSql } from "postgres";
import { createHash } from "node:crypto";
import { db, type Sql } from "../../db/client.ts";
import {
  coveredEventsCondition,
  type EventScope,
  ledEventsCondition,
  lockEventScope,
} from "../events/scope.ts";
import {
  type Order,
  ORDER_COLUMNS,
  type OrderItem,
  type OrderRow,
  type OrderStatus,
  toOrder,
} from "../orders/orders.ts";
import { idSchema } from "../validation.ts";

/** The idempotency keyspace of this endpoint (keys are scoped per user and endpoint). */
const ENDPOINT = "refund_order";

/** A Refund as returned by the API. Its id is the id of its `refund` ledger entry. */
export type Refund = {
  id: string;
  order_id: string;
  amount_cents: number;
  ticket_ids: string[];
  created_at: string;
};

/** The `{refund, order}` body of a refund, also the `data` of `order.refunded`. */
export type RefundResponse = { refund: Refund; order: Order };

/** `not_found` unless the Event Scope covers the order's event, `forbidden` unless it Leads it. */
type RefundAccess = "ok" | "not_found" | "forbidden";

/**
 * Reads `RefundAccess` with `sql`. With `lock`, the order's event row is locked for share,
 * so a move of the event waits for the refund (lock order: tree, org_members, event).
 */
async function readRefundAccess(
  sql: Sql | TransactionSql,
  scope: EventScope,
  orgId: string,
  orderId: string,
  lock: boolean,
): Promise<RefundAccess> {
  const [row] = await sql<{ led: boolean }[]>`
    SELECT (TRUE ${ledEventsCondition(sql, scope, "e")}) AS led
    FROM orders o JOIN events e ON e.id = o.event_id
    WHERE o.id = ${orderId} AND e.org_id = ${orgId} ${coveredEventsCondition(sql, scope, "e")}
    ${lock ? sql`FOR SHARE OF e` : sql``}`;
  if (!row) return "not_found";
  return row.led ? "ok" : "forbidden";
}

/**
 * Whether the caller may refund the `orderId` Order of `orgId`, with the request's Event
 * Scope. Routes call it before the body or Idempotency-Key is read, for 404 → 403 → 400;
 * `refundOrder` checks again under a locked scope.
 */
export async function refundAccess(
  scope: EventScope,
  orgId: string,
  orderId: string,
): Promise<RefundAccess> {
  return readRefundAccess(db(), scope, orgId, orderId, false);
}

export type RefundOrderInput = {
  orgId: string;
  orderId: string;
  userId: string;
  idempotencyKey: string;
  /** The requested ticket ids as sent; repeats count once. */
  ticketIds: readonly string[];
};

export type RefundOrderFailure =
  | "not_found"
  | "forbidden"
  | "validation_error"
  | "invalid_order_state"
  | "already_refunded"
  | "ticket_checked_in"
  | "idempotency_conflict";

/** A refund or its replay: `json` is the stored `{refund, order}` body, byte-identical. */
export type RefundOrderResult =
  { ok: true; json: string } | { ok: false; code: RefundOrderFailure };

/** SHA-256 of the canonical request: the order plus the distinct ticket ids, sorted. */
function requestHash(orderId: string, ticketIds: readonly string[]): string {
  return createHash("sha256")
    .update(JSON.stringify({ order_id: orderId, ticket_ids: ticketIds }))
    .digest("hex");
}

type TicketRow = { id: string; ticket_type_id: string; status: string; price_cents: number };

/** A Ticket being refunded: its type and the price locked in when it was bought. */
export type RefundedTicket = { id: string; ticket_type_id: string; price_cents: number };

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The writes of one Refund, shared by refunds and Event cancellation. The caller holds the
 * order row and `tickets` (none void, all this order's) locked, and checks everything first.
 * The tickets become void, their units leave `sold` (ticket types in id order, after the
 * order, as in payment), the order becomes `refunded` once no ticket is left, else
 * `partially_refunded`, one `refund` ledger entry is written for the locked-in prices (0
 * included) and `order.refunded` is queued. It doesn't promote: the caller decides whether
 * the released types promote from their Waitlists, in `releasedTypeIds` (id order).
 */
export async function writeRefund(
  tx: TransactionSql,
  orderId: string,
  tickets: readonly RefundedTicket[],
  responseTicketIds: readonly string[],
): Promise<{ body: RefundResponse; releasedTypeIds: string[] }> {
  const voided = await tx`
    UPDATE tickets SET status = 'void', updated_at = now()
    WHERE order_id = ${orderId} AND id = ANY(${tickets.map((t) => t.id)}::uuid[])
      AND status <> 'void'
    RETURNING id`;
  // Unreachable while the tickets are locked; throwing rolls everything back.
  if (voided.length !== tickets.length) throw new Error("ticket void failed under lock");

  const units = new Map<string, number>();
  for (const t of tickets) units.set(t.ticket_type_id, (units.get(t.ticket_type_id) ?? 0) + 1);
  const released = [...units].toSorted(([a], [b]) => byId(a, b));
  for (const [ticketTypeId, count] of released) {
    const updated = await tx`
      UPDATE ticket_types SET sold = sold - ${count}, updated_at = now()
      WHERE id = ${ticketTypeId} AND sold >= ${count}
      RETURNING id`;
    if (updated.length !== 1) throw new Error("sold units missing for refunded tickets");
  }

  const [orderRow] = await tx<(OrderRow & { org_id: string })[]>`
    UPDATE orders o SET updated_at = now(),
      status = CASE WHEN EXISTS (
        SELECT 1 FROM tickets t WHERE t.order_id = o.id AND t.status <> 'void'
      ) THEN 'partially_refunded' ELSE 'refunded' END
    FROM events e
    WHERE o.id = ${orderId} AND e.id = o.event_id
    RETURNING ${tx(ORDER_COLUMNS.map((column) => `o.${column}`))}, e.org_id`;
  if (!orderRow) throw new Error("refunded order disappeared under lock");
  const items = await tx<OrderItem[]>`
    SELECT ticket_type_id, quantity, unit_price_cents FROM order_items
    WHERE order_id = ${orderId} ORDER BY position`;

  const amountCents = tickets.reduce((sum, t) => sum + t.price_cents, 0);
  const [entry] = await tx<{ id: string; created_at: Date }[]>`
    INSERT INTO ledger_entries (org_id, order_id, type, amount_cents)
    VALUES (${orderRow.org_id}, ${orderRow.id}, 'refund', ${amountCents})
    RETURNING id, created_at`;
  if (!entry) throw new Error("ledger insert returned no row");

  const body: RefundResponse = {
    refund: {
      id: entry.id,
      order_id: orderRow.id,
      amount_cents: amountCents,
      ticket_ids: [...responseTicketIds],
      created_at: entry.created_at.toISOString(),
    },
    order: toOrder(orderRow, items),
  };
  // In this transaction, so the Delivery exists exactly when the refund does (ADR 0002).
  await tx`SELECT enqueue_webhook_deliveries(${orderRow.org_id}, ${orderRow.event_id},
    'order.refunded', ${tx.json(body)})`;
  return { body, releasedTypeIds: released.map(([ticketTypeId]) => ticketTypeId) };
}

/**
 * Refunds tickets of an Order, all or nothing, in one transaction:
 *
 * 0. The caller's Event Scope is held by `lockEventScope` and the order's event locked for
 *    share, then they must cover the event (`not_found`) and Lead it (`forbidden`). So a
 *    Lead removed, an Owner demoted or an event moved meanwhile can't refund, nor replay
 *    a stored response, and those changes wait for a refund already past this point.
 * 1. A per-(user, endpoint, key) advisory lock serializes requests with the same key; a
 *    stored response for the same request is replayed, another request is a conflict.
 * 2. The order's event is locked for share, so an Event cancellation waits for the refund
 *    (or the refund for it). Then the order row is locked, so refunds of one order run one
 *    at a time. The list must be non-empty and every ticket this order's (400), checked
 *    first since 400 precedes 409. The tickets are locked in id order.
 * 3. Then the order must be `paid` or `partially_refunded` (409 `invalid_order_state`),
 *    and no ticket void (409 `already_refunded`) or checked in (409 `ticket_checked_in`).
 * 4. `writeRefund` voids the tickets, releases their units, updates the order, writes the
 *    `refund` ledger entry and queues `order.refunded`. Then each of those ticket types
 *    promotes from its Waitlist.
 * 5. The response is stored under the key in the same transaction; failures return before
 *    anything is written, so they never use up a key.
 */
export async function refundOrder(input: RefundOrderInput): Promise<RefundOrderResult> {
  // Distinct ids in request order for the response; sorted for the hash and the locks.
  const requested = [...new Set(input.ticketIds.map((id) => id.toLowerCase()))];
  const ticketIds = requested.toSorted(byId);
  const hash = requestHash(input.orderId, ticketIds);

  return db().begin(async (tx): Promise<RefundOrderResult> => {
    const scope = await lockEventScope(tx, input.orgId, input.userId);
    const access = await readRefundAccess(tx, scope, input.orgId, input.orderId, true);
    if (access !== "ok") return { ok: false, code: access };

    await tx`SELECT pg_advisory_xact_lock(hashtextextended(
      ${`${input.userId}:${ENDPOINT}:${input.idempotencyKey}`}, 0))`;
    const [stored] = await tx<{ request_hash: string; response: string }[]>`
      SELECT request_hash, response FROM idempotency_keys
      WHERE user_id = ${input.userId} AND endpoint = ${ENDPOINT} AND key = ${input.idempotencyKey}`;
    if (stored) {
      return stored.request_hash === hash
        ? { ok: true, json: stored.response }
        : { ok: false, code: "idempotency_conflict" };
    }

    // The event before the order, in a statement of its own: see `cancelEvent`.
    const [event] = await tx`
      SELECT e.id FROM orders o JOIN events e ON e.id = o.event_id
      WHERE o.id = ${input.orderId} AND e.org_id = ${input.orgId}
      FOR SHARE OF e`;
    if (!event) return { ok: false, code: "not_found" };
    const [current] = await tx<{ status: OrderStatus }[]>`
      SELECT status FROM orders WHERE id = ${input.orderId} FOR UPDATE`;
    if (!current) throw new Error("order vanished under its event lock");

    if (ticketIds.length === 0 || ticketIds.some((id) => !idSchema.safeParse(id).success)) {
      return { ok: false, code: "validation_error" };
    }
    const tickets = await tx<TicketRow[]>`
      SELECT id, ticket_type_id, status, price_cents FROM tickets
      WHERE order_id = ${input.orderId} AND id = ANY(${ticketIds}::uuid[])
      ORDER BY id FOR UPDATE`;
    if (tickets.length !== ticketIds.length) return { ok: false, code: "validation_error" };
    if (current.status !== "paid" && current.status !== "partially_refunded") {
      return { ok: false, code: "invalid_order_state" };
    }
    if (tickets.some((t) => t.status === "void")) return { ok: false, code: "already_refunded" };
    if (tickets.some((t) => t.status === "checked_in")) {
      return { ok: false, code: "ticket_checked_in" };
    }

    const { body, releasedTypeIds } = await writeRefund(tx, input.orderId, tickets, requested);
    // The released units go to each type's Waitlist before public sale (a Release).
    for (const ticketTypeId of releasedTypeIds) {
      await tx`SELECT promote_from_waitlist(${ticketTypeId})`;
    }
    const json = JSON.stringify(body);
    await tx`
      INSERT INTO idempotency_keys (user_id, endpoint, key, request_hash, status_code, response)
      VALUES (${input.userId}, ${ENDPOINT}, ${input.idempotencyKey}, ${hash}, 201, ${json})`;
    return { ok: true, json };
  });
}
