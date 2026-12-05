import { describe, expect, it } from "vitest";
import { parseId } from "./validation.ts";

describe("parseId", () => {
  it("accepts a UUID", () => {
    expect(parseId("6f1c9a5e-3b2d-4c8e-9f7a-1d2e3f4a5b6c")).toBe(
      "6f1c9a5e-3b2d-4c8e-9f7a-1d2e3f4a5b6c",
    );
  });

  it("lowercases an uppercase UUID", () => {
    expect(parseId("6F1C9A5E-3B2D-4C8E-9F7A-1D2E3F4A5B6C")).toBe(
      "6f1c9a5e-3b2d-4c8e-9f7a-1d2e3f4a5b6c",
    );
  });

  it.each(["", "nope", "1", "6f1c9a5e-3b2d-4c8e-9f7a-1d2e3f4a5b6c' OR 1=1"])("rejects %j", (id) => {
    expect(parseId(id)).toBeNull();
  });
});
