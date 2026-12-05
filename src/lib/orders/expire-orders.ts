import { db } from "../../db/client.ts";

/**
 * The sweeper: expires every Event's overdue pending orders and releases their Holds,
 * so a Hold comes back even if nobody claims or reads that Event (ADR 0001). Each Event
 * runs `expire_overdue_orders` in its own transaction, so the sweep never holds more than
 * one Event's ticket types at once, and an Event that fails is logged and skipped so the
 * rest still expire. Returns how many orders it expired.
 */
export async function sweepOverdueOrders(): Promise<number> {
  const sql = db();
  const events = await sql<{ event_id: string }[]>`
    SELECT DISTINCT event_id FROM orders WHERE status = 'pending' AND expires_at <= now()`;
  let expired = 0;
  for (const { event_id } of events) {
    try {
      const [row] = await sql<{ count: number }[]>`
        SELECT expire_overdue_orders(${event_id}) AS count`;
      expired += row?.count ?? 0;
    } catch (error: unknown) {
      console.error(
        JSON.stringify({
          level: "error",
          msg: "order_sweep_failed",
          event_id,
          ...errorFields(error),
        }),
      );
    }
  }
  return expired;
}

/**
 * What a sweep failure log says: the error's class and Postgres code, if any. Never the
 * message, which can carry data values.
 */
export function errorFields(error: unknown): { error: string; code?: string } {
  if (!(error instanceof Error)) return { error: typeof error };
  const code = "code" in error && typeof error.code === "string" ? error.code : undefined;
  return { error: error.name, ...(code ? { code } : {}) };
}
