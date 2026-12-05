# OpenCode subagent · Audit DECISIONS orders part

- Model: `gpt-6.1-sol`
- Directory: `/Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs`

### 👤 User · 20:29:31Z

You are a subagent spawned by another session.
Read-only audit. Repo: /Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs (branch 17-docs, up to date with origin/main). Do NOT edit files, commit, or run docker.

Task: check each bullet of DECISIONS.md sections "Stack", "Pagination", "Inventory and orders", "Refunds and ledger", "Waitlist", "Tickets", plus docs/adr/0001-inventory-enforced-by-database.md and docs/adr/0002-webhook-queue-table.md, against the actual code (src/, db/schema/). Find claims that are false, stale or contradicted by the code (wrong function/file names, wrong object shapes, wrong check order, behaviour that changed, things described that don't exist). Also note important judgment calls clearly implemented in code with no DECISIONS bullet (only significant ones).

Context: PR #44 (branch origin/13-event-cancel, not yet merged) implements the event cancellation cascade and adds its own DECISIONS bullets and docs/adr/0004-event-lock-first.md. Treat its changes as forthcoming: don't flag things that #44 fixes; but DO flag anything in the sections above that will contradict #44 after it merges (check with `git diff origin/main...origin/13-event-cancel`).

Output (concise, no transcript): a list of findings, each with: DECISIONS/ADR line number, the claim, what the code actually does (file:line), and a proposed replacement sentence in the same terse style. Then a short list of missing bullets (if any) with proposed text. If a section is fully accurate, say so in one line.

**Tool call: `read`**

```json
{
  "path": "DECISIONS.md"
}
```

<details><summary>Tool result</summary>

```
Read file DECISIONS.md, lines 1-188
1: # Decisions
2: 
3: Judgment calls where the spec is silent. Vocabulary follows `GLOSSARY.md`.
4: 
5: ## Stack
6: 
7: - Architecture decisions with real trade-offs are recorded as ADRs in `docs/adr/`.
8: - **HTTP on Hono, running on Bun.** It keeps handlers as plain `Request` → `Response` functions. Auth, the org-access check, body limits and error mapping each live in one middleware, which keeps the 401 → 404 → 403 → 400 → 409 order in one place. We considered plain `Bun.serve` routes; it's the same speed but needs more hand-written wiring.
9: 
10: - **No database credential in the repo.** A one-shot `secrets` service writes a random Postgres password into a volume on first boot; Postgres and the API read it from there. `down -v` discards it with the data.
11: - **The schema is declarative and runs on every boot.** Files in `db/schema/` (by name, then `functions/`) are applied in one transaction under an advisory lock, so each file must be idempotent (`IF NOT EXISTS`, `CREATE OR REPLACE`). There is no migration history table.
12: - **IDs are UUIDv4** from `gen_random_uuid()` (122 random bits).
13: - **Client errors raised by Hono itself keep their status** (401, 403, 404, 413, 429 map to the spec's code for that status); any other 4xx becomes 400 `validation_error`.
14: - **Unexpected errors return 500 with code `internal_error`.** The spec lists no 500 code; the body still uses the error format and never includes internals. The log line records only the error's name and SQLSTATE, never its message.
15: - **JSON bodies are capped at 1 MiB** (413 `payload_too_large`). Uploads have their own limits.
16: - **Malformed input that reaches SQL is a 400.** Postgres data exceptions (SQLSTATE class 22) map to `validation_error`. Path IDs that aren't UUIDs give 404, since they can't name anything. That check runs after authentication and before any SQL, so a bad ID without a token is still 401.
17: - **Path IDs are case-insensitive.** Every path ID goes through `parseId()`, which returns the lowercase UUID (or null, for a 404) before any lookup, comparison or cursor scope uses it.
18: 
19: ## Pagination
20: 
21: - **Lists are ordered by `(created_at, id)`.** The cursor is the last item's key plus the list it came from (endpoint and tenant), HMAC-SHA256-signed with a server key stored in the database (so cursors survive restarts), and a cursor that fails the signature check, or came from a different list, gives 400 `validation_error`.
22: - **`limit` must be a plain integer.** Values like `1.5`, `1e3` or `abc` give 400 `validation_error`, like `limit < 1`.
23: 
24: ## Inventory and orders
25: 
26: - **Prices are locked in when the order is created.** Each Order Item stores `unit_price_cents` at creation, and payment charges exactly the `total_cents` returned then, even if the Ticket Type's price changed during the Hold. Each Ticket copies its item's price, and refunds add up those Ticket prices.
27: - **Holds are enfor
… [37571 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cat docs/adr/000{1,2}*; git diff origin/main...origin/13-event-cancel --stat; find src db/schema -type f | sort
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
# Inventory is enforced by the database

Overselling is the most expensive bug in scoring, and the tests hit order creation concurrently. Each **Ticket Type** therefore keeps two counters, `sold` (**Tickets** that aren't **Void**, **Complimentary Tickets** included) and `held` (units in **Holds**), and these counters are what enforce inventory. Claiming units is one conditional statement per **Order Item**, `UPDATE … SET held = held + n WHERE sold + held + n <= quantity`. All items are claimed in one transaction, and if any claim updates zero rows, the transaction rolls back with `sold_out`.

The counters change only in the same transaction as the status change that justifies them:

| Change | `held` | `sold` |
| --- | --- | --- |
| Order created (or Promotion) | + n | |
| Order paid | − n | + n |
| Order cancelled or expired (Release) | − n | |
| Ticket refunded or voided by event cancellation | | − 1 |
| Complimentary import | | + n |

A free order goes straight to `sold`. Quantity edits check `quantity >= sold + held` (`quantity_below_sold`).

**Expiry before claims.** The `held` counter doesn't drop by itself when `expires_at` passes. Order creation, joining the waitlist and ticket type reads therefore first expire that event's overdue pending orders, in the same transaction and before claiming, through the plpgsql `expire_overdue_orders(event_id)`. It locks all of the event's ticket types in ascending id order before touching anything, because an overdue order can hold types the caller isn't claiming, and it takes orders with `SKIP LOCKED` so it never waits on a payment or cancellation in progress. A background sweeper does the same for ticket types nobody is reading. So the counter equals the glossary's Hold whenever it's used for a decision.

## Considered Options

- **No counters: lock the ticket type row with `SELECT … FOR UPDATE`, then count tickets and unexpired pending items.** Correct, and expiry would be automatic, but every claim runs aggregate queries while holding the lock. The conditional `UPDATE` also locks the row, but only for one statement.
- **SERIALIZABLE transactions with retries.** Correct, but under 50 concurrent buyers the retry storms threaten the p95 latency target.

## Consequences

- A **Release** and the **Promotion** it triggers happen in one transaction. The unit goes from the old **Order**'s Hold straight to the promoted Order's Hold and is never available to a concurrent buyer.
- Every path that changes several Ticket Types locks them in ascending id order (order creation locks all of the event's types up front), so concurrent orders, expiry and the sweeper can't deadlock.
# Webhooks go through a queue table

The spec requires exactly one **Delivery** per occurrence and subscribed **Webhook**, "even under concurrency and across a restart", and delivery must never slow down or fail the request that caused it. So the Delivery row is inserted **in the same transaction** as the action that causes it (payment, refu
… [4970 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
git diff origin/main...origin/13-event-cancel -- DECISIONS.md docs/adr/0004-event-lock-first.md; cat src/lib/orders/create-order.ts src/lib/orders/orders.ts src/lib/orders/order-views.ts
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
diff --git a/DECISIONS.md b/DECISIONS.md
index fe45d86..3518c4b 100644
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
 - **A sweeper expires overdue orders every second**, one Event per transaction through `expire_overdue_orders`, so Holds come back (and, later, the Waitlist moves) even when nobody reads or buys. A sweep that runs long is skipped, not overlapped.
-- **Cancel checks run 401 → 404 → 403 → 409 (`invalid_order_state`)** and return `200 {order}`, without tickets (a pending order has none). Cancelling locks the order row before its ticket types, the same lock order as payment, so a cancel racing a payment or another cancel settles one way. A free order is `paid` a
… [15441 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cat src/app.ts src/lib/http/errors.ts src/lib/pagination.ts src/routes/orders.ts src/lib/waitlist/waitlist.ts db/schema/functions/waitlist.sql
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
import type { Context } from "hono";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import type { ErrorCode } from "./lib/http/errors.ts";
import { ApiError, ERROR_STATUS, errorBody } from "./lib/http/errors.ts";
import { requireAuth } from "./lib/http/require-auth.ts";
import { requireMember } from "./lib/http/require-member.ts";
import { attendeeRoutes } from "./routes/attendees.ts";
import { authRoutes } from "./routes/auth.ts";
import { orgCoverRoutes, publicCoverRoutes } from "./routes/covers.ts";
import { orgEventRoutes } from "./routes/events.ts";
import { healthRoutes } from "./routes/health.ts";
import { orderRoutes } from "./routes/orders.ts";
import { orgOrderRoutes } from "./routes/org-orders.ts";
import { orgRoutes } from "./routes/orgs.ts";
import { publicEventRoutes } from "./routes/public-events.ts";
import { refundRoutes } from "./routes/refunds.ts";
import { teamRoutes } from "./routes/teams.ts";
import { ticketTypeRoutes } from "./routes/ticket-types.ts";
import { waitlistRoutes } from "./routes/waitlist.ts";
import { webhookRoutes } from "./routes/webhooks.ts";

type DriverError = Error & { code?: unknown };

/** Postgres data exceptions (SQLSTATE class 22: bad uuid text, out of range, too long). */
function isPostgresDataException(error: DriverError): boolean {
  return (
    error.name === "PostgresError" && typeof error.code === "string" && error.code.startsWith("22")
  );
}

/** The spec's code for a client error Hono raises itself. Any other 4xx becomes 400. */
function codeForHonoStatus(status: number): ErrorCode {
  switch (status) {
    case 401:
      return "unauthenticated";
    case 403:
      return "forbidden";
    case 404:
      return "not_found";
    case 413:
      return "payload_too_large";
    case 429:
      return "rate_limited";
    default:
      return "validation_error";
  }
}

function logError(c: Context, msg: string, error: DriverError): void {
  // Log only the error's kind: free-form messages can carry user data or secrets.
  console.error(
    JSON.stringify({
      level: "error",
      msg,
      method: c.req.method,
      path: c.req.routePath,
      error: error instanceof Error ? error.name : typeof error,
      code: typeof error.code === "string" ? error.code : undefined,
    }),
  );
}

/** Builds the HTTP app. Every non-2xx response uses the spec's error body. */
export function createApp(): Hono {
  const app = new Hono();

  // nosniff matters most for uploaded covers; cross-origin reads stay allowed for embedding.
  app.use("*", secureHeaders({ crossOriginResourcePolicy: false }));
  app.route("/api", healthRoutes);
  app.route("/api", authRoutes);
  // Everything under /api/orgs needs a token, and everything inside one org needs
  // membership (404 otherwise), whichever route file defines it. In Hono `/x/*` also
  // matches `/x`, so these cover the bare paths too.
  app.use("/api/orgs/*", re
… [16251 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cat src/lib/refunds/refund-order.ts src/routes/refunds.ts src/lib/checkin/check-in.ts db/schema/functions/orders.sql; cat src/lib/orders/create-order.ts
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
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
function requestHash(orderId: string, ticketIds: readonly string[]):
… [17136 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cat src/lib/checkin/check-in.ts src/lib/checkin/import-attendees.ts src/routes/attendees.ts src/lib/csv.ts
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
import { db } from "../../db/client.ts";
import { type Ticket, TICKET_COLUMNS, type TicketRow, toTicket } from "../orders/orders.ts";

export type CheckInInput = { orgId: string; eventId: string; code: string };

export type CheckInFailure = "not_found" | "already_checked_in" | "ticket_void";

export type CheckInResult = { ok: true; ticket: Ticket } | { ok: false; code: CheckInFailure };

/**
 * Checks in the Event's Ticket with this code, exactly once, in one transaction:
 *
 * 1. The conditional transition `valid → checked_in` (`WHERE status = 'valid'`) is the
 *    guard. Concurrent scans of one code queue on the row lock; the first commits, and the
 *    others re-check the condition, match nothing and fall through to step 2.
 * 2. With no match, the Ticket's current status picks the failure: a code that names no
 *    Ticket of this Event is `not_found`, otherwise `already_checked_in` or `ticket_void`.
 * 3. `ticket.checked_in` is queued for the org's Webhooks in the same transaction
 *    (ADR 0002), with the Ticket but not its code.
 */
export async function checkInTicket(input: CheckInInput): Promise<CheckInResult> {
  return db().begin(async (tx): Promise<CheckInResult> => {
    const [row] = await tx<TicketRow[]>`
      UPDATE tickets SET status = 'checked_in', checked_in_at = now(), updated_at = now()
      WHERE code = ${input.code} AND event_id = ${input.eventId} AND status = 'valid'
      RETURNING ${tx(TICKET_COLUMNS)}`;
    if (!row) {
      const [current] = await tx<{ status: Ticket["status"] }[]>`
        SELECT status FROM tickets WHERE code = ${input.code} AND event_id = ${input.eventId}`;
      if (!current) return { ok: false, code: "not_found" };
      return { ok: false, code: current.status === "void" ? "ticket_void" : "already_checked_in" };
    }
    const ticket = toTicket(row);
    const { code: _code, ...withoutCode } = ticket;
    await tx`SELECT enqueue_webhook_deliveries(${input.orgId}, ${input.eventId},
      'ticket.checked_in', ${tx.json({ ticket: withoutCode })})`;
    return { ok: true, ticket };
  });
}
import { db } from "../../db/client.ts";
import { parseCsv } from "../csv.ts";
import { insertTickets, type NewTicket, newTicketCode } from "../orders/orders.ts";
import { emailSchema, nameSchema } from "../validation.ts";

/** Largest import file: 1 MB (1,048,576 bytes). */
export const MAX_IMPORT_BYTES = 1_048_576;

/** Most data rows one import may have. */
export const MAX_IMPORT_ROWS = 1000;

/** A data row that passed the checks needing no database: a Holder and a ticket type name. */
export type AttendeeRow = { row: number; email: string; name: string; ticketType: string };

/** A skipped row. `row` counts data rows from 1. */
export type RowError = { row: number; reason: string };

export type ParsedAttendeeCsv = { rows: AttendeeRow[]; errors: RowError[] };

export type ParseAttendeeCsvResult =
  | { ok: true; csv: ParsedAttendeeCsv }
  | { ok: false; code: "validation_error" | "payload_too_large"; m
… [11610 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

**Analyzing state transitions**

I'm noticing some issues with state transitions, and it seems like pagination might be missing bullets by default, which could be significant. I need to make sure that there’s no contradiction in my transactions. The ADR claim appears to have a rollback when it's sold out, but it doesn't seem conditional. Hmm, it’s a bit subtle, but I think I need to keep references numbered for clarity. This feels like a cluttered puzzle!

</details>

**Tool call: `shell`**

```sh
cat src/lib/orders/expire-orders.ts src/db/migrate.ts src/lib/http/body.ts src/lib/http/upload.ts; cat db/schema/06-orders.sql db/schema/07-tickets.sql; git show origin/13-event-cancel:src/lib/refunds/refund-order.ts | nl -ba | sed -n '130,300p'; cat src/lib/webhooks/worker.ts
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
import { db } from "../../db/client.ts";

/**
 * The sweeper: expires every Event's overdue pending orders and releases their Holds,
 * so a Hold comes back even if nobody claims or reads that Event (ADR 0001). Each Event
 * runs `expire_overdue_orders` in its own transaction, so the sweep never holds more than
 * one Event's ticket types at once, and an Event that fails is logged and skipped so the
 * rest still expire. Returns how many orders it expired.
 */
export async function sweepOverdueOrders(): Promise<number> {
  const sql = db();
  const events = await sql<{ event_id: string }[]>`
    SELECT DISTINCT event_id FROM orders WHERE status = 'pending' AND expires_at <= now()`;
  let expired = 0;
  for (const { event_id } of events) {
    try {
      const [row] = await sql<{ count: number }[]>`
        SELECT expire_overdue_orders(${event_id}) AS count`;
      expired += row?.count ?? 0;
    } catch (error: unknown) {
      console.error(
        JSON.stringify({
          level: "error",
          msg: "order_sweep_failed",
          event_id,
          ...errorFields(error),
        }),
      );
    }
  }
  return expired;
}

/** What a sweep failure log says: the error's class, message and Postgres code, if any. */
export function errorFields(error: unknown): { error: string; message?: string; code?: string } {
  if (!(error instanceof Error)) return { error: typeof error };
  const code = "code" in error && typeof error.code === "string" ? error.code : undefined;
  return { error: error.name, message: error.message, ...(code ? { code } : {}) };
}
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
import type { z } from "zod";
import { ApiError } from "./errors.ts";

/** Largest JSON body accepted: 1 MiB. Uploads have their own limits. */
export const MAX_JSON_BYTES = 1_048_576;

async function readCapped(request: Request): Promise<string> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_JSON_BYTES) {
    throw new ApiE
… [16781 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cat src/lib/ledger/ledger.ts db/schema/functions/orders.sql src/lib/events/ticket-types.ts | head -260; nl -ba docs/adr/0001-inventory-enforced-by-database.md; nl -ba docs/adr/0002-webhook-queue-table.md; nl -ba src/routes/orders.ts | head -120; git show origin/13-event-cancel:src/lib/refunds/refund-order.ts | nl -ba | head -175
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
import { db } from "../../db/client.ts";
import { afterCursor, sortKey } from "../../db/pagination.ts";
import { type EventScope, leadsAnywhere, ledEventsCondition } from "../events/scope.ts";
import { buildPage, type Page, type PageRequest } from "../pagination.ts";

export type LedgerEntry = {
  id: string;
  org_id: string;
  order_id: string;
  type: "payment" | "refund";
  amount_cents: number;
  created_at: string;
};

export type LedgerSummary = { gross_cents: number; refunded_cents: number; net_cents: number };

export type LedgerPage = Page<LedgerEntry> & { summary: LedgerSummary };

type EntryRow = Omit<LedgerEntry, "created_at"> & { created_at: Date; sort_us: number };

/**
 * Whether the caller may read the ledger at all: only if they Lead somewhere (an Owner
 * Leads everything). The one ledger permission check; which entries they read is
 * `readLedger`'s scope filter.
 */
export const mayReadLedger = (scope: EventScope): boolean => leadsAnywhere(scope);

/**
 * A page of an Organization's ledger, oldest first, plus a `summary` of every entry the
 * scope may read, whatever the page: the entries of the events the caller Leads (every
 * event for an Owner). Call `mayReadLedger` first.
 */
export async function readLedger(
  scope: EventScope,
  orgId: string,
  page: PageRequest,
  cursorScope: string,
): Promise<LedgerPage> {
  const sql = db();
  // Leading everything needs no join to the events, so the org index serves the page.
  const inScope = () =>
    scope.led === "all"
      ? sql`FROM ledger_entries l WHERE l.org_id = ${orgId}`
      : sql`
          FROM ledger_entries l
          JOIN orders o ON o.id = l.order_id
          JOIN events e ON e.id = o.event_id
          WHERE l.org_id = ${orgId} ${ledEventsCondition(sql, scope, "e")}`;

  // One statement, so the summary and the page read the same snapshot.
  const rows = await sql<(EntryRow & { gross: number; refunded: number })[]>`
    WITH totals AS (
      SELECT coalesce(sum(l.amount_cents) FILTER (WHERE l.type = 'payment'), 0)::bigint AS gross,
        coalesce(sum(l.amount_cents) FILTER (WHERE l.type = 'refund'), 0)::bigint AS refunded
      ${inScope()}
    ), entries AS (
      SELECT l.id, l.org_id, l.order_id, l.type, l.amount_cents, l.created_at,
        ${sortKey(sql, "l.created_at")}
      ${inScope()} ${afterCursor(sql, page.after, "l")}
      ORDER BY l.created_at, l.id
      LIMIT ${page.limit + 1}
    )
    SELECT entries.*, totals.gross, totals.refunded
    FROM totals LEFT JOIN entries ON TRUE
    ORDER BY entries.created_at, entries.id`;
  const [first] = rows;
  const gross = first?.gross ?? 0;
  const refunded = first?.refunded ?? 0;
  const entries = rows.filter((row) => row.id !== null);
  const built = buildPage(entries, page.limit, cursorScope);
  return {
    items: built.items.map(({ gross: _g, refunded: _r, ...entry }) => ({
      ...entry,
      created_at: entry.created_at.toISOString(),
    })),
    next_cursor: built.next_cursor,
    summa
… [16023 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

**Sorting out ledger leaks**

I’m considering how to address the ledger leaks and sort the relevant items. It seems important to clarify which objects are truly claimed as false entries. The ticket spreads need sorting too, and I want to ensure decisions shape the list correctly. I think I need to mention the sort_us leak across specific objects. Also, I wonder about the explicit order and event details—are they relevant to this? Let’s figure this out!

</details>

**Tool call: `shell`**

```sh
nl -ba src/lib/checkin/attendees.ts; nl -ba src/lib/ledger/ledger.ts | tail -30; nl -ba src/lib/orders/order-views.ts | tail -65; nl -ba src/lib/orders/orders.ts | sed -n '105,130p'; nl -ba src/lib/pagination.ts | sed -n '85,110p'; nl -ba docs/adr/0001-inventory-enforced-by-database.md; nl -ba docs/adr/0002-webhook-queue-table.md; nl -ba src/lib/waitlist/waitlist.ts | tail -30; nl -ba src/app.ts | sed -n '60,85p'; nl -ba src/lib/orders/create-order.ts | sed -n '165,205p'; nl -ba src/lib/orders/pay-order.ts | sed -n '55,125p'
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
1	import { db } from "../../db/client.ts";
     2	import { afterCursor, sortKey } from "../../db/pagination.ts";
     3	import { type Ticket, TICKET_COLUMNS, type TicketRow, toTicket } from "../orders/orders.ts";
     4	import { buildPage, type Page, type PageRequest } from "../pagination.ts";
     5	
     6	/** A LIKE pattern matching `text` as a literal substring: `\`, `%` and `_` are escaped. */
     7	export function containsPattern(text: string): string {
     8	  return `%${text.replaceAll(/[\\%_]/g, (char) => `\\${char}`)}%`;
     9	}
    10	
    11	/**
    12	 * A page of an Event's Tickets in every status, oldest first, codes included. `search`, when
    13	 * given, keeps Tickets whose holder name or email contains it, ignoring case.
    14	 */
    15	export async function listAttendees(
    16	  eventId: string,
    17	  search: string | null,
    18	  page: PageRequest,
    19	  cursorScope: string,
    20	): Promise<Page<Ticket>> {
    21	  const sql = db();
    22	  const pattern = search ? containsPattern(search) : null;
    23	  const rows = await sql<(TicketRow & { sort_us: number })[]>`
    24	    SELECT ${sql(TICKET_COLUMNS)}, ${sortKey(sql)} FROM tickets
    25	    WHERE event_id = ${eventId}
    26	      ${pattern ? sql`AND (holder_name ILIKE ${pattern} OR holder_email ILIKE ${pattern})` : sql``}
    27	      ${afterCursor(sql, page.after)}
    28	    ORDER BY created_at, id
    29	    LIMIT ${page.limit + 1}`;
    30	  const built = buildPage(rows, page.limit, cursorScope);
    31	  return { next_cursor: built.next_cursor, items: built.items.map(toTicket) };
    32	}
    50	  // One statement, so the summary and the page read the same snapshot.
    51	  const rows = await sql<(EntryRow & { gross: number; refunded: number })[]>`
    52	    WITH totals AS (
    53	      SELECT coalesce(sum(l.amount_cents) FILTER (WHERE l.type = 'payment'), 0)::bigint AS gross,
    54	        coalesce(sum(l.amount_cents) FILTER (WHERE l.type = 'refund'), 0)::bigint AS refunded
    55	      ${inScope()}
    56	    ), entries AS (
    57	      SELECT l.id, l.org_id, l.order_id, l.type, l.amount_cents, l.created_at,
    58	        ${sortKey(sql, "l.created_at")}
    59	      ${inScope()} ${afterCursor(sql, page.after, "l")}
    60	      ORDER BY l.created_at, l.id
    61	      LIMIT ${page.limit + 1}
    62	    )
    63	    SELECT entries.*, totals.gross, totals.refunded
    64	    FROM totals LEFT JOIN entries ON TRUE
    65	    ORDER BY entries.created_at, entries.id`;
    66	  const [first] = rows;
    67	  const gross = first?.gross ?? 0;
    68	  const refunded = first?.refunded ?? 0;
    69	  const entries = rows.filter((row) => row.id !== null);
    70	  const built = buildPage(entries, page.limit, cursorScope);
    71	  return {
    72	    items: built.items.map(({ gross: _g, refunded: _r, ...entry }) => ({
    73	      ...entry,
    74	      created_at: entry.created_at.toISOString(),
    75	    })),
    76	    next_cursor: built.next_cur
… [16474 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
git diff origin/main...origin/13-event-cancel -- src/lib/checkin/import-attendees.ts; nl -ba src/lib/pagination.ts | sed -n '62,85p'; nl -ba src/lib/orders/cancel-order.ts | sed -n '38,92p'; nl -ba src/lib/events/ticket-types.ts | sed -n '205,270p'; nl -ba src/db/pagination.ts; nl -ba src/lib/refunds/refund-order.ts | sed -n '125,145p'; nl -ba src/lib/orders/expire-orders.ts | tail -15; nl -ba db/schema/09-ledger.sql | head -80; nl -ba src/lib/checkin/import-attendees.ts | sed -n '30,50p'
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
diff --git a/src/lib/checkin/import-attendees.ts b/src/lib/checkin/import-attendees.ts
index e4e8a61..73faf83 100644
--- a/src/lib/checkin/import-attendees.ts
+++ b/src/lib/checkin/import-attendees.ts
@@ -104,10 +104,12 @@ type TicketTypeRow = { id: string; name: string; remaining: number };
  * Issues one Complimentary Ticket (no order, price 0, no ledger entry) per row whose
  * ticket type names one of the Event's, all or nothing, in one transaction (ADR 0001):
  *
- * 1. The Event is locked FOR SHARE, so it can't be cancelled meanwhile; a cancelled Event
- *    is `event_cancelled`.
+ * 1. The Event is locked FOR SHARE, in its own statement, so it can't be cancelled
+ *    meanwhile; a cancelled Event is `event_cancelled`.
  * 2. `expire_overdue_orders` locks every ticket type of the Event in id order and releases
- *    overdue Holds, so `remaining` is exact and can't change before the claims.
+ *    overdue Holds, so `remaining` is exact and can't change before the claims. Event, then
+ *    ticket types: the lock order of Event cancellation (ADR 0004), so the two can't
+ *    deadlock and cancellation voids every comp an import committed before it.
  * 3. If the rows need more than `remaining` of any ticket type, nothing is created
  *    (`sold_out`). Otherwise each claim moves units straight to `sold`, guarded by the
  *    inventory condition, and the Tickets are inserted.
    62	 * `validation_error` on a bad value or a cursor from another list.
    63	 */
    64	export function parsePageQuery(
    65	  query: { limit?: string; cursor?: string },
    66	  scope: string,
    67	): PageRequest {
    68	  let limit = DEFAULT_LIMIT;
    69	  if (query.limit !== undefined) {
    70	    if (!/^-?\d+$/.test(query.limit)) {
    71	      throw new ApiError("validation_error", "limit must be an integer.");
    72	    }
    73	    const parsed = Number(query.limit);
    74	    if (parsed < 1) throw new ApiError("validation_error", "limit must be at least 1.");
    75	    limit = Math.min(parsed, MAX_LIMIT);
    76	  }
    77	  let after: PageCursor | null = null;
    78	  if (query.cursor !== undefined) {
    79	    after = decodeCursor(query.cursor, scope);
    80	    if (!after) throw new ApiError("validation_error", "cursor is invalid.");
    81	  }
    82	  return { limit, after };
    83	}
    84	
    85	/**
    38	      WHERE order_id = ${orderId} ORDER BY position`;
    39	    const byType = items.toSorted((a, b) => (a.ticket_type_id < b.ticket_type_id ? -1 : 1));
    40	    for (const item of byType) {
    41	      const released = await tx`
    42	        UPDATE ticket_types SET held = held - ${item.quantity}, updated_at = now()
    43	        WHERE id = ${item.ticket_type_id} AND held >= ${item.quantity}
    44	        RETURNING id`;
    45	      if (released.length !== 1) throw new Error("held units missing for a pending order");
    46	    }
    47	    for (const item of byType) {
    48	      await tx`SELECT promote_from_waitlist(${i
… [7062 more characters truncated]
```

</details>

**Tool call: `grep`**

```json
{
  "pattern": "limit|canonical|split|sorted|row.*reason",
  "path": "SPEC.md",
  "limit": 25
}
```

<details><summary>Tool result</summary>

```
Found 9 matches
/Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs/SPEC.md:
  Line 24: 3. `README.md` covers the architecture, how to run your tests, and known limitations.  

  Line 65: | 429 | Rate limited |

  Line 82: | 429 | `rate_limited` |

  Line 86: **Pagination.** Every list endpoint accepts `?limit=` (default 50, max 100\) and `?cursor=`, and returns `{"items": [...], "next_cursor": "..." | null}`. Items come back oldest first. A `limit` over 100 is treated as 100\. A `limit` under 1, or a cursor the server didn't issue, returns 400\.

  Line 149: - More than 10 failed logins for one email within 60 seconds returns 429 `rate_limited` for that email until the window passes, even with the right password.  

  Line 167: | `GET /api/events` | Anyone, no auth | (none) | `200` paginated list of published events. `?org={slug}` limits it to one org; an unknown slug gives an empty list |

  Line 220: - The same key with the same body returns the original response with the same status code, and creates nothing new. Line order and how lines are split don't make a body different.  

  Line 303: - Invalid rows are skipped and reported as `errors: [{row, reason}]`, where `row` counts data rows from 1\. Valid rows are still imported.  

  Line 349: - Under 50 concurrent clients, p95 latency stays under 500 ms on reads and order creation. It is measured on an org with 100 events, 10,000 tickets and 5,000 ledger entries, against these routes: the public event list and detail, order detail, the org's order list, the attendee list, the ledger, and order creation. List routes are called with their default `limit`.
```

</details>

### 🤖 Assistant · 20:30:07Z

Line numbers refer to current `17-docs`; references marked **#44** use the forthcoming branch. Excluded claims #44 already fixes.

## Findings

1. **DECISIONS:8 — middleware keeps error precedence “in one place.”**  
   Auth and membership are middleware, but body limits are helpers and precedence is arranged by individual routes (`src/app.ts:76–77`, `src/routes/orders.ts:60–94`, `src/lib/http/body.ts:9–19`).  
   **Replacement:** “Auth and org membership use middleware; routes order access checks and body parsing, and one error handler shapes failures.”

2. **DECISIONS:14 — logs never include error messages.**  
   True of the HTTP error handler, not the expiry sweeper: it logs `error.message` (`src/lib/orders/expire-orders.ts:20–27,34–38`).  
   **Replacement:** “HTTP error logs record the error's name and SQLSTATE, never its message; expiry sweep failures also log the message.”  
   This exposes a possible code-hardening issue rather than necessarily a desirable policy.

3. **DECISIONS:27; ADR 0001:17 — expiry and ticket-type reads share one transaction; counters always equal live Holds.**  
   `listTicketTypes` expires and reads in separate statements/transactions (`src/lib/events/ticket-types.ts:66–81`); `/waitlist/me` does likewise (`src/lib/waitlist/waitlist.ts:94–107`). Also, locked overdue orders are deliberately skipped (`db/schema/functions/orders.sql:24–28`), leaving their counters temporarily included.  
   **Replacement:** “Claims and waitlist joins expire overdue orders in their transaction; ticket type reads expire first in a separate statement. Locked overdue orders are skipped, so remaining can temporarily understate availability.”

4. **DECISIONS:28 — named transitions are centralized per entity and every transition is conditional.**  
   There is no centralized transition list beyond status unions. Refunds update the order without a previous-status predicate after checking under its lock (**#44** `src/lib/refunds/refund-order.ts:220–240,141–148`); ticket voiding accepts multiple starting statuses (**#44**, same file:122–125).  
   **Replacement:** “State changes live in domain operations and are guarded by row locks and state checks or conditional updates. Paying and cancelling reject overdue pending orders.”

5. **DECISIONS:55 — org order pagination avoids joining orders to events.**  
   Teams introduced an unconditional events join for scope filtering (`src/lib/orders/order-views.ts:91–96`). The denormalized `org_id` and index remain.  
   **Replacement:** “Orders carry their event's org_id for indexed org pagination; the list also joins events to apply current Event Scope. The column has no foreign key, avoiding an org-row lock on insertion.”

6. **DECISIONS:63 — refunds lock the order first, “the same order as payment.”**  
   Refunds already acquire locked scope and the event before the order (`src/lib/refunds/refund-order.ts:132–135,148–164`). #44 changes payment to event-first and retains that refund ordering (**#44** refund file:204–230).  
   **Replacement:** “Refunds lock the caller's scope, then the event for share, then the order, its tickets in id order and their ticket types in id order. Concurrent refunds of one order run one at a time.”

7. **DECISIONS:72 — promotion runs “in its own transaction after releasing.”**  
   Promotion runs **inside the releasing transaction**, not afterward (`src/lib/orders/cancel-order.ts:40–49`, `src/lib/events/ticket-types.ts:205–214`, `db/schema/functions/orders.sql:44–46`). Event cancellation deliberately does not promote under #44.  
   **Replacement:** “Each Release except Event cancellation calls promote_from_waitlist in the same transaction after releasing units; it fills remaining from the line before public sale.”

8. **DECISIONS:85 — CSV parsing is RFC 4180.**  
   The parser intentionally accepts quotes inside unquoted fields and text after closing quotes (`src/lib/csv.ts:2–6,52–66`), which is more permissive.  
   **Replacement:** “CSV parsing accepts quoted fields, doubled quotes and CRLF/LF/CR; quotes inside unquoted fields and text after closing quotes are kept as text.”

9. **ADR 0001:3 — a zero-row inventory claim rolls back with `sold_out`.**  
   `sold_out` is returned by a precheck under locks; a zero-row guarded update throws an unexpected error and becomes 500 (`src/lib/orders/create-order.ts:165–183`).  
   **Replacement:** “Stock is checked under the ticket type locks before any claim; insufficient stock returns sold_out. Conditional updates guard each claim, and an unexpected zero-row update throws and rolls back.”

## Accurate sections

- **Pagination:** both existing bullets are accurate.
- **ADR 0002:** accurate, including after #44.
- Other audited bullets have no additional substantive discrepancies after accounting for #44.

## Missing significant bullets

- **Inventory and orders:** “**Mixed-price orders hold every item until payment**, zero-priced items included; only an order whose total is zero is paid immediately.”  
  Evidence: `src/lib/orders/create-order.ts:170–180,186–189`.

No other significant undocumented judgment calls identified. No files changed; no Docker run.
