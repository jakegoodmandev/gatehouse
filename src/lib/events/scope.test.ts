import { describe, expect, it } from "vitest";
import { resolveEventScope } from "./scope.ts";

describe("resolveEventScope before Teams", () => {
  it("lets every Member see every event", () => {
    expect(resolveEventScope("owner").covered).toBe("all");
    expect(resolveEventScope("staff").covered).toBe("all");
  });

  it("makes Owners Leads everywhere and Staff Leads nowhere", () => {
    expect(resolveEventScope("owner").led).toBe("all");
    expect(resolveEventScope("staff").led).toEqual([]);
  });
});
