import { describe, expect, it } from "vitest";
import { parseLocalTime, parseTimezone, toUtc } from "./local-time.ts";

describe("parseTimezone", () => {
  it("accepts an IANA name and returns its canonical spelling", () => {
    expect(parseTimezone("America/Toronto")).toBe("America/Toronto");
    expect(parseTimezone("america/toronto")).toBe("America/Toronto");
    expect(parseTimezone("UTC")).toBe("UTC");
    expect(parseTimezone("Etc/GMT+5")).toBe("Etc/GMT+5");
    expect(parseTimezone("America/Port-au-Prince")).toBe("America/Port-au-Prince");
  });

  it.each([
    "Nope/Zone",
    "",
    "+05:00",
    "-04:00",
    "EST5EDT/x",
    "T10:00+05:00",
    "2027-01-01T00:00Z",
    "2027-01-01T00:00[Europe/Paris]",
  ])("rejects %j", (zone) => {
    expect(parseTimezone(zone)).toBeNull();
  });
});

describe("parseLocalTime", () => {
  it("accepts wall-clock times with minutes or seconds", () => {
    expect(parseLocalTime("2027-03-14T10:00")).toBe("2027-03-14T10:00");
    expect(parseLocalTime("2027-03-14T10:00:00")).toBe("2027-03-14T10:00");
    expect(parseLocalTime("2027-03-14T10:00:30")).toBe("2027-03-14T10:00:30");
    expect(parseLocalTime("1900-01-01T00:00")).toBe("1900-01-01T00:00");
    expect(parseLocalTime("9998-12-31T23:59")).toBe("9998-12-31T23:59");
  });

  it.each([
    "2027-03-14T10:00Z",
    "2027-03-14T10:00-05:00",
    "2027-03-14",
    "2027-02-30T10:00",
    "2027-03-14T24:00",
    "2027-03-14 10:00",
    "2027-03-14T10:00:00.5",
    "2027-03-14T23:59:60",
    "0001-01-01T00:00",
    "1899-12-31T23:59",
    "9999-01-01T00:00",
    "not a time",
  ])("rejects %j", (value) => {
    expect(parseLocalTime(value)).toBeNull();
  });
});

describe("toUtc in America/Toronto", () => {
  it("converts an ordinary EST time", () => {
    expect(toUtc("2027-01-10T10:00", "America/Toronto")).toEqual({
      ok: true,
      utc: "2027-01-10T15:00:00.000Z",
    });
  });

  it("converts an ordinary EDT time", () => {
    expect(toUtc("2027-07-01T19:30", "America/Toronto")).toEqual({
      ok: true,
      utc: "2027-07-01T23:30:00.000Z",
    });
  });

  it("rejects a time skipped by the spring-forward gap", () => {
    expect(toUtc("2027-03-14T02:30", "America/Toronto")).toEqual({
      ok: false,
      code: "invalid_local_time",
    });
    expect(toUtc("2027-03-14T02:00", "America/Toronto")).toEqual({
      ok: false,
      code: "invalid_local_time",
    });
  });

  it("accepts the times either side of the gap", () => {
    expect(toUtc("2027-03-14T01:59", "America/Toronto")).toEqual({
      ok: true,
      utc: "2027-03-14T06:59:00.000Z",
    });
    expect(toUtc("2027-03-14T03:00", "America/Toronto")).toEqual({
      ok: true,
      utc: "2027-03-14T07:00:00.000Z",
    });
  });

  it("resolves a fall-back repeated time to the earlier (EDT) occurrence", () => {
    expect(toUtc("2027-11-07T01:30", "America/Toronto")).toEqual({
      ok: true,
      utc: "2027-11-07T05:30:00.000Z",
    });
  });
});
