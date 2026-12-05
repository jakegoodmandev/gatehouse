import { z } from "zod";

/** Resource IDs are UUIDs. A path ID that isn't one names nothing, so treat it as 404. */
export const idSchema = z.uuid();

export function isId(value: string): boolean {
  return idSchema.safeParse(value).success;
}
