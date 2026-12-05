# OpenCode subagent · Spec check PR #41

- Model: `gpt-6.1-sol`
- Directory: `/Users/main/Code/antler-hackathon-2026/gatehouse`

### 👤 User · 20:07:41Z

You are a subagent spawned by another session.
You are a read-only spec checker for the Gatehouse repo (/Users/main/Code/antler-hackathon-2026/gatehouse, GitHub jakegoodmandev/gatehouse). Do not push code or edit files in the repo or any existing worktree. This is a MONEY/INVENTORY ticket: be rigorous about concurrency and the inventory invariant.

Target: PR #41 (branch `12-waitlist`, base `10-refunds-ledger`; origin/main was merged in, so focus on the ticket's own changes: `git diff origin/main...origin/12-waitlist` and `git diff origin/10-refunds-ledger...origin/12-waitlist`). Ticket 12, issue #13: waitlist and promotion.

Steps:
1. Read issue #13 with all comments: `gh issue view 13 --comments`. Read the waitlist, inventory, order/hold, refunds and webhooks sections of SPEC.md, SPEC-ADDENDUM-A.md, DECISIONS.md (Waitlist section) and docs/adr/ on the branch. Implementer notes: promote_from_waitlist(tt) runs inside every release's transaction (cancel, expire_overdue_orders, refund, quantity raise) and fills remaining units from the line, so units go on public sale only when the line is empty; hold seconds reach plpgsql via per-connection GUC gatehouse.order_hold_seconds set in src/db/client.ts (non-app connections default 600). Judge promotion semantics (what a promotion creates: a pending order/hold? notification/webhook? ordering FIFO?) strictly against SPEC.md wording.
2. Run live with a short hold: `git fetch origin && git worktree add --detach /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41 origin/12-waitlist`, then in it `COMPOSE_PROJECT_NAME=check41 GATEHOUSE_PORT=8117 ORDER_HOLD_SECONDS=3 docker compose up -d --build`. Probe with curl against http://localhost:8117: join waitlist only when sold out (not_sold_out), already_on_waitlist, leave, listing/position per spec; promotion on cancel, on expiry (sweeper), on refund, on quantity raise; FIFO order; promoted hold expiring promotes next; public purchase cannot jump the line while people wait; concurrent releases + purchases (e.g. 20 parallel buyers while cancelling/refunding) never break `sold + held <= quantity` and never double-promote; role/cross-tenant 404; malformed input never 500; webhooks per spec.
3. ALWAYS clean up even on failure: `COMPOSE_PROJECT_NAME=check41 docker compose down -v` in the worktree, then `git worktree remove --force <path>` from the main repo.
4. Post exactly one PR comment via `gh pr comment 41 --body-file <file>`, titled "## Spec check (automated)": commit SHA checked, criteria table (Criterion | Result | Evidence), then "### Blocker", "### Should-fix", "### Nits" ("None." if empty). Each finding: file:line, what's wrong, repro, suggested fix. Only real spec/correctness issues; the hidden test suite judges against SPEC.md + addendum. Don't flag missing event-cancel waitlist clearing (ticket #14).

Return to me only: the comment URL and a 3–6 line summary listing blockers and should-fix items by title.

**Tool call: `shell`**

```sh
git fetch origin && gh issue view 13 --comments && git worktree add --detach /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41 origin/12-waitlist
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
Handover from ticket 08 (PR #35): fire webhooks by calling `SELECT enqueue_webhook_deliveries(org_id, event_id, '<type>', <data jsonb>)` inside your own transaction (ADR 0002). `data` is `{order}`, `{ticket}` etc., never ticket codes. Delivery tests need WEBHOOK_ALLOWED_HOSTS=host.docker.internal (and ideally WEBHOOK_RETRY_BASE_SECONDS=0.5) for both the stack and the tests; otherwise they skip.
--
author:	jakegoodmandev
association:	owner
edited:	false
status:	none
--
Handover from #11 (PR #36): refunds release inventory but don't promote yet. Hook Promotion into the refund release in `src/lib/refunds/refund-order.ts`.
--
Preparing worktree (detached HEAD c6f31f4)
HEAD is now at c6f31f4 Merge remote-tracking branch 'origin/main' into 12-waitlist
```

</details>

**Tool call: `shell`**

```sh
gh issue view 13 --json title,body; git diff --stat origin/main...origin/12-waitlist; git diff --stat origin/10-refunds-ledger...origin/12-waitlist; cat SPEC.md SPEC-ADDENDUM-A.md DECISIONS.md docs/adr/*
```
```json
{
  "workdir": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41",
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
{"body":"## Parent\n\nGatehouse API (SPEC.md) #1\n\n## What to build\n\nUsers join sold-out Ticket Types' Waitlists. Every Release, and every quantity increase, promotes the first person in line to a pending Order. `waitlist.promoted` is wired up.\n\n## Acceptance criteria\n\n- [ ] Join needs a published, not-started event (404 or 409 `sales_closed`) and `remaining` 0 (409 `not_sold_out`). Joining twice gives 409 `already_on_waitlist`; leaving when not on the list gives 404; `/waitlist/me` gives the position or 404\n- [ ] Positions are first come, first served and close up when someone leaves or is promoted\n- [ ] Cancel, expiry, refund and raising `quantity` each promote one person per unit, in the same transaction as the Release; promoted orders hold for `ORDER_HOLD_SECONDS`; free ones are `paid` and fire `order.paid`\n- [ ] Promotion ignores the sales window but stops once the event has started; it ignores the person's other orders\n- [ ] A promoted order that expires or is cancelled promotes the next person; units go on public sale only when the Waitlist is empty\n\nTerms follow `GLOSSARY.md`; decisions in `DECISIONS.md` and `docs/adr/` apply.\n","title":"12: Waitlist and Promotion"}
 DECISIONS.md                             |  29 +-
 db/schema/10-webhooks.sql                |  56 ++++
 db/schema/11-waitlist.sql                |  17 +
 db/schema/functions/orders.sql           |  12 +-
 db/schema/functions/waitlist.sql         |  99 ++++++
 db/schema/functions/webhooks.sql         |  49 +++
 docker-compose.yml                       |   4 +
 src/app.ts                               |   6 +
 src/db/client.ts                         |   2 +
 src/index.ts                             |   4 +
 src/ledger.integration.test.ts           | 155 +++++++++
 src/lib/events/scope.ts                  |  20 ++
 src/lib/events/ticket-types.ts           |   8 +-
 src/lib/ledger/ledger.ts                 |  79 +++++
 src/lib/orders/cancel-order.ts           |   8 +-
 src/lib/orders/create-order.ts           |  12 +-
 src/lib/orders/pay-order.ts              |   8 +-
 src/lib/refunds/refund-order.ts          | 199 ++++++++++++
 src/lib/waitlist/waitlist.ts             | 109 +++++++
 src/lib/webhooks/addresses.test.ts       |  56 ++++
 src/lib/webhooks/addresses.ts            | 111 +++++++
 src/lib/webhooks/destination.ts          |  85 +++++
 src/lib/webhooks/send.ts                 | 100 ++++++
 src/lib/webhooks/webhooks.ts             | 131 ++++++++
 src/lib/webhooks/worker.ts               | 136 ++++++++
 src/refunds.integration.test.ts          | 444 ++++++++++++++++++++++++++
 src/routes/refunds.ts                    |  79 +++++
 src/routes/waitlist.ts                   |  56 ++++
 src/routes/webhooks.ts                   |  84 +++++
 src/test/receiver.ts                     |  65 ++++
 src/test/refunds.ts                      |  79 +++++
 src/test/waitlist.ts                     |  66 ++++
 src/test/webhooks.ts                     |  29 ++
 src/waitlist.inte
… [17062 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
COMPOSE_PROJECT_NAME=check41 GATEHOUSE_PORT=8117 ORDER_HOLD_SECONDS=3 docker compose up -d --build
```
```json
{
  "workdir": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41",
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
Image check41-api Building 
#1 [internal] load local bake definitions
#1 reading from stdin 588B done
#1 DONE 0.0s

#2 [internal] load build definition from Dockerfile
#2 transferring dockerfile: 277B done
#2 DONE 0.0s

#3 [internal] load metadata for docker.io/oven/bun:1.4.4-slim
#3 DONE 0.0s

#4 [internal] load .dockerignore
#4 transferring context:
#4 transferring context: 76B done
#4 DONE 0.0s

#5 [1/7] FROM docker.io/oven/bun:1.4.4-slim@sha256:[hex64]
#5 resolve docker.io/oven/bun:1.4.4-slim@sha256:[hex64] 0.0s done
#5 DONE 0.0s

#6 [internal] load build context
#6 transferring context: 532.46kB 0.0s done
#6 DONE 0.1s

#7 [5/7] COPY tsconfig.json ./
#7 CACHED

#8 [4/7] RUN bun install --frozen-lockfile --production
#8 CACHED

#9 [6/7] COPY src ./src
#9 CACHED

#10 [2/7] WORKDIR /app
#10 CACHED

#11 [3/7] COPY package.json bun.lock ./
#11 CACHED

#12 [7/7] COPY db ./db
#12 CACHED

#13 exporting to image
#13 exporting layers done
#13 exporting manifest sha256:[hex64] 0.0s done
#13 exporting config sha256:[hex64] 0.0s done
#13 exporting attestation manifest sha256:[hex64] 0.0s done
#13 exporting manifest list sha256:[hex64] 0.0s done
#13 naming to docker.io/library/check41-api:latest done
#13 unpacking to docker.io/library/check41-api:latest done
#13 DONE 0.1s

#14 resolving provenance for metadata file
#14 DONE 0.0s
 Image check41-api Built 
 Network check41_default Creating 
 Volume check41_secrets Creating 
 Network check41_default Creating 
 Volume check41_secrets Creating 
 Volume check41_pgdata Creating 
 Volume check41_pgdata Creating 
 Volume check41_secrets Created 
 Volume check41_secrets Created 
 Volume check41_pgdata Created 
 Volume check41_pgdata Created 
 Network check41_default Created 
 Network check41_default Created 
 Container check41-secrets-1 Creating 
 Container check41-secrets-1 Created 
 Container check41-db-1 Creating 
 Container check41-db-1 Created 
 Container check41-api-1 Creating 
 Container check41-api-1 Created 
 Container check41-secrets-1 Starting 
 Container check41-secrets-1 Started 
 Container check41-secrets-1 Waiting 
 Container check41-secrets-1 Exited 
 Container check41-db-1 Starting 
 Container check41-db-1 Started 
 Container check41-db-1 Waiting 
 Container check41-db-1 Healthy 
 Container check41-api-1 Starting 
 Container check41-api-1 Started
```

</details>

**Tool call: `shell`**

```sh
sed -n '/## Waitlist/,/## /p' SPEC.md; grep -n -i 'waitlist\|promotion\|Release' SPEC.md DECISIONS.md; cat db/schema/functions/waitlist.sql src/lib/waitlist/waitlist.ts src/routes/waitlist.ts db/schema/functions/orders.sql src/lib/orders/cancel-order.ts src/lib/events/ticket-types.ts src/lib/refunds/refund-order.ts
```
```json
{
  "workdir": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41",
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
SPEC.md:9:**Time:** 10:45 AM to 7:00 PM ET on Saturday, December 5, 2026\. This spec is released at 10:45 AM. Commits pushed after 7:00 PM are ignored.
SPEC.md:17:- The spec will change during the event. Addenda will be released partway through, and they are part of the scored spec.  
SPEC.md:80:| 409 | `email_taken`, `slug_taken`, `already_member`, `last_owner`, `no_ticket_types`, `event_cancelled`, `quantity_below_sold`, `sold_out`, `sales_closed`, `idempotency_conflict`, `invalid_order_state`, `already_refunded`, `ticket_checked_in`, `not_sold_out`, `already_on_waitlist`, `already_checked_in`, `ticket_void` |
SPEC.md:101:| Waitlist entry | ticket type, user, created\_at |
SPEC.md:117:| View published events, buy tickets, join waitlists | Yes | Yes | Yes |
SPEC.md:189:- **Cancelling an event** voids every ticket that isn't already void (checked-in tickets included), refunds every one of them that was paid for (with ledger entries and `order.refunded` webhooks), cancels pending orders and clears the waitlist. It then fires `event.cancelled`. Drafts and events that have already started can be cancelled. Cancelling is permanent.
SPEC.md:234:- Unpaid orders past `expires_at` become `expired`, and their inventory is released. Paying or cancelling after `expires_at` returns 409 `invalid_order_state`, even if the order still shows `pending` a moment later.  
SPEC.md:235:- Cancelling a pending order releases its inventory immediately. Cancelling an order that isn't `pending` returns 409 `invalid_order_state`.  
SPEC.md:236:- Released inventory goes to the waitlist first (see Waitlist).
SPEC.md:243:## API: refunds, ledger and waitlist
SPEC.md:249:| `POST /api/events/{eventId}/ticket-types/{ttId}/waitlist` | Authenticated | (none) | `201 {position}` |
SPEC.md:250:| `DELETE /api/events/{eventId}/ticket-types/{ttId}/waitlist` | Authenticated | (none) | `204` |
SPEC.md:251:| `GET /api/events/{eventId}/ticket-types/{ttId}/waitlist/me` | Authenticated | (none) | `200 {position}`, or 404 if not on the list |
SPEC.md:257:- Refunded tickets become `void`, and their inventory is released.  
SPEC.md:270:**Waitlist**
SPEC.md:272:- Joining needs a published event that hasn't started (otherwise 404 or 409 `sales_closed`) and a ticket type whose `remaining` is 0 (otherwise 409 `not_sold_out`). Joining twice returns 409 `already_on_waitlist`.  
SPEC.md:274:- When inventory is released (cancel, expiry, refund), the first person in line automatically gets a `pending` order for 1 ticket, holding it for `ORDER_HOLD_SECONDS`. They are removed from the waitlist, and a `waitlist.promoted` webhook fires. If the ticket type's price is 0, the order is `paid` instead, as for any free order.  
SPEC.md:275:- Each released unit promotes one person. If a promoted order expires or is cancelled, the next person in line is promoted.  
SPEC.md:276:- Released inventory goes back on public sale only when the waitlist is empty.
SPEC.md:328:**Event types:** `order.paid`, `order.refunded`, `t
… [17098 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41/db/schema/functions/waitlist.sql"
}
```

<details><summary>Tool result</summary>

```
Read file /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41/db/schema/functions/waitlist.sql, lines 1-99
1: -- An ISO-8601 UTC timestamp with milliseconds, as JavaScript's toISOString writes it.
2: CREATE OR REPLACE FUNCTION iso_utc(p_at timestamptz) RETURNS text
3: LANGUAGE sql IMMUTABLE AS $$
4:   SELECT to_char(p_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
5: $$;
6: 
7: -- Promotion (ADR 0001): fills a Ticket Type's remaining units from its Waitlist, first
8: -- come first served. Each person promoted is removed from the line and gets an Order for
9: -- one Ticket at today's price, held for ORDER_HOLD_SECONDS (the `gatehouse.order_hold_seconds`
10: -- setting every app connection carries). A free one is paid at once with its Ticket issued,
11: -- like any free order. Each fires `waitlist.promoted`, and a free one `order.paid` too.
12: -- Returns how many people were promoted.
13: --
14: -- Call it in the transaction of every Release, after the units are released, so a released
15: -- unit goes straight from one Hold to the next and is never on public sale while anyone is
16: -- waiting. Filling `remaining` rather than counting released units makes every caller the
17: -- same: one person per free unit, and units go on sale only when the line is empty.
18: --
19: -- It ignores the sales window and the person's other orders (DECISIONS.md), and promotes
20: -- nobody unless the event is published and hasn't started.
21: --
22: -- Locks: the ticket type row (callers already hold it: types before Waitlist rows), then
23: -- the line. Joins and leaves lock the ticket type row too, so the line can't change under it.
24: CREATE OR REPLACE FUNCTION promote_from_waitlist(p_ticket_type_id uuid) RETURNS integer
25: LANGUAGE plpgsql AS $$
26: DECLARE
27:   -- 600 is config.ts's default, for connections that aren't the app's (psql, say).
28:   hold_seconds integer :=
29:     coalesce(nullif(current_setting('gatehouse.order_hold_seconds', true), ''), '600')::integer;
30:   tt record;
31:   entry record;
32:   free boolean;
33:   new_order orders;
34:   order_json jsonb;
35:   promoted integer := 0;
36: BEGIN
37:   SELECT t.id, t.event_id, t.price_cents, t.quantity - t.sold - t.held AS remaining,
38:     e.org_id, e.status = 'published' AND e.starts_at > now() AS open
39:   INTO tt
40:   FROM ticket_types t JOIN events e ON e.id = t.event_id
41:   WHERE t.id = p_ticket_type_id
42:   FOR UPDATE OF t;
43:   IF NOT FOUND OR NOT tt.open OR tt.remaining <= 0 THEN
44:     RETURN 0;
45:   END IF;
46:   free := tt.price_cents = 0;
47: 
48:   FOR entry IN
49:     SELECT w.id, w.user_id, u.email, u.name
50:     FROM waitlist_entries w JOIN users u ON u.id = w.user_id
51:     WHERE w.ticket_type_id = p_ticket_type_id
52:     ORDER BY w.seq
53:     LIMIT tt.remaining
54:     FOR UPDATE OF w
55:   LOOP
56:     DELETE FROM waitlist_entries WHERE id = entry.id;
57: 
58:     IF free THEN
59:       UPDATE ticket_types SET sold = sold + 1,
… [1978 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cat src/lib/waitlist/waitlist.ts src/routes/waitlist.ts src/test/waitlist.ts src/test/orders.ts src/test/http.ts package.json; cat src/waitlist.integration.test.ts
```
```json
{
  "workdir": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41",
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
import { db } from "../../db/client.ts";

export type JoinWaitlistFailure =
  "not_found" | "sales_closed" | "already_on_waitlist" | "not_sold_out";

export type JoinWaitlistResult =
  { ok: true; position: number } | { ok: false; code: JoinWaitlistFailure };

/**
 * The caller joins a sold-out Ticket Type's Waitlist at the back, in one transaction:
 *
 * 1. The event must be published (FOR SHARE, so it can't be cancelled meanwhile) and own
 *    the ticket type (404), and must not have started (409 `sales_closed`).
 * 2. `expire_overdue_orders` locks the event's ticket types in id order and releases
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
    if (!ticketType) throw new Error("ticket type disappeared under lock");
    const [joined] = await tx`
      SELECT 1 FROM waitlist_entries
      WHERE ticket_type_id = ${ticketTypeId} AND user_id = ${userId}`;
    if (joined) return { ok: false, code: "already_on_waitlist" };
    if (ticketType.remaining > 0) return { ok: false, code: "not_sold_out" };

    const [entry] = await tx<{ position: number }[]>`
      WITH inserted AS (
        INSERT INTO waitlist_entries (ticket_type_id, user_id)
        VALUES (${ticketTypeId}, ${userId})
        RETURNING seq)
      SELECT (
        SELECT count(*) FROM waitlist_entries
        WHERE ticket_type_id = ${ticketTypeId} AND seq < inserted.seq
      )::integer + 1 AS position
      FROM inserted`;
    if (!entry) throw new Error("waitlist insert returned no row");
    return { ok: true, position: entry.position };
  });
}

/**
 * The caller leaves the line; false if they weren't on it (or the ticket type isn't the
 * event's). The ticket type row is locked first, as Promotion does, so a leave never
 * removes someone from under a Promotion in progress.
 */
export async func
… [17122 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cat package.json src/test/http.ts src/test/receiver.ts; cat db/schema/functions/orders.sql src/lib/orders/cancel-order.ts src/db/client.ts; sed -n '209,283p' SPEC.md; cat SPEC-ADDENDUM-A.md
```
```json
{
  "workdir": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41",
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
{
  "name": "gatehouse",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "logs": "docker compose logs --follow api",
    "reset": "docker compose down --volumes",
    "start": "docker compose up --build --detach --wait",
    "stop": "docker compose down",
    "test": "bun --bun vitest run",
    "test:integration": "bun --bun vitest run --config vitest.integration.config.ts",
    "typecheck": "bun check",
    "verify": "bun run verify:checks && bun run test && bun run test:integration",
    "verify:checks": "bun typecheck && bun lint && bun fmt --check"
  },
  "dependencies": {
    "hono": "^4.13.23",
    "postgres": "^4.2.0",
    "zod": "^4.6.7"
  },
  "devDependencies": {
    "@types/bun": "^1.4.5",
    "typescript": "^7.0.2",
    "vitest": "^5.1.2"
  }
}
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
export function startReceiver(
  respond: (request: Received) => Response | Promise<Response> = () => new Response("ok"),
) {
  const received: Received[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: "0.0.0.0",
    async fetch(request) {
      const text = await request.text();
      const entry: Received = {
        at: Date.now(),
        headers: request.headers,
        text,
        body: JSON.parse(text),
      };
      received.push(entry);
      
… [17112 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
bun install --frozen-lockfile && GATEHOUSE_URL=http://localhost:8117 ORDER_HOLD_SECONDS=3 bun run test:integration src/waitlist.integration.test.ts
```
```json
{
  "workdir": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41",
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
bun install v1.4.4-canary.1 (5c6d4e24c)

+ @types/bun@1.4.5
+ typescript@7.0.2
+ vitest@5.1.2
+ hono@4.13.23
+ postgres@4.2.0
+ zod@4.6.7

45 packages installed [120.00ms]
$ bun --bun vitest run --config vitest.integration.config.ts src/waitlist.integration.test.ts

 RUN  v5.1.2 /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41


 Test Files  1 passed (1)
      Tests  22 passed | 2 skipped (24)
   Start at  15:08:10
   Duration  18.55s (tests 100%)
```

</details>

**Tool call: `shell`**

```sh
COMPOSE_PROJECT_NAME=check41 GATEHOUSE_PORT=8117 ORDER_HOLD_SECONDS=3 WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 docker compose up -d; cat src/test/orders.ts src/test/auth.ts src/test/events.ts src/test/orgs.ts; cat db/schema/11-waitlist.sql; sed -n '1,150p' src/waitlist.integration.test.ts; cat docker-compose.yml
```
```json
{
  "workdir": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41",
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
Container check41-db-1 Running 
 Container check41-api-1 Recreate 
 Container check41-api-1 Recreated 
 Container check41-secrets-1 Starting 
 Container check41-secrets-1 Started 
 Container check41-secrets-1 Waiting 
 Container check41-secrets-1 Exited 
 Container check41-db-1 Waiting 
 Container check41-db-1 Healthy 
 Container check41-api-1 Starting 
 Container check41-api-1 Started 
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { registeredUser } from "./auth.ts";
import { createdEventId, createdTicketTypeId, eventAction } from "./events.ts";
import { api } from "./http.ts";
import { orgWithOwner } from "./orgs.ts";

export type OrderLine = { ticket_type_id: string; quantity: number };

/** An order body with one line. */
export const oneLine = (ticketTypeId: string, quantity = 1) => ({
  items: [{ ticket_type_id: ticketTypeId, quantity }],
});

/** A fresh Idempotency-Key. */
export const newKey = () => `key-${randomUUID()}`;

/** POST /events/{eventId}/orders. Pass `key: null` to leave the header out. */
export const createOrder = (
  eventId: string,
  token: string | null,
  body: unknown,
  key: string | null = newKey(),
) =>
  api(`/api/events/${eventId}/orders`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(key !== null ? { "idempotency-key": key } : {}),
    },
    body: JSON.stringify(body),
  });

export const orderBody = z.object({
  order: z.object({
    id: z.string(),
    user_id: z.string(),
    event_id: z.string(),
    status: z.string(),
    total_cents: z.number(),
    expires_at: z.string(),
    card_last4: z.string().nullable(),
    items: z.array(
      z.object({ ticket_type_id: z.string(), quantity: z.number(), unit_price_cents: z.number() }),
    ),
    created_at: z.string(),
  }),
  tickets: z.array(
    z.object({
      id: z.string(),
      order_id: z.string().nullable(),
      event_id: z.string(),
      ticket_type_id: z.string(),
      holder_email: z.string(),
      holder_name: z.string(),
      code: z.string(),
      status: z.string(),
      price_cents: z.number(),
    }),
  ),
});

const publicEventBody = z.object({
  ticket_types: z.array(z.object({ id: z.string(), remaining: z.number() })),
});

/** A Ticket Type's `remaining`, read through the public event detail. */
export async function remainingOf(eventId: string, ticketTypeId: string): Promise<number> {
  const response = await api(`/api/events/${eventId}`);
  const ticketType = publicEventBody
    .parse(response.body)
    .ticket_types.find((t) => t.id === ticketTypeId);
  if (!ticketType) throw new Error("ticket type not listed");
  return ticketType.remaining;
}

/**
 * An org owner, a published event with the given ticket types (each merged over a valid
 * default), and a buyer who isn't a member.
 */
export async function onSale(...ticketTypes: object[]) {
  const { owner, orgId } = await orgWithOwner();
  con
… [15317 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
GATEHOUSE_URL=http://localhost:8117 ORDER_HOLD_SECONDS=3 WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 bun run test:integration src/waitlist.integration.test.ts; curl -s -w '\n%{http_code}\n' http://localhost:8117/api/health; curl -s -X POST -w '\n%{http_code}\n' http://localhost:8117/api/events/notuuid/ticket-types/notuuid/waitlist
```
```json
{
  "workdir": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41",
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
$ bun --bun vitest run --config vitest.integration.config.ts src/waitlist.integration.test.ts

 RUN  v5.1.2 /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41


 Test Files  1 passed (1)
      Tests  24 passed (24)
   Start at  15:08:38
   Duration  20.70s (tests 100%)

{"status":"ok"}
200
{"error":{"code":"unauthenticated","message":"Missing, invalid or expired token."}}
401
```

</details>

**Tool call: `shell`**

```sh
GATEHOUSE_URL=http://localhost:8117 bun run - <<'TS'
import {onSale,oneLine,createdOrderId,cancelOrder,createOrder} from './src/test/orders.ts';
import {registeredUser} from './src/test/auth.ts';
import {waitingUsers,myOrders} from './src/test/waitlist.ts';
import {paidOrder,refund,idsOf} from './src/test/refunds.ts';
const buyers=await Promise.all(Array.from({length:20},()=>registeredUser()));
const s=await onSale({quantity:2,max_per_order:1});
const paid=await paidOrder(s.eventId,s.buyer.token,oneLine(s.ticketTypeId));
const held=await createdOrderId(s.eventId,s.owner.token,oneLine(s.ticketTypeId));
const waiting=await waitingUsers(s.eventId,s.ticketTypeId,5);
const results=await Promise.all([cancelOrder(held,s.owner.token),refund(s.orgId,paid.order.id,s.owner.token,{ticket_ids:idsOf(paid.tickets)}),...buyers.map(b=>createOrder(s.eventId,b.token,oneLine(s.ticketTypeId)))]);
console.log('cancel/refund + 20 buyers:',results.map(r=>r.status));
console.log('FIFO order counts:',await Promise.all(waiting.map(async u=>(await myOrders(u.token)).length)));
async function curl(method:string,path:string,token:[redacted] p=Bun.spawn(['curl','-s','-X',method,'-H',`Authorization: Bearer ${token}`,'-w','\n%{http_code}',`http://localhost:8117${path}`],{stdout:'pipe'}); console.log(method,path,await new Response(p.stdout).text());await p.exited;}
await curl('GET',`/api/events/${s.eventId}/ticket-types/${s.ticketTypeId}/waitlist/me`,waiting[2]!.token);
await curl('POST',`/api/events/${s.eventId}/ticket-types/${s.ticketTypeId}/waitlist`,waiting[2]!.token);
await curl('DELETE',`/api/events/${s.eventId}/ticket-types/${s.ticketTypeId}/waitlist`,waiting[2]!.token);
await curl('GET',`/api/events/${s.eventId}/ticket-types/${s.ticketTypeId}/waitlist/me`,waiting[3]!.token);
await curl('POST',`/api/events/nope/ticket-types/${s.ticketTypeId}/waitlist`,s.buyer.token);
await curl('POST',`/api/events/${crypto.randomUUID()}/ticket-types/${s.ticketTypeId}/waitlist`,s.buyer.token);
TS
COMPOSE_PROJECT_NAME=check41 docker compose exec -T db psql -U gatehouse -c "SELECT count(*) AS inventory_violations FROM ticket_types WHERE sold + held > quantity OR held < 0 OR sold < 0; SELECT count(*) AS counter_mismatches FROM ticket_types t WHERE held <> COALESCE((SELECT sum(i.quantity) FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.ticket_type_id=t.id AND o.status='pending'),0) OR sold <> (SELECT count(*) FROM tickets k WHERE k.ticket_type_id=t.id AND k.status<>'void');"
COMPOSE_PROJECT_NAME=check41 docker compose logs api --tail=15
```
```json
{
  "workdir": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41",
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
cancel/refund + 20 buyers: [
  200, 201, 409, 409, 409, 409, 409, 409, 409, 409, 409, 409, 409, 409, 409, 409,
  409, 409, 409, 409, 409, 409
]
FIFO order counts: [ 1, 1, 0, 0, 0 ]
GET /api/events/b69daf6c-5893-427a-bb08-90568bad4b8f/ticket-types/a064a96f-2014-465a-b8b1-904210d12777/waitlist/me {"position":1}
200
POST /api/events/b69daf6c-5893-427a-bb08-90568bad4b8f/ticket-types/a064a96f-2014-465a-b8b1-904210d12777/waitlist {"error":{"code":"already_on_waitlist","message":"You are already on this waitlist."}}
409
DELETE /api/events/b69daf6c-5893-427a-bb08-90568bad4b8f/ticket-types/a064a96f-2014-465a-b8b1-904210d12777/waitlist 
204
GET /api/events/b69daf6c-5893-427a-bb08-90568bad4b8f/ticket-types/a064a96f-2014-465a-b8b1-904210d12777/waitlist/me {"position":1}
200
POST /api/events/nope/ticket-types/a064a96f-2014-465a-b8b1-904210d12777/waitlist {"error":{"code":"not_found","message":"Ticket type not found."}}
404
POST /api/events/ea8a711d-31f1-4fe8-acd6-a3627ee49a70/ticket-types/a064a96f-2014-465a-b8b1-904210d12777/waitlist {"error":{"code":"not_found","message":"Ticket type not found."}}
404
 inventory_violations 
----------------------
                    0
(1 row)

 counter_mismatches 
--------------------
                  0
(1 row)

api-1  | {"level":"info","msg":"listening","port":8080}
```

</details>

**Tool call: `shell`**

```sh
git diff origin/10-refunds-ledger...origin/12-waitlist -- src/lib/orders/create-order.ts src/lib/orders/pay-order.ts src/lib/refunds/refund-order.ts src/lib/events/ticket-types.ts src/db/client.ts db/schema/functions/orders.sql; git rev-parse HEAD; sed -n '316,347p' SPEC.md; sed -n '1,150p' src/lib/orders/create-order.ts; cat src/lib/orders/expire-orders.ts; git status --short; COMPOSE_PROJECT_NAME=check41 docker compose down -v
```
```json
{
  "workdir": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41",
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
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
diff --git a/src/db/client.ts b/src/db/client.ts
index 74ba0e0..9f938e2 100644
--- a/src/db/client.ts
+++ b/src/db/client.ts
@@ -18,6 +18,8 @@ export function db(): Sql {
     password: [redacted], "utf8").trim(),
     max: 20,
     onnotice: () => {},
+    // Read by plpgsql that creates orders (Promotion: db/schema/functions/waitlist.sql).
+    connection: { "gatehouse.order_hold_seconds": String(env.ORDER_HOLD_SECONDS) },
     types: {
       // bigint (e.g. COUNT, or SUM of an integer cents column) as a JS number. SUM of a
       // bigint column is numeric: cast it with ::bigint. Never silently lose precision.
diff --git a/src/lib/events/ticket-types.ts b/src/lib/events/ticket-types.ts
index d19bb7b..933eb8f 100644
--- a/src/lib/events/ticket-types.ts
+++ b/src/lib/events/ticket-types.ts
@@ -1,5 +1,6 @@
 import type { TransactionSql } from "postgres";
 import { db } from "../../db/client.ts";
+import { coveredEventsCondition, lockEventScope } from "./scope.ts";
 
 /** A Ticket Type as returned by the API. `remaining` is quantity − sold − held. */
 export type TicketType = {
@@ -88,16 +89,21 @@ export async function getTicketType(
 }
 
 /**
- * Locks the org's Event against cancellation and publishing (FOR SHARE, so ticket type
- * changes don't block each other) and returns its status, or null if it isn't in the org.
+ * Locks the org's Event against cancellation, publishing and moves (FOR SHARE, so ticket
+ * type changes don't block each other) and returns its status, or null if it isn't in the
+ * org or the actor doesn't Cover it. The actor's scope is held by `lockEventScope` first.
  */
 async function lockEventStatus(
   tx: Tr
… [17054 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
git rev-parse origin/12-waitlist; git worktree remove --force /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
c6f31f4b104ae8d509cd6e697c35f0252962b6b5
```

</details>

**Tool call: `shell`**

```sh
cat > /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41-comment.md <<'EOF'
## Spec check (automated)

Checked commit: `c6f31f4b104ae8d509cd6e697c35f0252962b6b5`.

Reviewed issue #13 and all comments, SPEC.md, Addendum A, DECISIONS.md (including Waitlist), ADRs, and both requested branch comparisons; focused on waitlist changes rather than merged dependencies.

Live stack: isolated `check41`, port 8117, `ORDER_HOLD_SECONDS=3`. Waitlist HTTP integration suite: **24/24 passed**, including both real webhook receiver tests (allowlisted host, retry base 0.5s).

| Criterion | Result | Evidence |
| --- | --- | --- |
| Join eligibility and duplicate handling | Pass | Tests cover published/not-started, `not_sold_out`, `already_on_waitlist`, malformed/mismatched IDs and auth precedence; authenticated curl duplicate returned 409. |
| FIFO positions, leave and `/me` | Pass | Sequential/concurrent joins, duplicate-join race and position gap closure pass; curl leave returned 204 and next position became 1. |
| Promotion creates ordinary one-unit order | Pass | SQL and HTTP assertions confirm pending order at current price, configured hold, removal from line; free promotion is paid and issues ticket. |
| Cancel, refund and quantity increase | Pass | HTTP tests exercise each release and FIFO promotion; release and promotion share their transaction and ticket-type lock. |
| Sweeper and promoted hold expiry | Pass | Short-hold tests observe first promotion without event reads, then expiry and promotion of the next user. |
| Public buyers cannot jump line | Pass | Additional simultaneous cancel + refund + 20 buyer requests: releases 200/201, all buyers 409; first two waiting users each received exactly one order, later users none. |
| Inventory and duplicate promotion under concurrency | Pass | Concurrent releases/joins/leaves tests pass; additional race produced FIFO counts `[1,1,0,0,0]`. Database audit found zero `sold + held > quantity`/negative counters and zero held/sold counter mismatches against orders/tickets. |
| Sales-window and buyer-order semantics | Pass | Tests cover promotion after sales close, stopping at event start and ignoring buyer's other orders. These choices are documented where the spec is silent. |
| Auth, visibility and malformed identifiers | Pass | Public waitlists remain available to authenticated non-members per Addendum A rule 9; wrong-event ticket types/drafts return 404, missing auth 401; authenticated malformed-ID curl returned 404, not 500. No new org-only permission surface. |
| Promotion webhooks | Pass | Real receiver verifies `waitlist.promoted` with API-shaped `{order}`; free promotion also emits `order.paid`, with no ticket codes. Enqueue occurs in release transaction. |

### Blocker
None.

### Should-fix
None.

### Nits
None.

Scope/limits: no finding about event-cancel waitlist clearing (ticket #14). Existing webhook retry/restart machinery was not independently re-tested here. Containers, network, volumes and detached worktree were removed after checks; no tracked files changed.
EOF
gh pr comment 41 --body-file /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/check-41-comment.md
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
https://github.com/jakegoodmandev/gatehouse/pull/41#issuecomment-7444579074
```

</details>

### 🤖 Assistant · 20:09:34Z

https://github.com/jakegoodmandev/gatehouse/pull/41#issuecomment-7444579074

- Blockers: None.
- Should-fix: None.
- All 24 waitlist HTTP tests passed, including live webhook delivery.
- Concurrent cancel/refund plus 20 buyers preserved FIFO and inventory; zero counter mismatches.
- Stack, volumes and detached worktree cleaned up.
