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
    expect(() => JSON.parse(String(log.mock.calls[0]?.[0]))).not.toThrow();
    log.mockRestore();
  });
});
