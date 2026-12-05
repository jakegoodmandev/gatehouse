import { describe, expect, it } from "vitest";
import { registeredUser } from "./test/auth.ts";
import { updateTicketType } from "./test/events.ts";
import { api } from "./test/http.ts";
import { createOrder, oneLine, onSale, orderBody, pair, remainingOf } from "./test/orders.ts";
import { authed } from "./test/orgs.ts";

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
