# Claude Code · 08-webhooks · session-c38be843

### 👤 User · 18:48:25Z

<command-message>work-ticket</command-message>
<command-name>/work-ticket</command-name>
<command-args>9 (orchestrator session: gatehouse-26)</command-args>

**Tool call: `Bash`**

_Read ticket and orient in repo_

```sh
gh issue view 9 --json number,title,body; git log --oneline -5; git status; ls; ls docs/adr src/lib src/routes db/schema; echo $GATEHOUSE_PORT $COMPOSE_PROJECT_NAME
```

<details><summary>Tool result</summary>

```
{"body":"## Parent\n\nGatehouse API (SPEC.md) #1\n\n## What to build\n\nOwners register Webhooks. Each occurrence becomes one Delivery per subscribed Webhook, written in the same transaction as the action and sent by a worker with HMAC signatures and backoff. `order.paid` is wired up.\n\n## Acceptance criteria\n\n- [ ] Create (secret returned once), list (no secrets), delete, and list Delivery Attempts, all Owner only\n- [ ] Only http and https; a host resolving to a loopback, private, link-local or metadata address gives 400 at registration and fails the attempt at delivery (`status_code: null`). `WEBHOOK_ALLOWED_HOSTS` is matched exactly, ignoring case\n- [ ] Body `{id, type, created_at, data}` with a stable `id`; headers `X-Gatehouse-Timestamp` and `X-Gatehouse-Signature: sha256=HMAC(ts + \".\" + body)`; no ticket codes\n- [ ] A non-2xx response, a redirect (not followed) or no response within 5s is a failure; up to 5 attempts with `base × 2^(n−1)` backoff\n- [ ] Exactly one Delivery per occurrence per subscribed webhook under concurrency and across an app restart (ADR 0002)\n- [ ] Delivery never slows or fails the API request; `order.paid` fires for paid orders, free ones included\n\nTerms follow `GLOSSARY.md`; decisions in `DECISIONS.md` and `docs/adr/` apply.\n\n## Addendum A changes\n\n- [ ] Store `created_by` and `kind` (org/lead) on webhooks, and keep the choice of webhooks for a Delivery in one SQL function.\n\nSpec: `SPEC-ADDENDUM-A.md`. Terms: GLOSSARY \"Teams\"; decisions: DECISIONS \"Teams (Addendum A)\" and ADR 0003 (PR #23).\n\n## Addendum A changes (revised)\n\n- [ ] The webhook-selection SQL function takes event_id from the start (null matches no Lead Webhook). Every webhook-firing ticket calls it, #14 included\n\n(Correction after review of Addendum A. See PR #23 commit ede1bfe: DECISIONS \"Teams (Addendum A)\", docs/adr/0003-event-scope.md, GLOSSARY \"Event Scope\".)\n","number":9,"title":"08: Webhooks: registration, queue table, signed delivery"}
93e235f Pay 10,000-unit orders and show overdue orders as expired
d675e61 Merge remote-tracking branch 'origin/06-orders-holds' into 07-payment
361b006 Say where idempotency is settled
63c2fb4 Replay idempotent orders first, byte for byte, and expire holds on reads
d25a042 Record payment check order, card matching and view decisions
On branch 08-webhooks
Your branch is up to date with 'origin/07-payment'.

nothing to commit, working tree clean
AGENTS.md
bun.lock
bunfig.toml
CLAUDE.md
db
DECISIONS.md
docker-compose.yml
Dockerfile
docs
GLOSSARY.md
mise.toml
package.json
scripts
SPEC-ADDENDUM-A.md
SPEC.md
src
tsconfig.json
vitest.config.ts
vitest.integration.config.ts
db/schema:
00-app-secrets.sql
01-users.sql
02-auth.sql
03-orgs.sql
04-events.sql
05-ticket-types.sql
06-orders.sql
07-tickets.sql
08-idempotency-keys.sql
09-ledger.sql
functions

docs/adr:
0001-inventory-enforced-by-database.md
0002-webhook-queue-table.md
0003-event-scope.md

src/lib:
auth
events
http
orders
orgs
paginatio
… [182 more characters truncated]
```

</details>

**Tool call: `Bash`**

_Read webhook ADRs, glossary, decisions_

```sh
cat docs/adr/0002-webhook-queue-table.md docs/adr/0003-event-scope.md; grep -n -i -A3 webhook GLOSSARY.md DECISIONS.md | head -150
```

**Tool call: `Bash`**

_Find webhook sections in spec_

```sh
grep -n -i 'webhook\|deliver' SPEC.md | head -80; grep -n -i 'webhook\|deliver\|lead' SPEC-ADDENDUM-A.md | head -60
```

<details><summary>Tool result</summary>

```
# Webhooks go through a queue table

The spec requires exactly one **Delivery** per occurrence and subscribed **Webhook**, "even under concurrency and across a restart", and delivery must never slow down or fail the request that caused it. So the Delivery row is inserted **in the same transaction** as the action that causes it (payment, refund, check-in, promotion, cancellation). A background worker claims due Deliveries with `FOR UPDATE SKIP LOCKED`, signs and sends them, records each **Delivery Attempt**, and schedules the next attempt with exponential backoff.

## Considered Options

- **Send the HTTP request after commit, from the request handler.** A crash between commit and send loses the Delivery, and a retried request can send it twice.
- **An external queue (Redis, SQS).** It adds a service and a second commit that can't be made atomic with Postgres.
# Event Scope is computed by two SQL functions and applied through one lookup

Addendum A narrows what **Scoped Staff** and **Leads** can see and do through nested **Teams**. Each missed check is a scope leak: rule 8 makes events you can't see 404 everywhere. So the caller's **Event Scope** has two separate parts, and only two SQL functions compute them, each with a recursive query over the org's teams (at most 5 levels):

- `covered_team_ids(org, user)` gives what they see. It is `all` for Owners and **Unscoped Staff**. For Scoped Staff it is the teams they **Cover**, and an event with no team is always covered.
- `led_team_ids(org, user)` gives where they act as a Lead (refunds, the ledger, Lead Webhooks). It is `all` for Owners, the teams they **Lead** for Leads, and **empty for Unscoped Staff**. "Sees everything" never implies "leads everything".

Every place that needs scope uses these two functions:

1. The middleware after `requireMember` resolves both once per request. Org routes that take an event look it up through `findEventInScope(scope, orgId, eventId)`, which returns 404 outside the covered scope. `getOrgEvent` isn't exported, so a new route can't skip the check by mistake.
2. Org lists (events, orders, attendees) add `team_id IS NULL OR team_id = ANY(covered)`. The ledger adds `team_id = ANY(led)`.
3. Order routes outside `/orgs` (`GET /api/orders/{id}`, pay and cancel) resolve scope from the order's org when the caller isn't the buyer.
4. Refunds take an order rather than an event. They check covered (404) and then led (403) for the order's event.
5. Webhook selection calls `led_team_ids` for each Lead Webhook's creator when it inserts a Delivery, in the same transaction (ADR 0002).

Scope always comes from the current tree, never from a stored copy.

## Considered Options

- **A single `all` scope for Owners and Unscoped Staff.** It's simpler, but a Lead check that skips `all` would hand Unscoped Staff refunds and the ledger. We dropped it after review.
- **A closure table (one row per ancestor and descendant pair).** Subtree lookups are faster, but every team move must rewr
… [7849 more characters truncated]
```

</details>

<details><summary>Tool result</summary>

```
45:| `WEBHOOK_RETRY_BASE_SECONDS` | `2` | Base delay for webhook retry backoff |
46:| `WEBHOOK_ALLOWED_HOSTS` | (empty) | Comma-separated hostnames exempt from the private-address block (see Webhooks) |
103:| Webhook | org, url, event types, secret |
107:> Addendum A (`SPEC-ADDENDUM-A.md`) adds nested Teams that narrow Staff access and let team Leads refund, view the ledger and manage their own webhooks. It overrides this section where they differ.
116:| Manage members and webhooks | Yes | No | No |
189:- **Cancelling an event** voids every ticket that isn't already void (checked-in tickets included), refunds every one of them that was paid for (with ledger entries and `order.refunded` webhooks), cancels pending orders and clears the waitlist. It then fires `event.cancelled`. Drafts and events that have already started can be cancelled. Cancelling is permanent.
274:- When inventory is released (cancel, expiry, refund), the first person in line automatically gets a `pending` order for 1 ticket, holding it for `ORDER_HOLD_SECONDS`. They are removed from the waitlist, and a `waitlist.promoted` webhook fires. If the ticket type's price is 0, the order is `paid` instead, as for any free order.  
319:## Webhooks
323:| `POST /api/orgs/{orgId}/webhooks` | Owner | `url`, `events: [...]` | `201 {webhook, secret}`. The secret is shown only here. |
324:| `GET /api/orgs/{orgId}/webhooks` | Owner | (none) | `200` paginated list, without secrets |
325:| `DELETE /api/orgs/{orgId}/webhooks/{webhookId}` | Owner | (none) | `204` |
326:| `GET /api/orgs/{orgId}/webhooks/{webhookId}/deliveries` | Owner | (none) | `200` paginated list of attempts, each with `status_code` (null if there was no response) and `created_at` |
330:**Delivery**
332:- Delivered as `POST` with a JSON body: `{"id", "type", "created_at", "data"}`. `id` is unique per event and is the same on every retry.  
333:- `data` holds the objects the API returns for that resource, such as `{"order": {...}}`. Ticket codes are never sent in webhooks.  
334:- Headers: `X-Gatehouse-Timestamp` (Unix seconds) and `X-Gatehouse-Signature: sha256=<hex>`, where the hex is HMAC-SHA256 of `timestamp + "." + raw_body`, keyed with the webhook secret.  
335:- Delivery is asynchronous. It must never slow down or fail the API request that triggered it.  
336:- Any non-2xx response, a redirect, or no response within 5 seconds is a failure. Redirects are never followed. Retry up to 5 attempts in total, waiting `WEBHOOK_RETRY_BASE_SECONDS × 2^(attempt − 1)` after each failed attempt.  
337:- Every triggering action produces exactly one logical delivery per subscribed webhook, even under concurrency and across a restart of the app.
342:- URLs whose host resolves to any loopback, private, link-local or cloud metadata address are rejected with 400, both when registering and at delivery time.  
343:- The one exception is hostnames listed in `WEBHOOK_ALLOWED_HOSTS`, matched exactly and ignoring case. The test suite sets this to poi
… [1862 more characters truncated]
```

</details>

**Tool call: `Bash`**

_Read spec intro and webhook section_

```sh
sed -n 1,140p SPEC.md; sed -n 310,360p SPEC.md; sed -n 100,135p DECISIONS.md; sed -n 140,160p GLOSSARY.md
```

**Tool call: `Bash`**

_Survey code layout and scope functions_

```sh
ls db/schema/functions src/lib/* src/db src/test; grep -rn 'led_team_ids\|covered_team_ids' --include=*.sql --include=*.ts . | grep -v node_modules | head; cat docker-compose.yml package.json
```

<details><summary>Tool result</summary>

```
# Harness Hackathon — Build Spec

Dec 5, 2026 · @Pierre

## Overview

You are building **Gatehouse**, the backend API for a multi-tenant event ticketing platform. Organizations create events and sell tickets, attendees buy them, and staff check people in at the door. There is no frontend: the API is what gets tested and scored.

**Time:** 10:45 AM to 7:00 PM ET on Saturday, December 5, 2026\. This spec is released at 10:45 AM. Commits pushed after 7:00 PM are ignored.

**Rules**

- Solo only.  
- Any language, framework, database and coding agent is allowed.  
- Harnesses built in advance are allowed: agent configs, CLAUDE.md files, skills, prompts, and general-purpose tools and test helpers that aren't written for this spec.  
- Everything specific to Gatehouse must be written during the event. That includes app code, project skeletons, Dockerfiles, migrations and tests. The repo's first commit must be after 10:45 AM. We compare commit dates with GitHub's push times.  
- The spec will change during the event. Addenda will be released partway through, and they are part of the scored spec.  
- Where this spec is silent, make a reasonable decision and write it down in `DECISIONS.md`. The hidden tests only check behaviour this spec and its addenda define.

**Submission**

1. A **public** GitHub repo. Email its link to [**[email]**](mailto:[email]) before 7:00 PM, with your name in the subject line. Make sure the repo is public before you send it: we can't score a repo we can't open.  
2. `docker compose up` from the repo root starts everything. No other setup steps. If it doesn't start, it can't be scored.  
3. `README.md` covers the architecture, how to run your tests, and known limitations.  
4. `HARNESS.md` describes your agent setup and where your harness files live in the repo. Include those files.  
5. `DECISIONS.md` lists the judgment calls you made where the spec was silent.

## Runtime contract

The hidden test suite talks to your app only through this contract. Breaking it means failing tests, even if the feature works.

- The API listens on `http://localhost:8080`, and every route below is under `/api`.  
- `GET /api/health` returns `200 {"status":"ok"}` once the app is ready. It must be ready within 60 seconds of `docker compose up`.  
- Data persists across `docker compose restart`. Tests reset state by running `docker compose down -v` followed by `up`.  
- Requests and responses are JSON (`application/json`) unless a route says otherwise.  
- All money is in integer cents. All timestamps in responses are UTC ISO 8601 with a `Z` suffix.  
- IDs are opaque strings. Clients must not be able to guess other resources' IDs.  
- Authenticated requests send `Authorization: Bearer <token>`.

**Environment variables your app must read** (set these defaults in `docker-compose.yml`):

| Variable | Default | Meaning |
| :---- | :---- | :---- |
| `ORDER_HOLD_SECONDS` | `600` | How long a pending order holds inventor
… [17097 more characters truncated]
```

</details>

<details><summary>Tool result</summary>

```
src/lib/pagination.test.ts
src/lib/pagination.ts
src/lib/validation.test.ts
src/lib/validation.ts

db/schema/functions:
orders.sql

src/db:
app-secrets.ts
client.ts
migrate.ts
pagination.ts
schema-files.test.ts
schema-files.ts

src/lib/auth:
login.ts
passwords.ts
register.ts
tokens.ts
users.ts

src/lib/events:
events.ts
local-time.test.ts
local-time.ts
scope.test.ts
scope.ts
ticket-types.ts

src/lib/http:
body.ts
errors.ts
require-auth.ts
require-member.ts

src/lib/orders:
create-order.ts
mock-card.test.ts
mock-card.ts
order-access.ts
order-views.ts
orders.ts
pay-order.ts

src/lib/orgs:
members.ts
orgs.ts

src/test:
auth.ts
events.ts
http.ts
orders.ts
orgs.ts
(eval):1: no matches found: --include=*.sql
# `docker compose up` starts everything. No container_name pins, so several stacks can
# run side by side under their own COMPOSE_PROJECT_NAME and GATEHOUSE_PORT.
services:
  # Generates a random database password on first boot and keeps it in a volume, so no
  # credential is ever written in the repo. `down -v` discards it with the data.
  secrets:
    image: postgres:17-alpine
    command:
      - sh
      - -c
      - |
        umask 077
        if [ ! -s /secrets/db-password ]; then
          head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > /secrets/db-password
        fi
        chown 70:70 /secrets/db-password
        cp /secrets/db-password /secrets/app-db-password
        chown 1000:1000 /secrets/app-db-password
    volumes:
      - secrets:/secrets

  db:
    image: postgres:17-alpine
    environment:
      POSTGRES_DB: gatehouse
      POSTGRES_USER: gatehouse
      POSTGRES_PASSWORD_FILE: /secrets/db-password
    volumes:
      - pgdata:/var/lib/postgresql/data
      - secrets:/secrets:ro
    depends_on:
      secrets:
        condition: service_completed_successfully
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U gatehouse -d gatehouse"]
      interval: 1s
      timeout: 3s
      retries: 60
    restart: unless-stopped

  api:
    build: .
    ports:
      - "${GATEHOUSE_PORT:-8080}:8080"
    environment:
      PORT: "8080"
      DATABASE_HOST: db
      DATABASE_PORT: "5432"
      DATABASE_NAME: gatehouse
      DATABASE_USER: gatehouse
      DATABASE_PASSWORD_FILE: /secrets/app-db-password
      ORDER_HOLD_SECONDS: "${ORDER_HOLD_SECONDS:-600}"
      WEBHOOK_RETRY_BASE_SECONDS: "${WEBHOOK_RETRY_BASE_SECONDS:-2}"
      WEBHOOK_ALLOWED_HOSTS: "${WEBHOOK_ALLOWED_HOSTS:-}"
    volumes:
      - secrets:/secrets:ro
    depends_on:
      db:
        condition: service_healthy
    # Healthy once /api/health answers, so `bun start` returns only when the API is ready.
    healthcheck:
      test:
        [
          "CMD",
          "bun",
          "-e",
          "fetch('http://localhost:8080/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))",
        ]
      interval: 1s
      timeout: 3s
      retries: 60
    restart: unless-stopped

volumes:
  pgdata:
  secrets:
{
  "name": "gatehouse",
  "version": "0.1
… [756 more characters truncated]
```

</details>

**Tool call: `Bash`**

_Read scope, middleware, errors and entry_

```sh
cat src/lib/events/scope.ts src/lib/http/require-member.ts src/lib/http/errors.ts src/lib/http/body.ts; ls src; cat src/index.ts 2>/dev/null || ls src/*.ts
```

**Tool call: `Bash`**

_Read payment code and schemas_

```sh
cat src/lib/orders/pay-order.ts db/schema/06-orders.sql db/schema/09-ledger.sql; wc -l db/schema/functions/orders.sql src/db/*.ts
```

<details><summary>Tool result</summary>

```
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
  ({ outcome: "approved", last4: cardLast4(cardNumber) }) as const;

/**
 * Pays a pending Order in one transaction:
 *
 * 1. Locks the order row, so concurrent payments of one order run one at a time.
 * 2. The order must be `pending` and not past `expires_at` (409 `invalid_order_state`),
 *    checked before the card, so a declined card on a paid order is still 409.
 * 3. A declined card changes nothing (402), and the order stays pending.
 * 4. The conditional transition `pending → paid` (`WHERE status = 'pending' AND
 *    expires_at > now()`) is the guard; then the held units of each Ticket Type move to
 *    `sold` (types locked in id order, after the order: see `expire_overdue_orders`), one
 *    Ticket is issued per unit at its item's locked-in price, and one `payment` ledger
 *    entry is written for the total.
 */
export async function payOrder(input: PayOrderInput): Promise<PayOrderResult> {
  return db().begin(async (tx): Promise<PayOrderResult> => {
    const [current] = await tx<{ status: string; overdue: boolean }[]>`
      SELECT status, expires_at <= now() AS overdue FROM orders
      WHERE id = ${input.orderId} AND user_id = ${input.buyer.id}
      FOR UPDATE`;
    if (!current) return { ok: false, code: "not_found" };
    if (current.status !== "pending" || current.overdue) {
      return { ok: false, code: "invalid_order_state" };
    }
    if (input.card.outcome === "declined") return { ok: false, code: "payment_declined" };

    const [orderRow] = await tx<(OrderRow & { org_id: string })[]>`
      UPDATE orders o SET status = 'paid', card_last4 = ${input.card.last4}, updated_at = now()
      FROM events e
      WHERE o.id = ${input.orderId} AND e.id = o.event_id
        AND o.status = 'pending' AND o.expires_at > now()
      RETURNING ${tx(ORDER_COLUMNS.map((column) => `o.${column}`))}, e.org_id`;
    // Unreachable while the order row is locked; throwing rolls everything back.
    if (!orderRow) throw new Error("order payment transition failed under lock");

    const items = await tx<OrderItem[]>`
      SELECT ticke
… [4452 more characters truncated]
```

</details>

<details><summary>Tool result</summary>

```
import type { PendingQuery, Row } from "postgres";
import type { Sql } from "../../db/client.ts";
import type { Role } from "../orgs/orgs.ts";

/**
 * The Event Scope seam (ADR 0003). Every org route that takes an event finds it through
 * `findEventInScope` (src/lib/events/events.ts), and every org list of events, orders or
 * attendees adds `coveredEventsCondition`. Until Teams exist (#25) there is no team tree,
 * so the scope is fixed to "everything"; #25 swaps in the real resolver here.
 */

/** Team ids, or every team in the org. */
export type TeamIds = "all" | readonly string[];

/**
 * What a Member sees (`covered`) and where they act as a Lead (`led`). The two are separate:
 * seeing everything never implies leading everything.
 */
export type EventScope = { covered: TeamIds; led: TeamIds };

/**
 * Resolves a Member's Event Scope once per request. Without Teams everyone covers every
 * event; Owners lead everywhere and Staff nowhere.
 */
export function resolveEventScope(role: Role): EventScope {
  return { covered: "all", led: role === "owner" ? "all" : [] };
}

/**
 * `AND <the event is covered>` for a list query over events, or nothing when the scope
 * covers everything. `eventsAlias` names the events table in the query, if aliased.
 */
export function coveredEventsCondition(
  sql: Sql,
  scope: EventScope,
  eventsAlias?: string,
): PendingQuery<Row[]> {
  if (scope.covered === "all") return sql``;
  const teamId = sql(eventsAlias ? `${eventsAlias}.team_id` : "team_id");
  // `team_id` arrives with Teams (#25), the only source of a scope that isn't "all".
  return sql`AND (${teamId} IS NULL OR ${teamId} = ANY(${[...scope.covered]}::uuid[]))`;
}
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import type { AuthEnv } from "./require-auth.ts";
import { type EventScope, resolveEventScope } from "../events/scope.ts";
import { findRole, type Role } from "../orgs/orgs.ts";
import { parseId } from "../validation.ts";
import { ApiError } from "./errors.ts";

export type MemberEnv = AuthEnv & {
  Variables: { orgId: string; role: Role; eventScope: EventScope };
};

/**
 * The shared tenant access check for every route under `/api/orgs/:orgId`, mounted once in
 * `src/app.ts` after `requireAuth`. A missing org and a non-Member get the same 404, so nobody learns that
 * another tenant's org exists. Handlers read `c.var.orgId`, `c.var.role` and `c.var.eventScope`.
 */
export const requireMember = createMiddleware<MemberEnv>(async (c, next) => {
  const orgId = parseId(c.req.param("orgId"));
  const role = orgId ? await findRole(orgId, c.var.user.id) : null;
  if (!orgId || !role) throw new ApiError("not_found", "Organization not found.");
  c.set("orgId", orgId);
  c.set("role", role);
  // Resolved once per request (ADR 0003); event lookups and lists apply it.
  c.set("eventScope", resolveEventScope(role));
  await next();
});

/**
 * 403 `forbidden` unless the caller is an Owner. Call it inside the hand
… [6263 more characters truncated]
```

</details>

**Tool call: `Bash`**

_Read app, config, pagination, db_

```sh
cat src/app.ts src/config.ts src/lib/pagination.ts src/db/pagination.ts src/db/client.ts src/db/migrate.ts src/db/app-secrets.ts
```

**Tool call: `Bash`**

_Read order creation and order model_

```sh
cat src/lib/orders/create-order.ts; sed -n 1,200p src/lib/orders/orders.ts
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
import { authRoutes } from "./routes/auth.ts";
import { orgEventRoutes } from "./routes/events.ts";
import { healthRoutes } from "./routes/health.ts";
import { orderRoutes } from "./routes/orders.ts";
import { orgOrderRoutes } from "./routes/org-orders.ts";
import { orgRoutes } from "./routes/orgs.ts";
import { publicEventRoutes } from "./routes/public-events.ts";
import { ticketTypeRoutes } from "./routes/ticket-types.ts";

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

  app.route("/api", healthRoutes);
  app.route("/api", authRoutes);
  // Everything under /api/orgs needs a token, and everything inside one org needs
  // membership (404 otherwise), whichever route file defines it. In Hono `/x/*` also
  // matches `/x`, so these cover the bare paths too.
  app.use("/api/orgs/*", requireAuth);
  app.use("/api/orgs/:orgId/*", requireMember);
  app.route("/api", orgRoutes);
  app.route("/api", orgEventRoutes);
  app.route("/api", ticketTypeRoutes);
  app.route("/api", orgOrderRoutes);
  app.route("/api", publicEventRoutes);
  app.route("/api", orderRoutes);

  app.notFound((c) => c.json(errorBody("not_found", "Route not found."), 404));

  app.onError((error: DriverError, c) => {
    if (error instanceof ApiError) {
      return c.json(errorBody(error.code, error.message), error.status);
    }
    // Client errors raised by Ho
… [9722 more characters truncated]
```

</details>

<details><summary>Tool result</summary>

```
import type { TransactionSql } from "postgres";
import { createHash } from "node:crypto";
import { config } from "../../config.ts";
import { db, type Sql } from "../../db/client.ts";
import {
  insertTickets,
  newTicketCode,
  ORDER_COLUMNS,
  type OrderItem,
  type OrderResponse,
  type OrderRow,
  type Ticket,
  toOrder,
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
 * Null if the key is unused. Routes call i
… [10017 more characters truncated]
```

</details>

### 🤖 Assistant · 18:48:45Z

Oriented on ticket #9 (webhooks: registration, queue table, signed delivery). Now reading route and test conventions before writing the first failing test.

**Tool call: `Bash`**

_Read route, test helper and config conventions_

```sh
sed -n 1,80p src/routes/org-orders.ts; cat src/test/http.ts src/test/orgs.ts src/test/orders.ts | head -200; sed -n 1,60p src/payment.integration.test.ts; cat vitest.integration.config.ts db/schema/functions/orders.sql; cat src/lib/validation.ts | head -60
```

<details><summary>Tool result</summary>

```
import { Hono } from "hono";
import type { MemberEnv } from "../lib/http/require-member.ts";
import { listOrgOrders } from "../lib/orders/order-views.ts";
import { parsePageQuery } from "../lib/pagination.ts";

/**
 * Org-side order routes, under `/orgs/:orgId/orders`. Owners and Staff see the orders of
 * the events their Event Scope covers. Auth and the Member check are mounted in src/app.ts.
 */
export const orgOrderRoutes = new Hono<MemberEnv>();

orgOrderRoutes.get("/orgs/:orgId/orders", async (c) => {
  const cursorScope = `org-orders:${c.var.orgId}`;
  const page = parsePageQuery(c.req.query(), cursorScope);
  return c.json(await listOrgOrders(c.var.eventScope, c.var.orgId, page, cursorScope));
});
/** Base URL of the stack under test, the same seam the hidden suite uses. */
export const baseUrl = (process.env.GATEHOUSE_URL ?? "http://localhost:8080").replace(/\/$/, "");

/** `text` is the raw body, for byte-level comparisons. */
export type ApiResponse = { status: number; headers: Headers; body: unknown; text: string };

/** Calls the API and returns the status, headers and parsed JSON body (or raw text). */
export async function api(path: string, init: RequestInit = {}): Promise<ApiResponse> {
  const response = await fetch(`${baseUrl}${path}`, init);
  const text = await response.text();
  let body: unknown = text;
  try {
    body = text === "" ? null : JSON.parse(text);
  } catch {
    // Not JSON: keep the raw text.
  }
  return { status: response.status, headers: response.headers, body, text };
}
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { jsonRequest, registeredUser } from "./auth.ts";
import { api } from "./http.ts";

/** A slug no other test uses. */
export const uniqueSlug = () => `org-${randomUUID().slice(0, 8)}`;

export const authed = (token: [redacted] RequestInit => ({
  headers: { authorization: `Bearer ${token}` },
});

export const createOrg = (token: string, body: unknown) =>
  api("/api/orgs", jsonRequest("POST", body, token));

const orgBody = z.object({ org: z.object({ id: z.string() }) });

/** Registers a user who owns a fresh org. */
export async function orgWithOwner() {
  const owner = await registeredUser("Owner");
  const response = await createOrg(owner.token, { name: "Acme", slug: uniqueSlug() });
  if (response.status !== 201) throw new Error(`create org failed: ${response.status}`);
  return { owner, orgId: orgBody.parse(response.body).org.id };
}

export const addMember = (orgId: string, token: string, body: unknown) =>
  api(`/api/orgs/${orgId}/members`, jsonRequest("POST", body, token));

export const changeRole = (orgId: string, userId: string, token: string, body: unknown) =>
  api(`/api/orgs/${orgId}/members/${userId}`, jsonRequest("PATCH", body, token));

export const removeMember = (orgId: string, userId: string, token: string) =>
  api(`/api/orgs/${orgId}/members/${userId}`, { method: "DELETE", ...authed(token) });

/** An org with an owner and a member of the given r
… [11378 more characters truncated]
```

</details>

**Tool call: `Skill`**

```json
{
  "skill": "tdd"
}
```

<details><summary>Tool result</summary>

```
Launching skill: tdd
```

</details>

**Tool call: `Bash`**

_Check scripts and how tests set env_

```sh
ls scripts scripts/*; cat docs/agents/orchestration.md | head -60; grep -rn "GATEHOUSE_PORT\|ORDER_HOLD_SECONDS" --include=*.ts --include=*.md --include=*.sh . | grep -v node_modules | grep -v SPEC | head -20; cat Dockerfile
```

<details><summary>Tool result</summary>

```
scripts:
agents

scripts/agents:
spawn-ticket.sh
tell.sh
# Orchestration

How tickets get built. Based on Matt Pocock's `implement-spec` flow, with Rex sessions as implementers and per-ticket PRs that the user reviews and merges.

## Roles

- **Orchestrator:** the Claude session that started the implementers (today `gatehouse-26`; the spawn script passes its name). It tracks the ticket frontier (`gh api repos/{owner}/{repo}/issues/1/sub_issues`), starts implementers, runs spec checks, relays review comments, triages spec addenda into tickets (`/triage`), and cleans up. It never writes app code and never reads whole diffs.
- **Implementer:** one Claude Code session per ticket, in its own Rex session (`t-<slug>`) and git worktree (`../gatehouse-wt/<slug>`), running `/work-ticket <issue>`. It builds with `/tdd`, opens a PR and reports to `main`.
- **Spec checker:** a fresh read-only subagent started by `main` for each new PR. It checks the diff against the ticket's acceptance criteria, `SPEC.md`, `DECISIONS.md` and the ADRs, and posts its findings as a PR comment. It runs on Opus, or Fable for the money tickets (06, 07, 10, 12 and 13).
- **The user:** reviews and merges every PR. Nothing reaches `main` without their merge.

## Rules

- **At most 3 implementers at once.**
- **Stacked PRs.** When a ticket's only blocker has an open PR, the next ticket branches from that PR's branch and targets it as its base. Merge with merge commits (not squash) so GitHub retargets stacked PRs to `main` cleanly.
- **Isolated stacks.** Each implementer gets its own `GATEHOUSE_PORT` (8081 and up), `GATEHOUSE_URL` and `COMPOSE_PROJECT_NAME`. Port 8080 stays free for runs on `main`.
- **Messages are context pointers** (issue, PR or commit numbers), not copied content.

## Loop

1. Pick tickets from the frontier: every blocker closed, or the only open blocker has a PR (stack on it).
2. Start an implementer with `scripts/agents/spawn-ticket.sh <issue> <slug> <port> [base-branch]`.
3. When an implementer reports `PR #x open`, start `gh event listen --follow` on that PR (state changes, reviews, merge conflicts) instead of polling, and run the spec check. The implementer fixes what it finds, then the PR goes to the user.
4. Forward the user's review comments to that ticket's implementer, which still has its context.
5. After the merge: retarget any PR stacked on that branch to `main` (GitHub doesn't, because head branches aren't deleted automatically), clean up the session and worktree, then recompute the frontier.
6. Spec addenda: `/triage` them into new tickets, and message any in-flight implementer the addendum affects.
(eval):1: no matches found: --include=*.ts
FROM oven/bun:1.4.4-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY tsconfig.json ./
COPY src ./src
COPY db ./db
USER bun
EXPOSE 8080
CMD ["bun", "src/index.ts"]
```

</details>

**Tool call: `Bash`**

_See how expiry tests handle env config_

```sh
sed -n 1,40p src/orders-expiry.integration.test.ts; env | grep -i gatehouse; cat .env 2>/dev/null; cat mise.toml
```

<details><summary>Tool result</summary>

```
import { describe, expect, it } from "vitest";
import { registeredUser } from "./test/auth.ts";
import { updateTicketType } from "./test/events.ts";
import { api } from "./test/http.ts";
import { createOrder, oneLine, onSale, orderBody, pair, remainingOf } from "./test/orders.ts";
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
GATEHOUSE_PORT=8101
GATEHOUSE_URL=http://localhost:8101
PWD=/Users/main/Code/antler-hackathon-2026/gatehouse-wt/08-webhooks
OLDPWD=/Users/main/Code/antler-hackathon-2026/gatehouse-wt/08-webhooks
CLAUDE_CODE_CHILD_NOTES_DIR=/private/tmp/claude-501/-Users-main-Code-antler-hackathon-2026-gatehouse-wt-08-webhooks/c38be843-d318-427b-8071-64ee5b938f62/started
# Dev tooling only: `bun lint` (used by `bun run verify`) exists only in canary builds.
# The Docker image runs the app on stable Bun.
[tools]
"github:oven-sh/bun" = "canary"
```

</details>

**Tool call: `Bash`**

_Check related branches, PRs and tickets_

```sh
git fetch -q; git branch -r; gh pr list --json number,title,headRefName,baseRefName; gh issue view 25 --json title,body -q '.title'; gh issue view 14 --json title -q .title
```

<details><summary>Tool result</summary>

```
origin/06-orders-holds
  origin/07-payment
  origin/18-teams
  origin/19-team-scope
  origin/HEAD -> origin/main
  origin/main
[{"baseRefName":"06-orders-holds","headRefName":"07-payment","number":32,"title":"07: Payment, tickets and order views"},{"baseRefName":"18-teams","headRefName":"19-team-scope","number":31,"title":"19: Team scope on Events"},{"baseRefName":"main","headRefName":"06-orders-holds","number":30,"title":"06: Orders: Holds and idempotency"},{"baseRefName":"main","headRefName":"18-teams","number":29,"title":"18: Teams and Team Memberships"}]
19: Team scope on Events
13: Event cancellation cascade
```

</details>

**Tool call: `Bash`**

_Inspect team-scope branch for led_team_ids_

```sh
git diff main origin/19-team-scope --stat | tail -30; git show origin/19-team-scope:src/lib/events/scope.ts | head -80; git ls-tree -r --name-only origin/19-team-scope db/schema
```

<details><summary>Tool result</summary>

```
DECISIONS.md                         |   5 +
 db/schema/05-teams.sql               |  51 +++++
 db/schema/functions/teams.sql        |  45 +++++
 src/app.ts                           |   2 +
 src/event-scope.integration.test.ts  | 360 +++++++++++++++++++++++++++++++++++
 src/events.integration.test.ts       |   1 +
 src/lib/events/events.ts             | 157 ++++++++++-----
 src/lib/events/scope.test.ts         |  14 --
 src/lib/events/scope.ts              |  69 ++++++-
 src/lib/http/body.ts                 |  11 ++
 src/lib/http/errors.ts               |   3 +
 src/lib/http/require-member.ts       |   2 +-
 src/lib/teams/members.ts             | 168 ++++++++++++++++
 src/lib/teams/teams.ts               | 270 ++++++++++++++++++++++++++
 src/routes/events.ts                 |  64 ++++++-
 src/routes/teams.ts                  | 193 +++++++++++++++++++
 src/team-members.integration.test.ts | 217 +++++++++++++++++++++
 src/teams.integration.test.ts        | 227 ++++++++++++++++++++++
 src/test/teams.ts                    |  48 +++++
 19 files changed, 1828 insertions(+), 79 deletions(-)
import type { PendingQuery, Row, TransactionSql } from "postgres";
import { db, type Sql } from "../../db/client.ts";
import { lockTeamTree } from "../teams/teams.ts";

/**
 * The Event Scope seam (ADR 0003). Every org route that takes an event finds it through
 * `findEventInScope` (src/lib/events/events.ts), and every org list of events, orders or
 * attendees adds `coveredEventsCondition`. Scope is computed only by the SQL functions
 * `covered_team_ids` and `led_team_ids` (db/schema/functions/teams.sql), from the current
 * tree and memberships.
 */

/** Team ids, or every team in the org. */
export type TeamIds = "all" | readonly string[];

/**
 * What a Member sees (`covered`) and where they act as a Lead (`led`). The two are separate:
 * seeing everything never implies leading everything.
 */
export type EventScope = { covered: TeamIds; led: TeamIds };

/** Reads a user's Event Scope with `sql`, a connection or a transaction. */
async function readEventScope(
  sql: Sql | TransactionSql,
  orgId: string,
  userId: string,
): Promise<EventScope> {
  const [row] = await sql<{ covered: string[] | null; led: string[] | null }[]>`
    SELECT covered_team_ids(${orgId}, ${userId}) AS covered,
      led_team_ids(${orgId}, ${userId}) AS led`;
  if (!row) throw new Error("scope query returned no row");
  return { covered: row.covered ?? "all", led: row.led ?? "all" };
}

/**
 * A user's Event Scope in an org. Owners cover and lead every team; Unscoped Staff cover
 * every team and lead none; Scoped Staff cover the subtrees of their teams and lead the
 * subtrees of the teams where they are Lead. A non-member covers and leads nothing.
 * Resolved once per request by `requireMember`, and from an order's org outside `/orgs`.
 */
export async function resolveEventScope(orgId: string, userId: string): Promise<EventScope> {
  return readEventScope(db(), orgId, userId);
}

/*
… [1661 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I've read the spec, the ADRs and the current code. The plan is a webhooks table and a deliveries queue filled in the same transaction as payment, sent by a leased worker; I'm now checking whether Bun can pin the resolved IP to block DNS rebinding.

</details>

**Tool call: `Bash`**

_Test whether Bun's http honours a custom lookup_

```sh
cd /private/tmp/claude-501/s/431130974217/scratchpad && cat > lk.ts <<'EOF'
import http from "node:http";
const srv = Bun.serve({ port: 0, fetch: () => new Response("hi", { status: 201 }) });
let called = false;
const req = http.request({ host: "example.invalid", port: srv.port, path: "/", method: "POST",
  lookup: (h: string, o: any, cb: any) => { called = true; if (o?.all) cb(null, [{address:"127.0.0.1", family:4}]); else cb(null, "127.0.0.1", 4); } },
  (res) => { console.log("status", res.statusCode, "lookup called", called); res.resume(); srv.stop(); });
req.on("error", (e) => { console.log("err", e.message, called); srv.stop(); });
req.end("x");
EOF
bun lk.ts; docker run --rm -v $PWD:/w oven/bun:1.4.4-slim bun /w/lk.ts
```

<details><summary>Tool result</summary>

```
mise ERROR No version is set for shim: bun
Set a global default version with one of the following:
mise use -g bun@1.4.3
mise use -g bun@1.4.4
mise use -g github:oven-sh/bun@canary
mise ERROR Version: 2026.10.17 macos-arm64 (2026-10-20)
mise ERROR Run with --verbose or MISE_VERBOSE=1 for more information
status 201 lookup called true
Shell cwd was reset to /Users/main/Code/antler-hackathon-2026/gatehouse-wt/08-webhooks
```

</details>

**Tool call: `Bash`**

_Read test auth helper and org route style_

```sh
cat src/test/auth.ts | head -40; sed -n 1,200p src/routes/orgs.ts | grep -n "" | sed -n 1,80p; ls src/lib/orgs; sed -n 1,60p src/lib/orgs/members.ts
```

<details><summary>Tool result</summary>

```
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { api } from "./http.ts";

export const TEST_PASSWORD = "correct horse battery";

export const uniqueEmail = () => `user-${randomUUID()}@example.com`;

export const jsonRequest = (method: string, body: unknown, token?: string): RequestInit => ({
  method,
  headers: {
    "content-type": "application/json",
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  },
  body: JSON.stringify(body),
});

export const login = (email: string, password: string) =>
  api("/api/auth/login", jsonRequest("POST", { email, password }));

const authBody = z.object({ user: z.object({ id: z.string() }), token: [redacted] });

/** The token from a register or login response body. */
export function tokenOf(body: unknown): string {
  return authBody.parse(body).token;
}

/** Registers a fresh user and returns their email, id and token. */
export async function registeredUser(name = "Ada") {
  const email = uniqueEmail();
  const response = await api(
    "/api/auth/register",
    jsonRequest("POST", { email, password: [redacted], name }),
  );
  if (response.status !== 201) throw new Error(`register failed: ${response.status}`);
  const body = authBody.parse(response.body);
  return { email, id: body.user.id, token: [redacted] };
}
1:import { Hono } from "hono";
2:import { z } from "zod";
3:import { readJson } from "../lib/http/body.ts";
4:import { ApiError } from "../lib/http/errors.ts";
5:import { assertOwner, type MemberEnv } from "../lib/http/require-member.ts";
6:import {
7:  addMember,
8:  changeMemberRole,
9:  isMember,
10:  listMembers,
11:  type MemberChangeFailure,
12:  removeMember,
13:} from "../lib/orgs/members.ts";
14:import { createOrg, getOrg, listOrgsForUser } from "../lib/orgs/orgs.ts";
15:import { parsePageQuery } from "../lib/pagination.ts";
16:import { emailSchema, nameSchema, parseId, roleSchema, slugSchema } from "../lib/validation.ts";
17:
18:export const orgRoutes = new Hono<MemberEnv>();
19:
20:// Auth and the member check are mounted for all of /api/orgs in src/app.ts.
21:
22:const createOrgBody = z.object({ name: nameSchema, slug: slugSchema });
23:
24:orgRoutes.post("/orgs", async (c) => {
25:  const body = await readJson(c.req.raw, createOrgBody);
26:  const result = await createOrg(c.var.user.id, body);
27:  if (!result.ok) throw new ApiError(result.code, "This slug is already taken.");
28:  return c.json({ org: result.org }, 201);
29:});
30:
31:orgRoutes.get("/orgs", async (c) => {
32:  const scope = `orgs:${c.var.user.id}`;
33:  const page = parsePageQuery(c.req.query(), scope);
34:  return c.json(await listOrgsForUser(c.var.user.id, page, scope));
35:});
36:
37:orgRoutes.get("/orgs/:orgId", async (c) => {
38:  const org = await getOrg(c.var.orgId);
39:  if (!org) throw new ApiError("not_found", "Organization not found.");
40:  return c.json({ org });
41:});
42:
43:orgRoutes.get("/orgs/:orgId/members", async (c) => {
44:  const scope = `org-members:${
… [4163 more characters truncated]
```

</details>

**Tool call: `Bash`**

_Write first webhook tests and run red_

```sh
mkdir -p src/lib/webhooks && cat > src/test/webhooks.ts <<'EOF'
import { z } from "zod";
import { jsonRequest } from "./auth.ts";
import { api } from "./http.ts";
import { authed } from "./orgs.ts";

export const createWebhook = (orgId: string, token: string, body: unknown) =>
  api(`/api/orgs/${orgId}/webhooks`, jsonRequest("POST", body, token));

export const listWebhooks = (orgId: string, token: string, query = "") =>
  api(`/api/orgs/${orgId}/webhooks${query}`, authed(token));

export const deleteWebhook = (orgId: string, webhookId: string, token: string) =>
  api(`/api/orgs/${orgId}/webhooks/${webhookId}`, { method: "DELETE", ...authed(token) });

export const listDeliveries = (orgId: string, webhookId: string, token: string, query = "") =>
  api(`/api/orgs/${orgId}/webhooks/${webhookId}/deliveries${query}`, authed(token));

export const webhookBody = z.object({
  webhook: z.object({
    id: z.string(),
    url: z.string(),
    events: z.array(z.string()),
    created_at: z.string(),
  }),
  secret: [redacted],
});

/** A public-looking URL that is never contacted in tests that don't deliver. */
export const PUBLIC_URL = "https://93.184.215.14/hooks";
EOF
cat > src/webhooks.integration.test.ts <<'EOF'
import { describe, expect, it } from "vitest";
import { api } from "./test/http.ts";
import { orgWithMember, orgWithOwner } from "./test/orgs.ts";
import {
  createWebhook,
  deleteWebhook,
  listDeliveries,
  listWebhooks,
  PUBLIC_URL,
  webhookBody,
} from "./test/webhooks.ts";

describe("webhook registration", () => {
  it("creates a webhook and shows its secret only once", async () => {
    const { owner, orgId } = await orgWithOwner();

    const created = await createWebhook(orgId, owner.token, {
      url: PUBLIC_URL,
      events: ["order.paid", "order.refunded"],
    });

    expect(created.status).toBe(201);
    const { webhook, secret } = webhookBody.parse(created.body);
    expect(webhook).toMatchObject({ url: PUBLIC_URL, events: ["order.paid", "order.refunded"] });
    expect(webhook.created_at).toMatch(/Z$/);
    expect(secret.length).toBeGreaterThanOrEqual(32);
    expect(JSON.stringify(webhook)).not.toContain(secret);

    const listed = await listWebhooks(orgId, owner.token);
    expect(listed.status).toBe(200);
    expect(listed.body).toMatchObject({ items: [{ id: webhook.id }], next_cursor: null });
    expect(listed.text).not.toContain(secret);
  });

  it("deletes a webhook", async () => {
    const { owner, orgId } = await orgWithOwner();
    const created = await createWebhook(orgId, owner.token, {
      url: PUBLIC_URL,
      events: ["order.paid"],
    });
    const { id } = webhookBody.parse(created.body).webhook;

    expect((await deleteWebhook(orgId, id, owner.token)).status).toBe(204);
    expect((await deleteWebhook(orgId, id, owner.token)).status).toBe(404);
    expect((await listDeliveries(orgId, id, owner.token)).status).toBe(404);
    expect(await listWebhooks(orgId, owner.token)).toMatchObject({ body: { items: [] } });
  });

  it("is Owner only: Staff get 403, outsiders and other orgs 404", async () => {
    const { owner, orgId, member } = await orgWithMember("staff");
    const created = await createWebhook(orgId, owner.token, {
      url: PUBLIC_URL,
      events: ["order.paid"],
    });
    const { id } = webhookBody.parse(created.body).webhook;
    const body = { url: PUBLIC_URL, events: ["order.paid"] };

    expect((await createWebhook(orgId, member.token, body)).status).toBe(403);
    expect((await listWebhooks(orgId, member.token)).status).toBe(403);
    expect((await deleteWebhook(orgId, id, member.token)).status).toBe(403);
    expect((await listDeliveries(orgId, id, member.token)).status).toBe(403);
    // Invalid bodies from Staff are still 403 (403 before 400).
    expect((await createWebhook(orgId, member.token, { url: 1 })).status).toBe(403);

    const other = await orgWithOwner();
    expect((await deleteWebhook(other.orgId, id, other.owner.token)).status).toBe(404);
  
… [1890 more characters truncated]
```

<details><summary>Tool result</summary>

```
Container gh-08-webhooks-db-1 Healthy 
 Container gh-08-webhooks-api-1 Healthy 
$ bun --bun vitest run --config vitest.integration.config.ts src/webhooks.integration.test.ts
error: Script not found "vitest"
error: script "test:integration" exited with code 1
```

</details>

**Tool call: `Bash`**

_Install deps and run red tests_

```sh
bun install 2>&1 | tail -1; bun run test:integration src/webhooks.integration.test.ts 2>&1 | tail -8
```

<details><summary>Tool result</summary>

```
45 packages installed [106.00ms]

 Test Files  1 failed (1)
      Tests  5 failed (5)
   Start at  13:50:35
   Duration  289ms (tests 80%, transform 11%, import 8%, worker 1%)

error: "vitest" exited with code 1
error: script "test:integration" exited with code 1
```

</details>

**Tool call: `Bash`**

_Check schema ordering and org lib style_

```sh
cat db/schema/03-orgs.sql | head -30; cat src/db/schema-files.ts | sed -n 1,26p; sed -n 1,40p src/lib/orgs/orgs.ts
```

<details><summary>Tool result</summary>

```
-- Organizations. Slug format is checked in the API and again here.
CREATE TABLE IF NOT EXISTS orgs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9-]{3,40}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS orgs_slug_key ON orgs (slug);

-- Members: one role per user per org. Changes that could drop the last owner lock the
-- org row first (see src/lib/orgs/members.ts).
CREATE TABLE IF NOT EXISTS org_members (
  org_id uuid NOT NULL REFERENCES orgs (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'staff')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, user_id)
);

-- Member list pages, and the caller's org list.
CREATE INDEX IF NOT EXISTS org_members_org_page_idx ON org_members (org_id, created_at, user_id);
CREATE INDEX IF NOT EXISTS org_members_user_idx ON org_members (user_id);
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
    join(schemaDir, path),
  );
}
import { db } from "../../db/client.ts";
import { afterCursor, sortKey } from "../../db/pagination.ts";
import { buildPage, type Page, type PageRequest } from "../pagination.ts";

export type Role = "owner" | "staff";

/** An Organization as returned by the API. */
export type Org = { id: string; name: string; slug: string; created_at: string };

type OrgRow = { id: string; name: string; slug: string; created_at: Date };

function toOrg(row: OrgRow): Org {
  return { id: row.id, name: row.name, slug: row.slug, created_at: row.created_at.toISOString() };
}

export type CreateOrgResult = { ok: true; org: Org } | { ok: false; code: "slug_taken" };

/** Creates an Organization with its creator as the first Owner. */
export async function createOrg(
  creatorId: string,
  input: { name: string; slug: str
… [916 more characters truncated]
```

</details>

**Tool call: `Write`**

```json
{
  "file_path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/08-webhooks/db/schema/10-webhooks.sql",
  "content": "-- Webhooks. `kind` is fixed at creation (DECISIONS \"Teams\"): an Owner creates an `org`\n-- Webhook, a non-owner Lead a `lead` Webhook. The secret is kept as is, since every\n-- Delivery Attempt is signed with it; the API returns it only at creation.\nCREATE TABLE IF NOT EXISTS webhooks (\n  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),\n  org_id uuid NOT NULL REFERENCES orgs (id) ON DELETE CASCADE,\n  created_by uuid NOT NULL REFERENCES users (id),\n  kind text NOT NULL CHECK (kind IN ('org', 'lead')),\n  url text NOT NULL,\n  events text[] NOT NULL,\n  secret text NOT NULL,\n  created_at timestamptz NOT NULL DEFAULT now()\n);\n\n-- The webhook list pages, and selection of an org's webhooks for a Delivery.\nCREATE INDEX IF NOT EXISTS webhooks_org_page_idx ON webhooks (org_id, created_at, id);\n\n-- Deliveries: the queue table (ADR 0002). One row per occurrence per subscribed Webhook,\n-- inserted by `enqueue_webhook_deliveries` in the same transaction as the action. `body`\n-- is the exact JSON sent on every attempt; `occurrence_id` is its `id`, shared by every\n-- Webhook that receives the occurrence. The worker claims a due row by setting\n-- `leased_until`, sends it, then records the attempt and the next due time in one\n-- transaction. A crash mid-send leaves the lease to run out, and the row is sent again.\nCREATE TABLE IF NOT EXISTS webhook_deliveries (\n  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),\n  webhook_id uuid NOT NULL REFERENCES webhooks (id) ON DELETE CASCADE,\n  occurrence_id uuid NOT NULL,\n  type text NOT NULL,\n  body text NOT NULL,\n  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed')),\n  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),\n  next_attempt_at timestamptz NOT NULL DEFAULT now(),\n  leased_until timestamptz,\n  created_at timestamptz NOT NULL DEFAULT now(),\n  UNIQUE (webhook_id, occurrence_id)\n);\n\n-- The worker's claim: due pending deliveries, oldest due first.\nCREATE INDEX IF NOT EXISTS webhook_deliveries_due_idx ON webhook_deliveries (next_attempt_at)\n  WHERE status = 'pending';\n\n-- Delivery Attempts: one row per HTTP request made. `status_code` is null when there was\n-- no response (timeout, connection error, blocked address).\nCREATE TABLE IF NOT EXISTS webhook_delivery_attempts (\n  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),\n  delivery_id uuid NOT NULL REFERENCES webhook_deliveries (id) ON DELETE CASCADE,\n  webhook_id uuid NOT NULL REFERENCES webhooks (id) ON DELETE CASCADE,\n  attempt integer NOT NULL CHECK (attempt BETWEEN 1 AND 5),\n  status_code integer,\n  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),\n  UNIQUE (delivery_id, attempt)\n);\n\n-- The deliveries list pages, per webhook.\nCREATE INDEX IF NOT EXISTS webhook_delivery_attempts_page_idx\n  ON webhook_delivery_attempts (webhook_id, created_at, id);\n"
}
```

<details><summary>Tool result</summary>

```
File created successfully at: /Users/main/Code/antler-hackathon-2026/gatehouse-wt/08-webhooks/db/schema/10-webhooks.sql (file state is current in your context — no need to Read it back)
```

</details>

### 🤖 Assistant · 18:50:53Z

Writing the schema and the delivery-selection SQL function now; then the lib and routes for registration.

**Tool call: `Write`**

```json
{
  "file_path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/08-webhooks/db/schema/functions/webhooks.sql",
  "content": "-- Whether a Webhook receives an occurrence of `p_type` for Event `p_event_id` (null for\n-- an occurrence with no Event). This is the one place that chooses webhooks for a\n-- Delivery (ADR 0002, ADR 0003):\n--\n-- - An Org Webhook receives every occurrence it subscribes to.\n-- - A Lead Webhook receives only occurrences for an Event its creator leads right now, so\n--   a null Event matches none. Until Teams land (#25) nobody leads an Event, so no Lead\n--   Webhook matches; the Teams merge replaces `false` below with\n--   `p_event_id = ANY(<events in led_team_ids(w.org_id, w.created_by)>)`.\nCREATE OR REPLACE FUNCTION webhook_receives(w webhooks, p_type text, p_event_id uuid)\nRETURNS boolean\nLANGUAGE sql STABLE AS $$\n  SELECT p_type = ANY(w.events)\n    AND (w.kind = 'org' OR (w.kind = 'lead' AND p_event_id IS NOT NULL AND false));\n$$;\n\n-- Queues one Delivery per subscribed Webhook of the org for one occurrence. Call it inside\n-- the transaction of the action that caused it (payment, refund, check-in, promotion,\n-- cancellation), so the Delivery exists if and only if the action commits. `p_data` is the\n-- body's `data` (never ticket codes). Every Delivery of the occurrence carries one `id`\n-- and one `created_at`. Returns how many Deliveries were queued.\nCREATE OR REPLACE FUNCTION enqueue_webhook_deliveries(\n  p_org_id uuid, p_event_id uuid, p_type text, p_data jsonb)\nRETURNS integer\nLANGUAGE plpgsql AS $$\nDECLARE\n  occurrence uuid := gen_random_uuid();\n  body text;\n  queued integer;\nBEGIN\n  body := json_build_object(\n    'id', occurrence,\n    'type', p_type,\n    'created_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"'),\n    'data', p_data)::text;\n\n  INSERT INTO webhook_deliveries (webhook_id, occurrence_id, type, body)\n  SELECT w.id, occurrence, p_type, body\n  FROM webhooks w\n  WHERE w.org_id = p_org_id AND webhook_receives(w, p_type, p_event_id);\n  GET DIAGNOSTICS queued = ROW_COUNT;\n\n  -- Wakes the worker straight away; it also polls, so a lost notification only delays.\n  IF queued > 0 THEN\n    PERFORM pg_notify('webhook_deliveries', '');\n  END IF;\n  RETURN queued;\nEND;\n$$;\n"
}
```

<details><summary>Tool result</summary>

```
File created successfully at: /Users/main/Code/antler-hackathon-2026/gatehouse-wt/08-webhooks/db/schema/functions/webhooks.sql (file state is current in your context — no need to Read it back)
```

</details>

**Tool call: `Write`**

```json
{
  "file_path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/08-webhooks/src/lib/webhooks/addresses.ts",
  "content": "import { isIP } from \"node:net\";\n\n/**\n * Which addresses a Webhook may never reach: loopback, private, link-local, cloud metadata\n * and other non-public ranges (SPEC \"URL rules\"). Pure, so it is unit tested.\n */\n\ntype Range = readonly [base: bigint, prefix: number];\n\nconst BLOCKED_V4: readonly (readonly [string, number])[] = [\n  [\"0.0.0.0\", 8], // \"this network\"\n  [\"10.0.0.0\", 8], // private\n  [\"100.64.0.0\", 10], // carrier-grade NAT (Alibaba metadata is 100.100.100.200)\n  [\"127.0.0.0\", 8], // loopback\n  [\"169.254.0.0\", 16], // link-local, AWS/GCP/Azure metadata\n  [\"172.16.0.0\", 12], // private\n  [\"192.0.0.0\", 24], // IETF protocol assignments (Oracle metadata 192.0.0.192)\n  [\"192.0.2.0\", 24], // documentation\n  [\"192.168.0.0\", 16], // private\n  [\"198.18.0.0\", 15], // benchmarking\n  [\"198.51.100.0\", 24], // documentation\n  [\"203.0.113.0\", 24], // documentation\n  [\"224.0.0.0\", 4], // multicast\n  [\"240.0.0.0\", 4], // reserved and broadcast\n];\n\nconst BLOCKED_V6: readonly (readonly [string, number])[] = [\n  [\"::\", 128], // unspecified\n  [\"::1\", 128], // loopback\n  [\"100::\", 64], // discard\n  [\"2001:db8::\", 32], // documentation\n  [\"fc00::\", 7], // unique local (AWS metadata fd00:ec2::254)\n  [\"fe80::\", 10], // link-local\n  [\"fec0::\", 10], // site-local (deprecated)\n  [\"ff00::\", 8], // multicast\n];\n\nfunction v4ToBigInt(address: string): bigint {\n  return address.split(\".\").reduce((acc, part) => (acc << 8n) | BigInt(Number(part)), 0n);\n}\n\nfunction v6ToBigInt(address: string): bigint {\n  let text = address.toLowerCase();\n  const zone = text.indexOf(\"%\");\n  if (zone !== -1) text = text.slice(0, zone);\n  // A trailing dotted quad (::ffff:1.2.3.4) becomes two hex groups.\n  const dotted = /(\\d+\\.\\d+\\.\\d+\\.\\d+)$/.exec(text);\n  if (dotted?.[1]) {\n    const v4 = v4ToBigInt(dotted[1]);\n    text = `${text.slice(0, -dotted[1].length)}${(v4 >> 16n).toString(16)}:${(v4 & 0xffffn).toString(16)}`;\n  }\n  const [head = \"\", tail] = text.split(\"::\");\n  const headGroups = head === \"\" ? [] : head.split(\":\");\n  const tailGroups = tail === undefined || tail === \"\" ? [] : tail.split(\":\");\n  const missing = 8 - headGroups.length - tailGroups.length;\n  const groups = [...headGroups, ...Array<string>(tail === undefined ? 0 : missing).fill(\"0\"), ...tailGroups];\n  return groups.reduce((acc, group) => (acc << 16n) | BigInt(parseInt(group, 16)), 0n);\n}\n\nconst ranges = (list: typeof BLOCKED_V4, toBigInt: (a: string) => bigint): Range[] =>\n  list.map(([base, prefix]) => [toBigInt(base), prefix] as const);\n\nconst V4_RANGES = ranges(BLOCKED_V4, v4ToBigInt);\nconst V6_RANGES = ranges(BLOCKED_V6, v6ToBigInt);\n\nconst inRange = (value: bigint, bits: number, [base, prefix]: Range) =>\n  value >> BigInt(bits - prefix) === base >> BigInt(bits - prefix);\n\n/** The IPv4 address an IPv6 address carries (mapped, compatible, NAT64, 6to4), if any. */\nfunction embeddedV4(value: bigint): bigint | null {\n  const high96 = value >> 32n;\n  if (high96 === 0xffffn || high96 === 0n) return value & 0xffffffffn; // ::ffff:a.b.c.d, ::a.b.c.d\n  if (high96 === 0x64ff9b0000000000000000n) return value & 0xffffffffn; // 64:ff9b::/96\n  if (value >> 112n === 0x2002n) return (value >> 80n) & 0xffffffffn; // 2002:AABB:CCDD::/16\n  return null;\n}\n\n/**\n * True when an IP address (v4 or v6 text) is loopback, private, link-local, metadata or\n * otherwise not a public unicast address. Anything that isn't an IP is blocked too.\n */\nexport function isBlockedAddress(address: string): boolean {\n  const family = isIP(address.split(\"%\")[0] ?? \"\");\n  if (family === 4) {\n    const value = v4ToBigInt(address);\n    return V4_RANGES.some((range) => inRange(value, 32, range));\n  }\n  if (family === 6) {\n    const value = v6ToBigInt(a
… [693 more characters truncated]
```

<details><summary>Tool result</summary>

```
File created successfully at: /Users/main/Code/antler-hackathon-2026/gatehouse-wt/08-webhooks/src/lib/webhooks/addresses.ts (file state is current in your context — no need to Read it back)
```

</details>

**Tool call: `Bash`**

_Unit test address blocking_

```sh
cat > src/lib/webhooks/addresses.test.ts <<'EOF'
import { describe, expect, it } from "vitest";
import { isBlockedAddress, isBlockedName } from "./addresses.ts";

describe("isBlockedAddress", () => {
  it.each([
    "127.0.0.1",
    "127.255.0.9",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.100.100.200",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::",
    "fe80::1",
    "fe80::1%eth0",
    "fd00:ec2::254",
    "fc00::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:169.254.169.254",
    "64:ff9b::a9fe:a9fe",
    "2002:7f00:1::",
    "ff02::1",
    "not-an-ip",
  ])("blocks %s", (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each(["93.184.215.14", "8.8.8.8", "172.32.0.1", "192.169.0.1", "2606:4700::1111", "::ffff:8.8.8.8"])(
    "allows %s",
    (address) => {
      expect(isBlockedAddress(address)).toBe(false);
    },
  );
});

describe("isBlockedName", () => {
  it("blocks localhost and metadata names, in any case", () => {
    expect(isBlockedName("LOCALHOST")).toBe(true);
    expect(isBlockedName("api.localhost.")).toBe(true);
    expect(isBlockedName("metadata.google.internal")).toBe(true);
    expect(isBlockedName("example.com")).toBe(false);
  });
});
EOF
bun --bun vitest run src/lib/webhooks 2>&1 | tail -15
```

<details><summary>Tool result</summary>

```
RUN  v5.1.2 /Users/main/Code/antler-hackathon-2026/gatehouse-wt/08-webhooks


 Test Files  1 passed (1)
      Tests  31 passed (31)
   Start at  13:51:26
   Duration  84ms (transform 57%, import 22%, tests 15%, worker 6%)
```

</details>

**Tool call: `Write`**

```json
{
  "file_path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/08-webhooks/src/lib/webhooks/destination.ts",
  "content": "import { lookup } from \"node:dns/promises\";\nimport { isIP } from \"node:net\";\nimport { config } from \"../../config.ts\";\nimport { isBlockedAddress, isBlockedName } from \"./addresses.ts\";\n\n/** Longest Webhook URL accepted. */\nexport const MAX_URL_LENGTH = 2048;\n\n/** A Webhook URL if it is an absolute `http` or `https` URL with a host, else null. */\nexport function parseWebhookUrl(raw: string): URL | null {\n  if (raw.length > MAX_URL_LENGTH || !URL.canParse(raw)) return null;\n  const url = new URL(raw);\n  if (url.protocol !== \"http:\" && url.protocol !== \"https:\") return null;\n  if (url.hostname === \"\") return null;\n  return url;\n}\n\n/** The URL's host without IPv6 brackets, lowercase. */\nexport const hostOf = (url: URL) => url.hostname.replace(/^\\[(.*)\\]$/, \"$1\").toLowerCase();\n\n/** True when the host is listed in `WEBHOOK_ALLOWED_HOSTS` (exact match, case ignored). */\nexport const isAllowedHost = (host: string) => config().WEBHOOK_ALLOWED_HOSTS.includes(host);\n\nexport type Resolution =\n  | { ok: true; addresses: { address: string; family: number }[] }\n  | { ok: false; reason: \"blocked\" | \"unresolved\" };\n\n/**\n * Resolves a Webhook host and checks every address it resolves to. Hosts in\n * `WEBHOOK_ALLOWED_HOSTS` skip the check. A host is blocked when any of its addresses is\n * blocked, so a name with one public and one private record can't reach the private one.\n */\nexport async function resolveHost(host: string): Promise<Resolution> {\n  const family = isIP(host);\n  const allowed = isAllowedHost(host);\n  if (family !== 0) {\n    return allowed || !isBlockedAddress(host)\n      ? { ok: true, addresses: [{ address: host, family }] }\n      : { ok: false, reason: \"blocked\" };\n  }\n  if (!allowed && isBlockedName(host)) return { ok: false, reason: \"blocked\" };\n  let addresses: { address: string; family: number }[];\n  try {\n    addresses = await lookup(host, { all: true, verbatim: true });\n  } catch {\n    return { ok: false, reason: \"unresolved\" };\n  }\n  if (addresses.length === 0) return { ok: false, reason: \"unresolved\" };\n  if (!allowed && addresses.some((entry) => isBlockedAddress(entry.address))) {\n    return { ok: false, reason: \"blocked\" };\n  }\n  return { ok: true, addresses };\n}\n\n/**\n * The registration check: false when the URL's host is, or resolves to, a blocked address.\n * A host that doesn't resolve right now is accepted (it can't point anywhere private yet);\n * every Delivery Attempt checks again.\n */\nexport async function isRegistrableUrl(url: URL): Promise<boolean> {\n  const resolution = await resolveHost(hostOf(url));\n  return resolution.ok || resolution.reason === \"unresolved\";\n}\n"
}
```

<details><summary>Tool result</summary>

```
File created successfully at: /Users/main/Code/antler-hackathon-2026/gatehouse-wt/08-webhooks/src/lib/webhooks/destination.ts (file state is current in your context — no need to Read it back)
```

</details>

**Tool call: `Write`**

```json
{
  "file_path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/08-webhooks/src/lib/webhooks/webhooks.ts",
  "content": "import { randomBytes } from \"node:crypto\";\nimport { db } from \"../../db/client.ts\";\nimport { afterCursor, sortKey } from \"../../db/pagination.ts\";\nimport { buildPage, type Page, type PageRequest } from \"../pagination.ts\";\n\n/** The occurrence types a Webhook can subscribe to (SPEC \"Event types\"). */\nexport const WEBHOOK_EVENT_TYPES = [\n  \"order.paid\",\n  \"order.refunded\",\n  \"ticket.checked_in\",\n  \"waitlist.promoted\",\n  \"event.cancelled\",\n] as const;\n\nexport type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];\n\n/** `org` for a Webhook an Owner created, `lead` for one a non-owner Lead created. */\nexport type WebhookKind = \"org\" | \"lead\";\n\n/** A Webhook as returned by the API: never with its secret. */\nexport type Webhook = {\n  id: string;\n  org_id: string;\n  url: string;\n  events: string[];\n  kind: WebhookKind;\n  created_by: string;\n  created_at: string;\n};\n\ntype WebhookRow = Omit<Webhook, \"created_at\"> & { created_at: Date };\n\nconst WEBHOOK_COLUMNS = [\"id\", \"org_id\", \"url\", \"events\", \"kind\", \"created_by\", \"created_at\"];\n\nconst toWebhook = (row: WebhookRow): Webhook => ({\n  ...row,\n  created_at: row.created_at.toISOString(),\n});\n\n/** A Webhook secret: 256 random bits, hex, prefixed so it is easy to spot if leaked. */\nconst newSecret = () => `whsec_${randomBytes(32).toString(\"hex\")}`;\n\nexport type CreateWebhookInput = {\n  orgId: string;\n  createdBy: string;\n  kind: WebhookKind;\n  url: string;\n  events: readonly WebhookEventType[];\n};\n\n/** Registers a Webhook and returns it with its secret, which is shown only this once. */\nexport async function createWebhook(\n  input: CreateWebhookInput,\n): Promise<{ webhook: Webhook; secret: string }> {\n  const secret = [redacted]  const sql = db();\n  const [row] = await sql<WebhookRow[]>`\n    INSERT INTO webhooks (org_id, created_by, kind, url, events, secret)\n    VALUES (${input.orgId}, ${input.createdBy}, ${input.kind}, ${input.url},\n      ${[...input.events]}::text[], ${secret})\n    RETURNING ${sql(WEBHOOK_COLUMNS)}`;\n  if (!row) throw new Error(\"webhook insert returned no row\");\n  return { webhook: toWebhook(row), secret };\n}\n\n/** A page of an Organization's Webhooks, oldest first. */\nexport async function listWebhooks(\n  orgId: string,\n  page: PageRequest,\n  scope: string,\n): Promise<Page<Webhook>> {\n  const sql = db();\n  const rows = await sql<(WebhookRow & { sort_us: number })[]>`\n    SELECT ${sql(WEBHOOK_COLUMNS)}, ${sortKey(sql)}\n    FROM webhooks\n    WHERE org_id = ${orgId} ${afterCursor(sql, page.after)}\n    ORDER BY created_at, id\n    LIMIT ${page.limit + 1}`;\n  const built = buildPage(rows, page.limit, scope);\n  return { next_cursor: built.next_cursor, items: built.items.map(toWebhook) };\n}\n\n/** True when the Webhook exists in this Organization. */\nexport async function webhookExists(orgId: string, webhookId: string): Promise<boolean> {\n  const [row] = await db()`SELECT 1 FROM webhooks WHERE id = ${webhookId} AND org_id = ${orgId}`;\n  return row !== undefined;\n}\n\n/**\n * Deletes a Webhook with its Deliveries and Delivery Attempts. A Delivery being sent right\n * now still finishes its request, but nothing is recorded for it. False if not found.\n */\nexport async function deleteWebhook(orgId: string, webhookId: string): Promise<boolean> {\n  const deleted = await db()`\n    DELETE FROM webhooks WHERE id = ${webhookId} AND org_id = ${orgId} RETURNING id`;\n  return deleted.length === 1;\n}\n\n/** A Delivery Attempt as returned by the API. */\nexport type DeliveryAttempt = {\n  id: string;\n  /** The Delivery's `id`, as sent in the body: the occurrence's id. */\n  delivery_id: string;\n  type: string;\n  attempt: number;\n  status_code: number | null;\n  created_at: string;\n};\n\ntype AttemptRow = Omit<DeliveryAttempt,
… [907 more characters truncated]
```

<details><summary>Tool result</summary>

```
File created successfully at: /Users/main/Code/antler-hackathon-2026/gatehouse-wt/08-webhooks/src/lib/webhooks/webhooks.ts (file state is current in your context — no need to Read it back)
```

</details>

**Tool call: `Bash`**

_Add webhook routes, rebuild, run tests_

```sh
cat > src/routes/webhooks.ts <<'EOF'
import { Hono } from "hono";
import { z } from "zod";
import { readJson } from "../lib/http/body.ts";
import { ApiError } from "../lib/http/errors.ts";
import { assertOwner, type MemberEnv } from "../lib/http/require-member.ts";
import { parsePageQuery } from "../lib/pagination.ts";
import { parseId } from "../lib/validation.ts";
import { isRegistrableUrl, MAX_URL_LENGTH, parseWebhookUrl } from "../lib/webhooks/destination.ts";
import {
  createWebhook,
  deleteWebhook,
  listDeliveryAttempts,
  listWebhooks,
  WEBHOOK_EVENT_TYPES,
  webhookExists,
} from "../lib/webhooks/webhooks.ts";

/**
 * Webhook routes, under `/orgs/:orgId/webhooks`. Owner only. Auth and the Member check are
 * mounted in src/app.ts.
 */
export const webhookRoutes = new Hono<MemberEnv>();

const createWebhookBody = z.object({
  url: z
    .string()
    .max(MAX_URL_LENGTH)
    .refine((url) => parseWebhookUrl(url) !== null, "url must be an http or https URL."),
  events: z
    .array(z.enum(WEBHOOK_EVENT_TYPES))
    .min(1)
    .max(WEBHOOK_EVENT_TYPES.length * 4)
    .transform((events) => [...new Set(events)]),
});

webhookRoutes.post("/orgs/:orgId/webhooks", async (c) => {
  assertOwner(c);
  const body = await readJson(c.req.raw, createWebhookBody);
  const url = parseWebhookUrl(body.url);
  if (!url || !(await isRegistrableUrl(url))) {
    throw new ApiError("validation_error", "url must not point at a private address.");
  }
  const created = await createWebhook({
    orgId: c.var.orgId,
    createdBy: c.var.user.id,
    kind: "org",
    url: body.url,
    events: body.events,
  });
  return c.json(created, 201);
});

webhookRoutes.get("/orgs/:orgId/webhooks", async (c) => {
  assertOwner(c);
  const scope = `webhooks:${c.var.orgId}`;
  const page = parsePageQuery(c.req.query(), scope);
  return c.json(await listWebhooks(c.var.orgId, page, scope));
});

/** The `:webhookId` of this org, or 404. */
async function targetWebhookId(orgId: string, raw: string): Promise<string> {
  const webhookId = parseId(raw);
  if (!webhookId || !(await webhookExists(orgId, webhookId))) {
    throw new ApiError("not_found", "Webhook not found.");
  }
  return webhookId;
}

webhookRoutes.delete("/orgs/:orgId/webhooks/:webhookId", async (c) => {
  const webhookId = await targetWebhookId(c.var.orgId, c.req.param("webhookId"));
  assertOwner(c);
  if (!(await deleteWebhook(c.var.orgId, webhookId))) {
    throw new ApiError("not_found", "Webhook not found.");
  }
  return c.body(null, 204);
});

webhookRoutes.get("/orgs/:orgId/webhooks/:webhookId/deliveries", async (c) => {
  const webhookId = await targetWebhookId(c.var.orgId, c.req.param("webhookId"));
  assertOwner(c);
  const scope = `webhook-deliveries:${webhookId}`;
  const page = parsePageQuery(c.req.query(), scope);
  return c.json(await listDeliveryAttempts(webhookId, page, scope));
});
EOF
python3 - <<'EOF'
p='src/app.ts'; s=open(p).read()
s=s.replace('import { ticketTypeRoutes } from "./routes/ticket-types.ts";','import { ticketTypeRoutes } from "./routes/ticket-types.ts";\nimport { webhookRoutes } from "./routes/webhooks.ts";')
s=s.replace('  app.route("/api", orderRoutes);\n','  app.route("/api", orderRoutes);\n  app.route("/api", webhookRoutes);\n')
open(p,'w').write(s)
EOF
bun run start 2>&1 | tail -1; bun run test:integration src/webhooks.integration.test.ts 2>&1 | grep -E "✓|×|FAIL|Tests|Error|expected" | head -20
```

<details><summary>Tool result</summary>

```
Container gh-08-webhooks-api-1 Healthy 
      Tests  5 passed (5)
```

</details>

### 🤖 Assistant · 18:52:13Z

Registration slice is green (create/list/delete/403/404/400). Committing, then the private-address rules.

**Tool call: `Bash`**

_Commit and push registration slice_

```sh
bun fmt >/dev/null 2>&1; git add -A && git commit -qm "Register, list and delete webhooks

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && git push -qu origin HEAD:08-webhooks 2>&1 | tail -2; git log --oneline -1
```

<details><summary>Tool result</summary>

```
remote:      https://github.com/jakegoodmandev/gatehouse/pull/new/08-webhooks        
remote: 
663e9d6 Register, list and delete webhooks
```

</details>

**Tool call: `Bash`**

_Add private-URL registration tests_

```sh
cat >> src/webhooks.integration.test.ts <<'EOF'

describe("webhook URL rules at registration", () => {
  it.each([
    "http://127.0.0.1/hook",
    "http://localhost:8080/hook",
    "http://LOCALHOST/hook",
    "http://10.0.0.5/hook",
    "http://172.20.1.1/hook",
    "http://192.168.0.10/hook",
    "http://169.254.169.254/latest/meta-data/",
    "http://metadata.google.internal/computeMetadata/v1/",
    "http://[::1]/hook",
    "http://[fd00:ec2::254]/hook",
    "http://[::ffff:127.0.0.1]/hook",
    "http://2130706433/hook",
    "http://0x7f.0.0.1/hook",
    "http://0/hook",
    "http://localtest.me/hook",
  ])("rejects %s with 400", async (url) => {
    const { owner, orgId } = await orgWithOwner();
    const response = await createWebhook(orgId, owner.token, { url, events: ["order.paid"] });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: "validation_error" } });
  });
});
EOF
bun run test:integration src/webhooks.integration.test.ts 2>&1 | grep -E "×|Tests" | head -20
```

<details><summary>Tool result</summary>

```
Tests  20 passed (20)
```

</details>

**Tool call: `Write`**

```json
{
  "file_path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/08-webhooks/src/lib/webhooks/send.ts",
  "content": "import { createHmac } from \"node:crypto\";\nimport http from \"node:http\";\nimport https from \"node:https\";\nimport type { LookupFunction } from \"node:net\";\nimport { hostOf, parseWebhookUrl, resolveHost } from \"./destination.ts\";\n\n/** No response within this long is a failed Delivery Attempt (SPEC \"Delivery\"). */\nexport const ATTEMPT_TIMEOUT_MS = 5000;\n\n/** `sha256=<hex>`: HMAC-SHA256 of `timestamp + \".\" + body`, keyed with the Webhook secret. */\nexport function signature(secret: string, timestamp: number, body: string): string {\n  return `sha256=${createHmac(\"sha256\", secret).update(`${timestamp}.${body}`).digest(\"hex\")}`;\n}\n\n/**\n * Resolves the host at connect time and refuses blocked addresses, so the address checked\n * is the address connected to: a DNS answer that changes after registration (rebinding)\n * can't reach a private address. Hosts in `WEBHOOK_ALLOWED_HOSTS` are resolved unchecked.\n */\nconst guardedLookup: LookupFunction = (hostname, options, callback) => {\n  resolveHost(hostname.toLowerCase()).then(\n    (resolution) => {\n      if (!resolution.ok) {\n        callback(Object.assign(new Error(`webhook host ${resolution.reason}`), { code: \"EBLOCKED\" }), \"\", 0);\n        return;\n      }\n      if (options.all) {\n        callback(null, resolution.addresses);\n        return;\n      }\n      const wanted = options.family === 6 || options.family === 4 ? options.family : 0;\n      const first =\n        resolution.addresses.find((entry) => wanted === 0 || entry.family === wanted) ??\n        resolution.addresses[0];\n      if (!first) {\n        callback(Object.assign(new Error(\"webhook host unresolved\"), { code: \"ENOTFOUND\" }), \"\", 0);\n        return;\n      }\n      callback(null, first.address, first.family);\n    },\n    (error: unknown) => {\n      callback(error instanceof Error ? error : new Error(\"lookup failed\"), \"\", 0);\n    },\n  );\n};\n\n/**\n * Makes one Delivery Attempt: a signed `POST` of `body` to `url`. Returns the response\n * status, or null when there was no response: a blocked or unresolvable host, a\n * connection error, or no response headers within 5 seconds. Redirects are not followed.\n * Never throws.\n */\nexport async function sendAttempt(url: string, secret: string, body: string): Promise<number | null> {\n  const parsed = parseWebhookUrl(url);\n  if (!parsed) return null;\n  // IP literals never reach the lookup, so they are checked here.\n  const resolution = await resolveHost(hostOf(parsed));\n  if (!resolution.ok) return null;\n\n  const timestamp = Math.floor(Date.now() / 1000);\n  const client = parsed.protocol === \"https:\" ? https : http;\n  return new Promise<number | null>((resolve) => {\n    let settled = false;\n    const settle = (status: number | null) => {\n      if (settled) return;\n      settled = true;\n      clearTimeout(timer);\n      request.destroy();\n      resolve(status);\n    };\n    const request = client.request(\n      parsed,\n      {\n        method: \"POST\",\n        agent: false,\n        lookup: guardedLookup,\n        headers: {\n          \"content-type\": \"application/json\",\n          \"content-length\": Buffer.byteLength(body),\n          \"user-agent\": \"Gatehouse-Webhooks/1\",\n          \"x-gatehouse-timestamp\": String(timestamp),\n          \"x-gatehouse-signature\": signature(secret, timestamp, body),\n        },\n      },\n      (response) => {\n        response.resume();\n        settle(response.statusCode ?? null);\n      },\n    );\n    const timer = setTimeout(() => settle(null), ATTEMPT_TIMEOUT_MS);\n    request.on(\"error\", () => settle(null));\n    request.end(body);\n  });\n}\n"
}
```

<details><summary>Tool result</summary>

```
File created successfully at: /Users/main/Code/antler-hackathon-2026/gatehouse-wt/08-webhooks/src/lib/webhooks/send.ts (file state is current in your context — no need to Read it back)
```

</details>

**Tool call: `Write`**

```json
{
  "file_path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/08-webhooks/src/lib/webhooks/worker.ts",
  "content": "import { config } from \"../../config.ts\";\nimport { db } from \"../../db/client.ts\";\nimport { sendAttempt } from \"./send.ts\";\n\n/** A Delivery has at most this many Delivery Attempts. */\nexport const MAX_ATTEMPTS = 5;\n\n/** How long a claimed Delivery stays claimed: longer than one attempt plus recording it. */\nconst LEASE_SECONDS = 30;\n/** Most Deliveries in flight at once, so one slow receiver can't hold up the rest. */\nconst MAX_IN_FLIGHT = 32;\n/** Polling interval; `pg_notify` from `enqueue_webhook_deliveries` wakes it sooner. */\nconst POLL_MS = 250;\n\ntype ClaimedDelivery = { id: string; attempts: number; body: string; url: string; secret: string };\n\n/**\n * The background sender of the Delivery queue (ADR 0002). It claims due Deliveries with\n * `FOR UPDATE SKIP LOCKED` and a lease, sends each outside any transaction, then records\n * the Delivery Attempt and the next due time in one statement:\n *\n * - 2xx: the Delivery succeeded.\n * - Anything else (non-2xx, a redirect, no response within 5s, a blocked host): failed;\n *   the next attempt is due `WEBHOOK_RETRY_BASE_SECONDS × 2^(n − 1)` after attempt n, and\n *   after attempt 5 the Delivery has failed for good.\n *\n * A crash between sending and recording leaves the lease to expire, and the same attempt\n * is sent again with the same body and `id`. At boot the leases of the previous process\n * are cleared, since only one app process runs (docker-compose.yml).\n */\nexport function startDeliveryWorker(): { stop: () => Promise<void> } {\n  const sql = db();\n  const inFlight = new Set<Promise<void>>();\n  let stopped = false;\n  let ticking = false;\n  let again = false;\n\n  async function claim(limit: number): Promise<ClaimedDelivery[]> {\n    return sql<ClaimedDelivery[]>`\n      UPDATE webhook_deliveries d\n      SET leased_until = now() + make_interval(secs => ${LEASE_SECONDS})\n      FROM webhooks w\n      WHERE w.id = d.webhook_id AND d.id IN (\n        SELECT id FROM webhook_deliveries\n        WHERE status = 'pending' AND next_attempt_at <= now()\n          AND (leased_until IS NULL OR leased_until <= now())\n        ORDER BY next_attempt_at\n        LIMIT ${limit}\n        FOR UPDATE SKIP LOCKED)\n      RETURNING d.id, d.attempts, d.body, w.url, w.secret`;\n  }\n\n  async function deliver(delivery: ClaimedDelivery): Promise<void> {\n    const startedAt = new Date();\n    const status = await sendAttempt(delivery.url, delivery.secret, delivery.body);\n    const succeeded = status !== null && status >= 200 && status < 300;\n    const base = config().WEBHOOK_RETRY_BASE_SECONDS;\n    // Guarded on the attempt count it was claimed at: recording happens once per attempt.\n    await sql`\n      WITH recorded AS (\n        UPDATE webhook_deliveries SET\n          attempts = attempts + 1,\n          status = CASE WHEN ${succeeded} THEN 'succeeded'\n            WHEN attempts + 1 >= ${MAX_ATTEMPTS} THEN 'failed' ELSE 'pending' END,\n          next_attempt_at = now() + make_interval(secs => ${base} * power(2, attempts)),\n          leased_until = NULL\n        WHERE id = ${delivery.id} AND status = 'pending' AND attempts = ${delivery.attempts}\n        RETURNING id, webhook_id, attempts\n      )\n      INSERT INTO webhook_delivery_attempts (delivery_id, webhook_id, attempt, status_code, created_at)\n      SELECT id, webhook_id, attempts, ${status}, ${startedAt} FROM recorded`;\n  }\n\n  function track(delivery: ClaimedDelivery): void {\n    const task = deliver(delivery)\n      .catch((error: unknown) => logFailure(\"webhook_record_failed\", error))\n      .finally(() => {\n        inFlight.delete(task);\n        void tick();\n      });\n    inFlight.add(task);\n  }\n\n  async function tick(): Promise<void> {\n    if (stopped) return;\n    if (ticking) {\n      again = true;\n      return;\n    }\n    ticking = true;\n    try {
… [1295 more characters truncated]
```

<details><summary>Tool result</summary>

```
File created successfully at: /Users/main/Code/antler-hackathon-2026/gatehouse-wt/08-webhooks/src/lib/webhooks/worker.ts (file state is current in your context — no need to Read it back)
```

</details>

**Tool call: `Bash`**

_Wire worker and order.paid enqueue; typecheck_

```sh
python3 - <<'EOF'
import re
p='src/index.ts'; s=open(p).read()
s=s.replace('import { setCursorKey } from "./lib/pagination.ts";','import { setCursorKey } from "./lib/pagination.ts";\nimport { startDeliveryWorker } from "./lib/webhooks/worker.ts";')
s=s.replace('const app = createApp();','const deliveryWorker = startDeliveryWorker();\n\nconst app = createApp();')
s=s.replace('  await server.stop();\n','  await server.stop();\n  await deliveryWorker.stop();\n')
open(p,'w').write(s)

p='src/lib/orders/pay-order.ts'; s=open(p).read()
s=s.replace("""      VALUES (${orderRow.org_id}, ${orderRow.id}, 'payment', ${orderRow.total_cents})`;

    return { ok: true, body: { order: toOrder(orderRow, items), tickets } };""","""      VALUES (${orderRow.org_id}, ${orderRow.id}, 'payment', ${orderRow.total_cents})`;

    const order = toOrder(orderRow, items);
    // In this transaction, so the Delivery exists exactly when the payment does (ADR 0002).
    await tx`SELECT enqueue_webhook_deliveries(${orderRow.org_id}, ${orderRow.event_id},
      'order.paid', ${tx.json({ order })})`;
    return { ok: true, body: { order, tickets } };""")
s=s.replace(" *    entry is written for the total.\n"," *    entry is written for the total, and `order.paid` is queued for the org's Webhooks.\n")
open(p,'w').write(s)

p='src/lib/orders/create-order.ts'; s=open(p).read()
s=s.replace("""    const [event] = await tx<{ status: string; started: boolean }[]>`
      SELECT status, starts_at <= now() AS started FROM events""","""    const [event] = await tx<{ org_id: string; status: string; started: boolean }[]>`
      SELECT org_id, status, starts_at <= now() AS started FROM events""")
s=s.replace("""    const body: OrderResponse = { order: toOrder(orderRow, items), tickets };""","""    const body: OrderResponse = { order: toOrder(orderRow, items), tickets };
    if (free) {
      // A $0 order is paid on creation, so it fires `order.paid` like any payment.
      await tx`SELECT enqueue_webhook_deliveries(${event.org_id}, ${input.eventId},
        'order.paid', ${tx.json({ order: body.order })})`;
    }""")
s=s.replace(" *    conditional updates in id order. A $0 order goes straight to `sold` and gets tickets.\n"," *    conditional updates in id order. A $0 order goes straight to `sold`, gets tickets\n *    and queues `order.paid`.\n")
open(p,'w').write(s)
EOF
git diff --stat; bun typecheck 2>&1 | tail -20
```

<details><summary>Tool result</summary>

```
src/index.ts                     |  4 ++++
 src/lib/orders/create-order.ts   | 12 +++++++++---
 src/lib/orders/pay-order.ts      |  8 ++++++--
 src/webhooks.integration.test.ts | 25 +++++++++++++++++++++++++
 4 files changed, 44 insertions(+), 5 deletions(-)
$ bun check
✓ No type errors in 77 files [89.41ms]
```

</details>

**Tool call: `Bash`**

_Add compose host-gateway and test receiver_

```sh
python3 - <<'EOF'
p='docker-compose.yml'; s=open(p).read()
s=s.replace("""    volumes:
      - secrets:/secrets:ro
    depends_on:
      db:""","""    # Lets a test receiver on the host be reached as host.docker.internal on Linux too.
    # It is still blocked as a private address unless WEBHOOK_ALLOWED_HOSTS lists it.
    extra_hosts:
      - "host.docker.internal:host-gateway"
    volumes:
      - secrets:/secrets:ro
    depends_on:
      db:""")
open(p,'w').write(s)
EOF
cat > src/test/receiver.ts <<'EOF'
import { createHmac } from "node:crypto";

/** One request the receiver got. */
export type Received = {
  at: number;
  headers: Headers;
  text: string;
  body: { id: string; type: string; created_at: string; data: Record<string, unknown> };
};

/**
 * Webhook deliveries need a stack that can reach this process: start it with
 * `WEBHOOK_ALLOWED_HOSTS=host.docker.internal` (and a short `WEBHOOK_RETRY_BASE_SECONDS`)
 * and run the tests with the same variables.
 */
export const RECEIVER_HOST = "host.docker.internal";
export const canDeliver = (process.env.WEBHOOK_ALLOWED_HOSTS ?? "")
  .toLowerCase()
  .split(",")
  .map((host) => host.trim())
  .includes(RECEIVER_HOST);
export const retryBaseSeconds = Number(process.env.WEBHOOK_RETRY_BASE_SECONDS ?? 2);

/**
 * An HTTP receiver on the host. `respond` picks each response (default 200). `url(path)`
 * is how the API container reaches it.
 */
export function startReceiver(respond: (request: Received) => Response | Promise<Response> = () => new Response("ok")) {
  const received: Received[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: "0.0.0.0",
    async fetch(request) {
      const text = await request.text();
      const entry: Received = { at: Date.now(), headers: request.headers, text, body: JSON.parse(text) };
      received.push(entry);
      return respond(entry);
    },
  });
  return {
    received,
    url: (path = "/hook") => `http://${RECEIVER_HOST}:${server.port}${path}`,
    stop: () => server.stop(true),
    /** Waits until `count` requests arrived, or throws after `timeoutMs`. */
    async waitFor(count: number, timeoutMs = 10_000): Promise<Received[]> {
      const deadline = Date.now() + timeoutMs;
      while (received.length < count) {
        if (Date.now() > deadline) throw new Error(`received ${received.length} of ${count}`);
        await Bun.sleep(50);
      }
      return received;
    },
  };
}

/** The expected `X-Gatehouse-Signature` for a request. */
export const expectedSignature = (secret: string, timestamp: string, body: string) =>
  `sha256=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
EOF
echo ok
```

<details><summary>Tool result</summary>

```
ok
```

</details>

### 🤖 Assistant · 18:53:34Z

Worker and `order.paid` wiring are written; now writing the delivery tests against a real receiver on the host.

**Tool call: `Bash`**

_Write delivery tests and run them against stack_

```sh
cat > src/webhook-delivery.integration.test.ts <<'EOF'
import { afterEach, describe, expect, it } from "vitest";
import { createdOrderId, GOOD_CARD, oneLine, onSale, createOrder, payOrder } from "./test/orders.ts";
import { orgWithOwner } from "./test/orgs.ts";
import {
  canDeliver,
  expectedSignature,
  retryBaseSeconds,
  startReceiver,
} from "./test/receiver.ts";
import { createWebhook, listDeliveries, webhookBody } from "./test/webhooks.ts";

type Attempt = { delivery_id: string; type: string; attempt: number; status_code: number | null };

const receivers: ReturnType<typeof startReceiver>[] = [];
function receiver(...args: Parameters<typeof startReceiver>) {
  const started = startReceiver(...args);
  receivers.push(started);
  return started;
}
afterEach(async () => {
  await Promise.all(receivers.splice(0).map((r) => r.stop()));
});

async function hook(orgId: string, token: string, url: string, events = ["order.paid"]) {
  const response = await createWebhook(orgId, token, { url, events });
  if (response.status !== 201) throw new Error(`create webhook failed: ${response.status}`);
  return webhookBody.parse(response.body);
}

async function attempts(orgId: string, webhookId: string, token: [redacted] Promise<Attempt[]> {
  const response = await listDeliveries(orgId, webhookId, token);
  expect(response.status).toBe(200);
  return (response.body as { items: Attempt[] }).items;
}

/** Polls the deliveries list until it has `count` attempts. */
async function waitForAttempts(orgId: string, webhookId: string, token: string, count: number, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const items = await attempts(orgId, webhookId, token);
    if (items.length >= count || Date.now() > deadline) return items;
    await Bun.sleep(100);
  }
}

describe.runIf(canDeliver)("webhook delivery", () => {
  it("sends a signed order.paid for a paid order, without ticket codes", async () => {
    const sale = await onSale({ price_cents: 1500 });
    const r = receiver();
    const { webhook, secret } = await hook(sale.orgId, sale.owner.token, r.url());
    const orderId = await createdOrderId(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId, 2));
    const paid = await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD });
    expect(paid.status).toBe(200);

    const [received] = await r.waitFor(1);
    if (!received) throw new Error("nothing received");
    expect(received.body).toMatchObject({
      type: "order.paid",
      data: { order: { id: orderId, status: "paid", total_cents: 3000, card_last4: "4242" } },
    });
    expect(received.body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(received.body.created_at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/);
    const timestamp = received.headers.get("x-gatehouse-timestamp") ?? "";
    expect(Math.abs(Number(timestamp) - Date.now() / 1000)).toBeLessThan(30);
    expect(received.headers.get("x-gatehouse-signature")).toBe(
      expectedSignature(secret, timestamp, received.text),
    );
    expect(received.headers.get("content-type")).toContain("application/json");
    for (const ticket of (paid.body as { tickets: { code: string }[] }).tickets) {
      expect(received.text).not.toContain(ticket.code);
    }

    const listed = await waitForAttempts(sale.orgId, webhook.id, sale.owner.token, 1);
    expect(listed).toMatchObject([
      { delivery_id: received.body.id, type: "order.paid", attempt: 1, status_code: 200 },
    ]);
    expect(JSON.stringify(listed)).not.toContain(secret);
  });

  it("fires order.paid for a free order, and only to subscribed webhooks of the org", async () => {
    const sale = await onSale({ price_cents: 0 });
    const subscribed = receiver();
    const unsubscribed = receiver();
    const otherOrg = receiver();
    await hook(sale.orgId, sale.owner.token, subscribed.url());
    await hook(sale.orgId, sale.owner.token, unsubscribed.url(), ["order.refunded"]);
    const other = await orgWithOwne
… [6765 more characters truncated]
```

<details><summary>Tool result</summary>

```
Container gh-08-webhooks-api-1 Healthy 
      Tests  8 passed (8)
```

</details>

### 🤖 Assistant · 18:54:41Z

Delivery tests all pass (signing, free orders, concurrency, timeout, 5 retries with backoff, redirects, unreachable host). Running the full verify against a fresh stack.

**Tool call: `Bash`**

_Fresh stack and full verify_

```sh
export WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5; bun fmt >/dev/null 2>&1; docker compose down -v >/dev/null 2>&1; bun run start 2>&1 | tail -1; bun run verify 2>&1 | grep -E "error|✗|×|FAIL|Test Files|Tests |warning" | head -30
```
```json
{
  "timeout": 600000
}
```

<details><summary>Tool result</summary>

```
Container gh-08-webhooks-api-1 Healthy 
✓ No type errors in 79 files [64.74ms]
<warning file="src/lib/webhooks/send.ts" line="22" column="5" rule="promise/always-return">
</warning>
<error file="src/lib/webhooks/send.ts" line="24" column="9" rule="promise/no-callback-in-promise">
</error>
<error file="src/lib/webhooks/send.ts" line="32" column="9" rule="promise/no-callback-in-promise">
</error>
<error file="src/lib/webhooks/send.ts" line="40" column="9" rule="promise/no-callback-in-promise">
</error>
<error file="src/lib/webhooks/send.ts" line="43" column="7" rule="promise/no-callback-in-promise">
</error>
<error file="src/lib/webhooks/send.ts" line="46" column="7" rule="promise/no-callback-in-promise">
45 |     (error: unknown) => {
46 |       callback(error instanceof Error ? error : new Error("lookup failed"), "", 0);
</error>
<warning file="src/lib/webhooks/worker.ts" line="99" column="26" rule="no-unmodified-loop-condition">
100 |     } catch (error) {
</warning>
<warning file="src/test/receiver.ts" line="41" column="9" rule="@typescript-eslint/no-unsafe-assignment">
</warning>
<warning file="src/webhook-delivery.integration.test.ts" line="35" column="11" rule="@typescript-eslint/no-unsafe-type-assertion">
</warning>
<warning file="src/webhook-delivery.integration.test.ts" line="81" column="27" rule="@typescript-eslint/no-unsafe-type-assertion">
</warning>
<warning file="src/webhook-delivery.integration.test.ts" line="104" column="22" rule="@typescript-eslint/no-unsafe-type-assertion">
</warning>
<error file="src/webhooks.integration.test.ts" line="86" column="7" rule="vitest/valid-expect">
87 |       expect(response.body).toMatchObject({ error: { code: "validation_error" } });
</error>
<warning file="src/webhooks.integration.test.ts" line="97" column="18" rule="@typescript-eslint/no-unsafe-type-assertion">
```

</details>

**Tool call: `Bash`**

_Fix lint errors and re-lint_

```sh
python3 - <<'EOF'
import re
p='src/lib/webhooks/send.ts'; s=open(p).read()
start=s.index('const guardedLookup: LookupFunction')
end=s.index('};\n', start)+3
s=s[:start]+'''const guardedLookup: LookupFunction = (hostname, options, callback) => {
  const fail = (message: string, code: string) =>
    callback(Object.assign(new Error(message), { code }), "", 0);
  void (async () => {
    let resolution: Resolution;
    try {
      resolution = await resolveHost(hostname.toLowerCase());
    } catch {
      fail("webhook host lookup failed", "ENOTFOUND");
      return;
    }
    if (!resolution.ok) {
      fail(`webhook host ${resolution.reason}`, "EBLOCKED");
      return;
    }
    if (options.all) {
      callback(null, resolution.addresses);
      return;
    }
    const wanted = options.family === 6 || options.family === 4 ? options.family : 0;
    const first =
      resolution.addresses.find((entry) => wanted === 0 || entry.family === wanted) ??
      resolution.addresses[0];
    if (!first) {
      fail("webhook host unresolved", "ENOTFOUND");
      return;
    }
    callback(null, first.address, first.family);
  })();
};
'''+s[end:]
s=s.replace('import { hostOf, parseWebhookUrl, resolveHost } from "./destination.ts";','import { hostOf, parseWebhookUrl, type Resolution, resolveHost } from "./destination.ts";')
open(p,'w').write(s)

p='src/lib/webhooks/worker.ts'; s=open(p).read()
s=s.replace('''      do {
        again = false;
        const room = MAX_IN_FLIGHT - inFlight.size;
        if (room <= 0) break;
        const claimed = await claim(room);
        for (const delivery of claimed) track(delivery);
        if (claimed.length === room) again = true;
      } while (again && !stopped);''','''      for (;;) {
        again = false;
        const room = MAX_IN_FLIGHT - inFlight.size;
        if (room <= 0) break;
        const claimed = await claim(room);
        for (const delivery of claimed) track(delivery);
        // A full claim may have left more due rows; a wake-up meanwhile sets `again` too.
        if (claimed.length < room && !again) break;
        if (stopped) break;
      }''')
open(p,'w').write(s)

p='src/webhooks.integration.test.ts'; s=open(p).read()
s=s.replace('''      const response = await createWebhook(orgId, owner.token, body);
      expect(response.status, JSON.stringify(body).slice(0, 80)).toBe(400);
      expect(response.body).toMatchObject({ error: { code: "validation_error" } });''','''      const response = await createWebhook(orgId, owner.token, body);
      expect({ body, status: response.status, error: response.body }).toMatchObject({
        status: 400,
        error: { error: { code: "validation_error" } },
      });''')
open(p,'w').write(s)
EOF
bun fmt >/dev/null 2>&1; bun lint 2>&1 | grep -B2 -A6 "<error" | head -40; bun lint 2>&1 | grep -c "<warning"; git stash list | head -0; bun lint 2>&1 | grep "<warning" | grep -v "08-webhooks" | head; git diff main --stat | head -0
```

<details><summary>Tool error</summary>

```
Exit code 1
6
head: illegal line count -- 0
<warning file="src/test/receiver.ts" line="41" column="9" rule="@typescript-eslint/no-unsafe-assignment">
<warning file="src/webhook-delivery.integration.test.ts" line="35" column="11" rule="@typescript-eslint/no-unsafe-type-assertion">
<warning file="src/webhook-delivery.integration.test.ts" line="81" column="27" rule="@typescript-eslint/no-unsafe-type-assertion">
<warning file="src/webhook-delivery.integration.test.ts" line="104" column="22" rule="@typescript-eslint/no-unsafe-type-assertion">
<warning file="src/webhooks.integration.test.ts" line="99" column="18" rule="@typescript-eslint/no-unsafe-type-assertion">
<warning file="src/webhooks.integration.test.ts" line="103" column="13" rule="@typescript-eslint/no-unsafe-type-assertion">
head: illegal line count -- 0
```

</details>

**Tool call: `Bash`**

_Check lint, commit, merge updated base_

```sh
bun lint >/dev/null 2>&1; echo lint=$?; bun fmt --check >/dev/null 2>&1; echo fmt=$?; git add -A && git commit -qm "Deliver order.paid to webhooks: signed, retried, never blocking

Deliveries are queued by enqueue_webhook_deliveries in the payment's
transaction and sent by a leased worker with HMAC signatures, a 5s
timeout, no redirects and exponential backoff up to 5 attempts.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; git fetch -q origin && git merge --no-edit origin/07-payment 2>&1 | tail -3
```

<details><summary>Tool result</summary>

```
lint=0
fmt=0
 src/payment.integration.test.ts | 31 +++++++++++++++++++++++++++++++
 src/routes/orders.ts            | 13 +++++++++----
 5 files changed, 57 insertions(+), 13 deletions(-)
```

</details>

**Tool call: `Bash`**

_Full verify on fresh stack after merge_

```sh
export WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5; docker compose down -v >/dev/null 2>&1; bun run start 2>&1 | tail -1; bun run verify 2>&1 | grep -E "<error|×|FAIL|Test Files|Tests " | head -30
```
```json
{
  "timeout": 600000
}
```

<details><summary>Tool result</summary>

```
Container gh-08-webhooks-api-1 Healthy 
 Test Files  9 passed (9)
      Tests  124 passed (124)
 Test Files  15 passed | 1 skipped (16)
      Tests  221 passed | 5 skipped (226)
```

</details>

### 🤖 Assistant · 18:56:28Z

Full suite green on a fresh stack (221 passed; the 5 skipped are the short-hold expiry tests). Adding the decisions, then review.

**Tool call: `Bash`**

_Add DECISIONS bullets, commit, push_

```sh
python3 - <<'EOF'
p='DECISIONS.md'; s=open(p).read()
anchor="- Each attempt in the `/deliveries` list also carries its Delivery's `id` and `type`, so a failed attempt can be matched to the occurrence that caused it.\n"
add=anchor+"""- **Delivery Attempt objects** are `{id, delivery_id, type, attempt, status_code, created_at}`. `delivery_id` is the `id` in the body, which is the occurrence's id, so every Webhook that receives one occurrence sees the same `id`. `created_at` is when the request started.
- **Webhook objects** are `{id, org_id, url, events, kind, created_by, created_at}`, never with the secret. `events` must be a non-empty list of the five spec types (unknown types are 400); duplicates are dropped. URLs are at most 2,048 characters.
- **`order.paid` data is `{order}`**, the order object the API returns, without tickets, so a 10,000-unit order doesn't make a huge body and ticket codes can't leak. A free order fires `order.paid` when it is created, since it is paid then. Idempotent replays fire nothing.
- **A host that doesn't resolve at registration is accepted.** It can't point at a private address yet, and every attempt resolves it again and fails with `status_code: null` if it is blocked or still unresolved. A host is blocked if any address it resolves to is blocked. `localhost`, `*.localhost` and metadata names are blocked by name. Hosts in `WEBHOOK_ALLOWED_HOSTS` skip every address check.
- **The address checked is the address connected to.** Delivery resolves the host inside the HTTP client's own lookup and refuses blocked addresses there, so DNS rebinding after the check can't reach a private address.
- **Blocked ranges** go beyond the spec's list: also CGNAT `100.64/10`, multicast, reserved, documentation and benchmarking ranges, and IPv6 addresses carrying a blocked IPv4 address (mapped, NAT64, 6to4).
- **A Delivery is sent at least once per attempt.** If the app dies after sending but before recording, the lease runs out (30 s, or at the next boot) and the same attempt is sent again with the same body and `id`. Deleting a Webhook deletes its queued Deliveries and Attempts.
- **Webhook secrets are stored as is**, unlike tokens, because every attempt is signed with them. They are returned only by the create call and never logged.
"""
assert anchor in s
s=s.replace(anchor,add)
open(p,'w').write(s)
EOF
git add -A && git commit -qm "Record webhook decisions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && git push -q origin HEAD:08-webhooks 2>&1 | tail -1; git log --oneline -4
```

<details><summary>Tool result</summary>

```
9f14908 Record webhook decisions
18a35ea Merge remote-tracking branch 'origin/07-payment' into 08-webhooks
d6809a7 Deliver order.paid to webhooks: signed, retried, never blocking
e54a0a8 Allow one payment ledger entry per order in the database
```

</details>

**Tool call: `Skill`**

```json
{
  "skill": "code-review",
  "args": "medium origin/07-payment...HEAD"
}
```

<details><summary>Tool result</summary>

```
Skill "code-review" launched (forked execution, running in the background).

Running in the background as @code-review
```

</details>

### 🤖 Assistant · 18:56:43Z

While the review runs, checking the restart criterion by hand: queue deliveries, restart the API mid-retry, confirm they still complete exactly once.

**Tool call: `Bash`**

_Temporary restart test, then remove it_

```sh
cat > src/zz-restart.integration.test.ts <<'EOF'
import { expect, it } from "vitest";
import { createdOrderId, GOOD_CARD, oneLine, onSale, payOrder } from "./test/orders.ts";
import { startReceiver } from "./test/receiver.ts";
import { createWebhook, webhookBody, listDeliveries } from "./test/webhooks.ts";
import { api } from "./test/http.ts";

it("survives a restart", async () => {
  const sale = await onSale({ price_cents: 1000 });
  let n = 0;
  const r = startReceiver(() => new Response(null, { status: ++n <= 2 ? 500 : 200 }));
  const { webhook } = webhookBody.parse((await createWebhook(sale.orgId, sale.owner.token, { url: r.url(), events: ["order.paid"] })).body);
  const orderId = await createdOrderId(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId));
  await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD });
  await r.waitFor(1);
  Bun.spawnSync(["docker", "compose", "restart", "api"]);
  for (let i = 0; i < 60 && (await api("/api/health")).status !== 200; i++) await Bun.sleep(500);
  await r.waitFor(3, 20_000);
  await Bun.sleep(3000);
  const items = (await listDeliveries(sale.orgId, webhook.id, sale.owner.token)).body as { items: { attempt: number; status_code: number }[] };
  expect(r.received).toHaveLength(3);
  expect(items.items.map((a) => [a.attempt, a.status_code])).toEqual([[1, 500], [2, 500], [3, 200]]);
  await r.stop();
}, 60_000);
EOF
WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 bun run test:integration src/zz-restart.integration.test.ts 2>&1 | grep -E "Tests|Error|expected|received" | head; rm src/zz-restart.integration.test.ts; git status --short
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯
TypeError: ECONNREFUSED: Unable to connect. Is the computer able to access the url?
      Tests  1 failed (1)
```

</details>

**Tool call: `Bash`**

_Retry the restart check with a tolerant health wait_

```sh
git stash list >/dev/null; git show HEAD:src/webhooks.integration.test.ts >/dev/null; cat > src/zz-restart.integration.test.ts <<'EOF'
import { expect, it } from "vitest";
import { createdOrderId, GOOD_CARD, oneLine, onSale, payOrder } from "./test/orders.ts";
import { startReceiver } from "./test/receiver.ts";
import { createWebhook, webhookBody, listDeliveries } from "./test/webhooks.ts";
import { api } from "./test/http.ts";

it("survives a restart", async () => {
  const sale = await onSale({ price_cents: 1000 });
  let n = 0;
  const r = startReceiver(() => new Response(null, { status: ++n <= 2 ? 500 : 200 }));
  const { webhook } = webhookBody.parse((await createWebhook(sale.orgId, sale.owner.token, { url: r.url(), events: ["order.paid"] })).body);
  const orderId = await createdOrderId(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId));
  await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD });
  await r.waitFor(1);
  Bun.spawnSync(["docker", "compose", "restart", "api"]);
  for (let i = 0; i < 60; i++) { try { if ((await api("/api/health")).status === 200) break; } catch {} await Bun.sleep(500); }
  await r.waitFor(3, 20_000);
  await Bun.sleep(3000);
  const items = (await listDeliveries(sale.orgId, webhook.id, sale.owner.token)).body as { items: { attempt: number; status_code: number }[] };
  expect(r.received).toHaveLength(3);
  expect(items.items.map((a) => [a.attempt, a.status_code])).toEqual([[1, 500], [2, 500], [3, 200]]);
  await r.stop();
}, 60_000);
EOF
WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 bun run test:integration src/zz-restart.integration.test.ts 2>&1 | grep -E "Tests|Error|expected|received" | head; rm src/zz-restart.integration.test.ts; git status --short
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
Tests  1 passed (1)
```

</details>

### 🤖 Assistant · 18:57:05Z

Restart check passed: retries resumed after `docker compose restart api`, and the receiver got exactly 3 requests (500, 500, 200) with matching recorded attempts. Waiting on the code review.

**Tool call: `Yield`**

```json
{}
```

<details><summary>Tool result</summary>

```
The wait has ended. The line after this result says why.
```

</details>

### 🤖 Assistant · 18:58:38Z

The review found 6 fixable issues (plus one about Leads that depends on Teams). Fixing them now.

**Tool call: `Bash`**

_Apply review fixes_

```sh
python3 - <<'EOF'
p='src/lib/webhooks/destination.ts'; s=open(p).read()
s=s.replace('export const hostOf = (url: URL) => url.hostname.replace(/^\\[(.*)\\]$/, "$1").toLowerCase();',
 'export const hostOf = (url: URL) =>\n  url.hostname.replace(/^\\[(.*)\\]$/, "$1").replace(/\\.$/, "").toLowerCase();')
assert 'replace(/\\.$/, "")' in s
s=s.replace('''  try {
    addresses = await lookup(host, { all: true, verbatim: true });
  } catch {''','''  try {
    addresses = await withTimeout(lookup(host, { all: true, verbatim: true }), LOOKUP_TIMEOUT_MS);
  } catch {''')
s=s.replace('''export type Resolution =''','''/**
 * Longest a host lookup may take. A slower answer counts as unresolved, so registration
 * never hangs on DNS and an attempt always ends well inside the worker's lease.
 */
const LOOKUP_TIMEOUT_MS = 3000;

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timed out")), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export type Resolution =''')
open(p,'w').write(s)

p='src/lib/webhooks/addresses.ts'; s=open(p).read()
s=s.replace('''  ["2001:db8::", 32], // documentation''','''  ["2001::", 32], // Teredo
  ["2001:db8::", 32], // documentation
  ["64:ff9b:1::", 48], // local-use NAT64''')
old='  if (high96 === 0xffffn || high96 === 0n) return value & 0xffffffffn; // ::ffff:a.b.c.d, ::a.b.c.d'
assert old in s
s=s.replace(old, old+'\n  if (high96 === 0xffff0000n) return value & 0xffffffffn; // ::ffff:0:a.b.c.d (translated)')
open(p,'w').write(s)

p='src/lib/webhooks/send.ts'; s=open(p).read()
old='''    const first =
      resolution.addresses.find((entry) => wanted === 0 || entry.family === wanted) ??
      resolution.addresses[0];'''
assert old in s
s=s.replace(old,'''    const first = resolution.addresses.find((entry) => wanted === 0 || entry.family === wanted);''')
open(p,'w').write(s)

p='src/lib/webhooks/worker.ts'; s=open(p).read()
old='''  const timer = setInterval(() => void tick(), POLL_MS);
  const ready'''
assert old in s
s=s.replace(old,'''  let timer: ReturnType<typeof setInterval> | undefined;
  // Polling starts only once the old leases are cleared, so no claim made now is undone.
  const ready''')
s=s.replace('''    const listener = await sql.listen("webhook_deliveries", () => void tick());
    void tick();''','''    const listener = await sql.listen("webhook_deliveries", () => void tick());
    if (!stopped) timer = setInterval(() => void tick(), POLL_MS);
    void tick();''')
open(p,'w').write(s)
EOF
grep -n "addresses.find\|timer" src/lib/webhooks/send.ts src/lib/webhooks/worker.ts | head; sed -n 1,200p src/lib/webhooks/addresses.test.ts | grep -n '"fc00::1"'
```

<details><summary>Tool result</summary>

```
src/lib/webhooks/send.ts:40:    const first = resolution.addresses.find((entry) => wanted === 0 || entry.family === wanted);
src/lib/webhooks/send.ts:73:      clearTimeout(timer);
src/lib/webhooks/send.ts:96:    const timer = setTimeout(() => settle(null), ATTEMPT_TIMEOUT_MS);
src/lib/webhooks/worker.ts:109:  let timer: ReturnType<typeof setInterval> | undefined;
src/lib/webhooks/worker.ts:115:    if (!stopped) timer = setInterval(() => void tick(), POLL_MS);
src/lib/webhooks/worker.ts:126:      clearInterval(timer);
22:    "fc00::1",
```

</details>

**Tool call: `Bash`**

_Fix lookup trailing dot, add unit cases, full verify_

```sh
sed -i '' 's/resolveHost(hostname.toLowerCase())/resolveHost(hostname.replace(\/\\.$\/, "").toLowerCase())/' src/lib/webhooks/send.ts; grep -n "resolveHost(hostname" src/lib/webhooks/send.ts; sed -i '' 's/    "fc00::1",/    "fc00::1",\n    "2001::1",\n    "64:ff9b:1::a9fe:a9fe",\n    "::ffff:0:7f00:1",/' src/lib/webhooks/addresses.test.ts
export WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5; bun fmt >/dev/null 2>&1; docker compose down -v >/dev/null 2>&1; bun run start 2>&1 | tail -1; bun run verify 2>&1 | grep -E "<error|×|FAIL|Test Files|Tests " | head -20
```
```json
{
  "timeout": 600000
}
```

<details><summary>Tool result</summary>

```
26:      resolution = await resolveHost(hostname.replace(/\.$/, "").toLowerCase());
 Container gh-08-webhooks-api-1 Healthy 
 Test Files  9 passed (9)
      Tests  127 passed (127)
 Test Files  15 passed | 1 skipped (16)
      Tests  221 passed | 5 skipped (226)
[This command modified 2 files you've previously read: src/lib/webhooks/destination.ts, src/lib/webhooks/send.ts. Call Read before editing.]
```

</details>

**Tool call: `Bash`**

_Commit and push review fixes_

```sh
git add -A && git commit -qm "Bound webhook DNS lookups and close review gaps

Lookups time out after 3s so an attempt ends inside its lease and
registration never hangs; block Teredo, local NAT64 and translated
IPv6; match allowed hosts with a trailing dot; start polling only
after old leases are cleared.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && git push -q origin HEAD:08-webhooks 2>&1 | tail -1; git log --oneline -1
```

<details><summary>Tool result</summary>

```
3de0c71 Bound webhook DNS lookups and close review gaps
```

</details>

**Tool call: `Skill`**

```json
{
  "skill": "pr"
}
```

<details><summary>Tool result</summary>

```
Launching skill: pr
```

</details>

**Tool call: `Bash`**

_Open the PR against 07-payment_

````sh
cat > /private/tmp/claude-501/s/431130974217/scratchpad/pr.md <<'EOF'
Closes #9

## Summary

A **Delivery** is queued in the same transaction as the payment, then a leased worker sends it (ADR 0002).

```text
payOrder / createOrder($0)            ── one transaction ──
  … pending → paid, tickets, ledger …
  SELECT enqueue_webhook_deliveries(org, event, 'order.paid', {order})
    webhook_receives(w, type, event_id)   # the one selection function (Org / Lead Webhook)
    INSERT webhook_deliveries (one per subscribed Webhook, shared occurrence id)
    pg_notify

worker (src/lib/webhooks/worker.ts)
  claim due rows: FOR UPDATE SKIP LOCKED + 30s lease
  sendAttempt: node:http with a guarded lookup (checks the address it connects to)
               signed X-Gatehouse-Timestamp / X-Gatehouse-Signature, 5s, no redirects
  record attempt + next_attempt_at = base × 2^(n−1) in one statement (guarded on attempt n)
  boot: clear old leases → a restart resumes where it stopped
```

```diff
 db/schema/
+├── 10-webhooks.sql            # webhooks (created_by, kind), webhook_deliveries, webhook_delivery_attempts
+└── functions/webhooks.sql     # webhook_receives, enqueue_webhook_deliveries
 src/lib/webhooks/
+├── addresses.ts               # blocked IPv4/IPv6 ranges (unit tested)
+├── destination.ts             # URL parse, WEBHOOK_ALLOWED_HOSTS, resolve + check (3s DNS cap)
+├── send.ts                    # one signed Delivery Attempt
+├── webhooks.ts                # create / list / delete / list attempts
+└── worker.ts
+src/routes/webhooks.ts         # Owner only, 404 → 403 → 400
```

Lead Webhooks: `kind`/`created_by` are stored and `webhook_receives` takes `event_id` (null matches no Lead Webhook). Its Lead branch is `false` until Teams (#25) land; routes are Owner-only for now.

## Evidence

- **Before:** `src/webhooks.integration.test.ts` 5/5 failing (routes 404).
  **After:** full suite on a fresh `down -v && up` with `WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5`: 127 unit + 221 integration passed (5 skipped: short-hold expiry tests).

New delivery tests (receiver on the host):

```text
paid order          → 1 POST, {id,type,created_at,data:{order}}, valid HMAC, no ticket codes, attempt 200 listed
free order          → order.paid; unsubscribed webhook and other org get nothing
20 concurrent pays  → 1 delivery per webhook, same id across webhooks
receiver hangs 8s   → pay still answers < 1s
no response in 5s   → attempt 1 status_code null, attempt 2 succeeds
always 500          → exactly 5 attempts, gaps ≥ base × 2^(n−1), same id and body
302                 → failure, target never contacted
unresolvable host   → accepted at registration, attempt status_code null
registration        → 400 for 127/8, localhost, 10/8, 172.16/12, 192.168/16, 169.254.169.254,
                      metadata.google.internal, [::1], [fd00:ec2::254], [::ffff:127.0.0.1], 2130706433, 0x7f.0.0.1 …
```

Restart checked by hand (throwaway test): 500, `docker compose restart api`, then 500, 200. Exactly 3 requests and 3 recorded attempts.

## Merge Danger

**Door:** two-way

New tables and functions only; `pay-order` and `create-order` each gain one `SELECT enqueue_webhook_deliveries(...)` inside their existing transaction. `docker-compose.yml` gains `extra_hosts: host.docker.internal:host-gateway` (still blocked unless allowed).

**Blast Radius:** payments

An error in the enqueue would roll back a payment, so `order.paid` sits on the payment path. It is covered by every payment test.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
gh pr create --base 07-payment --head 08-webhooks --title "08: Webhooks: registration, queue table, signed delivery" --body-file /private/tmp/claude-501/s/431130974217/scratchpad/pr.md
````

<details><summary>Tool result</summary>

```
https://github.com/jakegoodmandev/gatehouse/pull/35
hint: if you need to wait for this pull request to be reviewed, merged, or closed before continuing, use this instead of polling:
    gh event listen --resource https://github.com/jakegoodmandev/gatehouse/pull/35 --event com.github.pull_request.review.submitted.v1,com.github.pull_request.state.changed.v1
  - It prints the first event as a JSON line on stdout and exits; run it again to wait for the next one.
  - Add `--timeout` to stop waiting after a while, for example `--timeout 30m`; it then exits with status 8.
  - Events carry no details; read the pull request to see what changed.
  - It misses changes made before it starts, so read the pull request once it is running.
  - See `gh event listen --help` for other event types.
  - Event subscriptions are in preview and may not be enabled for your account.
```

</details>

**Tool call: `ToolSearch`**

```json
{
  "query": "select:SendMessage"
}
```

<details><summary>Tool result</summary>

```
{"type": "tool_reference", "tool_name": "SendMessage"}
```

</details>

### 🤖 Assistant · 19:00:31Z

PR #35 is open. Reporting to the orchestrator.

**Tool call: `SendMessage`**

```json
{
  "to": "uds:/tmp/cc-socks/8983.sock",
  "summary": "Report PR #35 open for #9",
  "message": "PR #35 open for #9 (base 07-payment; merged d7a028a/e54a0a8, green).\nNotes for the orchestrator:\n1. Teams merge (#25/#29/#31): `webhook_receives(w, type, event_id)` in db/schema/functions/webhooks.sql is the single selection function. Its Lead branch is a literal `false` (nobody leads anything on this branch). The Teams merge must swap in \"event's team_id ∈ led_team_ids(w.org_id, w.created_by)\". Careful: led_team_ids returns NULL ('all') for Owners, and DECISIONS says a Lead Webhook \"doesn't widen if the creator becomes an Owner\". Someone has to decide what an Owner-creator's Lead Webhook receives (I suggest: the teams they Lead by Team Membership, ignoring the owner role). Routes are still Owner-only; letting Leads in (kind 'lead', own webhooks only) needs a follow-up once Teams land.\n2. Later firing tickets (#10 refunds, check-in, waitlist, #13/#14) call `SELECT enqueue_webhook_deliveries(org_id, event_id, '<type>', <data jsonb>)` inside their own transaction. data is `{order}`, `{ticket}` etc., never ticket codes.\n3. To run the delivery tests, start the stack and the tests with WEBHOOK_ALLOWED_HOSTS=host.docker.internal (and ideally WEBHOOK_RETRY_BASE_SECONDS=0.5). Without it they skip. docker-compose.yml gained extra_hosts host.docker.internal:host-gateway for Linux.\n4. New DECISIONS bullets under Webhooks: attempt and webhook object shapes, order.paid data = {order} without tickets, unresolvable hosts accepted at registration, DNS-rebinding guard, extra blocked ranges, at-least-once per attempt, secrets stored as is.",
  "type": "message",
  "recipient": "uds:/tmp/cc-socks/8983.sock",
  "recipient_kind": "session",
  "content": "PR #35 open for #9 (base 07-payment; merged d7a02…"
}
```

<details><summary>Tool result</summary>

```
{"success":true,"message":"“Report PR #35 open for #9” → uds:/tmp/cc-socks/8983.sock; in that session's inbox, not yet read by its Claude — a [Cross-session delivery notice] follows if that session holds it (usually a different permission mode) or refuses it","msg_id":"6bc86a7e-1a94-4094-a331-1484dd44a883"}
```

</details>

### 🤖 Assistant · 19:00:48Z

I opened PR #35 for ticket #9 (webhooks) against `07-payment` and reported it to the orchestrator. Every acceptance criterion is covered except the Lead part, which waits on Teams (see below). Before the PR I merged the two new `07-payment` commits the orchestrator flagged; there were no conflicts.

**What it does**
- **Registration:** Owners can create a webhook (the secret is returned only then), list, delete, and list delivery attempts. Owners get the normal responses, Staff get 403 and outsiders 404. Every webhook stores `created_by` and `kind`.
- **URL rules:** only http and https are accepted. Loopback, private, link-local and metadata hosts get 400 at registration, and attempts to them fail at delivery with `status_code: null`. The address is checked at the moment of connecting, so a DNS answer that changes later can't reach a private address.
- **Delivery:** `order.paid` is queued in the same transaction as the payment, free orders included. A background worker sends each one signed, gives up on a request after 5 seconds, doesn't follow redirects, and makes up to 5 attempts with the backoff the spec gives. One SQL function, `webhook_receives`, chooses which webhooks get a delivery.

**Tests:** the full suite passed on a fresh `docker compose down -v && up`: 127 unit tests and 221 integration tests, with 5 skipped. The skipped ones are the existing order-expiry tests, which only run with a short hold time. The new delivery tests use a real receiver on the host. They cover signing, no ticket codes in the body, 20 concurrent payments producing exactly one delivery, a hanging receiver not slowing the payment request, the 5-second timeout, 5 retries with backoff, redirects and unreachable hosts.

**Restart:** I checked surviving a restart once, by hand, with a throwaway test I then deleted. After `docker compose restart api` the remaining retries went out, and the receiver got exactly 3 requests matching the 3 recorded attempts.

**Things to know**
- The delivery tests only run when the stack and the tests both have `WEBHOOK_ALLOWED_HOSTS=host.docker.internal`. Otherwise they skip quietly. I also added a `host.docker.internal` mapping to `docker-compose.yml` so this works on Linux. It stays blocked unless that variable lists it.
- **Lead webhooks:** nobody leads an event on this branch yet, so the Lead part of `webhook_receives` is a placeholder `false` and the routes are Owner-only. When Teams merge, that line needs replacing, and someone has to decide what a Lead webhook receives after its creator becomes an Owner. I suggested: only the teams they lead.
- The code review found 7 issues. I fixed 6: DNS lookups now time out after 3 seconds, so slow DNS can't cause a duplicate send or a hanging registration, plus a few gaps in the blocked-address checks. The seventh is the Lead routes above.
- New judgment calls are in `DECISIONS.md` under Webhooks. One that affects later tickets: the `order.paid` payload is `{order}` without tickets, so large orders stay small and ticket codes can't leak.

I'll wait for findings from the orchestrator and your review comments on the PR.
