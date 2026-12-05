import { afterEach, describe, expect, it } from "vitest";
import { importCsv } from "./test/attendees.ts";
import { jsonRequest, registeredUser } from "./test/auth.ts";
import { psql } from "./test/db.ts";
import { eventAction } from "./test/events.ts";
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
} from "./test/orders.ts";
import { canDeliver, startReceiver } from "./test/receiver.ts";
import { idsOf, ledger, ledgerBody, paidOrder, paidSale, refund } from "./test/refunds.ts";
import { holdRowLock } from "./test/row-lock.ts";
import { myOrders, waitingUsers } from "./test/waitlist.ts";
import { createWebhook } from "./test/webhooks.ts";

async function orderWithTickets(orderId: string, token: string) {
  const response = await getOrder(orderId, token);
  if (response.status !== 200) throw new Error(`get order failed: ${response.status}`);
  return orderBody.parse(response.body);
}

async function ledgerOf(orgId: string, token: string) {
  return ledgerBody.parse((await ledger(orgId, token, "?limit=100")).body);
}

/** `sold/held` of a ticket type, straight from the database. */
const inventoryOf = (ticketTypeId: string) =>
  psql(`SELECT sold || '/' || held FROM ticket_types WHERE id = '${ticketTypeId}'`);

/** An order's status as stored, not as order views show it. */
const statusOf = (orderId: string) => psql(`SELECT status FROM orders WHERE id = '${orderId}'`);

/** Two Complimentary Tickets of the ticket type named General. */
const COMPS_CSV =
  "email,name,ticket_type\ncomp1@example.com,Comp,General\ncomp2@example.com,Comp,General\n";

/** "<comps> <comps not void>" of an event. */
const compsOf = (eventId: string) =>
  psql(`SELECT count(*) || ' ' || count(*) FILTER (WHERE status <> 'void') FROM tickets
    WHERE event_id = '${eventId}' AND order_id IS NULL`);

const waitlistLength = (ticketTypeId: string) =>
  psql(`SELECT count(*) FROM waitlist_entries WHERE ticket_type_id = '${ticketTypeId}'`);

const cancel = (sale: { orgId: string; eventId: string; owner: { token: string } }) =>
  eventAction(sale.orgId, sale.eventId, "cancel", sale.owner.token);

describe("cancelling an event with paid orders", () => {
  it("voids every ticket and refunds each paid order once, so the ledger nets to zero", async () => {
    const sale = await paidSale({ price_cents: 1500 }, 3);
    const second = await paidOrder(sale.eventId, sale.buyer.token, {
      items: [{ ticket_type_id: sale.ticketTypeId, quantity: 2 }],
    });
    const [first] = idsOf(sale.tickets);
    const partial = await refund(sale.orgId, sale.order.id, sale.owner.token, {
      ticket_ids: [first],
    });
    expect(partial.status).toBe(201);

    const response = await cancel(sale);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ event: { id: sale.eventId, status: "cancelled" } });
    for (const orderId of [sale.order.id, second.order.id]) {
      const { order, tickets } = await orderWithTickets(orderId, sale.buyer.token);
      expect(order.status).toBe("refunded");
      expect(tickets.map((t) => t.status)).toEqual(tickets.map(() => "void"));
    }
    const { items, summary } = await ledgerOf(sale.orgId, sale.owner.token);
    const refunds = items.filter((entry) => entry.type === "refund");
    expect(refunds.map((r) => [r.order_id, r.amount_cents])).toEqual(
      expect.arrayContaining([
        [sale.order.id, 1500],
        [sale.order.id, 3000],
        [second.order.id, 3000],
      ]),
    );
    expect(refunds).toHaveLength(3);
    expect(summary).toEqual({ gross_cents: 7500, refunded_cents: 7500, net_cents: 0 });
    expect(await inventoryOf(sale.ticketTypeId)).toBe("0/0");
  });

  it("refunds a free order with a zero refund entry", async () => {
    const sale = await paidSale({ price_cents: 0 }, 2);

    expect((await cancel(sale)).status).toBe(200);

    const { order, tickets } = await orderWithTickets(sale.order.id, sale.buyer.token);
    expect(order.status).toBe("refunded");
    expect(tickets.every((t) => t.status === "void")).toBe(true);
    const { items, summary } = await ledgerOf(sale.orgId, sale.owner.token);
    expect(items.filter((e) => e.type === "refund").map((e) => e.amount_cents)).toEqual([0]);
    expect(summary).toEqual({ gross_cents: 0, refunded_cents: 0, net_cents: 0 });
  });

  it("voids and refunds checked-in tickets and voids comps without a ledger entry, after the start", async () => {
    const sale = await paidSale({ name: "General", price_cents: 1200 }, 2);
    const scanned = await api(
      `/api/orgs/${sale.orgId}/events/${sale.eventId}/check-in`,
      jsonRequest("POST", { code: sale.tickets[0]?.code }, sale.owner.token),
    );
    expect(scanned.status).toBe(200);
    const imported = await importCsv(sale.orgId, sale.eventId, sale.owner.token, COMPS_CSV);
    expect(imported.status).toBe(200);
    await psql(
      `UPDATE events SET starts_at = now() - interval '1 hour' WHERE id = '${sale.eventId}'`,
    );

    expect((await cancel(sale)).status).toBe(200);

    const { order, tickets } = await orderWithTickets(sale.order.id, sale.buyer.token);
    expect(order.status).toBe("refunded");
    expect(tickets.every((t) => t.status === "void")).toBe(true);
    expect(await compsOf(sale.eventId)).toBe("2 0");
    const { items, summary } = await ledgerOf(sale.orgId, sale.owner.token);
    expect(items.filter((e) => e.type === "refund").map((e) => e.amount_cents)).toEqual([2400]);
    expect(summary).toEqual({ gross_cents: 2400, refunded_cents: 2400, net_cents: 0 });
    expect(await inventoryOf(sale.ticketTypeId)).toBe("0/0");
  });
});

describe("cancelling an event with pending orders and a waitlist", () => {
  it("cancels pending orders, releases their holds and promotes nobody", async () => {
    const sale = await onSale({ price_cents: 900, quantity: 2 });
    const paid = await paidOrder(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId));
    const holder = await registeredUser("Holder");
    const pendingId = await createdOrderId(sale.eventId, holder.token, oneLine(sale.ticketTypeId));
    const waiting = await waitingUsers(sale.eventId, sale.ticketTypeId, 2);

    expect((await cancel(sale)).status).toBe(200);

    expect((await orderWithTickets(pendingId, holder.token)).order.status).toBe("cancelled");
    expect((await orderWithTickets(paid.order.id, sale.buyer.token)).order.status).toBe("refunded");
    expect(await waitlistLength(sale.ticketTypeId)).toBe("0");
    for (const user of waiting) expect(await myOrders(user.token)).toEqual([]);
    expect(await inventoryOf(sale.ticketTypeId)).toBe("0/0");
    const paying = await payOrder(pendingId, holder.token, { card_number: GOOD_CARD });
    expect(paying.status).toBe(409);
  });

  it("releases holds across ticket types, and an overdue order ends expired, not cancelled", async () => {
    const sale = await onSale({ price_cents: 400 }, { price_cents: 600 });
    const [first, second] = pair(sale.ticketTypeIds);
    const both = await createdOrderId(sale.eventId, sale.buyer.token, {
      items: [
        { ticket_type_id: second, quantity: 2 },
        { ticket_type_id: first, quantity: 1 },
      ],
    });
    const late = await registeredUser("Late");
    const overdue = await createdOrderId(sale.eventId, late.token, oneLine(first, 3));
    await psql(
      `UPDATE orders SET expires_at = now() - interval '1 second' WHERE id = '${overdue}'`,
    );

    expect((await cancel(sale)).status).toBe(200);

    expect(await statusOf(both)).toBe("cancelled");
    expect(await statusOf(overdue)).toBe("expired");
    expect(await inventoryOf(first)).toBe("0/0");
    expect(await inventoryOf(second)).toBe("0/0");
  });

  it("cancels a draft with nothing to undo, and a second cancel is 409", async () => {
    const sale = await onSale();
    expect((await cancel(sale)).status).toBe(200);

    const again = await cancel(sale);

    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ error: { code: "event_cancelled" } });
    expect((await ledgerOf(sale.orgId, sale.owner.token)).items).toEqual([]);
  });
});

const receivers: ReturnType<typeof startReceiver>[] = [];
afterEach(async () => {
  await Promise.all(receivers.splice(0).map((r) => r.stop()));
});

describe.runIf(canDeliver)("event cancellation webhooks", () => {
  it("fires order.refunded per refunded order and event.cancelled once, without ticket codes", async () => {
    const sale = await paidSale({ price_cents: 700 }, 2);
    const second = await paidOrder(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId));
    const receiver = startReceiver();
    receivers.push(receiver);
    const hook = await createWebhook(sale.orgId, sale.owner.token, {
      url: receiver.url(),
      events: ["order.refunded", "event.cancelled"],
    });
    expect(hook.status).toBe(201);

    const cancelled = await cancel(sale);

    const received = await receiver.waitFor(3);
    const byType = (type: string) => received.filter((r) => r.body.type === type);
    expect(byType("event.cancelled").map((r) => r.body.data)).toEqual([cancelled.body]);
    const refunds = byType("order.refunded").map((r) => r.body.data);
    expect(refunds).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          order: expect.objectContaining({ id: sale.order.id, status: "refunded" }),
          refund: expect.objectContaining({ amount_cents: 1400 }),
        }),
        expect.objectContaining({
          order: expect.objectContaining({ id: second.order.id, status: "refunded" }),
          refund: expect.objectContaining({ amount_cents: 700 }),
        }),
      ]),
    );
    for (const ticket of [...sale.tickets, ...second.tickets]) {
      for (const r of received) expect(r.text).not.toContain(ticket.code);
    }
    await Bun.sleep(1000);
    expect(receiver.received).toHaveLength(3);
  });
});

// The cancel goes first and waits on the ticket type; then the other request starts. If it
// could lock the order before the event, it would wait on the ticket type too while
// holding the order the cancel needs next: a deadlock once the type is free.
async function cancelAhead(
  sale: Awaited<ReturnType<typeof onSale>>,
  other: () => Promise<{ status: number }>,
) {
  const lock = await holdRowLock("ticket_types", sale.ticketTypeId, 1.5);
  const cancelling = cancel(sale);
  await Bun.sleep(400);
  const racing = other();
  const [cancelled, raced] = await Promise.all([cancelling, racing]);
  await lock.released;
  return { cancelled, raced };
}

describe("cancelling an event while a payment or refund waits on the same rows", () => {
  it("refuses a payment that arrives during the cancel", async () => {
    const sale = await onSale({ price_cents: 1000, quantity: 5 });
    const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId),
    );

    const { cancelled, raced } = await cancelAhead(sale, () =>
      payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD }),
    );

    expect(cancelled.status).toBe(200);
    expect(raced.status).toBe(409);
    expect((await orderWithTickets(orderId, sale.buyer.token)).order.status).toBe("cancelled");
    expect((await ledgerOf(sale.orgId, sale.owner.token)).summary.gross_cents).toBe(0);
  });

  it("refuses a comp import that arrives during the cancel", async () => {
    const sale = await onSale({ name: "General", quantity: 5 });

    const { cancelled, raced } = await cancelAhead(sale, () =>
      importCsv(sale.orgId, sale.eventId, sale.owner.token, COMPS_CSV),
    );

    expect(cancelled.status).toBe(200);
    expect(raced.status).toBe(409);
    expect(await compsOf(sale.eventId)).toBe("0 0");
    expect(await inventoryOf(sale.ticketTypeId)).toBe("0/0");
  });

  it("refuses a refund that arrives during the cancel, and the cancel refunds everything", async () => {
    const sale = await paidSale({ price_cents: 1000 }, 2);

    const { cancelled, raced } = await cancelAhead(sale, () =>
      refund(sale.orgId, sale.order.id, sale.owner.token, { ticket_ids: [sale.tickets[0]?.id] }),
    );

    expect(cancelled.status).toBe(200);
    expect(raced.status).toBe(409);
    const { items, summary } = await ledgerOf(sale.orgId, sale.owner.token);
    expect(items.filter((e) => e.type === "refund").map((e) => e.amount_cents)).toEqual([2000]);
    expect(summary).toEqual({ gross_cents: 2000, refunded_cents: 2000, net_cents: 0 });
  });
});

describe("cancelling an event under concurrency", () => {
  it("refunds every payment that races it, so no order stays paid or pending", async () => {
    const sale = await onSale({ price_cents: 1000, quantity: 50 });
    const buyers = await Promise.all(
      Array.from({ length: 10 }, (_, i) => registeredUser(`Buyer ${i}`)),
    );
    const orders = await Promise.all(
      buyers.map(async (buyer) => ({
        buyer,
        id: await createdOrderId(sale.eventId, buyer.token, oneLine(sale.ticketTypeId, 2)),
      })),
    );

    const [cancelled, ...actions] = await Promise.all([
      cancel(sale),
      ...orders.map(({ buyer, id }, i) =>
        i % 3 === 0
          ? cancelOrder(id, buyer.token)
          : payOrder(id, buyer.token, { card_number: GOOD_CARD }),
      ),
    ]);

    expect(cancelled?.status).toBe(200);
    expect(actions.map((a) => a.status).every((s) => s === 200 || s === 409)).toBe(true);
    for (const { buyer, id } of orders) {
      const { order, tickets } = await orderWithTickets(id, buyer.token);
      expect(["refunded", "cancelled"]).toContain(order.status);
      expect(tickets.every((t) => t.status === "void")).toBe(true);
    }
    const { summary } = await ledgerOf(sale.orgId, sale.owner.token);
    expect(summary.refunded_cents).toBe(summary.gross_cents);
    expect(await inventoryOf(sale.ticketTypeId)).toBe("0/0");
  });

  it("keeps the ledger balanced when refunds and promotions race it", async () => {
    const sale = await onSale({ price_cents: 500, quantity: 6 });
    const paid = await paidOrder(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId, 6));
    const waiting = await waitingUsers(sale.eventId, sale.ticketTypeId, 6);

    const [cancelled, ...refunds] = await Promise.all([
      cancel(sale),
      ...paid.tickets.map((ticket) =>
        refund(sale.orgId, paid.order.id, sale.owner.token, { ticket_ids: [ticket.id] }),
      ),
    ]);

    expect(cancelled?.status).toBe(200);
    expect(refunds.map((r) => r.status).every((s) => s === 201 || s === 409)).toBe(true);
    const { order, tickets } = await orderWithTickets(paid.order.id, sale.buyer.token);
    expect(order.status).toBe("refunded");
    expect(tickets.every((t) => t.status === "void")).toBe(true);
    const { items, summary } = await ledgerOf(sale.orgId, sale.owner.token);
    expect(summary).toEqual({ gross_cents: 3000, refunded_cents: 3000, net_cents: 0 });
    expect(items.filter((e) => e.type === "refund").map((e) => e.amount_cents)).not.toContain(0);
    for (const user of waiting) {
      for (const promoted of await myOrders(user.token)) {
        expect(promoted.status).toBe("cancelled");
      }
    }
    expect(await waitlistLength(sale.ticketTypeId)).toBe("0");
    expect(await inventoryOf(sale.ticketTypeId)).toBe("0/0");
  });

  it("voids every comp an import racing it commits, and later imports get 409", async () => {
    const sale = await onSale({ name: "General", quantity: 50 });

    const [cancelled, ...imports] = await Promise.all([
      cancel(sale),
      ...Array.from({ length: 6 }, () =>
        importCsv(sale.orgId, sale.eventId, sale.owner.token, COMPS_CSV),
      ),
    ]);

    expect(cancelled?.status).toBe(200);
    for (const response of imports) {
      if (response.status === 200) continue;
      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ error: { code: "event_cancelled" } });
    }
    const committed = imports.filter((r) => r.status === 200).length;
    expect(await compsOf(sale.eventId)).toBe(`${committed * 2} 0`);
    expect(await inventoryOf(sale.ticketTypeId)).toBe("0/0");
  });

  it("lets orders created during the cancel either fail or end cancelled", async () => {
    const sale = await onSale({ price_cents: 300, quantity: 50 });
    const buyers = await Promise.all(
      Array.from({ length: 8 }, (_, i) => registeredUser(`Late ${i}`)),
    );

    const [cancelled, ...created] = await Promise.all([
      cancel(sale),
      ...buyers.map((buyer) => createOrder(sale.eventId, buyer.token, oneLine(sale.ticketTypeId))),
    ]);

    expect(cancelled?.status).toBe(200);
    for (const [i, response] of created.entries()) {
      if (response.status === 404) continue;
      expect(response.status).toBe(201);
      const { order } = orderBody.parse(response.body);
      const buyer = buyers[i];
      if (!buyer) throw new Error("missing buyer");
      expect((await orderWithTickets(order.id, buyer.token)).order.status).toBe("cancelled");
    }
    expect(await inventoryOf(sale.ticketTypeId)).toBe("0/0");
  });
});
