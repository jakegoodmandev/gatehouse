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

/**
 * Parses a request body as JSON and validates it. Malformed JSON and schema failures
 * both become 400 `validation_error`; bodies over 1 MiB become 413. Call it only after
 * auth and access checks, so the 401 → 404 → 403 → 400 order holds.
 */
export async function readJson<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<z.output<Schema>> {
  const text = await readCapped(request);
  let raw: unknown;
  try {
    raw = text.trim() === "" ? undefined : JSON.parse(text);
  } catch {
    throw new ApiError("validation_error", "Request body must be valid JSON.");
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue && issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
    throw new ApiError("validation_error", `${where}${issue?.message ?? "Invalid input."}`);
  }
  return result.data;
}
