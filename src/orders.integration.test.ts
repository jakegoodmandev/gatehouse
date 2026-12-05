import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { registeredUser } from "./test/auth.ts";
import { createdEventId, createdTicketTypeId, eventAction } from "./test/events.ts";
import { createOrder, onSale, orderBody, remainingOf } from "./test/orders.ts";

const errorCode = (body: unknown) => (body as { error: { code: string } }).error.code;
const hourFromNow = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

describe("POST /events/{eventId}/orders", () => {
  it("holds inventory in a pending order with prices locked in", async () => {
    const sale = await onSale({ price_cents: 2500, quantity: 10 });
    const { eventId, buyer, ticketTypeId: general } = sale;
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
    const { eventId, ticketTypeId } = await onSale();
    const response = await createOrder(eventId, null, {
      items: [{ ticket_type_id: ticketTypeId, quantity: 1 }],
    });
    expect(response.status).toBe(401);
  });

  it("is 404 for draft, cancelled and unknown events", async () => {
    const { owner, orgId, eventId, ticketTypeId, buyer } = await onSale();
    const draftId = await createdEventId(orgId, owner.token);
    const draftType = await createdTicketTypeId(orgId, draftId, owner.token);
    const line = (id: string) => ({ items: [{ ticket_type_id: id, quantity: 1 }] });

    expect((await createOrder(draftId, buyer.token, line(draftType))).status).toBe(404);
    expect((await createOrder(randomUUID(), buyer.token, line(ticketTypeId))).status).toBe(404);
    expect((await createOrder("not-a-uuid", buyer.token, line(ticketTypeId))).status).toBe(404);
    expect((await eventAction(orgId, eventId, "cancel", owner.token)).status).toBe(200);
    expect((await createOrder(eventId, buyer.token, line(ticketTypeId))).status).toBe(404);
  });

  it("rejects a ticket type from another event with 400", async () => {
    const first = await onSale();
    const second = await onSale();
    const response = await createOrder(first.eventId, first.buyer.token, {
      items: [{ ticket_type_id: second.ticketTypeId, quantity: 1 }],
    });
    expect(response.status).toBe(400);
    expect(errorCode(response.body)).toBe("validation_error");
  });

  it.each([
    ["no items", { items: [] }],
    ["no body", undefined],
    ["zero quantity", { items: [{ ticket_type_id: randomUUID(), quantity: 0 }] }],
    ["fractional quantity", { items: [{ ticket_type_id: randomUUID(), quantity: 1.5 }] }],
    ["string quantity", { items: [{ ticket_type_id: randomUUID(), quantity: "1" }] }],
    ["bad ticket type id", { items: [{ ticket_type_id: "abc", quantity: 1 }] }],
  ])("rejects %s with 400", async (_, body) => {
    const { eventId, buyer } = await onSale();
    const response = await createOrder(eventId, buyer.token, body);
    expect(response.status).toBe(400);
    expect(errorCode(response.body)).toBe("validation_error");
  });

  it("sums lines for the same ticket type against max_per_order", async () => {
    const { eventId, ticketTypeId, buyer } = await onSale({ max_per_order: 4 });
    const split = {
      items: [
        { ticket_type_id: ticketTypeId, quantity: 3 },
        { ticket_type_id: ticketTypeId, quantity: 2 },
      ],
    };
    const response = await createOrder(eventId, buyer.token, split);
    expect(response.status).toBe(400);
    expect(errorCode(response.body)).toBe("max_per_order_exceeded");

    const atLimit = await createOrder(eventId, buyer.token, {
      items: [
        { ticket_type_id: ticketTypeId, quantity: 3 },
        { ticket_type_id: ticketTypeId, quantity: 1 },
      ],
    });
    expect(atLimit.status).toBe(201);
    expect(orderBody.parse(atLimit.body).order.items).toEqual([
      { ticket_type_id: ticketTypeId, quantity: 4, unit_price_cents: 2500 },
    ]);
  });

  it.each([
    ["before sales_start", { sales_start: hourFromNow(1) }],
    ["after sales_end", { sales_start: hourFromNow(-2), sales_end: hourFromNow(-1) }],
  ])("is 409 sales_closed %s", async (_, window) => {
    const { eventId, ticketTypeId, buyer } = await onSale(window);
    const response = await createOrder(eventId, buyer.token, {
      items: [{ ticket_type_id: ticketTypeId, quantity: 1 }],
    });
    expect(response.status).toBe(409);
    expect(errorCode(response.body)).toBe("sales_closed");
  });

  it("is 409 sales_closed once the event has started", async () => {
    const { owner, orgId, buyer } = await onSale();
    const eventId = await createdEventId(orgId, owner.token, {
      starts_at_local: "2020-01-01T19:00",
      ends_at_local: "2020-01-01T23:00",
    });
    const ticketTypeId = await createdTicketTypeId(orgId, eventId, owner.token);
    expect((await eventAction(orgId, eventId, "publish", owner.token)).status).toBe(200);
    const response = await createOrder(eventId, buyer.token, {
      items: [{ ticket_type_id: ticketTypeId, quantity: 1 }],
    });
    expect(response.status).toBe(409);
    expect(errorCode(response.body)).toBe("sales_closed");
  });

  it("is 409 sold_out and holds nothing when any item is short", async () => {
    const { eventId, ticketTypeIds, buyer } = await onSale({ quantity: 10 }, { quantity: 2 });
    const [plenty, scarce] = ticketTypeIds as [string, string];
    const response = await createOrder(eventId, buyer.token, {
      items: [
        { ticket_type_id: plenty, quantity: 5 },
        { ticket_type_id: scarce, quantity: 3 },
      ],
    });
    expect(response.status).toBe(409);
    expect(errorCode(response.body)).toBe("sold_out");
    expect(await remainingOf(eventId, plenty)).toBe(10);
    expect(await remainingOf(eventId, scarce)).toBe(2);
  });

  it("creates a $0 order as paid with its tickets issued", async () => {
    const { eventId, ticketTypeId, buyer } = await onSale({ price_cents: 0, quantity: 5 });
    const response = await createOrder(eventId, buyer.token, {
      items: [{ ticket_type_id: ticketTypeId, quantity: 2 }],
    });
    expect(response.status).toBe(201);
    const { order, tickets } = orderBody.parse(response.body);
    expect(order).toMatchObject({ status: "paid", total_cents: 0 });
    expect(tickets).toHaveLength(2);
    for (const ticket of tickets) {
      expect(ticket).toMatchObject({
        ticket_type_id: ticketTypeId,
        holder_email: buyer.email,
        status: "valid",
        price_cents: 0,
      });
      // At least 128 bits of randomness.
      expect(ticket.code.length).toBeGreaterThanOrEqual(22);
    }
    expect(new Set(tickets.map((t) => t.code)).size).toBe(2);
    expect(await remainingOf(eventId, ticketTypeId)).toBe(3);
  });

  it("never oversells when buyers race for the last units", async () => {
    const { eventId, ticketTypeId } = await onSale({ quantity: 10, max_per_order: 3 });
    const buyers = await Promise.all(Array.from({ length: 30 }, () => registeredUser("Racer")));
    const responses = await Promise.all(
      buyers.map((buyer, i) =>
        createOrder(eventId, buyer.token, {
          items: [{ ticket_type_id: ticketTypeId, quantity: (i % 3) + 1 }],
        }),
      ),
    );
    const statuses = responses.map((r) => r.status);
    expect(statuses.every((s) => s === 201 || s === 409)).toBe(true);
    for (const r of responses.filter((r) => r.status === 409)) {
      expect(errorCode(r.body)).toBe("sold_out");
    }
    const held = responses
      .filter((r) => r.status === 201)
      .reduce((sum, r) => sum + (orderBody.parse(r.body).order.items[0]?.quantity ?? 0), 0);
    expect(held).toBeLessThanOrEqual(10);
    expect(await remainingOf(eventId, ticketTypeId)).toBe(10 - held);
    // Every unit gets claimed: a 409 means fewer units were left than that buyer wanted.
    expect(held).toBeGreaterThanOrEqual(8);
  });
});
