import { describe, expect, it } from "vitest";
import { registeredUser } from "./test/auth.ts";
import { psql } from "./test/db.ts";
import { createdEventId, createdTicketTypeId, eventAction, updateEvent } from "./test/events.ts";
import { newKey, oneLine } from "./test/orders.ts";
import { addMember, orgWithOwner } from "./test/orgs.ts";
import { idsOf, ledger, ledgerBody, paidOrder, refund } from "./test/refunds.ts";
import { createdTeamId, joinTeam, removeTeamMember } from "./test/teams.ts";

/**
 * An org with the tree Toronto > (Music, Sports) and a root team Empty with no events, a
 * paid order of two tickets on an event of each team and on one with no team, and Staff:
 * `musicLead` (lead of Music), `torontoLead` (lead of Toronto), `musicMember` (member of
 * Music), `emptyLead` (lead of Empty) and `unscoped` (in no team).
 */
async function torontoSales() {
  const { owner, orgId } = await orgWithOwner();
  const toronto = await createdTeamId(orgId, owner.token, null, "Toronto");
  const music = await createdTeamId(orgId, owner.token, toronto, "Music");
  const sports = await createdTeamId(orgId, owner.token, toronto, "Sports");
  const empty = await createdTeamId(orgId, owner.token, null, "Empty");
  const buyer = await registeredUser("Buyer");

  const sale = async (teamId: string | null, priceCents: number) => {
    const eventId = await createdEventId(orgId, owner.token, { team_id: teamId });
    const ticketTypeId = await createdTicketTypeId(orgId, eventId, owner.token, {
      price_cents: priceCents,
    });
    const published = await eventAction(orgId, eventId, "publish", owner.token);
    if (published.status !== 200) throw new Error(`publish failed: ${published.status}`);
    const paid = await paidOrder(eventId, buyer.token, oneLine(ticketTypeId, 2));
    return { eventId, orderId: paid.order.id, ticketIds: idsOf(paid.tickets) };
  };
  const staff = async (memberships: [string, "lead" | "member"][]) => {
    const user = await registeredUser("Staff");
    const added = await addMember(orgId, owner.token, { email: user.email, role: "staff" });
    if (added.status !== 201) throw new Error(`add member failed: ${added.status}`);
    for (const [teamId, role] of memberships) {
      await joinTeam(orgId, teamId, owner.token, user.id, role);
    }
    return user;
  };

  return {
    owner,
    orgId,
    teams: { toronto, music, sports, empty },
    sales: {
      none: await sale(null, 100),
      toronto: await sale(toronto, 1000),
      music: await sale(music, 2000),
      sports: await sale(sports, 4000),
    },
    people: {
      musicLead: await staff([[music, "lead"]]),
      torontoLead: await staff([[toronto, "lead"]]),
      musicMember: await staff([[music, "member"]]),
      emptyLead: await staff([[empty, "lead"]]),
      unscoped: await staff([]),
    },
  };
}

type Sale = { orderId: string; ticketIds: string[] };

const refundOne = (orgId: string, sale: Sale, token: string, key = newKey()) =>
  refund(orgId, sale.orderId, token, { ticket_ids: sale.ticketIds.slice(0, 1) }, key);

async function ledgerOf(orgId: string, token: string, query = "?limit=100") {
  const response = await ledger(orgId, token, query);
  expect(response.status).toBe(200);
  return ledgerBody.parse(response.body);
}

const orderIdsOf = (body: { items: { order_id: string }[] }) =>
  [...new Set(body.items.map((entry) => entry.order_id))].toSorted();

describe("refunds by a Lead", () => {
  it("refunds orders of events they Lead, the whole Subtree included", async () => {
    const { orgId, sales, people } = await torontoSales();

    expect((await refundOne(orgId, sales.music, people.musicLead.token)).status).toBe(201);
    expect((await refundOne(orgId, sales.toronto, people.torontoLead.token)).status).toBe(201);
    const subtree = await refund(orgId, sales.sports.orderId, people.torontoLead.token, {
      ticket_ids: sales.sports.ticketIds,
    });
    expect(subtree.status).toBe(201);
  });

  it("is 404 for an order they can't see, before the body or key is checked", async () => {
    const { orgId, sales, people } = await torontoSales();
    const token = people.musicLead.token;

    for (const sale of [sales.sports, sales.toronto]) {
      for (const response of [
        await refundOne(orgId, sale, token),
        await refund(orgId, sale.orderId, token, { nope: 1 }, null),
      ]) {
        expect(response.status).toBe(404);
        expect(response.body).toMatchObject({ error: { code: "not_found" } });
      }
    }
  });

  it("is 403 for an order they see but don't Lead, before the body or key is checked", async () => {
    const { owner, orgId, teams, sales, people } = await torontoSales();
    const token = people.musicLead.token;
    await joinTeam(orgId, teams.sports, owner.token, people.musicLead.id, "member");

    for (const sale of [sales.none, sales.sports]) {
      for (const response of [
        await refundOne(orgId, sale, token),
        await refund(orgId, sale.orderId, token, { nope: 1 }, null),
      ]) {
        expect(response.status).toBe(403);
        expect(response.body).toMatchObject({ error: { code: "forbidden" } });
      }
    }
    const owners = await ledgerOf(orgId, owner.token);
    expect(owners.summary.refunded_cents).toBe(0);
  });

  it("is 403 on refunds and the ledger for Unscoped Staff and team members", async () => {
    const { orgId, sales, people } = await torontoSales();

    for (const [person, sale] of [
      [people.unscoped, sales.music],
      [people.unscoped, sales.none],
      [people.musicMember, sales.music],
    ] as const) {
      const refunded = await refundOne(orgId, sale, person.token);
      expect(refunded.status).toBe(403);
      expect(refunded.body).toMatchObject({ error: { code: "forbidden" } });
    }
    for (const person of [people.unscoped, people.musicMember]) {
      const read = await ledger(orgId, person.token);
      expect(read.status).toBe(403);
      expect(read.body).toMatchObject({ error: { code: "forbidden" } });
    }
  });

  it("checks permission before replaying an Idempotency-Key", async () => {
    const { owner, orgId, teams, sales, people } = await torontoSales();
    const lead = people.musicLead;
    const key = newKey();
    const musicAndSports = await registeredUser("Lead");
    await addMember(orgId, owner.token, { email: musicAndSports.email, role: "staff" });
    await joinTeam(orgId, teams.music, owner.token, musicAndSports.id, "lead");
    await joinTeam(orgId, teams.sports, owner.token, musicAndSports.id, "member");
    const otherKey = newKey();
    const [first, second] = sales.music.ticketIds;
    const refundAs = (token: string, ticketId: string | undefined, idempotencyKey: string) =>
      refund(orgId, sales.music.orderId, token, { ticket_ids: [ticketId] }, idempotencyKey);

    expect((await refundAs(lead.token, first, key)).status).toBe(201);
    expect((await refundAs(musicAndSports.token, second, otherKey)).status).toBe(201);
    // Leaving their last team makes `lead` Unscoped Staff: they see the order, Lead nothing.
    await removeTeamMember(orgId, teams.music, lead.id, owner.token);
    // `musicAndSports` now Covers only Sports, so the Music order is out of sight.
    await removeTeamMember(orgId, teams.music, musicAndSports.id, owner.token);

    const forbidden = await refundAs(lead.token, first, key);
    expect(forbidden.status).toBe(403);
    const hidden = await refundAs(musicAndSports.token, second, otherKey);
    expect(hidden.status).toBe(404);
    const owners = await ledgerOf(orgId, owner.token);
    expect(owners.items.filter((entry) => entry.type === "refund")).toHaveLength(2);
  });

  it("refunds a ticket once when a Lead and an Owner race for it", async () => {
    const { owner, orgId, sales, people } = await torontoSales();
    const tokens = Array.from({ length: 10 }, (_, i) =>
      i % 2 === 0 ? people.musicLead.token : owner.token,
    );

    const responses = await Promise.all(
      tokens.map((token) => refundOne(orgId, sales.music, token)),
    );

    const statuses = responses.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(9);
    const owners = await ledgerOf(orgId, owner.token);
    expect(owners.summary.refunded_cents).toBe(2000);
  });

  it("waits for a Team Membership change that removes the Lead, then refuses", async () => {
    const { orgId, teams, sales, people } = await torontoSales();
    const lead = people.musicLead;

    // Removes the Lead the way the API does: under their org_members row lock.
    const [refunded] = await Promise.all([
      whileHeld(() => refundOne(orgId, sales.music, lead.token)),
      holdUntilBlocking(`
        PERFORM 1 FROM org_members WHERE org_id = '${orgId}' AND user_id = '${lead.id}' FOR UPDATE;
        DELETE FROM team_members WHERE team_id = '${teams.music}' AND user_id = '${lead.id}';`),
    ]);

    expect(refunded.status).toBe(403);
    expect(await refundedCents(orgId, sales.music.orderId)).toBe(0);
  });

  it("waits for a move of the event out of the Lead's teams, then refuses", async () => {
    const { orgId, teams, sales, people } = await torontoSales();

    const [refunded] = await Promise.all([
      whileHeld(() => refundOne(orgId, sales.music, people.musicLead.token)),
      holdUntilBlocking(
        `UPDATE events SET team_id = '${teams.sports}' WHERE id = '${sales.music.eventId}';`,
      ),
    ]);

    expect(refunded.status).toBe(404);
    expect(await refundedCents(orgId, sales.music.orderId)).toBe(0);
  });
});

/**
 * Runs plpgsql `statements` in a transaction that keeps their locks until another backend
 * is blocked by it, then commits. It fails, rolling back, if nothing blocks within 10 s, so
 * a refund that doesn't wait on the lock can't pass unnoticed.
 */
const holdUntilBlocking = (statements: string) =>
  psql(`DO $hold$ BEGIN /* hold-until-blocking */
    ${statements}
    FOR attempt IN 1..200 LOOP
      PERFORM pg_stat_clear_snapshot();
      IF EXISTS (SELECT 1 FROM pg_stat_activity
          WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid))) THEN
        RETURN;
      END IF;
      PERFORM pg_sleep(0.05);
    END LOOP;
    RAISE EXCEPTION 'nothing waited on the held locks';
  END $hold$`);

/** Runs `request` once a `holdUntilBlocking` transaction holds its locks. */
async function whileHeld<T>(request: () => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const holding = await psql(
      `SELECT count(*) FROM pg_stat_activity WHERE query LIKE '%/* hold-until-blocking */%'
        AND wait_event = 'PgSleep' AND pid <> pg_backend_pid()`,
    );
    if (holding !== "0") return request();
  }
  throw new Error("the holding transaction never started");
}

const refundedCents = async (orgId: string, orderId: string) =>
  Number(
    await psql(`SELECT coalesce(sum(amount_cents), 0) FROM ledger_entries
      WHERE org_id = '${orgId}' AND order_id = '${orderId}' AND type = 'refund'`),
  );

describe("the ledger for a Lead", () => {
  it("lists only entries of events they Lead, with a summary of the same entries", async () => {
    const { owner, orgId, sales, people } = await torontoSales();
    await refundOne(orgId, sales.music, owner.token);
    await refundOne(orgId, sales.none, owner.token);

    const music = await ledgerOf(orgId, people.musicLead.token);
    expect(orderIdsOf(music)).toEqual([sales.music.orderId]);
    expect(music.items.map((entry) => entry.type)).toEqual(["payment", "refund"]);
    expect(music.summary).toEqual({ gross_cents: 4000, refunded_cents: 2000, net_cents: 2000 });

    const toronto = await ledgerOf(orgId, people.torontoLead.token);
    expect(orderIdsOf(toronto)).toEqual(
      [sales.toronto.orderId, sales.music.orderId, sales.sports.orderId].toSorted(),
    );
    expect(toronto.summary).toEqual({
      gross_cents: 14000,
      refunded_cents: 2000,
      net_cents: 12000,
    });

    const owners = await ledgerOf(orgId, owner.token);
    expect(owners.summary).toEqual({ gross_cents: 14200, refunded_cents: 2100, net_cents: 12100 });
  });

  it("pages only their entries, with the same summary on every page", async () => {
    const { orgId, sales, people } = await torontoSales();
    const token = people.torontoLead.token;

    const seen: string[] = [];
    let query = "?limit=1";
    for (;;) {
      const page = await ledgerOf(orgId, token, query);
      expect(page.summary.gross_cents).toBe(14000);
      seen.push(...page.items.map((entry) => entry.order_id));
      if (!page.next_cursor) break;
      query = `?limit=1&cursor=${encodeURIComponent(page.next_cursor)}`;
    }
    expect(seen.toSorted()).toEqual(
      [sales.toronto.orderId, sales.music.orderId, sales.sports.orderId].toSorted(),
    );
  });

  it("moves an event's history with the event", async () => {
    const { owner, orgId, teams, sales, people } = await torontoSales();
    await refundOne(orgId, sales.music, people.musicLead.token);

    const moved = await updateEvent(orgId, sales.music.eventId, owner.token, {
      team_id: teams.sports,
    });
    expect(moved.status).toBe(200);

    const music = await ledgerOf(orgId, people.musicLead.token);
    expect(music.items).toEqual([]);
    expect(music.summary).toEqual({ gross_cents: 0, refunded_cents: 0, net_cents: 0 });
    expect((await refundOne(orgId, sales.music, people.musicLead.token)).status).toBe(404);
  });

  it("is empty with a zero summary for a Lead whose teams have no events", async () => {
    const { orgId, people } = await torontoSales();

    const empty = await ledgerOf(orgId, people.emptyLead.token);

    expect(empty).toEqual({
      items: [],
      next_cursor: null,
      summary: { gross_cents: 0, refunded_cents: 0, net_cents: 0 },
    });
  });
});
