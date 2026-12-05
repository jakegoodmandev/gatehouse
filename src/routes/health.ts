import { Hono } from "hono";

export const healthRoutes = new Hono();

// The server only starts listening after the schema is applied, so reaching this means ready.
healthRoutes.get("/health", (c) => c.json({ status: "ok" }));
