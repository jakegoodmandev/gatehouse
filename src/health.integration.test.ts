import { describe, expect, it } from "vitest";
import { api } from "./test/http.ts";

describe("GET /api/health", () => {
  it("reports ok once the app is ready", async () => {
    const response = await api("/api/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
    expect(response.headers.get("content-type")).toMatch(/^application\/json/);
  });
});
