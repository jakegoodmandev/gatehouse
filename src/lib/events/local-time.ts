/**
 * Wall-clock times in a named IANA time zone, converted to UTC with Temporal.
 * Pure helpers: no I/O.
 */

/** The zone's canonical spelling (`america/toronto` → `America/Toronto`), or null if unknown. */
export function parseTimezone(value: string): string | null {
  // Temporal also accepts fixed offsets like `+05:00`; the spec asks for IANA names only.
  if (!/^[A-Za-z]/.test(value)) return null;
  try {
    return Temporal.Now.zonedDateTimeISO(value).timeZoneId;
  } catch {
    return null;
  }
}

const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

/**
 * A wall-clock time with no offset (`2027-03-14T10:00`, seconds optional), normalized to
 * minutes, or to seconds when they aren't zero. Null when malformed or not a real date.
 */
export function parseLocalTime(value: string): string | null {
  if (!LOCAL_TIME.test(value)) return null;
  try {
    const time = Temporal.PlainDateTime.from(value, { overflow: "reject" });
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
