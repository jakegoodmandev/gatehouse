# Decisions

Judgment calls where the spec is silent. Vocabulary follows `GLOSSARY.md`.

## Stack

- Architecture decisions with real trade-offs are recorded as ADRs in `docs/adr/`.
- **HTTP on Hono, running on Bun.** It keeps handlers as plain `Request` → `Response` functions. Auth, the org-access check, body limits and error mapping each live in one middleware, which keeps the 401 → 404 → 403 → 400 → 409 order in one place. We considered plain `Bun.serve` routes; it's the same speed but needs more hand-written wiring.

- **No database credential in the repo.** A one-shot `secrets` service writes a random Postgres password into a volume on first boot; Postgres and the API read it from there. `down -v` discards it with the data.
- **The schema is declarative and runs on every boot.** Files in `db/schema/` (by name, then `functions/`) are applied in one transaction under an advisory lock, so each file must be idempotent (`IF NOT EXISTS`, `CREATE OR REPLACE`). There is no migration history table.
- **IDs are UUIDv4** from `gen_random_uuid()` (122 random bits).
- **Client errors raised by Hono itself keep their status** (401, 403, 404, 413, 429 map to the spec's code for that status); any other 4xx becomes 400 `validation_error`.
- **Unexpected errors return 500 with code `internal_error`.** The spec lists no 500 code; the body still uses the error format and never includes internals. The log line records only the error's name and SQLSTATE, never its message.
- **JSON bodies are capped at 1 MiB** (413 `payload_too_large`). Uploads have their own limits.
- **Malformed input that reaches SQL is a 400.** Postgres data exceptions (SQLSTATE class 22) map to `validation_error`. Path IDs that aren't UUIDs give 404, since they can't name anything. That check runs after authentication and before any SQL, so a bad ID without a token is still 401.
- **Path IDs are case-insensitive.** Every path ID goes through `parseId()`, which returns the lowercase UUID (or null, for a 404) before any lookup, comparison or cursor scope uses it.

## Pagination

- **Lists are ordered by `(created_at, id)`.** The cursor is the last item's key plus the list it came from (endpoint and tenant), HMAC-SHA256-signed with a server key stored in the database (so cursors survive restarts), and a cursor that fails the signature check, or came from a different list, gives 400 `validation_error`.
- **`limit` must be a plain integer.** Values like `1.5`, `1e3` or `abc` give 400 `validation_error`, like `limit < 1`.

## Inventory and orders

- **Prices are locked in when the order is created.** Each Order Item stores `unit_price_cents` at creation, and payment charges exactly the `total_cents` returned then, even if the Ticket Type's price changed during the Hold. Each Ticket copies its item's price, and refunds add up those Ticket prices.
- **Holds are enforced by counters (ADR 0001).** Each Ticket Type's `held` and `sold` counters decide every claim, and `remaining = quantity − sold − held`. Because `held` doesn't drop by itself at `expires_at`, every claim, waitlist join and ticket type read first expires that ticket type's overdue orders in the same transaction. A sweeper handles the rest.
- **State changes are explicit.** Order and Ticket statuses change only through named transitions listed in one place per entity. Each transition is a conditional update (`WHERE status = <from>`), so an illegal or racing transition fails with `invalid_order_state` (or the matching ticket code) and never overwrites. Paying and cancelling also require `expires_at > now()`, so an overdue order that still shows `pending` gets 409.
- **Event cancellation refunds one order at a time.** Each `paid` or `partially_refunded` order gets one `refund` ledger entry and one `order.refunded` webhook, covering all of its tickets that aren't already void, checked-in ones included. The order ends `refunded`. Free paid orders get a 0-cent entry and the webhook as well, the same as a manual $0 refund.
- **Promotion ignores the sales window.** Every Release promotes the next person in line while the event is published and hasn't started, even after `sales_end`. `sales_closed` applies only to creating orders, and paying a promoted order needs only `pending` and not expired. After the event starts, released units go back to stock, which is closed by then.
- **Raising `quantity` is a Release.** New units promote people from the waitlist before they go on public sale.
- **Idempotency keys are scoped per user and per endpoint**, so order creation and refunds are separate keyspaces. The target (event or order) counts as part of the body, so reusing a key on a different target gives 409 `idempotency_conflict`. A replay returns the stored original status and body, even if the order has changed since.
- **Idempotency is checked inside the order transaction**, under an advisory lock on (user, endpoint, key). Only successful responses are stored, in the same transaction as the order, so a failed request leaves its key unused and concurrent same-key requests produce one order. Keys are never purged (the spec asks for at least 24 hours). A space counts as printable ASCII.
- **Check order for order creation:** 401 → 404 (event not published) → 400 (`Idempotency-Key`, body, foreign ticket type, `max_per_order_exceeded`) → 409 (`idempotency_conflict`, then `sales_closed`, then `sold_out`). A replay of a stored key skips these checks, except that the event must still be published.
- **Order bodies take 1 to 100 lines**, each with an integer `quantity` from 1 to 1,000,000; anything over `max_per_order` (at most 1000) is `max_per_order_exceeded`. Lines for the same ticket type become one Order Item, in order of first appearance.
- **Order objects are `{id, user_id, event_id, status, total_cents, expires_at, card_last4, items: [{ticket_type_id, quantity, unit_price_cents}], created_at}`.** A $0 order also gets `expires_at` (creation + hold), though it never expires.
- **Ticket objects are `{id, order_id, event_id, ticket_type_id, holder_email, holder_name, code, status, price_cents, created_at}`.** Codes are 144 random bits, base64url (24 characters).
- **Order creation locks all of the event's ticket types**, in id order, before expiring overdue orders and claiming (ADR 0001). That serializes concurrent orders for one event across its ticket types, which is cheap and makes deadlocks impossible.
- **Expiring overdue orders skips ones another transaction has locked** (`SKIP LOCKED`). Waiting could deadlock with a payment, which locks its order before the ticket types. The cost is a rare false `sold_out` while an overdue order is being paid (that payment fails, and the next claim releases it). Quantity edits release overdue holds first too, so `quantity_below_sold` counts only real Holds.
- **Free orders fire `order.paid`**, including free orders created by Promotion.
- **Promotion ignores the buyer's other orders.** If the first person in line already has a pending order for that ticket type, they are still promoted and get a second order. Their place in line is what counts.
- **Refunding $0 tickets is allowed.** It voids the tickets, releases the units, and writes a `refund` ledger entry of 0, because each refund writes one entry.
- **Payment checks run 401 → 404 → 403 → 400 (`invalid_card`) → 409 (`invalid_order_state`) → 402 (`payment_declined`).** The spec doesn't place 402; the order's state is checked before the card is charged, so a declined card on a paid or overdue order is 409.
- **`card_number` must be exactly one of the two spec cards.** Anything else, including spaces, a number instead of a string, `null` or a missing field, is 400 `invalid_card`. A body that isn't a JSON object is 400 `validation_error`.
- **Paying locks the order row first, then its ticket types in id order**, moving each item's units from `held` to `sold`. Concurrent payments of one order wait on the row lock; all but the first get 409.
- **Ledger entries are append-only in the database.** A trigger rejects every `UPDATE` and `DELETE` on `ledger_entries`, and they reference orders without `ON DELETE CASCADE`.
- **`/me/tickets` lists tickets in every status** (`valid`, `checked_in`, `void`) for every org, matched on the caller's lowercase email. `/me/orders` lists the caller's orders in every status. Org order lists include pending and expired orders too.

## Tickets

- **Complimentary Tickets** (from CSV import) count as sold and appear in the attendee list, the export and the holder's `/me/tickets`. They can't be refunded. Event cancellation makes them void with no ledger entry.
- **Ticket codes** appear in every ticket object returned to an authorized caller: the buyer, the holder, and the event org's owners and staff (orders, attendee list, `/me/tickets`, check-in). They are never sent in webhooks, never logged, and not in the CSV export, whose columns the spec fixes.
- **Holder name** is stored on the ticket: the buyer's name at purchase time, or the name from the CSV row.

## Auth

- **Emails are stored lowercase everywhere**: users, ticket holders, CSV imports and member lookups.

- **Opaque bearer tokens**: 256 random bits, stored as a SHA-256 hash with an expiry. No JWTs, because logout has to revoke a token, which needs a database lookup anyway.
- **Logout revokes only the token it was called with.** The user's other tokens stay valid.
- **Passwords are hashed with argon2id at 19 MiB and 2 passes** (OWASP's minimum), so many concurrent registrations fit in the container's memory.
- **Password length counts Unicode code points**, so an emoji is one character.
- **`user` objects are `{id, email, name, created_at}`.** Names are trimmed and must be 1 to 200 characters (code points); emails are trimmed, lowercased and at most 254 characters.
- **Login validates only that `email` and `password` are strings** (400 otherwise). A malformed email or out-of-range password is just a failed login (401) and counts towards the rate limit, except an email over 254 characters, which no user can have: it gets 401 without being recorded.
- **The `Bearer` scheme is matched case-insensitively** (RFC 9110).
- **The login rate limit is a sliding 60-second window per lowercase email, for known and unknown emails alike.** We read "more than 10 failed logins" as "the attempt after the 10th failure": failures 1 to 10 get 401, and from then on every attempt gets 429, the right password included, until the oldest of those failures is 60 seconds old. Rate-limited attempts and successful logins don't count, and a success doesn't clear earlier failures. Each attempt claims a pending slot in a short transaction under a per-email advisory lock, and the password check runs outside it, so no pooled connection is held while hashing. Pending slots count towards the cap, so concurrent attempts can't exceed 10 failures. A success deletes its slot and a failure confirms it. Only confirmed failures give 429. When pending attempts are what fills the window, a new attempt waits (up to about 2s) for them to finish, so an in-flight success never blocks anyone.
- **Failures older than the window and expired tokens are purged every minute.**
- **Unknown emails still run a full argon2 verification** against a throwaway hash (computed at boot), so response time doesn't reveal which emails are registered. A password outside 10 to 1024 characters skips hashing for every email, which reveals only that the password is invalid.

## Orgs and members

- **`org` objects are `{id, name, slug, created_at}`.** Org names follow the user name rule: trimmed, 1 to 200 characters.
- **Slugs are not normalized.** `Acme` or a slug with spaces is a 400, not silently lowercased.
- **`GET /orgs` items are flat**: the org's fields plus the caller's `role` (`{id, name, slug, created_at, role}`), ordered by the org's creation time. Members are listed in the order they joined.
- **A target who isn't a Member is checked before the Owner check.** `PATCH`/`DELETE /members/{userId}` for a non-member gives 404 even to Staff, following 404 → 403. Staff can already see the member list, so this reveals nothing.
- **Last-owner checks lock the org row** (`FOR NO KEY UPDATE`) and count Owners under it. The caller's Owner role is checked again under the lock, after the last-owner check: when two Owners demote or remove each other at once, the loser gets 409 `last_owner`. Otherwise a caller demoted a moment earlier gets 403, and one removed a moment earlier gets 404. Adding a member takes the same lock and re-check.
- **Owners may demote or remove themselves** while another Owner remains. Staff can't leave on their own: removing a member is Owner-only.

## Events

- **Time zones are IANA names, matched case-insensitively** and returned in canonical spelling (`america/toronto` → `America/Toronto`). Fixed offsets like `+05:00` are 400 `validation_error`, even though the runtime accepts them. Aliases such as `Asia/Calcutta` are kept as sent.
- **Local times are `YYYY-MM-DDTHH:mm`, with optional `:ss`.** Anything with an offset, a `Z`, fractional seconds, second `:60`, an impossible date or a year outside 1900 to 9998 is 400 `validation_error`. They come back as `HH:mm`, or `HH:mm:ss` when the seconds aren't zero.
- **`ends_at` after `starts_at` compares the UTC instants**, so it's correct across a DST change, and a failure is 400 `validation_error`.
- **`description` is optional** (defaults to empty, at most 10,000 characters); `title` follows the name rule (1 to 200 characters, trimmed). PATCH fields can't be `null`.
- **Event objects are `{id, org_id, title, description, timezone, starts_at_local, ends_at_local, starts_at, ends_at, status, cover_url, created_at}`.**
- **Unknown body fields are ignored, as on every route.** `PATCH {"status": "published"}` returns 200 and changes nothing: status changes only through `/publish` and `/cancel`.
- **PATCH validates before it checks state**: an invalid edit to a cancelled event is 400, a valid one is 409 `event_cancelled` (400 → 409). Edits lock the event row, so concurrent edits of each end can't leave it ending before it starts.
- **Local times are the source of truth.** Changing only `timezone` re-reads the stored local times in the new zone, recomputes UTC and checks DST again, so it can return `invalid_local_time`.

## Ticket types and publishing

- **Ticket type objects are `{id, event_id, name, price_cents, quantity, max_per_order, sales_start, sales_end, remaining, created_at}`**, listed oldest first. `name` follows the name rule (trimmed, 1 to 200 characters).
- **`sales_start` and `sales_end` are read as UTC when they carry no offset**; `Z` and offsets are accepted too (seconds and fractions optional), and they come back as UTC with `Z`. A UTC year outside 1900 to 9998 is 400, matching event times. `null` (or omitting it) leaves that end of the window unset: no `sales_start` means sales open as soon as the event is published, and no `sales_end` means sales close when the event starts. PATCH with `null` clears a bound. When both are set, `sales_end` must be after `sales_start` (400), checked against the stored other end on PATCH. A window ending after the event starts is allowed: sales close at the start anyway.
- **Ticket type checks run 404 → 400 → 409**: the event and the ticket type must exist in the org before the body is read, and an invalid change to a cancelled event's ticket type is 400, a valid one 409 `event_cancelled`.
- **Ticket types can be added to and edited on published events.** Only cancellation freezes them.
- **Publishing and cancelling lock the event row**; ticket type changes take a share lock on it, so a publish never races the first ticket type and nothing changes a ticket type after its event is cancelled.
- **Cancelling a cancelled event is 409 `event_cancelled`**, as the spec says. Concurrent cancels are one conditional update each, so exactly one gets 200.
- **The Event Scope seam exists before Teams do.** `requireMember` resolves `c.var.eventScope` once per request, org routes find events only through `orgEvent()` → `findEventInScope`, and org lists add `coveredEventsCondition`. `getOrgEvent` is gone, so a route can't bypass the seam. Until #25, every Member covers every event, Owners lead everywhere and Staff lead nowhere, so "sees everything" never means "leads everything".
- **The public routes ignore any `Authorization` header**, so a member sees drafts only through the org routes. `?org=` with an unknown or malformed slug gives an empty list.

## Webhooks

- **A URL blocked at delivery time is a failed attempt.** It's recorded with `status_code: null` and follows the normal backoff, up to 5 attempts.
- Each attempt in the `/deliveries` list also carries its Delivery's `id` and `type`, so a failed attempt can be matched to the occurrence that caused it.
