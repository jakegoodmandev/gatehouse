import { z } from "zod";

const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);

const envSchema = z.object({
  PORT: positiveInt(8080),
  DATABASE_HOST: z.string().min(1),
  DATABASE_PORT: positiveInt(5432),
  DATABASE_NAME: z.string().min(1),
  DATABASE_USER: z.string().min(1),
  /** Path to a file holding the database password, generated at first boot. */
  DATABASE_PASSWORD_FILE: z.string().min(1),
  ORDER_HOLD_SECONDS: positiveInt(600),
  WEBHOOK_RETRY_BASE_SECONDS: z.coerce.number().nonnegative().default(2),
  WEBHOOK_ALLOWED_HOSTS: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((host) => host.trim().toLowerCase())
        .filter((host) => host !== ""),
    ),
});

export type Config = z.infer<typeof envSchema>;

/** Reads the app's configuration from environment variables. Throws on invalid values. */
export function parseConfig(env: Record<string, string | undefined>): Config {
  return envSchema.parse(env);
}

let cached: Config | undefined;

export function config(): Config {
  cached ??= parseConfig(process.env);
  return cached;
}
