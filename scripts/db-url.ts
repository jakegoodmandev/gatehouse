// Prints a connection string for the running stack's Postgres, for a local database client.
// Needs the port published: start the stack with `bun run start:dev`.
import { $ } from "bun";

const password = (await $`docker compose exec -T db cat /secrets/db-password`.text()).trim();
const published = (await $`docker compose port db 5432`.nothrow().quiet().text()).trim();

const port = published.split(":").at(-1);

if (!port || port === "0") {
  console.error("Postgres is not published to the host. Run `bun run start:dev` first.");
  process.exit(1);
}

console.log(`postgresql://gatehouse:${password}@127.0.0.1:${port}/gatehouse?sslmode=disable`);
