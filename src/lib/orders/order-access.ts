import { db } from "../../db/client.ts";
import { coversTeam, resolveEventScope } from "../events/scope.ts";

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
  const [row] = await sql<
    { user_id: string; org_id: string; team_id: string | null; is_member: boolean }[]
  >`
    SELECT o.user_id, e.org_id, e.team_id,
      EXISTS (SELECT 1 FROM org_members m
        WHERE m.org_id = e.org_id AND m.user_id = ${userId}) AS is_member
    FROM orders o
    JOIN events e ON e.id = o.event_id
    WHERE o.id = ${orderId}`;
  if (!row) return null;
  if (row.user_id === userId) return "buyer";
  if (!row.is_member) return null;
  // Scope is resolved from the order's org, the only org these routes know.
  const scope = await resolveEventScope(row.org_id, userId);
  return coversTeam(scope, row.team_id) ? "member" : null;
}
