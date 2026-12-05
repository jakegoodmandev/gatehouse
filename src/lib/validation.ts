import { z } from "zod";

/** Resource IDs are UUIDs. A path ID that isn't one names nothing, so treat it as 404. */
export const idSchema = z.uuid();

export function isId(value: string): boolean {
  return idSchema.safeParse(value).success;
}

/** Emails are compared case-insensitively, so they are stored lowercase. */
export const emailSchema = z
  .string()
  .trim()
  .max(254)
  .pipe(z.email())
  .transform((email) => email.toLowerCase());

/** Length in Unicode code points, so one emoji counts as one character. */
const codePoints = (value: string) => Array.from(value).length;

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 1024;

export const passwordSchema = z
  .string()
  .refine((value) => codePoints(value) >= PASSWORD_MIN, {
    message: `Password must be at least ${PASSWORD_MIN} characters.`,
  })
  .refine((value) => codePoints(value) <= PASSWORD_MAX, {
    message: `Password must be at most ${PASSWORD_MAX} characters.`,
  });

/** True when a password could have been accepted at registration. */
export function isPasswordLengthValid(value: string): boolean {
  return passwordSchema.safeParse(value).success;
}

/** A display name: 1 to 200 characters (code points) after trimming. */
export const nameSchema = z
  .string()
  .trim()
  .refine((value) => codePoints(value) >= 1, { message: "Name is required." })
  .refine((value) => codePoints(value) <= 200, { message: "Name must be at most 200 characters." });
