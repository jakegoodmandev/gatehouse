import type { Role } from "../orgs/orgs.ts";
import { db } from "../../db/client.ts";
import { coveredEventsCondition, resolveEventScope } from "../events/scope.ts";

/**
 * How the caller relates to an Order, for the order routes outside `/orgs` (ADR 0003):
 * - `buyer`: their own order, always visible whatever teams say.
 * - `member`: a Member of the event's org whose Event Scope covers the event. They can
 *   view it, but paying or cancelling it is 403.
 * - `null`: anyone else, or no such order. Always 404.
 */
export type OrderAccess = "buyer" | "member" | null;

export async function orderAccess(userId: string, orderId: string): Promise<OrderAccess> {
  const sql = db();
  const [row] = await sql<{ user_id: string; event_id: string; role: Role | null }[]>`
    SELECT o.user_id, o.event_id, m.role
    FROM orders o
    JOIN events e ON e.id = o.event_id
    LEFT JOIN org_members m ON m.org_id = e.org_id AND m.user_id = ${userId}
    WHERE o.id = ${orderId}`;
  if (!row) return null;
  if (row.user_id === userId) return "buyer";
  if (!row.role) return null;
  const [covered] = await sql`
    SELECT 1 FROM events
    WHERE id = ${row.event_id} ${coveredEventsCondition(sql, resolveEventScope(row.role))}`;
  return covered ? "member" : null;
}
