import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { registeredUser } from "./test/auth.ts";
import {
  cancelOrder,
  createdOrderId,
  createOrder,
  getOrder,
  GOOD_CARD,
  oneLine,
  onSale,
  orderBody,
  payOrder,
  remainingOf,
} from "./test/orders.ts";
import { addMember } from "./test/orgs.ts";

describe("POST /orders/{id}/cancel", () => {
  it("cancels a pending order and releases its units at once", async () => {
    const { eventId, ticketTypeId, buyer } = await onSale({ quantity: 3 });
    const orderId = await createdOrderId(eventId, buyer.token, oneLine(ticketTypeId, 3));
    expect(await remainingOf(eventId, ticketTypeId)).toBe(0);

    const response = await cancelOrder(orderId, buyer.token);

    expect(response.status).toBe(200);
    const { order } = orderBody.pick({ order: true }).parse(response.body);
    expect(order).toMatchObject({ id: orderId, status: "cancelled" });
    expect(await remainingOf(eventId, ticketTypeId)).toBe(3);
    const view = await getOrder(orderId, buyer.token);
    expect(view.body).toMatchObject({ order: { status: "cancelled" } });
  });

  it("is 409 invalid_order_state unless the order is pending", async () => {
    const { eventId, ticketTypeId, buyer } = await onSale({ quantity: 5 });
    const paid = await createdOrderId(eventId, buyer.token, oneLine(ticketTypeId, 2));
    expect((await payOrder(paid, buyer.token, { card_number: GOOD_CARD })).status).toBe(200);
    const cancelled = await createdOrderId(eventId, buyer.token, oneLine(ticketTypeId, 1));
    expect((await cancelOrder(cancelled, buyer.token)).status).toBe(200);

    for (const orderId of [paid, cancelled]) {
      const response = await cancelOrder(orderId, buyer.token);
      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ error: { code: "invalid_order_state" } });
    }
    // Nothing was released twice, and the paid units stay sold.
    expect(await remainingOf(eventId, ticketTypeId)).toBe(3);
    expect((await getOrder(paid, buyer.token)).body).toMatchObject({ order: { status: "paid" } });
    // A cancelled order can't be paid either.
    const pay = await payOrder(cancelled, buyer.token, { card_number: GOOD_CARD });
    expect(pay.status).toBe(409);
  });

  it("is 409 for a free order, which is paid at once", async () => {
    const { eventId, ticketTypeId, buyer } = await onSale({ price_cents: 0 });
    const orderId = await createdOrderId(eventId, buyer.token, oneLine(ticketTypeId));
    expect((await cancelOrder(orderId, buyer.token)).status).toBe(409);
  });

  it("needs a token, and checks 404 → 403 for someone else's order", async () => {
    const sale = await onSale({ quantity: 2 });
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

    expect((await cancelOrder(orderId, null)).status).toBe(401);
    expect((await cancelOrder(orderId, stranger.token)).status).toBe(404);
    expect((await cancelOrder(randomUUID(), sale.buyer.token)).status).toBe(404);
    expect((await cancelOrder("not-a-uuid", sale.buyer.token)).status).toBe(404);
    for (const member of [sale.owner, staff]) {
      const response = await cancelOrder(orderId, member.token);
      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ error: { code: "forbidden" } });
    }
    expect(await remainingOf(sale.eventId, sale.ticketTypeId)).toBe(1);
    expect((await cancelOrder(orderId, sale.buyer.token)).status).toBe(200);
  });

  it("lets exactly one of many concurrent cancels win, releasing the units once", async () => {
    const { eventId, ticketTypeId, buyer } = await onSale({ quantity: 10 });
    const orderId = await createdOrderId(eventId, buyer.token, oneLine(ticketTypeId, 4));
    const other = await registeredUser("Other");
    expect((await createOrder(eventId, other.token, oneLine(ticketTypeId, 6))).status).toBe(201);

    const responses = await Promise.all(
      Array.from({ length: 20 }, () => cancelOrder(orderId, buyer.token)),
    );

    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    expect(responses.filter((r) => r.status === 409)).toHaveLength(19);
    expect(await remainingOf(eventId, ticketTypeId)).toBe(4);
  });

  it("settles a cancel racing a payment one way, never both", async () => {
    const { eventId, ticketTypeId, buyer } = await onSale({ quantity: 50 });
    const orderIds = await Promise.all(
      Array.from({ length: 10 }, () =>
        createdOrderId(eventId, buyer.token, oneLine(ticketTypeId, 5)),
      ),
    );

    const outcomes = await Promise.all(
      orderIds.map(async (orderId) => {
        const [pay, cancel] = await Promise.all([
          payOrder(orderId, buyer.token, { card_number: GOOD_CARD }),
          cancelOrder(orderId, buyer.token),
        ]);
        expect([pay.status, cancel.status].toSorted((a, b) => a - b)).toEqual([200, 409]);
        return pay.status === 200 ? "paid" : "cancelled";
      }),
    );

    const paid = outcomes.filter((o) => o === "paid").length;
    // Paid units stay sold; cancelled ones are back on sale.
    expect(await remainingOf(eventId, ticketTypeId)).toBe(50 - 5 * paid);
  });

  it("frees released units for a new buyer right away", async () => {
    const { eventId, ticketTypeId, buyer } = await onSale({ quantity: 2 });
    const orderId = await createdOrderId(eventId, buyer.token, oneLine(ticketTypeId, 2));
    const next = await registeredUser("Next");
    expect((await createOrder(eventId, next.token, oneLine(ticketTypeId, 2))).status).toBe(409);

    expect((await cancelOrder(orderId, buyer.token)).status).toBe(200);

    const retried = await createOrder(eventId, next.token, oneLine(ticketTypeId, 2));
    expect(retried.status).toBe(201);
  });
});
