# OpenCode subagent · Review refunds/ledger diff

- Model: `claude-sonnet-5-5`
- Directory: `/Users/main/Code/antler-hackathon-2026/gatehouse-wt/10-refunds-ledger`

### 👤 User · 19:31:35Z

You are a subagent spawned by another session.
Review the diff `git diff origin/08-webhooks...HEAD` in /Users/main/Code/antler-hackathon-2026/gatehouse-wt/10-refunds-ledger (branch 10-refunds-ledger). It adds refunds (`POST /api/orgs/:orgId/orders/:orderId/refunds`) and the org ledger (`GET /api/orgs/:orgId/ledger`) to a hackathon ticketing API graded by a hidden test suite against SPEC.md (see "API: refunds, ledger and waitlist" section and the error/precedence rules near the top; also SPEC-ADDENDUM-A.md for Leads). Repo rules are in AGENTS.md; decisions in DECISIONS.md (new "Refunds and ledger" section).

Focus on: correctness vs the spec, concurrency/locking (deadlocks with pay-order.ts, expire_overdue_orders in db/schema/functions/orders.sql), idempotency behaviour (compare src/lib/orders/create-order.ts), status-code precedence (401→404→403→400→409), 500s on malformed input, ledger summary/pagination correctness, and missing tests. Do not edit files. Do not run docker or the integration suite (it's already running). Return a concise list of concrete findings ordered by severity, each with file:line and a suggested fix; skip nitpicks.

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/10-refunds-ledger && git diff origin/08-webhooks...HEAD --stat && git diff origin/08-webhooks...HEAD -- . ':!*.test.ts' | head -1200
```

<details><summary>Tool result</summary>

```
DECISIONS.md                    |  12 +-
 src/app.ts                      |   2 +
 src/ledger.integration.test.ts  | 155 +++++++++++++++
 src/lib/events/scope.ts         |  20 ++
 src/lib/ledger/ledger.ts        |  75 ++++++++
 src/lib/refunds/refund-order.ts | 190 +++++++++++++++++++
 src/refunds.integration.test.ts | 409 ++++++++++++++++++++++++++++++++++++++++
 src/routes/refunds.ts           |  79 ++++++++
 src/test/refunds.ts             |  79 ++++++++
 9 files changed, 1020 insertions(+), 1 deletion(-)
diff --git a/DECISIONS.md b/DECISIONS.md
index 10e51de..ffe3787 100644
--- a/DECISIONS.md
+++ b/DECISIONS.md
@@ -41,7 +41,6 @@ Judgment calls where the spec is silent. Vocabulary follows `GLOSSARY.md`.
 - **Expiring overdue orders skips ones another transaction has locked** (`SKIP LOCKED`). Waiting could deadlock with a payment, which locks its order before the ticket types. The cost is a rare false `sold_out` while an overdue order is being paid (that payment fails, and the next claim releases it). Quantity edits release overdue holds first too, so `quantity_below_sold` counts only real Holds.
 - **Free orders fire `order.paid`**, including free orders created by Promotion.
 - **Promotion ignores the buyer's other orders.** If the first person in line already has a pending order for that ticket type, they are still promoted and get a second order. Their place in line is what counts.
-- **Refunding $0 tickets is allowed.** It voids the tickets, releases the units, and writes a `refund` ledger entry of 0, because each refund writes one entry.
 - **Payment checks run 401 → 404 → 403 → 400 (`invalid_card`) → 409 (`invalid_order_state`) → 402 (`payment_declined`).** The spec doesn't place 402; the order's state is checked before the card is charged, so a declined card on a paid or overdue order is 409.
 - **`card_number` must be exactly one of the two spec cards.** Anything else is 400 `invalid_card`: spaces, a number instead of a string, `null`, a missing field, and any parseable body without one (no body, `[]`, a bare string). Only malformed JSON is 400 `validation_error`.
 - **Paying needs the event to be published.** An order of a cancelled event is 409 `invalid_order_state`, checked in the same conditional transition. Pay locks only the order row, so cancelling an event must lock its pending orders before collecting paid ones to refund.
@@ -52,6 +51,17 @@ Judgment calls where the spec is silent. Vocabulary follows `GLOSSARY.md`.
 - **Tickets are inserted in batches of 5,000** in the order's transaction, so the largest order the limits allow (100 lines × 1000 units) stays under Postgres's 65,535-parameter limit.
 - **`/me/tickets` lists tickets in every status** (`valid`, `checked_in`, `void`) for every org, matched on the caller's lowercase email. `/me/orders` lists the caller's orders in every status. Org order lists include pending and expired orders too.
 
+## Refunds and ledger
+
+- **Refund objects are `{id, order_id, amount_cents, tick
… [17113 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/10-refunds-ledger && sed -n 1,110p src/lib/refunds/refund-order.ts; sed -n 60,80p src/lib/ledger/ledger.ts; grep -n -i -B3 -A40 "refund" SPEC.md | sed -n 1,260p
```

<details><summary>Tool result</summary>

```
import { createHash } from "node:crypto";
import { db } from "../../db/client.ts";
import { coveredEventsCondition, type EventScope, ledEventsCondition } from "../events/scope.ts";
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

/**
 * Whether the caller may refund the `orderId` Order of `orgId`: `not_found` unless their
 * Event Scope covers its event, `forbidden` unless it also Leads it. The one refund
 * permission check; routes call it before the body or Idempotency-Key is read.
 */
export async function refundAccess(
  scope: EventScope,
  orgId: string,
  orderId: string,
): Promise<"ok" | "not_found" | "forbidden"> {
  const sql = db();
  const [row] = await sql<{ led: boolean }[]>`
    SELECT (TRUE ${ledEventsCondition(sql, scope, "e")}) AS led
    FROM orders o JOIN events e ON e.id = o.event_id
    WHERE o.id = ${orderId} AND e.org_id = ${orgId} ${coveredEventsCondition(sql, scope, "e")}`;
  if (!row) return "not_found";
  return row.led ? "ok" : "forbidden";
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

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Refunds tickets of an Order, all or nothing, in one transaction:
 *
 * 1. A per-(user, endpoint, key) advisory lock serializes requests with the same key; a
 *    stored response for the same request is replayed, another request is a conflict.
 * 2. The order row is locked, so refunds of one order run one at a time. It must be
 *    `paid
… [17122 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/10-refunds-ledger && grep -rn "ledger_entries" src db --include=*.ts --include=*.sql | grep -v test; cat db/schema/*idempot*.sql; sed -n 1,140p src/lib/orders/pay-order.ts; grep -n -i "idempot" src/lib/orders/create-order.ts | head -30; cat src/lib/pagination.ts | head -80; cat src/db/pagination.ts; cat db/schema/*ledger*.sql
```

<details><summary>Tool result</summary>

```
src/lib/ledger/ledger.ts:41:    FROM ledger_entries l
src/lib/refunds/refund-order.ts:166:      INSERT INTO ledger_entries (org_id, order_id, type, amount_cents)
src/lib/orders/pay-order.ts:92:      INSERT INTO ledger_entries (org_id, order_id, type, amount_cents)
db/schema/09-ledger.sql:4:CREATE TABLE IF NOT EXISTS ledger_entries (
db/schema/09-ledger.sql:14:CREATE INDEX IF NOT EXISTS ledger_entries_org_page_idx ON ledger_entries (org_id, created_at, id);
db/schema/09-ledger.sql:15:CREATE INDEX IF NOT EXISTS ledger_entries_order_idx ON ledger_entries (order_id);
db/schema/09-ledger.sql:17:CREATE UNIQUE INDEX IF NOT EXISTS ledger_entries_one_payment_idx ON ledger_entries (order_id)
db/schema/09-ledger.sql:20:CREATE OR REPLACE FUNCTION ledger_entries_append_only() RETURNS trigger
db/schema/09-ledger.sql:27:CREATE OR REPLACE TRIGGER ledger_entries_append_only
db/schema/09-ledger.sql:28:  BEFORE UPDATE OR DELETE ON ledger_entries
db/schema/09-ledger.sql:29:  FOR EACH ROW EXECUTE FUNCTION ledger_entries_append_only();
-- Idempotency keys, scoped per user and endpoint. Only successful responses are stored,
-- in the same transaction as the work, so a failed request leaves its key unused.
-- `request_hash` is SHA-256 of the canonical request (target id plus normalized body).
-- `response` is the serialized body as text, so a replay is byte-identical (jsonb would
-- reorder keys).
CREATE TABLE IF NOT EXISTS idempotency_keys (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  endpoint text NOT NULL,
  key text NOT NULL,
  request_hash text NOT NULL,
  status_code integer NOT NULL,
  response text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, endpoint, key)
);

-- Databases created when `response` was jsonb.
DO $$
BEGIN
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_name = 'idempotency_keys' AND column_name = 'response') = 'jsonb' THEN
    ALTER TABLE idempotency_keys ALTER COLUMN response TYPE text USING response::text;
  END IF;
END $$;
import { db } from "../../db/client.ts";
import { cardLast4 } from "./mock-card.ts";
import {
  insertTickets,
  newTicketCode,
  ORDER_COLUMNS,
  type OrderItem,
  type OrderResponse,
  type OrderRow,
  toOrder,
} from "./orders.ts";

export type PayOrderInput = {
  orderId: string;
  /** The buyer, who is the caller; their current name becomes each Ticket's holder name. */
  buyer: { id: string; email: string; name: string };
  /** The card's processor outcome; only an approved card's last four digits reach here. */
  card: { outcome: "approved"; last4: string } | { outcome: "declined" };
};

export type PayOrderFailure = "not_found" | "invalid_order_state" | "payment_declined";

export type PayOrderResult =
  { ok: true; body: OrderResponse } | { ok: false; code: PayOrderFailure };

/** The card part of a PayOrderInput, from the raw approved card number. */
export const approvedCard = (cardNumber: string) =>
  ({ outcome: "approved", last4
… [10423 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/10-refunds-ledger && grep -rn "'void'\|cancelled" src/lib db/schema --include=*.ts --include=*.sql | grep -v test | head -30; sed -n 110,125p src/lib/refunds/refund-order.ts; cat src/lib/http/body.ts; sed -n 1,60p src/lib/events/scope.ts; git log --oneline origin/08-webhooks..HEAD
```

<details><summary>Tool result</summary>

```
src/lib/http/errors.ts:22:  event_cancelled: 409,
src/lib/refunds/refund-order.ts:135:      UPDATE tickets SET status = 'void', updated_at = now()
src/lib/refunds/refund-order.ts:154:          SELECT 1 FROM tickets t WHERE t.order_id = o.id AND t.status <> 'void'
src/lib/orders/create-order.ts:87: * works after the event is cancelled. (`createOrder` checks again under its lock.)
src/lib/orders/create-order.ts:116: * 2. The event must be published (FOR SHARE, so it can't be cancelled meanwhile).
src/lib/orders/orders.ts:6:  "pending" | "paid" | "cancelled" | "expired" | "partially_refunded" | "refunded";
src/lib/events/ticket-types.ts:124:  | { ok: false; code: "not_found" | "validation_error" | "event_cancelled" };
src/lib/events/ticket-types.ts:126:/** Adds a Ticket Type to an Event that isn't cancelled. */
src/lib/events/ticket-types.ts:139:    if (status === "cancelled") return { ok: false, code: "event_cancelled" };
src/lib/events/ticket-types.ts:158:      code: "not_found" | "validation_error" | "event_cancelled" | "quantity_below_sold";
src/lib/events/ticket-types.ts:186:    if (status === "cancelled") return { ok: false, code: "event_cancelled" };
src/lib/events/events.ts:7:export type EventStatus = "draft" | "published" | "cancelled";
src/lib/events/events.ts:153:  | { ok: false; code: ScheduleFailure | "not_found" | "event_cancelled" };
src/lib/events/events.ts:178:    if (current.status === "cancelled") return { ok: false, code: "event_cancelled" };
src/lib/events/events.ts:199:  | { ok: false; code: "not_found" | "event_cancelled" | "no_ticket_types" };
src/lib/events/events.ts:212:    if (current.status === "cancelled") return { ok: false, code: "event_cancelled" };
src/lib/events/events.ts:227:  { ok: true; event: Event } | { ok: false; code: "not_found" | "event_cancelled" };
src/lib/events/events.ts:230: * Cancels a draft or published Event, permanently. A second cancel is `event_cancelled`.
src/lib/events/events.ts:233: * `event.cancelled`) joins this transaction once orders, tickets and webhooks exist.
src/lib/events/events.ts:238:      UPDATE events SET status = 'cancelled', updated_at = now()
src/lib/events/events.ts:239:      WHERE id = ${eventId} AND org_id = ${orgId} AND status <> 'cancelled'
src/lib/events/events.ts:243:    return { ok: false, code: exists ? "event_cancelled" : "not_found" };
src/lib/events/events.ts:269:/** A published Event, or null for drafts, cancelled and unknown Events. */
src/lib/webhooks/webhooks.ts:12:  "event.cancelled",
db/schema/04-events.sql:13:  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled')),
db/schema/07-tickets.sql:12:  status text NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'checked_in', 'void')),
db/schema/functions/orders.sql:7:-- deadlock. Orders are taken with SKIP LOCKED: one being paid or cancelled right now is
db/schema/06-orders.sql:2:-- it is paid, cancelled or expired (ADR 0001). total_cents is bigint: price × quantity
db/schema/
… [5813 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/10-refunds-ledger && sed -n 55,140p src/lib/orders/create-order.ts; grep -n -B5 -A40 "idempotency" src/routes/orders.ts | head -120; grep -n "idSchema\|parseId" -A6 src/lib/validation.ts | head -30; sed -n 1,40p db/schema/functions/orders.sql
```

<details><summary>Tool result</summary>

```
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
 *    conditional updates in id order. A $0 order goes straight to `sold`, gets tickets
 *    and queues `order.paid`.
 * 5. The response is stored under the key in the same transaction, so failures (which
 *    return before anything is written) never use up a key.
 */
export async function createOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
  const merged = mergeLines(input.lines);
  const hash = requestHash(input.eventId, merged);
  const holdSeconds = config().ORDER_HOLD_SECONDS;


… [6707 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/10-refunds-ledger && cat src/db/client.ts | head -60; grep -n "price_cents\|total_cents" db/schema/0[67]*.sql; sed -n 1,60p src/ledger.integration.test.ts
```

<details><summary>Tool result</summary>

```
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { config } from "../config.ts";

export type Sql = postgres.Sql;

let instance: Sql | undefined;

/** The shared connection pool. Timestamps come back as `Date`, money as `number`. */
export function db(): Sql {
  if (instance) return instance;
  const env = config();
  instance = postgres({
    host: env.DATABASE_HOST,
    port: env.DATABASE_PORT,
    database: env.DATABASE_NAME,
    username: env.DATABASE_USER,
    password: [redacted], "utf8").trim(),
    max: 20,
    onnotice: () => {},
    types: {
      // bigint (e.g. COUNT, or SUM of an integer cents column) as a JS number. SUM of a
      // bigint column is numeric: cast it with ::bigint. Never silently lose precision.
      bigint: {
        to: 20,
        from: [20],
        serialize: (value: number) => String(value),
        parse: (value: string) => {
          const parsed = Number(value);
          if (!Number.isSafeInteger(parsed)) throw new Error("bigint exceeds 2^53");
          return parsed;
        },
      },
    },
  });
  return instance;
}
db/schema/06-orders.sql:2:-- it is paid, cancelled or expired (ADR 0001). total_cents is bigint: price × quantity
db/schema/06-orders.sql:10:  total_cents bigint NOT NULL CHECK (total_cents >= 0),
db/schema/06-orders.sql:32:  unit_price_cents integer NOT NULL CHECK (unit_price_cents >= 0),
db/schema/07-tickets.sql:2:-- 144 random bits, base64url. `price_cents` is the unit price the order locked in.
db/schema/07-tickets.sql:11:  price_cents integer NOT NULL CHECK (price_cents >= 0),
import { describe, expect, it } from "vitest";
import { registeredUser } from "./test/auth.ts";
import { api } from "./test/http.ts";
import { createdOrderId, GOOD_CARD, oneLine, onSale, orderBody, payOrder } from "./test/orders.ts";
import { addMember } from "./test/orgs.ts";
import { idsOf, ledger, ledgerBody, paidOrder, paidSale, refund } from "./test/refunds.ts";

describe("GET /orgs/{orgId}/ledger", () => {
  it("lists a payment entry for the total and a refund entry for each refund", async () => {
    const sale = await paidSale({ price_cents: 1250 }, 3);
    const [first, second] = idsOf(sale.tickets);
    await refund(sale.orgId, sale.order.id, sale.owner.token, { ticket_ids: [first] });
    await refund(sale.orgId, sale.order.id, sale.owner.token, { ticket_ids: [second] });

    const response = await ledger(sale.orgId, sale.owner.token);

    expect(response.status).toBe(200);
    const body = ledgerBody.parse(response.body);
    expect(body.items).toMatchObject([
      { org_id: sale.orgId, order_id: sale.order.id, type: "payment", amount_cents: 3750 },
      { order_id: sale.order.id, type: "refund", amount_cents: 1250 },
      { order_id: sale.order.id, type: "refund", amount_cents: 1250 },
    ]);
    for (const entry of body.items) expect(entry.created_at).toMatch(/Z$/);
    expect(body.next_cursor).toBeNull();
    expect(body.summary)
… [1474 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/10-refunds-ledger && grep -n "^\s*\(it\|describe\)(" src/refunds.integration.test.ts src/ledger.integration.test.ts
```

<details><summary>Tool result</summary>

```
src/refunds.integration.test.ts:39:describe("POST /orgs/{orgId}/orders/{orderId}/refunds", () => {
src/refunds.integration.test.ts:40:  it("voids the given tickets, releases their units and partially refunds the order", async () => {
src/refunds.integration.test.ts:66:  it("refunds the order fully once every ticket is void, and then refuses it", async () => {
src/refunds.integration.test.ts:87:  it("is 409 invalid_order_state for an order that isn't paid", async () => {
src/refunds.integration.test.ts:104:  it("is 400 for a ticket of another order, and refunds nothing", async () => {
src/refunds.integration.test.ts:125:  it("is 409 already_refunded for a void ticket, and refunds nothing", async () => {
src/refunds.integration.test.ts:142:  it("refunds $0 tickets with a 0-cent refund entry", async () => {
src/refunds.integration.test.ts:161:  it("treats a repeated ticket id as one ticket", async () => {
src/refunds.integration.test.ts:176:  it("rejects a malformed body with 400", async () => {
src/refunds.integration.test.ts:185:  describe("access", () => {
src/refunds.integration.test.ts:186:    it("is 401 without a token", async () => {
src/refunds.integration.test.ts:194:    it("is 404 for a non-member, an unknown order, or another org's order", async () => {
src/refunds.integration.test.ts:213:    it("is 403 for staff, before the body or key is checked", async () => {
src/refunds.integration.test.ts:230:  describe("Idempotency-Key", () => {
src/refunds.integration.test.ts:231:    it("is required", async () => {
src/refunds.integration.test.ts:246:    it("replays the original response byte for byte and never refunds twice", async () => {
src/refunds.integration.test.ts:272:    it("is 409 idempotency_conflict for other tickets or another order", async () => {
src/refunds.integration.test.ts:301:    it("isn't used up by a failed request, and is separate from order keys", async () => {
src/refunds.integration.test.ts:338:    it("refunds once for concurrent requests with the same key", async () => {
src/refunds.integration.test.ts:356:  it("refunds a ticket once when different keys race for it", async () => {
src/refunds.integration.test.ts:385:  it("fires once per refund with the refund and the order, without ticket codes", async () => {
src/ledger.integration.test.ts:8:describe("GET /orgs/{orgId}/ledger", () => {
src/ledger.integration.test.ts:9:  it("lists a payment entry for the total and a refund entry for each refund", async () => {
src/ledger.integration.test.ts:29:  it("writes nothing for a free order", async () => {
src/ledger.integration.test.ts:36:  it("pages oldest first, with a summary of the whole org on every page", async () => {
src/ledger.integration.test.ts:58:  it("rejects a bad limit or a cursor from another list", async () => {
src/ledger.integration.test.ts:74:  it("covers only this org", async () => {
src/ledger.integration.test.ts:84:  it("is 401 without a token, 404 for non-members and 403 for staff", async () => {
src/ledg
… [94 more characters truncated]
```

</details>

### 🤖 Assistant · 19:32:24Z

**Review of `origin/08-webhooks...HEAD` (refunds and ledger)**

I found no blockers. The refund logic and locking look sound. I only read the code. I did not run docker or the integration suite.

**Suggestions, in rough severity order**

1. **Response `ticket_ids` are sorted, not in request order.** (`src/lib/refunds/refund-order.ts:~96`, the `toSorted(byId)` that builds `ticketIds`, and the `ticket_ids: ticketIds` field in the response body)
   - The same sorted array is used for the hash, the SQL, and the response. A hidden test that sends `[t2, t1]` and checks `refund.ticket_ids` with `toEqual` in request order would fail. Tickets are random UUIDs, so the sorted order rarely matches the order sent.
   - Fix: keep a deduped, lowercased list in request order for the response. Use the sorted copy only for the hash and the lock order. The replay still returns the stored JSON unchanged.

2. **The state check runs before the ticket-id checks, which departs from the 400 → 409 precedence.** (`src/lib/refunds/refund-order.ts:~118-127`, DECISIONS.md "Check order for refunds")
   - Two cases follow from this:
     - An empty `ticket_ids`, or a non-UUID id, on a pending or refunded order returns 409 `invalid_order_state`. The spec's precedence says 400.
     - Refunding the last remaining ticket again returns `invalid_order_state`, not `already_refunded`. This happens because the order is already `refunded`.
   - The choice is defensible, and a pending order has no tickets for a test to send. But it is a guess against the hidden suite.
   - Fix: if you want a hedge, validate empty and malformed ids (pure shape checks) before the state check. Keep the "ticket belongs to this order" check after the state check. The pending-order case would still get 409, which a test must produce with fake ids. Either way, the DECISIONS.md entry is already honest about the order.
   - I'd flag this for the parent as spec uncertainty, not a defect.

3. **The ledger query joins `orders` and `events` and scans the whole org twice, even for an Owner.** (`src/lib/ledger/ledger.ts:~39-52`)
   - The `inScope()` fragment is used for both `totals` and `entries`. For an Owner (`scope.led === "all"`), `ledEventsCondition` adds nothing, so the joins to `orders` and `events` do nothing.
   - The spec's performance test runs the ledger on an org with 5,000 entries at 50 concurrent clients, and each request does a full `totals` aggregate over those rows plus two joins. This is probably fine, but it sits on a hot path.
   - Fix: when `scope.led === "all"`, build the fragment as `FROM ledger_entries l WHERE l.org_id = …` with no joins. The `(org_id, created_at, id)` index then serves the page.

4. **A page could miss an entry that commits late.** (`src/lib/ledger/ledger.ts`, `created_at = now()` default in `db/schema/09-ledger.sql`)
   - `created_at` is the transaction start time. A refund or payment that commits after a later-starting transaction can get a `created_at` earlier than entries a client has already paged past.
   - This only matters for paging during concurrent writes. The summary and the concurrency test are unaffected.
   - Fix: leave it, or note it in DECISIONS.md. No change is needed for the spec.

5. **Missing tests.**
   - A refund racing a payment or `expire_overdue_orders` on the same event. The lock order is correct on paper:
     - Refund locks the order, then its tickets, then ticket types in id order.
     - Pay locks the order, then ticket types in id order.
     - Expiry locks ticket types, then takes orders with `SKIP LOCKED`.
   - A refund body of non-UUID ids, an oversized `ticket_ids`, or non-array input on a paid order. These return 400 by code reading, but no test covers them.
   - `ticket_checked_in` can't be tested until check-in exists (#12 or later). Add the test then.

**Checked and fine**
- No deadlock between refund, pay, expiry and create-order. Refund's order lock comes before everything else. Expiry never waits on an order row.
- Same-key concurrency is handled by the advisory lock plus the idempotency row inserted in the same transaction. Failures don't consume the key, as in `create-order.ts`. A replay returns the stored 201 even after the order's state has changed.
- 401 → 404 → 403 runs before the header and body are read. `refundAccess` returns 404 for cross-org or unknown orders and 403 for Staff. Malformed JSON and bad types return 400.
- Money columns are bigint cast to numbers by the `db()` client, so `summary` returns numbers. Ledger rows are only inserted, and a DB trigger blocks updates and deletes.
- The `LEFT JOIN entries ON TRUE` handles an empty ledger. The null-id filter and `buildPage` with `limit + 1` are correct.

**Questions for the parent**
- **Event cancellation (#future):** the spec says `refunded_cents` includes tickets voided by event cancellation. It must write `refund` ledger entries per order. DECISIONS.md line 62 says it writes none. Please check this against the cancel-event ticket, because the hidden "ledger balance" test depends on it.
- **Leads (Addendum A):** `ledEventsCondition` and `leadsAnywhere` are in place, but `team_id` doesn't exist yet. #25 must make `refundAccess` and `readLedger` cover Leads of the order's event and Leads' ledger scope.
