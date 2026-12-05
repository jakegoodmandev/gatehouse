/**
 * Holds an order row lock from a direct database session (via `docker compose exec`, the
 * stack under test) for `seconds`, without changing the row. Resolves once the lock is
 * held; `released` settles when the session commits.
 */
export async function holdOrderRowLock(orderId: string, seconds: number) {
  if (!/^[0-9a-f-]{36}$/.test(orderId)) throw new Error("expected an order uuid");
  const sql =
    `BEGIN;\nSELECT 'locked' FROM orders WHERE id = '${orderId}' FOR UPDATE;\n` +
    `SELECT pg_sleep(${seconds});\nCOMMIT;\n`;
  const psql = Bun.spawn(
    ["docker", "compose", "exec", "-T", "db", "psql", "-U", "gatehouse", "-d", "gatehouse", "-At"],
    { stdin: new Blob([sql]), stdout: "pipe", stderr: "pipe" },
  );

  const reader = psql.stdout.getReader();
  const decoder = new TextDecoder();
  let output = "";
  while (!output.includes("locked")) {
    const { done, value } = await reader.read();
    if (done) throw new Error(`row lock not taken: ${output} ${await psql.stderr.text()}`);
    output += decoder.decode(value);
  }
  reader.releaseLock();

  return { released: psql.exited };
}
