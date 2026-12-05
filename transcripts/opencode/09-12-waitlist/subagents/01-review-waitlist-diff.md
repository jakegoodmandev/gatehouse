# OpenCode subagent · Review waitlist diff

- Model: `claude-sonnet-5-5`
- Directory: `/Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist`

### 👤 User · 20:03:35Z

You are a subagent spawned by another session.
Review the diff `git diff 768000b..HEAD` in /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist (Gatehouse: Bun/Hono/Postgres ticketing API built for a hackathon; read AGENTS.md, SPEC.md waitlist section, GitHub issue #13 via `gh issue view 13`, and DECISIONS.md "## Waitlist").

The change adds a waitlist (join/leave/position routes in src/routes/waitlist.ts, lib in src/lib/waitlist/waitlist.ts, table db/schema/11-waitlist.sql) and a plpgsql `promote_from_waitlist` (db/schema/functions/waitlist.sql) called in the same transaction by every inventory Release: cancel (src/lib/orders/cancel-order.ts), expiry (`expire_overdue_orders` in db/schema/functions/orders.sql), refund (src/lib/refunds/refund-order.ts), and raising quantity (src/lib/events/ticket-types.ts). Hold seconds reach plpgsql through a per-connection GUC set in src/db/client.ts.

Focus on, in priority order:
1. Concurrency correctness: deadlocks from lock order (order row → ticket types in id order → waitlist entries), inventory invariant sold+held<=quantity, double promotion, lost positions, races between join/leave/promotion/expiry sweeper.
2. Spec mismatches: error codes, status codes, check precedence (401→404→403→400→409), webhook payload shape, promoted order shape vs toOrder in src/lib/orders/orders.ts.
3. Any 500 on malformed input.
4. Missing test coverage for the acceptance criteria.

Don't run the full test suite or modify files. Report only concrete findings with file:line and severity (blocker / should-fix / nit), concisely. No transcript.

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist && git diff 768000b..HEAD --stat && gh issue view 13 && grep -n -i "waitlist" SPEC.md | head -50 && sed -n '/## Waitlist/,/^## [^W]/p' DECISIONS.md
```

<details><summary>Tool result</summary>

```
DECISIONS.md                     |  11 +-
 db/schema/11-waitlist.sql        |  17 ++
 db/schema/functions/orders.sql   |  12 +-
 db/schema/functions/waitlist.sql |  97 +++++++
 src/app.ts                       |   2 +
 src/db/client.ts                 |   2 +
 src/lib/events/ticket-types.ts   |   8 +-
 src/lib/orders/cancel-order.ts   |   8 +-
 src/lib/refunds/refund-order.ts  |  14 +-
 src/lib/waitlist/waitlist.ts     | 107 ++++++++
 src/routes/waitlist.ts           |  56 +++++
 src/test/waitlist.ts             |  66 +++++
 src/waitlist.integration.test.ts | 528 +++++++++++++++++++++++++++++++++++++++
 13 files changed, 920 insertions(+), 8 deletions(-)
title:	12: Waitlist and Promotion
state:	OPEN
author:	jakegoodmandev
labels:	ready-for-agent
comments:	2
assignees:	
projects:	
milestone:	
issue-type:	
parent:	jakegoodmandev/gatehouse#1
sub-issues:	
sub-issues-completed:	
blocked-by:	jakegoodmandev/gatehouse#10, jakegoodmandev/gatehouse#11
blocking:	jakegoodmandev/gatehouse#14
number:	13
--
## Parent

Gatehouse API (SPEC.md) #1

## What to build

Users join sold-out Ticket Types' Waitlists. Every Release, and every quantity increase, promotes the first person in line to a pending Order. `waitlist.promoted` is wired up.

## Acceptance criteria

- [ ] Join needs a published, not-started event (404 or 409 `sales_closed`) and `remaining` 0 (409 `not_sold_out`). Joining twice gives 409 `already_on_waitlist`; leaving when not on the list gives 404; `/waitlist/me` gives the position or 404
- [ ] Positions are first come, first served and close up when someone leaves or is promoted
- [ ] Cancel, expiry, refund and raising `quantity` each promote one person per unit, in the same transaction as the Release; promoted orders hold for `ORDER_HOLD_SECONDS`; free ones are `paid` and fire `order.paid`
- [ ] Promotion ignores the sales window but stops once the event has started; it ignores the person's other orders
- [ ] A promoted order that expires or is cancelled promotes the next person; units go on public sale only when the Waitlist is empty

Terms follow `GLOSSARY.md`; decisions in `DECISIONS.md` and `docs/adr/` apply.

80:| 409 | `email_taken`, `slug_taken`, `already_member`, `last_owner`, `no_ticket_types`, `event_cancelled`, `quantity_below_sold`, `sold_out`, `sales_closed`, `idempotency_conflict`, `invalid_order_state`, `already_refunded`, `ticket_checked_in`, `not_sold_out`, `already_on_waitlist`, `already_checked_in`, `ticket_void` |
101:| Waitlist entry | ticket type, user, created\_at |
117:| View published events, buy tickets, join waitlists | Yes | Yes | Yes |
189:- **Cancelling an event** voids every ticket that isn't already void (checked-in tickets included), refunds every one of them that was paid for (with ledger entries and `order.refunded` webhooks), cancels pending orders and clears the waitlist. It then fires `event.cancelled`. Drafts and events that have already started can be cancelled. Cancelling is permanent.
236:- Released invento
… [3009 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist && git diff 768000b..HEAD -- db src ':!src/waitlist.integration.test.ts' ':!src/test'; sed -n 255,280p SPEC.md
```

<details><summary>Tool result</summary>

```
diff --git a/db/schema/11-waitlist.sql b/db/schema/11-waitlist.sql
new file mode 100644
index 0000000..a54104a
--- /dev/null
+++ b/db/schema/11-waitlist.sql
@@ -0,0 +1,17 @@
+-- Ticket codes issued inside plpgsql (free Promotions) use pgcrypto's gen_random_bytes.
+CREATE EXTENSION IF NOT EXISTS pgcrypto;
+
+-- Waitlist Entries: one per person per sold-out Ticket Type. `seq` is the line order. It is
+-- taken at insert while the join holds the ticket type's row lock, so it follows commit
+-- order (created_at is transaction start, which doesn't). A position is the count of
+-- entries up to and including one's own, so leaving or Promotion closes the gap.
+CREATE TABLE IF NOT EXISTS waitlist_entries (
+  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
+  seq bigint GENERATED ALWAYS AS IDENTITY,
+  ticket_type_id uuid NOT NULL REFERENCES ticket_types (id) ON DELETE CASCADE,
+  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
+  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
+  CONSTRAINT waitlist_entries_once UNIQUE (ticket_type_id, user_id)
+);
+
+CREATE INDEX IF NOT EXISTS waitlist_entries_line_idx ON waitlist_entries (ticket_type_id, seq);
diff --git a/db/schema/functions/orders.sql b/db/schema/functions/orders.sql
index 51b8975..d5ad300 100644
--- a/db/schema/functions/orders.sql
+++ b/db/schema/functions/orders.sql
@@ -8,10 +8,15 @@
 -- left to that transaction (paying an overdue order fails anyway, and the next call
 -- expires it). Waiting instead could deadlock with a payment, which locks the order
 -- before its ticket types.
+--
+-- Each ticket type that got units back then promotes from its Waitlist (a Release), in id
+-- order and in this transaction, so expired units reach the line before public sale.
 CREATE OR REPLACE FUNCTION expire_overdue_orders(p_event_id uuid) RETURNS integer
 LANGUAGE plpgsql AS $$
 DECLARE
   expired_count integer;
+  released_ids uuid[];
+  released_id uuid;
 BEGIN
   PERFORM 1 FROM ticket_types WHERE event_id = p_event_id ORDER BY id FOR UPDATE;
 
@@ -32,7 +37,12 @@ BEGIN
     FROM released r WHERE t.id = r.ticket_type_id
     RETURNING t.id
   )
-  SELECT count(*) INTO expired_count FROM expired;
+  SELECT (SELECT count(*) FROM expired), (SELECT array_agg(id ORDER BY id) FROM counted)
+  INTO expired_count, released_ids;
+
+  FOREACH released_id IN ARRAY coalesce(released_ids, '{}') LOOP
+    PERFORM promote_from_waitlist(released_id);
+  END LOOP;
 
   RETURN expired_count;
 END;
diff --git a/db/schema/functions/waitlist.sql b/db/schema/functions/waitlist.sql
new file mode 100644
index 0000000..ad737df
--- /dev/null
+++ b/db/schema/functions/waitlist.sql
@@ -0,0 +1,97 @@
+-- An ISO-8601 UTC timestamp with milliseconds, as JavaScript's toISOString writes it.
+CREATE OR REPLACE FUNCTION iso_utc(p_at timestamptz) RETURNS text
+LANGUAGE sql IMMUTABLE AS $$
+  SELECT to_char(p_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
+$$;
+
+-- Promotion (ADR 0001): fills a Ticket Type's 
… [17087 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist && git diff 768000b..HEAD -- src/lib/orders/cancel-order.ts src/lib/refunds/refund-order.ts; sed -n 1,80p db/schema/functions/orders.sql; grep -n "cancelled\|waitlist" -i src/lib/events/*.ts | head -30; grep -n "ORDER_HOLD" -r src | head
```

<details><summary>Tool result</summary>

```
diff --git a/src/lib/orders/cancel-order.ts b/src/lib/orders/cancel-order.ts
index f6875af..65d3f13 100644
--- a/src/lib/orders/cancel-order.ts
+++ b/src/lib/orders/cancel-order.ts
@@ -18,6 +18,8 @@ export type CancelOrderResult =
  *    still shows pending, is 409 `invalid_order_state`.
  * 3. Each item's units leave `held`, with ticket types locked in id order after the order,
  *    the same lock order as payment (see `expire_overdue_orders`).
+ * 4. Each of those ticket types promotes from its Waitlist (`promote_from_waitlist`), so the
+ *    released units go to the line before they go back on sale.
  */
 export async function cancelOrder(orderId: string, buyerId: string): Promise<CancelOrderResult> {
   return db().begin(async (tx): Promise<CancelOrderResult> => {
@@ -34,13 +36,17 @@ export async function cancelOrder(orderId: string, buyerId: string): Promise<Can
     const items = await tx<OrderItem[]>`
       SELECT ticket_type_id, quantity, unit_price_cents FROM order_items
       WHERE order_id = ${orderId} ORDER BY position`;
-    for (const item of items.toSorted((a, b) => (a.ticket_type_id < b.ticket_type_id ? -1 : 1))) {
+    const byType = items.toSorted((a, b) => (a.ticket_type_id < b.ticket_type_id ? -1 : 1));
+    for (const item of byType) {
       const released = await tx`
         UPDATE ticket_types SET held = held - ${item.quantity}, updated_at = now()
         WHERE id = ${item.ticket_type_id} AND held >= ${item.quantity}
         RETURNING id`;
       if (released.length !== 1) throw new Error("held units missing for a pending order");
     }
+    for (const item of byType) {
+      await tx`SELECT promote_from_waitlist(${item.ticket_type_id})`;
+    }
 
     return { ok: true, order: toOrder(orderRow, items) };
   });
diff --git a/src/lib/refunds/refund-order.ts b/src/lib/refunds/refund-order.ts
index 222af4f..d5fa81e 100644
--- a/src/lib/refunds/refund-order.ts
+++ b/src/lib/refunds/refund-order.ts
@@ -90,7 +90,8 @@ const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  * 4. The tickets become void, their units leave `sold` (ticket types in id order, after
  *    the order, as in payment), the order becomes `refunded` once no ticket is left, else
  *    `partially_refunded`, one `refund` ledger entry is written for the locked-in prices
- *    (0 included) and `order.refunded` is queued.
+ *    (0 included) and `order.refunded` is queued. Then each of those ticket types
+ *    promotes from its Waitlist.
  * 5. The response is stored under the key in the same transaction; failures return before
  *    anything is written, so they never use up a key.
  */
@@ -143,12 +144,13 @@ export async function refundOrder(input: RefundOrderInput): Promise<RefundOrderR
 
     const units = new Map<string, number>();
     for (const t of tickets) units.set(t.ticket_type_id, (units.get(t.ticket_type_id) ?? 0) + 1);
-    for (const [ticketTypeId, count] of [...units].toSorted(([a], [b]) => byId(a, b))) {
-      const rel
… [6515 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist && sed -n 150,210p src/lib/events/ticket-types.ts; grep -n "FOR \(SHARE\|UPDATE\)\|expire_overdue" -r src --include=*.ts | grep -v test; sed -n 1,60p src/lib/orders/orders.ts
```

<details><summary>Tool result</summary>

```
/** Fields to change; a sales bound set to null is cleared. */
export type UpdateTicketTypeInput = Partial<CreateTicketTypeInput>;

export type UpdateTicketTypeResult =
  | { ok: true; ticketType: TicketType }
  | {
      ok: false;
      code: "not_found" | "validation_error" | "event_cancelled" | "quantity_below_sold";
    };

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
    if (quantity <= current.quantity) return { ok: true, ticketType: toTicketType(row) };
    // Raising quantity is a Release: the new units go to the Waitlist first.
    await tx`SELECT promote_from_waitlist(${ticketTypeId})`;
    const [promoted] = await tx<TicketTypeRow[]>`
      SELECT ${tx(TICKET_TYPE_COLUMNS)} FROM ticket_types WHERE id = ${ticketTypeId}`;
    if (!promoted) throw new Error("ticket type disappeared under lock");
    return { ok: true, ticketType: toTicketType(promoted) };
  });
}
src/lib/waitlist/waitlist.ts:12: * 1. The event must be published (FOR SHARE, so it can't be cancelled meanwhile) and own
src/lib/waitlist/
… [3931 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist && grep -n "^\s*\(it\|test\|describe\)(" src/waitlist.integration.test.ts; git log --oneline 768000b..HEAD
```

<details><summary>Tool result</summary>

```
52:describe("joining the waitlist", () => {
53:  it("lines people up first come, first served", async () => {
69:  it("is 409 already_on_waitlist the second time", async () => {
80:  it("is 409 not_sold_out while units remain", async () => {
89:  it("is 404 unless the event is published and owns the ticket type", async () => {
110:  it("is 409 sales_closed once the event has started", async () => {
126:  it("needs a token on every waitlist route", async () => {
133:  it("gives each of many concurrent joiners a distinct position", async () => {
146:  it("lets one user join exactly once under concurrency", async () => {
160:describe("leaving the waitlist", () => {
161:  it("moves everyone behind up, and is 404 when not on the list", async () => {
179:  it("can rejoin at the back after leaving", async () => {
191:describe("promotion", () => {
192:  it("gives the first in line a pending order for one ticket when an order is cancelled", async () => {
226:  it("promotes one person per refunded ticket", async () => {
245:  it("promotes from the waitlist before raised quantity goes on sale", async () => {
266:  it("makes a free promoted order paid, with its ticket issued", async () => {
296:  it("ignores the sales window", async () => {
314:  it("ignores the person's other orders", async () => {
328:  it("promotes the next person when a promoted order is cancelled", async () => {
344:  it("stops once the event has started", async () => {
370:  it("never oversells while releases, joins, leaves and buyers race", async () => {
407:  it("promotes once per released unit when releases race", async () => {
440:  it("fires waitlist.promoted with the promoted order", async () => {
458:  it("fires waitlist.promoted and order.paid for a free promotion, without ticket codes", async () => {
499:  it("promotes when a hold expires, and again when the promoted order expires", async () => {
515:  it("promotes before a waitlist join reads remaining", async () => {
51c3917 Release by refund in the started-event promotion test
d52a18d Test promotion webhooks and expiry; record waitlist decisions
097b258 Add the waitlist and promote from it on every Release
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist && grep -rn "held - \|sold - \|quantity = " src db --include=*.ts --include=*.sql | grep -v test | grep -v "t.quantity - t.sold"; grep -n "current_setting\|gatehouse\." -r src db | grep -v test | head; sed -n 1,50p src/db/migrate.ts 2>/dev/null | head -40; cat src/routes/refunds.ts | head -5; grep -n "waitlist" -i docs/adr/*.md GLOSSARY.md | head
```

<details><summary>Tool result</summary>

```
src/lib/waitlist/waitlist.ts:37:      SELECT quantity - sold - held AS remaining FROM ticket_types
src/lib/refunds/refund-order.ts:150:        UPDATE ticket_types SET sold = sold - ${count}, updated_at = now()
src/lib/orders/pay-order.ts:79:        SET held = held - ${item.quantity}, sold = sold + ${item.quantity}, updated_at = now()
src/lib/orders/cancel-order.ts:42:        UPDATE ticket_types SET held = held - ${item.quantity}, updated_at = now()
src/lib/events/ticket-types.ts:56:    remaining: row.quantity - row.sold - row.held,
src/lib/events/ticket-types.ts:187:    const quantity = input.quantity ?? current.quantity;
src/lib/events/ticket-types.ts:192:        quantity = ${quantity},
db/schema/functions/orders.sql:36:    UPDATE ticket_types t SET held = t.held - r.units, updated_at = now()
src/db/client.ts:22:    connection: { "gatehouse.order_hold_seconds": String(env.ORDER_HOLD_SECONDS) },
db/schema/functions/waitlist.sql:9:-- one Ticket at today's price, held for ORDER_HOLD_SECONDS (the `gatehouse.order_hold_seconds`
db/schema/functions/waitlist.sql:27:  hold_seconds integer := current_setting('gatehouse.order_hold_seconds')::integer;
import { readFileSync } from "node:fs";
import type { Sql } from "./client.ts";
import { listSchemaFiles } from "./schema-files.ts";

const MIGRATION_LOCK = 7_355_608;

/**
 * Applies the declarative schema in `schemaDir` in one transaction. Every file must be
 * idempotent (`IF NOT EXISTS`, `CREATE OR REPLACE`), because all of them run on every boot.
 */
export async function applySchema(sql: Sql, schemaDir: string): Promise<void> {
  const files = listSchemaFiles(schemaDir);
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(${MIGRATION_LOCK})`;
    for (const file of files) {
      await tx.unsafe(readFileSync(file, "utf8"));
    }
  });
}

/** Waits until Postgres accepts queries, for up to `timeoutMs`. */
export async function waitForDatabase(sql: Sql, timeoutMs = 45_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      await sql`SELECT 1`;
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await Bun.sleep(500);
    }
  }
}
import { Hono } from "hono";
import { z } from "zod";
import type { MemberEnv } from "../lib/http/require-member.ts";
import { readJson } from "../lib/http/body.ts";
import { ApiError, type ErrorCode } from "../lib/http/errors.ts";
docs/adr/0001-inventory-enforced-by-database.md:17:**Expiry before claims.** The `held` counter doesn't drop by itself when `expires_at` passes. Order creation, joining the waitlist and ticket type reads therefore first expire that event's overdue pending orders, in the same transaction and before claiming, through the plpgsql `expire_overdue_orders(event_id)`. It locks all of the event's ticket types in ascending id order before touching anything, because an overdue order can hold types the caller isn't claiming, and it takes orders with `SKIP LOCKED` so i
… [630 more characters truncated]
```

</details>

**Tool call: `bash`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist && grep -n "order.paid" -r src SPEC.md DECISIONS.md | grep -v waitlist.integration | head; grep -n "toOrder" -A15 src/lib/orders/orders.ts | head -40; sed -n 85,100p src/lib/events/ticket-types.ts
```

<details><summary>Tool result</summary>

```
<tool-repair>
There is no "bash" tool, so this ran as "shell". Call "shell" next time.
</tool-repair>
src/webhooks.integration.test.ts:19:      events: ["order.paid", "order.refunded"],
src/webhooks.integration.test.ts:24:    expect(webhook).toMatchObject({ url: PUBLIC_URL, events: ["order.paid", "order.refunded"] });
src/webhooks.integration.test.ts:39:      events: ["order.paid"],
src/webhooks.integration.test.ts:53:      events: ["order.paid"],
src/webhooks.integration.test.ts:56:    const body = { url: PUBLIC_URL, events: ["order.paid"] };
src/webhooks.integration.test.ts:78:      { url: "not a url", events: ["order.paid"] },
src/webhooks.integration.test.ts:79:      { url: "ftp://93.184.215.14/x", events: ["order.paid"] },
src/webhooks.integration.test.ts:80:      { url: "file:///etc/passwd", events: ["order.paid"] },
src/webhooks.integration.test.ts:81:      { url: `https://${"a".repeat(3000)}.com/`, events: ["order.paid"] },
src/webhooks.integration.test.ts:96:      await createWebhook(orgId, owner.token, { url: PUBLIC_URL, events: ["order.paid"] });
70:export function toOrder(row: OrderRow, items: OrderItem[]): Order {
71-  return {
72-    id: row.id,
73-    user_id: row.user_id,
74-    event_id: row.event_id,
75-    status: effectiveStatus(row),
76-    total_cents: row.total_cents,
77-    expires_at: row.expires_at.toISOString(),
78-    card_last4: row.card_last4,
79-    items,
80-    created_at: row.created_at.toISOString(),
81-  };
82-}
83-
84-export type TicketRow = Omit<Ticket, "created_at"> & { created_at: Date };
85-
    SELECT ${sql(TICKET_TYPE_COLUMNS)} FROM ticket_types
    WHERE id = ${ticketTypeId} AND event_id = ${eventId}`;
  return row ? toTicketType(row) : null;
}

/**
 * Locks the org's Event against cancellation and publishing (FOR SHARE, so ticket type
 * changes don't block each other) and returns its status, or null if it isn't in the org.
 */
async function lockEventStatus(
  tx: TransactionSql,
  orgId: string,
  eventId: string,
): Promise<string | null> {
  const [row] = await tx<{ status: string }[]>`
    SELECT status FROM events WHERE id = ${eventId} AND org_id = ${orgId} FOR SHARE`;
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist && grep -n "enqueue_webhook" -r src db | grep -v test; sed -n 60,110p src/lib/orders/pay-order.ts; grep -n "waitlist.promoted\|order.paid" -B2 -A6 SPEC.md | sed -n 1,50p
```

<details><summary>Tool result</summary>

```
src/lib/refunds/refund-order.ts:187:    await tx`SELECT enqueue_webhook_deliveries(${orderRow.org_id}, ${orderRow.event_id},
src/lib/orders/pay-order.ts:103:    await tx`SELECT enqueue_webhook_deliveries(${orderRow.org_id}, ${orderRow.event_id},
src/lib/orders/create-order.ts:222:      await tx`SELECT enqueue_webhook_deliveries(${event.org_id}, ${input.eventId},
src/lib/webhooks/worker.ts:12:/** Polling interval; `pg_notify` from `enqueue_webhook_deliveries` wakes it sooner. */
db/schema/10-webhooks.sql:19:-- inserted by `enqueue_webhook_deliveries` in the same transaction as the action. `body`
db/schema/functions/waitlist.sql:88:    PERFORM enqueue_webhook_deliveries(tt.org_id, tt.event_id, 'waitlist.promoted', order_json);
db/schema/functions/waitlist.sql:90:      PERFORM enqueue_webhook_deliveries(tt.org_id, tt.event_id, 'order.paid', order_json);
db/schema/functions/webhooks.sql:22:CREATE OR REPLACE FUNCTION enqueue_webhook_deliveries(
    if (current.status !== "pending" || current.overdue || current.event_status !== "published") {
      return { ok: false, code: "invalid_order_state" };
    }
    if (input.card.outcome === "declined") return { ok: false, code: "payment_declined" };

    const [orderRow] = await tx<(OrderRow & { org_id: string })[]>`
      UPDATE orders o SET status = 'paid', card_last4 = ${input.card.last4}, updated_at = now()
      FROM events e
      WHERE o.id = ${input.orderId} AND e.id = o.event_id
        AND o.status = 'pending' AND o.expires_at > clock_timestamp() AND e.status = 'published'
      RETURNING ${tx(ORDER_COLUMNS.map((column) => `o.${column}`))}, e.org_id`;
    if (!orderRow) return { ok: false, code: "invalid_order_state" };

    const items = await tx<OrderItem[]>`
      SELECT ticket_type_id, quantity, unit_price_cents FROM order_items
      WHERE order_id = ${input.orderId} ORDER BY position`;
    for (const item of items.toSorted((a, b) => (a.ticket_type_id < b.ticket_type_id ? -1 : 1))) {
      const moved = await tx`
        UPDATE ticket_types
        SET held = held - ${item.quantity}, sold = sold + ${item.quantity}, updated_at = now()
        WHERE id = ${item.ticket_type_id} AND held >= ${item.quantity}
        RETURNING id`;
      if (moved.length !== 1) throw new Error("held units missing for a pending order");
    }

    const ticketRows = items.flatMap((item) =>
      Array.from({ length: item.quantity }, () => ({
        order_id: orderRow.id,
        event_id: orderRow.event_id,
        ticket_type_id: item.ticket_type_id,
        holder_email: input.buyer.email,
        holder_name: input.buyer.name,
        code: newTicketCode(),
        price_cents: item.unit_price_cents,
      })),
    );
    const tickets = await insertTickets(tx, ticketRows);
    await tx`
      INSERT INTO ledger_entries (org_id, order_id, type, amount_cents)
      VALUES (${orderRow.org_id}, ${orderRow.id}, 'payment', ${orderRow.total_cents})`;

    const order = toOrder(orderRow, items);
    // In this transacti
… [2128 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist && grep -n "newTicketCode" -A4 src/lib/orders/orders.ts | head; grep -n "insertTickets" -A22 src/lib/orders/orders.ts | head -40; cat db/schema/*tickets*.sql | head -40; cat src/db/schema-files.ts | head -30; sed -n 495,528p src/waitlist.integration.test.ts
```

<details><summary>Tool result</summary>

```
107:export const newTicketCode = () => randomBytes(18).toString("base64url");
108-
109-/** A Ticket to insert: everything but the generated id, status and timestamps. */
110-export type NewTicket = Omit<Ticket, "id" | "status" | "created_at">;
111-
119:export async function insertTickets(
120-  sql: TransactionSql,
121-  tickets: readonly NewTicket[],
122-): Promise<Ticket[]> {
123-  const inserted: Ticket[] = [];
124-  for (let start = 0; start < tickets.length; start += TICKET_BATCH) {
125-    const rows = await sql<TicketRow[]>`
126-      INSERT INTO tickets ${sql(tickets.slice(start, start + TICKET_BATCH))}
127-      RETURNING ${sql(TICKET_COLUMNS)}`;
128-    inserted.push(...rows.map(toTicket));
129-  }
130-  return inserted;
131-}
-- Tickets: one per unit of a paid order, or a Complimentary Ticket (no order). `code` is
-- 144 random bits, base64url. `price_cents` is the unit price the order locked in.
CREATE TABLE IF NOT EXISTS tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid REFERENCES orders (id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  ticket_type_id uuid NOT NULL REFERENCES ticket_types (id) ON DELETE CASCADE,
  holder_email text NOT NULL CHECK (holder_email = lower(holder_email)),
  holder_name text NOT NULL,
  code text NOT NULL UNIQUE,
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  status text NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'checked_in', 'void')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tickets_order_idx ON tickets (order_id, created_at, id);
CREATE INDEX IF NOT EXISTS tickets_holder_page_idx ON tickets (holder_email, created_at, id);
CREATE INDEX IF NOT EXISTS tickets_event_page_idx ON tickets (event_id, created_at, id);
import { readdirSync } from "node:fs";
import { join } from "node:path";

const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Orders schema files for boot: top-level `NN-<table>.sql` files by name, then every
 * file under `functions/` by path. Functions come last because they reference tables.
 */
export function orderSchemaFiles(relativePaths: readonly string[]): string[] {
  const sql = relativePaths.filter((path) => path.endsWith(".sql"));
  const misplaced = sql.filter((path) => path.includes("/") && !path.startsWith("functions/"));
  if (misplaced.length > 0) {
    throw new Error(`schema files outside db/schema or functions/: ${misplaced.join(", ")}`);
  }
  const tables = sql.filter((path) => !path.includes("/")).toSorted(byName);
  const functions = sql.filter((path) => path.startsWith("functions/")).toSorted(byName);
  return [...tables, ...functions];
}

export function listSchemaFiles(schemaDir: string): string[] {
  const relative = readdirSync(schemaDir, { recursive: true, encoding: "utf8" });
  return orderSchemaFiles(relative.map((path) => path.split("\\").join("/"))).map((path) =>
 
… [1704 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist && sed -n 190,235p src/lib/orders/create-order.ts; grep -n "email" db/schema/*users*.sql | head -4; grep -n "unpubl\|published" SPEC.md | head
```

<details><summary>Tool result</summary>

```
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
      tickets = await insertTickets(tx, ticketRows);
    }

    const body: OrderResponse = { order: toOrder(orderRow, items), tickets };
    if (free) {
      // A $0 order is paid on creation, so it fires `order.paid` like any payment.
      await tx`SELECT enqueue_webhook_deliveries(${event.org_id}, ${input.eventId},
        'order.paid', ${tx.json({ order: body.order })})`;
    }
    const json = JSON.stringify(body);
    await tx`
      INSERT INTO idempotency_keys (user_id, endpoint, key, request_hash, status_code, response)
      VALUES (${input.buyer.id}, ${ENDPOINT}, ${input.idempotencyKey}, ${hash}, 201, ${json})`;
    return { ok: true, json };
  });
}
4:  email text NOT NULL CHECK (email = lower(email)),
10:CREATE UNIQUE INDEX IF NOT EXISTS users_email_key ON users (email);
97:| Event | id, org, title, description, timezone, starts\_at, ends\_at, status (`draft`, `published`, `cancelled`), cover image |
117:| View published events, buy tickets, join waitlists | Yes | Yes | Yes |
167:| `GET /api/events` | Anyone, no auth | (none) | `200` paginated list of published events. `?org={slug}` limits it to one org; an unknown slug gives an empty list |
168:| `GET /api/events/{eventId}` | Anyone, no auth | (none) | `200 {event, ticket_types}` for published events only |
182:- An event can only be published if it has at least one ticket type, otherwise 409 `no_ticket_types`. Publishing an event that is already published returns 200 and changes nothing.  
209:- Orders are only allowed for published events. A draft, cancelled or unknown event returns 404\.  
272:- Joining needs a published event that hasn't started (otherwise 404 or 409 `sales_closed`) and a ticket type whose `remaining` is 0 (otherwise 409 `not_sold_out`). Joining twice returns 409 `already_on_waitlist`.  
287:| `GET /api/events/{eventId}/cover` | Anyone, for published events | (none) | `200` image bytes |
```

</details>

### 🤖 Assistant · 20:04:32Z

No blockers. I read the diff and the surrounding lock paths, and did not run any tests.

**Concurrency and correctness (verified by reading)**
- **Lock order:** it is consistent everywhere.
  - Cancel and refund lock the order, then ticket types in id order, then call `promote_from_waitlist`, which locks the type again (a no-op) and then the waitlist rows.
  - Join and expiry lock the event, then all the event's ticket types in id order, then the waitlist.
  - Leave locks the ticket type, then the waitlist.
  - Waitlist rows are always taken after ticket types, so I found no cycle.
  - The new `orders` and `order_items` inserts only take FK key-share locks. Those don't conflict with the non-key `UPDATE events` calls.
- **Inventory invariant:** it holds. `promote_from_waitlist` reads `remaining` under the type's row lock and caps the loop with `LIMIT remaining`.
- **Double promotion and lost positions:** I found none. Join, leave and promotion all serialise on the type's row lock, and `seq` is assigned under that lock.
- **Release paths:** I grepped every `held -`, `sold -` and `quantity =` write. Each Release path calls `promote_from_waitlist`: cancel, expiry, refund and quantity raise. Pay only moves held to sold, so it correctly doesn't.
- **Response shapes:**
  - Webhook payloads are `{order}`, matching `pay-order` and `create-order`, with no ticket codes.
  - The `iso_utc` truncation matches JS `toISOString` for the order timestamps.
  - Free promotion matches the free `create-order` path: a `paid` order, a ticket, and no ledger entry.
- **Status codes and malformed input:** I found no 500s. A malformed id gives 404 and an unauthenticated call gives 401. The join check order is 404 → `sales_closed` → `already_on_waitlist` → `not_sold_out`, which is documented in DECISIONS.md.

**Should-fix**
1. `src/waitlist.integration.test.ts:497` — the two acceptance tests for expiry promotion run only under `describe.runIf(holdSeconds <= 5)`. With the default `ORDER_HOLD_SECONDS=600` they are skipped. Those tests cover "a promoted order that expires promotes the next person", the `expire_overdue_orders` loop, and the `/waitlist/me` expiry path. Make sure the final run uses a short hold, or add a CI or compose override. As written, a default `bun test` run says nothing about expiry.
2. `db/schema/functions/waitlist.sql:27` — `current_setting('gatehouse.order_hold_seconds')` has no `missing_ok`. Any connection that didn't come from `db()` makes every Release path throw. That includes psql, a migrator connection and a test helper that calls `expire_overdue_orders`. It would show up as a 500 on cancel, refund and quantity raise. Use `current_setting(..., true)` and raise a clear error, or fall back to 600 to match `config.ts`. This is the only coupling between the app config and the database, so it's worth hardening.

**Nits and notes for the parent**
- `db/schema/11-waitlist.sql:2` — `CREATE EXTENSION pgcrypto` needs the DB role to own the database, or the extension to be trusted. It's fine on stock postgres:17 with the compose user. Alternatively, drop it and use `gen_random_uuid()::text`-style code generation to avoid the dependency.
- `src/lib/waitlist/waitlist.ts:48-55` — `count(*) + 1` after the insert relies on the CTE row being invisible to the same statement's snapshot. It's correct and the lock guarantees it, but a clearer form is `SELECT count(*) FROM waitlist_entries WHERE ticket_type_id=… AND seq <= inserted.seq`.
- `src/lib/waitlist/waitlist.ts:35` — join locks every ticket type of the event. That serialises joins across types, which costs throughput but not correctness, and it's the same trade-off as order creation.
- Architectural note for #14 (event-cancel cascade): clearing `waitlist_entries` must lock the event's ticket types in id order before it touches the waitlist rows. Otherwise it can deadlock with `promote_from_waitlist`.
- Other coverage gaps are minor. No test raises quantity by less than the line length. No test promotes across several ticket types in one order cancel or refund.
