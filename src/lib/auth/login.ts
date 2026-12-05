import { db } from "../../db/client.ts";
import { isPasswordLengthValid } from "../validation.ts";
import { verifyPassword } from "./passwords.ts";
import { issueToken } from "./tokens.ts";
import { toUser, type User, type UserRow } from "./users.ts";

/** More than this many failed logins for one email within the window gives 429. */
export const MAX_LOGIN_FAILURES = 10;
export const LOGIN_WINDOW_SECONDS = 60;

export type LoginResult =
  { ok: true; user: User; token: string } | { ok: false; code: "unauthenticated" | "rate_limited" };

/**
 * Claims one failure slot for the email, or returns null when the window is full. The
 * count and the insert run under a per-email advisory lock, so concurrent attempts can't
 * all see room. The slot is taken before the slow password check and given back if the
 * login succeeds, so the lock is never held while hashing.
 */
async function claimFailureSlot(email: string): Promise<string | null> {
  return db().begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended('login:' || ${email}, 0))`;
    await tx`
      DELETE FROM login_failures
      WHERE email = ${email} AND attempted_at <= now() - ${LOGIN_WINDOW_SECONDS} * interval '1 second'`;
    const [counted] = await tx<{ failures: number }[]>`
      SELECT count(*)::int AS failures FROM login_failures WHERE email = ${email}`;
    if ((counted?.failures ?? 0) >= MAX_LOGIN_FAILURES) return null;
    const [slot] = await tx<{ id: string }[]>`
      INSERT INTO login_failures (email) VALUES (${email}) RETURNING id::text`;
    return slot?.id ?? null;
  });
}

/**
 * Checks an email and password and issues a token. Unknown emails and wrong passwords fail
 * alike, and both count towards the email's rate limit.
 */
export async function login(email: string, password: string): Promise<LoginResult> {
  const normalized = email.trim().toLowerCase();
  const slot = await claimFailureSlot(normalized);
  if (slot === null) return { ok: false, code: "rate_limited" };

  const [row] = await db()<(UserRow & { password_hash: string })[]>`
    SELECT id, email, name, created_at, password_hash FROM users WHERE email = ${normalized}`;
  // A password no registration could have accepted can't match, so skip hashing it.
  const valid =
    isPasswordLengthValid(password) && (await verifyPassword(password, row?.password_hash ?? null));
  if (!row || !valid) return { ok: false, code: "unauthenticated" };

  await db()`DELETE FROM login_failures WHERE id = ${slot}`;
  return { ok: true, user: toUser(row), token: await issueToken(row.id) };
}
