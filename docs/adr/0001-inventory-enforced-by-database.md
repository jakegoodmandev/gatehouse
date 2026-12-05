# Inventory is enforced by the database

Overselling is the most expensive bug in scoring, and the tests hit order creation concurrently. Each **Ticket Type** therefore keeps two counters, `sold` (**Tickets** that aren't **Void**, **Complimentary Tickets** included) and `held` (units in **Holds**), and these counters are what enforce inventory. Claiming units is one conditional statement per **Order Item**, `UPDATE … SET held = held + n WHERE sold + held + n <= quantity`. All items are claimed in one transaction, and if any claim updates zero rows, the transaction rolls back with `sold_out`.

The counters change only in the same transaction as the status change that justifies them:

| Change | `held` | `sold` |
| --- | --- | --- |
| Order created (or Promotion) | + n | |
| Order paid | − n | + n |
| Order cancelled or expired (Release) | − n | |
| Ticket refunded or voided by event cancellation | | − 1 |
| Complimentary import | | + n |

A free order goes straight to `sold`. Quantity edits check `quantity >= sold + held` (`quantity_below_sold`).

**Expiry before claims.** The `held` counter doesn't drop by itself when `expires_at` passes. Order creation, joining the waitlist and ticket type reads therefore first expire that event's overdue pending orders, in the same transaction and before claiming, through the plpgsql `expire_overdue_orders(event_id)`. It locks all of the event's ticket types in ascending id order before touching anything, because an overdue order can hold types the caller isn't claiming, and it takes orders with `SKIP LOCKED` so it never waits on a payment or cancellation in progress. A background sweeper does the same for ticket types nobody is reading. So the counter equals the glossary's Hold whenever it's used for a decision.

## Considered Options

- **No counters: lock the ticket type row with `SELECT … FOR UPDATE`, then count tickets and unexpired pending items.** Correct, and expiry would be automatic, but every claim runs aggregate queries while holding the lock. The conditional `UPDATE` also locks the row, but only for one statement.
- **SERIALIZABLE transactions with retries.** Correct, but under 50 concurrent buyers the retry storms threaten the p95 latency target.

## Consequences

- A **Release** and the **Promotion** it triggers happen in one transaction. The unit goes from the old **Order**'s Hold straight to the promoted Order's Hold and is never available to a concurrent buyer.
- Every path that changes several Ticket Types locks them in ascending id order (order creation locks all of the event's types up front), so concurrent orders, expiry and the sweeper can't deadlock.
