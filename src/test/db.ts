import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/**
 * Runs SQL in this stack's database through `docker compose exec`, for states the API
 * can't reach yet. Interpolate only values the API returned, such as ids.
 */
export async function psql(sql: string): Promise<string> {
  const { stdout } = await run("docker", [
    "compose",
    "exec",
    "-T",
    "db",
    "psql",
    "-U",
    "gatehouse",
    "-d",
    "gatehouse",
    "-v",
    "ON_ERROR_STOP=1",
    "-qtA",
    "-c",
    sql,
  ]);
  return stdout.trim();
}
