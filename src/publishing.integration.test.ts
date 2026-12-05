import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { registeredUser } from "./test/auth.ts";
import {
  createdEventId,
  createdTicketTypeId,
  createTicketType,
  eventAction,
  publishedEvent,
  updateEvent,
  updateTicketType,
  validEvent,
  validTicketType,
} from "./test/events.ts";
import { api } from "./test/http.ts";
import { authed, createOrg, orgWithMember, orgWithOwner, uniqueSlug } from "./test/orgs.ts";

const eventPage = z.object({
  items: z.array(z.object({ id: z.string(), status: z.string() }).loose()),
  next_cursor: z.string().nullable(),
});

describe("POST /api/orgs/{orgId}/events/{eventId}/publish", () => {
  it("gives 409 no_ticket_types for an event without ticket types", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const response = await eventAction(orgId, eventId, "publish", owner.token);
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ error: { code: "no_ticket_types" } });
  });

  it("lets staff publish, and publishing again changes nothing", async () => {
    const { orgId, owner, member } = await orgWithMember("staff");
    const eventId = await createdEventId(orgId, owner.token);
    await createdTicketTypeId(orgId, eventId, owner.token);
    const first = await eventAction(orgId, eventId, "publish", member.token);
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ event: { id: eventId, status: "published" } });
    const again = await eventAction(orgId, eventId, "publish", member.token);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
  });

  it("gives 404 to a non-member and for another org's event", async () => {
    const mine = await orgWithOwner();
    const theirs = await orgWithOwner();
    const theirEvent = await createdEventId(theirs.orgId, theirs.owner.token);
    const stranger = await registeredUser();
    expect((await eventAction(theirs.orgId, theirEvent, "publish", stranger.token)).status).toBe(
      404,
    );
    expect((await eventAction(mine.orgId, theirEvent, "publish", mine.owner.token)).status).toBe(
      404,
    );
    expect((await eventAction(mine.orgId, theirEvent, "publish", "")).status).toBe(401);
  });
});

describe("POST /api/orgs/{orgId}/events/{eventId}/cancel", () => {
  it("lets the owner cancel a draft or a published event", async () => {
    const { orgId, owner } = await orgWithOwner();
    const draft = await createdEventId(orgId, owner.token);
    const { eventId: published } = await publishedEvent(orgId, owner.token);
    for (const eventId of [draft, published]) {
      const response = await eventAction(orgId, eventId, "cancel", owner.token);
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        event: { id: eventId, status: "cancelled", cover_url: null },
      });
    }
  });

  it("gives 403 to staff, after 404 for an unknown event", async () => {
    const { orgId, owner, member } = await orgWithMember("staff");
    const eventId = await createdEventId(orgId, owner.token);
    const forbidden = await eventAction(orgId, eventId, "cancel", member.token);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body).toMatchObject({ error: { code: "forbidden" } });
    expect((await eventAction(orgId, randomUUID(), "cancel", member.token)).status).toBe(404);
  });

  it("lets exactly one of many concurrent cancels win", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const responses = await Promise.all(
      Array.from({ length: 10 }, () => eventAction(orgId, eventId, "cancel", owner.token)),
    );
    const statuses = responses.map((r) => r.status).toSorted((a, b) => a - b);
    expect(statuses).toEqual([200, ...Array<number>(9).fill(409)]);
  });

  it("makes the event reject edits, publishing, cancelling and ticket type changes", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const ttId = await createdTicketTypeId(orgId, eventId, owner.token);
    expect((await eventAction(orgId, eventId, "cancel", owner.token)).status).toBe(200);
    const attempts = [
      updateEvent(orgId, eventId, owner.token, { title: "New" }),
      eventAction(orgId, eventId, "publish", owner.token),
      eventAction(orgId, eventId, "cancel", owner.token),
      createTicketType(orgId, eventId, owner.token, validTicketType),
      updateTicketType(orgId, eventId, ttId, owner.token, { price_cents: 1 }),
    ];
    for (const response of await Promise.all(attempts)) {
      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ error: { code: "event_cancelled" } });
    }
  });

  it("still gives 400 before 409 for invalid ticket type input on a cancelled event", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const ttId = await createdTicketTypeId(orgId, eventId, owner.token);
    await eventAction(orgId, eventId, "cancel", owner.token);
    expect((await createTicketType(orgId, eventId, owner.token, { name: "" })).status).toBe(400);
    expect(
      (await updateTicketType(orgId, eventId, ttId, owner.token, { quantity: -1 })).status,
    ).toBe(400);
  });
});

describe("GET /api/events", () => {
  it("lists only published events, without auth", async () => {
    const { orgId, owner } = await orgWithOwner();
    const slug = uniqueSlug();
    const org = await createOrg(owner.token, { name: "Shows", slug });
    const showsId = z.object({ org: z.object({ id: z.string() }) }).parse(org.body).org.id;
    const draft = await createdEventId(showsId, owner.token);
    const { eventId: published } = await publishedEvent(showsId, owner.token);
    const { eventId: cancelled } = await publishedEvent(showsId, owner.token);
    await eventAction(showsId, cancelled, "cancel", owner.token);
    const { eventId: elsewhere } = await publishedEvent(orgId, owner.token);

    const response = await api(`/api/events?org=${slug}`);
    expect(response.status).toBe(200);
    const page = eventPage.parse(response.body);
    expect(page.items.map((e) => e.id)).toEqual([published]);
    expect(page.items[0]).toMatchObject({ status: "published", cover_url: null });
    expect(page.next_cursor).toBeNull();

    const everything = eventPage.parse((await api("/api/events?limit=100")).body);
    const ids = everything.items.map((e) => e.id);
    expect(ids).not.toContain(draft);
    expect(ids).not.toContain(cancelled);
    expect(everything.items.every((e) => e.status === "published")).toBe(true);
    // The newest event may sit on a later page of the global list, so check it by org.
    const other = eventPage.parse(
      (await api(`/api/events?org=${await slugOf(orgId, owner.token)}`)).body,
    );
    expect(other.items.map((e) => e.id)).toEqual([elsewhere]);
  });

  it("gives an empty list for an unknown org slug", async () => {
    const response = await api(`/api/events?org=no-such-${randomUUID().slice(0, 8)}`);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ items: [], next_cursor: null });
  });

  it("pages oldest first and rejects a cursor from another org's list", async () => {
    const { orgId, owner } = await orgWithOwner();
    const slug = await slugOf(orgId, owner.token);
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push((await publishedEvent(orgId, owner.token)).eventId);
    const first = eventPage.parse((await api(`/api/events?org=${slug}&limit=2`)).body);
    expect(first.items.map((e) => e.id)).toEqual(ids.slice(0, 2));
    const second = eventPage.parse(
      (await api(`/api/events?org=${slug}&limit=2&cursor=${first.next_cursor}`)).body,
    );
    expect(second).toEqual({ items: [expect.objectContaining({ id: ids[2] })], next_cursor: null });
    const crossed = await api(`/api/events?limit=2&cursor=${first.next_cursor}`);
    expect(crossed.status).toBe(400);
    expect((await api("/api/events?limit=0")).status).toBe(400);
  });
});

describe("GET /api/events/{eventId}", () => {
  it("returns a published event and its ticket types, without auth", async () => {
    const { orgId, owner } = await orgWithOwner();
    const { eventId, ticketTypeId } = await publishedEvent(orgId, owner.token);
    const response = await api(`/api/events/${eventId}`);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      event: { ...validEvent, id: eventId, org_id: orgId, status: "published", cover_url: null },
      ticket_types: [{ id: ticketTypeId, remaining: 100, max_per_order: 10 }],
    });
  });

  it("gives 404 for draft, cancelled, unknown and malformed ids", async () => {
    const { orgId, owner } = await orgWithOwner();
    const draft = await createdEventId(orgId, owner.token);
    const { eventId: cancelled } = await publishedEvent(orgId, owner.token);
    await eventAction(orgId, cancelled, "cancel", owner.token);
    for (const id of [draft, cancelled, randomUUID(), "nope"]) {
      const response = await api(`/api/events/${id}`, authed(owner.token));
      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({ error: { code: "not_found" } });
    }
  });
});

async function slugOf(orgId: string, token: string): Promise<string> {
  const response = await api(`/api/orgs/${orgId}`, authed(token));
  return z.object({ org: z.object({ slug: z.string() }) }).parse(response.body).org.slug;
}
