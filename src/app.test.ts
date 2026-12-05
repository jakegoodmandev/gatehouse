import type { ContentfulStatusCode } from "hono/utils/http-status";
import { HTTPException } from "hono/http-exception";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createApp } from "./app.ts";
import { readJson } from "./lib/http/body.ts";

// Routes that exist only in this test, to drive the app's shared error handling.
function appWithProbeRoutes() {
  const app = createApp();
  app.post("/probe/json", async (c) => {
    const body = await readJson(c.req.raw, z.object({ name: z.string() }));
    return c.json(body);
  });
  app.get("/probe/crash", () => {
    throw new Error("connect ECONNREFUSED 10.0.0.5:5432 password=hunter2");
  });
  app.get("/probe/hono/:status", (c) => {
    const statuses: ContentfulStatusCode[] = [400, 401, 403, 404, 405, 413, 422, 429];
    const status = statuses.find((candidate) => String(candidate) === c.req.param("status"));
    throw new HTTPException(status);
  });
  app.get("/probe/bad-uuid", () => {
    // What the postgres driver throws for `'nope'::uuid`.
    throw Object.assign(new Error('invalid input syntax for type uuid: "nope"'), {
      name: "PostgresError",
      code: "22P02",
    });
  });
  return app;
}

const post = (body: string) =>
  appWithProbeRoutes().request("/probe/json", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });

describe("JSON bodies", () => {
  it.each(["{not json", "", "[1,", '{"name": 5}', "null", '"text"'])(
    "rejects %j with 400 validation_error",
    async (body) => {
      const response = await post(body);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: { code: "validation_error", message: expect.any(String) },
      });
    },
  );

  it("rejects a body over 1 MB with 413 payload_too_large", async () => {
    const response = await post(JSON.stringify({ name: "x".repeat(1_048_577) }));
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ error: { code: "payload_too_large" } });
  });

  it("accepts a valid body", async () => {
    const response = await post('{"name":"Ada"}');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ name: "Ada" });
  });
});

describe("unexpected errors", () => {
  it("give 500 with no internals, and log one JSON line", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await appWithProbeRoutes().request("/probe/crash");
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(JSON.parse(text)).toEqual({
      error: { code: "internal_error", message: expect.any(String) },
    });
    expect(text).not.toMatch(/ECONNREFUSED|hunter2|10\.0\.0\.5/);
    expect(log).toHaveBeenCalledOnce();
    const line = String(log.mock.calls[0]?.[0]);
    expect(() => JSON.parse(line)).not.toThrow();
    expect(line).not.toMatch(/hunter2/);
    log.mockRestore();
  });
});

describe("client errors raised outside our code", () => {
  it.each([
    [400, 400, "validation_error"],
    [401, 401, "unauthenticated"],
    [403, 403, "forbidden"],
    [404, 404, "not_found"],
    [413, 413, "payload_too_large"],
    [429, 429, "rate_limited"],
    [405, 400, "validation_error"],
    [422, 400, "validation_error"],
  ])("map Hono's HTTPException %i to %i %s", async (thrown, status, code) => {
    const response = await appWithProbeRoutes().request(`/probe/hono/${thrown}`);
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: { code, message: expect.any(String) } });
  });

  it("map Postgres data exceptions to 400 validation_error, and log their SQLSTATE", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await appWithProbeRoutes().request("/probe/bad-uuid");
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "validation_error" } });
    expect(log).toHaveBeenCalledOnce();
    const line = String(log.mock.calls[0]?.[0]);
    expect(JSON.parse(line)).toMatchObject({ code: "22P02" });
    expect(line).not.toMatch(/nope/);
    log.mockRestore();
  });
});
