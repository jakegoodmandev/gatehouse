import { createHash, randomBytes } from "node:crypto";
import { db } from "../../db/client.ts";
import { toUser, type User, type UserRow } from "./users.ts";

/** Tokens expire 24 hours after they are issued. */
export const TOKEN_TTL_SECONDS = 24 * 60 * 60;

/** Only this hash is stored, so a database leak doesn't hand out working tokens. */
function hashToken(token: string): Buffer {
  return createHash("sha256").update(token).digest();
}

/** Issues an opaque bearer token (256 random bits) for the user. */
export async function issueToken(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db()`
    INSERT INTO auth_tokens (token_hash, user_id, expires_at)
    VALUES (${hashToken(token)}, ${userId}, now() + ${TOKEN_TTL_SECONDS} * interval '1 second')`;
  return token;
}

/** The user a token belongs to, or null if it is unknown, expired or revoked. */
export async function authenticate(token: string): Promise<User | null> {
  const [row] = await db()<UserRow[]>`
    SELECT u.id, u.email, u.name, u.created_at
    FROM auth_tokens t JOIN users u ON u.id = t.user_id
    WHERE t.token_hash = ${hashToken(token)} AND t.expires_at > now()`;
  return row ? toUser(row) : null;
}

/** Revokes a token. Revoking an unknown token does nothing. */
export async function revokeToken(token: string): Promise<void> {
  await db()`DELETE FROM auth_tokens WHERE token_hash = ${hashToken(token)}`;
}
