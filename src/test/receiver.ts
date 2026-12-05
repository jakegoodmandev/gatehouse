import { createHmac } from "node:crypto";

/** One request the receiver got. */
export type Received = {
  at: number;
  headers: Headers;
  text: string;
  body: { id: string; type: string; created_at: string; data: Record<string, unknown> };
};

/**
 * Webhook deliveries need a stack that can reach this process: start it with
 * `WEBHOOK_ALLOWED_HOSTS=host.docker.internal` (and a short `WEBHOOK_RETRY_BASE_SECONDS`)
 * and run the tests with the same variables.
 */
export const RECEIVER_HOST = "host.docker.internal";
export const canDeliver = (process.env.WEBHOOK_ALLOWED_HOSTS ?? "")
  .toLowerCase()
  .split(",")
  .map((host) => host.trim())
  .includes(RECEIVER_HOST);
export const retryBaseSeconds = Number(process.env.WEBHOOK_RETRY_BASE_SECONDS ?? 2);

/**
 * An HTTP receiver on the host. `respond` picks each response (default 200). `url(path)`
 * is how the API container reaches it.
 */
export function startReceiver(
  respond: (request: Received) => Response | Promise<Response> = () => new Response("ok"),
) {
  const received: Received[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: "0.0.0.0",
    async fetch(request) {
      const text = await request.text();
      const entry: Received = {
        at: Date.now(),
        headers: request.headers,
        text,
        body: JSON.parse(text),
      };
      received.push(entry);
      return respond(entry);
    },
  });
  return {
    received,
    url: (path = "/hook") => `http://${RECEIVER_HOST}:${server.port}${path}`,
    stop: () => server.stop(true),
    /** Waits until `count` requests arrived, or throws after `timeoutMs`. */
    async waitFor(count: number, timeoutMs = 10_000): Promise<Received[]> {
      const deadline = Date.now() + timeoutMs;
      while (received.length < count) {
        if (Date.now() > deadline) throw new Error(`received ${received.length} of ${count}`);
        await Bun.sleep(50);
      }
      return received;
    },
  };
}

/** The expected `X-Gatehouse-Signature` for a request. */
export const expectedSignature = (secret: string, timestamp: string, body: string) =>
  `sha256=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
