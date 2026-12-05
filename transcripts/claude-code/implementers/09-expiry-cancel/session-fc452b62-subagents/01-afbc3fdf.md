# Claude Code subagent · 09-expiry-cancel · Review target: `origin/07-payment...HEAD` `high effort → 4 inline angl

**Tool call: `Bash`**

```sh
git diff origin/07-payment...HEAD
```

<details><summary>Tool result</summary>

```
diff --git a/DECISIONS.md b/DECISIONS.md
index dda0e72..8e5d4c2 100644
--- a/DECISIONS.md
+++ b/DECISIONS.md
@@ -47,6 +47,8 @@ Judgment calls where the spec is silent. Vocabulary follows `GLOSSARY.md`.
 - **Paying locks the order row first, then its ticket types in id order**, moving each item's units from `held` to `sold`. Concurrent payments of one order wait on the row lock; all but the first get 409.
 - **Ledger entries are append-only in the database.** A trigger rejects every `UPDATE` and `DELETE` on `ledger_entries`, and they reference orders without `ON DELETE CASCADE`.
 - **Order views show an overdue pending order as `expired` at once**, before the sweeper or the next claim marks it in the database. That matches pay and cancel, which already treat it as expired.
+- **A sweeper expires overdue orders every second**, one Event per transaction through `expire_overdue_orders`, so Holds come back (and, later, the Waitlist moves) even when nobody reads or buys. A sweep that runs long is skipped, not overlapped.
+- **Cancel checks run 401 → 404 → 403 → 409 (`invalid_order_state`)** and return `200 {order}`, without tickets (a pending order has none). Cancelling locks the order row before its ticket types, the same lock order as payment, so a cancel racing a payment or another cancel settles one way. A free order is `paid` at creation, so cancelling it is 409.
 - **Tickets are inserted in batches of 5,000** in the order's transaction, so the largest order the limits allow (100 lines × 1000 units) stays under Postgres's 65,535-parameter limit.
 - **`/me/tickets` lists tickets in every status** (`valid`, `checked_in`, `void`) for every org, matched on the caller's lowercase email. `/me/orders` lists the caller's orders in every status. Org order lists include pending and expired orders too.
 
diff --git a/src/index.ts b/src/index.ts
index f908c66..4263bf2 100644
--- a/src/index.ts
+++ b/src/index.ts
@@ -6,6 +6,7 @@ import { db } from "./db/client.ts";
 import { applySchema, waitForDatabase } from "./db/migrate.ts";
 import { purgeStaleAuthRows } from "./lib/auth/login.ts";
 import { warmDummyHash } from "./lib/auth/passwords.ts";
+import { sweepOverdueOrders } from "./lib/orders/expire-orders.ts";
 import { setCursorKey } from "./lib/pagination.ts";
 
 const env = config();
@@ -22,12 +23,28 @@ const purgeTimer = setInterval(() => {
   });
 }, 60_000);
 
+// Expires overdue orders every second; a slow sweep is never overlapped by the next one.
+let sweeping = false;
+const sweepTimer = setInterval(() => {
+  if (sweeping) return;
+  sweeping = true;
+  sweepOverdueOrders()
+    .catch((error: unknown) => {
+      const name = error instanceof Error ? error.name : typeof error;
+      console.error(JSON.stringify({ level: "error", msg: "order_sweep_failed", error: name }));
+    })
+    .finally(() => {
+      sweeping = false;
+    });
+}, 1_000);
+
 const app = createApp();
 const server = Bun.serve({ port: env.PORT, fetch: app.fetch });
 console
… [14696 more characters truncated]
```

</details>

**Tool call: `Bash`**

```sh
sed -n 1,140p src/routes/orders.ts; ls db/schema db/schema/functions; grep -rn "expire_overdue_orders" --include=*.sql --include=*.ts . | grep -v node_modules
```

<details><summary>Tool result</summary>

```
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
    const stored = await findSto
… [2715 more characters truncated]
```

</details>

**Tool call: `Bash`**

```sh
cat db/schema/functions/orders.sql; cat db/schema/06-orders.sql; cat src/lib/orders/pay-order.ts | head -120; grep -n "ORDER_COLUMNS\|export function toOrder\|export type Order" -A12 src/lib/orders/orders.ts | head -80
```

<details><summary>Tool result</summary>

```
-- Expires an Event's overdue pending orders and releases their Holds (ADR 0001).
--
-- Lock order: every path that changes several ticket types locks them in ascending id
-- order. This function locks ALL of the event's ticket types that way first, because an
-- overdue order can hold types the caller isn't claiming. Callers that go on to claim
-- (order creation) therefore already hold every row they will update, so nothing can
-- deadlock. Orders are taken with SKIP LOCKED: one being paid or cancelled right now is
-- left to that transaction (paying an overdue order fails anyway, and the next call
-- expires it). Waiting instead could deadlock with a payment, which locks the order
-- before its ticket types.
CREATE OR REPLACE FUNCTION expire_overdue_orders(p_event_id uuid) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  expired_count integer;
BEGIN
  PERFORM 1 FROM ticket_types WHERE event_id = p_event_id ORDER BY id FOR UPDATE;

  WITH expired AS (
    UPDATE orders SET status = 'expired', updated_at = now()
    WHERE id IN (
      SELECT id FROM orders
      WHERE event_id = p_event_id AND status = 'pending' AND expires_at <= now()
      FOR UPDATE SKIP LOCKED)
    AND status = 'pending'
    RETURNING id
  ), released AS (
    SELECT i.ticket_type_id, sum(i.quantity)::integer AS units
    FROM order_items i JOIN expired e ON e.id = i.order_id
    GROUP BY i.ticket_type_id
  ), counted AS (
    UPDATE ticket_types t SET held = t.held - r.units, updated_at = now()
    FROM released r WHERE t.id = r.ticket_type_id
    RETURNING t.id
  )
  SELECT count(*) INTO expired_count FROM expired;

  RETURN expired_count;
END;
$$;
-- Orders. A pending order's Order Items are its Hold, counted in ticket_types.held until
-- it is paid, cancelled or expired (ADR 0001). total_cents is bigint: price × quantity
-- across several items can pass 2^31.
CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN
    ('pending', 'paid', 'cancelled', 'expired', 'partially_refunded', 'refunded')),
  total_cents bigint NOT NULL CHECK (total_cents >= 0),
  expires_at timestamptz NOT NULL,
  card_last4 text CHECK (card_last4 ~ '^[0-9]{4}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- The buyer's order list pages.
CREATE INDEX IF NOT EXISTS orders_user_page_idx ON orders (user_id, created_at, id);
-- The org's order list pages, by event.
CREATE INDEX IF NOT EXISTS orders_event_page_idx ON orders (event_id, created_at, id);
-- Finding overdue holds to expire.
CREATE INDEX IF NOT EXISTS orders_pending_expiry_idx ON orders (event_id, expires_at)
  WHERE status = 'pending';

-- Order Items: one per Ticket Type in an order (request lines for the same type are
-- merged), with the unit price locked in at creation. `position
… [6950 more characters truncated]
```

</details>

**Tool call: `Bash`**

```sh
cat src/index.ts; sed -n 60,70p src/lib/orders/orders.ts; cat src/lib/orders/order-access.ts; grep -n "cancel" SPEC.md | head -30
```

<details><summary>Tool result</summary>

```
import { join } from "node:path";
import { createApp } from "./app.ts";
import { config } from "./config.ts";
import { loadAppSecret } from "./db/app-secrets.ts";
import { db } from "./db/client.ts";
import { applySchema, waitForDatabase } from "./db/migrate.ts";
import { purgeStaleAuthRows } from "./lib/auth/login.ts";
import { warmDummyHash } from "./lib/auth/passwords.ts";
import { sweepOverdueOrders } from "./lib/orders/expire-orders.ts";
import { setCursorKey } from "./lib/pagination.ts";

const env = config();
const sql = db();
await waitForDatabase(sql);
await applySchema(sql, join(import.meta.dir, "..", "db", "schema"));
setCursorKey(await loadAppSecret(sql, "pagination_cursor_key"));
await warmDummyHash();

const purgeTimer = setInterval(() => {
  purgeStaleAuthRows().catch((error: unknown) => {
    const name = error instanceof Error ? error.name : typeof error;
    console.error(JSON.stringify({ level: "error", msg: "auth_purge_failed", error: name }));
  });
}, 60_000);

// Expires overdue orders every second; a slow sweep is never overlapped by the next one.
let sweeping = false;
const sweepTimer = setInterval(() => {
  if (sweeping) return;
  sweeping = true;
  sweepOverdueOrders()
    .catch((error: unknown) => {
      const name = error instanceof Error ? error.name : typeof error;
      console.error(JSON.stringify({ level: "error", msg: "order_sweep_failed", error: name }));
    })
    .finally(() => {
      sweeping = false;
    });
}, 1_000);

const app = createApp();
const server = Bun.serve({ port: env.PORT, fetch: app.fetch });
console.log(JSON.stringify({ level: "info", msg: "listening", port: server.port }));

async function shutdown(): Promise<void> {
  clearInterval(purgeTimer);
  clearInterval(sweepTimer);
  await server.stop();
  await sql.end({ timeout: 5 });
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
] as const;

/**
 * A pending order past `expires_at` is `expired` (spec: "Paying or cancelling after
 * expires_at returns 409 … even if the order still shows pending"), whether or not
 * `expire_overdue_orders` has released it yet. Views show it as expired straight away.
 */
const effectiveStatus = (row: OrderRow): OrderStatus =>
  row.status === "pending" && row.expires_at.getTime() <= Date.now() ? "expired" : row.status;

export function toOrder(row: OrderRow, items: OrderItem[]): Order {
import type { Role } from "../orgs/orgs.ts";
import { db } from "../../db/client.ts";
import { coveredEventsCondition, resolveEventScope } from "../events/scope.ts";

/**
 * How the caller relates to an Order, for the order routes outside `/orgs` (ADR 0003):
 * - `buyer`: their own order, always visible whatever teams say.
 * - `member`: a Member of the event's org whose Event Scope covers the event. They can
 *   view it, but paying or cancelling it is 403.
 * - `null`: anyone else, or no such order. Always 404.
 */
export type OrderAccess = "buyer" | "member" | 
… [3443 more characters truncated]
```

</details>

**Tool call: `Bash`**

```sh
grep -n "remainingOf" -A12 src/test/orders.ts | head -30; grep -rn "expire_overdue_orders\|remaining" src/lib --include=*.ts | head -20; sed -n 1,70p src/orders-expiry.integration.test.ts
```

<details><summary>Tool result</summary>

```
69:export async function remainingOf(eventId: string, ticketTypeId: string): Promise<number> {
70-  const response = await api(`/api/events/${eventId}`);
71-  const ticketType = publicEventBody
72-    .parse(response.body)
73-    .ticket_types.find((t) => t.id === ticketTypeId);
74-  if (!ticketType) throw new Error("ticket type not listed");
75-  return ticketType.remaining;
76-}
77-
78-/**
79- * An org owner, a published event with the given ticket types (each merged over a valid
80- * default), and a buyer who isn't a member.
81- */
(eval):1: no matches found: --include=*.ts
import { describe, expect, it } from "vitest";
import { registeredUser } from "./test/auth.ts";
import { updateTicketType } from "./test/events.ts";
import { api } from "./test/http.ts";
import {
  cancelOrder,
  createdOrderId,
  createOrder,
  getOrder,
  oneLine,
  onSale,
  orderBody,
  pair,
  remainingOf,
} from "./test/orders.ts";
import { authed } from "./test/orgs.ts";

// Needs a stack started with a short hold, e.g.
// `ORDER_HOLD_SECONDS=2 bun run start` and the same variable for the test run.
const holdSeconds = Number(process.env.ORDER_HOLD_SECONDS ?? 600);

describe.runIf(holdSeconds <= 5)("expiry before claims", () => {
  it("releases an overdue hold to the next buyer", async () => {
    const { eventId, ticketTypeIds, buyer } = await onSale({ quantity: 2 }, { quantity: 5 });
    const [scarce, other] = pair(ticketTypeIds);
    const first = await createOrder(eventId, buyer.token, {
      items: [
        { ticket_type_id: scarce, quantity: 2 },
        { ticket_type_id: other, quantity: 1 },
      ],
    });
    expect(first.status).toBe(201);
    const next = await registeredUser("Next");
    const line = { items: [{ ticket_type_id: scarce, quantity: 2 }] };
    expect((await createOrder(eventId, next.token, line)).status).toBe(409);

    await Bun.sleep((holdSeconds + 1) * 1000);

    const retried = await createOrder(eventId, next.token, line);
    expect(retried.status).toBe(201);
    expect(orderBody.parse(retried.body).order.status).toBe("pending");
    // The whole overdue order was released, including the type nobody claimed.
    expect(await remainingOf(eventId, other)).toBe(5);
  });

  it("doesn't count overdue holds when quantity is lowered", async () => {
    const { owner, orgId, eventId, ticketTypeId, buyer } = await onSale({ quantity: 10 });
    expect((await createOrder(eventId, buyer.token, oneLine(ticketTypeId, 8))).status).toBe(201);

    await Bun.sleep((holdSeconds + 1) * 1000);

    const response = await updateTicketType(orgId, eventId, ticketTypeId, owner.token, {
      quantity: 5,
    });
    expect(response.status).toBe(200);
  });

  it("doesn't count overdue holds in remaining on event reads", async () => {
    const { owner, orgId, eventId, ticketTypeId, buyer } = await onSale({ quantity: 3 });
    expect((await createOrder(eventId, buyer.token, oneLine(ticketTypeId, 3))).status).toBe(201);
    expect(await remainingOf(eventI
… [335 more characters truncated]
```

</details>

**Tool call: `Bash`**

```sh
grep -rn "expire_overdue_orders\|FOR UPDATE\|held" src/lib | grep -v "^src/lib/orders/pay-order\|cancel-order"
```

<details><summary>Tool result</summary>

```
src/lib/orders/order-views.ts:67:/** A page of the Tickets held by this email (any status, any org), oldest first. */
src/lib/orders/create-order.ts:107:  held: number;
src/lib/orders/create-order.ts:117: * 3. `expire_overdue_orders` locks every ticket type of the event in id order and
src/lib/orders/create-order.ts:140:    await tx`SELECT expire_overdue_orders(${input.eventId})`;
src/lib/orders/create-order.ts:143:      SELECT id, price_cents, max_per_order, sales_start, sales_end, quantity, sold, held,
src/lib/orders/create-order.ts:165:      ({ quantity, ticketType: t }) => t.sold + t.held + quantity > t.quantity,
src/lib/orders/create-order.ts:175:            WHERE id = ${line.ticket_type_id} AND sold + held + ${line.quantity} <= quantity
src/lib/orders/create-order.ts:178:            UPDATE ticket_types SET held = held + ${line.quantity}, updated_at = now()
src/lib/orders/create-order.ts:179:            WHERE id = ${line.ticket_type_id} AND sold + held + ${line.quantity} <= quantity
src/lib/orders/orders.ts:65: * `expire_overdue_orders` has released it yet. Views show it as expired straight away.
src/lib/events/ticket-types.ts:4:/** A Ticket Type as returned by the API. `remaining` is quantity − sold − held. */
src/lib/events/ticket-types.ts:28:  held: number;
src/lib/events/ticket-types.ts:42:  "held",
src/lib/events/ticket-types.ts:56:    remaining: row.quantity - row.sold - row.held,
src/lib/events/ticket-types.ts:67:    SELECT expire_overdue_orders(${eventId})
src/lib/events/ticket-types.ts:163: * and the new quantity is applied only if it still covers `sold + held` (the table's
src/lib/events/ticket-types.ts:175:    // Release overdue holds first (ADR 0001), so `held` is the real Hold in the check below.
src/lib/events/ticket-types.ts:177:    await tx`SELECT expire_overdue_orders(${eventId})`;
src/lib/events/ticket-types.ts:181:      FOR UPDATE`;
src/lib/events/ticket-types.ts:197:      WHERE id = ${ticketTypeId} AND sold + held <= ${quantity}
src/lib/orders/expire-orders.ts:6: * runs `expire_overdue_orders` in its own transaction, so the sweep never holds more than
src/lib/orders/expire-orders.ts:16:      SELECT expire_overdue_orders(${event_id}) AS count`;
src/lib/events/events.ts:169:      FOR UPDATE`;
src/lib/events/events.ts:210:      FOR UPDATE`;
```

</details>

**Tool call: `Bash`**

```sh
sed -n 55,80p src/lib/events/ticket-types.ts; sed -n 160,215p src/lib/events/events.ts
```

<details><summary>Tool result</summary>

```
sales_end: row.sales_end?.toISOString() ?? null,
    remaining: row.quantity - row.sold - row.held,
    created_at: row.created_at.toISOString(),
  };
}

/** An Event's Ticket Types, oldest first, with overdue holds released (ADR 0001). */
export async function listTicketTypes(eventId: string): Promise<TicketType[]> {
  const sql = db();
  // Only when there is something to expire, so reads usually take no locks. The check
  // uses the partial index on pending orders.
  await sql`
    SELECT expire_overdue_orders(${eventId})
    WHERE EXISTS (
      SELECT 1 FROM orders
      WHERE event_id = ${eventId} AND status = 'pending' AND expires_at <= now())`;
  const rows = await sql<TicketTypeRow[]>`
    SELECT ${sql(TICKET_TYPE_COLUMNS)} FROM ticket_types
    WHERE event_id = ${eventId}
    ORDER BY created_at, id`;
  return rows.map(toTicketType);
}

/** An Event's Ticket Type, or null if it doesn't belong to that Event. */
export async function getTicketType(
  eventId: string,
export async function updateEvent(
  orgId: string,
  eventId: string,
  input: UpdateEventInput,
): Promise<UpdateEventResult> {
  return db().begin(async (tx): Promise<UpdateEventResult> => {
    const [current] = await tx<EventRow[]>`
      SELECT ${tx(EVENT_COLUMNS)} FROM events
      WHERE id = ${eventId} AND org_id = ${orgId}
      FOR UPDATE`;
    if (!current) return { ok: false, code: "not_found" };
    const resolved = resolveSchedule({
      timezone: input.timezone ?? current.timezone,
      starts_at_local: input.starts_at_local ?? current.starts_at_local,
      ends_at_local: input.ends_at_local ?? current.ends_at_local,
    });
    // 400 before 409: the input is checked before the event's state.
    if (!resolved.ok) return resolved;
    if (current.status === "cancelled") return { ok: false, code: "event_cancelled" };
    const s = resolved.schedule;
    const [row] = await tx<EventRow[]>`
      UPDATE events SET
        title = ${input.title ?? current.title},
        description = ${input.description ?? current.description},
        timezone = ${s.timezone},
        starts_at_local = ${s.starts_at_local},
        ends_at_local = ${s.ends_at_local},
        starts_at = ${s.starts_at},
        ends_at = ${s.ends_at},
        updated_at = now()
      WHERE id = ${eventId}
      RETURNING ${tx(EVENT_COLUMNS)}`;
    if (!row) throw new Error("locked event disappeared");
    return { ok: true, event: toEvent(row) };
  });
}

export type PublishEventResult =
  | { ok: true; event: Event }
  | { ok: false; code: "not_found" | "event_cancelled" | "no_ticket_types" };

/**
 * Publishes a draft Event that has at least one Ticket Type. Publishing a published Event
 * changes nothing. The row lock keeps it in step with cancellation and ticket type changes.
 */
export async function publishEvent(orgId: string, eventId: string): Promise<PublishEventResult> {
  return db().begin(async (tx): Promise<PublishEventResult> => {
    const [current] = await tx<EventRow[]>`
     
… [450 more characters truncated]
```

</details>

**Tool call: `Bash`**

```sh
sed -n 160,205p src/lib/events/ticket-types.ts; sed -n 110,145p src/lib/orders/create-order.ts
```

<details><summary>Tool result</summary>

```
/**
 * Changes only the fields given. Overdue holds are released and the row is locked first,
 * and the new quantity is applied only if it still covers `sold + held` (the table's
 * CHECK backs this up).
 */
export async function updateTicketType(
  orgId: string,
  eventId: string,
  ticketTypeId: string,
  input: UpdateTicketTypeInput,
): Promise<UpdateTicketTypeResult> {
  return db().begin(async (tx): Promise<UpdateTicketTypeResult> => {
    const status = await lockEventStatus(tx, orgId, eventId);
    if (!status) return { ok: false, code: "not_found" };
    // Release overdue holds first (ADR 0001), so `held` is the real Hold in the check below.
    // It locks the event's ticket types in id order, this one included.
    await tx`SELECT expire_overdue_orders(${eventId})`;
    const [current] = await tx<TicketTypeRow[]>`
      SELECT ${tx(TICKET_TYPE_COLUMNS)} FROM ticket_types
      WHERE id = ${ticketTypeId} AND event_id = ${eventId}
      FOR UPDATE`;
    if (!current) return { ok: false, code: "not_found" };
    const salesStart = input.sales_start !== undefined ? input.sales_start : current.sales_start;
    const salesEnd = input.sales_end !== undefined ? input.sales_end : current.sales_end;
    if (!isSalesWindowValid(salesStart, salesEnd)) return { ok: false, code: "validation_error" };
    if (status === "cancelled") return { ok: false, code: "event_cancelled" };
    const quantity = input.quantity ?? current.quantity;
    const [row] = await tx<TicketTypeRow[]>`
      UPDATE ticket_types SET
        name = ${input.name ?? current.name},
        price_cents = ${input.price_cents ?? current.price_cents},
        quantity = ${quantity},
        max_per_order = ${input.max_per_order ?? current.max_per_order},
        sales_start = ${salesStart},
        sales_end = ${salesEnd},
        updated_at = now()
      WHERE id = ${ticketTypeId} AND sold + held <= ${quantity}
      RETURNING ${tx(TICKET_TYPE_COLUMNS)}`;
    if (!row) return { ok: false, code: "quantity_below_sold" };
    return { ok: true, ticketType: toTicketType(row) };
  });
}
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
export async function createOrder(input: Create
… [1167 more characters truncated]
```

</details>

**Tool call: `Bash`**

```sh
grep -rn "cancelled'" src/lib db/schema | head; grep -n "held" db/schema/05-ticket-types.sql
```

<details><summary>Tool result</summary>

```
src/lib/orders/cancel-order.ts:23:      UPDATE orders SET status = 'cancelled', updated_at = now()
src/lib/events/events.ts:238:      UPDATE events SET status = 'cancelled', updated_at = now()
src/lib/events/events.ts:239:      WHERE id = ${eventId} AND org_id = ${orgId} AND status <> 'cancelled'
db/schema/04-events.sql:13:  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled')),
db/schema/06-orders.sql:9:    ('pending', 'paid', 'cancelled', 'expired', 'partially_refunded', 'refunded')),
1:-- Ticket Types. `sold` and `held` are the inventory counters (ADR 0001): every claim is a
13:  held integer NOT NULL DEFAULT 0 CHECK (held >= 0),
16:  CONSTRAINT ticket_types_inventory CHECK (sold + held <= quantity),
```

</details>

### 🤖 Assistant · 18:54:19Z

I found 4 issues on `origin/07-payment...HEAD`, short of the 5 the brief targets, and none of them blocks the merge. The cancel path, the sweeper's lock order and the 401 → 404 → 403 → 409 checks look correct. Cancel locks the order row and then its ticket types in id order, like payment. The sweeper locks ticket types first and skips locked orders, so there is no deadlock with create, pay, cancel or ticket-type updates. No CLAUDE.md rule is broken.

```json
[
  {
    "file": "src/lib/orders/expire-orders.ts",
    "line": 14,
    "summary": "If expiring one Event's orders keeps failing, the sweep stops there and every Event after it in that pass waits for the next second. Each later pass can stop at the same Event before reaching the rest. The `for` loop over events has no per-event try/catch, so the first throw from `expire_overdue_orders` (a deadlock, a lock timeout, or a CHECK violation such as `held >= 0`) ends the whole `sweepOverdueOrders` call. Fix: wrap each event's call in a try/catch, log that event's failure and carry on.",
    "failure_scenario": "Event A has a pending order whose release would push `held` below 0, so every sweep throws on A. DISTINCT order usually puts A in the same place each pass. Events after A only get expired when someone reads or buys them, which defeats the decision recorded in DECISIONS.md: 'Holds come back ... even when nobody reads or buys'.",
    "severity": "nit"
  },
  {
    "file": "src/lib/orders/cancel-order.ts",
    "line": 25,
    "summary": "A cancel can succeed slightly after `expires_at`. The guard uses `now()`, which is the transaction's start time, not the time the UPDATE gets the row lock. If a concurrent payment, such as a declined card, holds the order row until after the deadline, the waiting cancel re-checks the row and still passes `expires_at > now()`. Fix: compare against `clock_timestamp()` (or `statement_timestamp()`) in the guard, and in the matching guard in pay-order.ts.",
    "failure_scenario": "The order expires at T. A declined payment locks the order at T-10ms and commits at T+20ms. The cancel starts at T-5ms, blocks, then re-checks with now()=T-5ms, so it returns 200 cancelled after expires_at. The spec says that cancel should get 409 invalid_order_state.",
    "severity": "nit"
  },
  {
    "file": "src/index.ts",
    "line": 34,
    "summary": "When the sweeper fails, the log shows only the error class (`PostgresError` or `Error`), so you can't tell what went wrong or which Event failed. The new `order_sweep_failed` log line drops the message, the Postgres error code and the event id. Fix: also log `error.message` (or the Postgres `code`) and the failing event id. None of these is a secret or a request body.",
    "failure_scenario": "A sweep fails on a deadlock or a CHECK violation every second. The logs repeat `{\"msg\":\"order_sweep_failed\",\"error\":\"PostgresError\"}` with no clue to the cause or the Event.",
    "severity": "nit"
  },
  {
    "file": "src/lib/events/events.ts",
    "line": 238,
    "summary": "Cancelling an Event leaves its pending orders pending and their units held. The spec says event cancellation 'cancels pending orders'. Only the event row changes, and this branch's new 'pending → cancelled' release is not used on that path. Fix: when cancelling an event, lock its ticket types in id order, mark its pending orders cancelled and subtract their units from `held`, the same way `expire_overdue_orders` does.",
    "failure_scenario": "A buyer holds a pending order and the owner cancels the event. GET /orders/{id} still shows 'pending' until the hold expires, when it shows 'expired' instead of 'cancelled'.",
    "severity": "pre_existing"
  }
]
```
