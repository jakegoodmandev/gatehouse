import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import type { AuthEnv } from "./require-auth.ts";
import { type EventScope, resolveEventScope } from "../events/scope.ts";
import { findRole, type Role } from "../orgs/orgs.ts";
import { parseId } from "../validation.ts";
import { ApiError } from "./errors.ts";

export type MemberEnv = AuthEnv & {
  Variables: { orgId: string; role: Role; eventScope: EventScope };
};

/**
 * The shared tenant access check for every route under `/api/orgs/:orgId`, mounted once in
 * `src/app.ts` after `requireAuth`. A missing org and a non-Member get the same 404, so nobody learns that
 * another tenant's org exists. Handlers read `c.var.orgId`, `c.var.role` and `c.var.eventScope`.
 */
export const requireMember = createMiddleware<MemberEnv>(async (c, next) => {
  const orgId = parseId(c.req.param("orgId"));
  const role = orgId ? await findRole(orgId, c.var.user.id) : null;
  if (!orgId || !role) throw new ApiError("not_found", "Organization not found.");
  c.set("orgId", orgId);
  c.set("role", role);
  // Resolved once per request (ADR 0003); event lookups and lists apply it.
  c.set("eventScope", await resolveEventScope(orgId, c.var.user.id));
  await next();
});

/**
 * 403 `forbidden` unless the caller is an Owner. Call it inside the handler after any 404
 * for path resources and before reading the body, to keep 404 → 403 → 400.
 */
export function assertOwner(c: Context<MemberEnv>): void {
  if (c.var.role !== "owner") {
    throw new ApiError("forbidden", "Only owners can do this.");
  }
}
