import { describe, expect, it } from "vitest";
import { csvCell, parseCsv, toCsv } from "./csv.ts";

describe("parseCsv", () => {
  it("splits records on CRLF, LF or CR, without an empty record for the final break", () => {
    expect(parseCsv("a,b\r\nc,d\ne,f\rg,h\n")).toEqual([
      ["a", "b"],
      ["c", "d"],
      ["e", "f"],
      ["g", "h"],
    ]);
  });

  it("reads quoted fields with commas, line breaks and doubled quotes", () => {
    expect(parseCsv('"Lovelace, Ada","say ""hi""","two\r\nlines",""\n')).toEqual([
      ["Lovelace, Ada", 'say "hi"', "two\r\nlines", ""],
    ]);
  });

  it("keeps blank lines as one empty field and stray quotes as text", () => {
    expect(parseCsv('a\n\nO"Brien,"x"y')).toEqual([["a"], [""], ['O"Brien', "xy"]]);
  });

  it("returns null for a quoted field that never closes", () => {
    expect(parseCsv('a,"b\nc')).toBeNull();
  });

  it("reads empty text as no records", () => {
    expect(parseCsv("")).toEqual([]);
  });
});

describe("csvCell", () => {
  it("prefixes values that could start a formula with a quote", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("\tx")).toBe("'\tx");
    expect(csvCell("  =1")).toBe("'  =1");
  });

  it("prefixes a leading carriage return and quotes the cell", () => {
    expect(csvCell("\r=1")).toBe("\"'\r=1\"");
  });

  it("quotes values with commas, quotes or line breaks and leaves others alone", () => {
    expect(csvCell("Lovelace, Ada")).toBe('"Lovelace, Ada"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("=1,2")).toBe("\"'=1,2\"");
    expect(csvCell("Ada a-b@x.com")).toBe("Ada a-b@x.com");
  });
});

describe("toCsv", () => {
  it("ends every row with CRLF", () => {
    expect(
      toCsv([
        ["a", "b"],
        ["c", ""],
      ]),
    ).toBe("a,b\r\nc,\r\n");
  });
});
