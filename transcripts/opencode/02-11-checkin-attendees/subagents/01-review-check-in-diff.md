# OpenCode subagent · Review check-in diff

- Model: `claude-sonnet-5-5`
- Directory: `/Users/main/Code/antler-hackathon-2026/gatehouse-wt/11-checkin-attendees`

### 👤 User · 19:32:58Z

You are a subagent spawned by another session.
Review the diff `git diff origin/08-webhooks...HEAD` in /Users/main/Code/antler-hackathon-2026/gatehouse-wt/11-checkin-attendees (Bun/TS/Hono/Postgres, porsager `postgres` driver). It implements GitHub issue #12: POST /api/orgs/:orgId/events/:eventId/check-in {code} and GET .../attendees (paginated, ?q= literal case-insensitive substring of holder name/email). Contract: SPEC.md lines 278-297, SPEC-ADDENDUM-A.md rule 8, AGENTS.md rules (check precedence 401→404→403→400→409, race-safe in one transaction, no ticket codes in webhooks/logs, malformed input → 4xx never 500), DECISIONS.md. Do not run docker or edit files. Focus on correctness, races, spec mismatches, 500-risks from malformed input (e.g. huge or odd `q`/`code` values, NUL bytes, repeated query params), and missing tests. Reply with a concise list of concrete findings (file:line, severity, fix); say "no findings" if clean.

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/11-checkin-attendees && git diff origin/08-webhooks...HEAD --stat && sed -n 270,300p SPEC.md && grep -n "8\." SPEC-ADDENDUM-A.md | head
```

<details><summary>Tool result</summary>

```
DECISIONS.md                      |   5 +-
 db/schema/07-tickets.sql          |   7 +-
 src/app.ts                        |   2 +
 src/attendees.integration.test.ts | 177 ++++++++++++++++++++++++++++++
 src/check-in.integration.test.ts  | 222 ++++++++++++++++++++++++++++++++++++++
 src/lib/checkin/attendees.ts      |  32 ++++++
 src/lib/checkin/check-in.ts       |  39 +++++++
 src/lib/orders/orders.ts          |  15 ++-
 src/routes/attendees.ts           |  38 +++++++
 src/test/orders.ts                |   1 +
 10 files changed, 533 insertions(+), 5 deletions(-)
**Waitlist**

- Joining needs a published event that hasn't started (otherwise 404 or 409 `sales_closed`) and a ticket type whose `remaining` is 0 (otherwise 409 `not_sold_out`). Joining twice returns 409 `already_on_waitlist`.  
- Positions start at 1 and are first come, first served. When someone leaves or is promoted, everyone behind them moves up. Leaving without being on the list returns 404\.  
- When inventory is released (cancel, expiry, refund), the first person in line automatically gets a `pending` order for 1 ticket, holding it for `ORDER_HOLD_SECONDS`. They are removed from the waitlist, and a `waitlist.promoted` webhook fires. If the ticket type's price is 0, the order is `paid` instead, as for any free order.  
- Each released unit promotes one person. If a promoted order expires or is cancelled, the next person in line is promoted.  
- Released inventory goes back on public sale only when the waitlist is empty.

## API: check-in, attendees, CSV and cover images

| Method and path | Who | Body | Success |
| :---- | :---- | :---- | :---- |
| `POST /api/orgs/{orgId}/events/{eventId}/check-in` | Owner, staff | `code` | `200 {ticket}` |
| `GET /api/orgs/{orgId}/events/{eventId}/attendees` | Owner, staff | (none) | `200` paginated list of tickets with holder and status; supports `?q=` to search by name or email |
| `POST /api/orgs/{orgId}/events/{eventId}/attendees/import` | Owner, staff | `multipart/form-data` with a `file` field | `200 {imported, errors}` |
| `GET /api/orgs/{orgId}/events/{eventId}/attendees.csv` | Owner, staff | (none) | `200 text/csv` |
| `PUT /api/orgs/{orgId}/events/{eventId}/cover` | Owner, staff | `multipart/form-data` with a `file` field | `200 {cover_url}` |
| `GET /api/events/{eventId}/cover` | Anyone, for published events | (none) | `200` image bytes |

**Check-in**

- A valid ticket for this event becomes `checked_in` with a `checked_in_at` timestamp.  
- A second check-in returns 409 `already_checked_in`. If two scanners submit the same code at the same moment, exactly one gets 200\.  
- A void ticket returns 409 `ticket_void`. An unknown code, or a ticket for a different event, returns 404\.

**Attendees**

- `?q=` matches a case-insensitive substring of the holder's name or email. `%` and `_` are matched literally.

**CSV import**

36:8. Events a staff member can't see are 404 for them, not 403, on every route that takes an event or something ins
… [163 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/11-checkin-attendees && git diff origin/08-webhooks...HEAD -- DECISIONS.md db src/app.ts src/lib src/routes src/test; grep -n "" SPEC-ADDENDUM-A.md | sed -n 25,45p
```

<details><summary>Tool result</summary>

```
diff --git a/DECISIONS.md b/DECISIONS.md
index 10e51de..12031c3 100644
--- a/DECISIONS.md
+++ b/DECISIONS.md
@@ -36,7 +36,7 @@ Judgment calls where the spec is silent. Vocabulary follows `GLOSSARY.md`.
 - **Ticket type reads release overdue holds first.** Event detail (public and org) runs `expire_overdue_orders` when the event has an overdue pending order, so `remaining` never counts an expired Hold. With nothing overdue, reads take no locks.
 - **Order bodies take 1 to 100 lines**, each with an integer `quantity` from 1 to 1,000,000; anything over `max_per_order` (at most 1000) is `max_per_order_exceeded`. Lines for the same ticket type become one Order Item, in order of first appearance.
 - **Order objects are `{id, user_id, event_id, status, total_cents, expires_at, card_last4, items: [{ticket_type_id, quantity, unit_price_cents}], created_at}`.** A $0 order also gets `expires_at` (creation + hold), though it never expires.
-- **Ticket objects are `{id, order_id, event_id, ticket_type_id, holder_email, holder_name, code, status, price_cents, created_at}`.** Codes are 144 random bits, base64url (24 characters).
+- **Ticket objects are `{id, order_id, event_id, ticket_type_id, holder_email, holder_name, code, status, checked_in_at, price_cents, created_at}`.** `checked_in_at` is `null` until check-in and stays set if the Ticket is later voided. Codes are 144 random bits, base64url (24 characters).
 - **Order creation locks all of the event's ticket types**, in id order, before expiring overdue orders and claiming (ADR 0001). That serializes concurrent orders for one event across its ticket types, which is cheap and makes deadlocks impossible.
 - **Expiring overdue orders skips ones another transaction has locked** (`SKIP LOCKED`). Waiting could deadlock with a payment, which locks its order before the ticket types. The cost is a rare false `sold_out` while an overdue order is being paid (that payment fails, and the next claim releases it). Quantity edits release overdue holds first too, so `quantity_below_sold` counts only real Holds.
 - **Free orders fire `order.paid`**, including free orders created by Promotion.
@@ -57,6 +57,9 @@ Judgment calls where the spec is silent. Vocabulary follows `GLOSSARY.md`.
 - **Complimentary Tickets** (from CSV import) count as sold and appear in the attendee list, the export and the holder's `/me/tickets`. They can't be refunded. Event cancellation makes them void with no ledger entry.
 - **Ticket codes** appear in every ticket object returned to an authorized caller: the buyer, the holder, and the event org's owners and staff (orders, attendee list, `/me/tickets`, check-in). They are never sent in webhooks, never logged, and not in the CSV export, whose columns the spec fixes.
 - **Holder name** is stored on the ticket: the buyer's name at purchase time, or the name from the CSV row.
+- **Check-in returns `{ticket}`** and is one conditional update (`valid → checked_in`), so concurrent scans of a code give exa
… [13318 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/11-checkin-attendees && cat src/routes/events.ts | head -80; ls src/lib src/lib/*; cat src/lib/validation.ts | head -80
```

<details><summary>Tool result</summary>

```
import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import {
  cancelEvent,
  createEvent,
  findEventInScope,
  listOrgEvents,
  publishEvent,
  type ScheduleFailure,
  updateEvent,
} from "../lib/events/events.ts";
import { listTicketTypes } from "../lib/events/ticket-types.ts";
import { readJson } from "../lib/http/body.ts";
import { ApiError } from "../lib/http/errors.ts";
import { assertOwner, type MemberEnv } from "../lib/http/require-member.ts";
import { parsePageQuery } from "../lib/pagination.ts";
import {
  descriptionSchema,
  localTimeSchema,
  parseId,
  timezoneSchema,
  titleSchema,
} from "../lib/validation.ts";

/**
 * Org-side event routes, under `/orgs/:orgId/events`. Owners and Staff both may write.
 * Auth and the Member check are mounted for all of /api/orgs in src/app.ts.
 */
export const orgEventRoutes = new Hono<MemberEnv>();

const createEventBody = z.object({
  title: titleSchema,
  description: descriptionSchema.default(""),
  timezone: timezoneSchema,
  starts_at_local: localTimeSchema,
  ends_at_local: localTimeSchema,
});

orgEventRoutes.post("/orgs/:orgId/events", async (c) => {
  const body = await readJson(c.req.raw, createEventBody);
  const result = await createEvent(c.var.orgId, body);
  if (!result.ok) throw scheduleError(result.code);
  return c.json({ event: result.event }, 201);
});

orgEventRoutes.get("/orgs/:orgId/events", async (c) => {
  const cursorScope = `org-events:${c.var.orgId}`;
  const page = parsePageQuery(c.req.query(), cursorScope);
  return c.json(await listOrgEvents(c.var.eventScope, c.var.orgId, page, cursorScope));
});

/**
 * The `:eventId` Event of this org within the caller's Event Scope, or 404. Runs before
 * body validation: 404 → 400. Every org route that takes an event calls it, so scope
 * (ADR 0003) is applied through `findEventInScope` and nowhere else.
 */
export async function orgEvent(c: Context<MemberEnv>) {
  const eventId = parseId(c.req.param("eventId"));
  const event = eventId ? await findEventInScope(c.var.eventScope, c.var.orgId, eventId) : null;
  if (!event) throw new ApiError("not_found", "Event not found.");
  return event;
}

orgEventRoutes.get("/orgs/:orgId/events/:eventId", async (c) => {
  const event = await orgEvent(c);
  return c.json({ event, ticket_types: await listTicketTypes(event.id) });
});

const updateEventBody = createEventBody
  .partial()
  .extend({ description: descriptionSchema.optional() });

orgEventRoutes.patch("/orgs/:orgId/events/:eventId", async (c) => {
  const event = await orgEvent(c);
  const body = await readJson(c.req.raw, updateEventBody);
  const result = await updateEvent(c.var.orgId, event.id, body);
  if (!result.ok) {
    if (result.code === "not_found") throw new ApiError("not_found", "Event not found.");
    if (result.code === "event_cancelled") {
src/lib/pagination.test.ts
src/lib/pagination.ts
src/lib/validation.test.ts
src/lib/validation.ts

src/lib:
auth
checkin
events
http
orde
… [3677 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/11-checkin-attendees && cat src/lib/http/body.ts; cat src/lib/pagination.ts | head -90; grep -rn "u0000\|\\\\0" src --include=*.ts | head; grep -n "code" db/schema/07-tickets.sql; sed -n 1,60p src/db/pagination.ts; sed -n 40,70p src/app.ts
```

<details><summary>Tool result</summary>

```
import type { z } from "zod";
import { ApiError } from "./errors.ts";

/** Largest JSON body accepted: 1 MiB. Uploads have their own limits. */
export const MAX_JSON_BYTES = 1_048_576;

async function readCapped(request: Request): Promise<string> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_JSON_BYTES) {
    throw new ApiError("payload_too_large", "Request body is too large.");
  }
  if (!request.body) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  // Bun types request bodies as ReadableStream<any>; they always yield bytes.
  const stream = request.body as ReadableStream<Uint8Array>;
  for await (const chunk of stream) {
    size += chunk.byteLength;
    if (size > MAX_JSON_BYTES) {
      throw new ApiError("payload_too_large", "Request body is too large.");
    }
    chunks.push(chunk);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export type JsonBodyResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

/**
 * Like `readJson`, but returns a malformed or invalid body as a result instead of
 * throwing it, for routes that can still answer before the 400 applies (an idempotent
 * replay). A body over 1 MiB still throws 413.
 */
export async function parseJsonBody<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<JsonBodyResult<z.output<Schema>>> {
  const text = await readCapped(request);
  let raw: unknown;
  try {
    raw = text.trim() === "" ? undefined : JSON.parse(text);
  } catch {
    return {
      ok: false,
      error: new ApiError("validation_error", "Request body must be valid JSON."),
    };
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue && issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
    const message = `${where}${issue?.message ?? "Invalid input."}`;
    return { ok: false, error: new ApiError("validation_error", message) };
  }
  return { ok: true, data: result.data };
}

/**
 * Parses a request body as JSON and validates it. Malformed JSON and schema failures
 * both become 400 `validation_error`; bodies over 1 MiB become 413. Call it only after
 * auth and access checks, so the 401 → 404 → 403 → 400 order holds.
 */
export async function readJson<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<z.output<Schema>> {
  const result = await parseJsonBody(request, schema);
  if (!result.ok) throw result.error;
  return result.data;
}
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { ApiError } from "./http/errors.ts";

/**
 * Keyset pagination shared by every list endpoint. Items are ordered oldest first by
 * `(created_at, id)`. A cursor is the last item's key plus the list's scope (for example
 * `org-orders:<orgId>`), HMAC-signed so a list rejects cursors it didn't issue.
 *
 * Lib queries select `sort_us` (created_at in epoch microseconds
… [5346 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/11-checkin-attendees && sed -n 1,40p src/app.ts; sed -n 70,140p src/app.ts; grep -n "NUL\|00\b" src/*.integration.test.ts | head; grep -n "it(\|test(" src/check-in.integration.test.ts src/attendees.integration.test.ts
```

<details><summary>Tool result</summary>

```
import type { Context } from "hono";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ErrorCode } from "./lib/http/errors.ts";
import { ApiError, ERROR_STATUS, errorBody } from "./lib/http/errors.ts";
import { requireAuth } from "./lib/http/require-auth.ts";
import { requireMember } from "./lib/http/require-member.ts";
import { attendeeRoutes } from "./routes/attendees.ts";
import { authRoutes } from "./routes/auth.ts";
import { orgEventRoutes } from "./routes/events.ts";
import { healthRoutes } from "./routes/health.ts";
import { orderRoutes } from "./routes/orders.ts";
import { orgOrderRoutes } from "./routes/org-orders.ts";
import { orgRoutes } from "./routes/orgs.ts";
import { publicEventRoutes } from "./routes/public-events.ts";
import { ticketTypeRoutes } from "./routes/ticket-types.ts";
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
  app.use("/api/orgs/:orgId/*", requireMember);
  app.route("/api", orgRoutes);
  app.route("/api", orgEventRoutes);
  app.route("/api", ticketTypeRoutes);
  app.route("/api", orgOrderRoutes);
  app.route("/api", attendeeRoutes);
  app.route("/api", publicEventRoutes);
  app.route("/api", orderRoutes);
  app.route("/api", webhookRoutes);

  app.notFound((c) => c.json(errorBody("not_found", "Route not found."), 404));

  app.onError((error: DriverError, c) => {
    if (error instanceof ApiError) {
      return c.json(errorBody(error.code, error.message), error.status);
    }
    // Client errors raised by Hono itself (body limits, body parsing, auth middleware).
    if (error instanceof HTTPException && error.status >= 400 && error.status < 500) {
      const code = codeForHonoStatus(error.status);
      return c.json(errorBody(code, "Request was rejected."), ERROR_STATUS[code]);
    }
    // Malformed input that reached SQL is a 400, but logged: it can also be a server bug.
    if (isPostgresDataException(error)) {
      logError(c, "postgres_data_exception", error);
      return c.json(errorBody("validation_error", "Invalid input."), 400);
    }
    logError(c, "unhandled_error", error);
    return c.json(errorBody("internal_error", "Something went wrong."), 500);
  });

  return app;
}
src/attendees.integration.test.ts:29:  if (paid.status !== 200) throw new Error
… [2580 more characters truncated]
```

</details>

**Tool call: `bash`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/11-checkin-attendees && grep -rn "ticket.checked_in\|checked_in" src db --include=* -l; grep -rn "UPDATE tickets" src db | grep -v test; grep -rn "ticket.checked_in" src db | grep -v test | head; cat src/lib/http/errors.ts | head -40
```

<details><summary>Tool result</summary>

```
<tool-repair>
There is no "bash" tool, so this ran as "shell". Call "shell" next time.
</tool-repair>
src/test/orders.ts
src/attendees.integration.test.ts
src/lib/http/errors.ts
src/lib/orders/orders.ts
src/lib/checkin/check-in.ts
src/lib/webhooks/webhooks.ts
src/check-in.integration.test.ts
src/routes/attendees.ts
db/schema/07-tickets.sql
src/lib/checkin/check-in.ts:24:      UPDATE tickets SET status = 'checked_in', checked_in_at = now(), updated_at = now()
src/lib/http/errors.ts:29:  ticket_checked_in: 409,
src/lib/checkin/check-in.ts:18: * 3. `ticket.checked_in` is queued for the org's Webhooks in the same transaction
src/lib/checkin/check-in.ts:36:      'ticket.checked_in', ${tx.json({ ticket: withoutCode })})`;
src/lib/webhooks/webhooks.ts:10:  "ticket.checked_in",
import type { ContentfulStatusCode } from "hono/utils/http-status";

/**
 * Every error code the spec allows, by HTTP status, plus `internal_error` for unexpected
 * 500s (the spec lists no 500 code; see DECISIONS.md). Lib code never throws it.
 */
export const ERROR_STATUS = {
  validation_error: 400,
  invalid_local_time: 400,
  invalid_card: 400,
  max_per_order_exceeded: 400,
  unsupported_media_type: 400,
  unauthenticated: 401,
  payment_declined: 402,
  forbidden: 403,
  not_found: 404,
  email_taken: 409,
  slug_taken: 409,
  already_member: 409,
  last_owner: 409,
  no_ticket_types: 409,
  event_cancelled: 409,
  quantity_below_sold: 409,
  sold_out: 409,
  sales_closed: 409,
  idempotency_conflict: 409,
  invalid_order_state: 409,
  already_refunded: 409,
  ticket_checked_in: 409,
  not_sold_out: 409,
  already_on_waitlist: 409,
  already_checked_in: 409,
  ticket_void: 409,
  payload_too_large: 413,
  rate_limited: 429,
  internal_error: 500,
} as const satisfies Record<string, ContentfulStatusCode>;

export type ErrorCode = keyof typeof ERROR_STATUS;
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/11-checkin-attendees && grep -rn "enqueue_webhook_deliveries" db src | head; sed -n 105,135p src/attendees.integration.test.ts; sed -n 185,222p src/check-in.integration.test.ts
```

<details><summary>Tool result</summary>

```
db/schema/10-webhooks.sql:19:-- inserted by `enqueue_webhook_deliveries` in the same transaction as the action. `body`
db/schema/functions/webhooks.sql:22:CREATE OR REPLACE FUNCTION enqueue_webhook_deliveries(
src/lib/orders/pay-order.ts:97:    await tx`SELECT enqueue_webhook_deliveries(${orderRow.org_id}, ${orderRow.event_id},
src/lib/orders/create-order.ts:222:      await tx`SELECT enqueue_webhook_deliveries(${event.org_id}, ${input.eventId},
src/lib/checkin/check-in.ts:35:    await tx`SELECT enqueue_webhook_deliveries(${input.orgId}, ${input.eventId},
src/lib/webhooks/worker.ts:12:/** Polling interval; `pg_notify` from `enqueue_webhook_deliveries` wakes it sooner. */
      sale.owner.token,
      query({ cursor: otherPage.next_cursor ?? "" }),
    );

    expect(badLimit.status).toBe(400);
    expect(foreignCursor.status).toBe(400);
  });

  it("searches holder name and email as a case-insensitive substring", async () => {
    const sale = await onSale({ price_cents: 1000 });
    const ada = await buy(sale, "Ada Lovelace");
    const grace = await buy(sale, "Grace Hopper");

    const byName = await page(sale.orgId, sale.eventId, sale.owner.token, query({ q: "lOVEl" }));
    const emailPart = grace.buyer.email.slice(5, 20).toUpperCase();
    const byEmail = await page(sale.orgId, sale.eventId, sale.owner.token, query({ q: emailPart }));
    const none = await page(sale.orgId, sale.eventId, sale.owner.token, query({ q: "nobody" }));
    const empty = await page(sale.orgId, sale.eventId, sale.owner.token, query({ q: "" }));

    expect(byName.items.map((t) => t.holder_email)).toEqual([ada.buyer.email]);
    expect(byEmail.items.map((t) => t.holder_email)).toEqual([grace.buyer.email]);
    expect(none.items).toEqual([]);
    expect(empty.items).toHaveLength(2);
  });

  it("matches % and _ literally", async () => {
    const sale = await onSale({ price_cents: 1000 });
    const percent = await buy(sale, "100% Fan");
    const underscore = await buy(sale, "snake_case");
    await buy(sale, "100X Fan");
    await buy(sale, "snakeXcase");
  });
});

describe.runIf(canDeliver)("ticket.checked_in webhook", () => {
  it("sends the checked-in ticket without its code", async () => {
    const sale = await paidTickets();
    const ticket = first(sale.tickets);
    const r = startReceiver();
    try {
      const hook = await createWebhook(sale.orgId, sale.owner.token, {
        url: r.url(),
        events: ["ticket.checked_in"],
      });
      expect(hook.status).toBe(201);

      const scan = await checkIn(sale.orgId, sale.eventId, sale.owner.token, {
        code: ticket.code,
      });
      expect(scan.status).toBe(200);
      const again = await checkIn(sale.orgId, sale.eventId, sale.owner.token, {
        code: ticket.code,
      });
      expect(again.status).toBe(409);

      const [received] = await r.waitFor(1);
      expect(received?.body).toMatchObject({
        type: "ticket.checked_in",
        data: { ticket: { id: ticket.id, event_id: sa
… [297 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/11-checkin-attendees && grep -n "void\|cancel\|\\\\\\\\" src/check-in.integration.test.ts src/attendees.integration.test.ts | head; sed -n 160,185p src/check-in.integration.test.ts
```

<details><summary>Tool result</summary>

```
src/check-in.integration.test.ts:135:  // 409 `ticket_void` is tested with refunds (#11) and event cancellation (#14), which are
src/check-in.integration.test.ts:136:  // the only ways to void a Ticket and aren't on this branch.
src/attendees.integration.test.ts:136:    await buy(sale, "back\\slash");
src/attendees.integration.test.ts:150:      query({ q: "k\\s" }),
src/attendees.integration.test.ts:156:    expect(byBackslash.items.map((t) => t.holder_name)).toEqual(["back\\slash"]);
  });

  it("checks 401, then 404, then 400", async () => {
    const sale = await paidTickets();
    const unknownEvent = "00000000-0000-4000-8000-000000000000";

    const noToken = await api(
      `/api/orgs/${sale.orgId}/events/${sale.eventId}/check-in`,
      jsonRequest("POST", { code: 1 }),
    );
    const badBodyUnknownEvent = await checkIn(sale.orgId, unknownEvent, sale.owner.token, {
      code: 1,
    });
    const badBodies = await Promise.all(
      [{}, { code: 123 }, { code: null }, []].map((body) =>
        checkIn(sale.orgId, sale.eventId, sale.owner.token, body),
      ),
    );

    expect(noToken.status).toBe(401);
    expect(badBodyUnknownEvent.status).toBe(404);
    for (const response of badBodies) {
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: { code: "validation_error" } });
    }
  });
```

</details>

### 🤖 Assistant · 19:33:17Z

Overall I found no blockers. I couldn't run docker, so none of the SQL behavior or the NUL-byte handling below was run.

**Suggestions**

1. **Medium-low: a NUL byte in `code` or `q` depends on the global error handler.**
   - Where: `src/routes/attendees.ts:15`, `src/routes/attendees.ts:37`.
   - A `\u0000` in `code` (body) or `q` (query) is sent to Postgres as a text parameter. The server rejects it with SQLSTATE 22021.
   - `app.ts:onError` maps class-22 errors to 400, so it should be a 400 and not a 500. But it logs `postgres_data_exception` as an error line each time, and the route has no test for it.
   - Fix: reject `\u0000` up front. Use `z.string().refine(s => !s.includes("\0"))` for `code`, and a 400 check for `q`. Then add a test with `code: "a\u0000b"` and `?q=%00`.

2. **Low: tests are missing for several malformed or odd inputs.**
   - Where: `src/check-in.integration.test.ts`, `src/attendees.integration.test.ts`.
   - `ticket_void` (409) has no test. The comment at `check-in.integration.test.ts:135` defers it until refunds (#11) and cancellation (#14) land. That is fine, but add the test when they merge. That test should also confirm `checked_in_at` is kept after a void.
   - Also add tests for:
     - `code: ""`, which should be 404.
     - A very long `code` of about 100 KB, which should be 404.
     - A `q` containing `%00` or an emoji.
     - A repeated `?q=a&q=b`. Hono uses the first value and returns 200, which is acceptable, but pin it down.
     - A `cursor` combined with `q`.

3. **Low (note): the cursor isn't bound to `q`.**
   - Where: `src/routes/attendees.ts:35`.
   - The cursor scope is `attendees:<event>` only. A cursor from an unfiltered list can be reused with a `q`. This is harmless, since it is a keyset position and the filter applies on top. If you want strictness, add `q` to the scope.

**What I checked and found correct**
- **Check precedence:** `orgEvent` (the 404) runs before `readJson` (the 400), and auth and membership are mounted upstream. Event scope (Addendum A rule 8) goes through `findEventInScope`, so staff outside an event's scope get 404.
- **Race safety:** the single conditional `UPDATE … WHERE status='valid'` runs under READ COMMITTED. A blocked concurrent scan re-evaluates the guard after the first commits, matches nothing, and the follow-up `SELECT` returns `already_checked_in`. Exactly one scan gets 200.
- **Webhooks and codes:** the webhook is enqueued in the same transaction with `code` stripped. Nothing logs the code.
- **Cross-event codes:** a code from another event in the same org is 404, because the lookup filters on `event_id`.
- **Attendees query:** `%`, `_` and `\` are escaped. The default `ESCAPE '\'` applies and a trailing backslash is safe. An empty `q` means no filter. The `limit` and `cursor` handling reuses `parsePageQuery`.
- **Schema:** the `checked_in_at` CHECK constraint is idempotent via `ADD COLUMN IF NOT EXISTS`. The `code` column was already `UNIQUE`, so it is indexed for the lookup.

**For the parent:** no architectural or security questions.
