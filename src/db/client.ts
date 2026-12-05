import { readFileSync } from "node:fs";
import postgres from "postgres";
import { config } from "../config.ts";

export type Sql = postgres.Sql;

let instance: Sql | undefined;

/** The shared connection pool. Timestamps come back as `Date`, money as `number`. */
export function db(): Sql {
  if (instance) return instance;
  const env = config();
  instance = postgres({
    host: env.DATABASE_HOST,
    port: env.DATABASE_PORT,
    database: env.DATABASE_NAME,
    username: env.DATABASE_USER,
    password: readFileSync(env.DATABASE_PASSWORD_FILE, "utf8").trim(),
    max: 20,
    onnotice: () => {},
    // Read by plpgsql that creates orders (Promotion: db/schema/functions/waitlist.sql).
    connection: { "gatehouse.order_hold_seconds": String(env.ORDER_HOLD_SECONDS) },
    types: {
      // bigint (e.g. COUNT, or SUM of an integer cents column) as a JS number. SUM of a
      // bigint column is numeric: cast it with ::bigint. Never silently lose precision.
      bigint: {
        to: 20,
        from: [20],
        serialize: (value: number) => String(value),
        parse: (value: string) => {
          const parsed = Number(value);
          if (!Number.isSafeInteger(parsed)) throw new Error("bigint exceeds 2^53");
          return parsed;
        },
      },
    },
  });
  return instance;
}
