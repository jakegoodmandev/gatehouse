import { describe, expect, it } from "vitest";
import { registeredUser } from "./test/auth.ts";
import { eventAction } from "./test/events.ts";
import {
  createOrder,
  newKey,
  oneLine,
  onSale,
  orderBody,
  pair,
  remainingOf,
} from "./test/orders.ts";

describe("order Idempotency-Key", () => {
  it.each([
    ["missing", null],
    ["empty", ""],
    ["too long", "k".repeat(256)],
    ["non-ASCII", "clé"],
  ])("is required and must be valid (%s)", async (_, key) => {
    const { eventId, ticketTypeId, buyer } = await onSale();
    const response = await createOrder(
      eventId,
      buyer.token,
      { items: [{ ticket_type_id: ticketTypeId, quantity: 1 }] },
      key,
    );
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: "validation_error" } });
    expect(await remainingOf(eventId, ticketTypeId)).toBe(100);
  });

  it("accepts a 255-character key", async () => {
    const { eventId, ticketTypeId, buyer } = await onSale();
    const body = { items: [{ ticket_type_id: ticketTypeId, quantity: 1 }] };
    const response = await createOrder(eventId, buyer.token, body, "k".repeat(255));
    expect(response.status).toBe(201);
  });

  it("replays the original response for the same body, however its lines are split", async () => {
    const { eventId, ticketTypeIds, buyer } = await onSale({}, {});
    const [a, b] = pair(ticketTypeIds);
    const key = newKey();
    const first = await createOrder(
      eventId,
      buyer.token,
      {
        items: [
          { ticket_type_id: a, quantity: 2 },
          { ticket_type_id: b, quantity: 1 },
        ],
      },
      key,
    );
    expect(first.status).toBe(201);

    const reordered = {
      items: [
        { ticket_type_id: b, quantity: 1 },
        { ticket_type_id: a, quantity: 1 },
        { ticket_type_id: a.toUpperCase(), quantity: 1 },
      ],
    };
    const replay = await createOrder(eventId, buyer.token, reordered, key);
    expect(replay.status).toBe(201);
    expect(replay.body).toEqual(first.body);
    expect(await remainingOf(eventId, a)).toBe(98);
    expect(await remainingOf(eventId, b)).toBe(99);
  });

  it("is 409 idempotency_conflict for a different body or event", async () => {
    const first = await onSale();
    const second = await onSale();
    const key = newKey();
    expect(
      (await createOrder(first.eventId, first.buyer.token, oneLine(first.ticketTypeId), key))
        .status,
    ).toBe(201);

    const changed = await createOrder(
      first.eventId,
      first.buyer.token,
      oneLine(first.ticketTypeId, 2),
      key,
    );
    expect(changed.status).toBe(409);
    expect(changed.body).toMatchObject({ error: { code: "idempotency_conflict" } });

    const otherEvent = await createOrder(
      second.eventId,
      first.buyer.token,
      oneLine(second.ticketTypeId),
      key,
    );
    expect(otherEvent.status).toBe(409);
    expect(otherEvent.body).toMatchObject({ error: { code: "idempotency_conflict" } });
    expect(await remainingOf(first.eventId, first.ticketTypeId)).toBe(99);
    expect(await remainingOf(second.eventId, second.ticketTypeId)).toBe(100);
  });

  it("scopes keys per user", async () => {
    const { eventId, ticketTypeId, buyer } = await onSale();
    const other = await registeredUser("Other");
    const key = newKey();
    const body = { items: [{ ticket_type_id: ticketTypeId, quantity: 1 }] };
    const mine = await createOrder(eventId, buyer.token, body, key);
    const theirs = await createOrder(eventId, other.token, body, key);
    expect(theirs.status).toBe(201);
    expect(orderBody.parse(theirs.body).order.id).not.toBe(orderBody.parse(mine.body).order.id);
  });

  it("isn't used up by a failed request", async () => {
    const { eventId, ticketTypeId, buyer } = await onSale({ quantity: 2 });
    const key = newKey();
    const failed = await createOrder(
      eventId,
      buyer.token,
      { items: [{ ticket_type_id: ticketTypeId, quantity: 3 }] },
      key,
    );
    expect(failed.body).toMatchObject({ error: { code: "sold_out" } });
    const retried = await createOrder(
      eventId,
      buyer.token,
      { items: [{ ticket_type_id: ticketTypeId, quantity: 2 }] },
      key,
    );
    expect(retried.status).toBe(201);
  });

  it("creates exactly one order for concurrent requests with the same key", async () => {
    const { eventId, ticketTypeId, buyer } = await onSale();
    const key = newKey();
    const body = { items: [{ ticket_type_id: ticketTypeId, quantity: 2 }] };
    const responses = await Promise.all(
      Array.from({ length: 20 }, () => createOrder(eventId, buyer.token, body, key)),
    );
    expect(responses.map((r) => r.status)).toEqual(Array(20).fill(201));
    const ids = new Set(responses.map((r) => orderBody.parse(r.body).order.id));
    expect(ids.size).toBe(1);
    expect(await remainingOf(eventId, ticketTypeId)).toBe(98);
  });

  it("replays byte for byte", async () => {
    const { eventId, ticketTypeIds, buyer } = await onSale({}, {});
    const [a, b] = pair(ticketTypeIds);
    const key = newKey();
    const body = {
      items: [
        { ticket_type_id: a, quantity: 1 },
        { ticket_type_id: b, quantity: 2 },
      ],
    };
    const first = await createOrder(eventId, buyer.token, body, key);
    const replay = await createOrder(eventId, buyer.token, body, key);
    expect(replay.status).toBe(201);
    expect(replay.text).toBe(first.text);
  });

  it("replays after the event is cancelled, and still rejects a different body", async () => {
    const { owner, orgId, eventId, ticketTypeId, buyer } = await onSale();
    const key = newKey();
    const first = await createOrder(eventId, buyer.token, oneLine(ticketTypeId), key);
    expect(first.status).toBe(201);
    expect((await eventAction(orgId, eventId, "cancel", owner.token)).status).toBe(200);

    const replay = await createOrder(eventId, buyer.token, oneLine(ticketTypeId), key);
    expect(replay.status).toBe(201);
    expect(replay.text).toBe(first.text);

    const changed = await createOrder(eventId, buyer.token, oneLine(ticketTypeId, 2), key);
    expect(changed.status).toBe(409);
    expect(changed.body).toMatchObject({ error: { code: "idempotency_conflict" } });

    const fresh = await createOrder(eventId, buyer.token, oneLine(ticketTypeId));
    expect(fresh.status).toBe(404);
  });
});
