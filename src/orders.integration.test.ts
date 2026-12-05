import { describe, expect, it } from "vitest";
import { createOrder, onSale, orderBody, remainingOf } from "./test/orders.ts";

describe("POST /events/{eventId}/orders", () => {
  it("holds inventory in a pending order with prices locked in", async () => {
    const { eventId, ticketTypeIds, buyer } = await onSale({ price_cents: 2500, quantity: 10 });
    const [general] = ticketTypeIds as [string];
    const before = Date.now();

    const response = await createOrder(eventId, buyer.token, {
      items: [{ ticket_type_id: general, quantity: 3 }],
    });

    expect(response.status).toBe(201);
    const { order, tickets } = orderBody.parse(response.body);
    expect(order).toMatchObject({
      user_id: buyer.id,
      event_id: eventId,
      status: "pending",
      total_cents: 7500,
      items: [{ ticket_type_id: general, quantity: 3, unit_price_cents: 2500 }],
    });
    expect(tickets).toEqual([]);
    // ORDER_HOLD_SECONDS defaults to 600.
    const holdMs = new Date(order.expires_at).getTime() - before;
    expect(holdMs).toBeGreaterThan(590_000);
    expect(holdMs).toBeLessThan(610_000);
    expect(order.expires_at).toMatch(/Z$/);
    expect(await remainingOf(eventId, general)).toBe(7);
  });

  it("needs a token", async () => {
    const { eventId, ticketTypeIds } = await onSale();
    const response = await createOrder(eventId, null, {
      items: [{ ticket_type_id: ticketTypeIds[0], quantity: 1 }],
    });
    expect(response.status).toBe(401);
  });
});
