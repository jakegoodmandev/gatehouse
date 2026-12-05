# OpenCode subagent · Spec check PR #36

- Model: `gpt-6.1-sol`
- Directory: `/Users/main/Code/antler-hackathon-2026/gatehouse`

### 👤 User · 19:34:53Z

You are a subagent spawned by another session.
You are a read-only spec checker for the Gatehouse repo (/Users/main/Code/antler-hackathon-2026/gatehouse, GitHub jakegoodmandev/gatehouse). Do not push code or edit files in the repo or any existing worktree. This is a MONEY ticket: be rigorous about ledger correctness and concurrency.

Target: PR #36 (branch `10-refunds-ledger`, base `08-webhooks`), ticket 10 "Refunds and ledger", issue #11.

Steps:
1. Read issue #11 with all comments (acceptance criteria, "Addendum A changes (revised)", handover notes): `gh issue view 11 --comments`. Read relevant SPEC.md sections (refunds, ledger, order states, webhooks order.refunded, error codes and precedence), SPEC-ADDENDUM-A.md, DECISIONS.md ("Refunds and ledger" section) and docs/adr/ on the PR branch. Review `gh pr diff 36`.
   Implementer's spec call to scrutinise against SPEC.md: order state is checked (409 invalid_order_state) before ticket ids (400 / already_refunded), so a pending or fully refunded order always gets invalid_order_state. Also: refund id = its ledger entry id; order.refunded webhook data = {refund, order}. Judge whether these match the spec's wording and the 401→404→403→400→409 precedence.
2. Run the branch live: `git fetch origin && git worktree add --detach /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-36 origin/10-refunds-ledger`, then in it `COMPOSE_PROJECT_NAME=check36 GATEHOUSE_PORT=8112 docker compose up -d --build`. Probe every criterion with curl against http://localhost:8112: full and partial refunds, already_refunded, refunding checked-in tickets, inventory released correctly (`sold + held <= quantity` stays true; refunded units become available), ledger rows append-only and balancing (payment vs refund amounts, integer cents), ledger listing/pagination, concurrent refund requests on the same order/ticket (e.g. 20 parallel: exactly one succeeds per ticket, no double ledger entries), refund racing pay/expiry, cross-tenant 404, role checks, malformed input never 500, order.refunded webhook enqueued in the same transaction.
3. ALWAYS clean up even on failure: `COMPOSE_PROJECT_NAME=check36 docker compose down -v` in the worktree, then `git worktree remove --force <path>` from the main repo.
4. Post exactly one PR comment via `gh pr comment 36 --body-file <file>`, titled "## Spec check (automated)": commit SHA checked, criteria table (Criterion | Result | Evidence), then "### Blocker", "### Should-fix", "### Nits" ("None." if empty). Each finding: file:line, what's wrong, repro, suggested fix. Only real spec/correctness issues; the hidden test suite judges against SPEC.md. Don't flag missing Teams/Lead scope integration (that arrives via other PRs) unless this branch's code is wrong on its own terms.

Return to me only: the comment URL and a 3–6 line summary listing blockers and should-fix items by title.

**Tool call: `shell`**

```sh
gh issue view 11 --comments; gh pr diff 36; gh pr view 36 --json headRefOid
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
author:	jakegoodmandev
association:	owner
edited:	false
status:	none
--
Handover from ticket 07 (PR #32): the ledger table exists in `db/schema/09-ledger.sql` (`ledger_entries`: org_id, order_id, type, amount_cents, created_at), append-only by trigger. Payment writes the `payment` entry. Build refunds and the ledger route on it; the payment entry is untested over HTTP until your ledger route exists, so add that test.
--
author:	jakegoodmandev
association:	owner
edited:	false
status:	none
--
Handover from ticket 08 (PR #35): fire webhooks by calling `SELECT enqueue_webhook_deliveries(org_id, event_id, '<type>', <data jsonb>)` inside your own transaction (ADR 0002). `data` is `{order}`, `{ticket}` etc., never ticket codes. Delivery tests need WEBHOOK_ALLOWED_HOSTS=host.docker.internal (and ideally WEBHOOK_RETRY_BASE_SECONDS=0.5) for both the stack and the tests; otherwise they skip.
--
diff --git a/DECISIONS.md b/DECISIONS.md
index 10e51de..897626a 100644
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
 - **Tickets are inserted in batches of 5,000** in the order's transaction, so the largest order the limits allow (100 lines × 1000 units) 
… [17112 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
git fetch origin && git worktree add --detach /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-36 origin/10-refunds-ledger; gh issue view 11 --json body;
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
Preparing worktree (detached HEAD 231456d)
HEAD is now at 231456d Keep refund ticket ids in request order; skip ledger joins for owners
{"body":"## Parent\n\nGatehouse API (SPEC.md) #1\n\n## What to build\n\nOwners refund specific Tickets of an Order, idempotently and all-or-nothing, and read a ledger whose summary always balances. `order.refunded` is wired up.\n\n## Acceptance criteria\n\n- [ ] Only `paid` or `partially_refunded` orders; otherwise 409 `invalid_order_state`\n- [ ] A ticket from another order gives 400; already void gives 409 `already_refunded`; checked in gives 409 `ticket_checked_in`; if any ticket fails, nothing is refunded\n- [ ] Refunded tickets become Void and their units are released; the order becomes `refunded` or `partially_refunded`. $0 refunds are allowed and write a 0 entry\n- [ ] `Idempotency-Key` follows the order rules, scoped to the refund endpoint\n- [ ] The ledger is paginated and append-only; `summary {gross_cents, refunded_cents, net_cents}` covers the whole org\n- [ ] Concurrency test: after concurrent buying and refunding, gross equals all paid order totals and refunded equals the voided ticket prices\n\nTerms follow `GLOSSARY.md`; decisions in `DECISIONS.md` and `docs/adr/` apply.\n\n## Addendum A changes\n\n- [ ] Keep the refund and ledger permission checks in one place each, for ticket 20.\n\nSpec: `SPEC-ADDENDUM-A.md`. Terms: GLOSSARY \"Teams\"; decisions: DECISIONS \"Teams (Addendum A)\" and ADR 0003 (PR #23).\n\n## Addendum A changes (revised)\n\n- [ ] Refund and ledger permission checks stay in one place each, using `led_team_ids` once #25 lands\n\n(Correction after review of Addendum A. See PR #23 commit ede1bfe: DECISIONS \"Teams (Addendum A)\", docs/adr/0003-event-scope.md, GLOSSARY \"Event Scope\".)\n"}
```

</details>

**Tool call: `shell`**

```sh
COMPOSE_PROJECT_NAME=check36 GATEHOUSE_PORT=8112 docker compose up -d --build
```
```json
{
  "workdir": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-36",
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
Image check36-api Building 
#1 [internal] load local bake definitions
#1 reading from stdin 588B done
#1 DONE 0.0s

#2 [internal] load build definition from Dockerfile
#2 transferring dockerfile: 277B done
#2 DONE 0.0s

#3 [internal] load metadata for docker.io/oven/bun:1.4.4-slim
#3 DONE 0.0s

#4 [internal] load .dockerignore
#4 transferring context: 76B done
#4 DONE 0.0s

#5 [internal] load build context
#5 transferring context: 362.33kB 0.0s done
#5 DONE 0.1s

#6 [1/7] FROM docker.io/oven/bun:1.4.4-slim@sha256:[hex64]
#6 resolve docker.io/oven/bun:1.4.4-slim@sha256:[hex64] 0.1s done
#6 DONE 0.1s

#7 [2/7] WORKDIR /app
#7 CACHED

#8 [4/7] RUN bun install --frozen-lockfile --production
#8 CACHED

#9 [3/7] COPY package.json bun.lock ./
#9 CACHED

#10 [5/7] COPY tsconfig.json ./
#10 CACHED

#11 [6/7] COPY src ./src
#11 CACHED

#12 [7/7] COPY db ./db
#12 CACHED

#13 exporting to image
#13 exporting layers done
#13 exporting manifest sha256:[hex64] 0.0s done
#13 exporting config sha256:[hex64] done
#13 exporting attestation manifest sha256:[hex64] 0.0s done
#13 exporting manifest list sha256:[hex64] done
#13 naming to docker.io/library/check36-api:latest done
#13 unpacking to docker.io/library/check36-api:latest done
#13 DONE 0.1s

#14 resolving provenance for metadata file
#14 DONE 0.0s
 Image check36-api Built 
 Network check36_default Creating 
 Network check36_default Creating 
 Volume check36_secrets Creating 
 Volume check36_secrets Creating 
 Volume check36_pgdata Creating 
 Volume check36_pgdata Creating 
 Volume check36_secrets Created 
 Volume check36_secrets Created 
 Volume check36_pgdata Created 
 Volume check36_pgdata Created 
 Network check36_default Created 
 Network check36_default Created 
 Container check36-secrets-1 Creating 
 Container check36-secrets-1 Created 
 Container check36-db-1 Creating 
 Container check36-db-1 Created 
 Container check36-api-1 Creating 
 Container check36-api-1 Created 
 Container check36-secrets-1 Starting 
 Container check36-secrets-1 Started 
 Container check36-secrets-1 Waiting 
 Container check36-secrets-1 Exited 
 Container check36-db-1 Starting 
 Container check36-db-1 Started 
 Container check36-db-1 Waiting 
 Container check36-db-1 Healthy 
 Container check36-api-1 Starting 
 Container check36-api-1 Started
```

</details>

**Tool call: `shell`**

```sh
cat SPEC-ADDENDUM-A.md docs/adr/*.md; rg -n -i 'refund|ledger|precedence|order.refunded' SPEC.md; cat src/lib/refunds/refund-order.ts src/lib/ledger/ledger.ts docker-compose.yml package.json
```
```json
{
  "workdir": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-36",
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
# Addendum A: Teams

Dec 5, 2026 · @Pierre

Organizations can now be split into nested teams, and permissions inherit down the tree. This addendum is part of the scored spec, and everything in the original spec still applies unless this addendum changes it.

## New endpoints

| Method and path | Who | Body | Success |
| --- | --- | --- | --- |
| `POST /api/orgs/{orgId}/teams` | See "Managing teams" | `name`, `parent_team_id` (optional) | `201 {team}` |
| `GET /api/orgs/{orgId}/teams` | Any org member | (none) | `200` paginated list of teams, each with `id`, `name` and `parent_team_id` |
| `PATCH /api/orgs/{orgId}/teams/{teamId}` | Org owner | `name`, `parent_team_id` (either, or both) | `200 {team}` |
| `DELETE /api/orgs/{orgId}/teams/{teamId}` | Org owner | (none) | `204` |
| `GET /api/orgs/{orgId}/teams/{teamId}/members` | Any org member | (none) | `200` paginated list of `{user, role}` |
| `POST /api/orgs/{orgId}/teams/{teamId}/members` | See "Managing teams" | `user_id`, `role` (`lead` or `member`) | `201 {team_id, user, role}` |
| `DELETE /api/orgs/{orgId}/teams/{teamId}/members/{userId}` | See "Managing teams" | (none) | `204` |

Events gain an optional `team_id`, settable on create and update, and returned on every event object. A null `team_id` means the event belongs to no team.

## Words used below

- A team's **subtree** is the team itself plus all of its descendants.
- A user **covers** an event if the event has no team, or if its team is in the subtree of any team the user belongs to.
- A user **leads** an event if its team is in the subtree of a team where they are `lead`. Nobody leads an event that has no team.

## Permission rules

1. A user must already be an org member to join a team. Otherwise 404.
2. Org owners keep full access to everything, as before. Owners can also belong to teams, which changes nothing for them.
3. Org staff who belong to **no** team keep their current access to every event in the org.
4. Org staff who belong to **at least one** team can only see and manage events they cover.
5. A team `lead` can additionally issue refunds, view the ledger and manage webhooks, but only for events they lead (see "Leads" below).
6. A team `member` has the same event access as org staff, limited by rule 4.
7. Access never flows up or sideways. A member of `Toronto > Music` cannot see events owned by `Toronto` or `Toronto > Sports`.
8. Events a staff member can't see are 404 for them, not 403, on every route that takes an event or something inside it (orders, tickets, check-in, attendees, CSV, covers). Event lists, attendee lists, order lists, the ledger and CSV exports are all filtered by the same rule.
9. Public routes, and buyers' access to their own orders and tickets, are not affected by teams.

## Managing teams

- Only org owners can create root teams (no `parent_team_id`). The lead of a team, or of any of its ancestors, can create child teams under it.
- Org owners can add and remove team members anywhere. A lead can 
… [16605 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
sed -n '1,180p' src/lib/refunds/refund-order.ts; sed -n '1,240p' SPEC.md; sed -n '240,520p' SPEC.md; cat src/test/orders.ts src/test/auth.ts src/test/events.ts src/test/orgs.ts
```
```json
{
  "workdir": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-36",
  "timeout": 120000
}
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
… [16512 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
sed -n '30,90p' SPEC.md; sed -n '200,295p' SPEC.md; sed -n '340,395p' SPEC.md; cat vitest.integration.config.ts; cat src/refunds.integration.test.ts
```
```json
{
  "workdir": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-36",
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

````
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
| `ORDER_HOLD_SECONDS` | `600` | How long a pending order holds inventory |
| `WEBHOOK_RETRY_BASE_SECONDS` | `2` | Base delay for webhook retry backoff |
| `WEBHOOK_ALLOWED_HOSTS` | (empty) | Comma-separated hostnames exempt from the private-address block (see Webhooks) |

**Error format.** Every non-2xx response has this body:

```json
{"error": {"code": "sold_out", "message": "Human-readable detail"}}
```

&nbsp;

| Status | When |
| :---- | :---- |
| 400 | Invalid input |
| 401 | Missing, invalid or expired token |
| 402 | Payment failed |
| 403 | Authenticated and allowed to see the resource, but not allowed to perform this action |
| 404 | Resource doesn't exist, **or** the caller isn't allowed to see it |
| 409 | State conflict |
| 413 | Request or upload too large |
| 429 | Rate limited |

Never reveal that another tenant's resource exists. Cross-tenant access is always a 404, never a 403\.

When a request has several problems, return the first that applies in this order: 401, 404, 403, 400, then 409\.

**Error codes.** Use exactly these codes. Each rule below names the code it uses.

| Status | Codes |
| :---- | :---- |
| 400 | `validation_error`, `invalid_local_time`, `invalid_card`, `max_per_order_exceeded`, `unsupported_media_type` |
| 401 | `unauthenticated` |
| 402 | `payment_declined` |
| 403 | `forbidden` |
| 404 | `not_found` |
| 409 | `email_taken`, `slug_taken`, `already_member`, `last_owner`, `no_ticket_types`, `event_cancelled`, `quantity_below_sold`, `sold_out`, `sales_closed`, `idempotency_conflict`, `invalid_order_state`, `already_refunded`, `ticket_checked_in`, `not_sold_out`, `already_on_waitlist`, `already_checked_in`, `ticket_void` |
| 413 | `payload_too_large` |
| 429 | `rate_limited` |

Any 400 without a more specific code above is `validation_error`.

**Pagination.** Every list endpoint accepts `?limit=` (default 50, max 100\) and `?cursor=`, and returns `{"items": [...], "next_cursor": "..." | null}`. Items come back oldest first. A `limit` over 100 is treated as 100\. A `lim
… [16123 more characters truncated]
````

</details>

**Tool call: `shell`**

```sh
ls -d node_modules /Users/main/Code/antler-hackathon-2026/gatehouse/node_modules 2>/dev/null; sed -n '310,365p' SPEC.md; cat vitest.integration.config.ts; cat src/test/webhooks.ts | head -55; sed -n '1,150p' src/refunds.integration.test.ts; cat src/lib/orders/pay-order.ts
```
```json
{
  "workdir": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-36",
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
- The file must be safe to open in Excel or Google Sheets, whatever attendees typed as their name.

**Cover images**

- PNG and JPEG only, detected from the file contents, not the filename or `Content-Type`. Anything else returns 400 `unsupported_media_type`.  
- A file over 5 MB (5,242,880 bytes) returns 413 `payload_too_large`.  
- Served with the correct `Content-Type`. A new upload replaces the old one.  
- Event objects include `cover_url`, which is null when there is no cover.

## Webhooks

| Method and path | Who | Body | Success |
| :---- | :---- | :---- | :---- |
| `POST /api/orgs/{orgId}/webhooks` | Owner | `url`, `events: [...]` | `201 {webhook, secret}`. The secret is shown only here. |
| `GET /api/orgs/{orgId}/webhooks` | Owner | (none) | `200` paginated list, without secrets |
| `DELETE /api/orgs/{orgId}/webhooks/{webhookId}` | Owner | (none) | `204` |
| `GET /api/orgs/{orgId}/webhooks/{webhookId}/deliveries` | Owner | (none) | `200` paginated list of attempts, each with `status_code` (null if there was no response) and `created_at` |

**Event types:** `order.paid`, `order.refunded`, `ticket.checked_in`, `waitlist.promoted`, `event.cancelled`.

**Delivery**

- Delivered as `POST` with a JSON body: `{"id", "type", "created_at", "data"}`. `id` is unique per event and is the same on every retry.  
- `data` holds the objects the API returns for that resource, such as `{"order": {...}}`. Ticket codes are never sent in webhooks.  
- Headers: `X-Gatehouse-Timestamp` (Unix seconds) and `X-Gatehouse-Signature: sha256=<hex>`, where the hex is HMAC-SHA256 of `timestamp + "." + raw_body`, keyed with the webhook secret.  
- Delivery is asynchronous. It must never slow down or fail the API request that triggered it.  
- Any non-2xx response, a redirect, or no response within 5 seconds is a failure. Redirects are never followed. Retry up to 5 attempts in total, waiting `WEBHOOK_RETRY_BASE_SECONDS × 2^(attempt − 1)` after each failed attempt.  
- Every triggering action produces exactly one logical delivery per subscribed webhook, even under concurrency and across a restart of the app.

**URL rules**

- Only `http` and `https` URLs are accepted.  
- URLs whose host resolves to any loopback, private, link-local or cloud metadata address are rejected with 400, both when registering and at delivery time.  
- The one exception is hostnames listed in `WEBHOOK_ALLOWED_HOSTS`, matched exactly and ignoring case. The test suite sets this to point at its own receiver.

## Non-functional requirements and scoring

**Requirements**

- Under 50 concurrent clients, p95 latency stays under 500 ms on reads and order creation. It is measured on an org with 100 events, 10,000 tickets and 5,000 ledger entries, against these routes: the public event list and detail, order detail, the org's order list, the attendee list, the ledger, and order creation. List routes are called with their default `limit`.  
- No secrets (passwords, tokens, webhook secrets, card numbers) ap
… [13009 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cat > /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/probe36.py <<'PY'
import json,subprocess,uuid,concurrent.futures
B='http://localhost:8112/api'
def req(p,body=None,t=None,key=None,method=None):
 c=['curl','-sS','-w','\n%{http_code}',B+p,'-X',method or ('POST' if body is not None else 'GET')]
 if t:c+=['-H','Authorization: Bearer '+t]
 if key:c+=['-H','Idempotency-Key: '+key]
 if body is not None:c+=['-H','Content-Type: application/json','--data',json.dumps(body)]
 out=subprocess.check_output(c,text=True); b,s=out.rsplit('\n',1);return int(s),json.loads(b)
def reg():return req('/auth/register',dict(email=str(uuid.uuid4())+'@example.com',password=[redacted] horse battery',name='Probe'))[1]
u=reg();t=u['token'];o=req('/orgs',dict(name='Probe',slug='p-'+str(uuid.uuid4())),t)[1]['org']['id'];e=req('/orgs/'+o+'/events',dict(title='Probe',description='',timezone='UTC',starts_at_local='2027-06-01T19:00',ends_at_local='2027-06-01T23:00'),t)[1]['event']['id'];tt=req(f'/orgs/{o}/events/{e}/ticket-types',dict(name='GA',quantity=100,price_cents=123,max_per_order=100),t)[1]['ticket_type']['id'];print('publish',req(f'/orgs/{o}/events/{e}/publish',{},t)[0])
def order(q):return req(f'/events/{e}/orders',dict(items=[dict(ticket_type_id=tt,quantity=q)]),t,str(uuid.uuid4()))[1]['order']['id']
def pay(i):return req(f'/orders/{i}/pay',dict(card_number='4242424242424242'),t)
def refund(i,ids,key=None):return req(f'/orgs/{o}/orders/{i}/refunds',dict(ticket_ids=ids),t,key or str(uuid.uuid4()))
i=order(4);paid=pay(i);print('pay',paid[0]);ids=[x['id'] for x in paid[1]['tickets']];print('partial',refund(i,[ids[0]]));print('already',refund(i,[ids[0]]));print('foreign all-or-nothing',refund(i,[ids[1],str(uuid.uuid4())]));
with concurrent.futures.ThreadPoolExecutor(20) as ex:r=list(ex.map(lambda _:refund(i,[ids[1]]),range(20)))
print('race20',[(s,sum(x[0]==s for x in r)) for s in set(x[0] for x in r)])
print('ledger',req(f'/orgs/{o}/ledger?limit=1',t=t));print('full',refund(i,ids[2:]));print('full wrong id precedence',refund(i,[str(uuid.uuid4())]));p=order(1);print('pending wrong id precedence',refund(p,[ids[0]]));print('pending empty precedence',refund(p,[]));print('pending malformed id precedence',refund(p,['bad']));
for body in [None,{}, {'ticket_ids':[1]}, {'ticket_ids':'x'}]:print('malformed',req(f'/orgs/{o}/orders/{p}/refunds',body,t,str(uuid.uuid4()),'POST')[0])
outsider=reg();print('cross-tenant',req(f'/orgs/{o}/orders/{i}/refunds',dict(ticket_ids=ids),outsider['token'],str(uuid.uuid4()))[0]);req(f'/orgs/{o}/members',dict(email=outsider['user']['email'],role='staff'),t);print('staff',req(f'/orgs/{o}/orders/{i}/refunds',{},outsider['token'],str(uuid.uuid4()))[0]);print('remaining',req('/events/'+e)[1]['ticket_types'][0]['remaining']);print('ledger final',req(f'/orgs/{o}/ledger',t=t));
open('/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/probe36-state.json','w').write(json.dumps(dict(org=o,event=e,type=tt,token=t,pending=p)))
PY
python3 /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/probe36.py
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
publish 200
pay 200
partial (201, {'refund': {'id': '3e99ec11-d220-4c26-9b42-77f0bb3c9667', 'order_id': '49adc551-3d39-4db1-a4a2-95f7cb722a3b', 'amount_cents': 123, 'ticket_ids': ['18579b82-e99a-401e-a447-78758426c268'], 'created_at': '2026-12-05T19:35:37.009Z'}, 'order': {'id': '49adc551-3d39-4db1-a4a2-95f7cb722a3b', 'user_id': 'c0e9bc2d-ac59-44d6-bbe2-6bfe73a539f5', 'event_id': 'b928e550-137c-45b0-817c-0b15901bfe25', 'status': 'partially_refunded', 'total_cents': 492, 'expires_at': '2026-12-05T19:45:36.976Z', 'card_last4': '4242', 'items': [{'ticket_type_id': '26b080c8-92cd-497d-a6b4-d55c2b09d85f', 'quantity': 4, 'unit_price_cents': 123}], 'created_at': '2026-12-05T19:35:36.976Z'}})
already (409, {'error': {'code': 'already_refunded', 'message': 'A ticket is already refunded.'}})
foreign all-or-nothing (400, {'error': {'code': 'validation_error', 'message': 'Every ticket must be a ticket of this order.'}})
race20 [(201, 1), (409, 19)]
ledger (200, {'items': [{'id': '0eaeb77b-ea4b-4758-afbe-df455aa33bbb', 'org_id': 'e6ea0353-f0ca-483c-ab83-b3a3fc7fe17b', 'order_id': '49adc551-3d39-4db1-a4a2-95f7cb722a3b', 'type': 'payment', 'amount_cents': 492, 'created_at': '2026-12-05T19:35:36.993Z'}], 'next_cursor': 'eyJ1cyI6MTc5NjQ5OTMzNjk5MzE3MCwiaWQiOiIwZWFlYjc3Yi1lYTRiLTQ3NTgtYWZiZS1kZjQ1NWFhMzNiYmIiLCJzY29wZSI6Im9yZy1sZWRnZXI6ZTZlYTAzNTMtZjBjYS00ODNjLWFiODMtYjNhM2ZjN2ZlMTdiIn0.[secret]', 'summary': {'gross_cents': 492, 'refunded_cents': 246, 'net_cents': 246}})
full (201, {'refund': {'id': '1ae0a231-fd26-4a3d-afd9-2428c177a9fa', 'order_id': '49adc551-3d39-4db1-a4a2-95f7cb722a3b', 'amount_cents': 246, 'ticket_ids': ['39a5f502-59ca-4189-b546-024efbcabd21', '822160f7-b7fa-4018-9a94-b3b4ed986f61'], 'created_at': '2026-12-05T19:35:37.134Z'}, 'order': {'id': '49adc551-3d39-4db1-a4a2-95f7cb722a3b', 'user_id': 'c0e9bc2d-ac59-44d6-bbe2-6bfe73a539f5', 'event_id': 'b928e550-137c-45b0-817c-0b15901bfe25', 'status': 'refunded', 'total_cents': 492, 'expires_at': '2026-12-05T19:45:36.976Z', 'card_last4': '4242', 'items': [{'ticket_type_id': '26b080c8-92cd-497d-a6b4-d55c2b09d85f', 'quantity': 4, 'unit_price_cents': 123}], 'created_at': '2026-12-05T19:35:36.976Z'}})
full wrong id precedence (409, {'error': {'code': 'invalid_order_state', 'message': 'Only a paid or partially refunded order can be refunded.'}})
pending wrong id precedence (409, {'error': {'code': 'invalid_order_state', 'message': 'Only a paid or partially refunded order can be refunded.'}})
pending empty precedence (409, {'error': {'code': 'invalid_order_state', 'message': 'Only a paid or partially refunded order can be refunded.'}})
pending malformed id precedence (409, {'error': {'code': 'invalid_order_state', 'message': 'Only a paid or partially refunded order can be refunded.'}})
malformed 400
malformed 400
malformed 400
malformed 400
cross-tenant 404
staff 403
remaining 99
ledger final (200, {'items': [{'id': '0eaeb77b-ea4b-4758-afbe-df455aa33bbb', 'org_id': 'e6ea0353
… [953 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cat > /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/probe36-extra.py <<'PY'
exec(open('/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/probe36.py').read().split('u=reg()')[0])
s=json.load(open('/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/probe36-state.json'));o=s['org'];e=s['event'];tt=s['type'];t=s['token']
def sql(q):
 return subprocess.run(['docker','exec','check36-db-1','psql','-U','gatehouse','-d','gatehouse','-At','-c',q],capture_output=True,text=True).stdout.strip()
def order(q):return req(f'/events/{e}/orders',dict(items=[dict(ticket_type_id=tt,quantity=q)]),t,str(uuid.uuid4()))[1]['order']['id']
def pay(i):return req(f'/orders/{i}/pay',dict(card_number='4242424242424242'),t)
def refund(i,ids,key=None):return req(f'/orgs/{o}/orders/{i}/refunds',dict(ticket_ids=ids),t,key or str(uuid.uuid4()))
i=order(2);p=pay(i)[1];ids=[x['id'] for x in p['tickets']];print('checked-in fixture',sql(f"UPDATE tickets SET status='checked_in' WHERE id='{ids[0]}'"));print('checked-in all or nothing',refund(i,ids));print('unmodified sibling',sql(f"SELECT status FROM tickets WHERE id='{ids[1]}'"))
hook=req(f'/orgs/{o}/webhooks',dict(url='https://93.184.215.14/hooks',events=['order.refunded']),t);print('hook',hook[0]);key=str(uuid.uuid4());print('refund with webhook',refund(i,[ids[1]],key)[0],refund(i,[ids[1]],key)[0]);print('queue table',sql("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename LIKE '%deliver%'"));print('invariant',sql('SELECT count(*) FROM ticket_types WHERE sold+held>quantity OR sold<0 OR held<0'))
print('append update',subprocess.run(['docker','exec','check36-db-1','psql','-U','gatehouse','-d','gatehouse','-c',"UPDATE ledger_entries SET amount_cents=0"],capture_output=True,text=True).stderr.strip());print('append delete',subprocess.run(['docker','exec','check36-db-1','psql','-U','gatehouse','-d','gatehouse','-c',"DELETE FROM ledger_entries"],capture_output=True,text=True).stderr.strip())
# Pending refund races payment, unknown ticket cannot ever be refunded.
for _ in range(5):
 i=order(1)
 with concurrent.futures.ThreadPoolExecutor(2) as ex: a=ex.submit(pay,i);b=ex.submit(refund,i,[str(uuid.uuid4())]);print('pay/refund race',a.result()[0],b.result()[0])
i=order(1);sql(f"UPDATE orders SET expires_at=now()-interval '1 second' WHERE id='{i}'")
with concurrent.futures.ThreadPoolExecutor(2) as ex:a=ex.submit(pay,i);b=ex.submit(refund,i,[]);print('expiry/pay/refund',a.result()[0],b.result()[0])
# Legitimate >1000-ticket refund.
types=[]
for n in range(2):types.append(req(f'/orgs/{o}/events/{e}/ticket-types',dict(name='Bulk'+str(n),quantity=600,price_cents=1,max_per_order=1000),t)[1]['ticket_type']['id'])
c=req(f'/events/{e}/orders',dict(items=[dict(ticket_type_id=x,quantity=600) for x in types]),t,str(uuid.uuid4()));print('bulk create',c[0]);i=c[1]['order']['id'];p=pay(i);print('bulk pay',p[0],len(p[1].get('tickets',[])));print('bulk refund',refund(i,[x['id'] for x in p[1]['tickets']]));
# Page through all entries and validate summary independence.
p='';seen=[]
while True:
 r=req(f'/orgs/{o}/ledger?limit=2'+('&cursor='+p if p else ''),t=t)[1];seen+=r['items'];assert r['summary']==req(f'/orgs/{o}/ledger',t=t)[1]['summary'];p=r['next_cursor'];
 if not p:break
print('pagination entries',len(seen),'unique',len(set(x['id'] for x in seen)))
print('balances',sql("SELECT (SELECT coalesce(sum(amount_cents),0) FROM ledger_entries WHERE type='payment'),(SELECT coalesce(sum(total_cents),0) FROM orders WHERE status IN ('paid','partially_refunded','refunded')),(SELECT coalesce(sum(amount_cents),0) FROM ledger_entries WHERE type='refund'),(SELECT coalesce(sum(price_cents),0) FROM tickets WHERE status='void')"))
PY
python3 /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/probe36-extra.py
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
checked-in fixture UPDATE 1
checked-in all or nothing (409, {'error': {'code': 'ticket_checked_in', 'message': 'A ticket is already checked in.'}})
unmodified sibling valid
hook 201
refund with webhook 201 201
queue table webhook_deliveries
webhook_delivery_attempts
invariant 0
append update ERROR:  ledger entries are append-only
CONTEXT:  PL/pgSQL function ledger_entries_append_only() line 3 at RAISE
append delete ERROR:  ledger entries are append-only
CONTEXT:  PL/pgSQL function ledger_entries_append_only() line 3 at RAISE
pay/refund race 200 409
pay/refund race 200 400
pay/refund race 200 400
pay/refund race 200 400
pay/refund race 200 400
expiry/pay/refund 409 409
bulk create 201
bulk pay 200 1200
bulk refund (400, {'error': {'code': 'validation_error', 'message': 'ticket_ids: Too big: expected array to have <=1000 items'}})
pagination entries 12 unique 12
balances 2553|2553|615|615
```

</details>

<details><summary>Thinking</summary>

**Evaluating webhook rollback process**

I'm considering whether I need to use webhook rollback for transactional verification. I think there's no need for a static approach since the same transaction and queue count should still be valid. A $0 test run might work, too. I need to make sure that concurrency with buying and refund processes remains balanced, especially if I'm handling around 20 of the same ticket and payment. I'll need to keep track of line numbers.

</details>

**Tool call: `shell`**

```sh
docker exec check36-db-1 psql -U gatehouse -d gatehouse -c '\d webhook_deliveries'; nl -ba src/routes/refunds.ts | head -32; nl -ba src/lib/refunds/refund-order.ts | sed -n '119,145p'; cat db/schema/09-ledger.sql; git status --short; sed -n '1,100p' DECISIONS.md; cat docs/adr/0003-event-scope.md
```
```json
{
  "workdir": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-36",
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
Table "public.webhook_deliveries"
     Column      |           Type           | Collation | Nullable |      Default      
-----------------+--------------------------+-----------+----------+-------------------
 id              | uuid                     |           | not null | gen_random_uuid()
 webhook_id      | uuid                     |           | not null | 
 occurrence_id   | uuid                     |           | not null | 
 type            | text                     |           | not null | 
 body            | text                     |           | not null | 
 status          | text                     |           | not null | 'pending'::text
 attempts        | integer                  |           | not null | 0
 next_attempt_at | timestamp with time zone |           | not null | now()
 leased_until    | timestamp with time zone |           |          | 
 created_at      | timestamp with time zone |           | not null | now()
Indexes:
    "webhook_deliveries_pkey" PRIMARY KEY, btree (id)
    "webhook_deliveries_due_idx" btree (next_attempt_at) WHERE status = 'pending'::text
    "webhook_deliveries_webhook_id_occurrence_id_key" UNIQUE CONSTRAINT, btree (webhook_id, occurrence_id)
Check constraints:
    "webhook_deliveries_attempts_check" CHECK (attempts >= 0 AND attempts <= 5)
    "webhook_deliveries_status_check" CHECK (status = ANY (ARRAY['pending'::text, 'succeeded'::text, 'failed'::text]))
Foreign-key constraints:
    "webhook_deliveries_webhook_id_fkey" FOREIGN KEY (webhook_id) REFERENCES webhooks(id) ON DELETE CASCADE
Referenced by:
    TABLE "webhook_delivery_attempts" CONSTRAINT "webhook_delivery_attempts_delivery_id_fkey" FOREIGN KEY (delivery_id) REFERENCES webhook_deliveries(id) ON DELETE CASCADE

     1	import { Hono } from "hono";
     2	import { z } from "zod";
     3	import type { MemberEnv } from "../lib/http/require-member.ts";
     4	import { readJson } from "../lib/http/body.ts";
     5	import { ApiError, type ErrorCode } from "../lib/http/errors.ts";
     6	import { mayReadLedger, readLedger } from "../lib/ledger/ledger.ts";
     7	import { parsePageQuery } from "../lib/pagination.ts";
     8	import { refundAccess, refundOrder, type RefundOrderFailure } from "../lib/refunds/refund-order.ts";
     9	import { parseId } from "../lib/validation.ts";
    10	
    11	/**
    12	 * Refund and ledger routes, under `/orgs/:orgId`. Owners (and, with Teams, Leads of the
    13	 * order's event) only. Auth and the Member check are mounted in src/app.ts.
    14	 */
    15	export const refundRoutes = new Hono<MemberEnv>();
    16	
    17	/** 1 to 255 printable ASCII characters, as for orders. */
    18	const IDEMPOTENCY_KEY = /^[\x20-\x7E]{1,255}$/;
    19	
    20	// Ids are checked against the order in the lib, after the order's state (409 first).
    21	const refundBody = z.object({ ticket_ids: z.array(z.string().max(64)).max(1000) });
    22	
    23	const FAILURES: Record<RefundOrderFailure, [ErrorCode, string]> = {
    24	  n
… [16728 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

**Evaluating operational processes**

I'm considering that we have 8k tokens remaining, which is good to know. I need to check the $0 and webhook queue count, and also the rollback test to create a trigger for raising enqueue insertion. I expect the refund to cause a 500 error, which is operationally expected. I should verify the rollback—seems like there’s no need for one at this point. It looks like I need to run an idempotency check with the same key for the 20 parallel buyers.

</details>

**Tool call: `shell`**

```sh
cat > /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/probe36-final.py <<'PY'
exec(open('/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/probe36-extra.py').read().split('i=order(2)')[0])
print('queue entries',sql("SELECT count(*),bool_and((body::jsonb->'data') ? 'refund' AND (body::jsonb->'data') ? 'order'),bool_and(NOT ((body::jsonb->'data') ? 'tickets')) FROM webhook_deliveries WHERE type='order.refunded'"))
i=order(2);p=pay(i)[1];ids=[x['id'] for x in p['tickets']];k=str(uuid.uuid4())
with concurrent.futures.ThreadPoolExecutor(20) as ex:r=list(ex.map(lambda _:refund(i,ids,k),range(20)))
print('same key race',len([x for x in r if x[0]==201]),'identical',len(set(json.dumps(x) for x in r)));print('conflict',refund(i,[ids[0]],k)[0]);print('refund rows for order',sql(f"SELECT count(*) FROM ledger_entries WHERE order_id='{i}' AND type='refund'"))
x=req(f'/orgs/{o}/events/{e}/ticket-types',dict(name='Free',quantity=3,price_cents=0),t)[1]['ticket_type']['id'];r=req(f'/events/{e}/orders',dict(items=[dict(ticket_type_id=x,quantity=2)]),t,str(uuid.uuid4()));i=r[1]['order']['id'];print('free refund',refund(i,[z['id'] for z in r[1]['tickets']]));print('zero row',sql(f"SELECT type,amount_cents FROM ledger_entries WHERE order_id='{i}'"))
def buyrefund(_):
 i=order(1);p=pay(i);return refund(i,[p[1]['tickets'][0]['id']])[0]
with concurrent.futures.ThreadPoolExecutor(20) as ex:print('mixed buy/refund',list(ex.map(buyrefund,range(20))))
print('final balances',sql("SELECT (SELECT sum(amount_cents) FROM ledger_entries WHERE type='payment'),(SELECT sum(total_cents) FROM orders WHERE status IN ('paid','partially_refunded','refunded')),(SELECT sum(amount_cents) FROM ledger_entries WHERE type='refund'),(SELECT sum(price_cents) FROM tickets WHERE status='void')"));print('invariant',sql('SELECT count(*) FROM ticket_types WHERE sold+held>quantity OR sold<0 OR held<0'))
PY
python3 /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/probe36-final.py
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
queue entries 1|t|t
same key race 20 identical 1
conflict 409
refund rows for order 1
free refund (201, {'refund': {'id': 'de20ec73-037c-4f2d-900b-105377fc7c15', 'order_id': 'a0d1f452-9bd4-41ea-acc9-6c37ea6df073', 'amount_cents': 0, 'ticket_ids': ['4e65b0a3-8804-4cbc-92d2-c63c89eabec9', '3241d300-1534-457f-9428-7df30766c510'], 'created_at': '2026-12-05T19:36:17.116Z'}, 'order': {'id': 'a0d1f452-9bd4-41ea-acc9-6c37ea6df073', 'user_id': 'c0e9bc2d-ac59-44d6-bbe2-6bfe73a539f5', 'event_id': 'b928e550-137c-45b0-817c-0b15901bfe25', 'status': 'refunded', 'total_cents': 0, 'expires_at': '2026-12-05T19:46:17.104Z', 'card_last4': None, 'items': [{'ticket_type_id': '3f88a6cf-92b1-45f4-bbc8-336d7917d80c', 'quantity': 2, 'unit_price_cents': 0}], 'created_at': '2026-12-05T19:36:17.104Z'}})
zero row refund|0
mixed buy/refund [201, 201, 201, 201, 201, 201, 201, 201, 201, 201, 201, 201, 201, 201, 201, 201, 201, 201, 201, 201]
final balances 5259|5259|3321|3321
invariant 0
```

</details>

**Tool call: `shell`**

```sh
COMPOSE_PROJECT_NAME=check36 docker compose down -v
```
```json
{
  "workdir": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-36",
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
Container check36-api-1 Stopping 
 Container check36-api-1 Stopped 
 Container check36-api-1 Removing 
 Container check36-api-1 Removed 
 Container check36-db-1 Stopping 
 Container check36-db-1 Stopped 
 Container check36-db-1 Removing 
 Container check36-db-1 Removed 
 Container check36-secrets-1 Stopping 
 Container check36-secrets-1 Stopped 
 Container check36-secrets-1 Removing 
 Container check36-secrets-1 Removed 
 Volume check36_secrets Removing 
 Volume check36_pgdata Removing 
 Network check36_default Removing 
 Volume check36_secrets Removed 
 Volume check36_pgdata Removed 
 Network check36_default Removed
```

</details>

**Tool call: `shell`**

```sh
git worktree remove --force /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-36; cat > /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/comment36.md <<'EOF'
## Spec check (automated)

Commit checked: `231456d94af69edee4926fa38af47bf99c7739b9` (base `08-webhooks`). Read issue #11 and all comments, PR diff, SPEC.md, Addendum A, DECISIONS.md and ADRs. Built an isolated Compose stack on port 8112 and exercised HTTP using curl; SQL used for invariant inspection and checked-in/overdue fixtures. Stack, volumes and detached worktree cleaned up.

| Criterion | Result | Evidence |
| --- | --- | --- |
| Full/partial refunds and order transitions | Pass | 492-cent payment refunded as 123 + 123 + 246; tickets voided; partial then full status. |
| Foreign tickets; atomic failure; checked-in tickets | Pass | Foreign ticket 400; mixed checked-in/valid request 409 `ticket_checked_in`, valid sibling unchanged (checked-in status seeded in DB). |
| Already refunded; state restrictions | Pass except precedence below | Repeat void ticket on partial order: `already_refunded`; fully refunded order: `invalid_order_state`. |
| Error precedence | **Fail** | Pending/full order plus foreign or malformed ticket id returns 409 instead of applicable 400. |
| Refund size | **Fail** | Valid paid 1,200-ticket order cannot be refunded in one request: undocumented 1,000-id cap. |
| Inventory release and invariant | Pass | Released units available again; after mixed concurrent buying/refunding, zero rows violating `sold + held <= quantity` or nonnegative counters. |
| Integer cents, balances, zero-price refunds | Pass | Final gross 5,259 = ever-paid order totals; refunds 3,321 = void ticket prices. Free refund creates exactly a 0-cent refund entry, no payment entry. |
| Ledger append-only and pagination | Pass | SQL UPDATE and DELETE rejected by trigger. All 12 entries traversed uniquely with limit 2; whole-org summary identical across pages; timestamps end in Z. |
| Concurrency and idempotency | Pass | 20 different-key requests for one ticket: one 201, nineteen 409, one refund. 20 same-key requests: twenty identical 201 responses, one ledger row; changed request returns 409. Twenty concurrent buy/pay/refund flows all succeeded and balances held. |
| Payment/expiry races | Pass for tested schedules | Five pending-order pay/refund races: payment 200, refund 400/409 depending on serialization, no extra refund. Overdue pay/refund both 409. |
| Tenant and role checks; malformed input | Pass | Nonmember 404; staff 403 before malformed body; malformed body/types returned 400, never 500. Scope permission checks centralized per ADR 0003. |
| `order.refunded` | Pass (queue + code inspection) | Refund plus idempotent replay produced one queue row with `{refund, order}`, no tickets/codes. Enqueue, ledger, voiding and idempotency write share `db().begin`. External delivery not tested. |
| Refund identity/payload decisions | Pass | SPEC leaves refund fields/storage unspecified: ledger-entry id is reasonable; `{refund, order}` matches API response and webhook wording. |

### Blocker

- **400 ticket validation must precede 409 order-state conflict** — `src/lib/refunds/refund-order.ts:119-130` (also documented incorrectly in DECISIONS.md). SPEC explicitly says that when several problems apply, 400 precedes 409; it also explicitly makes tickets from another order a 400. Repro: create a pending order and a separate paid order, then refund the pending order with the paid order's ticket id: actual 409 `invalid_order_state`, expected 400 `validation_error`. Also reproduced with `ticket_ids: ["bad"]`, an empty list, and a fully refunded order plus an unrelated UUID. Validate ids and membership under the order lock before returning state conflicts, without mutating anything; update contrary tests/decision. For fully refunded orders with *valid own void ids*, `invalid_order_state` versus `already_refunded` is not a separate finding: both are 409 an
… [825 more characters truncated]
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
https://github.com/jakegoodmandev/gatehouse/pull/36#issuecomment-7444128719
```

</details>

### 🤖 Assistant · 19:36:43Z

https://github.com/jakegoodmandev/gatehouse/pull/36#issuecomment-7444128719

- Blocker: 400 ticket validation must precede 409 order-state conflicts.
- Should-fix: undocumented 1,000-ticket refund limit rejects valid larger refunds.
- Concurrency, ledger balancing, append-only enforcement, and inventory checks passed.
- Isolated stack, volumes, and worktree cleaned up.
