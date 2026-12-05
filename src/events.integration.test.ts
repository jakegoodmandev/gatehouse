import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { registeredUser } from "./test/auth.ts";
import { createdEventId, createEvent, updateEvent, validEvent } from "./test/events.ts";
import { api } from "./test/http.ts";
import { authed, orgWithMember, orgWithOwner } from "./test/orgs.ts";

const eventPage = z.object({
  items: z.array(z.object({ id: z.string(), status: z.string() }).loose()),
  next_cursor: z.string().nullable(),
});

describe("POST /api/orgs/{orgId}/events", () => {
  it("creates a draft event with local and UTC times", async () => {
    const { owner, orgId } = await orgWithOwner();
    const response = await createEvent(orgId, owner.token, validEvent);
    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      event: {
        id: expect.any(String),
        org_id: orgId,
        title: "Launch Party",
        description: "Drinks and demos.",
        timezone: "America/Toronto",
        starts_at_local: "2027-06-01T19:00",
        ends_at_local: "2027-06-01T23:00",
        starts_at: "2027-06-01T23:00:00.000Z",
        ends_at: "2027-06-02T03:00:00.000Z",
        status: "draft",
        team_id: null,
        cover_url: null,
        created_at: expect.stringMatching(/Z$/),
      },
    });
  });

  it("lets staff create events", async () => {
    const { orgId, member } = await orgWithMember("staff");
    const response = await createEvent(orgId, member.token, validEvent);
    expect(response.status).toBe(201);
  });

  it("gives 404 to a non-member and 401 without a token", async () => {
    const { orgId } = await orgWithOwner();
    const stranger = await registeredUser();
    expect((await createEvent(orgId, stranger.token, validEvent)).status).toBe(404);
    expect((await createEvent(orgId, "", validEvent)).status).toBe(401);
  });

  it("gives 400 validation_error for an unknown time zone", async () => {
    const { owner, orgId } = await orgWithOwner();
    const response = await createEvent(orgId, owner.token, {
      ...validEvent,
      timezone: "Mars/Olympus_Mons",
    });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: "validation_error" } });
  });

  it("gives 400 invalid_local_time for a time skipped by DST", async () => {
    const { owner, orgId } = await orgWithOwner();
    const response = await createEvent(orgId, owner.token, {
      ...validEvent,
      starts_at_local: "2027-03-14T02:30",
      ends_at_local: "2027-03-14T05:00",
    });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: "invalid_local_time" } });
  });

  it("resolves a repeated local time to the earlier occurrence", async () => {
    const { owner, orgId } = await orgWithOwner();
    const response = await createEvent(orgId, owner.token, {
      ...validEvent,
      starts_at_local: "2027-11-07T01:30",
      ends_at_local: "2027-11-07T03:00",
    });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      event: { starts_at: "2027-11-07T05:30:00.000Z", ends_at: "2027-11-07T08:00:00.000Z" },
    });
  });

  it.each([
    ["equal to starts", "2027-06-01T19:00"],
    ["before starts", "2027-06-01T18:00"],
  ])("gives 400 when ends is %s", async (_label, ends) => {
    const { owner, orgId } = await orgWithOwner();
    const response = await createEvent(orgId, owner.token, { ...validEvent, ends_at_local: ends });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: "validation_error" } });
  });

  it.each([
    ["missing title", { title: undefined }],
    ["empty title", { title: "  " }],
    ["missing timezone", { timezone: undefined }],
    ["missing starts", { starts_at_local: undefined }],
    ["offset in starts", { starts_at_local: "2027-06-01T19:00Z" }],
    ["impossible date", { starts_at_local: "2027-02-30T19:00" }],
    ["timezone as number", { timezone: 5 }],
    ["description as number", { description: 5 }],
  ])("gives 400 validation_error for %s", async (_label, overrides) => {
    const { owner, orgId } = await orgWithOwner();
    const response = await createEvent(orgId, owner.token, { ...validEvent, ...overrides });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: "validation_error" } });
  });
});

describe("GET /api/orgs/{orgId}/events", () => {
  it("lists the org's events oldest first, paginated, for any member", async () => {
    const { orgId, owner, member } = await orgWithMember("staff");
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push(await createdEventId(orgId, owner.token));
    const other = await orgWithOwner();
    await createdEventId(other.orgId, other.owner.token); // another org's event, not listed

    const first = await api(`/api/orgs/${orgId}/events?limit=2`, authed(member.token));
    expect(first.status).toBe(200);
    const firstPage = eventPage.parse(first.body);
    expect(firstPage.items.map((e) => e.id)).toEqual(ids.slice(0, 2));
    expect(firstPage.items[0]).toMatchObject({ status: "draft", timezone: "America/Toronto" });

    const cursor = encodeURIComponent(firstPage.next_cursor ?? "");
    const second = await api(
      `/api/orgs/${orgId}/events?limit=2&cursor=${cursor}`,
      authed(member.token),
    );
    const secondPage = eventPage.parse(second.body);
    expect(secondPage.items.map((e) => e.id)).toEqual(ids.slice(2));
    expect(secondPage.next_cursor).toBeNull();
  });

  it("gives 404 to a non-member", async () => {
    const { orgId } = await orgWithOwner();
    const stranger = await registeredUser();
    expect((await api(`/api/orgs/${orgId}/events`, authed(stranger.token))).status).toBe(404);
  });
});

describe("GET /api/orgs/{orgId}/events/{eventId}", () => {
  it("returns the event and its ticket types to a member", async () => {
    const { orgId, owner, member } = await orgWithMember("staff");
    const eventId = await createdEventId(orgId, owner.token);
    const response = await api(`/api/orgs/${orgId}/events/${eventId}`, authed(member.token));
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      event: { id: eventId, status: "draft", starts_at: "2027-06-01T23:00:00.000Z" },
      ticket_types: [],
    });
  });

  it("gives 404 for another org's event, an unknown id and a malformed id", async () => {
    const mine = await orgWithOwner();
    const theirs = await orgWithOwner();
    const theirEvent = await createdEventId(theirs.orgId, theirs.owner.token);
    for (const id of [theirEvent, randomUUID(), "nope"]) {
      const response = await api(`/api/orgs/${mine.orgId}/events/${id}`, authed(mine.owner.token));
      expect(response.status).toBe(404);
    }
  });
});

describe("PATCH /api/orgs/{orgId}/events/{eventId}", () => {
  it("changes only the fields sent", async () => {
    const { orgId, member } = await orgWithMember("staff");
    const eventId = await createdEventId(orgId, member.token);
    const response = await updateEvent(orgId, eventId, member.token, { title: "Renamed" });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      event: { ...validEvent, title: "Renamed", starts_at: "2027-06-01T23:00:00.000Z" },
    });
  });

  it("recomputes UTC when a local time changes, checked against the stored other end", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const moved = await updateEvent(orgId, eventId, owner.token, {
      ends_at_local: "2027-06-02T01:00",
    });
    expect(moved.body).toMatchObject({
      event: { ends_at_local: "2027-06-02T01:00", ends_at: "2027-06-02T05:00:00.000Z" },
    });
    const backwards = await updateEvent(orgId, eventId, owner.token, {
      starts_at_local: "2027-06-02T02:00",
    });
    expect(backwards.status).toBe(400);
    expect(backwards.body).toMatchObject({ error: { code: "validation_error" } });
  });

  it("re-reads the stored local times when only the time zone changes", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const response = await updateEvent(orgId, eventId, owner.token, { timezone: "Europe/London" });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      event: {
        timezone: "Europe/London",
        starts_at_local: "2027-06-01T19:00",
        starts_at: "2027-06-01T18:00:00.000Z",
        ends_at: "2027-06-01T22:00:00.000Z",
      },
    });
  });

  it("gives invalid_local_time when a new time zone puts a stored time in a DST gap", async () => {
    const { orgId, owner } = await orgWithOwner();
    // 01:30 on 2027-03-28 exists in Toronto but is skipped in London.
    const eventId = await createdEventId(orgId, owner.token, {
      starts_at_local: "2027-03-28T01:30",
      ends_at_local: "2027-03-28T04:00",
    });
    const response = await updateEvent(orgId, eventId, owner.token, { timezone: "Europe/London" });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: "invalid_local_time" } });
    const after = await api(`/api/orgs/${orgId}/events/${eventId}`, authed(owner.token));
    expect(after.body).toMatchObject({ event: { timezone: "America/Toronto" } });
  });

  it.each([
    ["unknown time zone", { timezone: "Nope/Zone" }],
    ["null title", { title: null }],
    ["malformed local time", { starts_at_local: "tomorrow" }],
  ])("gives 400 validation_error for %s", async (_label, body) => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const response = await updateEvent(orgId, eventId, owner.token, body);
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: "validation_error" } });
  });

  it("gives 404 before 400 for another org's event", async () => {
    const mine = await orgWithOwner();
    const theirs = await orgWithOwner();
    const theirEvent = await createdEventId(theirs.orgId, theirs.owner.token);
    const response = await updateEvent(mine.orgId, theirEvent, mine.owner.token, { title: "" });
    expect(response.status).toBe(404);
  });

  it("never lets concurrent edits of both ends leave ends before starts", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token, {
      starts_at_local: "2027-06-01T10:00",
      ends_at_local: "2027-06-01T12:00",
    });
    // Each edit alone is valid against the stored event, but together ends < starts.
    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        i % 2 === 0
          ? updateEvent(orgId, eventId, owner.token, { starts_at_local: "2027-06-01T11:30" })
          : updateEvent(orgId, eventId, owner.token, { ends_at_local: "2027-06-01T11:00" }),
      ),
    );
    expect(responses.every((r) => r.status === 200 || r.status === 400)).toBe(true);
    const after = await api(`/api/orgs/${orgId}/events/${eventId}`, authed(owner.token));
    const event = z.object({ event: z.object({ starts_at: z.string(), ends_at: z.string() }) });
    const { starts_at, ends_at } = event.parse(after.body).event;
    expect(Date.parse(ends_at)).toBeGreaterThan(Date.parse(starts_at));
  });
});
