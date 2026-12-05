# Gatehouse

Backend API for multi-tenant event ticketing, built in one day for the Antler Harness Hackathon (December 5, 2026). Organizations run Events and sell Tickets, Attendees buy them, and Staff check people in at the door. There is no frontend.

- **Contract:** [`SPEC.md`](SPEC.md) plus [`SPEC-ADDENDUM-A.md`](SPEC-ADDENDUM-A.md) (Teams), kept word for word.
- **Vocabulary:** [`GLOSSARY.md`](GLOSSARY.md). Capitalised terms below (Hold, Release, Lead, Event Scope, ...) are defined there.
- **Judgment calls:** [`DECISIONS.md`](DECISIONS.md), with the larger trade-offs as ADRs in [`docs/adr/`](docs/adr/).
- **How it was built:** [`HARNESS.md`](HARNESS.md) (agents, skills, orchestration).

## Quick start

```sh
docker compose up
curl http://localhost:8080/api/health   # {"status":"ok"}
```

That is the only setup step. Compose starts three services:

| Service | Role |
| --- | --- |
| `secrets` | One-shot job that writes a random Postgres password into a volume on first boot, so no credential lives in the repo |
| `db` | Postgres 17 |
| `api` | The Bun app on `:8080`. Healthy once `/api/health` answers |

Data persists across `docker compose restart`. `docker compose down -v` wipes the data and the generated password.

| Variable | Default | Meaning |
| --- | --- | --- |
| `GATEHOUSE_PORT` | `8080` | Host port for the API (lets several stacks run side by side) |
| `ORDER_HOLD_SECONDS` | `600` | How long a pending Order holds inventory |
| `WEBHOOK_RETRY_BASE_SECONDS` | `2` | Base delay for webhook retry backoff |
| `WEBHOOK_ALLOWED_HOSTS` | (empty) | Hostnames exempt from the private-address block |
| `GATEHOUSE_DB_PORT` | `5432` | Host port for Postgres, only with `bun run start:dev` |

### Connecting a database client

Postgres is not published to the host by default, so `docker compose up` works even where port 5432 is taken. To open it on `127.0.0.1` for a client (TablePlus, DBeaver, the VS Code PostgreSQL extension):

```sh
bun run start:dev   # same stack, plus Postgres on 127.0.0.1:${GATEHOUSE_DB_PORT:-5432}
bun run db:url      # postgresql://gatehouse:<generated password>@127.0.0.1:5432/gatehouse?sslmode=disable
```

Paste the URL into the client's connection-string field, or copy its parts: user and database are both `gatehouse`, SSL off. The password changes after `bun run reset`. Without a GUI, `docker compose exec db psql -U gatehouse -d gatehouse` needs no password.

## Architecture

### Stack

Bun and TypeScript (strict), HTTP through [Hono](https://hono.dev), Postgres 17 through the `postgres` driver with hand-written SQL (no ORM), Zod 4 for input validation, Vitest for tests.

### Layers

```text
HTTP request
  │
  ▼
src/app.ts          middleware: requireAuth (401) → requireMember (404, resolves Event Scope)
  │                 one error handler: ApiError → spec error body; anything else → 500 internal_error
  ▼
src/routes/*.ts     HTTP adapters only: parse and validate, check permissions, call lib, shape JSON.
  │                 Routes never import src/db.
  ▼
src/lib/<area>/     business logic by domain; each module owns its SQL and its transactions
  │
  ▼
db/schema/          declarative SQL applied at every boot, plus plpgsql functions for the
                    race-prone work (expiry, promotion, scope, webhook fan-out)
```

| Area | Routes | Logic |
| --- | --- | --- |
| Auth (register, login, logout, me) | `routes/auth.ts` | `lib/auth/` |
| Organizations and Members | `routes/orgs.ts` | `lib/orgs/` |
| Teams and Team Memberships (Addendum A) | `routes/teams.ts` | `lib/teams/`, `db/schema/functions/teams.sql` |
| Events, publishing, Ticket Types | `routes/events.ts`, `routes/ticket-types.ts`, `routes/public-events.ts` | `lib/events/` |
| Orders, payment, cancel, expiry | `routes/orders.ts`, `routes/org-orders.ts` | `lib/orders/`, `db/schema/functions/orders.sql` |
| Refunds and the ledger | `routes/refunds.ts` | `lib/refunds/`, `lib/ledger/` |
| Waitlist and Promotion | `routes/waitlist.ts` | `lib/waitlist/`, `db/schema/functions/waitlist.sql` |
| Check-in, attendee list, CSV import and export | `routes/attendees.ts` | `lib/checkin/`, `lib/csv.ts` |
| Cover images | `routes/covers.ts` | `lib/covers/` |
| Webhooks | `routes/webhooks.ts` | `lib/webhooks/`, `db/schema/functions/webhooks.sql` |

`src/db/` holds the connection, the schema runner and the signed pagination cursors. `src/test/` holds the integration test helpers.

### Correctness model

The scoring punishes overselling, double payment, double check-in and an unbalanced ledger, so these rules hold everywhere:

- **The database enforces inventory** ([ADR 0001](docs/adr/0001-inventory-enforced-by-database.md)). Each Ticket Type keeps `held` and `sold` counters, and every claim is one conditional `UPDATE … WHERE sold + held + n <= quantity`. The counters change only in the same transaction as the status change that justifies them.
- **Every race-prone read-then-write runs in one transaction**, inside one lib function or one plpgsql function, using row locks, conditional updates (`WHERE status = 'pending'`) or advisory locks. Paths that touch several Ticket Types lock them in ascending id order, so they can't deadlock.
- **Idempotency is settled inside the order or refund transaction**, under an advisory lock on (user, endpoint, key). Concurrent requests with the same key produce one result and identical responses.
- **The ledger is append-only.** Rows are never updated or deleted, and the summary is computed from them.
- **Holds expire without a cron dependency.** Every claim and waitlist join first expires that Event's overdue Orders in the same transaction, and Ticket Type reads do it just before reading. A 1-second sweeper handles everything else, so its timing never decides correctness.
- **Every Release promotes from the Waitlist in the same transaction** (except Event cancellation, which clears the line), so a released unit goes straight to the next person in line and is never visible to a concurrent buyer.
- **Writes to an Event's Orders or Tickets lock the Event row first**, in a statement of their own ([ADR 0004](docs/adr/0004-event-lock-first.md)). Order creation, payment, order cancel, refunds, Waitlist joins and Ticket Type writes take it `FOR SHARE`, so they still run in parallel with each other. Event cancellation takes it `FOR NO KEY UPDATE`, then Ticket Types in id order, then Orders, then Tickets, so it never meets a payment or refund halfway and can't deadlock with them or the expiry sweep.

### Event cancellation

Cancelling an Event (draft, published or already started) runs the whole cascade in one transaction. It clears the Waitlist first (nobody is promoted), marks overdue pending Orders `expired` and the other pending Orders `cancelled`, releasing their holds, and refunds the remaining Tickets of each paid or partly refunded Order, with one refund ledger entry per Order (0 cents for free Orders). Every Ticket becomes Void, checked-in ones included. Complimentary Tickets are voided with no ledger entry. Each refund fires `order.refunded`, then one `event.cancelled` fires. Refunds and cancellation share the same write path (`writeRefund`), so the ledger stays balanced either way.

### Webhooks

Deliveries go through a queue table ([ADR 0002](docs/adr/0002-webhook-queue-table.md)). The Delivery row is inserted in the same transaction as the action that causes it (payment, refund, check-in, Promotion, cancellation), so there is exactly one Delivery per occurrence and Webhook, even across a crash. An in-process worker claims due rows with `FOR UPDATE SKIP LOCKED`, signs and sends them, records each Delivery Attempt, and retries with exponential backoff up to five attempts. The destination address is checked at registration and again on the address actually connected to, so DNS rebinding can't reach a private network.

### Teams and Event Scope (Addendum A)

Addendum A splits Organizations into nested Teams (up to five levels) and narrows what Scoped Staff and Leads can see and do. One mechanism carries it ([ADR 0003](docs/adr/0003-event-scope.md)):

- Two SQL functions, `covered_team_ids` and `led_team_ids`, compute the caller's Event Scope from the current team tree, both built on one recursive helper, `team_subtree_ids`.
- `requireMember` resolves the scope once per request. Org routes find Events only through `findEventInScope`, which returns 404 outside the covered scope, and org lists (events, orders, attendees, the ledger, CSV export) filter by the same rule.
- Refunds and the ledger use the *led* scope. "Sees everything" (Unscoped Staff) never implies "leads everything". A Lead Webhook reaches the current Subtrees of its creator's lead Team Memberships, worked out when each Delivery is created.
- Writes that scope can deny (event and ticket type writes, covers, refunds, Team Membership changes) read it again under the team-tree lock and the caller's membership row, so a Member removed mid-request can't finish them.

### Security

- Opaque bearer tokens (256 random bits), stored as SHA-256 hashes. Passwords use argon2id. Login is rate limited per email, and unknown emails still run a full hash so timing doesn't reveal accounts.
- Cross-tenant access is always 404. Checks run in the spec's order: 401 → 404 → 403 → 400 → 409.
- Malformed input of any kind gets a 4xx: Zod at the edge, a 1 MiB JSON cap, streamed upload limits, magic-byte checks for images, and Postgres data errors mapped to 400.
- Errors are logged as one JSON line with the error's name and SQLSTATE only, never a message, request body, token, secret or card number.
- IDs are random UUIDs, and pagination cursors are HMAC-signed and bound to the list that issued them.
- Every response carries Hono's secure headers (`nosniff`, frame and referrer policies), which matters mostly for uploaded covers.

### Performance

`scripts/load-test.ts` seeds the scored data size through the API (100 Events, 10,000 Tickets, 5,000 payment ledger entries), then drives 50 concurrent clients at the routes the spec scores for 20 seconds. On a laptop, every route's p95 stayed under 60 ms (target: 500 ms) with no errors. Every paginated list and lookup is backed by an index. For example, Orders carry their Event's `org_id` (set by a trigger) so the org order list pages off one index instead of joining every Order, which took that query from 15.6 ms to 0.2 ms.

## Running the tests

Requires [Bun](https://bun.sh) and Docker.

```sh
bun install
bun start                  # docker compose up --build --detach --wait
bun run test               # unit tests: pure helpers (time zones, cursors, CSV, address blocking, ...)
bun run test:integration   # HTTP tests against the running stack at GATEHOUSE_URL
bun run verify             # typecheck, lint, format check, then both suites
bun run reset              # docker compose down -v
```

The integration tests use the same seam as the hidden suite: plain HTTP against `GATEHOUSE_URL` (default `http://localhost:8080`). They include real concurrency tests, for example 30 buyers racing for the last units, 20 concurrent payments of one order, 10 concurrent check-ins of one code, concurrent refunds with and without a shared `Idempotency-Key`, two Owners demoting each other, and Event cancellation racing pay, refund and create-order.

Three suites act as the security review:

- `fuzz.integration.test.ts` sends bad JSON, wrong types, huge strings, extra fields and bad ids and query parameters to every route. None may return a 5xx.
- `tenant-sweep.integration.test.ts` calls every org- and event-scoped route against another org's resources, as an Owner and as Scoped Staff. All must return 404.
- `secrets.integration.test.ts` checks that no password, token, webhook secret or card number appears in any response (apart from the one moment it is handed out) or in the API logs.

```sh
bun scripts/load-test.ts   # seed, then 50 clients against GATEHOUSE_URL; fails if any p95 ≥ 500 ms
```

Two groups are skipped unless the stack is started with matching settings, because they need short timers or a reachable receiver:

```sh
# Hold expiry (sleeps past expires_at)
ORDER_HOLD_SECONDS=2 bun start
ORDER_HOLD_SECONDS=2 bun run test:integration

# Webhook delivery (a receiver on the host)
WEBHOOK_ALLOWED_HOSTS=host.docker.internal bun start
WEBHOOK_ALLOWED_HOSTS=host.docker.internal bun run test:integration
```

`bun lint` needs a canary Bun (see `mise.toml`). The Docker image uses stable Bun.

## Known limitations

- **Payments are mocked**, as the spec asks: two fixed test card numbers, no payment provider. Only the last four digits are stored.
- **Webhook delivery is at least once per attempt.** If the app dies after sending but before recording the attempt, the attempt is sent again after its lease runs out. Receivers should deduplicate on the Delivery `id`.
- **One process does everything.** The HTTP server, the expiry sweeper and the webhook worker share the `api` container. The worker and sweeper are safe to run on several replicas (`SKIP LOCKED`, conditional updates), but this hasn't been tested.
- **No migration history.** The schema is declarative and reapplied idempotently at every boot. That suits a one-day project, but a destructive change (dropping or renaming a column) would need a manual step.
- **Cover images live in Postgres** as `bytea`, one per Event, at most 5 MB. Fine at this scale, but object storage would be better for real traffic.
- **Idempotency keys are never purged.** The spec asks for at least 24 hours, and nothing removes them later.
- **Some writes use the request's Event Scope.** Reads and writes such as check-in use the scope read at the start of the request, so a Member removed mid-request can finish that one. Event, ticket type and cover writes, refunds and Team Membership changes recheck scope under locks ([ADR 0003](docs/adr/0003-event-scope.md)).
- **A Lead Webhook's reach is read without the team-tree lock**, so a Team Membership change that races an action can land on either side of its Delivery. This matches the addendum's "when the event fires".
- **Expiry and webhook delivery tests are opt-in** (see above), so a default `bun run verify` doesn't run them.
