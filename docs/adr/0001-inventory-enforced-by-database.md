# Inventory is enforced by the database

Overselling is the most expensive bug in scoring, and the tests hit order creation concurrently. Each **Ticket Type** therefore keeps `sold` and `held` counters, and claiming units is a single conditional statement, `UPDATE … SET held = held + n WHERE sold + held + n <= quantity`, run for every **Order Item** in one transaction. If any item updates zero rows, the transaction rolls back and the response is `sold_out`. Every **Release**, payment and **Refund** changes the counters in the same transaction as the status change that causes it, so the counters can't drift from the rows.

## Considered Options

- **Lock the ticket type row with `SELECT … FOR UPDATE`, count tickets and held units, then insert.** Correct, but it scans on every order and makes concurrent buyers wait on the lock longer.
- **SERIALIZABLE transactions with retries.** Correct, but under 50 concurrent buyers the retry storms threaten the p95 latency target.

## Consequences

Holds that expire must give back their `held` units in a transaction. A sweeper does this, and request paths also expire overdue orders on demand, so an order past `expires_at` never blocks inventory.

A **Release** and the **Promotion** it triggers happen in the same transaction: the released unit moves straight from the old Order to the promoted one and never sits as available stock, so a concurrent buyer can't take it. Multi-item orders update their Ticket Types in ascending id order, so two concurrent orders can't deadlock.
