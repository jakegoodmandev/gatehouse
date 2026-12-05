import { describe, expect, it } from "vitest";
import { eventAction } from "./test/events.ts";
import { getOrder, orderBody } from "./test/orders.ts";
import { idsOf, ledger, ledgerBody, paidOrder, paidSale, refund } from "./test/refunds.ts";

async function orderWithTickets(orderId: string, token: string) {
  const response = await getOrder(orderId, token);
  if (response.status !== 200) throw new Error(`get order failed: ${response.status}`);
  return orderBody.parse(response.body);
}

async function ledgerOf(orgId: string, token: string) {
  return ledgerBody.parse((await ledger(orgId, token, "?limit=100")).body);
}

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

    const response = await eventAction(sale.orgId, sale.eventId, "cancel", sale.owner.token);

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
  });
});
