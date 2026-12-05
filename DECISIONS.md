# Decisions

Judgment calls where the spec is silent. Vocabulary follows `GLOSSARY.md`.

## Stack

- Architecture decisions with real trade-offs are recorded as ADRs in `docs/adr/`.
- **HTTP on Hono, running on Bun.** It keeps handlers as plain `Request` → `Response` functions. Auth, the org-access check, body limits and error mapping each live in one middleware, which keeps the 401 → 404 → 403 → 400 → 409 order in one place. We considered plain `Bun.serve` routes; it's the same speed but needs more hand-written wiring.

## Inventory and orders

- **Prices are locked in when the order is created.** Each Order Item stores `unit_price_cents` at creation, and payment charges exactly the `total_cents` returned then, even if the Ticket Type's price changed during the Hold. Each Ticket copies its item's price, and refunds add up those Ticket prices.
- **Holds are counted, and overdue orders expire before anything reads them.** The source of truth is the `pending` orders that haven't passed `expires_at`. Each Ticket Type keeps a `held` counter, changed in the same transaction as every order status change, so a claim is one conditional update (ADR 0001). Anything that reads or depends on `remaining` (ticket type responses, order creation, joining the waitlist) first expires overdue orders for that ticket type. `remaining = quantity − sold − held`.
- **State changes are explicit.** Order and Ticket statuses change only through named transitions listed in one place per entity. Each transition is a conditional update (`WHERE status = <from>`), so an illegal or racing transition fails with `invalid_order_state` (or the matching ticket code) and never overwrites. Paying and cancelling also require `expires_at > now()`, so an overdue order that still shows `pending` gets 409.
- **Event cancellation refunds one order at a time.** Each `paid` or `partially_refunded` order gets one `refund` ledger entry and one `order.refunded` webhook, covering all of its tickets that aren't already void, checked-in ones included. The order ends `refunded`. Free paid orders get a 0-cent entry and the webhook as well, the same as a manual $0 refund.
- **Promotion ignores the sales window.** Every Release promotes the next person in line while the event is published and hasn't started, even after `sales_end`. `sales_closed` applies only to creating orders, and paying a promoted order needs only `pending` and not expired. After the event starts, released units go back to stock, which is closed by then.
- **Raising `quantity` is a Release.** New units promote people from the waitlist before they go on public sale.
- **Idempotency keys are scoped per user and per endpoint**, so order creation and refunds are separate keyspaces. The target (event or order) counts as part of the body, so reusing a key on a different target gives 409 `idempotency_conflict`. A replay returns the stored original status and body, even if the order has changed since.
- **Free orders fire `order.paid`**, including free orders created by Promotion.
- **Promotion ignores the buyer's other orders.** If the first person in line already has a pending order for that ticket type, they are still promoted and get a second order. Their place in line is what counts.
- **Refunding $0 tickets is allowed.** It voids the tickets, releases the units, and writes a `refund` ledger entry of 0, because each refund writes one entry.

## Tickets

- **Complimentary Tickets** (from CSV import) count as sold and appear in the attendee list, the export and the holder's `/me/tickets`. They can't be refunded. Event cancellation makes them void with no ledger entry.
- **Ticket codes** appear in every ticket object returned to an authorized caller: the buyer, the holder, and the event org's owners and staff (orders, attendee list, `/me/tickets`, check-in). They are never sent in webhooks, never logged, and not in the CSV export, whose columns the spec fixes.
- **Holder name** is stored on the ticket: the buyer's name at purchase time, or the name from the CSV row.

## Auth

- **Emails are stored lowercase everywhere**: users, ticket holders, CSV imports and member lookups.

- **Opaque bearer tokens**: 256 random bits, stored as a SHA-256 hash with an expiry. No JWTs, because logout has to revoke a token, which needs a database lookup anyway.

## Events

- **Local times are the source of truth.** Changing only `timezone` re-reads the stored local times in the new zone, recomputes UTC and checks DST again, so it can return `invalid_local_time`.

## Webhooks

- **A URL blocked at delivery time is a failed attempt.** It's recorded with `status_code: null` and follows the normal backoff, up to 5 attempts.
- Each attempt in the `/deliveries` list also carries its Delivery's `id` and `type`, so a failed attempt can be matched to the occurrence that caused it.
