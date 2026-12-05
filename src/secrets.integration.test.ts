import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { jsonRequest, login, tokenOf, uniqueEmail } from "./test/auth.ts";
import { api, type ApiResponse } from "./test/http.ts";
import {
  createOrder,
  getOrder,
  GOOD_CARD,
  oneLine,
  onSale,
  orderBody,
  payOrder,
} from "./test/orders.ts";
import { addMember, authed } from "./test/orgs.ts";
import { ledger, refund } from "./test/refunds.ts";
import { createWebhook, listDeliveries, listWebhooks, PUBLIC_URL } from "./test/webhooks.ts";

const run = promisify(execFile);

/** Keys that must never appear in any API response body. */
const FORBIDDEN_KEYS = ["password", "password_hash", "token_hash", "card_number", "secret"];

function keysOf(value: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const item of value) keysOf(item, into);
  else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      into.add(key);
      keysOf(item, into);
    }
  }
  return into;
}

describe("secrets audit", () => {
  it("never returns or logs passwords, tokens, webhook secrets or card numbers", async () => {
    const password = `pw-${randomUUID()}`;
    const email = uniqueEmail();
    const registered = await api(
      "/api/auth/register",
      jsonRequest("POST", { email, password, name: "Audit" }),
    );
    expect(registered.status).toBe(201);
    const token = tokenOf(registered.body);
    const loggedIn = await login(email, password);
    const loginToken = tokenOf(loggedIn.body);

    // Each response may only show the secret it exists to hand out.
    const responses: { name: string; response: ApiResponse; allowed?: string }[] = [];
    const record = (name: string, response: ApiResponse, allowed?: string) => {
      responses.push({ name, response, allowed });
      return response;
    };
    record("register", registered, token);
    record("login", loggedIn, loginToken);
    record("failed login", await login(email, `${password}-wrong`));
    record("me", await api("/api/me", authed(token)));

    const { owner, orgId, eventId, ticketTypeId } = await onSale({ price_cents: 1000 });
    record("add member", await addMember(orgId, owner.token, { email, role: "staff" }));
    record("members", await api(`/api/orgs/${orgId}/members`, authed(owner.token)));
    record("my orgs", await api("/api/orgs", authed(token)));

    const created = await createWebhook(orgId, owner.token, {
      url: PUBLIC_URL,
      events: ["order.paid"],
    });
    const secret = (created.body as { secret: string }).secret;
    record("create webhook", created, secret);
    const webhookId = (created.body as { webhook: { id: string } }).webhook.id;
    record("webhooks", await listWebhooks(orgId, owner.token));

    const ordered = record(
      "create order",
      await createOrder(eventId, token, oneLine(ticketTypeId, 2)),
    );
    const orderId = orderBody.parse(ordered.body).order.id;
    const paid = record("pay", await payOrder(orderId, token, { card_number: GOOD_CARD }));
    expect(paid.status).toBe(200);
    record("declined pay", await payOrder(orderId, token, { card_number: "4000000000000002" }));
    record("order", await getOrder(orderId, token));
    record("org order", await getOrder(orderId, owner.token));
    record("my orders", await api("/api/me/orders", authed(token)));
    record("my tickets", await api("/api/me/tickets", authed(token)));
    record("org orders", await api(`/api/orgs/${orgId}/orders`, authed(owner.token)));
    const tickets = (paid.body as { tickets: { id: string }[] }).tickets;
    record("refund", await refund(orgId, orderId, owner.token, { ticket_ids: [tickets[0]?.id] }));
    record("ledger", await ledger(orgId, owner.token));
    record("deliveries", await listDeliveries(orgId, webhookId, owner.token));
    record("logout", await api("/api/auth/logout", { method: "POST", ...authed(token) }));
    record("after logout", await api("/api/me", authed(token)));

    const secrets = { password, token, loginToken, secret, card: GOOD_CARD };
    for (const { name, response, allowed } of responses) {
      for (const [kind, value] of Object.entries(secrets)) {
        if (value === allowed) continue;
        expect(response.text.includes(value), `${name} leaks the ${kind}`).toBe(false);
      }
      const keys = keysOf(response.body);
      const leaked = FORBIDDEN_KEYS.filter(
        (key) => keys.has(key) && !(key === "secret" && allowed === secret),
      );
      expect(leaked, `${name} has forbidden keys`).toEqual([]);
    }

    const { stdout, stderr } = await run("docker", ["compose", "logs", "--no-color", "api"]);
    const logs = stdout + stderr;
    for (const [kind, value] of Object.entries(secrets)) {
      expect(logs.includes(value), `api logs contain the ${kind}`).toBe(false);
    }
  });
});
