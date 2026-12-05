import { db } from "../../db/client.ts";
import { hashPassword } from "./passwords.ts";
import { issueToken } from "./tokens.ts";
import { toUser, type User, type UserRow } from "./users.ts";

export type RegisterInput = { email: string; password: string; name: string };
export type RegisterResult =
  { ok: true; user: User; token: string } | { ok: false; code: "email_taken" };

/** Creates a user and signs them in. `email` must already be lowercase. */
export async function register(input: RegisterInput): Promise<RegisterResult> {
  const passwordHash = await hashPassword(input.password);
  // The unique index decides concurrent registrations for the same email.
  const [row] = await db()<UserRow[]>`
    INSERT INTO users (email, name, password_hash)
    VALUES (${input.email}, ${input.name}, ${passwordHash})
    ON CONFLICT (email) DO NOTHING
    RETURNING id, email, name, created_at`;
  if (!row) return { ok: false, code: "email_taken" };
  return { ok: true, user: toUser(row), token: await issueToken(row.id) };
}
