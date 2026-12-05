import { Hono } from "hono";
import { z } from "zod";
import { login } from "../lib/auth/login.ts";
import { register } from "../lib/auth/register.ts";
import { revokeToken } from "../lib/auth/tokens.ts";
import { readJson } from "../lib/http/body.ts";
import { ApiError } from "../lib/http/errors.ts";
import { type AuthEnv, requireAuth } from "../lib/http/require-auth.ts";
import { emailSchema, nameSchema, passwordSchema } from "../lib/validation.ts";

export const authRoutes = new Hono<AuthEnv>();

const registerBody = z.object({ email: emailSchema, password: passwordSchema, name: nameSchema });

authRoutes.post("/auth/register", async (c) => {
  const body = await readJson(c.req.raw, registerBody);
  const result = await register(body);
  if (!result.ok) throw new ApiError(result.code, "An account with this email already exists.");
  return c.json({ user: result.user, token: result.token }, 201);
});

// Login checks only that both fields are strings: a malformed email simply fails to log in.
const loginBody = z.object({ email: z.string().max(1024), password: z.string() });

authRoutes.post("/auth/login", async (c) => {
  const body = await readJson(c.req.raw, loginBody);
  const result = await login(body.email, body.password);
  if (!result.ok) {
    throw result.code === "rate_limited"
      ? new ApiError("rate_limited", "Too many failed logins. Try again later.")
      : new ApiError("unauthenticated", "Invalid email or password.");
  }
  return c.json({ user: result.user, token: result.token }, 200);
});

authRoutes.post("/auth/logout", requireAuth, async (c) => {
  await revokeToken(c.var.token);
  return c.body(null, 204);
});

authRoutes.get("/me", requireAuth, (c) => c.json({ user: c.var.user }));
