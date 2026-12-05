import { describe, expect, it } from "vitest";
import { registeredUser } from "./test/auth.ts";
import { updateTicketType } from "./test/events.ts";
import { api } from "./test/http.ts";
import {
  cancelOrder,
  createdOrderId,
  createOrder,
  getOrder,
  GOOD_CARD,
  oneLine,
  onSale,
  orderBody,
  pair,
  payOrder,
  remainingOf,
} from "./test/orders.ts";
import { authed } from "./test/orgs.ts";
import { holdOrderRowLock } from "./test/row-lock.ts";

// Needs a stack started with a short hold, e.g.
// `ORDER_HOLD_SECONDS=2 bun run start` and the same variable for the test run.
const holdSeconds = Number(process.env.ORDER_HOLD_SECONDS ?? 600);

describe.runIf(holdSeconds <= 5)("expiry before claims", () => {
  it("releases an overdue hold to the next buyer", async () => {
    const { eventId, ticketTypeIds, buyer } = await onSale({ quantity: 2 }, { quantity: 5 });
    const [scarce, other] = pair(ticketTypeIds);
    const first = await createOrder(eventId, buyer.token, {
      items: [
        { ticket_type_id: scarce, quantity: 2 },
        { ticket_type_id: other, quantity: 1 },
      ],
    });
    expect(first.status).toBe(201);
    const next = await registeredUser("Next");
    const line = { items: [{ ticket_type_id: scarce, quantity: 2 }] };
    expect((await createOrder(eventId, next.token, line)).status).toBe(409);

    await Bun.sleep((holdSeconds + 1) * 1000);

    const retried = await createOrder(eventId, next.token, line);
    expect(retried.status).toBe(201);
    expect(orderBody.parse(retried.body).order.status).toBe("pending");
    // The whole overdue order was released, including the type nobody claimed.
    expect(await remainingOf(eventId, other)).toBe(5);
  });

  it("doesn't count overdue holds when quantity is lowered", async () => {
    const { owner, orgId, eventId, ticketTypeId, buyer } = await onSale({ quantity: 10 });
    expect((await createOrder(eventId, buyer.token, oneLine(ticketTypeId, 8))).status).toBe(201);

    await Bun.sleep((holdSeconds + 1) * 1000);

    const response = await updateTicketType(orgId, eventId, ticketTypeId, owner.token, {
      quantity: 5,
    });
    expect(response.status).toBe(200);
  });

  it("doesn't count overdue holds in remaining on event reads", async () => {
    const { owner, orgId, eventId, ticketTypeId, buyer } = await onSale({ quantity: 3 });
    expect((await createOrder(eventId, buyer.token, oneLine(ticketTypeId, 3))).status).toBe(201);
    expect(await remainingOf(eventId, ticketTypeId)).toBe(0);

    await Bun.sleep((holdSeconds + 1) * 1000);

    expect(await remainingOf(eventId, ticketTypeId)).toBe(3);
    const orgView = await api(`/api/orgs/${orgId}/events/${eventId}`, authed(owner.token));
    expect(orgView.body).toMatchObject({ ticket_types: [{ id: ticketTypeId, remaining: 3 }] });
  });
});

describe.runIf(holdSeconds <= 5)("cancelling after expires_at", () => {
  it("is 409 invalid_order_state and releases the units only once", async () => {
    const { eventId, ticketTypeId, buyer } = await onSale({ quantity: 4 });
    const orderId = await createdOrderId(eventId, buyer.token, oneLine(ticketTypeId, 3));

    await Bun.sleep((holdSeconds + 1) * 1000);

    const response = await cancelOrder(orderId, buyer.token);
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ error: { code: "invalid_order_state" } });
    expect((await getOrder(orderId, buyer.token)).body).toMatchObject({
      order: { status: "expired" },
    });
    expect(await remainingOf(eventId, ticketTypeId)).toBe(4);
  });

  it("races expiry: cancels at the deadline either win or get 409, never both", async () => {
    const { eventId, ticketTypeId, buyer } = await onSale({ quantity: 40 });
    const orderIds = await Promise.all(
      Array.from({ length: 8 }, () =>
        createdOrderId(eventId, buyer.token, oneLine(ticketTypeId, 5)),
      ),
    );

    await Bun.sleep(holdSeconds * 1000 - 50);
    const responses = await Promise.all(orderIds.map((id) => cancelOrder(id, buyer.token)));

    expect(responses.every((r) => r.status === 200 || r.status === 409)).toBe(true);
    // Whichever way each order went, all 40 units are back exactly once.
    expect(await remainingOf(eventId, ticketTypeId)).toBe(40);
  });
});

describe.runIf(holdSeconds <= 5)("claims queued on the order row lock across expires_at", () => {
  // The order row is locked, unchanged, by another session until after the deadline, so the
  // sweeper skips it and the claim is still waiting when the order turns overdue.
  const claims = {
    pay: (orderId: string, token: string) => payOrder(orderId, token, { card_number: GOOD_CARD }),
    cancel: cancelOrder,
  };

  for (const [name, claim] of Object.entries(claims)) {
    it(`${name} is 409 invalid_order_state once the lock is granted`, async () => {
      const { eventId, ticketTypeId, buyer } = await onSale({ quantity: 2 });
      const orderId = await createdOrderId(eventId, buyer.token, oneLine(ticketTypeId, 2));
      const lock = await holdOrderRowLock(orderId, holdSeconds + 1.5);

      const response = await claim(orderId, buyer.token);
      await lock.released;

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ error: { code: "invalid_order_state" } });
      expect(await remainingOf(eventId, ticketTypeId)).toBe(2);
    });
  }
});
