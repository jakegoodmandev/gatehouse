import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildPage, parsePageQuery, setCursorKey } from "./pagination.ts";

setCursorKey(randomBytes(32));

type Row = { id: string; sort_us: number };
const rows = (n: number): Row[] =>
  Array.from({ length: n }, (_, i) => ({ id: `id-${i}`, sort_us: 1_700_000_000_000_000 + i }));

const validationError = expect.objectContaining({ code: "validation_error" });

describe("parsePageQuery", () => {
  it("defaults limit to 50 with no cursor", () => {
    expect(parsePageQuery({}, "test")).toEqual({ limit: 50, after: null });
  });

  it("caps limit at 100", () => {
    expect(parsePageQuery({ limit: "1000" }, "test").limit).toBe(100);
    expect(parsePageQuery({ limit: "100" }, "test").limit).toBe(100);
    expect(parsePageQuery({ limit: "1" }, "test").limit).toBe(1);
  });

  it.each(["0", "-1", "abc", "1.5", "", "1e3", " 5"])("rejects limit %j", (limit) => {
    expect(() => parsePageQuery({ limit }, "test")).toThrow(validationError);
  });

  it.each(["abc", "", "eyJ1cyI6MSwiaWQiOiJ4In0", "eyJ1cyI6MSwiaWQiOiJ4In0.AAAA"])(
    "rejects a cursor the server didn't issue: %j",
    (cursor) => {
      expect(() => parsePageQuery({ cursor }, "test")).toThrow(validationError);
    },
  );

  it("rejects a cursor signed with another key", () => {
    const page = buildPage(rows(3), 2, "test");
    setCursorKey(randomBytes(32));
    expect(() => parsePageQuery({ cursor: page.next_cursor ?? "" }, "test")).toThrow(
      validationError,
    );
  });

  it("rejects a cursor issued by another list", () => {
    const page = buildPage(rows(3), 2, "orders:org-a");
    expect(() => parsePageQuery({ cursor: page.next_cursor ?? "" }, "orders:org-b")).toThrow(
      validationError,
    );
  });
});

describe("buildPage", () => {
  it("returns next_cursor null when the rows fit in the page", () => {
    const page = buildPage(rows(2), 2, "test");
    expect(page.items.map((r) => r.id)).toEqual(["id-0", "id-1"]);
    expect(page.next_cursor).toBeNull();
  });

  it("trims the extra row and issues a cursor that resumes after the last item", () => {
    // Lib queries fetch limit + 1 rows to learn whether another page exists.
    const page = buildPage(rows(3), 2, "test");
    expect(page.items.map((r) => r.id)).toEqual(["id-0", "id-1"]);
    expect(page.next_cursor).toEqual(expect.any(String));
    expect(parsePageQuery({ cursor: page.next_cursor ?? "", limit: "2" }, "test")).toEqual({
      limit: 2,
      after: { us: 1_700_000_000_000_001, id: "id-1" },
    });
  });

  it("drops the sort key from returned items", () => {
    const page = buildPage(rows(1), 5, "test");
    expect(page.items[0]).toEqual({ id: "id-0" });
  });
});
