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

/** How long an attempt waits for other in-flight attempts on the same email to finish. */
const PENDING_WAIT_MS = 25;
const PENDING_WAIT_ROUNDS = 80;

export type LoginResult =
  { ok: true; user: User; token: string } | { ok: false; code: "unauthenticated" | "rate_limited" };

type Claim = { kind: "slot"; id: string } | { kind: "full" } | { kind: "busy" };

/**
 * One short transaction under a per-email advisory lock. Confirmed failures at the cap
 * mean 429. Otherwise the attempt takes a pending slot if confirmed plus pending
 * attempts leave room, and "busy" means the room is all taken by attempts still being
 * checked, so a success among them may yet free a slot.
 */
async function claimSlot(email: string): Promise<Claim> {
  return db().begin(async (tx): Promise<Claim> => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended('login:' || ${email}, 0))`;
    const [counted] = await tx<{ confirmed: number; total: number }[]>`
      SELECT count(*) FILTER (WHERE NOT pending)::int AS confirmed, count(*)::int AS total
      FROM login_failures
      WHERE email = ${email}
        AND attempted_at > now() - ${LOGIN_WINDOW_SECONDS} * interval '1 second'`;
    if ((counted?.confirmed ?? 0) >= MAX_LOGIN_FAILURES) return { kind: "full" };
    if ((counted?.total ?? 0) >= MAX_LOGIN_FAILURES) return { kind: "busy" };
    const [slot] = await tx<{ id: string }[]>`
      INSERT INTO login_failures (email, pending) VALUES (${email}, true) RETURNING id::text`;
    if (!slot) throw new Error("login slot insert returned no row");
    return { kind: "slot", id: slot.id };
  });
}

/** Claims a slot, waiting briefly while in-flight attempts fill the window. */
async function claimSlotWaiting(email: string): Promise<string | null> {
  for (let round = 0; round < PENDING_WAIT_ROUNDS; round++) {
    const claim = await claimSlot(email);
    if (claim.kind === "slot") return claim.id;
    if (claim.kind === "full") return null;
    await Bun.sleep(PENDING_WAIT_MS);
  }
  return null; // still saturated after ~2s: treat the window as full
}

/**
 * Checks an email and password and issues a token. Unknown emails and wrong passwords fail
 * alike, and both count towards the email's rate limit.
 *
 * The slot is claimed in a short locked transaction and the slow password check runs
 * outside it, so a login never holds a pooled connection while hashing.
 */
export async function login(email: string, password: string): Promise<LoginResult> {
  const normalized = email.trim().toLowerCase();
  if (normalized.length > MAX_EMAIL_LENGTH) return { ok: false, code: "unauthenticated" };

  const slot = await claimSlotWaiting(normalized);
  if (slot === null) return { ok: false, code: "rate_limited" };

  let row: (UserRow & { password_hash: string }) | undefined;
  let valid = false;
  try {
    [row] = await db()<(UserRow & { password_hash: string })[]>`
      SELECT id, email, name, created_at, password_hash FROM users WHERE email = ${normalized}`;
    // A password no registration could have accepted can't match, so skip hashing it.
    valid =
      isPasswordLengthValid(password) &&
      (await verifyPassword(password, row?.password_hash ?? null));
  } finally {
    // Success gives the slot back; a failure (or a crash mid-check) confirms it.
    await (row && valid
      ? db()`DELETE FROM login_failures WHERE id = ${slot}`
      : db()`UPDATE login_failures SET pending = false WHERE id = ${slot}`);
  }

  if (!row || !valid) return { ok: false, code: "unauthenticated" };
  return { ok: true, user: toUser(row), token: await issueToken(row.id) };
}

/** Deletes attempts older than the window and expired tokens. Run periodically. */
export async function purgeStaleAuthRows(): Promise<void> {
  await db()`
    DELETE FROM login_failures
    WHERE attempted_at <= now() - ${LOGIN_WINDOW_SECONDS} * interval '1 second'`;
  await db()`DELETE FROM auth_tokens WHERE expires_at <= now()`;
}
