import { describe, expect, it } from "vitest";
import { parseId, utcTimestampSchema } from "./validation.ts";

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

describe("utcTimestampSchema", () => {
  it.each([
    ["2027-05-01T10:00:00Z", "2027-05-01T10:00:00.000Z"],
    ["2027-05-01T10:00Z", "2027-05-01T10:00:00.000Z"],
    ["2027-05-01T09:00-04:00", "2027-05-01T13:00:00.000Z"],
    ["2027-05-01T10:00:00.250+02:00", "2027-05-01T08:00:00.250Z"],
    ["2027-05-01T10:00:00", "2027-05-01T10:00:00.000Z"],
    ["2027-05-01T10:00", "2027-05-01T10:00:00.000Z"],
    ["2027-05-01T10:00:00.5", "2027-05-01T10:00:00.500Z"],
  ])("normalizes %j to UTC", (value, utc) => {
    expect(utcTimestampSchema.parse(value)).toBe(utc);
  });

  it.each([
    "2027-05-01",
    "2027-05-01T10",
    "2027-02-30T10:00:00Z",
    "2027-05-01T10:00+0200",
    "0000-01-01T00:00:00Z",
    "1899-12-31T23:59:59Z",
    "9999-12-31T23:59:59-12:00",
    "tomorrow",
  ])("rejects %j", (value) => {
    expect(utcTimestampSchema.safeParse(value).success).toBe(false);
  });
});
