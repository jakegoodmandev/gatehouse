import { describe, expect, it } from "vitest";
import { z } from "zod";
import { jsonRequest, registeredUser } from "./test/auth.ts";
import { publishedEvent, updateEvent } from "./test/events.ts";
import { api } from "./test/http.ts";
import { createdOrderId, GOOD_CARD, oneLine, onSale, orderBody, payOrder } from "./test/orders.ts";
import { addMember, authed, orgWithOwner } from "./test/orgs.ts";
import { createdTeamId, joinTeam } from "./test/teams.ts";

const ticketSchema = orderBody.shape.tickets.element;
const attendeePage = z.object({
  items: z.array(ticketSchema),
  next_cursor: z.string().nullable(),
});

const listAttendees = (orgId: string, eventId: string, token: string, query = "") =>
  api(`/api/orgs/${orgId}/events/${eventId}/attendees${query}`, authed(token));

const query = (params: Record<string, string>) => `?${new URLSearchParams(params).toString()}`;

/** Buys and pays `quantity` Tickets for a new user with this name. */
async function buy(sale: { eventId: string; ticketTypeId: string }, name: string, quantity = 1) {
  const buyer = await registeredUser(name);
  const orderId = await createdOrderId(
    sale.eventId,
    buyer.token,
    oneLine(sale.ticketTypeId, quantity),
  );
  const paid = await payOrder(orderId, buyer.token, { card_number: GOOD_CARD });
  if (paid.status !== 200) throw new Error(`pay failed: ${paid.status}`);
  // The list orders one Order's Tickets (all created together) by id.
  const tickets = orderBody.parse(paid.body).tickets.toSorted((a, b) => (a.id < b.id ? -1 : 1));
  return { buyer, tickets };
}

async function page(orgId: string, eventId: string, token: string, q = "") {
  const response = await listAttendees(orgId, eventId, token, q);
  expect(response.status).toBe(200);
  return attendeePage.parse(response.body);
}

describe("attendee list", () => {
  it("lists every ticket of the event, oldest first, with holder, status and code", async () => {
    const sale = await onSale({ price_cents: 1000 });
    const ada = await buy(sale, "Ada Lovelace", 2);
    const grace = await buy(sale, "Grace Hopper");
    const [checkedIn] = grace.tickets;
    if (!checkedIn) throw new Error("no ticket");
    const scan = await api(
      `/api/orgs/${sale.orgId}/events/${sale.eventId}/check-in`,
      jsonRequest("POST", { code: checkedIn.code }, sale.owner.token),
    );
    expect(scan.status).toBe(200);
    const otherEvent = await publishedEvent(sale.orgId, sale.owner.token);
    await buy({ eventId: otherEvent.eventId, ticketTypeId: otherEvent.ticketTypeId }, "Other");

    const { items, next_cursor } = await page(sale.orgId, sale.eventId, sale.owner.token);

    expect(next_cursor).toBeNull();
    expect(items.map((t) => t.id)).toEqual([...ada.tickets, ...grace.tickets].map((t) => t.id));
    expect(items[0]).toMatchObject({
      holder_email: ada.buyer.email,
      holder_name: "Ada Lovelace",
      status: "valid",
      checked_in_at: null,
      code: ada.tickets[0]?.code,
    });
    expect(items[2]).toMatchObject({
      holder_email: grace.buyer.email,
      holder_name: "Grace Hopper",
      status: "checked_in",
      code: checkedIn.code,
    });
    expect(items[2]?.checked_in_at).toMatch(/Z$/);
  });

  it("pages with limit and cursor", async () => {
    const sale = await onSale({ price_cents: 1000, max_per_order: 10 });
    const { tickets } = await buy(sale, "Many", 5);

    const firstPage = await page(sale.orgId, sale.eventId, sale.owner.token, "?limit=2");
    expect(firstPage.items.map((t) => t.id)).toEqual(tickets.slice(0, 2).map((t) => t.id));
    const cursor = firstPage.next_cursor ?? "";
    const rest = await page(
      sale.orgId,
      sale.eventId,
      sale.owner.token,
      query({ limit: "10", cursor }),
    );

    expect(rest.items.map((t) => t.id)).toEqual(tickets.slice(2).map((t) => t.id));
    expect(rest.next_cursor).toBeNull();
  });

  it("rejects a bad limit or a cursor from another list with 400", async () => {
    const sale = await onSale({ price_cents: 1000 });
    await buy(sale, "One", 2);
    const other = await publishedEvent(sale.orgId, sale.owner.token);
    await buy({ eventId: other.eventId, ticketTypeId: other.ticketTypeId }, "Two", 2);
    const otherPage = await page(sale.orgId, other.eventId, sale.owner.token, "?limit=1");

    const badLimit = await listAttendees(sale.orgId, sale.eventId, sale.owner.token, "?limit=0");
    const foreignCursor = await listAttendees(
      sale.orgId,
      sale.eventId,
      sale.owner.token,
      query({ cursor: otherPage.next_cursor ?? "" }),
    );

    expect(badLimit.status).toBe(400);
    expect(foreignCursor.status).toBe(400);
  });

  it("searches holder name and email as a case-insensitive substring", async () => {
    const sale = await onSale({ price_cents: 1000 });
    const ada = await buy(sale, "Ada Lovelace");
    const grace = await buy(sale, "Grace Hopper");

    const byName = await page(sale.orgId, sale.eventId, sale.owner.token, query({ q: "lOVEl" }));
    const emailPart = grace.buyer.email.slice(5, 20).toUpperCase();
    const byEmail = await page(sale.orgId, sale.eventId, sale.owner.token, query({ q: emailPart }));
    const none = await page(sale.orgId, sale.eventId, sale.owner.token, query({ q: "nobody" }));
    const empty = await page(sale.orgId, sale.eventId, sale.owner.token, query({ q: "" }));

    expect(byName.items.map((t) => t.holder_email)).toEqual([ada.buyer.email]);
    expect(byEmail.items.map((t) => t.holder_email)).toEqual([grace.buyer.email]);
    expect(none.items).toEqual([]);
    expect(empty.items).toHaveLength(2);
  });

  it("matches % and _ literally", async () => {
    const sale = await onSale({ price_cents: 1000 });
    const percent = await buy(sale, "100% Fan");
    const underscore = await buy(sale, "snake_case");
    await buy(sale, "100X Fan");
    await buy(sale, "snakeXcase");
    await buy(sale, "back\\slash");

    const byPercent = await page(sale.orgId, sale.eventId, sale.owner.token, query({ q: "0%" }));
    const byUnderscore = await page(
      sale.orgId,
      sale.eventId,
      sale.owner.token,
      query({ q: "e_c" }),
    );
    const byWildcard = await page(sale.orgId, sale.eventId, sale.owner.token, query({ q: "%" }));
    const byBackslash = await page(
      sale.orgId,
      sale.eventId,
      sale.owner.token,
      query({ q: "k\\s" }),
    );

    expect(byPercent.items.map((t) => t.holder_name)).toEqual(["100% Fan"]);
    expect(byUnderscore.items.map((t) => t.holder_name)).toEqual(["snake_case"]);
    expect(byWildcard.items.map((t) => t.holder_email)).toEqual([percent.buyer.email]);
    expect(byBackslash.items.map((t) => t.holder_name)).toEqual(["back\\slash"]);
    const nul = await listAttendees(sale.orgId, sale.eventId, sale.owner.token, "?q=%00");
    expect(nul.status).toBe(400);
    expect(underscore.tickets).toHaveLength(1);
  });

  it("lets staff list attendees and hides them from everyone else with 404", async () => {
    const sale = await onSale({ price_cents: 1000 });
    await buy(sale, "Ada");
    const staff = await registeredUser("Door");
    await addMember(sale.orgId, sale.owner.token, { email: staff.email, role: "staff" });
    const other = await orgWithOwner();

    const asStaff = await listAttendees(sale.orgId, sale.eventId, staff.token);
    const asBuyer = await listAttendees(sale.orgId, sale.eventId, sale.buyer.token);
    const viaOtherOrg = await listAttendees(other.orgId, sale.eventId, other.owner.token);
    const noToken = await api(`/api/orgs/${sale.orgId}/events/${sale.eventId}/attendees`);

    expect(asStaff.status).toBe(200);
    expect(asBuyer.status).toBe(404);
    expect(viaOtherOrg.status).toBe(404);
    expect(noToken.status).toBe(401);
  });

  it("hides events outside a Scoped Staff member's teams with 404, check-in included", async () => {
    const sale = await onSale({ price_cents: 1000 });
    const { tickets } = await buy(sale, "Ada");
    const music = await createdTeamId(sale.orgId, sale.owner.token, null, "Music");
    const sports = await createdTeamId(sale.orgId, sale.owner.token, null, "Sports");
    const moved = await updateEvent(sale.orgId, sale.eventId, sale.owner.token, {
      team_id: sports,
    });
    expect(moved.status).toBe(200);
    const staffIn = async (teamId: string) => {
      const user = await registeredUser("Door");
      await addMember(sale.orgId, sale.owner.token, { email: user.email, role: "staff" });
      await joinTeam(sale.orgId, teamId, sale.owner.token, user.id, "member");
      return user;
    };
    const outside = await staffIn(music);
    const inside = await staffIn(sports);
    const checkIn = (token: string) =>
      api(
        `/api/orgs/${sale.orgId}/events/${sale.eventId}/check-in`,
        jsonRequest("POST", { code: tickets[0]?.code }, token),
      );

    expect((await listAttendees(sale.orgId, sale.eventId, outside.token)).status).toBe(404);
    expect((await checkIn(outside.token)).status).toBe(404);
    expect((await listAttendees(sale.orgId, sale.eventId, inside.token)).status).toBe(200);
    expect((await checkIn(inside.token)).status).toBe(200);
  });
});
