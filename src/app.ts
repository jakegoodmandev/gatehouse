import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { ApiError, errorBody } from "./lib/http/errors.ts";
import { requireAuth } from "./lib/http/require-auth.ts";
import { requireMember } from "./lib/http/require-member.ts";
import { authRoutes } from "./routes/auth.ts";
import { orgEventRoutes } from "./routes/events.ts";
import { healthRoutes } from "./routes/health.ts";
import { orgRoutes } from "./routes/orgs.ts";

type DriverError = Error & { code?: unknown };

/** Postgres data exceptions (SQLSTATE class 22: bad uuid text, out of range, too long). */
function isPostgresDataException(error: DriverError): boolean {
  return (
    error.name === "PostgresError" && typeof error.code === "string" && error.code.startsWith("22")
  );
}

/** Builds the HTTP app. Every non-2xx response uses the spec's error body. */
export function createApp(): Hono {
  const app = new Hono();

  app.route("/api", healthRoutes);
  app.route("/api", authRoutes);
  // Everything under /api/orgs needs a token, and everything inside one org needs
  // membership (404 otherwise), whichever route file defines it. In Hono `/x/*` also
  // matches `/x`, so these cover the bare paths too.
  app.use("/api/orgs/*", requireAuth);
  app.use("/api/orgs/:orgId/*", requireMember);
  app.route("/api", orgRoutes);
  app.route("/api", orgEventRoutes);

  app.notFound((c) => c.json(errorBody("not_found", "Route not found."), 404));

  app.onError((error: DriverError, c) => {
    if (error instanceof ApiError) {
      return c.json(errorBody(error.code, error.message), error.status);
    }
    // Client errors raised by Hono itself (body limits, body parsing).
    if (error instanceof HTTPException && error.status === 413) {
      return c.json(errorBody("payload_too_large", "Request is too large."), 413);
    }
    if (error instanceof HTTPException && error.status >= 400 && error.status < 500) {
      return c.json(errorBody("validation_error", "Invalid request."), 400);
    }
    // Malformed input that reached SQL is still the client's fault, never a 500.
    if (isPostgresDataException(error)) {
      return c.json(errorBody("validation_error", "Invalid input."), 400);
    }
    // Log only the error's kind: free-form messages can carry user data or secrets.
    console.error(
      JSON.stringify({
        level: "error",
        msg: "unhandled_error",
        method: c.req.method,
        path: c.req.routePath,
        error: error instanceof Error ? error.name : typeof error,
        code: typeof error.code === "string" ? error.code : undefined,
      }),
    );
    return c.json(errorBody("internal_error", "Something went wrong."), 500);
  });

  return app;
}
