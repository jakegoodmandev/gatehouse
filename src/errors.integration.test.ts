import { describe, expect, it } from "vitest";
import { api } from "./test/http.ts";

describe("error responses", () => {
  it("gives 404 not_found in the spec's error body for an unknown route", async () => {
    const response = await api("/api/no-such-route");
    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: "not_found", message: expect.any(String) },
    });
  });

  it("gives 404 not_found outside /api too", async () => {
    const response = await api("/", { method: "POST", body: "{not json" });
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ error: { code: "not_found" } });
  });
});
