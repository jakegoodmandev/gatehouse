# Decisions

Judgment calls where the spec is silent. Vocabulary follows `GLOSSARY.md`.

## Stack

- Architecture decisions with real trade-offs are recorded as ADRs in `docs/adr/`.
- **HTTP on Hono, running on Bun.** It keeps handlers as plain `Request` → `Response` functions. Auth, the org-access check, body limits and error mapping each live in one middleware, which keeps the 401 → 404 → 403 → 400 → 409 order in one place. We considered plain `Bun.serve` routes; it's the same speed but needs more hand-written wiring.

## Inventory and orders

- **Prices are locked in when the order is created.** Each Order Item stores `unit_price_cents` at creation, and payment charges exactly the `total_cents` returned then, even if the Ticket Type's price changed during the Hold. Each Ticket copies its item's price, and refunds add up those Ticket prices.
- **A Hold is the pending order itself.** Held units are the quantities on `pending` orders whose `expires_at` hasn't passed. Each Ticket Type also keeps a `held` counter, changed in the same transaction as every order status change, so a claim is one conditional update (ADR 0001). `remaining = quantity − sold − held`.
- **State changes are explicit.** Order and Ticket statuses change only through named transitions listed in one place per entity. Each transition is a conditional update (`WHERE status = <from>`), so an illegal or racing transition fails with `invalid_order_state` (or the matching ticket code) and never overwrites.
- **Event cancellation refunds one order at a time.** Each affected paid order gets one `refund` ledger entry and one `order.refunded` webhook, covering that order's tickets that weren't already void.
- **A waitlisted buyer can still hold their own orders.** If the first person in line already has a pending order for that ticket type, they are promoted anyway and get a second order. Their place in line is what counts. With no frontend there's nowhere to show an "already on the waitlist" warning, so it's left out of scope.
- **Refunding $0 tickets is allowed.** It voids the tickets, releases the units, and writes a `refund` ledger entry of 0, because each refund writes one entry.
- **Refunds need `Idempotency-Key`** under the same rules as orders: 1 to 255 printable ASCII characters, scoped per user, and a different body with the same key gives 409 `idempotency_conflict`.
- **No Promotion once sales have closed.** A unit released after `sales_end` or the event start goes back to stock, and the waitlist is left as it is. A promoted buyer couldn't pay outside the sales window.

## Tickets

- **Complimentary Tickets** (from CSV import) count as sold and appear in the attendee list, the export and the holder's `/me/tickets`. They can't be refunded. Event cancellation makes them void with no ledger entry.
- **Holder name** is stored on the ticket: the buyer's name at purchase time, or the name from the CSV row.
- **Ticket codes** go only to the buyer (order responses) and the holder (`/me/tickets`). They're never shown in the attendee list, the CSV export, webhooks, or to org staff viewing someone else's order.

## Auth

- **Opaque bearer tokens**: 256 random bits, stored as a SHA-256 hash with an expiry. No JWTs, because logout has to revoke a token, which needs a database lookup anyway.

## Events

- **Local times are the source of truth.** Changing only `timezone` re-reads the stored local times in the new zone, recomputes UTC and checks DST again, so it can return `invalid_local_time`.

## Webhooks

- The `/deliveries` endpoint lists **Delivery Attempts**, as the spec describes, with the Delivery `id` on each attempt.
