import type { z } from "zod";
import { ApiError } from "./errors.ts";

/** Largest JSON body accepted: 1 MiB. Uploads have their own limits. */
export const MAX_JSON_BYTES = 1_048_576;

async function readCapped(request: Request): Promise<string> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_JSON_BYTES) {
    throw new ApiError("payload_too_large", "Request body is too large.");
  }
  if (!request.body) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  // Bun types request bodies as ReadableStream<any>; they always yield bytes.
  const stream = request.body as ReadableStream<Uint8Array>;
  for await (const chunk of stream) {
    size += chunk.byteLength;
    if (size > MAX_JSON_BYTES) {
      throw new ApiError("payload_too_large", "Request body is too large.");
    }
    chunks.push(chunk);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export type JsonBodyResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

function checkBody<Schema extends z.ZodType>(
  schema: Schema,
  raw: unknown,
): JsonBodyResult<z.output<Schema>> {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue && issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
    const message = `${where}${issue?.message ?? "Invalid input."}`;
    return { ok: false, error: new ApiError("validation_error", message) };
  }
  return { ok: true, data: result.data };
}

/**
 * Like `readJson`, but returns a malformed or invalid body as a result instead of
 * throwing it, for routes that can still answer before the 400 applies (an idempotent
 * replay). A body over 1 MiB still throws 413.
 */
export async function parseJsonBody<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<JsonBodyResult<z.output<Schema>>> {
  const text = await readCapped(request);
  let raw: unknown;
  try {
    raw = text.trim() === "" ? undefined : JSON.parse(text);
  } catch {
    return {
      ok: false,
      error: new ApiError("validation_error", "Request body must be valid JSON."),
    };
  }
  return checkBody(schema, raw);
}

/**
 * Parses a request body as JSON and validates it. Malformed JSON and schema failures
 * both become 400 `validation_error`; bodies over 1 MiB become 413. Call it only after
 * auth and access checks, so the 401 → 404 → 403 → 400 order holds.
 */
export async function readJson<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<z.output<Schema>> {
  const result = await parseJsonBody(request, schema);
  if (!result.ok) throw result.error;
  return result.data;
}

/**
 * Validates an already-parsed body, as `readJson` does: failures become 400
 * `validation_error`. For routes that judge some fields (404, 403) before the rest.
 */
export function validateBody<Schema extends z.ZodType>(
  schema: Schema,
  raw: unknown,
): z.output<Schema> {
  const result = checkBody(schema, raw);
  if (!result.ok) throw result.error;
  return result.data;
}
