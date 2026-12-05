import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { registeredUser } from "./test/auth.ts";
import {
  createdEventId,
  createdTicketTypeId,
  createTicketType,
  updateTicketType,
  validTicketType,
} from "./test/events.ts";
import { api } from "./test/http.ts";
import { authed, orgWithMember, orgWithOwner } from "./test/orgs.ts";

describe("POST /api/orgs/{orgId}/events/{eventId}/ticket-types", () => {
  it("creates a ticket type with defaults and remaining", async () => {
    const { orgId, owner, member } = await orgWithMember("staff");
    const eventId = await createdEventId(orgId, owner.token);
    const response = await createTicketType(orgId, eventId, member.token, validTicketType);
    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      ticket_type: {
        id: expect.any(String),
        event_id: eventId,
        name: "General",
        price_cents: 2500,
        quantity: 100,
        max_per_order: 10,
        sales_start: null,
        sales_end: null,
        remaining: 100,
        created_at: expect.stringMatching(/Z$/),
      },
    });
  });

  it("stores the sales window in UTC", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const response = await createTicketType(orgId, eventId, owner.token, {
      ...validTicketType,
      max_per_order: 4,
      sales_start: "2027-05-01T09:00:00-04:00",
      sales_end: "2027-05-31T12:00:00Z",
    });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      ticket_type: {
        max_per_order: 4,
        sales_start: "2027-05-01T13:00:00.000Z",
        sales_end: "2027-05-31T12:00:00.000Z",
      },
    });
  });

  it("reads a sales bound with no offset as UTC", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const response = await createTicketType(orgId, eventId, owner.token, {
      ...validTicketType,
      sales_start: "2027-05-01T10:00:00",
      sales_end: "2027-05-02T10:00",
    });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      ticket_type: {
        sales_start: "2027-05-01T10:00:00.000Z",
        sales_end: "2027-05-02T10:00:00.000Z",
      },
    });
  });

  it.each([
    ["missing name", { price_cents: 100, quantity: 1 }],
    ["blank name", { ...validTicketType, name: "  " }],
    ["negative price", { ...validTicketType, price_cents: -1 }],
    ["price over the cap", { ...validTicketType, price_cents: 100_000_001 }],
    ["fractional price", { ...validTicketType, price_cents: 1.5 }],
    ["price as a string", { ...validTicketType, price_cents: "100" }],
    ["zero quantity", { ...validTicketType, quantity: 0 }],
    ["quantity over the cap", { ...validTicketType, quantity: 1_000_001 }],
    ["zero max_per_order", { ...validTicketType, max_per_order: 0 }],
    ["max_per_order over the cap", { ...validTicketType, max_per_order: 1001 }],
    ["malformed sales_start", { ...validTicketType, sales_start: "tomorrow" }],
    [
      "sales_end before sales_start",
      {
        ...validTicketType,
        sales_start: "2027-05-02T00:00:00Z",
        sales_end: "2027-05-01T00:00:00Z",
      },
    ],
  ])("gives 400 validation_error for %s", async (_label, body) => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const response = await createTicketType(orgId, eventId, owner.token, body);
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: "validation_error" } });
  });

  it("accepts the boundary values", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    for (const body of [
      { name: "Free", price_cents: 0, quantity: 1, max_per_order: 1 },
      { name: "Max", price_cents: 100_000_000, quantity: 1_000_000, max_per_order: 1000 },
    ]) {
      expect((await createTicketType(orgId, eventId, owner.token, body)).status).toBe(201);
    }
  });

  it("gives 401, then 404 for a non-member, another org's event or an unknown event", async () => {
    const mine = await orgWithOwner();
    const theirs = await orgWithOwner();
    const theirEvent = await createdEventId(theirs.orgId, theirs.owner.token);
    expect((await createTicketType(mine.orgId, theirEvent, "", validTicketType)).status).toBe(401);
    const stranger = await registeredUser();
    expect(
      (await createTicketType(theirs.orgId, theirEvent, stranger.token, validTicketType)).status,
    ).toBe(404);
    for (const id of [theirEvent, randomUUID(), "nope"]) {
      const response = await createTicketType(mine.orgId, id, mine.owner.token, { bad: true });
      expect(response.status).toBe(404);
    }
  });
});

describe("PATCH /api/orgs/{orgId}/events/{eventId}/ticket-types/{ttId}", () => {
  it("changes only the fields sent", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const ttId = await createdTicketTypeId(orgId, eventId, owner.token, {
      sales_start: "2027-05-01T00:00:00Z",
    });
    const response = await updateTicketType(orgId, eventId, ttId, owner.token, {
      price_cents: 3000,
      quantity: 50,
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      ticket_type: {
        id: ttId,
        name: "General",
        price_cents: 3000,
        quantity: 50,
        max_per_order: 10,
        sales_start: "2027-05-01T00:00:00.000Z",
        remaining: 50,
      },
    });
  });

  it("clears a sales bound set to null", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const ttId = await createdTicketTypeId(orgId, eventId, owner.token, {
      sales_end: "2027-05-01T00:00:00Z",
    });
    const response = await updateTicketType(orgId, eventId, ttId, owner.token, { sales_end: null });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ ticket_type: { sales_end: null } });
  });

  it("checks the sales window against the stored other end", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const ttId = await createdTicketTypeId(orgId, eventId, owner.token, {
      sales_end: "2027-05-01T00:00:00Z",
    });
    const response = await updateTicketType(orgId, eventId, ttId, owner.token, {
      sales_start: "2027-05-02T00:00:00Z",
    });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: "validation_error" } });
  });

  it("gives 400 for invalid fields and null for required ones", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const ttId = await createdTicketTypeId(orgId, eventId, owner.token);
    for (const body of [
      { quantity: 0 },
      { name: null },
      { price_cents: null },
      { max_per_order: 2000 },
    ]) {
      const response = await updateTicketType(orgId, eventId, ttId, owner.token, body);
      expect(response.status).toBe(400);
    }
  });

  it("gives 404 for a ticket type of another event, an unknown id or a malformed id", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const otherEvent = await createdEventId(orgId, owner.token);
    const otherTt = await createdTicketTypeId(orgId, otherEvent, owner.token);
    for (const id of [otherTt, randomUUID(), "nope"]) {
      const response = await updateTicketType(orgId, eventId, id, owner.token, { quantity: 0 });
      expect(response.status).toBe(404);
    }
  });

  it("shows ticket types on the org event view, oldest first", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const first = await createdTicketTypeId(orgId, eventId, owner.token, { name: "General" });
    const second = await createdTicketTypeId(orgId, eventId, owner.token, { name: "VIP" });
    const response = await api(`/api/orgs/${orgId}/events/${eventId}`, authed(owner.token));
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      ticket_types: [
        { id: first, name: "General", remaining: 100 },
        { id: second, name: "VIP" },
      ],
    });
  });
});
