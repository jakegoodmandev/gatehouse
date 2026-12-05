import { describe, expect, it } from "vitest";
import { registeredUser } from "./test/auth.ts";
import { api } from "./test/http.ts";
import { createdOrderId, GOOD_CARD, oneLine, onSale, orderBody, payOrder } from "./test/orders.ts";
import { addMember } from "./test/orgs.ts";
import { idsOf, ledger, ledgerBody, paidOrder, paidSale, refund } from "./test/refunds.ts";

describe("GET /orgs/{orgId}/ledger", () => {
  it("lists a payment entry for the total and a refund entry for each refund", async () => {
    const sale = await paidSale({ price_cents: 1250 }, 3);
    const [first, second] = idsOf(sale.tickets);
    await refund(sale.orgId, sale.order.id, sale.owner.token, { ticket_ids: [first] });
    await refund(sale.orgId, sale.order.id, sale.owner.token, { ticket_ids: [second] });

    const response = await ledger(sale.orgId, sale.owner.token);

    expect(response.status).toBe(200);
    const body = ledgerBody.parse(response.body);
    expect(body.items).toMatchObject([
      { org_id: sale.orgId, order_id: sale.order.id, type: "payment", amount_cents: 3750 },
      { order_id: sale.order.id, type: "refund", amount_cents: 1250 },
      { order_id: sale.order.id, type: "refund", amount_cents: 1250 },
    ]);
    for (const entry of body.items) expect(entry.created_at).toMatch(/Z$/);
    expect(body.next_cursor).toBeNull();
    expect(body.summary).toEqual({ gross_cents: 3750, refunded_cents: 2500, net_cents: 1250 });
  });

  it("writes nothing for a free order", async () => {
    const sale = await paidSale({ price_cents: 0 }, 2);
    const body = ledgerBody.parse((await ledger(sale.orgId, sale.owner.token)).body);
    expect(body.items).toEqual([]);
    expect(body.summary).toEqual({ gross_cents: 0, refunded_cents: 0, net_cents: 0 });
  });

  it("pages oldest first, with a summary of the whole org on every page", async () => {
    const sale = await onSale({ price_cents: 100, quantity: 50 });
    for (const quantity of [1, 2, 3]) {
      await paidOrder(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId, quantity));
    }
    const summary = { gross_cents: 600, refunded_cents: 0, net_cents: 600 };

    const pages = [];
    let query = "?limit=2";
    for (;;) {
      const response = await ledger(sale.orgId, sale.owner.token, query);
      expect(response.status).toBe(200);
      const page = ledgerBody.parse(response.body);
      pages.push(page);
      if (!page.next_cursor) break;
      query = `?limit=2&cursor=${encodeURIComponent(page.next_cursor)}`;
    }

    expect(pages.map((p) => p.items.map((e) => e.amount_cents))).toEqual([[100, 200], [300]]);
    for (const page of pages) expect(page.summary).toEqual(summary);
  });

  it("rejects a bad limit or a cursor from another list", async () => {
    const sale = await onSale({ price_cents: 100 });
    for (const q of [1, 1]) {
      await paidOrder(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId, q));
    }
    const orders = await api(`/api/orgs/${sale.orgId}/orders?limit=1`, {
      headers: { authorization: `Bearer ${sale.owner.token}` },
    });
    const foreignCursor = (orders.body as { next_cursor: string }).next_cursor;

    for (const query of ["?limit=0", "?limit=x", `?cursor=${foreignCursor}`, "?cursor=junk"]) {
      const response = await ledger(sale.orgId, sale.owner.token, query);
      expect({ query, status: response.status }).toEqual({ query, status: 400 });
    }
  });

  it("covers only this org", async () => {
    const mine = await paidSale({ price_cents: 500 }, 1);
    await paidSale({ price_cents: 900 }, 2);

    const body = ledgerBody.parse((await ledger(mine.orgId, mine.owner.token)).body);

    expect(body.items.map((e) => e.order_id)).toEqual([mine.order.id]);
    expect(body.summary.gross_cents).toBe(500);
  });

  it("is 401 without a token, 404 for non-members and 403 for staff", async () => {
    const sale = await paidSale({}, 1);
    const staff = await registeredUser("Staff");
    await addMember(sale.orgId, sale.owner.token, { email: staff.email, role: "staff" });

    expect((await api(`/api/orgs/${sale.orgId}/ledger`)).status).toBe(401);
    const outsider = await ledger(sale.orgId, sale.buyer.token);
    expect(outsider.status).toBe(404);
    expect(outsider.body).toMatchObject({ error: { code: "not_found" } });
    const forbidden = await ledger(sale.orgId, staff.token, "?limit=0");
    expect(forbidden.status).toBe(403);
    expect(forbidden.body).toMatchObject({ error: { code: "forbidden" } });
  });

  it("balances after concurrent buying and refunding", async () => {
    const sale = await onSale(
      { price_cents: 1100, quantity: 100, max_per_order: 5 },
      { price_cents: 350, quantity: 100, max_per_order: 5 },
    );
    const buyers = await Promise.all(Array.from({ length: 8 }, () => registeredUser("Buyer")));
    const [general, cheap] = sale.ticketTypeIds;
    const body = {
      items: [
        { ticket_type_id: general, quantity: 2 },
        { ticket_type_id: cheap, quantity: 3 },
      ],
    };

    // Each buyer buys and pays twice while the owner refunds what is already paid.
    const paid: { orderId: string; total: number; tickets: { id: string; price: number }[] }[] = [];
    const refundedPrices: number[] = [];
    const refunds: Promise<void>[] = [];
    const buy = async (token: string) => {
      const orderId = await createdOrderId(sale.eventId, token, body);
      const response = await payOrder(orderId, token, { card_number: GOOD_CARD });
      expect(response.status).toBe(200);
      const { order, tickets } = orderBody.parse(response.body);
      paid.push({
        orderId,
        total: order.total_cents,
        tickets: tickets.map((t) => ({ id: t.id, price: t.price_cents })),
      });
      // Refund a different slice of each order, some concurrently with the next purchase.
      const slice = tickets.slice(0, 1 + (paid.length % 4));
      const refundSlice = async () => {
        const r = await refund(sale.orgId, orderId, sale.owner.token, { ticket_ids: idsOf(slice) });
        expect(r.status).toBe(201);
        refundedPrices.push(...slice.map((t) => t.price_cents));
      };
      refunds.push(refundSlice());
    };
    await Promise.all(
      buyers.map(async (buyer) => {
        await buy(buyer.token);
        await buy(buyer.token);
      }),
    );
    await Promise.all(refunds);

    const response = await ledger(sale.orgId, sale.owner.token, "?limit=100");
    const { summary, items } = ledgerBody.parse(response.body);
    const gross = paid.reduce((sum, order) => sum + order.total, 0);
    const refunded = refundedPrices.reduce((sum, price) => sum + price, 0);
    expect(paid).toHaveLength(16);
    expect(items).toHaveLength(32);
    expect(summary).toEqual({
      gross_cents: gross,
      refunded_cents: refunded,
      net_cents: gross - refunded,
    });
  });
});
