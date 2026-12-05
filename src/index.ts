import { join } from "node:path";
import { createApp } from "./app.ts";
import { config } from "./config.ts";
import { loadAppSecret } from "./db/app-secrets.ts";
import { db } from "./db/client.ts";
import { applySchema, waitForDatabase } from "./db/migrate.ts";
import { purgeStaleAuthRows } from "./lib/auth/login.ts";
import { warmDummyHash } from "./lib/auth/passwords.ts";
import { setCursorKey } from "./lib/pagination.ts";
import { startDeliveryWorker } from "./lib/webhooks/worker.ts";

const env = config();
const sql = db();
await waitForDatabase(sql);
await applySchema(sql, join(import.meta.dir, "..", "db", "schema"));
setCursorKey(await loadAppSecret(sql, "pagination_cursor_key"));
await warmDummyHash();

const purgeTimer = setInterval(() => {
  purgeStaleAuthRows().catch((error: unknown) => {
    const name = error instanceof Error ? error.name : typeof error;
    console.error(JSON.stringify({ level: "error", msg: "auth_purge_failed", error: name }));
  });
}, 60_000);

const deliveryWorker = startDeliveryWorker();

const app = createApp();
const server = Bun.serve({ port: env.PORT, fetch: app.fetch });
console.log(JSON.stringify({ level: "info", msg: "listening", port: server.port }));

async function shutdown(): Promise<void> {
  clearInterval(purgeTimer);
  await server.stop();
  await deliveryWorker.stop();
  await sql.end({ timeout: 5 });
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
