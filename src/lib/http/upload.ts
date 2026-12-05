import { ApiError } from "./errors.ts";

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
 * The bytes of the `field` file in a `multipart/form-data` body. The body is read as a
 * stream and abandoned with 413 `payload_too_large` once it can't hold a file of at most
 * `maxFileBytes`, so an oversized upload is never buffered whole. A body that isn't
 * multipart, can't be parsed, or has no file in `field` is 400 `validation_error`. Call it
 * only after auth and access checks.
 */
export async function readUploadedFile(
  request: Request,
  field: string,
  maxFileBytes: number,
): Promise<Uint8Array> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data\s*;.*boundary=/i.test(contentType)) {
    throw new ApiError("validation_error", "Send the file as multipart/form-data.");
  }
  const body = await readCapped(request, maxFileBytes + MULTIPART_OVERHEAD_BYTES);
  let form: Awaited<ReturnType<Response["formData"]>>;
  try {
    form = await new Response(body, { headers: { "content-type": contentType } }).formData();
  } catch {
    throw new ApiError("validation_error", "The multipart body is malformed.");
  }
  const file = form.get(field);
  if (!(file instanceof Blob)) {
    throw new ApiError("validation_error", `${field}: a file is required.`);
  }
  if (file.size > maxFileBytes) throw tooLarge();
  return new Uint8Array(await file.arrayBuffer());
}
