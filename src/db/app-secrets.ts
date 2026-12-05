import { randomBytes } from "node:crypto";
import type { Sql } from "./client.ts";

/**
 * Returns the named server secret, creating it with 32 random bytes on first use. Stored
 * in the database so it survives restarts and is discarded by `docker compose down -v`.
 */
export async function loadAppSecret(sql: Sql, name: string): Promise<Buffer> {
  await sql`
    INSERT INTO app_secrets (name, value) VALUES (${name}, ${randomBytes(32)})
    ON CONFLICT (name) DO NOTHING`;
  const [row] = await sql<{ value: Buffer }[]>`SELECT value FROM app_secrets WHERE name = ${name}`;
  if (!row) throw new Error(`app secret ${name} missing`);
  return Buffer.from(row.value);
}
