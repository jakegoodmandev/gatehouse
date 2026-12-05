import { config } from "../../config.ts";
import { db } from "../../db/client.ts";
import { sendAttempt } from "./send.ts";

/** A Delivery has at most this many Delivery Attempts. */
export const MAX_ATTEMPTS = 5;

/** How long a claimed Delivery stays claimed: longer than one attempt plus recording it. */
const LEASE_SECONDS = 30;
/** Most Deliveries in flight at once, so one slow receiver can't hold up the rest. */
const MAX_IN_FLIGHT = 32;
/** Polling interval; `pg_notify` from `enqueue_webhook_deliveries` wakes it sooner. */
const POLL_MS = 250;

type ClaimedDelivery = { id: string; attempts: number; body: string; url: string; secret: string };

/**
 * The background sender of the Delivery queue (ADR 0002). It claims due Deliveries with
 * `FOR UPDATE SKIP LOCKED` and a lease, sends each outside any transaction, then records
 * the Delivery Attempt and the next due time in one statement:
 *
 * - 2xx: the Delivery succeeded.
 * - Anything else (non-2xx, a redirect, no response within 5s, a blocked host): failed;
 *   the next attempt is due `WEBHOOK_RETRY_BASE_SECONDS × 2^(n − 1)` after attempt n, and
 *   after attempt 5 the Delivery has failed for good.
 *
 * A crash between sending and recording leaves the lease to expire, and the same attempt
 * is sent again with the same body and `id`. At boot the leases of the previous process
 * are cleared, since only one app process runs (docker-compose.yml).
 */
export function startDeliveryWorker(): { stop: () => Promise<void> } {
  const sql = db();
  const inFlight = new Set<Promise<void>>();
  let stopped = false;
  let ticking = false;
  let again = false;

  async function claim(limit: number): Promise<ClaimedDelivery[]> {
    return sql<ClaimedDelivery[]>`
      UPDATE webhook_deliveries d
      SET leased_until = now() + make_interval(secs => ${LEASE_SECONDS})
      FROM webhooks w
      WHERE w.id = d.webhook_id AND d.id IN (
        SELECT id FROM webhook_deliveries
        WHERE status = 'pending' AND next_attempt_at <= now()
          AND (leased_until IS NULL OR leased_until <= now())
        ORDER BY next_attempt_at
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED)
      RETURNING d.id, d.attempts, d.body, w.url, w.secret`;
  }

  async function deliver(delivery: ClaimedDelivery): Promise<void> {
    const startedAt = new Date();
    const status = await sendAttempt(delivery.url, delivery.secret, delivery.body);
    const succeeded = status !== null && status >= 200 && status < 300;
    const base = config().WEBHOOK_RETRY_BASE_SECONDS;
    // Guarded on the attempt count it was claimed at: recording happens once per attempt.
    await sql`
      WITH recorded AS (
        UPDATE webhook_deliveries SET
          attempts = attempts + 1,
          status = CASE WHEN ${succeeded} THEN 'succeeded'
            WHEN attempts + 1 >= ${MAX_ATTEMPTS} THEN 'failed' ELSE 'pending' END,
          next_attempt_at = now() + make_interval(secs => ${base} * power(2, attempts)),
          leased_until = NULL
        WHERE id = ${delivery.id} AND status = 'pending' AND attempts = ${delivery.attempts}
        RETURNING id, webhook_id, attempts
      )
      INSERT INTO webhook_delivery_attempts (delivery_id, webhook_id, attempt, status_code, created_at)
      SELECT id, webhook_id, attempts, ${status}, ${startedAt} FROM recorded`;
  }

  function track(delivery: ClaimedDelivery): void {
    const task = deliver(delivery)
      .catch((error: unknown) => logFailure("webhook_record_failed", error))
      .finally(() => {
        inFlight.delete(task);
        void tick();
      });
    inFlight.add(task);
  }

  async function tick(): Promise<void> {
    if (stopped) return;
    if (ticking) {
      again = true;
      return;
    }
    ticking = true;
    try {
      for (;;) {
        again = false;
        const room = MAX_IN_FLIGHT - inFlight.size;
        if (room <= 0) break;
        const claimed = await claim(room);
        for (const delivery of claimed) track(delivery);
        // A full claim may have left more due rows; a wake-up meanwhile sets `again` too.
        if (claimed.length < room && !again) break;
        if (stopped) break;
      }
    } catch (error) {
      logFailure("webhook_claim_failed", error);
    } finally {
      ticking = false;
    }
  }

  let timer: ReturnType<typeof setInterval> | undefined;
  // Polling starts only once the old leases are cleared, so no claim made now is undone.
  const ready = (async () => {
    await sql`UPDATE webhook_deliveries SET leased_until = NULL
      WHERE status = 'pending' AND leased_until IS NOT NULL`;
    const listener = await sql.listen("webhook_deliveries", () => void tick());
    if (!stopped) timer = setInterval(() => void tick(), POLL_MS);
    void tick();
    return listener;
  })().catch((error: unknown) => {
    logFailure("webhook_worker_start_failed", error);
    return null;
  });

  return {
    async stop() {
      stopped = true;
      clearInterval(timer);
      await (await ready)?.unlisten();
      await Promise.allSettled(inFlight);
    },
  };
}

function logFailure(msg: string, error: unknown): void {
  const name = error instanceof Error ? error.name : typeof error;
  console.error(JSON.stringify({ level: "error", msg, error: name }));
}
