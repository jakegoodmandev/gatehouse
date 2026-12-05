import type { z } from "zod";
import { ApiError } from "./errors.ts";

/**
 * Parses a request body as JSON and validates it. Malformed JSON and schema failures
 * both become 400 `validation_error`. Call it only after auth and access checks, so the
 * 401 → 404 → 403 → 400 order holds.
 */
export async function readJson<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<z.output<Schema>> {
  let raw: unknown;
  try {
    const text = await request.text();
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
