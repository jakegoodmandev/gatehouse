import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { jsonRequest, registeredUser } from "./test/auth.ts";
import {
  createdEventId,
  createEvent,
  eventAction,
  updateEvent,
  validEvent,
  validTicketType,
} from "./test/events.ts";
import { api } from "./test/http.ts";
import { authed, orgWithMember, orgWithOwner } from "./test/orgs.ts";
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
    const { orgId, events, people } = await torontoOrg();
    const token = people.music.token;
    const base = `/api/orgs/${orgId}/events/${events.sports}`;
    const responses = await Promise.all([
      api(base, authed(token)),
      updateEvent(orgId, events.sports, token, { title: "Mine now" }),
      api(`${base}/publish`, { method: "POST", ...authed(token) }),
      api(`${base}/cancel`, { method: "POST", ...authed(token) }),
      api(`${base}/ticket-types`, jsonRequest("POST", validTicketType, token)),
    ]);
    expect(responses.map((response) => response.status)).toEqual([404, 404, 404, 404, 404]);
  });

  it("restores full access when Staff leave their last team", async () => {
    const { owner, orgId, teams, events, people } = await torontoOrg();
    const removed = await removeTeamMember(orgId, teams.music, people.music.id, owner.token);
    expect(removed.status).toBe(204);
    expect(await listedIds(orgId, people.music.token)).toEqual(Object.values(events).toSorted());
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
