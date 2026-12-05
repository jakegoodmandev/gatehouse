import { readdirSync } from "node:fs";
import { join } from "node:path";

const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Orders schema files for boot: top-level `NN-<table>.sql` files by name, then every
 * file under `functions/` by path. Functions come last because they reference tables.
 */
export function orderSchemaFiles(relativePaths: readonly string[]): string[] {
  const sql = relativePaths.filter((path) => path.endsWith(".sql"));
  const misplaced = sql.filter((path) => path.includes("/") && !path.startsWith("functions/"));
  if (misplaced.length > 0) {
    throw new Error(`schema files outside db/schema or functions/: ${misplaced.join(", ")}`);
  }
  const tables = sql.filter((path) => !path.includes("/")).toSorted(byName);
  const functions = sql.filter((path) => path.startsWith("functions/")).toSorted(byName);
  return [...tables, ...functions];
}

export function listSchemaFiles(schemaDir: string): string[] {
  const relative = readdirSync(schemaDir, { recursive: true, encoding: "utf8" });
  return orderSchemaFiles(relative.map((path) => path.split("\\").join("/"))).map((path) =>
    join(schemaDir, path),
  );
}
