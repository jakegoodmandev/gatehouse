import { readFileSync } from "node:fs";
import type { Sql } from "./client.ts";
import { listSchemaFiles } from "./schema-files.ts";

const MIGRATION_LOCK = 7_355_608;

/**
 * Applies the declarative schema in `schemaDir` in one transaction. Every file must be
 * idempotent (`IF NOT EXISTS`, `CREATE OR REPLACE`), because all of them run on every boot.
 */
export async function applySchema(sql: Sql, schemaDir: string): Promise<void> {
  const files = listSchemaFiles(schemaDir);
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(${MIGRATION_LOCK})`;
    for (const file of files) {
      await tx.unsafe(readFileSync(file, "utf8"));
    }
  });
}

/** Waits until Postgres accepts queries, for up to `timeoutMs`. */
export async function waitForDatabase(sql: Sql, timeoutMs = 45_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      await sql`SELECT 1`;
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await Bun.sleep(500);
    }
  }
}
