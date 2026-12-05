import { Hono } from "hono";
import type { MemberEnv } from "../lib/http/require-member.ts";
import { listOrgOrders } from "../lib/orders/order-views.ts";
import { parsePageQuery } from "../lib/pagination.ts";

/**
 * Org-side order routes, under `/orgs/:orgId/orders`. Owners and Staff see the orders of
 * the events their Event Scope covers. Auth and the Member check are mounted in src/app.ts.
 */
export const orgOrderRoutes = new Hono<MemberEnv>();

orgOrderRoutes.get("/orgs/:orgId/orders", async (c) => {
  const cursorScope = `org-orders:${c.var.orgId}`;
  const page = parsePageQuery(c.req.query(), cursorScope);
  return c.json(await listOrgOrders(c.var.eventScope, c.var.orgId, page, cursorScope));
});
