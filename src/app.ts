import { Hono } from "hono";
import { ApiError, errorBody } from "./lib/http/errors.ts";
import { healthRoutes } from "./routes/health.ts";

/** Builds the HTTP app. Every non-2xx response uses the spec's error body. */
export function createApp(): Hono {
  const app = new Hono();

  app.route("/api", healthRoutes);

  app.notFound((c) => c.json(errorBody("not_found", "Route not found."), 404));

  app.onError((error, c) => {
    if (error instanceof ApiError) {
      return c.json(errorBody(error.code, error.message), error.status);
    }
    console.error(
      JSON.stringify({
        level: "error",
        msg: "unhandled_error",
        method: c.req.method,
        path: c.req.path,
        error: error instanceof Error ? error.name : "unknown",
        detail: error instanceof Error ? error.message : String(error),
      }),
    );
    return c.json(errorBody("internal_error", "Something went wrong."), 500);
  });

  return app;
}
