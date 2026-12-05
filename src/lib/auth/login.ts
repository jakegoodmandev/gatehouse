import { db } from "../../db/client.ts";
import { isPasswordLengthValid } from "../validation.ts";
import { verifyPassword } from "./passwords.ts";
import { issueToken } from "./tokens.ts";
import { toUser, type User, type UserRow } from "./users.ts";

/** After this many failed logins for one email within the window, logins give 429. */
export const MAX_LOGIN_FAILURES = 10;
export const LOGIN_WINDOW_SECONDS = 60;

/** No registered email is longer, so a longer one fails without touching the database. */
const MAX_EMAIL_LENGTH = 254;

export type LoginResult =
  { ok: true; user: User; token: string } | { ok: false; code: "unauthenticated" | "rate_limited" };

type Check = { ok: true; row: UserRow } | { ok: false; code: "unauthenticated" | "rate_limited" };

/**
 * Checks an email and password and issues a token. Unknown emails and wrong passwords fail
 * alike, and both count towards the email's rate limit.
 *
 * The count, the password check and the failure record run under one per-email advisory
 * lock, so concurrent attempts for an email are decided one at a time: never more than
 * 10 failures in a window, and an in-flight success never counts as a failure.
 */
export async function login(email: string, password: string): Promise<LoginResult> {
  const normalized = email.trim().toLowerCase();
  if (normalized.length > MAX_EMAIL_LENGTH) return { ok: false, code: "unauthenticated" };

  const check = await db().begin(async (tx): Promise<Check> => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended('login:' || ${normalized}, 0))`;
    const [counted] = await tx<{ failures: number }[]>`
      SELECT count(*)::int AS failures FROM login_failures
      WHERE email = ${normalized}
        AND attempted_at > now() - ${LOGIN_WINDOW_SECONDS} * interval '1 second'`;
    if ((counted?.failures ?? 0) >= MAX_LOGIN_FAILURES) return { ok: false, code: "rate_limited" };

    const [row] = await tx<(UserRow & { password_hash: string })[]>`
      SELECT id, email, name, created_at, password_hash FROM users WHERE email = ${normalized}`;
    // A password no registration could have accepted can't match, so skip hashing it.
    const valid =
      isPasswordLengthValid(password) &&
      (await verifyPassword(password, row?.password_hash ?? null));
    if (row && valid) return { ok: true, row };

    // clock_timestamp(), not now(): the window starts when the failure is decided.
    await tx`INSERT INTO login_failures (email, attempted_at) VALUES (${normalized}, clock_timestamp())`;
    return { ok: false, code: "unauthenticated" };
  });

  if (!check.ok) return check;
  return { ok: true, user: toUser(check.row), token: await issueToken(check.row.id) };
}

/** Deletes failures older than the window and expired tokens. Run periodically. */
export async function purgeStaleAuthRows(): Promise<void> {
  await db()`
    DELETE FROM login_failures
    WHERE attempted_at <= now() - ${LOGIN_WINDOW_SECONDS} * interval '1 second'`;
  await db()`DELETE FROM auth_tokens WHERE expires_at <= now()`;
}
