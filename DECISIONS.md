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
- **Idempotency is settled inside the order transaction**, under an advisory lock on (user, endpoint, key); the route's earlier lookup only lets replays skip the event checks. Only successful responses are stored, in the same transaction as the order, so a failed request leaves its key unused and concurrent same-key requests produce one order. Keys are never purged (the spec asks for at least 24 hours). A space counts as printable ASCII.
- **Check order for order creation:** 401 → a used `Idempotency-Key` (with a valid key and body: replay the stored 201, or 409 `idempotency_conflict`) → 404 (event not published) → 400 (`Idempotency-Key`, body, foreign ticket type, `max_per_order_exceeded`) → 409 (`sales_closed`, then `sold_out`). The key comes first so a replay returns the original response even after the event is cancelled; a key is the caller's own, so this reveals nothing.
- **Replays are byte-identical.** The response is serialized once and stored as text, not jsonb, which would reorder keys.
- **Ticket type reads release overdue holds first.** Event detail (public and org) runs `expire_overdue_orders` when the event has an overdue pending order, so `remaining` never counts an expired Hold. With nothing overdue, reads take no locks.
- **Order bodies take 1 to 100 lines**, each with an integer `quantity` from 1 to 1,000,000; anything over `max_per_order` (at most 1000) is `max_per_order_exceeded`. Lines for the same ticket type become one Order Item, in order of first appearance.
- **Order objects are `{id, user_id, event_id, status, total_cents, expires_at, card_last4, items: [{ticket_type_id, quantity, unit_price_cents}], created_at}`.** A $0 order also gets `expires_at` (creation + hold), though it never expires.
- **Ticket objects are `{id, order_id, event_id, ticket_type_id, holder_email, holder_name, code, status, price_cents, created_at}`.** Codes are 144 random bits, base64url (24 characters).
- **Order creation locks all of the event's ticket types**, in id order, before expiring overdue orders and claiming (ADR 0001). That serializes concurrent orders for one event across its ticket types, which is cheap and makes deadlocks impossible.
- **Expiring overdue orders skips ones another transaction has locked** (`SKIP LOCKED`). Waiting could deadlock with a payment, which locks its order before the ticket types. The cost is a rare false `sold_out` while an overdue order is being paid (that payment fails, and the next claim releases it). Quantity edits release overdue holds first too, so `quantity_below_sold` counts only real Holds.
- **Free orders fire `order.paid`**, including free orders created by Promotion.
- **Promotion ignores the buyer's other orders.** If the first person in line already has a pending order for that ticket type, they are still promoted and get a second order. Their place in line is what counts.
- **Payment checks run 401 → 404 → 403 → 400 (`invalid_card`) → 409 (`invalid_order_state`) → 402 (`payment_declined`).** The spec doesn't place 402; the order's state is checked before the card is charged, so a declined card on a paid or overdue order is 409.
- **`card_number` must be exactly one of the two spec cards.** Anything else is 400 `invalid_card`: spaces, a number instead of a string, `null`, a missing field, and any parseable body without one (no body, `[]`, a bare string). Only malformed JSON is 400 `validation_error`.
- **Paying needs the event to be published.** An order of a cancelled event is 409 `invalid_order_state`, checked in the same conditional transition. Pay locks only the order row, so cancelling an event must lock its pending orders before collecting paid ones to refund.
- **The database allows one `payment` ledger entry per order** (a partial unique index), as a guard beneath the order row lock.
- **Paying locks the order row first, then its ticket types in id order**, moving each item's units from `held` to `sold`. Concurrent payments of one order wait on the row lock; all but the first get 409.
- **Ledger entries are append-only in the database.** A trigger rejects every `UPDATE` and `DELETE` on `ledger_entries`, and they reference orders without `ON DELETE CASCADE`.
- **Order views show an overdue pending order as `expired` at once**, before the sweeper or the next claim marks it in the database. That matches pay and cancel, which already treat it as expired.
- **A sweeper expires overdue orders every second**, one Event per transaction through `expire_overdue_orders`, so Holds come back (and, later, the Waitlist moves) even when nobody reads or buys. A sweep that runs long is skipped, not overlapped.
- **Cancel checks run 401 → 404 → 403 → 409 (`invalid_order_state`)** and return `200 {order}`, without tickets (a pending order has none). Cancelling locks the order row before its ticket types, the same lock order as payment, so a cancel racing a payment or another cancel settles one way. A free order is `paid` at creation, so cancelling it is 409.
- **Tickets are inserted in batches of 5,000** in the order's transaction, so the largest order the limits allow (100 lines × 1000 units) stays under Postgres's 65,535-parameter limit.
- **`/me/tickets` lists tickets in every status** (`valid`, `checked_in`, `void`) for every org, matched on the caller's lowercase email. `/me/orders` lists the caller's orders in every status. Org order lists include pending and expired orders too.

## Refunds and ledger

- **Refund objects are `{id, order_id, amount_cents, ticket_ids, created_at}`.** A Refund is its `refund` ledger entry: `id` and `created_at` are the entry's, and there is no separate refunds table. `ticket_ids` are the distinct ids refunded, lowercase, in request order.
- **Check order for refunds:** 401 → 404 (order not in this org or its event not covered) → 403 (event not Led) → 400 (`Idempotency-Key`, body shape) → a used key (replay the stored 201, or 409 `idempotency_conflict`) → 400 (empty list, or a ticket that isn't this order's) → 409 `invalid_order_state` → 409 `already_refunded` → 409 `ticket_checked_in`. The ticket ids are checked under the order lock before the order's state, since 400 precedes 409: refunding a pending order (which has no tickets) is always 400, and a fully refunded order with its own tickets is `invalid_order_state`. There is no cap on the number of ids beyond the 1 MiB body limit.
- **Refunding $0 tickets is allowed.** It voids the tickets, releases the units, and writes a `refund` ledger entry of 0, because each refund writes one entry.
- **A repeated ticket id counts once**, and the idempotency hash uses the distinct ids sorted, so their order doesn't make two requests different.
- **Refunds lock the order row, then its tickets in id order, then their ticket types in id order**, the same order as payment. Concurrent refunds of one order run one at a time, so a ticket is refunded once.
- **`order.refunded` carries the refund response, `{refund, order}`.** It has no ticket codes.
- **Ledger entry objects are `{id, org_id, order_id, type, amount_cents, created_at}`.** The page and `summary` come from one SQL statement, so they read the same snapshot.

## Waitlist

- **Check order for joining:** 401 → 404 (bad id, event not published, or ticket type not the event's) → 409 `sales_closed` (event started) → 409 `already_on_waitlist` → 409 `not_sold_out`. Someone already in line gets `already_on_waitlist` even if units have since come free (which only happens after the event starts, when it is `sales_closed` first anyway).
- **Leave and `/waitlist/me` give 404 for anyone not in line**, whatever the event's state, including a bad id or a ticket type of another event. Leaving and rejoining puts you at the back.
- **Line order is a sequence taken under the ticket type's row lock**, not `created_at`. Joins, leaves and Promotion all lock the ticket type row, so concurrent joiners get distinct positions in commit order and the line never changes under a Promotion.
- **Promotion fills `remaining` from the line, rather than counting released units.** Each Release (cancel, expiry, refund, raising `quantity`) calls one plpgsql function, `promote_from_waitlist`, in its own transaction after releasing; it hands each free unit to the next person. So one unit promotes one person, and units go on public sale only once the line is empty.
- **A promoted order is an ordinary order** for one Ticket at the ticket type's current price, created at promotion and held for `ORDER_HOLD_SECONDS` from then. A free one is `paid` with its Ticket issued to the person's account email and name, and writes no ledger entry, like any free order.
- **`waitlist.promoted` carries `{order}`**, the promoted order as the API returns it. A free promotion also fires `order.paid` with the same `{order}`.
- **`/waitlist/me` releases overdue holds first**, as ticket type reads do, so a position never counts someone whose Promotion is owed by an expired hold.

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
- **Delivery Attempt objects** are `{id, delivery_id, type, attempt, status_code, created_at}`. `delivery_id` is the `id` in the body, which is the occurrence's id, so every Webhook that receives one occurrence sees the same `id`. `created_at` is when the request started.
- **Webhook objects** are `{id, org_id, url, events, kind, created_by, created_at}`, never with the secret. `events` must be a non-empty list of the five spec types (unknown types are 400); duplicates are dropped. URLs are at most 2,048 characters.
- **`order.paid` data is `{order}`**, the order object the API returns, without tickets, so a 10,000-unit order doesn't make a huge body and ticket codes can't leak. A free order fires `order.paid` when it is created, since it is paid then. Idempotent replays fire nothing.
- **A host that doesn't resolve at registration is accepted.** It can't point at a private address yet, and every attempt resolves it again and fails with `status_code: null` if it is blocked or still unresolved. A host is blocked if any address it resolves to is blocked. `localhost`, `*.localhost` and metadata names are blocked by name. Hosts in `WEBHOOK_ALLOWED_HOSTS` skip every address check.
- **The address checked is the address connected to.** Delivery resolves the host inside the HTTP client's own lookup and refuses blocked addresses there, so DNS rebinding after the check can't reach a private address.
- **Blocked ranges** go beyond the spec's list: also CGNAT `100.64/10`, multicast, reserved, documentation and benchmarking ranges, and IPv6 addresses carrying a blocked IPv4 address (mapped, NAT64, 6to4).
- **A Delivery is sent at least once per attempt.** If the app dies after sending but before recording, the lease runs out (30 s, or at the next boot) and the same attempt is sent again with the same body and `id`. Deleting a Webhook deletes its queued Deliveries and Attempts.
- **Webhook secrets are stored as is**, unlike tokens, because every attempt is signed with them. They are returned only by the create call and never logged.

## Teams (Addendum A)

- **Addenda live verbatim beside the spec.** `SPEC-ADDENDUM-A.md` is kept word for word so it can be diffed against the original, and `SPEC.md` points to it.
- **Scope comes from the current tree and memberships.** Who **Covers** or **Leads** an Event is worked out on each request, and when each Delivery is created. Nothing is stored per order or ledger entry. Moving an Event to another Team moves its orders, refunds and ledger history with it.
- **A Webhook's kind is fixed when it is created.** An Owner (even one who is also a Lead) creates an **Org Webhook**: it receives everything for as long as it exists, even after its creator is demoted or removed. A non-owner Lead creates a **Lead Webhook**: it receives only occurrences for Events its creator leads when they happen, doesn't widen if the creator becomes an Owner, and receives nothing once the creator leaves the org.
- **Owners see and delete every Webhook**, Lead Webhooks included, along with their deliveries. A Lead sees only the Lead Webhooks they created (`created_by` is the Lead and `kind` is `lead`). Any other Webhook gives them 404, including an Org Webhook they created before being demoted. A Lead may also read the deliveries of their own Webhooks. The addendum lists only create, list and delete for Leads, but a Lead needs to see their own failures.
- **"A Lead" means a Member holding at least one `lead` Team Membership**, whether or not their teams have Events. A Lead whose teams have no Events can create a Webhook (201) and reads an empty ledger with a zero `summary`. Staff with no `lead` Team Membership get 403 on webhook, ledger and refund routes for anything they can see. **Unscoped Staff are not Leads.** They see every Event but lead none, so these routes stay 403 for them.
- **A Lead adds users only from the Subtree that authorises the change.** To add U to team T, the caller must lead an ancestor-or-self A of T, and U must already belong to a team in A's Subtree. Leading another unrelated Subtree where U belongs doesn't count (403).
- **`parent_team_id` must name a team of this org.** An unknown or other-org team is 404, before any 403. `parent_team_id: null` on PATCH moves the team to the root. A cycle is checked before depth: setting a team's parent to itself or one of its descendants is 400 `team_cycle`. A move is 400 `team_too_deep` when the new parent's level plus the height of the moved Subtree would exceed 5.
- **Team Membership changes check in this order:** team missing or in another org (404); `user_id` not an org Member, or for DELETE not in this team (404, even for a caller without rights); caller lacks the right, including first-team, last-team and outside-the-Subtree cases (403); `role` isn't `lead` or `member` (400); already in this team (409 `already_member`).
- **`team_id` on Events.** A string that names no team of this org (a non-UUID included) is 404; any other non-null, non-string value is 400. On create, Scoped Staff choosing a team they don't Cover get 403, since every Member can already see every team. A PATCH that sends the Event's current `team_id` again isn't a move and needs no move permission. A PATCH on a cancelled Event is 409 `event_cancelled`, after any 403. `team_id` is the one PATCH field that may be `null`, but only an Owner can set it: a Lead can't move an Event to no team, and can't move an Event out of no team, since nobody leads it. If the team is deleted while an Event is being created on it or moved to it, the foreign key violation (SQLSTATE 23503) gives 404, as if the team had never existed.
- **Teams follow the org name rule:** trimmed, 1 to 200 code points. Names don't have to be unique, even among siblings, since the spec has no code for that. Team objects are `{id, name, parent_team_id, created_at}`. Teams are listed by `(created_at, id)`, and a team's members in the order they joined it.
- **`team_not_empty` counts child teams and Events in any status**, drafts and cancelled Events included. Team Memberships don't block a delete; they are deleted with the team.
- **Team races are settled in the database.** Every Team Membership change locks the `org_members` rows of both the caller and the target, in one statement ordered by `user_id`. That way two Leads can't remove a user from their last two teams at once, two Leads removing each other can't deadlock, and the caller's rights are checked again under the lock. A Lead removed, or an Owner demoted, a moment earlier can't still make the change. This is the same as the merged member code. A per-org team-tree advisory lock is taken exclusively to create, move or delete teams, and in shared mode for Team Membership changes, so a move can't change a Lead's authority partway through a change. Cycles and depth are checked under the exclusive lock. `parent_team_id` and `events.team_id` use `ON DELETE RESTRICT`, so a child or Event created while its team is deleted makes the delete fail with 409 `team_not_empty`. Team Memberships reference `org_members` with `ON DELETE CASCADE`, so removing someone from the org removes them from its teams.
- **Refunds follow the Event's scope.** A refund on an order whose Event the caller can't see is 404, as rule 8 requires. An order they can see but don't Lead is 403. The permission check runs before any `Idempotency-Key` replay, so a Lead who loses the role can't replay a stored 201.
- **Order routes outside `/orgs` follow the Event's scope.** `GET /api/orders/{id}`: the buyer always sees their order. Otherwise only Owners, Unscoped Staff and Staff who Cover the Event see it; everyone else gets 404. Paying or cancelling someone else's order is 403 if you can see it, otherwise 404. Public routes, `/me/*` and the Waitlist are unchanged. Cancelling an Event stays Owner-only, so Leads can't do it.
- **Scope is worked out in one place (ADR 0003).** Two SQL functions, `covered_team_ids` and `led_team_ids`, give the caller's Event Scope. The org middleware, the order routes outside `/orgs`, refunds and webhook selection all use them. Org routes that take an Event look it up through `findEventInScope`. `team_id` appears on public event objects too, as the addendum says "every event object". Team ids are random and no public route accepts them.
