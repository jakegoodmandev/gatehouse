import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { registeredUser } from "./test/auth.ts";
import { createdEventId, createdTicketTypeId, eventAction } from "./test/events.ts";
import { createdOrderId, GOOD_CARD, oneLine, payOrder } from "./test/orders.ts";
import { addMember, changeRole, orgWithOwner, removeMember } from "./test/orgs.ts";
import { canDeliver, type Received, startReceiver } from "./test/receiver.ts";
import { createdTeamId, joinTeam, removeTeamMember } from "./test/teams.ts";
import {
  createWebhook,
  deleteWebhook,
  listDeliveries,
  listWebhooks,
  PUBLIC_URL,
} from "./test/webhooks.ts";

const createdWebhook = z.object({
  webhook: z.object({ id: z.string(), kind: z.string(), created_by: z.string() }),
});

const hookBody = { url: PUBLIC_URL, events: ["order.paid"] };

async function hookId(orgId: string, token: string) {
  const response = await createWebhook(orgId, token, hookBody);
  if (response.status !== 201) throw new Error(`create webhook failed: ${response.status}`);
  return createdWebhook.parse(response.body).webhook.id;
}

const ids = (body: unknown) =>
  z
    .object({ items: z.array(z.object({ id: z.string() })) })
    .parse(body)
    .items.map((item) => item.id);

/** An org with a team, and a Staff member who leads it. */
async function orgWithLead() {
  const { owner, orgId } = await orgWithOwner();
  const teamId = await createdTeamId(orgId, owner.token);
  const staff = async () => {
    const user = await registeredUser("Staff");
    const added = await addMember(orgId, owner.token, { email: user.email, role: "staff" });
    if (added.status !== 201) throw new Error(`add member failed: ${added.status}`);
    return user;
  };
  const lead = await staff();
  await joinTeam(orgId, teamId, owner.token, lead.id, "lead");
  return { owner, orgId, teamId, lead, staff };
}

describe("Lead Webhooks", () => {
  it("lets a Lead of a team with no events create a Lead Webhook", async () => {
    const { orgId, lead } = await orgWithLead();

    const created = await createWebhook(orgId, lead.token, hookBody);

    expect(created.status).toBe(201);
    expect(createdWebhook.parse(created.body).webhook).toMatchObject({
      kind: "lead",
      created_by: lead.id,
    });
  });

  it("gives an Owner an Org Webhook, even one who also leads a team", async () => {
    const { owner, orgId, teamId } = await orgWithLead();
    await joinTeam(orgId, teamId, owner.token, owner.id, "lead");

    const created = await createWebhook(orgId, owner.token, hookBody);

    expect(created.status).toBe(201);
    expect(createdWebhook.parse(created.body).webhook.kind).toBe("org");
  });

  it("shows a Lead only their own Lead Webhooks; others are 404", async () => {
    const { owner, orgId, teamId, lead, staff } = await orgWithLead();
    const otherLead = await staff();
    await joinTeam(orgId, teamId, owner.token, otherLead.id, "lead");
    const own = await hookId(orgId, lead.token);
    const orgHook = await hookId(orgId, owner.token);
    const theirs = await hookId(orgId, otherLead.token);

    const listed = await listWebhooks(orgId, lead.token);
    expect(listed.status).toBe(200);
    expect(ids(listed.body)).toEqual([own]);
    for (const id of [orgHook, theirs]) {
      expect((await listDeliveries(orgId, id, lead.token)).status).toBe(404);
      expect((await deleteWebhook(orgId, id, lead.token)).status).toBe(404);
    }

    const deliveries = await listDeliveries(orgId, own, lead.token);
    expect(deliveries).toMatchObject({ status: 200, body: { items: [], next_cursor: null } });
    expect((await deleteWebhook(orgId, own, lead.token)).status).toBe(204);
    expect(ids((await listWebhooks(orgId, owner.token)).body)).toEqual([orgHook, theirs]);
  });

  it("lets Owners list, read and delete every Webhook, Lead Webhooks included", async () => {
    const { owner, orgId, lead } = await orgWithLead();
    const orgHook = await hookId(orgId, owner.token);
    const leadHook = await hookId(orgId, lead.token);

    expect(ids((await listWebhooks(orgId, owner.token)).body)).toEqual([orgHook, leadHook]);
    expect((await listDeliveries(orgId, leadHook, owner.token)).status).toBe(200);
    expect((await deleteWebhook(orgId, leadHook, owner.token)).status).toBe(204);
    expect(ids((await listWebhooks(orgId, lead.token)).body)).toEqual([]);
  });

  it("gives Staff who lead nothing 403 on every webhook route", async () => {
    const { owner, orgId, teamId, lead, staff } = await orgWithLead();
    const unscoped = await staff();
    const teamMember = await staff();
    await joinTeam(orgId, teamId, owner.token, teamMember.id, "member");
    const leadHook = await hookId(orgId, lead.token);

    for (const user of [unscoped, teamMember]) {
      expect((await createWebhook(orgId, user.token, hookBody)).status).toBe(403);
      expect((await createWebhook(orgId, user.token, { url: 1 })).status).toBe(403);
      expect((await listWebhooks(orgId, user.token)).status).toBe(403);
      expect((await listDeliveries(orgId, leadHook, user.token)).status).toBe(403);
      expect((await deleteWebhook(orgId, leadHook, user.token)).status).toBe(403);
    }
  });

  it("validates a Lead's body after the Lead check (403 before 400)", async () => {
    const { orgId, lead } = await orgWithLead();
    const response = await createWebhook(orgId, lead.token, { url: "not a url" });
    expect(response.status).toBe(400);
  });

  it("hides a demoted Owner's Org Webhook from them, though they now Lead", async () => {
    const { owner, orgId, teamId } = await orgWithLead();
    const coOwner = await registeredUser("CoOwner");
    await addMember(orgId, owner.token, { email: coOwner.email, role: "owner" });
    const orgHook = await hookId(orgId, coOwner.token);
    await joinTeam(orgId, teamId, owner.token, coOwner.id, "lead");
    expect((await changeRole(orgId, coOwner.id, owner.token, { role: "staff" })).status).toBe(200);

    expect(ids((await listWebhooks(orgId, coOwner.token)).body)).toEqual([]);
    expect((await listDeliveries(orgId, orgHook, coOwner.token)).status).toBe(404);
    expect((await deleteWebhook(orgId, orgHook, coOwner.token)).status).toBe(404);
  });

  it("gives a Lead who loses their last lead role 403, and keeps their Webhooks", async () => {
    const { owner, orgId, teamId, lead } = await orgWithLead();
    const leadHook = await hookId(orgId, lead.token);
    await joinTeam(orgId, await createdTeamId(orgId, owner.token), owner.token, lead.id, "member");
    expect((await removeTeamMember(orgId, teamId, lead.id, owner.token)).status).toBe(204);

    expect((await listWebhooks(orgId, lead.token)).status).toBe(403);
    expect((await listDeliveries(orgId, leadHook, lead.token)).status).toBe(403);
    expect(ids((await listWebhooks(orgId, owner.token)).body)).toEqual([leadHook]);
  });

  it("scopes a Lead's list cursor to their own list", async () => {
    const { owner, orgId, lead } = await orgWithLead();
    await hookId(orgId, owner.token);
    await hookId(orgId, owner.token);
    const ownerPage = await listWebhooks(orgId, owner.token, "?limit=1");
    const { next_cursor } = z.object({ next_cursor: z.string() }).parse(ownerPage.body);

    expect((await listWebhooks(orgId, lead.token, `?cursor=${next_cursor}`)).status).toBe(400);
  });
});

const receivers: ReturnType<typeof startReceiver>[] = [];
afterEach(async () => {
  await Promise.all(receivers.splice(0).map((r) => r.stop()));
});

/** A receiver and a Webhook for `order.paid` registered by `token` that sends to it. */
async function hooked(orgId: string, token: string) {
  const receiver = startReceiver();
  receivers.push(receiver);
  const response = await createWebhook(orgId, token, {
    url: receiver.url(),
    events: ["order.paid"],
  });
  if (response.status !== 201) throw new Error(`create webhook failed: ${response.status}`);
  return receiver;
}

/** A published event on `teamId` (or no team) with one ticket type. */
async function eventOnSale(orgId: string, token: string, teamId: string | null) {
  const eventId = await createdEventId(orgId, token, { team_id: teamId });
  const ticketTypeId = await createdTicketTypeId(orgId, eventId, token);
  const published = await eventAction(orgId, eventId, "publish", token);
  if (published.status !== 200) throw new Error(`publish failed: ${published.status}`);
  return { eventId, ticketTypeId };
}

/** Buys and pays one ticket for the event, firing `order.paid`, and returns the order id. */
async function paidOrder(sale: { eventId: string; ticketTypeId: string }) {
  const buyer = await registeredUser("Buyer");
  const orderId = await createdOrderId(sale.eventId, buyer.token, oneLine(sale.ticketTypeId));
  const paid = await payOrder(orderId, buyer.token, { card_number: GOOD_CARD });
  if (paid.status !== 200) throw new Error(`pay failed: ${paid.status}`);
  return orderId;
}

const orderIdOf = (received: Received) =>
  z.object({ order: z.object({ id: z.string() }) }).parse(received.body.data).order.id;

/**
 * The order ids `receiver` got, once `orgReceiver` (an Org Webhook, which gets everything)
 * has all `orderIds`. Deliveries of one occurrence are queued together, so a short grace
 * after that is enough for anything else to arrive.
 */
async function receivedOrderIds(
  receiver: ReturnType<typeof startReceiver>,
  orgReceiver: ReturnType<typeof startReceiver>,
  orderIds: string[],
) {
  await orgReceiver.waitFor(orderIds.length);
  expect(orgReceiver.received.map(orderIdOf).toSorted()).toEqual(orderIds.toSorted());
  await Bun.sleep(1_000);
  return receiver.received.map(orderIdOf).toSorted();
}

describe.runIf(canDeliver)("Lead Webhook deliveries", () => {
  it("receive only occurrences for events their creator leads, subtrees included", async () => {
    const { owner, orgId, teamId, lead } = await orgWithLead();
    const childTeam = await createdTeamId(orgId, owner.token, teamId);
    const otherTeam = await createdTeamId(orgId, owner.token);
    const orgReceiver = await hooked(orgId, owner.token);
    const leadReceiver = await hooked(orgId, lead.token);

    const led = await paidOrder(await eventOnSale(orgId, owner.token, teamId));
    const ledChild = await paidOrder(await eventOnSale(orgId, owner.token, childTeam));
    const other = await paidOrder(await eventOnSale(orgId, owner.token, otherTeam));
    const noTeam = await paidOrder(await eventOnSale(orgId, owner.token, null));

    expect(
      await receivedOrderIds(leadReceiver, orgReceiver, [led, ledChild, other, noTeam]),
    ).toEqual([led, ledChild].toSorted());
  });

  it("receive nothing once their creator leads nothing, or has left the org", async () => {
    const { owner, orgId, teamId, lead, staff } = await orgWithLead();
    const leaver = await staff();
    await joinTeam(orgId, teamId, owner.token, leaver.id, "lead");
    const orgReceiver = await hooked(orgId, owner.token);
    const demotedReceiver = await hooked(orgId, lead.token);
    const leaverReceiver = await hooked(orgId, leaver.token);
    const sale = await eventOnSale(orgId, owner.token, teamId);

    await joinTeam(orgId, await createdTeamId(orgId, owner.token), owner.token, lead.id, "member");
    expect((await removeTeamMember(orgId, teamId, lead.id, owner.token)).status).toBe(204);
    expect((await removeMember(orgId, leaver.id, owner.token)).status).toBe(204);
    const orderId = await paidOrder(sale);

    await receivedOrderIds(demotedReceiver, orgReceiver, [orderId]);
    expect(demotedReceiver.received).toHaveLength(0);
    expect(leaverReceiver.received).toHaveLength(0);
  });

  it("don't widen when their creator becomes an Owner", async () => {
    const { owner, orgId, teamId, lead } = await orgWithLead();
    const otherTeam = await createdTeamId(orgId, owner.token);
    const orgReceiver = await hooked(orgId, owner.token);
    const leadReceiver = await hooked(orgId, lead.token);
    expect((await changeRole(orgId, lead.id, owner.token, { role: "owner" })).status).toBe(200);

    const led = await paidOrder(await eventOnSale(orgId, owner.token, teamId));
    const other = await paidOrder(await eventOnSale(orgId, owner.token, otherTeam));

    expect(await receivedOrderIds(leadReceiver, orgReceiver, [led, other])).toEqual([led]);
  });
});

describe.runIf(canDeliver)("Org Webhook deliveries", () => {
  it("keep receiving everything after their creator is demoted or removed", async () => {
    const { owner, orgId, teamId, staff } = await orgWithLead();
    const demoted = await staff();
    const removed = await staff();
    for (const user of [demoted, removed]) {
      expect((await changeRole(orgId, user.id, owner.token, { role: "owner" })).status).toBe(200);
    }
    const watcher = await hooked(orgId, owner.token);
    const demotedReceiver = await hooked(orgId, demoted.token);
    const removedReceiver = await hooked(orgId, removed.token);
    expect((await changeRole(orgId, demoted.id, owner.token, { role: "staff" })).status).toBe(200);
    expect((await removeMember(orgId, removed.id, owner.token)).status).toBe(204);

    const teamOrder = await paidOrder(await eventOnSale(orgId, owner.token, teamId));
    const noTeamOrder = await paidOrder(await eventOnSale(orgId, owner.token, null));

    const expected = [teamOrder, noTeamOrder].toSorted();
    expect(await receivedOrderIds(demotedReceiver, watcher, expected)).toEqual(expected);
    expect(await receivedOrderIds(removedReceiver, watcher, expected)).toEqual(expected);
  });
});
