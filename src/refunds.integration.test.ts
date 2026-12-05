import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { registeredUser } from "./test/auth.ts";
import {
  createdOrderId,
  createOrder,
  getOrder,
  newKey,
  oneLine,
  onSale,
  orderBody,
  remainingOf,
} from "./test/orders.ts";
import { addMember } from "./test/orgs.ts";
import { canDeliver, startReceiver } from "./test/receiver.ts";
import {
  idsOf,
  ledger,
  ledgerBody,
  paidOrder,
  paidSale,
  refund,
  refundBody,
} from "./test/refunds.ts";
import { createWebhook, webhookBody } from "./test/webhooks.ts";

async function ticketStatuses(orderId: string, token: string) {
  const response = await getOrder(orderId, token);
  return orderBody.parse(response.body).tickets.map((t) => [t.id, t.status] as const);
}

async function refundEntries(orgId: string, token: string) {
  const body = ledgerBody.parse((await ledger(orgId, token)).body);
  return body.items.filter((entry) => entry.type === "refund");
}

describe("POST /orgs/{orgId}/orders/{orderId}/refunds", () => {
  it("voids the given tickets, releases their units and partially refunds the order", async () => {
    const sale = await paidSale({ price_cents: 1500 }, 3);
    const [first, second, third] = idsOf(sale.tickets);
    expect(await remainingOf(sale.eventId, sale.ticketTypeId)).toBe(7);

    const response = await refund(sale.orgId, sale.order.id, sale.owner.token, {
      ticket_ids: [first, second],
    });

    expect(response.status).toBe(201);
    const { refund: created, order } = refundBody.parse(response.body);
    expect(created).toMatchObject({ order_id: sale.order.id, amount_cents: 3000 });
    expect(created.ticket_ids).toEqual([first, second]);
    expect(created.created_at).toMatch(/Z$/);
    expect(order).toMatchObject({ id: sale.order.id, status: "partially_refunded" });
    expect(await ticketStatuses(sale.order.id, sale.buyer.token)).toEqual(
      expect.arrayContaining([
        [first, "void"],
        [second, "void"],
        [third, "valid"],
      ]),
    );
    expect(await remainingOf(sale.eventId, sale.ticketTypeId)).toBe(9);
    expect(JSON.stringify(response.body)).not.toContain(sale.tickets[0]?.code);
  });

  it("refunds the order fully once every ticket is void, and then refuses it", async () => {
    const sale = await paidSale({}, 2);
    const [first, second] = idsOf(sale.tickets);

    const partial = await refund(sale.orgId, sale.order.id, sale.owner.token, {
      ticket_ids: [first],
    });
    expect(refundBody.parse(partial.body).order.status).toBe("partially_refunded");
    const full = await refund(sale.orgId, sale.order.id, sale.owner.token, {
      ticket_ids: [second],
    });
    expect(full.status).toBe(201);
    expect(refundBody.parse(full.body).order.status).toBe("refunded");

    const again = await refund(sale.orgId, sale.order.id, sale.owner.token, {
      ticket_ids: [second],
    });
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ error: { code: "invalid_order_state" } });
  });

  it("is 400, not 409, for ids that aren't the tickets of an unpaid or refunded order", async () => {
    const sale = await onSale();
    const other = await paidOrder(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId));
    const pendingId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId),
    );
    const refunded = await paidOrder(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId));
    const full = await refund(sale.orgId, refunded.order.id, sale.owner.token, {
      ticket_ids: idsOf(refunded.tickets),
    });
    expect(full.status).toBe(201);

    for (const [orderId, ticket_ids] of [
      [pendingId, idsOf(other.tickets)],
      [pendingId, []],
      [pendingId, ["bad"]],
      [refunded.order.id, [randomUUID()]],
      [refunded.order.id, idsOf(other.tickets)],
    ] as const) {
      const response = await refund(sale.orgId, orderId, sale.owner.token, { ticket_ids });
      expect({ ticket_ids, status: response.status }).toEqual({ ticket_ids, status: 400 });
      expect(response.body).toMatchObject({ error: { code: "validation_error" } });
    }
    expect(await refundEntries(sale.orgId, sale.owner.token)).toHaveLength(1);
  });

  it("is 400 for a ticket of another order, and refunds nothing", async () => {
    const sale = await paidSale({}, 2);
    const other = await paidOrder(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId));
    const [mine] = idsOf(sale.tickets);

    for (const ticket_ids of [
      [mine, other.tickets[0]?.id],
      [mine, randomUUID()],
      [mine, "nope"],
    ]) {
      const response = await refund(sale.orgId, sale.order.id, sale.owner.token, { ticket_ids });
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: { code: "validation_error" } });
    }
    expect((await ticketStatuses(sale.order.id, sale.buyer.token)).map(([, s]) => s)).toEqual([
      "valid",
      "valid",
    ]);
    expect(await refundEntries(sale.orgId, sale.owner.token)).toEqual([]);
  });

  it("is 409 already_refunded for a void ticket, and refunds nothing", async () => {
    const sale = await paidSale({}, 3);
    const [first, second] = idsOf(sale.tickets);
    await refund(sale.orgId, sale.order.id, sale.owner.token, { ticket_ids: [first] });

    const response = await refund(sale.orgId, sale.order.id, sale.owner.token, {
      ticket_ids: [second, first],
    });

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ error: { code: "already_refunded" } });
    expect(await ticketStatuses(sale.order.id, sale.buyer.token)).toEqual(
      expect.arrayContaining([[second, "valid"]]),
    );
    expect(await refundEntries(sale.orgId, sale.owner.token)).toHaveLength(1);
  });

  it("refunds $0 tickets with a 0-cent refund entry", async () => {
    const sale = await paidSale({ price_cents: 0 }, 2);
    expect(sale.order.status).toBe("paid");

    const response = await refund(sale.orgId, sale.order.id, sale.owner.token, {
      ticket_ids: idsOf(sale.tickets),
    });

    expect(response.status).toBe(201);
    expect(refundBody.parse(response.body)).toMatchObject({
      refund: { amount_cents: 0 },
      order: { status: "refunded" },
    });
    expect(await refundEntries(sale.orgId, sale.owner.token)).toMatchObject([
      { order_id: sale.order.id, amount_cents: 0 },
    ]);
    expect(await remainingOf(sale.eventId, sale.ticketTypeId)).toBe(10);
  });

  it("refunds more than 1000 tickets in one request", async () => {
    const sale = await onSale(
      { price_cents: 1, quantity: 600, max_per_order: 1000 },
      { price_cents: 2, quantity: 600, max_per_order: 1000 },
    );
    const [first, second] = sale.ticketTypeIds;
    const paid = await paidOrder(sale.eventId, sale.buyer.token, {
      items: [
        { ticket_type_id: first, quantity: 600 },
        { ticket_type_id: second, quantity: 600 },
      ],
    });
    expect(paid.tickets).toHaveLength(1200);

    const response = await refund(sale.orgId, paid.order.id, sale.owner.token, {
      ticket_ids: idsOf(paid.tickets),
    });

    expect(response.status).toBe(201);
    expect(refundBody.parse(response.body)).toMatchObject({
      refund: { amount_cents: 1800 },
      order: { status: "refunded" },
    });
    expect(await remainingOf(sale.eventId, sale.ticketTypeId)).toBe(600);
  });

  it("treats a repeated ticket id as one ticket", async () => {
    const sale = await paidSale({ price_cents: 700 }, 2);
    const [first] = idsOf(sale.tickets);

    const response = await refund(sale.orgId, sale.order.id, sale.owner.token, {
      ticket_ids: [first, first],
    });

    expect(response.status).toBe(201);
    expect(refundBody.parse(response.body).refund).toMatchObject({
      amount_cents: 700,
      ticket_ids: [first],
    });
  });

  it("rejects a malformed body with 400", async () => {
    const sale = await paidSale({}, 1);
    for (const body of [{}, { ticket_ids: "x" }, { ticket_ids: [1] }, { ticket_ids: [] }, null]) {
      const response = await refund(sale.orgId, sale.order.id, sale.owner.token, body);
      expect({ body, status: response.status }).toEqual({ body, status: 400 });
      expect(response.body).toMatchObject({ error: { code: "validation_error" } });
    }
  });

  describe("access", () => {
    it("is 401 without a token", async () => {
      const sale = await paidSale({}, 1);
      const response = await refund(sale.orgId, sale.order.id, null, {
        ticket_ids: idsOf(sale.tickets),
      });
      expect(response.status).toBe(401);
    });

    it("is 404 for a non-member, an unknown order, or another org's order", async () => {
      const sale = await paidSale({}, 1);
      const elsewhere = await paidSale({}, 1);
      const body = { ticket_ids: idsOf(sale.tickets) };

      const outsider = await refund(sale.orgId, sale.order.id, sale.buyer.token, body);
      const unknown = await refund(sale.orgId, randomUUID(), sale.owner.token, body);
      const malformed = await refund(sale.orgId, "not-an-id", sale.owner.token, body);
      const crossTenant = await refund(sale.orgId, elsewhere.order.id, sale.owner.token, {
        ticket_ids: idsOf(elsewhere.tickets),
      });

      for (const response of [outsider, unknown, malformed, crossTenant]) {
        expect(response.status).toBe(404);
        expect(response.body).toMatchObject({ error: { code: "not_found" } });
      }
      expect(await refundEntries(elsewhere.orgId, elsewhere.owner.token)).toEqual([]);
    });

    it("is 403 for staff, before the body or key is checked", async () => {
      const sale = await paidSale({}, 1);
      const staff = await registeredUser("Staff");
      await addMember(sale.orgId, sale.owner.token, { email: staff.email, role: "staff" });

      const valid = await refund(sale.orgId, sale.order.id, staff.token, {
        ticket_ids: idsOf(sale.tickets),
      });
      const invalid = await refund(sale.orgId, sale.order.id, staff.token, { nope: 1 }, null);

      for (const response of [valid, invalid]) {
        expect(response.status).toBe(403);
        expect(response.body).toMatchObject({ error: { code: "forbidden" } });
      }
    });
  });

  describe("Idempotency-Key", () => {
    it("is required", async () => {
      const sale = await paidSale({}, 1);
      for (const key of [null, "", "é", "x".repeat(256)]) {
        const response = await refund(
          sale.orgId,
          sale.order.id,
          sale.owner.token,
          { ticket_ids: idsOf(sale.tickets) },
          key,
        );
        expect(response.status).toBe(400);
        expect(response.body).toMatchObject({ error: { code: "validation_error" } });
      }
    });

    it("replays the original response byte for byte and never refunds twice", async () => {
      const sale = await paidSale({}, 3);
      const [first, second] = idsOf(sale.tickets);
      const key = newKey();

      const original = await refund(
        sale.orgId,
        sale.order.id,
        sale.owner.token,
        { ticket_ids: [first, second] },
        key,
      );
      const replay = await refund(
        sale.orgId,
        sale.order.id,
        sale.owner.token,
        { ticket_ids: [second, first] },
        key,
      );

      expect(original.status).toBe(201);
      expect(replay.status).toBe(201);
      expect(replay.text).toBe(original.text);
      expect(await refundEntries(sale.orgId, sale.owner.token)).toHaveLength(1);
    });

    it("is 409 idempotency_conflict for other tickets or another order", async () => {
      const sale = await paidSale({}, 3);
      const other = await paidOrder(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId));
      const [first, second] = idsOf(sale.tickets);
      const key = newKey();
      await refund(sale.orgId, sale.order.id, sale.owner.token, { ticket_ids: [first] }, key);

      const otherTickets = await refund(
        sale.orgId,
        sale.order.id,
        sale.owner.token,
        { ticket_ids: [second] },
        key,
      );
      const otherOrder = await refund(
        sale.orgId,
        other.order.id,
        sale.owner.token,
        { ticket_ids: idsOf(other.tickets) },
        key,
      );

      for (const response of [otherTickets, otherOrder]) {
        expect(response.status).toBe(409);
        expect(response.body).toMatchObject({ error: { code: "idempotency_conflict" } });
      }
      expect(await refundEntries(sale.orgId, sale.owner.token)).toHaveLength(1);
    });

    it("isn't used up by a failed request, and is separate from order keys", async () => {
      const sale = await paidSale({}, 1);
      const key = newKey();
      const created = await createOrder(
        sale.eventId,
        sale.buyer.token,
        oneLine(sale.ticketTypeId),
        key,
      );
      expect(created.status).toBe(201);

      const failed = await refund(
        sale.orgId,
        sale.order.id,
        sale.owner.token,
        { ticket_ids: [randomUUID()] },
        key,
      );
      expect(failed.status).toBe(400);
      const succeeded = await refund(
        sale.orgId,
        sale.order.id,
        sale.owner.token,
        { ticket_ids: idsOf(sale.tickets) },
        key,
      );
      expect(succeeded.status).toBe(201);
      // The order key is untouched by the refund endpoint.
      const orderReplay = await createOrder(
        sale.eventId,
        sale.buyer.token,
        oneLine(sale.ticketTypeId),
        key,
      );
      expect(orderReplay.text).toBe(created.text);
    });

    it("refunds once for concurrent requests with the same key", async () => {
      const sale = await paidSale({}, 2);
      const key = newKey();
      const body = { ticket_ids: idsOf(sale.tickets) };

      const responses = await Promise.all(
        Array.from({ length: 10 }, () =>
          refund(sale.orgId, sale.order.id, sale.owner.token, body, key),
        ),
      );

      expect(responses.map((r) => r.status)).toEqual(Array(10).fill(201));
      expect(new Set(responses.map((r) => r.text)).size).toBe(1);
      expect(await refundEntries(sale.orgId, sale.owner.token)).toHaveLength(1);
      expect(await remainingOf(sale.eventId, sale.ticketTypeId)).toBe(10);
    });
  });

  it("refunds a ticket once when different keys race for it", async () => {
    const sale = await paidSale({ price_cents: 1200 }, 3);
    const [first] = idsOf(sale.tickets);

    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        refund(sale.orgId, sale.order.id, sale.owner.token, { ticket_ids: [first] }),
      ),
    );

    const statuses = responses.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(9);
    for (const response of responses.filter((r) => r.status === 409)) {
      expect(response.body).toMatchObject({ error: { code: "already_refunded" } });
    }
    expect(await refundEntries(sale.orgId, sale.owner.token)).toMatchObject([
      { amount_cents: 1200 },
    ]);
    expect(await remainingOf(sale.eventId, sale.ticketTypeId)).toBe(8);
  });
});

const receivers: ReturnType<typeof startReceiver>[] = [];
afterEach(async () => {
  await Promise.all(receivers.splice(0).map((r) => r.stop()));
});

describe.runIf(canDeliver)("order.refunded webhook", () => {
  it("fires once per refund with the refund and the order, without ticket codes", async () => {
    const sale = await paidSale({ price_cents: 800 }, 2);
    const receiver = startReceiver();
    receivers.push(receiver);
    const hook = await createWebhook(sale.orgId, sale.owner.token, {
      url: receiver.url(),
      events: ["order.refunded"],
    });
    webhookBody.parse(hook.body);
    const key = newKey();
    const body = { ticket_ids: [sale.tickets[0]?.id] };

    const refunded = await refund(sale.orgId, sale.order.id, sale.owner.token, body, key);
    await refund(sale.orgId, sale.order.id, sale.owner.token, body, key);

    const [received] = await receiver.waitFor(1);
    expect(received?.body).toMatchObject({
      type: "order.refunded",
      data: refundBody.parse(refunded.body),
    });
    for (const ticket of sale.tickets) expect(received?.text).not.toContain(ticket.code);
    await Bun.sleep(1000);
    expect(receiver.received).toHaveLength(1);
  });
});
