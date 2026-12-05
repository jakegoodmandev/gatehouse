import { describe, expect, it } from "vitest";
import { z } from "zod";
import { jsonRequest, registeredUser } from "./test/auth.ts";
import { publishedEvent } from "./test/events.ts";
import { api } from "./test/http.ts";
import {
  createdOrderId,
  getOrder,
  GOOD_CARD,
  oneLine,
  onSale,
  orderBody,
  payOrder,
} from "./test/orders.ts";
import { addMember, orgWithOwner } from "./test/orgs.ts";
import { canDeliver, startReceiver } from "./test/receiver.ts";
import { refund } from "./test/refunds.ts";
import { createWebhook } from "./test/webhooks.ts";

const ticketBody = z.object({ ticket: orderBody.shape.tickets.element });

const checkIn = (orgId: string, eventId: string, token: string, body: unknown) =>
  api(`/api/orgs/${orgId}/events/${eventId}/check-in`, jsonRequest("POST", body, token));

/** A sale with `quantity` paid Tickets for the buyer. */
async function paidTickets(quantity = 1, overrides: object = {}) {
  const sale = await onSale({ price_cents: 1000, ...overrides });
  const orderId = await createdOrderId(
    sale.eventId,
    sale.buyer.token,
    oneLine(sale.ticketTypeId, quantity),
  );
  const paid = await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD });
  if (paid.status !== 200) throw new Error(`pay failed: ${paid.status}`);
  return { ...sale, orderId, tickets: orderBody.parse(paid.body).tickets };
}

const errorBody = z.object({ error: z.object({ code: z.string() }) });
const errorCode = (body: unknown) => errorBody.safeParse(body).data?.error.code;

function first<T>(items: readonly T[]): T {
  const [item] = items;
  if (!item) throw new Error("expected an item");
  return item;
}

describe("check-in", () => {
  it("checks in a valid ticket with a checked_in_at timestamp", async () => {
    const sale = await paidTickets();
    const ticket = first(sale.tickets);
    const before = Date.now();

    const response = await checkIn(sale.orgId, sale.eventId, sale.owner.token, {
      code: ticket.code,
    });

    expect(response.status).toBe(200);
    const body = ticketBody.parse(response.body);
    expect(body.ticket).toMatchObject({
      id: ticket.id,
      code: ticket.code,
      status: "checked_in",
      holder_email: sale.buyer.email,
    });
    const checkedInAt = body.ticket.checked_in_at ?? "";
    expect(checkedInAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/);
    expect(Date.parse(checkedInAt)).toBeGreaterThanOrEqual(before - 5_000);
  });

  it("gives 409 already_checked_in on a second scan and keeps the first timestamp", async () => {
    const sale = await paidTickets();
    const { code, id } = first(sale.tickets);
    const firstScan = await checkIn(sale.orgId, sale.eventId, sale.owner.token, { code });
    expect(firstScan.status).toBe(200);

    const secondScan = await checkIn(sale.orgId, sale.eventId, sale.owner.token, { code });
    expect(secondScan.status).toBe(409);
    expect(secondScan.body).toMatchObject({ error: { code: "already_checked_in" } });

    const order = await getOrder(sale.orderId, sale.buyer.token);
    const ticket = orderBody.parse(order.body).tickets.find((t) => t.id === id);
    expect(ticket).toMatchObject({
      status: "checked_in",
      checked_in_at: ticketBody.parse(firstScan.body).ticket.checked_in_at,
    });
  });

  it("lets exactly one of many concurrent scans of one code succeed", async () => {
    const sale = await paidTickets();
    const { code } = first(sale.tickets);

    const scans = await Promise.all(
      Array.from({ length: 10 }, () =>
        checkIn(sale.orgId, sale.eventId, sale.owner.token, { code }),
      ),
    );

    const statuses = scans.map((scan) => scan.status);
    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    expect(statuses.filter((status) => status === 409)).toHaveLength(9);
  });

  it("checks in each ticket of an order separately", async () => {
    const sale = await paidTickets(2);
    const [one, two] = sale.tickets;
    if (!one || !two) throw new Error("expected two tickets");
    const scan = await checkIn(sale.orgId, sale.eventId, sale.owner.token, { code: one.code });
    expect(scan.status).toBe(200);

    const other = await checkIn(sale.orgId, sale.eventId, sale.owner.token, { code: two.code });
    expect(other.status).toBe(200);
    expect(other.body).toMatchObject({ ticket: { id: two.id, status: "checked_in" } });
  });

  it("gives 404 for an unknown code", async () => {
    const sale = await paidTickets();

    const response = await checkIn(sale.orgId, sale.eventId, sale.owner.token, {
      code: "AAAAAAAAAAAAAAAAAAAAAAAA",
    });

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ error: { code: "not_found" } });
  });

  it("gives 404 for an empty or huge code and 400 for a NUL byte", async () => {
    const sale = await paidTickets();
    const scan = (code: string) => checkIn(sale.orgId, sale.eventId, sale.owner.token, { code });

    const [empty, huge, nul] = await Promise.all([
      scan(""),
      scan("A".repeat(100_000)),
      scan("a\u0000b"),
    ]);

    expect(empty.status).toBe(404);
    expect(huge.status).toBe(404);
    expect(nul.status).toBe(400);
  });

  it("gives 404 for a ticket of another event in the same org", async () => {
    const sale = await paidTickets();
    const otherEvent = await publishedEvent(sale.orgId, sale.owner.token);

    const response = await checkIn(sale.orgId, otherEvent.eventId, sale.owner.token, {
      code: first(sale.tickets).code,
    });

    expect(response.status).toBe(404);
    const order = await getOrder(sale.orderId, sale.buyer.token);
    expect(orderBody.parse(order.body).tickets[0]?.status).toBe("valid");
  });

  it("gives 409 ticket_void for a refunded ticket", async () => {
    const sale = await paidTickets(2);
    const [refunded, kept] = sale.tickets;
    if (!refunded || !kept) throw new Error("expected two tickets");
    const refundResponse = await refund(sale.orgId, sale.orderId, sale.owner.token, {
      ticket_ids: [refunded.id],
    });
    expect(refundResponse.status).toBe(201);

    const response = await checkIn(sale.orgId, sale.eventId, sale.owner.token, {
      code: refunded.code,
    });
    const other = await checkIn(sale.orgId, sale.eventId, sale.owner.token, { code: kept.code });

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ error: { code: "ticket_void" } });
    expect(other.status).toBe(200);
  });

  it("makes a checked-in ticket unrefundable with 409 ticket_checked_in", async () => {
    const sale = await paidTickets(2);
    const [checkedIn, other] = sale.tickets;
    if (!checkedIn || !other) throw new Error("expected two tickets");
    const scan = await checkIn(sale.orgId, sale.eventId, sale.owner.token, {
      code: checkedIn.code,
    });
    expect(scan.status).toBe(200);

    const response = await refund(sale.orgId, sale.orderId, sale.owner.token, {
      ticket_ids: [other.id, checkedIn.id],
    });

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ error: { code: "ticket_checked_in" } });
    const order = orderBody.parse((await getOrder(sale.orderId, sale.buyer.token)).body);
    expect(order.order.status).toBe("paid");
    expect(order.tickets.find((t) => t.id === other.id)?.status).toBe("valid");
  });

  it("lets exactly one of a concurrent refund and check-in of one ticket win", async () => {
    const sale = await paidTickets();
    const ticket = first(sale.tickets);

    const [refundResponse, scan] = await Promise.all([
      refund(sale.orgId, sale.orderId, sale.owner.token, { ticket_ids: [ticket.id] }),
      checkIn(sale.orgId, sale.eventId, sale.owner.token, { code: ticket.code }),
    ]);

    const order = orderBody.parse((await getOrder(sale.orderId, sale.buyer.token)).body);
    const outcome = [
      scan.status,
      errorCode(scan.body) ?? null,
      refundResponse.status,
      errorCode(refundResponse.body) ?? null,
      order.tickets[0]?.status,
    ];
    expect([
      [200, null, 409, "ticket_checked_in", "checked_in"],
      [409, "ticket_void", 201, null, "void"],
    ]).toContainEqual(outcome);
  });

  it("lets staff check in", async () => {
    const sale = await paidTickets();
    const staff = await registeredUser("Door");
    await addMember(sale.orgId, sale.owner.token, { email: staff.email, role: "staff" });

    const response = await checkIn(sale.orgId, sale.eventId, staff.token, {
      code: first(sale.tickets).code,
    });

    expect(response.status).toBe(200);
  });

  it("hides the event from non-members and other orgs with 404", async () => {
    const sale = await paidTickets();
    const { code } = first(sale.tickets);
    const other = await orgWithOwner();

    const asBuyer = await checkIn(sale.orgId, sale.eventId, sale.buyer.token, { code });
    const viaOtherOrg = await checkIn(other.orgId, sale.eventId, other.owner.token, { code });

    expect(asBuyer.status).toBe(404);
    expect(viaOtherOrg.status).toBe(404);
  });

  it("checks 401, then 404, then 400", async () => {
    const sale = await paidTickets();
    const unknownEvent = "00000000-0000-4000-8000-000000000000";

    const noToken = await api(
      `/api/orgs/${sale.orgId}/events/${sale.eventId}/check-in`,
      jsonRequest("POST", { code: 1 }),
    );
    const badBodyUnknownEvent = await checkIn(sale.orgId, unknownEvent, sale.owner.token, {
      code: 1,
    });
    const badBodies = await Promise.all(
      [{}, { code: 123 }, { code: null }, []].map((body) =>
        checkIn(sale.orgId, sale.eventId, sale.owner.token, body),
      ),
    );

    expect(noToken.status).toBe(401);
    expect(badBodyUnknownEvent.status).toBe(404);
    for (const response of badBodies) {
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: { code: "validation_error" } });
    }
  });
});

describe.runIf(canDeliver)("ticket.checked_in webhook", () => {
  it("sends the checked-in ticket without its code", async () => {
    const sale = await paidTickets();
    const ticket = first(sale.tickets);
    const r = startReceiver();
    try {
      const hook = await createWebhook(sale.orgId, sale.owner.token, {
        url: r.url(),
        events: ["ticket.checked_in"],
      });
      expect(hook.status).toBe(201);

      const scan = await checkIn(sale.orgId, sale.eventId, sale.owner.token, {
        code: ticket.code,
      });
      expect(scan.status).toBe(200);
      const again = await checkIn(sale.orgId, sale.eventId, sale.owner.token, {
        code: ticket.code,
      });
      expect(again.status).toBe(409);

      const [received] = await r.waitFor(1);
      expect(received?.body).toMatchObject({
        type: "ticket.checked_in",
        data: { ticket: { id: ticket.id, event_id: sale.eventId, status: "checked_in" } },
      });
      expect(received?.text).not.toContain(ticket.code);
      expect(received?.body.data.ticket).not.toHaveProperty("code");
      await Bun.sleep(500);
      expect(r.received).toHaveLength(1);
    } finally {
      await r.stop();
    }
  });
});
