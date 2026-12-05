# Webhooks go through a queue table

The spec requires exactly one **Delivery** per occurrence and subscribed **Webhook**, "even under concurrency and across a restart", and delivery must never slow down or fail the request that caused it. So the Delivery row is inserted **in the same transaction** as the action that causes it (payment, refund, check-in, promotion, cancellation). A background worker claims due Deliveries with `FOR UPDATE SKIP LOCKED`, signs and sends them, records each **Delivery Attempt**, and schedules the next attempt with exponential backoff.

## Considered Options

- **Send the HTTP request after commit, from the request handler.** A crash between commit and send loses the Delivery, and a retried request can send it twice.
- **An external queue (Redis, SQS).** It adds a service and a second commit that can't be made atomic with Postgres.
