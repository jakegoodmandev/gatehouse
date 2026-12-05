import { createMiddleware } from "hono/factory";
import type { User } from "../auth/users.ts";
import { authenticate } from "../auth/tokens.ts";
import { ApiError } from "./errors.ts";

export type AuthEnv = { Variables: { user: User; token: string; receivedAt: Date } };

// The scheme is case-insensitive (RFC 9110); the token is base64url.
const BEARER = /^bearer ([A-Za-z0-9_-]{1,256})$/i;

/**
 * Rejects the request with 401 unless it carries a live bearer token. Mount it before
 * any other check so 401 always comes first; handlers read `c.var.user`. `c.var.receivedAt`
 * is taken before any database read, for checks that must know what was concurrent.
 */
export const requireAuth = createMiddleware<AuthEnv>(async (c, next) => {
  c.set("receivedAt", new Date());
  const match = BEARER.exec(c.req.header("authorization")?.trim() ?? "");
  const token = match?.[1];
  const user = token ? await authenticate(token) : null;
  if (!token || !user) throw new ApiError("unauthenticated", "Missing, invalid or expired token.");
  c.set("user", user);
  c.set("token", token);
  await next();
});
