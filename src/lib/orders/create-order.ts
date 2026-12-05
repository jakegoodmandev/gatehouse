import type { TransactionSql } from "postgres";
import { createHash, randomBytes } from "node:crypto";
import { config } from "../../config.ts";
import { db, type Sql } from "../../db/client.ts";
import {
  type Order,
  ORDER_COLUMNS,
  type OrderItem,
  type OrderRow,
  type Ticket,
  TICKET_COLUMNS,
  type TicketRow,
  toOrder,
  toTicket,
} from "./orders.ts";

/** The idempotency keyspace of this endpoint (keys are scoped per user and endpoint). */
const ENDPOINT = "create_order";

export type OrderLine = { ticket_type_id: string; quantity: number };

export type CreateOrderInput = {
  eventId: string;
  buyer: { id: string; email: string; name: string };
  idempotencyKey: string;
  /** Request lines, ticket type ids lowercase. Lines for the same type may repeat. */
  lines: OrderLine[];
};

export type OrderResponse = { order: Order; tickets: Ticket[] };

export type CreateOrderFailure =
  | "not_found"
  | "validation_error"
  | "max_per_order_exceeded"
  | "sales_closed"
  | "sold_out"
  | "idempotency_conflict";

/**
 * A created or replayed order. `json` is the `{order, tickets}` response body, serialized
 * once at creation and stored as text, so every replay is byte-identical.
 */
export type CreateOrderResult =
  { ok: true; json: string } | { ok: false; code: CreateOrderFailure };

/** Request lines merged per Ticket Type, in order of first appearance. */
export function mergeLines(lines: readonly OrderLine[]): OrderLine[] {
  const merged = new Map<string, number>();
  for (const line of lines) {
    merged.set(line.ticket_type_id, (merged.get(line.ticket_type_id) ?? 0) + line.quantity);
  }
  return [...merged].map(([ticket_type_id, quantity]) => ({ ticket_type_id, quantity }));
}

/**
 * SHA-256 of the canonical request: the event plus the merged lines sorted by ticket type,
 * so line order and how lines are split don't make two bodies different.
 */
export function requestHash(eventId: string, merged: readonly OrderLine[]): string {
  const items = merged
    .map((line) => [line.ticket_type_id, line.quantity] as const)
    .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return createHash("sha256")
    .update(JSON.stringify({ event_id: eventId, items }))
    .digest("hex");
}

type StoredOrder = { ok: true; json: string } | { ok: false; code: "idempotency_conflict" } | null;

/** The stored response for a key: replayed for the same request, a conflict for another. */
async function lookupStoredOrder(
  sql: Sql | TransactionSql,
  userId: string,
  key: string,
  hash: string,
): Promise<StoredOrder> {
  const [stored] = await sql<{ request_hash: string; response: string }[]>`
    SELECT request_hash, response FROM idempotency_keys
    WHERE user_id = ${userId} AND endpoint = ${ENDPOINT} AND key = ${key}`;
  if (!stored) return null;
  return stored.request_hash === hash
    ? { ok: true, json: stored.response }
    : { ok: false, code: "idempotency_conflict" };
}

/**
 * The outcome of a request whose key is already used: its stored response, or a conflict.
 * Null if the key is unused. Routes call it before the event checks, so a replay still
 * works after the event is cancelled. (`createOrder` checks again under its lock.)
 */
export async function findStoredOrder(
  userId: string,
  idempotencyKey: string,
  eventId: string,
  lines: readonly OrderLine[],
): Promise<StoredOrder> {
  const hash = requestHash(eventId, mergeLines(lines));
  return lookupStoredOrder(db(), userId, idempotencyKey, hash);
}

/** A ticket code: 144 random bits, base64url (24 characters). */
const newTicketCode = () => randomBytes(18).toString("base64url");

type TicketTypeRow = {
  id: string;
  price_cents: number;
  max_per_order: number;
  sales_start: Date | null;
  sales_end: Date | null;
  quantity: number;
  sold: number;
  held: number;
};

/**
 * Creates an Order that holds its units, all or nothing, in one transaction (ADR 0001):
 *
 * 1. A per-(user, endpoint, key) advisory lock serializes requests with the same key; a
 *    stored response with the same request hash is replayed as is, another hash is a
 *    conflict.
 * 2. The event must be published (FOR SHARE, so it can't be cancelled meanwhile).
 * 3. `expire_overdue_orders` locks every ticket type of the event in id order and
 *    releases overdue holds, so the counters equal the real Holds when read below.
 * 4. Lines are checked (400s), then the sales window and stock (409s); the claims are
 *    conditional updates in id order. A $0 order goes straight to `sold` and gets tickets.
 * 5. The response is stored under the key in the same transaction, so failures (which
 *    return before anything is written) never use up a key.
 */
export async function createOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
  const merged = mergeLines(input.lines);
  const hash = requestHash(input.eventId, merged);
  const holdSeconds = config().ORDER_HOLD_SECONDS;

  return db().begin(async (tx): Promise<CreateOrderResult> => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(
      ${`${input.buyer.id}:${ENDPOINT}:${input.idempotencyKey}`}, 0))`;
    const stored = await lookupStoredOrder(tx, input.buyer.id, input.idempotencyKey, hash);
    if (stored) return stored;

    const [event] = await tx<{ status: string; started: boolean }[]>`
      SELECT status, starts_at <= now() AS started FROM events
      WHERE id = ${input.eventId} FOR SHARE`;
    if (event?.status !== "published") return { ok: false, code: "not_found" };

    await tx`SELECT expire_overdue_orders(${input.eventId})`;
    const ids = merged.map((line) => line.ticket_type_id);
    const rows = await tx<(TicketTypeRow & { on_sale: boolean })[]>`
      SELECT id, price_cents, max_per_order, sales_start, sales_end, quantity, sold, held,
        (sales_start IS NULL OR sales_start <= now())
          AND (sales_end IS NULL OR sales_end > now()) AS on_sale
      FROM ticket_types
      WHERE event_id = ${input.eventId} AND id = ANY(${ids}::uuid[])`;
    const byId = new Map(rows.map((row) => [row.id, row]));

    // 400s before 409s: every line must name this event's ticket type, within its limit.
    const lines: (OrderLine & { ticketType: TicketTypeRow & { on_sale: boolean } })[] = [];
    for (const line of merged) {
      const ticketType = byId.get(line.ticket_type_id);
      if (!ticketType) return { ok: false, code: "validation_error" };
      lines.push({ ...line, ticketType });
    }
    if (lines.some((line) => line.quantity > line.ticketType.max_per_order)) {
      return { ok: false, code: "max_per_order_exceeded" };
    }
    if (event.started || lines.some((line) => !line.ticketType.on_sale)) {
      return { ok: false, code: "sales_closed" };
    }
    // The ticket type rows are locked, so this check can't go stale before the claims.
    const short = lines.some(
      ({ quantity, ticketType: t }) => t.sold + t.held + quantity > t.quantity,
    );
    if (short) return { ok: false, code: "sold_out" };

    const totalCents = lines.reduce((sum, l) => sum + l.quantity * l.ticketType.price_cents, 0);
    const free = totalCents === 0;
    for (const line of lines.toSorted((a, b) => (a.ticket_type_id < b.ticket_type_id ? -1 : 1))) {
      const claimed = free
        ? await tx`
            UPDATE ticket_types SET sold = sold + ${line.quantity}, updated_at = now()
            WHERE id = ${line.ticket_type_id} AND sold + held + ${line.quantity} <= quantity
            RETURNING id`
        : await tx`
            UPDATE ticket_types SET held = held + ${line.quantity}, updated_at = now()
            WHERE id = ${line.ticket_type_id} AND sold + held + ${line.quantity} <= quantity
            RETURNING id`;
      // Unreachable while the rows are locked; throwing rolls back any earlier claims.
      if (claimed.length !== 1) throw new Error("inventory claim failed under lock");
    }

    const [orderRow] = await tx<OrderRow[]>`
      INSERT INTO orders (user_id, event_id, status, total_cents, expires_at)
      VALUES (${input.buyer.id}, ${input.eventId}, ${free ? "paid" : "pending"},
        ${totalCents}, now() + make_interval(secs => ${holdSeconds}))
      RETURNING ${tx(ORDER_COLUMNS)}`;
    if (!orderRow) throw new Error("order insert returned no row");

    const items: OrderItem[] = lines.map((line) => ({
      ticket_type_id: line.ticket_type_id,
      quantity: line.quantity,
      unit_price_cents: line.ticketType.price_cents,
    }));
    await tx`
      INSERT INTO order_items ${tx(
        items.map((item, position) => ({ order_id: orderRow.id, position, ...item })),
      )}`;

    let tickets: Ticket[] = [];
    if (free) {
      const ticketRows = items.flatMap((item) =>
        Array.from({ length: item.quantity }, () => ({
          order_id: orderRow.id,
          event_id: input.eventId,
          ticket_type_id: item.ticket_type_id,
          holder_email: input.buyer.email,
          holder_name: input.buyer.name,
          code: newTicketCode(),
          price_cents: item.unit_price_cents,
        })),
      );
      const inserted = await tx<TicketRow[]>`
        INSERT INTO tickets ${tx(ticketRows)} RETURNING ${tx(TICKET_COLUMNS)}`;
      tickets = inserted.map(toTicket);
    }

    const body: OrderResponse = { order: toOrder(orderRow, items), tickets };
    const json = JSON.stringify(body);
    await tx`
      INSERT INTO idempotency_keys (user_id, endpoint, key, request_hash, status_code, response)
      VALUES (${input.buyer.id}, ${ENDPOINT}, ${input.idempotencyKey}, ${hash}, 201, ${json})`;
    return { ok: true, json };
  });
}
