/** One part of a `multipart/form-data` body, with its bytes exactly as sent. */
export type MultipartPart = {
  name: string;
  filename: string | null;
  contentType: string | null;
  data: Uint8Array;
};

/** The `boundary` parameter of a `multipart/form-data` Content-Type, or null. */
export function multipartBoundary(contentType: string): string | null {
  const [mediaType, ...params] = contentType.split(";");
  if (mediaType?.trim().toLowerCase() !== "multipart/form-data") return null;
  for (const param of params) {
    const match = /^\s*boundary\s*=\s*(?:"([^"]+)"|([^\s";]+))\s*$/i.exec(param);
    const boundary = match?.[1] ?? match?.[2];
    if (boundary && boundary.length <= 70) return boundary;
  }
  return null;
}

/** A header parameter such as `name="file"` from a Content-Disposition value. */
function headerParam(value: string, param: string): string | null {
  const match = new RegExp(
    `;\\s*${param}\\s*=\\s*(?:"((?:[^"\\\\]|\\\\.)*)"|([^;\\s]+))`,
    "i",
  ).exec(value);
  if (!match) return null;
  return match[1] === undefined ? (match[2] ?? null) : match[1].replace(/\\(.)/g, "$1");
}

/**
 * Splits a buffered `multipart/form-data` body into its parts (RFC 7578), keeping each
 * part's bytes raw: a file part is binary whether or not it has a `filename`. Returns null
 * for a malformed body: no opening or closing delimiter, a part without headers, or a
 * part without a `form-data` name.
 */
export function parseMultipart(body: Uint8Array, boundary: string): MultipartPart[] | null {
  const buffer = Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  const delimiter = Buffer.from(`--${boundary}`);
  const nextDelimiter = Buffer.from(`\r\n--${boundary}`);
  const headerEnd = Buffer.from("\r\n\r\n");

  // The preamble before the first delimiter is ignored.
  let at = buffer.indexOf(delimiter);
  if (at === -1) return null;
  at += delimiter.length;
  const parts: MultipartPart[] = [];
  for (;;) {
    // After a delimiter: `--` closes the body, otherwise a line break starts a part.
    if (buffer.subarray(at, at + 2).toString("latin1") === "--") return parts;
    // Transport padding (spaces and tabs) may follow a delimiter.
    while (buffer[at] === 0x20 || buffer[at] === 0x09) at++;
    if (buffer.subarray(at, at + 2).toString("latin1") !== "\r\n") return null;
    at += 2;

    const headersEnd = buffer.indexOf(headerEnd, at);
    if (headersEnd === -1) return null;
    const end = buffer.indexOf(nextDelimiter, headersEnd + headerEnd.length);
    if (end === -1) return null;

    let disposition: string | null = null;
    let contentType: string | null = null;
    // Header values are read as UTF-8, which is how browsers send non-ASCII filenames.
    for (const line of buffer.subarray(at, headersEnd).toString("utf8").split("\r\n")) {
      const colon = line.indexOf(":");
      if (colon === -1) continue;
      const header = line.slice(0, colon).trim().toLowerCase();
      const value = line.slice(colon + 1).trim();
      if (header === "content-disposition") disposition = value;
      if (header === "content-type") contentType = value;
    }
    if (!disposition?.toLowerCase().startsWith("form-data")) return null;
    const name = headerParam(disposition, "name");
    if (name === null) return null;

    parts.push({
      name,
      filename: headerParam(disposition, "filename"),
      contentType,
      data: new Uint8Array(buffer.subarray(headersEnd + headerEnd.length, end)),
    });
    at = end + nextDelimiter.length;
  }
}
