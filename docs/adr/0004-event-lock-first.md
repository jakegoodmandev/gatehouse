# Writes to an event's orders lock the event row first

**Event** cancellation has to void every **Ticket**, refund every paid **Order** and cancel every pending one, in one transaction, while payments, refunds, order cancels and **Promotions** may run against the same rows. Payment and refunds originally locked the order row first and the ticket types after it, and the expiry sweep locks ticket types first and orders after them (`SKIP LOCKED`). No single order of order and ticket type locks fits both, so a cancellation that took orders before ticket types could deadlock with the sweep, and one that took ticket types first could deadlock with a payment (it holds the order and waits on the ticket type the cancellation holds).

So every transaction that changes an event's orders or tickets takes the event row first, in a statement of its own: order creation, payment, order cancel, refunds, **Waitlist** joins and ticket type writes take it `FOR SHARE`, and cancellation takes it `FOR NO KEY UPDATE`. Cancellation then locks ticket types in id order, then orders, then tickets, all read after the ticket types are held. The sweep and Waitlist leaves don't take the event lock; they start with ticket types, so the cancellation's order matches theirs.

## Considered Options

- **Lock pending orders, then collect paid ones** (cancellation without the event lock). A refund's Promotion can commit a new pending order after the cancellation has read its orders; paying that order then deadlocks with the cancellation. The tests reproduce this as a `40P01`.
- **`FOR UPDATE` on the event.** It conflicts with the `KEY SHARE` lock that foreign key checks take when a Promotion inserts an order, and the sweep holds ticket types while it promotes, so that would deadlock too. `NO KEY UPDATE` doesn't conflict with `KEY SHARE`.

## Consequences

- Payments, refunds and order cancels of one event no longer run in parallel with its cancellation: they finish first, or wait and then see the event cancelled (409). They still run in parallel with each other, since share locks don't conflict.
- The event lock must be its own statement before the order lock. One `SELECT … FOR SHARE OF e, UPDATE OF o` locks rows in whatever order the plan reads them.
- Check-in is a single conditional update of the ticket (`valid → checked_in`) and takes no event lock. The cancellation locks tickets last, so it simply waits for the check-in or voids the checked-in ticket afterwards.
- Complimentary import holds the event `FOR SHARE`, then locks ticket types in id order (through `expire_overdue_orders`), before inserting. Comps have no order, so only those locks stop a cancellation from missing one or `sold` from drifting.
