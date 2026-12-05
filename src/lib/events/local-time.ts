/**
 * Wall-clock times in a named IANA time zone, converted to UTC with Temporal.
 * Pure helpers: no I/O.
 */

/** Name-shaped: `UTC`, `America/Port-au-Prince`, `Etc/GMT+5`. Starts with a letter, no `:` or `[`. */
const ZONE_NAME = /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/;

/** The zone's canonical spelling (`america/toronto` → `America/Toronto`), or null if unknown. */
export function parseTimezone(value: string): string | null {
  // Temporal also accepts offsets (`+05:00`) and ISO date-time strings (`…T00:00Z`,
  // `…[Europe/Paris]`) as zones; the spec asks for IANA names only, so check the shape first.
  if (!ZONE_NAME.test(value)) return null;
  try {
    return Temporal.Now.zonedDateTimeISO(value).timeZoneId;
  } catch {
    return null;
  }
}

// Seconds stop at 59: Temporal would silently turn a leap second `:60` into `:59`.
const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:[0-5]\d)?$/;

/**
 * Years outside 1900 to 9998 are rejected, so every zone's UTC instant stays a four-digit
 * year that `toISOString` and Postgres both handle.
 */
const MIN_YEAR = 1900;
const MAX_YEAR = 9998;

/**
 * A wall-clock time with no offset (`2027-03-14T10:00`, seconds optional), normalized to
 * minutes, or to seconds when they aren't zero. Null when malformed or not a real date.
 */
export function parseLocalTime(value: string): string | null {
  if (!LOCAL_TIME.test(value)) return null;
  try {
    const time = Temporal.PlainDateTime.from(value, { overflow: "reject" });
    if (time.year < MIN_YEAR || time.year > MAX_YEAR) return null;
    return time.toString({ smallestUnit: time.second === 0 ? "minute" : "second" });
  } catch {
    return null;
  }
}

export type ToUtcResult = { ok: true; utc: string } | { ok: false; code: "invalid_local_time" };

/**
 * The UTC instant (ISO with `Z`) of a parsed local time in a parsed zone. A time skipped by
 * a DST jump forward is `invalid_local_time`; a time repeated by a fall back resolves to the
 * earlier occurrence.
 */
export function toUtc(localTime: string, timezone: string): ToUtcResult {
  const local = Temporal.PlainDateTime.from(localTime);
  const zoned = local.toZonedDateTime(timezone, { disambiguation: "earlier" });
  // In a gap Temporal shifts to a real time; a different wall clock means the input never happens.
  if (!zoned.toPlainDateTime().equals(local)) return { ok: false, code: "invalid_local_time" };
  return { ok: true, utc: new Date(zoned.epochMilliseconds).toISOString() };
}
