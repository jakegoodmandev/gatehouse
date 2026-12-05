import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { jsonRequest, registeredUser } from "./test/auth.ts";
import { coverForm, pngBytes, uploadCover } from "./test/covers.ts";
import {
  createdEventId,
  createdTicketTypeId,
  createEvent,
  eventAction,
  publishedEvent,
  updateEvent,
  validEvent,
  validTicketType,
} from "./test/events.ts";
import { api } from "./test/http.ts";
import {
  cancelOrder,
  createdOrderId,
  getOrder,
  GOOD_CARD,
  oneLine,
  payOrder,
} from "./test/orders.ts";
import { authed, orgWithOwner } from "./test/orgs.ts";
import { createdTeamId, deleteTeam, joinTeam, removeTeamMember } from "./test/teams.ts";

const eventBody = z.object({ event: z.object({ id: z.string(), team_id: z.string().nullable() }) });

describe("team_id on events", () => {
  it("is null by default and on every event object", async () => {
    const { owner, orgId } = await orgWithOwner();
    const created = await createEvent(orgId, owner.token, validEvent);
    expect(created.status).toBe(201);
    expect(eventBody.parse(created.body).event.team_id).toBeNull();
  });

  it("lets an Owner create an event on a team of the org", async () => {
    const { owner, orgId } = await orgWithOwner();
    const teamId = await createdTeamId(orgId, owner.token);
    const created = await createEvent(orgId, owner.token, { ...validEvent, team_id: teamId });
    expect(created.status).toBe(201);
    const eventId = eventBody.parse(created.body).event.id;
    const read = await api(`/api/orgs/${orgId}/events/${eventId}`, authed(owner.token));
    expect(eventBody.parse(read.body).event.team_id).toBe(teamId);
  });
});

/** A one-row attendee import as the multipart `file` field. */
const attendeeForm = () => {
  const form = new FormData();
  form.append("file", new Blob(["email,name,ticket_type\na@x.com,A,General\n"]), "a.csv");
  return form;
};

const eventPage = z.object({ items: z.array(z.object({ id: z.string() }).loose()) });

/**
 * An org with the tree Toronto > (Music, Sports), an event on each team plus one with no
 * team, and Staff: `music` (member of Music), `torontoLead` (lead of Toronto) and
 * `unscoped` (in no team).
 */
async function torontoOrg() {
  const { owner, orgId } = await orgWithOwner();
  const toronto = await createdTeamId(orgId, owner.token, null, "Toronto");
  const music = await createdTeamId(orgId, owner.token, toronto, "Music");
  const sports = await createdTeamId(orgId, owner.token, toronto, "Sports");
  const staff = async (teamId: string | null, role: "lead" | "member" = "member") => {
    const user = await registeredUser("Staff");
    const added = await api(
      `/api/orgs/${orgId}/members`,
      jsonRequest("POST", { email: user.email, role: "staff" }, owner.token),
    );
    if (added.status !== 201) throw new Error(`add member failed: ${added.status}`);
    if (teamId) await joinTeam(orgId, teamId, owner.token, user.id, role);
    return user;
  };
  const events = {
    none: await createdEventId(orgId, owner.token),
    toronto: await createdEventId(orgId, owner.token, { team_id: toronto }),
    music: await createdEventId(orgId, owner.token, { team_id: music }),
    sports: await createdEventId(orgId, owner.token, { team_id: sports }),
  };
  return {
    owner,
    orgId,
    teams: { toronto, music, sports },
    events,
    people: {
      music: await staff(music),
      torontoLead: await staff(toronto, "lead"),
      unscoped: await staff(null),
    },
  };
}

const listedIds = async (orgId: string, token: string) => {
  const response = await api(`/api/orgs/${orgId}/events?limit=100`, authed(token));
  expect(response.status).toBe(200);
  return eventPage
    .parse(response.body)
    .items.map((item) => item.id)
    .toSorted();
};

const readEvent = (orgId: string, eventId: string, token: string) =>
  api(`/api/orgs/${orgId}/events/${eventId}`, authed(token));

describe("Event Scope", () => {
  it("shows Scoped Staff only events they Cover: never up or sideways", async () => {
    const { orgId, events, people } = await torontoOrg();
    expect(await listedIds(orgId, people.music.token)).toEqual(
      [events.none, events.music].toSorted(),
    );
    for (const hidden of [events.toronto, events.sports]) {
      expect((await readEvent(orgId, hidden, people.music.token)).status).toBe(404);
    }
    expect((await readEvent(orgId, events.music, people.music.token)).status).toBe(200);
    expect((await readEvent(orgId, events.none, people.music.token)).status).toBe(200);
  });

  it("lets a Toronto Lead see the whole Toronto subtree", async () => {
    const { orgId, events, people } = await torontoOrg();
    expect(await listedIds(orgId, people.torontoLead.token)).toEqual(
      Object.values(events).toSorted(),
    );
  });

  it("shows Owners and Unscoped Staff every event", async () => {
    const { owner, orgId, events, people } = await torontoOrg();
    const all = Object.values(events).toSorted();
    expect(await listedIds(orgId, owner.token)).toEqual(all);
    expect(await listedIds(orgId, people.unscoped.token)).toEqual(all);
  });

  it("gives 404 on every org event route for an event outside the scope", async () => {
    const { owner, orgId, events, people } = await torontoOrg();
    const sportsTicketType = await createdTicketTypeId(orgId, events.sports, owner.token);
    const token = people.music.token;
    const base = `/api/orgs/${orgId}/events/${events.sports}`;
    const responses = await Promise.all([
      api(base, authed(token)),
      updateEvent(orgId, events.sports, token, { title: "Mine now" }),
      api(`${base}/publish`, { method: "POST", ...authed(token) }),
      api(`${base}/cancel`, { method: "POST", ...authed(token) }),
      api(`${base}/ticket-types`, jsonRequest("POST", validTicketType, token)),
      api(`${base}/ticket-types/${sportsTicketType}`, jsonRequest("PATCH", { name: "X" }, token)),
      uploadCover(orgId, events.sports, token, coverForm(pngBytes())),
      api(`${base}/attendees/import`, { method: "POST", ...authed(token), body: attendeeForm() }),
      api(`${base}/attendees.csv`, authed(token)),
    ]);
    expect(responses.map((response) => response.status)).toEqual([
      404, 404, 404, 404, 404, 404, 404, 404, 404,
    ]);
    const inScope = `/api/orgs/${orgId}/events/${events.music}`;
    expect((await api(`${inScope}/attendees.csv`, authed(token))).status).toBe(200);
  });

  it("lets Scoped Staff upload a cover only to events they Cover", async () => {
    const { orgId, events, people } = await torontoOrg();
    const upload = (eventId: string) =>
      uploadCover(orgId, eventId, people.music.token, coverForm(pngBytes()));
    expect((await upload(events.music)).status).toBe(200);
    expect((await upload(events.none)).status).toBe(200);
    for (const hidden of [events.toronto, events.sports]) {
      const response = await upload(hidden);
      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({ error: { code: "not_found" } });
    }
  });

  it("restores full access when Staff leave their last team", async () => {
    const { owner, orgId, teams, events, people } = await torontoOrg();
    const removed = await removeTeamMember(orgId, teams.music, people.music.id, owner.token);
    expect(removed.status).toBe(204);
    expect(await listedIds(orgId, people.music.token)).toEqual(Object.values(events).toSorted());
  });
});

describe("team_id on public events", () => {
  it("appears on public event objects too", async () => {
    const { owner, orgId } = await orgWithOwner();
    const teamId = await createdTeamId(orgId, owner.token);
    const { eventId } = await publishedEvent(orgId, owner.token);
    await updateEvent(orgId, eventId, owner.token, { team_id: teamId });
    const response = await api(`/api/events/${eventId}`);
    expect(response.status).toBe(200);
    expect(eventBody.parse(response.body).event.team_id).toBe(teamId);
  });
});

describe("team_id on create", () => {
  it("is 404 for a team that isn't this org's, a non-UUID included, and 400 for a non-string", async () => {
    const { owner, orgId } = await orgWithOwner();
    const other = await orgWithOwner();
    const otherTeam = await createdTeamId(other.orgId, other.owner.token);
    for (const teamId of [randomUUID(), "not-a-uuid", otherTeam]) {
      const response = await createEvent(orgId, owner.token, { ...validEvent, team_id: teamId });
      expect(response.status).toBe(404);
    }
    for (const teamId of [42, true, {}, []]) {
      const response = await createEvent(orgId, owner.token, { ...validEvent, team_id: teamId });
      expect(response.status).toBe(400);
    }
  });

  it("judges team_id before the other fields: 404 and 403 come before 400", async () => {
    const { orgId, teams, people } = await torontoOrg();
    const invalid = { ...validEvent, title: "" };
    const unknown = await createEvent(orgId, people.music.token, {
      ...invalid,
      team_id: randomUUID(),
    });
    expect(unknown.status).toBe(404);
    const uncovered = await createEvent(orgId, people.music.token, {
      ...invalid,
      team_id: teams.sports,
    });
    expect(uncovered.status).toBe(403);
  });

  it("lets Scoped Staff pick no team or a team they Cover, and nothing else", async () => {
    const { orgId, teams, people } = await torontoOrg();
    const create = (token: string, teamId: string | null) =>
      createEvent(orgId, token, { ...validEvent, team_id: teamId });
    expect((await create(people.music.token, null)).status).toBe(201);
    expect((await create(people.music.token, teams.music)).status).toBe(201);
    expect((await create(people.music.token, teams.toronto)).status).toBe(403);
    expect((await create(people.music.token, teams.sports)).status).toBe(403);
    expect((await create(people.torontoLead.token, teams.sports)).status).toBe(201);
  });

  it("lets Unscoped Staff pick any team of the org", async () => {
    const { orgId, teams, people } = await torontoOrg();
    const response = await createEvent(orgId, people.unscoped.token, {
      ...validEvent,
      team_id: teams.sports,
    });
    expect(response.status).toBe(201);
  });

  it("settles a team deleted while an event is created on it: 404, or the delete is 409", async () => {
    const { owner, orgId } = await orgWithOwner();
    const outcomes = await Promise.all(
      Array.from({ length: 10 }, async () => {
        const teamId = await createdTeamId(orgId, owner.token);
        const [created, deleted] = await Promise.all([
          createEvent(orgId, owner.token, { ...validEvent, team_id: teamId }),
          deleteTeam(orgId, teamId, owner.token),
        ]);
        return `${created.status}/${deleted.status}`;
      }),
    );
    for (const outcome of outcomes) expect(["201/409", "404/204"]).toContain(outcome);
  });
});

describe("DELETE a team with events", () => {
  it("is 409 team_not_empty while an event in any status is on the team", async () => {
    const { owner, orgId } = await orgWithOwner();
    const teamId = await createdTeamId(orgId, owner.token);
    const eventId = await createdEventId(orgId, owner.token, { team_id: teamId });
    await eventAction(orgId, eventId, "cancel", owner.token);
    const response = await deleteTeam(orgId, teamId, owner.token);
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ error: { code: "team_not_empty" } });
  });
});

/** torontoOrg plus Vancouver (a second root team) and a Lead of both Music and Sports. */
async function movingOrg() {
  const org = await torontoOrg();
  const vancouver = await createdTeamId(org.orgId, org.owner.token, null, "Vancouver");
  const twoTeamLead = await registeredUser("Lead");
  await api(
    `/api/orgs/${org.orgId}/members`,
    jsonRequest("POST", { email: twoTeamLead.email, role: "staff" }, org.owner.token),
  );
  await joinTeam(org.orgId, org.teams.music, org.owner.token, twoTeamLead.id, "lead");
  await joinTeam(org.orgId, org.teams.sports, org.owner.token, twoTeamLead.id, "lead");
  return { ...org, vancouver, twoTeamLead };
}

const teamOf = async (orgId: string, eventId: string, token: string) =>
  eventBody.parse((await readEvent(orgId, eventId, token)).body).event.team_id;

describe("team_id on PATCH (moving an event)", () => {
  it("lets an Owner move an event anywhere, to no team and back", async () => {
    const { owner, orgId, events, teams, vancouver } = await movingOrg();
    const moved = await updateEvent(orgId, events.music, owner.token, { team_id: vancouver });
    expect(moved.status).toBe(200);
    expect(eventBody.parse(moved.body).event.team_id).toBe(vancouver);
    expect((await updateEvent(orgId, events.music, owner.token, { team_id: null })).status).toBe(
      200,
    );
    expect(await teamOf(orgId, events.music, owner.token)).toBeNull();
    const back = await updateEvent(orgId, events.music, owner.token, { team_id: teams.music });
    expect(back.status).toBe(200);
  });

  it("lets a Lead of both the current and the new team move an event", async () => {
    const { owner, orgId, events, teams, people, twoTeamLead } = await movingOrg();
    const moved = await updateEvent(orgId, events.music, twoTeamLead.token, {
      team_id: teams.sports,
    });
    expect(moved.status).toBe(200);
    expect(await teamOf(orgId, events.music, owner.token)).toBe(teams.sports);
    // The Toronto Lead leads both through the subtree.
    const back = await updateEvent(orgId, events.music, people.torontoLead.token, {
      team_id: teams.toronto,
    });
    expect(back.status).toBe(200);
  });

  it("refuses a move with 403 to anyone else who can see the event", async () => {
    const { owner, orgId, events, teams, people, twoTeamLead, vancouver } = await movingOrg();
    const move = (token: string, eventId: string, teamId: string | null) =>
      updateEvent(orgId, eventId, token, { team_id: teamId });
    // A Team Member, and Unscoped Staff (who lead nothing).
    expect((await move(people.music.token, events.music, teams.sports)).status).toBe(403);
    expect((await move(people.unscoped.token, events.music, teams.sports)).status).toBe(403);
    // A Lead of the current team but not the new one.
    expect((await move(twoTeamLead.token, events.music, vancouver)).status).toBe(403);
    // A Lead can't move an event to no team, or out of no team.
    expect((await move(twoTeamLead.token, events.music, null)).status).toBe(403);
    expect((await move(twoTeamLead.token, events.none, teams.music)).status).toBe(403);
    expect(await teamOf(orgId, events.music, owner.token)).toBe(teams.music);
    expect(await teamOf(orgId, events.none, owner.token)).toBeNull();
  });

  it("isn't a move when the event's current team_id is sent again", async () => {
    const { orgId, events, teams, people } = await movingOrg();
    const same = await updateEvent(orgId, events.music, people.music.token, {
      team_id: teams.music,
      title: "Renamed",
    });
    expect(same.status).toBe(200);
    const none = await updateEvent(orgId, events.none, people.music.token, { team_id: null });
    expect(none.status).toBe(200);
  });

  it("checks 404 for the team, then 403, then 400, then 409 event_cancelled", async () => {
    const { owner, orgId, events, teams, people } = await movingOrg();
    const other = await orgWithOwner();
    const otherTeam = await createdTeamId(other.orgId, other.owner.token);
    for (const teamId of [randomUUID(), "nope", otherTeam]) {
      const response = await updateEvent(orgId, events.music, people.music.token, {
        team_id: teamId,
        title: "",
      });
      expect(response.status).toBe(404);
    }
    const forbidden = await updateEvent(orgId, events.music, people.music.token, {
      team_id: teams.sports,
      title: "",
    });
    expect(forbidden.status).toBe(403);
    const nonString = await updateEvent(orgId, events.music, owner.token, { team_id: 7 });
    expect(nonString.status).toBe(400);
    expect((await eventAction(orgId, events.music, "cancel", owner.token)).status).toBe(200);
    const cancelledForbidden = await updateEvent(orgId, events.music, people.music.token, {
      team_id: teams.sports,
    });
    expect(cancelledForbidden.status).toBe(403);
    const cancelled = await updateEvent(orgId, events.music, owner.token, {
      team_id: teams.sports,
    });
    expect(cancelled.status).toBe(409);
    expect(cancelled.body).toMatchObject({ error: { code: "event_cancelled" } });
  });

  it("allows null only for team_id: other fields set to null are 400", async () => {
    const { owner, orgId, events } = await movingOrg();
    const response = await updateEvent(orgId, events.music, owner.token, { title: null });
    expect(response.status).toBe(400);
  });

  it("settles a team deleted while an event moves onto it: 404, or the delete is 409", async () => {
    const { owner, orgId } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const outcomes = [];
    for (let i = 0; i < 10; i++) {
      const teamId = await createdTeamId(orgId, owner.token);
      const [moved, deleted] = await Promise.all([
        updateEvent(orgId, eventId, owner.token, { team_id: teamId }),
        deleteTeam(orgId, teamId, owner.token),
      ]);
      outcomes.push(`${moved.status}/${deleted.status}`);
      if (moved.status === 200) {
        await updateEvent(orgId, eventId, owner.token, { team_id: null });
        await deleteTeam(orgId, teamId, owner.token);
      }
    }
    for (const outcome of outcomes) expect(["200/409", "404/204"]).toContain(outcome);
  });
});

describe("Event Scope on orders", () => {
  /** Publishes the event with one ticket type, then the buyer orders one ticket. */
  const orderOn = async (
    org: { orgId: string; owner: { token: string } },
    eventId: string,
    buyerToken: string,
  ) => {
    const ticketTypeId = await createdTicketTypeId(org.orgId, eventId, org.owner.token);
    const published = await eventAction(org.orgId, eventId, "publish", org.owner.token);
    if (published.status !== 200) throw new Error(`publish failed: ${published.status}`);
    return createdOrderId(eventId, buyerToken, oneLine(ticketTypeId));
  };

  it("shows Scoped Staff only the orders of events they Cover", async () => {
    const org = await torontoOrg();
    const { orgId, events, people } = org;
    const buyer = await registeredUser("Buyer");
    const musicOrder = await orderOn(org, events.music, buyer.token);
    const sportsOrder = await orderOn(org, events.sports, buyer.token);
    const token = people.music.token;

    expect((await getOrder(musicOrder, token)).status).toBe(200);
    expect((await getOrder(sportsOrder, token)).status).toBe(404);
    expect((await payOrder(musicOrder, token, { card_number: GOOD_CARD })).status).toBe(403);
    expect((await payOrder(sportsOrder, token, { card_number: GOOD_CARD })).status).toBe(404);

    const listed = async (who: string) => {
      const response = await api(`/api/orgs/${orgId}/orders?limit=100`, authed(who));
      expect(response.status).toBe(200);
      return eventPage.parse(response.body).items.map((item) => item.id);
    };
    expect(await listed(token)).toEqual([musicOrder]);
    expect(await listed(people.unscoped.token)).toEqual([musicOrder, sportsOrder]);
    expect((await getOrder(sportsOrder, people.unscoped.token)).status).toBe(200);
  });

  it("lets only the buyer cancel: 404 outside the scope, 403 for Covering Staff", async () => {
    const org = await torontoOrg();
    const { events, people } = org;
    const buyer = await registeredUser("Buyer");
    const musicOrder = await orderOn(org, events.music, buyer.token);
    const sportsOrder = await orderOn(org, events.sports, buyer.token);
    const token = people.music.token;

    const outOfScope = await cancelOrder(sportsOrder, token);
    expect(outOfScope.status).toBe(404);
    expect(outOfScope.body).toMatchObject({ error: { code: "not_found" } });
    const covered = await cancelOrder(musicOrder, token);
    expect(covered.status).toBe(403);
    expect(covered.body).toMatchObject({ error: { code: "forbidden" } });
    expect((await getOrder(musicOrder, buyer.token)).body).toMatchObject({
      order: { status: "pending" },
    });
  });

  it("lets Staff cancel their own order on an event their scope doesn't Cover", async () => {
    const org = await torontoOrg();
    const ownOrder = await orderOn(org, org.events.sports, org.people.music.token);

    const response = await cancelOrder(ownOrder, org.people.music.token);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ order: { id: ownOrder, status: "cancelled" } });
  });
});
