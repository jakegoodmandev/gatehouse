/**
 * Seeds the scored data size through the API, then runs a load test against the routes the
 * spec scores (SPEC.md "Non-functional"): 50 concurrent clients, p95 under 500 ms.
 *
 *   bun scripts/load-test.ts            # seed (or reuse .load-seed.json for this URL), then load
 *   SEED_ONLY=1 bun scripts/load-test.ts
 *   RESEED=1 DURATION_S=30 CLIENTS=50 bun scripts/load-test.ts
 *
 * Seed: one org with 100 published events, each with one ticket type; 5,000 paid orders of
 * 2 tickets each, so 10,000 tickets and 5,000 payment ledger entries. Routes that aren't on
 * this branch yet (404 `Route not found.`) are reported and skipped.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const BASE = (process.env.GATEHOUSE_URL ?? "http://localhost:8080").replace(/\/$/, "");
const CLIENTS = Number(process.env.CLIENTS ?? 50);
const DURATION_S = Number(process.env.DURATION_S ?? 20);
const SEED_FILE = ".load-seed.json";
const EVENTS = 100;
const ORDERS = 5000;
const BUYERS = 50;
const P95_TARGET_MS = 500;

type Seed = {
  base: string;
  orgId: string;
  ownerToken: string;
  buyers: string[];
  events: { id: string; ticketTypeId: string }[];
  orders: { id: string; buyer: number }[];
};

async function call(method: string, path: string, body?: unknown, token?: string) {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;
  if (method === "POST" && path.endsWith("/orders"))
    headers["idempotency-key"] = crypto.randomUUID();
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? (JSON.parse(text) as Record<string, any>) : {} };
}

async function must(method: string, path: string, body?: unknown, token?: string) {
  const response = await call(method, path, body, token);
  if (response.status >= 300) {
    throw new Error(`${method} ${path} -> ${response.status} ${JSON.stringify(response.body)}`);
  }
  return response.body;
}

/** Runs `task` for 0..count-1 with at most `width` in flight. */
async function pool(count: number, width: number, task: (i: number) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: width }, async () => {
      while (next < count) await task(next++);
    }),
  );
}

async function register(name: string): Promise<string> {
  const email = `load-${crypto.randomUUID()}@example.com`;
  const body = await must("POST", "/api/auth/register", {
    email,
    password: "load-test-password",
    name,
  });
  return body.token as string;
}

async function seed(): Promise<Seed> {
  const started = performance.now();
  const ownerToken = await register("Load Owner");
  const slug = `load-${crypto.randomUUID().slice(0, 8)}`;
  const org = await must("POST", "/api/orgs", { name: "Load Org", slug }, ownerToken);
  const orgId = org.org.id as string;

  const events: Seed["events"] = [];
  await pool(EVENTS, 10, async (i) => {
    const event = await must(
      "POST",
      `/api/orgs/${orgId}/events`,
      {
        title: `Load event ${i}`,
        description: "Seeded for the load test.",
        timezone: "America/New_York",
        starts_at_local: "2030-06-01T19:00:00",
        ends_at_local: "2030-06-01T23:00:00",
      },
      ownerToken,
    );
    const eventId = event.event.id as string;
    const ticketType = await must(
      "POST",
      `/api/orgs/${orgId}/events/${eventId}/ticket-types`,
      { name: "General", price_cents: 1500, quantity: 100_000 },
      ownerToken,
    );
    await must("POST", `/api/orgs/${orgId}/events/${eventId}/publish`, undefined, ownerToken);
    events.push({ id: eventId, ticketTypeId: ticketType.ticket_type.id as string });
  });

  const buyers: string[] = [];
  await pool(BUYERS, 10, async (i) => {
    buyers.push(await register(`Buyer ${i}`));
  });

  const orders: Seed["orders"] = [];
  await pool(ORDERS, CLIENTS, async (i) => {
    const event = events[i % events.length]!;
    const buyer = i % buyers.length;
    const token = buyers[buyer]!;
    const created = await must(
      "POST",
      `/api/events/${event.id}/orders`,
      { items: [{ ticket_type_id: event.ticketTypeId, quantity: 2 }] },
      token,
    );
    const orderId = created.order.id as string;
    await must("POST", `/api/orders/${orderId}/pay`, { card_number: "4242424242424242" }, token);
    orders.push({ id: orderId, buyer });
    if ((i + 1) % 1000 === 0) console.log(`  seeded ${i + 1} orders`);
  });

  console.log(`seeded in ${((performance.now() - started) / 1000).toFixed(1)}s`);
  return { base: BASE, orgId, ownerToken, buyers, events, orders };
}

function loadSeed(): Seed | null {
  if (process.env.RESEED || !existsSync(SEED_FILE)) return null;
  const seed = JSON.parse(readFileSync(SEED_FILE, "utf8")) as Seed;
  return seed.base === BASE ? seed : null;
}

type Probe = { name: string; request: () => Promise<number> };

const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;

function probes(seed: Seed): Probe[] {
  const { orgId, ownerToken } = seed;
  const get = (path: string, token?: string) => async () =>
    (await call("GET", path, undefined, token)).status;
  return [
    { name: "GET /api/events", request: get("/api/events") },
    { name: "GET /api/events/:id", request: () => get(`/api/events/${pick(seed.events).id}`)() },
    {
      name: "GET /api/orders/:id",
      request: () => {
        const order = pick(seed.orders);
        return get(`/api/orders/${order.id}`, seed.buyers[order.buyer])();
      },
    },
    { name: "GET /api/orgs/:org/orders", request: get(`/api/orgs/${orgId}/orders`, ownerToken) },
    {
      name: "GET /api/orgs/:org/events/:id/attendees",
      request: () =>
        get(`/api/orgs/${orgId}/events/${pick(seed.events).id}/attendees`, ownerToken)(),
    },
    { name: "GET /api/orgs/:org/ledger", request: get(`/api/orgs/${orgId}/ledger`, ownerToken) },
    {
      name: "POST /api/events/:id/orders",
      request: async () => {
        const event = pick(seed.events);
        const response = await call(
          "POST",
          `/api/events/${event.id}/orders`,
          { items: [{ ticket_type_id: event.ticketTypeId, quantity: 1 }] },
          pick(seed.buyers),
        );
        return response.status;
      },
    },
  ];
}

const percentile = (sorted: number[], p: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;

async function run(seed: Seed): Promise<boolean> {
  const all = probes(seed);
  const live: Probe[] = [];
  for (const probe of all) {
    const status = await probe.request();
    if (status === 404 && probe.name.includes("/api/orgs/:org/")) {
      console.log(`skip ${probe.name}: not on this branch (404)`);
    } else live.push(probe);
  }

  const samples = new Map<string, { ms: number[]; errors: Map<number, number> }>();
  for (const probe of live) samples.set(probe.name, { ms: [], errors: new Map() });
  const deadline = performance.now() + DURATION_S * 1000;
  let turn = 0;
  await Promise.all(
    Array.from({ length: CLIENTS }, async () => {
      while (performance.now() < deadline) {
        const probe = live[turn++ % live.length]!;
        const sample = samples.get(probe.name)!;
        const started = performance.now();
        const status = await probe.request();
        sample.ms.push(performance.now() - started);
        if (status >= 400) sample.errors.set(status, (sample.errors.get(status) ?? 0) + 1);
      }
    }),
  );

  let ok = true;
  console.log(`\n${CLIENTS} clients, ${DURATION_S}s\n`);
  console.log(
    "route".padEnd(42),
    "n".padStart(6),
    "p50".padStart(7),
    "p95".padStart(7),
    "max".padStart(7),
    " errors",
  );
  for (const [name, sample] of samples) {
    const sorted = sample.ms.toSorted((a, b) => a - b);
    const p95 = percentile(sorted, 95);
    if (p95 >= P95_TARGET_MS || sample.errors.size > 0) ok = false;
    console.log(
      name.padEnd(42),
      String(sorted.length).padStart(6),
      percentile(sorted, 50).toFixed(0).padStart(7),
      p95.toFixed(0).padStart(7),
      (sorted.at(-1) ?? 0).toFixed(0).padStart(7),
      ` ${JSON.stringify(Object.fromEntries(sample.errors))}`,
    );
  }
  console.log(ok ? "\nPASS: every p95 under 500 ms, no errors" : "\nFAIL");
  return ok;
}

let seedData = loadSeed();
if (!seedData) {
  seedData = await seed();
  writeFileSync(SEED_FILE, JSON.stringify(seedData));
}
if (!process.env.SEED_ONLY) process.exit((await run(seedData)) ? 0 : 1);
