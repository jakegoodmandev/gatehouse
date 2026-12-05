import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { registeredUser } from "./test/auth.ts";
import { eventAction } from "./test/events.ts";
import { api } from "./test/http.ts";
import {
  createdOrderId,
  DECLINED_CARD,
  getOrder,
  GOOD_CARD,
  oneLine,
  onSale,
  orderBody,
  pair,
  payOrder,
  remainingOf,
} from "./test/orders.ts";
import { addMember, authed } from "./test/orgs.ts";

describe("POST /orders/{orderId}/pay", () => {
  it("pays a pending order and issues one ticket per unit at the locked-in price", async () => {
    const sale = await onSale({ price_cents: 2500, quantity: 10 }, { price_cents: 900 });
    const [general, vip] = pair(sale.ticketTypeIds);
    const orderId = await createdOrderId(sale.eventId, sale.buyer.token, {
      items: [
        { ticket_type_id: general, quantity: 2 },
        { ticket_type_id: vip, quantity: 1 },
      ],
    });

    const response = await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD });

    expect(response.status).toBe(200);
    const { order, tickets } = orderBody.parse(response.body);
    expect(order).toMatchObject({ id: orderId, status: "paid", total_cents: 5900 });
    expect(response.body).toMatchObject({ order: { card_last4: "4242" } });
    expect(JSON.stringify(response.body)).not.toContain(GOOD_CARD);
    const pricesByType = (type: string) =>
      tickets.filter((t) => t.ticket_type_id === type).map((t) => t.price_cents);
    expect(tickets).toHaveLength(3);
    expect(pricesByType(general)).toEqual([2500, 2500]);
    expect(pricesByType(vip)).toEqual([900]);
    for (const ticket of tickets) {
      expect(ticket).toMatchObject({
        order_id: orderId,
        event_id: sale.eventId,
        holder_email: sale.buyer.email,
        holder_name: "Buyer",
        status: "valid",
      });
      // At least 128 bits of randomness, base64url.
      expect(ticket.code).toMatch(/^[A-Za-z0-9_-]{22,}$/);
    }
    expect(new Set(tickets.map((t) => t.code)).size).toBe(3);
    // Held units became sold units: remaining doesn't change on payment.
    expect(await remainingOf(sale.eventId, general)).toBe(8);
  });

  it("declines 4000…0002 with 402 and leaves the order pending and payable", async () => {
    const sale = await onSale({ quantity: 5 });
    const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId, 2),
    );

    const declined = await payOrder(orderId, sale.buyer.token, { card_number: DECLINED_CARD });
    expect(declined.status).toBe(402);
    expect(declined.body).toMatchObject({ error: { code: "payment_declined" } });
    expect(await remainingOf(sale.eventId, sale.ticketTypeId)).toBe(3);

    const paid = await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD });
    expect(paid.status).toBe(200);
    expect(orderBody.parse(paid.body).tickets).toHaveLength(2);
  });

  it("rejects any other card value with 400 invalid_card", async () => {
    const sale = await onSale();
    const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId),
    );
    for (const body of [
      { card_number: "4111111111111111" },
      { card_number: "4242 4242 4242 4242" },
      { card_number: 4242424242424242 },
      { card_number: null },
      {},
      [],
      null,
      GOOD_CARD,
    ]) {
      const response = await payOrder(orderId, sale.buyer.token, body);
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: { code: "invalid_card" } });
    }
    const empty = await api(`/api/orders/${orderId}/pay`, {
      method: "POST",
      ...authed(sale.buyer.token),
    });
    expect(empty.body).toMatchObject({ error: { code: "invalid_card" } });
    const malformed = await api(`/api/orders/${orderId}/pay`, {
      method: "POST",
      headers: { authorization: `Bearer ${sale.buyer.token}`, "content-type": "application/json" },
      body: "{",
    });
    expect(malformed.body).toMatchObject({ error: { code: "validation_error" } });
    const paid = await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD });
    expect(paid.status).toBe(200);
  });

  it("is 409 invalid_order_state once paid, even with a declined card", async () => {
    const sale = await onSale();
    const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId),
    );
    expect((await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD })).status).toBe(
      200,
    );

    for (const card_number of [GOOD_CARD, DECLINED_CARD]) {
      const again = await payOrder(orderId, sale.buyer.token, { card_number });
      expect(again.status).toBe(409);
      expect(again.body).toMatchObject({ error: { code: "invalid_order_state" } });
    }
  });

  it("is 409 once the event is cancelled", async () => {
    const sale = await onSale();
    const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId),
    );
    expect((await eventAction(sale.orgId, sale.eventId, "cancel", sale.owner.token)).status).toBe(
      200,
    );

    const response = await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD });
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ error: { code: "invalid_order_state" } });
  });

  it("is 409 for a free order, which is created paid", async () => {
    const sale = await onSale({ price_cents: 0 });
    const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId),
    );
    const response = await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD });
    expect(response.status).toBe(409);
  });

  it("charges once and issues tickets once under concurrent payments", async () => {
    const sale = await onSale({ quantity: 10 });
    const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId, 3),
    );

    const responses = await Promise.all(
      Array.from({ length: 20 }, () =>
        payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD }),
      ),
    );

    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    expect(responses.filter((r) => r.status === 409)).toHaveLength(19);
    const view = await getOrder(orderId, sale.buyer.token);
    expect(orderBody.parse(view.body).tickets).toHaveLength(3);
    expect(await remainingOf(sale.eventId, sale.ticketTypeId)).toBe(7);
  });

  it("needs a token, and checks 404 → 403 → 400 for someone else's order", async () => {
    const sale = await onSale();
    const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId),
    );
    const staff = await registeredUser("Staff");
    expect(
      (await addMember(sale.orgId, sale.owner.token, { email: staff.email, role: "staff" })).status,
    ).toBe(201);
    const stranger = await registeredUser("Stranger");
    const bad = { card_number: "nope" };

    expect((await payOrder(orderId, null, { card_number: GOOD_CARD })).status).toBe(401);
    expect((await payOrder(orderId, stranger.token, bad)).status).toBe(404);
    expect((await payOrder(randomUUID(), sale.buyer.token, bad)).status).toBe(404);
    expect((await payOrder("not-a-uuid", sale.buyer.token, bad)).status).toBe(404);
    for (const member of [sale.owner, staff]) {
      const response = await payOrder(orderId, member.token, bad);
      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ error: { code: "forbidden" } });
    }
    // Still pending: nobody else could pay it.
    expect((await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD })).status).toBe(
      200,
    );
  });

  it("pays an order of 10,000 units at once", async () => {
    const types = Array.from({ length: 10 }, () => ({ quantity: 1000, max_per_order: 1000 }));
    const sale = await onSale(...types);
    const orderId = await createdOrderId(sale.eventId, sale.buyer.token, {
      items: sale.ticketTypeIds.map((id) => ({ ticket_type_id: id, quantity: 1000 })),
    });

    const response = await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD });

    expect(response.status).toBe(200);
    expect(orderBody.parse(response.body).tickets).toHaveLength(10_000);
  });

  it("a buyer who is also a member pays their own order", async () => {
    const sale = await onSale();
    const orderId = await createdOrderId(
      sale.eventId,
      sale.owner.token,
      oneLine(sale.ticketTypeId),
    );
    expect((await payOrder(orderId, sale.owner.token, { card_number: GOOD_CARD })).status).toBe(
      200,
    );
  });
});

// Needs a stack started with a short hold, e.g.
// `ORDER_HOLD_SECONDS=2 bun run start` and the same variable for the test run.
const holdSeconds = Number(process.env.ORDER_HOLD_SECONDS ?? 600);

describe.runIf(holdSeconds <= 5)("paying after expires_at", () => {
  it("is 409 invalid_order_state even before anything marks the order expired", async () => {
    const sale = await onSale();
    const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId),
    );
    await Bun.sleep((holdSeconds + 0.5) * 1000);

    const response = await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD });
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ error: { code: "invalid_order_state" } });
  });

  it("shows an overdue order as expired in every view", async () => {
    const sale = await onSale();
    const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId),
    );
    await Bun.sleep((holdSeconds + 0.5) * 1000);

    const view = await getOrder(orderId, sale.buyer.token);
    expect(orderBody.parse(view.body).order.status).toBe("expired");
    const mine = await api("/api/me/orders", authed(sale.buyer.token));
    expect(mine.body).toMatchObject({ items: [{ id: orderId, status: "expired" }] });
    const org = await api(`/api/orgs/${sale.orgId}/orders`, authed(sale.owner.token));
    expect(org.body).toMatchObject({ items: [{ id: orderId, status: "expired" }] });
  });
});
