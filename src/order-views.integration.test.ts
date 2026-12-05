import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { registeredUser } from "./test/auth.ts";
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
import { addMember, authed, orgWithOwner } from "./test/orgs.ts";

const page = z.object({
  items: z.array(z.object({ id: z.string() }).passthrough()),
  next_cursor: z.string().nullable(),
});

const list = async (path: string, token: string) => {
  const response = await api(path, authed(token));
  expect(response.status).toBe(200);
  return page.parse(response.body);
};

/** Every item of a paginated list, following cursors with the given page size. */
async function listAll(path: string, token: string, limit: number) {
  const ids: string[] = [];
  let cursor: string | null = null;
  do {
    const query = `?limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const body = await list(`${path}${query}`, token);
    ids.push(...body.items.map((item) => item.id));
    cursor = body.next_cursor;
  } while (cursor);
  return ids;
}

async function paidOrder(sale: Awaited<ReturnType<typeof onSale>>, quantity = 1) {
  const orderId = await createdOrderId(
    sale.eventId,
    sale.buyer.token,
    oneLine(sale.ticketTypeId, quantity),
  );
  const paid = await payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD });
  expect(paid.status).toBe(200);
  return orderBody.parse(paid.body);
}

describe("GET /orders/{orderId}", () => {
  it("shows the buyer their order with its tickets and codes", async () => {
    const sale = await onSale();
    const paid = await paidOrder(sale, 2);

    const response = await getOrder(paid.order.id, sale.buyer.token);

    expect(response.status).toBe(200);
    const view = orderBody.parse(response.body);
    expect(view.order).toEqual(paid.order);
    expect(view.tickets.map((t) => t.code).toSorted()).toEqual(
      paid.tickets.map((t) => t.code).toSorted(),
    );
  });

  it("shows a pending order without tickets", async () => {
    const sale = await onSale();
    const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId),
    );
    const view = orderBody.parse((await getOrder(orderId, sale.buyer.token)).body);
    expect(view.order.status).toBe("pending");
    expect(view.tickets).toEqual([]);
  });

  it("shows the order to the org's owners and staff, ticket codes included", async () => {
    const sale = await onSale();
    const paid = await paidOrder(sale);
    const staff = await registeredUser("Staff");
    await addMember(sale.orgId, sale.owner.token, { email: staff.email, role: "staff" });

    for (const member of [sale.owner, staff]) {
      const response = await getOrder(paid.order.id, member.token);
      expect(response.status).toBe(200);
      expect(orderBody.parse(response.body).tickets[0]?.code).toBe(paid.tickets[0]?.code);
    }
  });

  it("is 404 for anyone else, unknown ids and other orgs' members, and 401 without a token", async () => {
    const sale = await onSale();
    const paid = await paidOrder(sale);
    const stranger = await registeredUser("Stranger");
    const otherOrg = await orgWithOwner();

    expect((await getOrder(paid.order.id, null)).status).toBe(401);
    expect((await getOrder(paid.order.id, stranger.token)).status).toBe(404);
    expect((await getOrder(paid.order.id, otherOrg.owner.token)).status).toBe(404);
    expect((await getOrder(randomUUID(), sale.buyer.token)).status).toBe(404);
    expect((await getOrder("nope", sale.buyer.token)).status).toBe(404);
  });
});

describe("GET /me/orders and /me/tickets", () => {
  it("lists only the caller's orders, oldest first, across pages", async () => {
    const sale = await onSale({ quantity: 50 });
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      ids.push(await createdOrderId(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId)));
    }
    const other = await registeredUser("Other");
    await createdOrderId(sale.eventId, other.token, oneLine(sale.ticketTypeId));

    expect(await listAll("/api/me/orders", sale.buyer.token, 2)).toEqual(ids);
    const first = await list("/api/me/orders?limit=1", sale.buyer.token);
    expect(first.items[0]).toMatchObject({
      status: "pending",
      items: [{ ticket_type_id: sale.ticketTypeId }],
    });
  });

  it("lists the tickets held by the caller's email, with codes", async () => {
    const sale = await onSale();
    const paid = await paidOrder(sale, 3);
    const other = await registeredUser("Other");

    const listed = await listAll("/api/me/tickets", sale.buyer.token, 2);
    expect(listed.toSorted()).toEqual(paid.tickets.map((t) => t.id).toSorted());
    const first = await list("/api/me/tickets?limit=1", sale.buyer.token);
    expect(first.items[0]).toMatchObject({
      holder_email: sale.buyer.email,
      code: expect.any(String),
    });
    expect((await list("/api/me/tickets", other.token)).items).toEqual([]);
  });

  it("rejects bad paging and a cursor from another list", async () => {
    const sale = await onSale({ quantity: 10 });
    await createdOrderId(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId));
    await createdOrderId(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId));
    const { next_cursor } = await list("/api/me/orders?limit=1", sale.buyer.token);
    expect(next_cursor).not.toBeNull();

    expect((await api("/api/me/orders?limit=0", authed(sale.buyer.token))).status).toBe(400);
    const foreign = `/api/me/tickets?cursor=${encodeURIComponent(next_cursor ?? "")}`;
    expect((await api(foreign, authed(sale.buyer.token))).status).toBe(400);
    expect((await api("/api/me/orders")).status).toBe(401);
  });
});

describe("GET /orgs/{orgId}/orders", () => {
  it("lists every order for the org's events to owners and staff, oldest first", async () => {
    const sale = await onSale({ quantity: 50 });
    const ids: string[] = [];
    for (const buyer of [sale.buyer, await registeredUser("B2"), await registeredUser("B3")]) {
      ids.push(await createdOrderId(sale.eventId, buyer.token, oneLine(sale.ticketTypeId)));
    }
    const elsewhere = await onSale();
    await createdOrderId(elsewhere.eventId, sale.buyer.token, oneLine(elsewhere.ticketTypeId));
    const staff = await registeredUser("Staff");
    await addMember(sale.orgId, sale.owner.token, { email: staff.email, role: "staff" });

    for (const member of [sale.owner, staff]) {
      expect(await listAll(`/api/orgs/${sale.orgId}/orders`, member.token, 2)).toEqual(ids);
    }
  });

  it("is 404 for non-members", async () => {
    const sale = await onSale();
    const response = await api(`/api/orgs/${sale.orgId}/orders`, authed(sale.buyer.token));
    expect(response.status).toBe(404);
  });
});
