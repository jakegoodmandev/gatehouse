import type { LookupFunction } from "node:net";
import { createHmac } from "node:crypto";
import http from "node:http";
import https from "node:https";
import { hostOf, parseWebhookUrl, type Resolution, resolveHost } from "./destination.ts";

/** No response within this long is a failed Delivery Attempt (SPEC "Delivery"). */
export const ATTEMPT_TIMEOUT_MS = 5000;

/** `sha256=<hex>`: HMAC-SHA256 of `timestamp + "." + body`, keyed with the Webhook secret. */
export function signature(secret: string, timestamp: number, body: string): string {
  return `sha256=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
}

/**
 * Resolves the host at connect time and refuses blocked addresses, so the address checked
 * is the address connected to: a DNS answer that changes after registration (rebinding)
 * can't reach a private address. Hosts in `WEBHOOK_ALLOWED_HOSTS` are resolved unchecked.
 */
const guardedLookup: LookupFunction = (hostname, options, callback) => {
  const fail = (message: string, code: string) =>
    callback(Object.assign(new Error(message), { code }), "", 0);
  void (async () => {
    let resolution: Resolution;
    try {
      resolution = await resolveHost(hostname.toLowerCase());
    } catch {
      fail("webhook host lookup failed", "ENOTFOUND");
      return;
    }
    if (!resolution.ok) {
      fail(`webhook host ${resolution.reason}`, "EBLOCKED");
      return;
    }
    if (options.all) {
      callback(null, resolution.addresses);
      return;
    }
    const wanted = options.family === 6 || options.family === 4 ? options.family : 0;
    const first =
      resolution.addresses.find((entry) => wanted === 0 || entry.family === wanted) ??
      resolution.addresses[0];
    if (!first) {
      fail("webhook host unresolved", "ENOTFOUND");
      return;
    }
    callback(null, first.address, first.family);
  })();
};

/**
 * Makes one Delivery Attempt: a signed `POST` of `body` to `url`. Returns the response
 * status, or null when there was no response: a blocked or unresolvable host, a
 * connection error, or no response headers within 5 seconds. Redirects are not followed.
 * Never throws.
 */
export async function sendAttempt(
  url: string,
  secret: string,
  body: string,
): Promise<number | null> {
  const parsed = parseWebhookUrl(url);
  if (!parsed) return null;
  // IP literals never reach the lookup, so they are checked here.
  const resolution = await resolveHost(hostOf(parsed));
  if (!resolution.ok) return null;

  const timestamp = Math.floor(Date.now() / 1000);
  const client = parsed.protocol === "https:" ? https : http;
  return new Promise<number | null>((resolve) => {
    let settled = false;
    const settle = (status: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      request.destroy();
      resolve(status);
    };
    const request = client.request(
      parsed,
      {
        method: "POST",
        agent: false,
        lookup: guardedLookup,
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(body),
          "user-agent": "Gatehouse-Webhooks/1",
          "x-gatehouse-timestamp": String(timestamp),
          "x-gatehouse-signature": signature(secret, timestamp, body),
        },
      },
      (response) => {
        response.resume();
        settle(response.statusCode ?? null);
      },
    );
    const timer = setTimeout(() => settle(null), ATTEMPT_TIMEOUT_MS);
    request.on("error", () => settle(null));
    request.end(body);
  });
}
