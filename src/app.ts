import type { Context } from "hono";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import type { ErrorCode } from "./lib/http/errors.ts";
import { ApiError, ERROR_STATUS, errorBody } from "./lib/http/errors.ts";
import { requireAuth } from "./lib/http/require-auth.ts";
import { requireMember } from "./lib/http/require-member.ts";
import { attendeeRoutes } from "./routes/attendees.ts";
import { authRoutes } from "./routes/auth.ts";
import { orgCoverRoutes, publicCoverRoutes } from "./routes/covers.ts";
import { orgEventRoutes } from "./routes/events.ts";
import { healthRoutes } from "./routes/health.ts";
import { orderRoutes } from "./routes/orders.ts";
import { orgOrderRoutes } from "./routes/org-orders.ts";
import { orgRoutes } from "./routes/orgs.ts";
import { publicEventRoutes } from "./routes/public-events.ts";
import { refundRoutes } from "./routes/refunds.ts";
import { teamRoutes } from "./routes/teams.ts";
import { ticketTypeRoutes } from "./routes/ticket-types.ts";
import { waitlistRoutes } from "./routes/waitlist.ts";
import { webhookRoutes } from "./routes/webhooks.ts";

type DriverError = Error & { code?: unknown };

/** Postgres data exceptions (SQLSTATE class 22: bad uuid text, out of range, too long). */
function isPostgresDataException(error: DriverError): boolean {
  return (
    error.name === "PostgresError" && typeof error.code === "string" && error.code.startsWith("22")
  );
}

/** The spec's code for a client error Hono raises itself. Any other 4xx becomes 400. */
function codeForHonoStatus(status: number): ErrorCode {
  switch (status) {
    case 401:
      return "unauthenticated";
    case 403:
      return "forbidden";
    case 404:
      return "not_found";
    case 413:
      return "payload_too_large";
    case 429:
      return "rate_limited";
    default:
      return "validation_error";
  }
}

function logError(c: Context, msg: string, error: DriverError): void {
  // Log only the error's kind: free-form messages can carry user data or secrets.
  console.error(
    JSON.stringify({
      level: "error",
      msg,
      method: c.req.method,
      path: c.req.routePath,
      error: error instanceof Error ? error.name : typeof error,
      code: typeof error.code === "string" ? error.code : undefined,
    }),
  );
}

/** Builds the HTTP app. Every non-2xx response uses the spec's error body. */
export function createApp(): Hono {
  const app = new Hono();

  // nosniff matters most for uploaded covers; cross-origin reads stay allowed for embedding.
  app.use("*", secureHeaders({ crossOriginResourcePolicy: false }));
  app.route("/api", healthRoutes);
  app.route("/api", authRoutes);
  // Everything under /api/orgs needs a token, and everything inside one org needs
  // membership (404 otherwise), whichever route file defines it. In Hono `/x/*` also
  // matches `/x`, so these cover the bare paths too.
  app.use("/api/orgs/*", requireAuth);
  app.use("/api/orgs/:orgId/*", requireMember);
  app.route("/api", orgRoutes);
  app.route("/api", orgEventRoutes);
  app.route("/api", ticketTypeRoutes);
  app.route("/api", orgCoverRoutes);
  app.route("/api", orgOrderRoutes);
  app.route("/api", attendeeRoutes);
  app.route("/api", refundRoutes);
  app.route("/api", publicEventRoutes);
  app.route("/api", publicCoverRoutes);
  app.route("/api", orderRoutes);
  app.route("/api", waitlistRoutes);
  app.route("/api", webhookRoutes);
  app.route("/api", teamRoutes);

  app.notFound((c) => c.json(errorBody("not_found", "Route not found."), 404));

  app.onError((error: DriverError, c) => {
    if (error instanceof ApiError) {
      return c.json(errorBody(error.code, error.message), error.status);
    }
    // Client errors raised by Hono itself (body limits, body parsing, auth middleware).
    if (error instanceof HTTPException && error.status >= 400 && error.status < 500) {
      const code = codeForHonoStatus(error.status);
      return c.json(errorBody(code, "Request was rejected."), ERROR_STATUS[code]);
    }
    // Malformed input that reached SQL is a 400, but logged: it can also be a server bug.
    if (isPostgresDataException(error)) {
      logError(c, "postgres_data_exception", error);
      return c.json(errorBody("validation_error", "Invalid input."), 400);
    }
    logError(c, "unhandled_error", error);
    return c.json(errorBody("internal_error", "Something went wrong."), 500);
  });

  return app;
}
