import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { registeredUser } from "./test/auth.ts";
import {
  createdEventId,
  createdTicketTypeId,
  eventAction,
  updateTicketType,
} from "./test/events.ts";
import {
  cancelOrder,
  createdOrderId,
  createOrder,
  GOOD_CARD,
  oneLine,
  onSale,
  payOrder,
  remainingOf,
} from "./test/orders.ts";
import { orgWithOwner } from "./test/orgs.ts";
import { canDeliver, startReceiver } from "./test/receiver.ts";
import { idsOf, paidOrder, refund } from "./test/refunds.ts";
import {
  joinWaitlist,
  leaveWaitlist,
  myOrders,
  myTickets,
  positionBody,
  positionOf,
  waitingUsers,
  waitlistPosition,
} from "./test/waitlist.ts";
import { createWebhook } from "./test/webhooks.ts";

const holdSeconds = Number(process.env.ORDER_HOLD_SECONDS ?? 600);

/** A sale of `quantity` units, all held by one pending order of the buyer. */
async function soldOut(ticketType: object = {}, quantity = 1) {
  const sale = await onSale({ quantity, ...ticketType });
  const heldOrderId = await createdOrderId(
    sale.eventId,
    sale.buyer.token,
    oneLine(sale.ticketTypeId, quantity),
  );
  return { ...sale, heldOrderId };
}

/** Local `YYYY-MM-DDTHH:mm:ss` in UTC, `seconds` from now. */
const utcLocalIn = (seconds: number) =>
  new Date(Date.now() + seconds * 1000).toISOString().slice(0, 19);

describe("joining the waitlist", () => {
  it("lines people up first come, first served", async () => {
    const { eventId, ticketTypeId } = await soldOut();
    const [first, second] = [await registeredUser("First"), await registeredUser("Second")];

    const joined = await joinWaitlist(eventId, ticketTypeId, first.token);
    expect(joined.status).toBe(201);
    expect(joined.body).toEqual({ position: 1 });
    expect((await joinWaitlist(eventId, ticketTypeId, second.token)).body).toEqual({
      position: 2,
    });

    const me = await waitlistPosition(eventId, ticketTypeId, second.token);
    expect(me.status).toBe(200);
    expect(me.body).toEqual({ position: 2 });
  });

  it("is 409 already_on_waitlist the second time", async () => {
    const { eventId, ticketTypeId } = await soldOut();
    const user = await registeredUser();
    expect((await joinWaitlist(eventId, ticketTypeId, user.token)).status).toBe(201);

    const again = await joinWaitlist(eventId, ticketTypeId, user.token);
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ error: { code: "already_on_waitlist" } });
    expect(await positionOf(eventId, ticketTypeId, user.token)).toBe(1);
  });

  it("is 409 not_sold_out while units remain", async () => {
    const { eventId, ticketTypeId, buyer } = await onSale({ quantity: 2 });
    expect((await createOrder(eventId, buyer.token, oneLine(ticketTypeId))).status).toBe(201);

    const response = await joinWaitlist(eventId, ticketTypeId, buyer.token);
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ error: { code: "not_sold_out" } });
  });

  it("is 404 unless the event is published and owns the ticket type", async () => {
    const { owner, orgId } = await orgWithOwner();
    const draftId = await createdEventId(orgId, owner.token);
    const draftType = await createdTicketTypeId(orgId, draftId, owner.token, { quantity: 1 });
    const sale = await soldOut();
    const user = await registeredUser();

    for (const [eventId, ticketTypeId] of [
      [draftId, draftType],
      [sale.eventId, draftType],
      [randomUUID(), sale.ticketTypeId],
      [sale.eventId, randomUUID()],
      ["not-a-uuid", sale.ticketTypeId],
      [sale.eventId, "not-a-uuid"],
    ] as const) {
      const response = await joinWaitlist(eventId, ticketTypeId, user.token);
      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({ error: { code: "not_found" } });
    }
  });

  it("is 409 sales_closed once the event has started", async () => {
    const { owner, orgId } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token, {
      timezone: "Etc/UTC",
      starts_at_local: "2020-01-01T10:00",
      ends_at_local: "2020-01-01T12:00",
    });
    const ticketTypeId = await createdTicketTypeId(orgId, eventId, owner.token);
    expect((await eventAction(orgId, eventId, "publish", owner.token)).status).toBe(200);
    const user = await registeredUser();

    const response = await joinWaitlist(eventId, ticketTypeId, user.token);
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ error: { code: "sales_closed" } });
  });

  it("needs a token on every waitlist route", async () => {
    const { eventId, ticketTypeId } = await soldOut();
    expect((await joinWaitlist(eventId, ticketTypeId, null)).status).toBe(401);
    expect((await leaveWaitlist(eventId, ticketTypeId, null)).status).toBe(401);
    expect((await waitlistPosition(eventId, ticketTypeId, null)).status).toBe(401);
  });

  it("gives each of many concurrent joiners a distinct position", async () => {
    const { eventId, ticketTypeId } = await soldOut();
    const users = await Promise.all(Array.from({ length: 20 }, () => registeredUser()));

    const responses = await Promise.all(
      users.map((user) => joinWaitlist(eventId, ticketTypeId, user.token)),
    );

    expect(responses.map((r) => r.status)).toEqual(users.map(() => 201));
    const positions = responses.map((r) => positionBody.parse(r.body).position);
    expect(positions.toSorted((a, b) => a - b)).toEqual(users.map((_, i) => i + 1));
  });

  it("lets one user join exactly once under concurrency", async () => {
    const { eventId, ticketTypeId } = await soldOut();
    const user = await registeredUser();

    const responses = await Promise.all(
      Array.from({ length: 10 }, () => joinWaitlist(eventId, ticketTypeId, user.token)),
    );

    expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
    expect(responses.filter((r) => r.status === 409)).toHaveLength(9);
    expect(await positionOf(eventId, ticketTypeId, user.token)).toBe(1);
  });
});

describe("leaving the waitlist", () => {
  it("moves everyone behind up, and is 404 when not on the list", async () => {
    const { eventId, ticketTypeId } = await soldOut();
    const [first, second, third] = await waitingUsers(eventId, ticketTypeId, 3);
    if (!first || !second || !third) throw new Error("expected three users");

    const left = await leaveWaitlist(eventId, ticketTypeId, second.token);
    expect(left.status).toBe(204);

    expect(await positionOf(eventId, ticketTypeId, first.token)).toBe(1);
    expect(await positionOf(eventId, ticketTypeId, third.token)).toBe(2);
    expect(await positionOf(eventId, ticketTypeId, second.token)).toBeNull();
    const again = await leaveWaitlist(eventId, ticketTypeId, second.token);
    expect(again.status).toBe(404);
    expect(again.body).toMatchObject({ error: { code: "not_found" } });
    const me = await waitlistPosition(eventId, ticketTypeId, second.token);
    expect(me.body).toMatchObject({ error: { code: "not_found" } });
  });

  it("can rejoin at the back after leaving", async () => {
    const { eventId, ticketTypeId } = await soldOut();
    const [first, second] = await waitingUsers(eventId, ticketTypeId, 2);
    if (!first || !second) throw new Error("expected two users");
    expect((await leaveWaitlist(eventId, ticketTypeId, first.token)).status).toBe(204);

    const rejoined = await joinWaitlist(eventId, ticketTypeId, first.token);
    expect(rejoined.body).toEqual({ position: 2 });
    expect(await positionOf(eventId, ticketTypeId, second.token)).toBe(1);
  });
});

describe("promotion", () => {
  it("gives the first in line a pending order for one ticket when an order is cancelled", async () => {
    const { eventId, ticketTypeId, buyer, heldOrderId } = await soldOut({ price_cents: 1500 });
    const [first, second] = await waitingUsers(eventId, ticketTypeId, 2);
    if (!first || !second) throw new Error("expected two users");

    const before = Date.now();
    expect((await cancelOrder(heldOrderId, buyer.token)).status).toBe(200);

    const [promoted] = await myOrders(first.token);
    expect(promoted).toMatchObject({
      user_id: first.id,
      event_id: eventId,
      status: "pending",
      total_cents: 1500,
      items: [{ ticket_type_id: ticketTypeId, quantity: 1, unit_price_cents: 1500 }],
    });
    // Held for ORDER_HOLD_SECONDS from the promotion.
    const holdMs = Date.parse(promoted?.expires_at ?? "") - before;
    expect(holdMs).toBeGreaterThan((holdSeconds - 5) * 1000);
    expect(holdMs).toBeLessThan((holdSeconds + 5) * 1000);
    expect(await positionOf(eventId, ticketTypeId, first.token)).toBeNull();
    expect(await positionOf(eventId, ticketTypeId, second.token)).toBe(1);
    // The released unit went to the waitlist, not back on sale.
    expect(await remainingOf(eventId, ticketTypeId)).toBe(0);
    const outsider = await registeredUser("Outsider");
    const bought = await createOrder(eventId, outsider.token, oneLine(ticketTypeId));
    expect(bought.status).toBe(409);
    expect(bought.body).toMatchObject({ error: { code: "sold_out" } });

    const paid = await payOrder(promoted?.id ?? "", first.token, { card_number: GOOD_CARD });
    expect(paid.status).toBe(200);
    expect(paid.body).toMatchObject({ order: { status: "paid" }, tickets: [{ status: "valid" }] });
  });

  it("promotes one person per refunded ticket", async () => {
    const sale = await onSale({ price_cents: 1000, quantity: 3 });
    const paid = await paidOrder(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId, 3));
    const waiting = await waitingUsers(sale.eventId, sale.ticketTypeId, 3);

    const response = await refund(sale.orgId, paid.order.id, sale.owner.token, {
      ticket_ids: idsOf(paid.tickets.slice(0, 2)),
    });
    expect(response.status).toBe(201);

    const promotedOrders = await Promise.all(waiting.map((user) => myOrders(user.token)));
    expect(promotedOrders.map((orders) => orders.length)).toEqual([1, 1, 0]);
    expect(promotedOrders[0]?.[0]).toMatchObject({ status: "pending", total_cents: 1000 });
    const last = waiting[2];
    if (!last) throw new Error("expected three users");
    expect(await positionOf(sale.eventId, sale.ticketTypeId, last.token)).toBe(1);
    expect(await remainingOf(sale.eventId, sale.ticketTypeId)).toBe(0);
  });

  it("promotes from the waitlist before raised quantity goes on sale", async () => {
    const { owner, orgId, eventId, ticketTypeId } = await soldOut();
    const [first, second] = await waitingUsers(eventId, ticketTypeId, 2);
    if (!first || !second) throw new Error("expected two users");

    const raised = await updateTicketType(orgId, eventId, ticketTypeId, owner.token, {
      quantity: 2,
    });
    expect(raised.status).toBe(200);
    expect(raised.body).toMatchObject({ ticket_type: { quantity: 2, remaining: 0 } });
    expect(await myOrders(first.token)).toHaveLength(1);
    expect(await positionOf(eventId, ticketTypeId, second.token)).toBe(1);

    const again = await updateTicketType(orgId, eventId, ticketTypeId, owner.token, {
      quantity: 5,
    });
    expect(again.body).toMatchObject({ ticket_type: { quantity: 5, remaining: 2 } });
    expect(await myOrders(second.token)).toHaveLength(1);
    expect(await positionOf(eventId, ticketTypeId, second.token)).toBeNull();
  });

  it("makes a free promoted order paid, with its ticket issued", async () => {
    const { owner, orgId, eventId, ticketTypeId, buyer } = await onSale({
      price_cents: 0,
      quantity: 1,
    });
    const paid = await paidOrder(eventId, buyer.token, oneLine(ticketTypeId));
    const [first] = await waitingUsers(eventId, ticketTypeId, 1);
    if (!first) throw new Error("expected a user");

    const refunded = await refund(orgId, paid.order.id, owner.token, {
      ticket_ids: idsOf(paid.tickets),
    });
    expect(refunded.status).toBe(201);

    const [order] = await myOrders(first.token);
    expect(order).toMatchObject({ status: "paid", total_cents: 0 });
    const tickets = await myTickets(first.token);
    expect(tickets).toHaveLength(1);
    expect(tickets[0]).toMatchObject({
      order_id: order?.id,
      ticket_type_id: ticketTypeId,
      holder_email: first.email,
      holder_name: "Waiting 1",
      status: "valid",
      price_cents: 0,
    });
    expect(tickets[0]?.code).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(await remainingOf(eventId, ticketTypeId)).toBe(0);
  });

  it("ignores the sales window", async () => {
    const { owner, orgId, eventId, ticketTypeId, buyer, heldOrderId } = await soldOut();
    const [first] = await waitingUsers(eventId, ticketTypeId, 1);
    if (!first) throw new Error("expected a user");
    const closed = await updateTicketType(orgId, eventId, ticketTypeId, owner.token, {
      sales_end: new Date(Date.now() - 60_000).toISOString(),
    });
    expect(closed.status).toBe(200);

    expect((await cancelOrder(heldOrderId, buyer.token)).status).toBe(200);

    const [promoted] = await myOrders(first.token);
    expect(promoted?.status).toBe("pending");
    expect(
      (await payOrder(promoted?.id ?? "", first.token, { card_number: GOOD_CARD })).status,
    ).toBe(200);
  });

  it("ignores the person's other orders", async () => {
    const { eventId, ticketTypeId, buyer } = await onSale({ quantity: 2 });
    const first = await registeredUser("First");
    const own = await createdOrderId(eventId, first.token, oneLine(ticketTypeId));
    const other = await createdOrderId(eventId, buyer.token, oneLine(ticketTypeId));
    expect((await joinWaitlist(eventId, ticketTypeId, first.token)).status).toBe(201);

    expect((await cancelOrder(other, buyer.token)).status).toBe(200);

    const orders = await myOrders(first.token);
    expect(orders.map((o) => o.status)).toEqual(["pending", "pending"]);
    expect(orders[0]?.id).toBe(own);
  });

  it("promotes the next person when a promoted order is cancelled", async () => {
    const { eventId, ticketTypeId, buyer, heldOrderId } = await soldOut();
    const [first, second] = await waitingUsers(eventId, ticketTypeId, 2);
    if (!first || !second) throw new Error("expected two users");
    expect((await cancelOrder(heldOrderId, buyer.token)).status).toBe(200);
    const [promoted] = await myOrders(first.token);

    expect((await cancelOrder(promoted?.id ?? "", first.token)).status).toBe(200);

    expect(await myOrders(second.token)).toMatchObject([{ status: "pending" }]);
    // With the waitlist empty, the next release goes back on sale.
    const [next] = await myOrders(second.token);
    expect((await cancelOrder(next?.id ?? "", second.token)).status).toBe(200);
    expect(await remainingOf(eventId, ticketTypeId)).toBe(1);
  });

  it("stops once the event has started", async () => {
    const { owner, orgId } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token, {
      timezone: "Etc/UTC",
      starts_at_local: utcLocalIn(4),
      ends_at_local: utcLocalIn(3600),
    });
    const ticketTypeId = await createdTicketTypeId(orgId, eventId, owner.token, { quantity: 1 });
    expect((await eventAction(orgId, eventId, "publish", owner.token)).status).toBe(200);
    const buyer = await registeredUser("Buyer");
    // Paid rather than held, so the release doesn't depend on ORDER_HOLD_SECONDS.
    const paid = await paidOrder(eventId, buyer.token, oneLine(ticketTypeId));
    const [first] = await waitingUsers(eventId, ticketTypeId, 1);
    if (!first) throw new Error("expected a user");

    await Bun.sleep(5000);
    const refunded = await refund(orgId, paid.order.id, owner.token, {
      ticket_ids: idsOf(paid.tickets),
    });
    expect(refunded.status).toBe(201);

    expect(await myOrders(first.token)).toHaveLength(0);
    expect(await positionOf(eventId, ticketTypeId, first.token)).toBe(1);
    expect(await remainingOf(eventId, ticketTypeId)).toBe(1);
  });

  it("never oversells while releases, joins, leaves and buyers race", async () => {
    const quantity = 5;
    const sale = await onSale({ quantity, max_per_order: 1 });
    const holders = await Promise.all(Array.from({ length: quantity }, () => registeredUser()));
    const held = [];
    for (const holder of holders) {
      held.push(await createdOrderId(sale.eventId, holder.token, oneLine(sale.ticketTypeId)));
    }
    const waiting = await waitingUsers(sale.eventId, sale.ticketTypeId, 8);
    const leavers = waiting.slice(5, 8);
    const buyers = await Promise.all(Array.from({ length: 10 }, () => registeredUser()));
    const lateJoiners = await Promise.all(Array.from({ length: 5 }, () => registeredUser()));

    const results = await Promise.all([
      ...held.map((orderId, i) => cancelOrder(orderId, holders[i]?.token ?? "")),
      ...buyers.map((b) => createOrder(sale.eventId, b.token, oneLine(sale.ticketTypeId))),
      ...leavers.map((u) => leaveWaitlist(sale.eventId, sale.ticketTypeId, u.token)),
      ...lateJoiners.map((u) => joinWaitlist(sale.eventId, sale.ticketTypeId, u.token)),
    ]);

    expect(results.slice(0, quantity).map((r) => r.status)).toEqual(held.map(() => 200));
    // Five people were waiting ahead of every buyer, so every buyer finds it sold out.
    const bought = results.slice(quantity, quantity + buyers.length);
    expect(bought.map((r) => r.status)).toEqual(buyers.map(() => 409));
    const promoted = await Promise.all(waiting.slice(0, 5).map((u) => myOrders(u.token)));
    expect(promoted.map((orders) => orders.length)).toEqual([1, 1, 1, 1, 1]);
    for (const user of [...leavers, ...lateJoiners]) {
      expect(await myOrders(user.token)).toHaveLength(0);
    }
    expect(await remainingOf(sale.eventId, sale.ticketTypeId)).toBe(0);
    // The late joiners are the whole line now, in positions 1 to 5.
    const positions = await Promise.all(
      lateJoiners.map((u) => positionOf(sale.eventId, sale.ticketTypeId, u.token)),
    );
    expect(positions.toSorted((a, b) => (a ?? 0) - (b ?? 0))).toEqual([1, 2, 3, 4, 5]);
  });

  it("promotes once per released unit when releases race", async () => {
    const quantity = 6;
    const { eventId, ticketTypeId } = await onSale({ quantity });
    const holders = await Promise.all(Array.from({ length: quantity }, () => registeredUser()));
    const orders: string[] = [];
    for (const holder of holders) {
      orders.push(await createdOrderId(eventId, holder.token, oneLine(ticketTypeId)));
    }
    const waiting = await waitingUsers(eventId, ticketTypeId, quantity + 4);

    await Promise.all(orders.map((orderId, i) => cancelOrder(orderId, holders[i]?.token ?? "")));

    const counts = await Promise.all(waiting.map(async (u) => (await myOrders(u.token)).length));
    expect(counts).toEqual([...Array<number>(quantity).fill(1), 0, 0, 0, 0]);
    expect(await remainingOf(eventId, ticketTypeId)).toBe(0);
  });
});

const receivers: ReturnType<typeof startReceiver>[] = [];
afterEach(async () => {
  await Promise.all(receivers.splice(0).map((r) => r.stop()));
});

/** A receiver subscribed to `events` on the org's webhooks. */
async function subscribed(orgId: string, token: string, events: string[]) {
  const receiver = startReceiver();
  receivers.push(receiver);
  const response = await createWebhook(orgId, token, { url: receiver.url(), events });
  if (response.status !== 201) throw new Error(`create webhook failed: ${response.status}`);
  return receiver;
}

describe.runIf(canDeliver)("promotion webhooks", () => {
  it("fires waitlist.promoted with the promoted order", async () => {
    const { owner, orgId, eventId, ticketTypeId, buyer, heldOrderId } = await soldOut({
      price_cents: 1500,
    });
    const receiver = await subscribed(orgId, owner.token, ["waitlist.promoted", "order.paid"]);
    const [first] = await waitingUsers(eventId, ticketTypeId, 1);
    if (!first) throw new Error("expected a user");

    expect((await cancelOrder(heldOrderId, buyer.token)).status).toBe(200);

    const [received] = await receiver.waitFor(1);
    const [order] = await myOrders(first.token);
    expect(received?.body).toMatchObject({ type: "waitlist.promoted", data: { order } });
    expect(received?.body.data).toEqual({ order });
    await Bun.sleep(500);
    expect(receiver.received).toHaveLength(1);
  });

  it("fires waitlist.promoted and order.paid for a free promotion, without ticket codes", async () => {
    const { owner, orgId, eventId, ticketTypeId, buyer } = await onSale({
      price_cents: 0,
      quantity: 1,
    });
    const paid = await paidOrder(eventId, buyer.token, oneLine(ticketTypeId));
    const receiver = await subscribed(orgId, owner.token, ["waitlist.promoted", "order.paid"]);
    const [first] = await waitingUsers(eventId, ticketTypeId, 1);
    if (!first) throw new Error("expected a user");

    const refunded = await refund(orgId, paid.order.id, owner.token, {
      ticket_ids: idsOf(paid.tickets),
    });
    expect(refunded.status).toBe(201);

    const received = await receiver.waitFor(2);
    const [order] = await myOrders(first.token);
    expect(order?.status).toBe("paid");
    expect(received.map((r) => r.body.type).toSorted()).toEqual([
      "order.paid",
      "waitlist.promoted",
    ]);
    for (const r of received) expect(r.body.data).toEqual({ order });
    const [ticket] = await myTickets(first.token);
    for (const r of received) expect(r.text).not.toContain(ticket?.code);
  });
});

/** The caller's orders once they have any, polling for up to three holds. */
async function ordersOnceThere(token: string) {
  const deadline = Date.now() + holdSeconds * 3000;
  for (;;) {
    const orders = await myOrders(token);
    if (orders.length > 0 || Date.now() > deadline) return orders;
    await Bun.sleep(100);
  }
}

// Needs a stack started with a short hold, e.g.
// `ORDER_HOLD_SECONDS=2 bun run start` and the same variable for the test run.
describe.runIf(holdSeconds <= 5)("promotion on expiry", () => {
  it("promotes when a hold expires, and again when the promoted order expires", async () => {
    const { eventId, ticketTypeId } = await soldOut();
    const [first, second] = await waitingUsers(eventId, ticketTypeId, 2);
    if (!first || !second) throw new Error("expected two users");

    // The sweeper expires the hold without anyone reading the event.
    const [promoted] = await ordersOnceThere(first.token);
    expect(promoted?.status).toBe("pending");
    expect(await positionOf(eventId, ticketTypeId, second.token)).toBe(1);

    const [next] = await ordersOnceThere(second.token);
    expect(next?.status).toBe("pending");
    expect(await myOrders(first.token)).toMatchObject([{ status: "expired" }]);
    expect(await positionOf(eventId, ticketTypeId, second.token)).toBeNull();
  });

  it("promotes before a waitlist join reads remaining", async () => {
    const { eventId, ticketTypeId } = await soldOut();
    const [first] = await waitingUsers(eventId, ticketTypeId, 1);
    if (!first) throw new Error("expected a user");
    await Bun.sleep(holdSeconds * 1000 + 100);

    // Whether the sweeper or this join expires the hold, the unit goes to the line.
    const late = await registeredUser("Late");
    const joined = await joinWaitlist(eventId, ticketTypeId, late.token);
    expect(joined.status).toBe(201);
    expect(joined.body).toEqual({ position: 1 });
    expect(await myOrders(first.token)).toMatchObject([{ status: "pending" }]);
  });
});
