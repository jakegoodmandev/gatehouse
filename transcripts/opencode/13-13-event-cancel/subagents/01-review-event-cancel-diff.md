# OpenCode subagent · Review event cancel diff

- Model: `claude-sonnet-5-5`
- Directory: `/Users/main/Code/antler-hackathon-2026/gatehouse-wt/13-event-cancel`

### 👤 User · 20:20:24Z

You are a subagent spawned by another session.
Review the diff `git diff origin/main` (plus uncommitted changes) in /Users/main/Code/antler-hackathon-2026/gatehouse-wt/13-event-cancel. Read AGENTS.md first for project rules. Don't edit files and don't run docker or integration tests (another run is using the stack); `bun typecheck` and `bun lint` are fine.

Context: GitHub issue #14, the event cancellation cascade (SPEC.md ~lines 183-189, 255-276, 302, 328). `cancelEvent` in src/lib/events/events.ts runs in one transaction: it voids every non-void ticket (checked-in ones included), gives each paid or partially_refunded order one refund ledger entry plus one order.refunded webhook (0 for free orders) and ends it `refunded`, cancels pending orders and releases their holds, clears the waitlist without promoting anyone, voids comps (order_id NULL) with no ledger entry, then enqueues event.cancelled. The refund writes were extracted into `writeRefund` in src/lib/refunds/refund-order.ts. Lock scheme (docs/adr/0004-event-lock-first.md): pay, refund and cancel-order now lock the event FOR SHARE in a separate statement before the order; cancel locks the event FOR NO KEY UPDATE, then ticket types by id, then orders, then tickets.

Focus on correctness: deadlocks or races with pay, refund, check-in (src/lib/checkin/check-in.ts), promotion, the sweep (db/schema/functions/orders.sql, waitlist.sql) and create-order; inventory counter correctness; ledger and webhook semantics; error codes and check precedence; regressions in refundOrder, payOrder and cancelOrder. Also look for gaps in the tests in src/event-cancel.integration.test.ts. Report concise findings ranked by severity, each with file:line and a suggested fix. No transcript.

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/13-event-cancel && git status --short && git diff origin/main --stat && sed -n 1,400p AGENTS.md | head -5
```

<details><summary>Tool result</summary>

```
M DECISIONS.md
 M src/event-cancel.integration.test.ts
?? docs/adr/0004-event-lock-first.md
 DECISIONS.md                         |  15 +-
 src/event-cancel.integration.test.ts | 331 +++++++++++++++++++++++++++++++++++
 src/lead-refunds.integration.test.ts | 324 ----------------------------------
 src/lib/events/events.ts             | 115 ++++++++++--
 src/lib/orders/cancel-order.ts       |  14 +-
 src/lib/orders/pay-order.ts          |  16 +-
 src/lib/refunds/refund-order.ts      | 201 +++++++++++----------
 src/routes/refunds.ts                |   9 +-
 src/test/row-lock.ts                 |   9 +-
 9 files changed, 571 insertions(+), 463 deletions(-)
# Gatehouse

Backend API for multi-tenant event ticketing. Built for a timed hackathon: `SPEC.md` is the contract and the hidden test suite is the judge. Spec addenda land during the day and live verbatim beside it as `SPEC-ADDENDUM-<X>.md` (Addendum A: Teams); read them together with `SPEC.md`.

Style baseline: the author's fillthemat repo (Bun, TypeScript, Postgres, Zod, Vitest). Follow it unless this file says otherwise.
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/13-event-cancel && git log --oneline -3 && git merge-base HEAD origin/main && git rev-parse origin/main && git diff $(git merge-base HEAD origin/main) --stat | tail -3; git diff $(git merge-base HEAD origin/main) -- src/lib src/routes src/test DECISIONS.md; cat docs/adr/0004-event-lock-first.md
```

<details><summary>Tool result</summary>

```
64bbd7f Merge remote-tracking branch 'origin/main' into 13-event-cancel
8445432 Test event cancellation: pending orders, waitlist, comps, webhooks, races
4f77d2e Merge pull request #37 from jakegoodmandev/11-checkin-attendees
4f77d2eb5b6d838cd0a5279d87f9f4fe2b6dd037
031dd1df4d8c57b71a9e5815c880607d3cf9e86e
 src/lib/refunds/refund-order.ts      | 153 +++++++++-------
 src/test/row-lock.ts                 |   9 +-
 7 files changed, 559 insertions(+), 92 deletions(-)
diff --git a/DECISIONS.md b/DECISIONS.md
index 9baf9ab..8e5dbea 100644
--- a/DECISIONS.md
+++ b/DECISIONS.md
@@ -43,13 +43,13 @@ Judgment calls where the spec is silent. Vocabulary follows `GLOSSARY.md`.
 - **Promotion ignores the buyer's other orders.** If the first person in line already has a pending order for that ticket type, they are still promoted and get a second order. Their place in line is what counts.
 - **Payment checks run 401 → 404 → 403 → 400 (`invalid_card`) → 409 (`invalid_order_state`) → 402 (`payment_declined`).** The spec doesn't place 402; the order's state is checked before the card is charged, so a declined card on a paid or overdue order is 409.
 - **`card_number` must be exactly one of the two spec cards.** Anything else is 400 `invalid_card`: spaces, a number instead of a string, `null`, a missing field, and any parseable body without one (no body, `[]`, a bare string). Only malformed JSON is 400 `validation_error`.
-- **Paying needs the event to be published.** An order of a cancelled event is 409 `invalid_order_state`, checked in the same conditional transition. Pay locks only the order row, so cancelling an event must lock its pending orders before collecting paid ones to refund.
+- **Paying needs the event to be published.** An order of a cancelled event is 409 `invalid_order_state`, checked in the same conditional transition. Pay holds the event row for share, so it finishes before an Event cancellation starts or sees the event cancelled.
 - **The database allows one `payment` ledger entry per order** (a partial unique index), as a guard beneath the order row lock.
-- **Paying locks the order row first, then its ticket types in id order**, moving each item's units from `held` to `sold`. Concurrent payments of one order wait on the row lock; all but the first get 409.
+- **Paying locks the event row for share, then the order row, then its ticket types in id order**, moving each item's units from `held` to `sold`. Concurrent payments of one order wait on the row lock; all but the first get 409.
 - **Ledger entries are append-only in the database.** A trigger rejects every `UPDATE` and `DELETE` on `ledger_entries`, and they reference orders without `ON DELETE CASCADE`.
 - **Order views show an overdue pending order as `expired` at once**, before the sweeper or the next claim marks it in the database. That matches pay and cancel, which already treat it as expired.
 - **A sweeper expires overdue orders every second**, one Event per transaction through `expire_
… [17117 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/13-event-cancel && git diff $(git merge-base HEAD origin/main) -- src/lib/events src/lib/orders src/routes src/lib/refunds | sed -n 1,330p
```

<details><summary>Tool result</summary>

```
diff --git a/src/lib/events/events.ts b/src/lib/events/events.ts
index ff8eecb..b921f7f 100644
--- a/src/lib/events/events.ts
+++ b/src/lib/events/events.ts
@@ -1,7 +1,9 @@
+import type { OrderStatus } from "../orders/orders.ts";
 import { db } from "../../db/client.ts";
 import { afterCursor, sortKey } from "../../db/pagination.ts";
 import { coverUrl } from "../covers/covers.ts";
 import { buildPage, type Page, type PageRequest } from "../pagination.ts";
+import { type RefundedTicket, writeRefund } from "../refunds/refund-order.ts";
 import { toUtc } from "./local-time.ts";
 import {
   coveredEventsCondition,
@@ -298,12 +300,31 @@ export async function publishEvent(
 export type CancelEventResult =
   { ok: true; event: Event } | { ok: false; code: "not_found" | "event_cancelled" };
 
+type CancelledTicket = RefundedTicket & { order_id: string | null };
+
 /**
- * Cancels a draft or published Event the actor Covers, permanently. A second cancel is
- * `event_cancelled`.
- * The conditional update makes concurrent cancels race safely: exactly one wins.
- * TODO(#14): the cascade (void tickets, refunds, cancel pending orders, clear the waitlist,
- * `event.cancelled`) joins this transaction once orders, tickets and webhooks exist.
+ * Cancels a draft, published or started Event the actor Covers, permanently, with its
+ * cascade, in one transaction. A second cancel is `event_cancelled`.
+ *
+ * Locks, in this order (every other path takes the same order, so none can deadlock):
+ *
+ * 1. The actor's scope (`lockEventScope`), then the event row FOR NO KEY UPDATE. Payments,
+ *    refunds, order cancels, order creation, Waitlist joins and ticket type writes hold the
+ *    event FOR SHARE for their whole transaction, so they finish before the cascade starts
+ *    or see the event cancelled. NO KEY UPDATE rather than UPDATE so the foreign key checks
+ *    of a Promotion's inserts (KEY SHARE) don't wait on it while holding ticket types.
+ * 2. Every ticket type of the event in id order. The paths that don't take the event lock
+ *    (the expiry sweep and its Promotions, Waitlist leaves) start with ticket types, so
+ *    once they're held no order or Waitlist entry of the event can appear or change.
+ * 3. The event's orders, then tickets, in id order, read only now, so orders that
+ *    Promotions created while step 2 waited are included.
+ *
+ * Then: the Waitlist is emptied and the event marked cancelled, so nobody is promoted.
+ * Overdue holds expire as usual and other pending orders become `cancelled`, releasing
+ * their Holds. Each `paid` or `partially_refunded` order is refunded for every ticket it
+ * has left, checked-in ones included (`writeRefund`: one `refund` ledger entry, 0 for a
+ * free order, and one `order.refunded`). Complimentary Tickets become void with no ledger
+ * entry. Last, `event.cancelled` is queued.
  */
 export async function cancelEvent(
   orgId: string,
@@ -312,16 +333,86 @@ export async function cancelEvent(

… [14467 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/13-event-cancel && git diff $(git merge-base HEAD origin/main) -- src/routes; grep -rn "FOR SHARE\|FOR NO KEY\|FOR KEY SHARE" src db | grep -v test; ls db/schema/functions; cat db/schema/functions/orders.sql
```

<details><summary>Tool result</summary>

```
src/lib/waitlist/waitlist.ts:12: * 1. The event must be published (FOR SHARE, so it can't be cancelled meanwhile) and own
src/lib/waitlist/waitlist.ts:28:      WHERE id = ${eventId} FOR SHARE`;
src/lib/orgs/members.ts:42: * FOR NO KEY UPDATE doesn't block rows elsewhere that reference the org.
src/lib/orgs/members.ts:45:  await tx`SELECT 1 FROM orgs WHERE id = ${orgId} FOR NO KEY UPDATE`;
src/lib/teams/teams.ts:69:    SELECT role FROM org_members WHERE org_id = ${orgId} AND user_id = ${userId} FOR SHARE`;
src/lib/refunds/refund-order.ts:193:      FOR SHARE OF e`;
src/lib/orders/pay-order.ts:55:      FOR SHARE OF e`;
src/lib/orders/create-order.ts:116: * 2. The event must be published (FOR SHARE, so it can't be cancelled meanwhile).
src/lib/orders/create-order.ts:138:      WHERE id = ${input.eventId} FOR SHARE`;
src/lib/orders/cancel-order.ts:32:      FOR SHARE OF e`;
src/lib/events/ticket-types.ts:92: * Locks the org's Event against cancellation, publishing and moves (FOR SHARE, so ticket
src/lib/events/ticket-types.ts:106:    FOR SHARE`;
src/lib/events/scope.ts:57:  await tx`SELECT 1 FROM org_members WHERE org_id = ${orgId} AND user_id = ${userId} FOR SHARE`;
src/lib/events/events.ts:311: * 1. The actor's scope (`lockEventScope`), then the event row FOR NO KEY UPDATE. Payments,
src/lib/events/events.ts:313: *    event FOR SHARE for their whole transaction, so they finish before the cascade starts
src/lib/events/events.ts:339:      FOR NO KEY UPDATE`;
orders.sql
teams.sql
waitlist.sql
webhooks.sql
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
--
-- Each ticket type that got units back then promotes from its Waitlist (a Release), in id
-- order and in this transaction, so expired units reach the line before public sale.
CREATE OR REPLACE FUNCTION expire_overdue_orders(p_event_id uuid) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  expired_count integer;
  released_ids uuid[];
  released_id uuid;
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
    S
… [596 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/13-event-cancel && cat db/schema/functions/waitlist.sql; cat src/lib/checkin/check-in.ts | head -80
```

<details><summary>Tool result</summary>

```
-- An ISO-8601 UTC timestamp with milliseconds, as JavaScript's toISOString writes it.
CREATE OR REPLACE FUNCTION iso_utc(p_at timestamptz) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT to_char(p_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
$$;

-- Promotion (ADR 0001): fills a Ticket Type's remaining units from its Waitlist, first
-- come first served. Each person promoted is removed from the line and gets an Order for
-- one Ticket at today's price, held for ORDER_HOLD_SECONDS (the `gatehouse.order_hold_seconds`
-- setting every app connection carries). A free one is paid at once with its Ticket issued,
-- like any free order. Each fires `waitlist.promoted`, and a free one `order.paid` too.
-- Returns how many people were promoted.
--
-- Call it in the transaction of every Release, after the units are released, so a released
-- unit goes straight from one Hold to the next and is never on public sale while anyone is
-- waiting. Filling `remaining` rather than counting released units makes every caller the
-- same: one person per free unit, and units go on sale only when the line is empty.
--
-- It ignores the sales window and the person's other orders (DECISIONS.md), and promotes
-- nobody unless the event is published and hasn't started.
--
-- Locks: the ticket type row (callers already hold it: types before Waitlist rows), then
-- the line. Joins and leaves lock the ticket type row too, so the line can't change under it.
CREATE OR REPLACE FUNCTION promote_from_waitlist(p_ticket_type_id uuid) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  -- 600 is config.ts's default, for connections that aren't the app's (psql, say).
  hold_seconds integer :=
    coalesce(nullif(current_setting('gatehouse.order_hold_seconds', true), ''), '600')::integer;
  tt record;
  entry record;
  free boolean;
  new_order orders;
  order_json jsonb;
  promoted integer := 0;
BEGIN
  SELECT t.id, t.event_id, t.price_cents, t.quantity - t.sold - t.held AS remaining,
    e.org_id, e.status = 'published' AND e.starts_at > now() AS open
  INTO tt
  FROM ticket_types t JOIN events e ON e.id = t.event_id
  WHERE t.id = p_ticket_type_id
  FOR UPDATE OF t;
  IF NOT FOUND OR NOT tt.open OR tt.remaining <= 0 THEN
    RETURN 0;
  END IF;
  free := tt.price_cents = 0;

  FOR entry IN
    SELECT w.id, w.user_id, u.email, u.name
    FROM waitlist_entries w JOIN users u ON u.id = w.user_id
    WHERE w.ticket_type_id = p_ticket_type_id
    ORDER BY w.seq
    LIMIT tt.remaining
    FOR UPDATE OF w
  LOOP
    DELETE FROM waitlist_entries WHERE id = entry.id;

    IF free THEN
      UPDATE ticket_types SET sold = sold + 1, updated_at = now() WHERE id = tt.id;
    ELSE
      UPDATE ticket_types SET held = held + 1, updated_at = now() WHERE id = tt.id;
    END IF;

    INSERT INTO orders (user_id, event_id, status, total_cents, expires_at)
    VALUES (entry.user_id, tt.event_id, CASE WHEN free THEN 'paid' ELSE 'pending' END,
      tt.price_cents, now() + make_interval(secs =
… [3540 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/13-event-cancel && git fetch -q 2>&1|tail -1; git log --oneline HEAD..origin/main; git diff HEAD...origin/main --stat; git merge-tree $(git merge-base HEAD origin/main) HEAD origin/main | grep -n "<<<<<<<\|changed in both" | head
```

<details><summary>Tool result</summary>

```
031dd1d Merge pull request #39 from jakegoodmandev/20-lead-refunds
069ea0a Merge origin/main (refunds, webhooks, covers) into lead refunds
577ad37 Make the refund lock tests prove the refund waited
0088782 Let Leads refund and read the ledger for events they Lead
497c9a5 Merge origin/main (teams) into lead refunds
 DECISIONS.md                         |   2 +
 src/lead-refunds.integration.test.ts | 324 +++++++++++++++++++++++++++++++++++
 src/lib/refunds/refund-order.ts      |  50 +++++-
 src/routes/refunds.ts                |   9 +-
 4 files changed, 372 insertions(+), 13 deletions(-)
340:changed in both
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/13-event-cancel && git diff HEAD...origin/main -- src/lib/refunds/refund-order.ts src/routes/refunds.ts; git merge-tree $(git merge-base HEAD origin/main) HEAD origin/main | sed -n 330,420p
```

<details><summary>Tool result</summary>

```
diff --git a/src/lib/refunds/refund-order.ts b/src/lib/refunds/refund-order.ts
index d5fa81e..d8af850 100644
--- a/src/lib/refunds/refund-order.ts
+++ b/src/lib/refunds/refund-order.ts
@@ -1,6 +1,12 @@
+import type { TransactionSql } from "postgres";
 import { createHash } from "node:crypto";
-import { db } from "../../db/client.ts";
-import { coveredEventsCondition, type EventScope, ledEventsCondition } from "../events/scope.ts";
+import { db, type Sql } from "../../db/client.ts";
+import {
+  coveredEventsCondition,
+  type EventScope,
+  ledEventsCondition,
+  lockEventScope,
+} from "../events/scope.ts";
 import {
   type Order,
   ORDER_COLUMNS,
@@ -26,25 +32,42 @@ export type Refund = {
 /** The `{refund, order}` body of a refund, also the `data` of `order.refunded`. */
 export type RefundResponse = { refund: Refund; order: Order };
 
+/** `not_found` unless the Event Scope covers the order's event, `forbidden` unless it Leads it. */
+type RefundAccess = "ok" | "not_found" | "forbidden";
+
 /**
- * Whether the caller may refund the `orderId` Order of `orgId`: `not_found` unless their
- * Event Scope covers its event, `forbidden` unless it also Leads it. The one refund
- * permission check; routes call it before the body or Idempotency-Key is read.
+ * Reads `RefundAccess` with `sql`. With `lock`, the order's event row is locked for share,
+ * so a move of the event waits for the refund (lock order: tree, org_members, event).
  */
-export async function refundAccess(
+async function readRefundAccess(
+  sql: Sql | TransactionSql,
   scope: EventScope,
   orgId: string,
   orderId: string,
-): Promise<"ok" | "not_found" | "forbidden"> {
-  const sql = db();
+  lock: boolean,
+): Promise<RefundAccess> {
   const [row] = await sql<{ led: boolean }[]>`
     SELECT (TRUE ${ledEventsCondition(sql, scope, "e")}) AS led
     FROM orders o JOIN events e ON e.id = o.event_id
-    WHERE o.id = ${orderId} AND e.org_id = ${orgId} ${coveredEventsCondition(sql, scope, "e")}`;
+    WHERE o.id = ${orderId} AND e.org_id = ${orgId} ${coveredEventsCondition(sql, scope, "e")}
+    ${lock ? sql`FOR SHARE OF e` : sql``}`;
   if (!row) return "not_found";
   return row.led ? "ok" : "forbidden";
 }
 
+/**
+ * Whether the caller may refund the `orderId` Order of `orgId`, with the request's Event
+ * Scope. Routes call it before the body or Idempotency-Key is read, for 404 → 403 → 400;
+ * `refundOrder` checks again under a locked scope.
+ */
+export async function refundAccess(
+  scope: EventScope,
+  orgId: string,
+  orderId: string,
+): Promise<RefundAccess> {
+  return readRefundAccess(db(), scope, orgId, orderId, false);
+}
+
 export type RefundOrderInput = {
   orgId: string;
   orderId: string;
@@ -56,6 +79,7 @@ export type RefundOrderInput = {
 
 export type RefundOrderFailure =
   | "not_found"
+  | "forbidden"
   | "validation_error"
   | "invalid_order_state"
   | "already_refunded"
@@ -80,6 +104,10 @@ const byId = (a: string, b: string) => (a < b ? -1 : 
… [6412 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/13-event-cancel && sed -n 178,192p SPEC.md; sed -n 250,280p SPEC.md; sed -n 298,304p SPEC.md; sed -n 325,330p SPEC.md
```

<details><summary>Tool result</summary>

```
**Rules**

- `PATCH` changes only the fields sent.  
- An event can only be published if it has at least one ticket type, otherwise 409 `no_ticket_types`. Publishing an event that is already published returns 200 and changes nothing.  
- Editing, publishing or cancelling a cancelled event, or adding or editing its ticket types, returns 409 `event_cancelled`.  
- Draft and cancelled events return 404 on the public routes.  
- `price_cents` is an integer from 0 to 100,000,000. `quantity` is 1 to 1,000,000. `max_per_order` is 1 to 1,000 and defaults to 10\.  
- `sales_start` and `sales_end` are UTC timestamps. Either can be omitted. Without `sales_end`, sales stay open until the event starts. Sales always close when the event starts.  
- Ticket type responses include `remaining`: quantity minus tickets that are sold or held by pending orders.  
- Lowering `quantity` below the number sold plus held returns 409 `quantity_below_sold`.  
- **Cancelling an event** voids every ticket that isn't already void (checked-in tickets included), refunds every one of them that was paid for (with ledger entries and `order.refunded` webhooks), cancels pending orders and clears the waitlist. It then fires `event.cancelled`. Drafts and events that have already started can be cancelled. Cancelling is permanent.

## API: orders and payments

| `DELETE /api/events/{eventId}/ticket-types/{ttId}/waitlist` | Authenticated | (none) | `204` |
| `GET /api/events/{eventId}/ticket-types/{ttId}/waitlist/me` | Authenticated | (none) | `200 {position}`, or 404 if not on the list |

**Refunds**

- Only orders that are `paid` or `partially_refunded` can be refunded. Others return 409 `invalid_order_state`.  
- A refund covers specific tickets. The amount is the sum of those tickets' prices.  
- Refunded tickets become `void`, and their inventory is released.  
- The order becomes `refunded` when all its tickets are void, otherwise `partially_refunded`.  
- A ticket from another order returns 400\. A ticket that is already void returns 409 `already_refunded`. A checked-in ticket returns 409 `ticket_checked_in`. If any ticket fails, nothing is refunded.  
- Refunds are idempotent in the same way as orders: the same key never refunds twice.  
- Each refund writes one `refund` ledger entry and fires `order.refunded`.

**Ledger**

- The ledger is a paginated list of entries, plus a `summary` that always covers the whole org, whatever page is returned.  
- Ledger entries are append-only. Nothing ever updates or deletes one.  
- `summary` is `{gross_cents, refunded_cents, net_cents}`. `gross_cents` is the sum of all `payment` entries, `refunded_cents` is the sum of all `refund` entries, and `net_cents = gross_cents - refunded_cents`.  
- At any moment, `gross_cents` equals the total of every order that was ever paid, whatever its status now, and `refunded_cents` equals the total price of every ticket voided by a refund or an event cancellation. The tests check this after concurrent buying a
… [1991 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/13-event-cancel && (bun typecheck 2>&1 | tail -5; bun lint 2>&1 | tail -8); grep -n "^  it(\|^    it(\|describe(\|test(" src/event-cancel.integration.test.ts
```

<details><summary>Tool result</summary>

```
$ bun check
✓ No type errors in 116 files [79.03ms]
101 |     const second = await listWebhooks(orgId, owner.token, `?limit=2&cursor=${page.next_cursor}`);
102 |     expect(second.body).toMatchObject({ next_cursor: null });
103 |     expect((second.body as { items: unknown[] }).items).toHaveLength(1);
                  ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
104 |     expect((await listWebhooks(orgId, owner.token, "?cursor=junk")).status).toBe(400);
</source>
</warning>
Linted 116 files [81.34ms]
42:describe("cancelling an event with paid orders", () => {
43:  it("voids every ticket and refunds each paid order once, so the ledger nets to zero", async () => {
77:  it("refunds a free order with a zero refund entry", async () => {
90:  it("voids and refunds checked-in tickets and voids comps without a ledger entry, after the start", async () => {
122:describe("cancelling an event with pending orders and a waitlist", () => {
123:  it("cancels pending orders, releases their holds and promotes nobody", async () => {
141:  it("cancels a draft with nothing to undo, and a second cancel is 409", async () => {
159:  it("fires order.refunded per refunded order and event.cancelled once, without ticket codes", async () => {
212:describe("cancelling an event while a payment or refund waits on the same rows", () => {
213:  it("refuses a payment that arrives during the cancel", async () => {
231:  it("refuses a refund that arrives during the cancel, and the cancel refunds everything", async () => {
246:describe("cancelling an event under concurrency", () => {
247:  it("refunds every payment that races it, so no order stays paid or pending", async () => {
280:  it("keeps the ledger balanced when refunds and promotions race it", async () => {
309:  it("lets orders created during the cancel either fail or end cancelled", async () => {
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/13-event-cancel && bun lint 2>&1 | grep -n "event-cancel\|events.ts\|refund-order\|pay-order\|cancel-order\|row-lock" | head; sed -n 1,60p src/event-cancel.integration.test.ts; sed -n 205,331p src/event-cancel.integration.test.ts; grep -n "free" DECISIONS.md | head
```

<details><summary>Tool result</summary>

```
import { afterEach, describe, expect, it } from "vitest";
import { jsonRequest, registeredUser } from "./test/auth.ts";
import { psql } from "./test/db.ts";
import { eventAction } from "./test/events.ts";
import { api } from "./test/http.ts";
import {
  cancelOrder,
  createdOrderId,
  createOrder,
  getOrder,
  GOOD_CARD,
  oneLine,
  onSale,
  orderBody,
  payOrder,
} from "./test/orders.ts";
import { canDeliver, startReceiver } from "./test/receiver.ts";
import { idsOf, ledger, ledgerBody, paidOrder, paidSale, refund } from "./test/refunds.ts";
import { holdRowLock } from "./test/row-lock.ts";
import { myOrders, waitingUsers } from "./test/waitlist.ts";
import { createWebhook } from "./test/webhooks.ts";

async function orderWithTickets(orderId: string, token: string) {
  const response = await getOrder(orderId, token);
  if (response.status !== 200) throw new Error(`get order failed: ${response.status}`);
  return orderBody.parse(response.body);
}

async function ledgerOf(orgId: string, token: string) {
  return ledgerBody.parse((await ledger(orgId, token, "?limit=100")).body);
}

/** `sold/held` of a ticket type, straight from the database. */
const inventoryOf = (ticketTypeId: string) =>
  psql(`SELECT sold || '/' || held FROM ticket_types WHERE id = '${ticketTypeId}'`);

const waitlistLength = (ticketTypeId: string) =>
  psql(`SELECT count(*) FROM waitlist_entries WHERE ticket_type_id = '${ticketTypeId}'`);

const cancel = (sale: { orgId: string; eventId: string; owner: { token: string } }) =>
  eventAction(sale.orgId, sale.eventId, "cancel", sale.owner.token);

describe("cancelling an event with paid orders", () => {
  it("voids every ticket and refunds each paid order once, so the ledger nets to zero", async () => {
    const sale = await paidSale({ price_cents: 1500 }, 3);
    const second = await paidOrder(sale.eventId, sale.buyer.token, {
      items: [{ ticket_type_id: sale.ticketTypeId, quantity: 2 }],
    });
    const [first] = idsOf(sale.tickets);
    const partial = await refund(sale.orgId, sale.order.id, sale.owner.token, {
      ticket_ids: [first],
    });
    expect(partial.status).toBe(201);

    const response = await cancel(sale);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ event: { id: sale.eventId, status: "cancelled" } });
    for (const orderId of [sale.order.id, second.order.id]) {
      const { order, tickets } = await orderWithTickets(orderId, sale.buyer.token);
  other: () => Promise<{ status: number }>,
) {
  const lock = await holdRowLock("ticket_types", sale.ticketTypeId, 1.5);
  const cancelling = cancel(sale);
  await Bun.sleep(400);
  const racing = other();
  const [cancelled, raced] = await Promise.all([cancelling, racing]);
  await lock.released;
  return { cancelled, raced };
}

describe("cancelling an event while a payment or refund waits on the same rows", () => {
  it("refuses a payment that arrives during the cancel", async () => {
    const sale = await onSale({
… [6985 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/13-event-cancel && ls src/lib/*/ ; grep -rn "INSERT INTO tickets" src db | grep -v test
```

<details><summary>Tool result</summary>

```
src/lib/auth/:
login.ts
passwords.ts
register.ts
tokens.ts
users.ts

src/lib/checkin/:
attendees.ts
check-in.ts

src/lib/covers/:
covers.ts
image-type.test.ts
image-type.ts

src/lib/events/:
events.ts
local-time.test.ts
local-time.ts
scope.ts
ticket-types.ts

src/lib/http/:
body.ts
errors.ts
multipart.test.ts
multipart.ts
require-auth.ts
require-member.ts
upload.ts

src/lib/ledger/:
ledger.ts

src/lib/orders/:
cancel-order.ts
create-order.ts
expire-orders.ts
mock-card.test.ts
mock-card.ts
order-access.ts
order-views.ts
orders.ts
pay-order.ts

src/lib/orgs/:
members.ts
orgs.ts

src/lib/refunds/:
refund-order.ts

src/lib/teams/:
members.ts
teams.ts

src/lib/waitlist/:
waitlist.ts

src/lib/webhooks/:
addresses.test.ts
addresses.ts
destination.ts
send.ts
webhooks.ts
worker.ts
src/lib/orders/orders.ts:135:      INSERT INTO tickets ${sql(tickets.slice(start, start + TICKET_BATCH))}
db/schema/functions/waitlist.sql:72:      INSERT INTO tickets (order_id, event_id, ticket_type_id, holder_email, holder_name,
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/13-event-cancel && grep -n "expired\|checkIn\|check-in\|ticket_void\|second ticket type\|two ticket\|sweep" src/event-cancel.integration.test.ts | head -20; sed -n 122,140p src/event-cancel.integration.test.ts; sed -n 159,205p src/event-cancel.integration.test.ts
```

<details><summary>Tool result</summary>

```
94:      `/api/orgs/${sale.orgId}/events/${sale.eventId}/check-in`,
    expect(await inventoryOf(sale.ticketTypeId)).toBe("0/0");
  });
});

describe("cancelling an event with pending orders and a waitlist", () => {
  it("cancels pending orders, releases their holds and promotes nobody", async () => {
    const sale = await onSale({ price_cents: 900, quantity: 2 });
    const paid = await paidOrder(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId));
    const holder = await registeredUser("Holder");
    const pendingId = await createdOrderId(sale.eventId, holder.token, oneLine(sale.ticketTypeId));
    const waiting = await waitingUsers(sale.eventId, sale.ticketTypeId, 2);

    expect((await cancel(sale)).status).toBe(200);

    expect((await orderWithTickets(pendingId, holder.token)).order.status).toBe("cancelled");
    expect((await orderWithTickets(paid.order.id, sale.buyer.token)).order.status).toBe("refunded");
    expect(await waitlistLength(sale.ticketTypeId)).toBe("0");
    for (const user of waiting) expect(await myOrders(user.token)).toEqual([]);
    expect(await inventoryOf(sale.ticketTypeId)).toBe("0/0");
  await Promise.all(receivers.splice(0).map((r) => r.stop()));
});

describe.runIf(canDeliver)("event cancellation webhooks", () => {
  it("fires order.refunded per refunded order and event.cancelled once, without ticket codes", async () => {
    const sale = await paidSale({ price_cents: 700 }, 2);
    const second = await paidOrder(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId));
    const receiver = startReceiver();
    receivers.push(receiver);
    const hook = await createWebhook(sale.orgId, sale.owner.token, {
      url: receiver.url(),
      events: ["order.refunded", "event.cancelled"],
    });
    expect(hook.status).toBe(201);

    const cancelled = await cancel(sale);

    const received = await receiver.waitFor(3);
    const byType = (type: string) => received.filter((r) => r.body.type === type);
    expect(byType("event.cancelled").map((r) => r.body.data)).toEqual([cancelled.body]);
    const refunds = byType("order.refunded").map((r) => r.body.data);
    expect(refunds).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          order: expect.objectContaining({ id: sale.order.id, status: "refunded" }),
          refund: expect.objectContaining({ amount_cents: 1400 }),
        }),
        expect.objectContaining({
          order: expect.objectContaining({ id: second.order.id, status: "refunded" }),
          refund: expect.objectContaining({ amount_cents: 700 }),
        }),
      ]),
    );
    for (const ticket of [...sale.tickets, ...second.tickets]) {
      for (const r of received) expect(r.text).not.toContain(ticket.code);
    }
    await Bun.sleep(1000);
    expect(receiver.received).toHaveLength(3);
  });
});

// The cancel goes first and waits on the ticket type; then the other request starts. If it
// could lock the order before the event, it would wait on the ticket
… [209 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/13-event-cancel && grep -n "event.cancelled\|data" SPEC.md | head; sed -n 15,40p src/lib/waitlist/waitlist.ts
```

<details><summary>Tool result</summary>

```
14:- Any language, framework, database and coding agent is allowed.  
80:| 409 | `email_taken`, `slug_taken`, `already_member`, `last_owner`, `no_ticket_types`, `event_cancelled`, `quantity_below_sold`, `sold_out`, `sales_closed`, `idempotency_conflict`, `invalid_order_state`, `already_refunded`, `ticket_checked_in`, `not_sold_out`, `already_on_waitlist`, `already_checked_in`, `ticket_void` |
183:- Editing, publishing or cancelling a cancelled event, or adding or editing its ticket types, returns 409 `event_cancelled`.  
189:- **Cancelling an event** voids every ticket that isn't already void (checked-in tickets included), refunds every one of them that was paid for (with ledger entries and `order.refunded` webhooks), cancels pending orders and clears the waitlist. It then fires `event.cancelled`. Drafts and events that have already started can be cancelled. Cancelling is permanent.
284:| `POST /api/orgs/{orgId}/events/{eventId}/attendees/import` | Owner, staff | `multipart/form-data` with a `file` field | `200 {imported, errors}` |
286:| `PUT /api/orgs/{orgId}/events/{eventId}/cover` | Owner, staff | `multipart/form-data` with a `file` field | `200 {cover_url}` |
303:- Invalid rows are skipped and reported as `errors: [{row, reason}]`, where `row` counts data rows from 1\. Valid rows are still imported.  
305:- A file over 1 MB (1,048,576 bytes) or with more than 1,000 data rows returns 413 `payload_too_large`.
328:**Event types:** `order.paid`, `order.refunded`, `ticket.checked_in`, `waitlist.promoted`, `event.cancelled`.
332:- Delivered as `POST` with a JSON body: `{"id", "type", "created_at", "data"}`. `id` is unique per event and is the same on every retry.  
 *    overdue holds (which may promote people already waiting), so `remaining` is real.
 * 3. Under that lock: a second join is `already_on_waitlist`, units left are
 *    `not_sold_out`. The lock also orders `seq` by commit, so concurrent joiners get
 *    distinct positions, and Promotion never sees the line change under it.
 */
export async function joinWaitlist(
  eventId: string,
  ticketTypeId: string,
  userId: string,
): Promise<JoinWaitlistResult> {
  return db().begin(async (tx): Promise<JoinWaitlistResult> => {
    const [event] = await tx<{ status: string; started: boolean }[]>`
      SELECT status, starts_at <= now() AS started FROM events
      WHERE id = ${eventId} FOR SHARE`;
    if (event?.status !== "published") return { ok: false, code: "not_found" };
    const [owned] = await tx`
      SELECT 1 FROM ticket_types WHERE id = ${ticketTypeId} AND event_id = ${eventId}`;
    if (!owned) return { ok: false, code: "not_found" };
    if (event.started) return { ok: false, code: "sales_closed" };

    await tx`SELECT expire_overdue_orders(${eventId})`;
    const [ticketType] = await tx<{ remaining: number }[]>`
      SELECT quantity - sold - held AS remaining FROM ticket_types
      WHERE id = ${ticketTypeId} FOR UPDATE`;
    if (!ticketType) throw new Error("ticket type disa
… [52 more characters truncated]
```

</details>

### 🤖 Assistant · 20:21:41Z

**Review of `git diff origin/main` plus uncommitted changes (issue #14, event cancellation cascade)**

I found no correctness bug in the cascade or the lock scheme. There is one merge blocker and one spec question for you. `bun typecheck` is clean. `bun lint` has no warnings in the changed files. I didn't run integration tests.

**Blocker**

1. **The branch is behind `origin/main` and conflicts in `src/lib/refunds/refund-order.ts`.**
   - `origin/main` has PR #39 (lead refunds), which added `lockEventScope` and `readRefundAccess(..., lock=true)` to `refundOrder`. That change already takes `FOR SHARE OF e` before the idempotency advisory lock. It also adds a `forbidden` failure code, a `src/routes/refunds.ts` change and `src/lead-refunds.integration.test.ts`.
   - This branch's `refundOrder` (about lines 189-197) adds its own `FOR SHARE OF e` after the advisory lock. The merge-base diff shows the same file is changed in both, and `git merge-tree` reports a conflict.
   - The lock order stays consistent (scope, then event share, then advisory lock, then order, then tickets). So after merging, drop the second `FOR SHARE OF e` and keep `SELECT status FROM orders WHERE id = … FOR UPDATE`.
   - `git diff origin/main` currently shows the lead-refunds test file as deleted, which is just the branch being stale. Merge `origin/main` and re-run typecheck and the refund tests.

**Uncertainty for the parent**

2. **Free orders get a 0-amount `refund` ledger entry and an `order.refunded` webhook (`events.ts` ~L378-387 via `writeRefund`).**
   - SPEC L189 says "refunds every one of them **that was paid for** (with ledger entries and `order.refunded` webhooks)". A strict reading gives free orders no ledger entry and no webhook.
   - The ledger summary balances either way. The risk is a hidden test that counts ledger entries or deliveries for a free order. Your brief says "0 for free orders", which fits both readings, so please confirm the intent.
   - Regular `refundOrder` already writes 0-amount entries, so the code is consistent with itself. It is still a risk if the hidden suite reads the spec literally.
   - If you want zero entries and zero webhooks, skip `writeRefund`'s ledger and webhook writes when `amountCents === 0`. The tickets and the `refunded` status still apply. Either way, record the choice in `DECISIONS.md`.

**Suggestions**

3. **`cancelEvent` is quadratic in orders × tickets (`events.ts` ~L378-386).** It runs `tickets.filter(t => t.order_id === order.id)` once per order, then makes about 7 statements per order, all while holding every lock for the whole event. A very large event would stall pay, refund and check-in for a long time, and the filtering itself is O(n²). Group the tickets once into a `Map<orderId, tickets[]>`. A hackathon-sized event won't hit this.

4. **Add the comps-import path to ADR 0004.** The CSV import isn't implemented yet. Comps are created with `order_id` NULL, so only the event lock and the ticket-type locks protect them from a concurrent cancel. When #… (import) lands, it must take `FOR SHARE` on the event and then lock ticket types in id order. Otherwise a comp created mid-cancel stays `valid`, or the `sold` counter drifts. Add a line to the ADR's "Consequences" so the import author sees it.

5. **Some `src/event-cancel.integration.test.ts` scenarios are missing.**
   - **No overdue pending order.** The spec'd `expired` outcome isn't covered. It would need a short `ORDER_HOLD_SECONDS`, or a row updated through `psql`.
   - **No multi-ticket-type event.** This would exercise the id-ordered locking and the `held` release across types, including a pending order with items on two types.
   - **No check-in race.** A check-in racing a cancel should end `ticket_void` or `checked_in` with a refund. The ticket must end `void` either way, and the ledger must still balance.
   - **The ADR's `40P01` scenario isn't deterministic.** A refund's promotion creating a pending order while the cancel waits on ticket types is only covered by the probabilistic Promise.all test at ~L280. A deterministic version would use `holdRowLock("ticket_types")`, a refund and a waitlisted user, as `cancelAhead` already does.
   - **The webhook test doesn't assert order.** The `event.cancelled` delivery must come after every `order.refunded`. Compare `created_at` or the delivery ids.
   - **Timing and docker dependency.** `cancelAhead` relies on `Bun.sleep(400)` and docker `psql`. That is acceptable, but it may flake on a loaded runner. Poll `pg_locks` or `pg_stat_activity` for the waiter instead.

**Checked and found fine**
- The lock order is consistent across pay, refund, cancel-order, create-order, waitlist join and the sweep. A cancel's NO KEY UPDATE on the event doesn't block a Promotion's KEY SHARE foreign-key check.
- Check-in stays safe without the event lock. It is one conditional update, and cancel locks tickets last. A check-in that loses gets `ticket_void`.
- The `sold` and `held` decrements are guarded and group correctly by type, with unit counts matching the tickets and items released.
- Ledger and webhook semantics are fine. Each paid or partially refunded order gets one refund entry and one webhook. `ticket_ids` are in id order and include checked-in tickets. Comps get no ledger entry. `event.cancelled` is queued last.
- Error codes and check precedence are unchanged: not-found first, then `event_cancelled`. `refundOrder`, `payOrder` and `cancelOrder` keep their results. A pay or refund that waits behind a cancel now ends in 409.
