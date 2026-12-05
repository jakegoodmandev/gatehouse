import { describe, expect, it } from "vitest";
import { parseAttendeeCsv } from "./import-attendees.ts";

const parse = (text: string) => parseAttendeeCsv(new TextEncoder().encode(text));

describe("parseAttendeeCsv", () => {
  it("numbers data rows from 1, skipping blank lines", () => {
    expect(parse("email,name,ticket_type\n\nA@X.com, Ada ,General\n\nbad,B,General\n")).toEqual({
      ok: true,
      csv: {
        rows: [{ row: 1, email: "a@x.com", name: "Ada", ticketType: "General" }],
        errors: [{ row: 2, reason: "Invalid email." }],
      },
    });
  });

  it("reads a header-only file as no rows", () => {
    expect(parse("email,name,ticket_type\r\n")).toEqual({
      ok: true,
      csv: { rows: [], errors: [] },
    });
  });

  it("rejects an empty file, a missing column or an unclosed quote", () => {
    for (const text of ["", "email,name\na@x.com,A\n", 'email,name,ticket_type\n"a@x.com,A,G\n']) {
      expect(parse(text)).toMatchObject({ ok: false, code: "validation_error" });
    }
  });

  it("rejects rows too short to reach the required columns, but not extra ones", () => {
    const result = parse("email,name,ticket_type,notes\na@x.com,A,General\nb@x.com,B\n");
    expect(result).toMatchObject({
      ok: true,
      csv: { rows: [{ row: 1, email: "a@x.com" }], errors: [{ row: 2 }] },
    });
  });

  it("rejects names that are empty, too long or contain NUL", () => {
    const names = ["", "x".repeat(201), "A\u0000B"];
    const text = `email,name,ticket_type\n${names.map((n) => `a@x.com,${n},G`).join("\n")}\n`;
    const result = parse(text);
    expect(result.ok && result.csv.errors.map((e) => e.row)).toEqual([1, 2, 3]);
  });

  it("returns payload_too_large past 1,000 data rows", () => {
    const rows = (n: number) => `email,name,ticket_type\n${"a@x.com,A,G\n".repeat(n)}`;
    expect(parse(rows(1000)).ok).toBe(true);
    expect(parse(rows(1001))).toMatchObject({ ok: false, code: "payload_too_large" });
  });
});
