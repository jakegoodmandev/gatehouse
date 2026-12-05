import { afterEach, describe, expect, it } from "vitest";
import {
  createdOrderId,
  createOrder,
  GOOD_CARD,
  oneLine,
  onSale,
  payOrder,
} from "./test/orders.ts";
import { orgWithOwner } from "./test/orgs.ts";
import { canDeliver, expectedSignature, retryBaseSeconds, startReceiver } from "./test/receiver.ts";
import { createWebhook, listDeliveries, webhookBody } from "./test/webhooks.ts";

type Attempt = { delivery_id: string; type: string; attempt: number; status_code: number | null };

const receivers: ReturnType<typeof startReceiver>[] = [];
function receiver(...args: Parameters<typeof startReceiver>) {
  const started = startReceiver(...args);
  receivers.push(started);
  return started;
}
afterEach(async () => {
  await Promise.all(receivers.splice(0).map((r) => r.stop()));
});

async function hook(orgId: string, token: string, url: string, events = ["order.paid"]) {
  const response = await createWebhook(orgId, token, { url, events });
  if (response.status !== 201) throw new Error(`create webhook failed: ${response.status}`);
  return webhookBody.parse(response.body);
}

async function attempts(orgId: string, webhookId: string, token: string): Promise<Attempt[]> {
  const response = await listDeliveries(orgId, webhookId, token);
  expect(response.status).toBe(200);
  return (response.body as { items: Attempt[] }).items;
}

/** Polls the deliveries list until it has `count` attempts. */
async function waitForAttempts(
  orgId: string,
  webhookId: string,
  token: string,
  count: number,
  timeoutMs = 15_000,
) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const items = await attempts(orgId, webhookId, token);
    if (items.length >= count || Date.now() > deadline) return items;
    await Bun.sleep(100);
  }
}

describe.runIf(canDeliver)("webhook delivery", () => {
  it("sends a signed order.paid for a paid order, without ticket codes", async () => {
    const sale = await onSale({ price_cents: 1500 });
    const r = receiver();
    const { webhook, secret } = await hook(sale.orgId, sale.owner.token, r.url());
    const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId, 2),
    );
    const paid = await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD });
    expect(paid.status).toBe(200);

    const [received] = await r.waitFor(1);
    if (!received) throw new Error("nothing received");
    expect(received.body).toMatchObject({
      type: "order.paid",
      data: { order: { id: orderId, status: "paid", total_cents: 3000, card_last4: "4242" } },
    });
    expect(received.body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(received.body.created_at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/);
    const timestamp = received.headers.get("x-gatehouse-timestamp") ?? "";
    expect(Math.abs(Number(timestamp) - Date.now() / 1000)).toBeLessThan(30);
    expect(received.headers.get("x-gatehouse-signature")).toBe(
      expectedSignature(secret, timestamp, received.text),
    );
    expect(received.headers.get("content-type")).toContain("application/json");
    for (const ticket of (paid.body as { tickets: { code: string }[] }).tickets) {
      expect(received.text).not.toContain(ticket.code);
    }

    const listed = await waitForAttempts(sale.orgId, webhook.id, sale.owner.token, 1);
    expect(listed).toMatchObject([
      { delivery_id: received.body.id, type: "order.paid", attempt: 1, status_code: 200 },
    ]);
    expect(JSON.stringify(listed)).not.toContain(secret);
  });

  it("fires order.paid for a free order, and only to subscribed webhooks of the org", async () => {
    const sale = await onSale({ price_cents: 0 });
    const subscribed = receiver();
    const unsubscribed = receiver();
    const otherOrg = receiver();
    await hook(sale.orgId, sale.owner.token, subscribed.url());
    await hook(sale.orgId, sale.owner.token, unsubscribed.url(), ["order.refunded"]);
    const other = await orgWithOwner();
    await hook(other.orgId, other.owner.token, otherOrg.url());

    const created = await createOrder(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId));
    expect(created.status).toBe(201);
    const orderId = (created.body as { order: { id: string } }).order.id;

    const [received] = await subscribed.waitFor(1);
    expect(received?.body).toMatchObject({
      type: "order.paid",
      data: { order: { id: orderId, status: "paid" } },
    });
    await Bun.sleep(1000);
    expect(unsubscribed.received).toHaveLength(0);
    expect(otherOrg.received).toHaveLength(0);
    expect(subscribed.received).toHaveLength(1);
  });

  it("sends exactly one delivery when the same order is paid concurrently", async () => {
    const sale = await onSale({ price_cents: 1000 });
    const r = receiver();
    const second = receiver();
    await hook(sale.orgId, sale.owner.token, r.url());
    await hook(sale.orgId, sale.owner.token, second.url());
    const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId),
    );

    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD }),
      ),
    );
    expect(results.filter((res) => res.status === 200)).toHaveLength(1);

    await r.waitFor(1);
    await second.waitFor(1);
    await Bun.sleep(1500);
    expect(r.received).toHaveLength(1);
    expect(second.received).toHaveLength(1);
    // One occurrence id, shared by every webhook that receives it.
    expect(r.received[0]?.body.id).toBe(second.received[0]?.body.id);
  });

  it("never slows the request down, even when the receiver hangs", async () => {
    const sale = await onSale({ price_cents: 1000 });
    const r = receiver(async () => {
      await Bun.sleep(8000);
      return new Response("late");
    });
    await hook(sale.orgId, sale.owner.token, r.url());
    const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId),
    );

    const started = Date.now();
    expect((await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD })).status).toBe(
      200,
    );
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("treats no response within 5 seconds as a failed attempt with a null status", async () => {
    const sale = await onSale({ price_cents: 1000 });
    const r = receiver(async (request) => {
      if (r.received.length === 1) await Bun.sleep(7000);
      return new Response(null, { status: 204, headers: { "x-id": request.body.id } });
    });
    const { webhook } = await hook(sale.orgId, sale.owner.token, r.url());
    const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId),
    );
    await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD });

    const listed = await waitForAttempts(sale.orgId, webhook.id, sale.owner.token, 2, 25_000);
    expect(listed.map((a) => [a.attempt, a.status_code])).toEqual([
      [1, null],
      [2, 204],
    ]);
  }, 40_000);

  it("retries a failing receiver 5 times in all, with backoff and the same id", async () => {
    const sale = await onSale({ price_cents: 1000 });
    const r = receiver(() => new Response("nope", { status: 500 }));
    const { webhook } = await hook(sale.orgId, sale.owner.token, r.url());
    const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId),
    );
    await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD });

    const total = retryBaseSeconds * (1 + 2 + 4 + 8);
    const got = await r.waitFor(5, (total + 10) * 1000);
    await Bun.sleep(retryBaseSeconds * 16 * 1000 + 1000);
    expect(r.received).toHaveLength(5);
    expect(new Set(got.map((g) => g.body.id)).size).toBe(1);
    expect(new Set(got.map((g) => g.text)).size).toBe(1);
    for (let n = 1; n < 5; n++) {
      const gap = (got[n]?.at ?? 0) - (got[n - 1]?.at ?? 0);
      expect(gap).toBeGreaterThanOrEqual(retryBaseSeconds * 2 ** (n - 1) * 1000 - 100);
    }
    const listed = await attempts(sale.orgId, webhook.id, sale.owner.token);
    expect(listed.map((a) => [a.attempt, a.status_code])).toEqual(
      [1, 2, 3, 4, 5].map((n) => [n, 500]),
    );
  }, 120_000);

  it("doesn't follow redirects and counts them as failures", async () => {
    const sale = await onSale({ price_cents: 1000 });
    const target = receiver();
    const r = receiver(() =>
      r.received.length === 1
        ? new Response(null, { status: 302, headers: { location: target.url() } })
        : new Response("ok"),
    );
    const { webhook } = await hook(sale.orgId, sale.owner.token, r.url());
    const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId),
    );
    await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD });

    const listed = await waitForAttempts(
      sale.orgId,
      webhook.id,
      sale.owner.token,
      2,
      retryBaseSeconds * 1000 + 10_000,
    );
    expect(listed.map((a) => a.status_code)).toEqual([302, 200]);
    expect(target.received).toHaveLength(0);
  }, 30_000);

  it("fails attempts to a host that can't be reached safely, with a null status", async () => {
    const sale = await onSale({ price_cents: 1000 });
    // Unresolvable now, so accepted at registration; every attempt checks again.
    const created = await createWebhook(sale.orgId, sale.owner.token, {
      url: "http://gatehouse-nowhere.invalid/hook",
      events: ["order.paid"],
    });
    expect(created.status).toBe(201);
    const { webhook } = webhookBody.parse(created.body);
    const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId),
    );
    await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD });

    const listed = await waitForAttempts(sale.orgId, webhook.id, sale.owner.token, 1);
    expect(listed[0]).toMatchObject({ attempt: 1, status_code: null, type: "order.paid" });
  });
});
