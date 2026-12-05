import { z } from "zod";
import { parseLocalTime, parseTimezone } from "./events/local-time.ts";

/** Resource IDs are UUIDs. A path ID that isn't one names nothing, so treat it as 404. */
export const idSchema = z.uuid();

/**
 * A path ID in its canonical (lowercase) form, or null if it isn't a UUID. Postgres accepts
 * either case but returns lowercase, so every path ID goes through here before it is used
 * in a comparison, a lookup or a cursor scope.
 */
export function parseId(value: string | undefined): string | null {
  return value !== undefined && idSchema.safeParse(value).success ? value.toLowerCase() : null;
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

/** Org slugs: 3 to 40 lowercase letters, digits and hyphens. Not normalized: `Acme` is rejected. */
export const slugSchema = z
  .string()
  .regex(/^[a-z0-9-]{3,40}$/, "Slug must be 3 to 40 lowercase letters, digits and hyphens.");

export const roleSchema = z.enum(["owner", "staff"]);

/** An Event title: 1 to 200 characters (code points) after trimming. */
export const titleSchema = z
  .string()
  .trim()
  .refine((value) => codePoints(value) >= 1, { message: "Title is required." })
  .refine((value) => codePoints(value) <= 200, {
    message: "Title must be at most 200 characters.",
  });

export const descriptionSchema = z.string().refine((value) => codePoints(value) <= 10_000, {
  message: "Description must be at most 10000 characters.",
});

/** An IANA time zone name, returned in its canonical spelling. Offsets aren't accepted. */
export const timezoneSchema = z.string().transform((value, ctx) => {
  const zone = parseTimezone(value);
  if (zone) return zone;
  ctx.addIssue({ code: "custom", message: "Unknown time zone." });
  return z.NEVER;
});

/** A wall-clock time with no offset, like `2027-03-14T10:00`, normalized. */
export const localTimeSchema = z.string().transform((value, ctx) => {
  const time = parseLocalTime(value);
  if (time) return time;
  ctx.addIssue({ code: "custom", message: "Use a local time like 2027-03-14T10:00." });
  return z.NEVER;
});

export const priceCentsSchema = z.number().int().min(0).max(100_000_000);
export const quantitySchema = z.number().int().min(1).max(1_000_000);
export const maxPerOrderSchema = z.number().int().min(1).max(1000);

const isoTimestamp = z.iso.datetime({ offset: true });

const NO_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

/**
 * A UTC timestamp, returned as ISO with `Z`. A time with no offset is read as UTC; `Z` and
 * offsets are accepted too. Seconds are optional. The UTC year must be 1900 to 9998, like
 * event times, so Postgres always accepts it.
 */
export const utcTimestampSchema = z.string().transform((value, ctx) => {
  const zoned = NO_ZONE.test(value) ? `${value}Z` : value;
  // Zod requires seconds; `2027-05-01T10:00Z` gets `:00` before the zone.
  const withSeconds = zoned.replace(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?=Z|[+-])/, "$1:00");
  if (isoTimestamp.safeParse(withSeconds).success) {
    const utc = new Date(withSeconds).toISOString();
    const year = Number(utc.slice(0, 4));
    if (/^\d{4}-/.test(utc) && year >= 1900 && year <= 9998) return utc;
  }
  ctx.addIssue({ code: "custom", message: "Use a UTC timestamp like 2027-05-01T10:00:00Z." });
  return z.NEVER;
});
