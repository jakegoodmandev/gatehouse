import { describe, expect, it } from "vitest";
import { multipartBoundary, parseMultipart } from "./multipart.ts";

const body = (...pieces: (string | Uint8Array)[]) =>
  new Uint8Array(Buffer.concat(pieces.map((p) => (typeof p === "string" ? Buffer.from(p) : p))));

describe("multipartBoundary", () => {
  it("reads plain and quoted boundaries", () => {
    expect(multipartBoundary("multipart/form-data; boundary=abc")).toBe("abc");
    expect(multipartBoundary('Multipart/Form-Data; charset=utf-8; boundary="a b:c"')).toBe("a b:c");
  });

  it("rejects other media types and missing boundaries", () => {
    expect(multipartBoundary("application/json")).toBeNull();
    expect(multipartBoundary("multipart/form-data")).toBeNull();
    expect(multipartBoundary("multipart/mixed; boundary=abc")).toBeNull();
  });
});

describe("parseMultipart", () => {
  it("keeps binary bytes raw, with or without a filename", () => {
    const binary = new Uint8Array(256).map((_, i) => i);
    const parsed = parseMultipart(
      body(
        "preamble\r\n--b\r\n",
        'Content-Disposition: form-data; name="file"\r\n\r\n',
        binary,
        "\r\n--b\r\n",
        'Content-Disposition: form-data; name="other"; filename="x \\"y\\".png"\r\n',
        "Content-Type: image/png\r\n\r\n",
        binary,
        "\r\n--b--\r\nepilogue",
      ),
      "b",
    );
    expect(parsed).toEqual([
      { name: "file", filename: null, contentType: null, data: binary },
      { name: "other", filename: 'x "y".png', contentType: "image/png", data: binary },
    ]);
  });

  it("keeps a CRLF inside the data that isn't followed by the boundary", () => {
    const parsed = parseMultipart(
      body('--b\r\nContent-Disposition: form-data; name="a"\r\n\r\nx\r\n--c\r\ny\r\n--b--'),
      "b",
    );
    expect(Buffer.from(parsed?.[0]?.data ?? []).toString()).toBe("x\r\n--c\r\ny");
  });

  it("accepts an empty part and an empty form", () => {
    expect(
      parseMultipart(body('--b\r\nContent-Disposition: form-data; name="a"\r\n\r\n\r\n--b--'), "b"),
    ).toEqual([{ name: "a", filename: null, contentType: null, data: new Uint8Array(0) }]);
    expect(parseMultipart(body("--b--\r\n"), "b")).toEqual([]);
  });

  it("returns null for malformed bodies", () => {
    const part = 'Content-Disposition: form-data; name="a"\r\n\r\nx';
    expect(parseMultipart(body(""), "b")).toBeNull();
    expect(parseMultipart(body("--b\r\n", part), "b")).toBeNull();
    expect(parseMultipart(body("--b\r\nno headers end"), "b")).toBeNull();
    expect(
      parseMultipart(body("--b\r\nContent-Type: text/plain\r\n\r\nx\r\n--b--"), "b"),
    ).toBeNull();
    expect(parseMultipart(body("--bjunk\r\n", part, "\r\n--b--"), "b")).toBeNull();
  });
});
