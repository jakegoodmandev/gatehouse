import { describe, expect, it } from "vitest";
import { isId } from "./validation.ts";

describe("isId", () => {
  it("accepts a UUID", () => {
    expect(isId("6f1c9a5e-3b2d-4c8e-9f7a-1d2e3f4a5b6c")).toBe(true);
  });

  it.each(["", "nope", "1", "6f1c9a5e-3b2d-4c8e-9f7a-1d2e3f4a5b6c' OR 1=1"])("rejects %j", (id) => {
    expect(isId(id)).toBe(false);
  });
});
