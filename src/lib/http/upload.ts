import { ApiError } from "./errors.ts";
import { multipartBoundary, type MultipartPart, parseMultipart } from "./multipart.ts";

/**
 * Room for the multipart framing around the file: boundaries, part headers and any small
 * extra fields. A body can exceed the file limit by this much before reading stops.
 */
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

function tooLarge(): ApiError {
  return new ApiError("payload_too_large", "The file is too large.");
}

/** Reads a body, stopping with 413 as soon as it passes `maxBytes`. */
async function readCapped(request: Request, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > maxBytes) throw tooLarge();
  if (!request.body) return new Uint8Array(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  // Bun types request bodies as ReadableStream<any>; they always yield bytes.
  const reader = (request.body as ReadableStream<Uint8Array>).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      // Stop reading: the rest of the body is never buffered.
      void reader.cancel().catch(() => {});
      throw tooLarge();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/**
 * Reads a `multipart/form-data` body as a stream and splits it into parts with their raw
 * bytes. Reading stops with 413 `payload_too_large` once the body passes `maxBytes`, so an
 * oversized upload is never buffered whole. A body that isn't multipart or can't be parsed
 * is 400 `validation_error`. Call it only after auth and access checks.
 */
export async function readMultipart(request: Request, maxBytes: number): Promise<MultipartPart[]> {
  const boundary = multipartBoundary(request.headers.get("content-type") ?? "");
  if (!boundary) {
    throw new ApiError("validation_error", "Send the file as multipart/form-data.");
  }
  const parts = parseMultipart(await readCapped(request, maxBytes), boundary);
  if (!parts) throw new ApiError("validation_error", "The multipart body is malformed.");
  return parts;
}

/**
 * The bytes of the `field` part of a `multipart/form-data` upload, with or without a
 * `filename`. The body may exceed `maxFileBytes` only by the multipart framing; a larger
 * file is 413 `payload_too_large`. No `field` part is 400 `validation_error`.
 */
export async function readUploadedFile(
  request: Request,
  field: string,
  maxFileBytes: number,
): Promise<Uint8Array> {
  const parts = await readMultipart(request, maxFileBytes + MULTIPART_OVERHEAD_BYTES);
  const file = parts.find((part) => part.name === field);
  if (!file) throw new ApiError("validation_error", `${field}: a file is required.`);
  if (file.data.byteLength > maxFileBytes) throw tooLarge();
  return file.data;
}
