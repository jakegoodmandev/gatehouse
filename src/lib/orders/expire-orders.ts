import { db } from "../../db/client.ts";

/**
 * The sweeper: expires every Event's overdue pending orders and releases their Holds,
 * so a Hold comes back even if nobody claims or reads that Event (ADR 0001). Each Event
 * runs `expire_overdue_orders` in its own transaction, so the sweep never holds more than
 * one Event's ticket types at once. Returns how many orders it expired.
 */
export async function sweepOverdueOrders(): Promise<number> {
  const sql = db();
  const events = await sql<{ event_id: string }[]>`
    SELECT DISTINCT event_id FROM orders WHERE status = 'pending' AND expires_at <= now()`;
  let expired = 0;
  for (const { event_id } of events) {
    const [row] = await sql<{ count: number }[]>`
      SELECT expire_overdue_orders(${event_id}) AS count`;
    expired += row?.count ?? 0;
  }
  return expired;
}
