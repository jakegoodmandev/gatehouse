import { describe, expect, it } from "vitest";
import { z } from "zod";
import { registeredUser } from "./test/auth.ts";
import { psql } from "./test/db.ts";
import { createdEventId, eventAction } from "./test/events.ts";
import { api, type ApiResponse } from "./test/http.ts";
import { addMember, authed, orgWithMember, orgWithOwner } from "./test/orgs.ts";
import {
  addTeamMember,
  createdTeamId,
  createTeam,
  deleteTeam,
  joinTeam,
  updateTeam,
} from "./test/teams.ts";

const page = z.object({ items: z.array(z.unknown()), next_cursor: z.string().nullable() });
const errorBody = z.object({ error: z.object({ code: z.string() }) });

/** A failed response's status and error code. */
async function errorOf(response: Promise<ApiResponse>): Promise<[number, string]> {
  const { status, body } = await response;
  return [status, errorBody.parse(body).error.code];
}

const isoUtc = expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);

describe("POST /api/orgs/:orgId/teams", () => {
  it("lets an Owner create a root team, trimming its name", async () => {
    const { owner, orgId } = await orgWithOwner();
    const response = await createTeam(orgId, owner.token, { name: "  Toronto  " });
    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      team: { id: expect.any(String), name: "Toronto", parent_team_id: null, created_at: isoUtc },
    });

    const list = await api(`/api/orgs/${orgId}/teams`, authed(owner.token));
    expect(list.status).toBe(200);
    expect(list.body).toEqual({
      items: [z.object({ team: z.unknown() }).parse(response.body).team],
      next_cursor: null,
    });
  });
});

describe("team tree rules", () => {
  it("rejects root teams from Staff with 403, even with an invalid name", async () => {
    const { orgId, member } = await orgWithMember("staff");
    expect((await createTeam(orgId, member.token, { name: "Root" })).status).toBe(403);
    expect((await createTeam(orgId, member.token, { name: "" })).status).toBe(403);
  });

  it("validates names and parents", async () => {
    const { owner, orgId } = await orgWithOwner();
    const other = await orgWithOwner();
    const foreign = await createdTeamId(other.orgId, other.owner.token);
    expect(await errorOf(createTeam(orgId, owner.token, { name: "   " }))).toEqual([
      400,
      "validation_error",
    ]);
    expect(await errorOf(createTeam(orgId, owner.token, { name: "x".repeat(201) }))).toEqual([
      400,
      "validation_error",
    ]);
    expect(await errorOf(createTeam(orgId, owner.token, {}))).toEqual([400, "validation_error"]);
    expect(await errorOf(createTeam(orgId, owner.token, { name: "A", parent_team_id: 5 }))).toEqual(
      [400, "validation_error"],
    );
    expect(
      await errorOf(createTeam(orgId, owner.token, { name: "A", parent_team_id: foreign })),
    ).toEqual([404, "not_found"]);
    expect(
      await errorOf(createTeam(orgId, owner.token, { name: "A", parent_team_id: "nope" })),
    ).toEqual([404, "not_found"]);
  });

  it("lets the Lead of the parent or any ancestor create child teams, nobody else", async () => {
    const { owner, orgId, member: lead } = await orgWithMember("staff");
    const plain = await registeredUser();
    await addMember(orgId, owner.token, { email: plain.email, role: "staff" });
    const root = await createdTeamId(orgId, owner.token);
    const child = await createdTeamId(orgId, owner.token, root);
    await joinTeam(orgId, root, owner.token, lead.id, "lead");
    await joinTeam(orgId, child, owner.token, plain.id, "member");

    const grandchild = await createTeam(orgId, lead.token, { name: "GC", parent_team_id: child });
    expect(grandchild.status).toBe(201);
    expect(grandchild.body).toMatchObject({ team: { parent_team_id: child } });
    expect(
      (await createTeam(orgId, plain.token, { name: "X", parent_team_id: child })).status,
    ).toBe(403);
    // A Lead of a child can't create siblings of their team.
    const sibling = await createTeam(orgId, plain.token, { name: "X", parent_team_id: root });
    expect(sibling.status).toBe(403);
  });

  it("allows five levels and rejects a sixth with team_too_deep", async () => {
    const { owner, orgId } = await orgWithOwner();
    let parent: string | null = null;
    for (let level = 1; level <= 5; level++)
      parent = await createdTeamId(orgId, owner.token, parent);
    const sixth = createTeam(orgId, owner.token, { name: "Six", parent_team_id: parent });
    expect(await errorOf(sixth)).toEqual([400, "team_too_deep"]);
  });

  it("paginates the team list", async () => {
    const { owner, orgId } = await orgWithOwner();
    for (let i = 0; i < 3; i++) await createdTeamId(orgId, owner.token);
    const first = page.parse(
      (await api(`/api/orgs/${orgId}/teams?limit=2`, authed(owner.token))).body,
    );
    expect(first.items).toHaveLength(2);
    const second = await api(
      `/api/orgs/${orgId}/teams?limit=2&cursor=${encodeURIComponent(first.next_cursor ?? "")}`,
      authed(owner.token),
    );
    expect(second.body).toMatchObject({ items: [expect.anything()], next_cursor: null });
  });

  it("hides other orgs' teams and requires membership", async () => {
    const { orgId } = await orgWithOwner();
    const outsider = await registeredUser();
    expect((await api(`/api/orgs/${orgId}/teams`, authed(outsider.token))).status).toBe(404);
    expect((await api(`/api/orgs/${orgId}/teams`)).status).toBe(401);
  });
});

describe("PATCH /api/orgs/:orgId/teams/:teamId", () => {
  it("renames and moves a team, and makes it a root again with null", async () => {
    const { owner, orgId } = await orgWithOwner();
    const a = await createdTeamId(orgId, owner.token);
    const b = await createdTeamId(orgId, owner.token);
    const moved = await updateTeam(orgId, b, owner.token, { name: " B2 ", parent_team_id: a });
    expect(moved.status).toBe(200);
    expect(moved.body).toMatchObject({ team: { id: b, name: "B2", parent_team_id: a } });
    const rooted = await updateTeam(orgId, b, owner.token, { parent_team_id: null });
    expect(rooted.body).toMatchObject({ team: { name: "B2", parent_team_id: null } });
  });

  it("rejects cycles, depth overflow and empty bodies", async () => {
    const { owner, orgId } = await orgWithOwner();
    const a = await createdTeamId(orgId, owner.token);
    const b = await createdTeamId(orgId, owner.token, a);
    const c = await createdTeamId(orgId, owner.token, b);
    expect(await errorOf(updateTeam(orgId, a, owner.token, { parent_team_id: a }))).toEqual([
      400,
      "team_cycle",
    ]);
    expect(await errorOf(updateTeam(orgId, a, owner.token, { parent_team_id: c }))).toEqual([
      400,
      "team_cycle",
    ]);
    expect(await errorOf(updateTeam(orgId, a, owner.token, {}))).toEqual([400, "validation_error"]);
    expect(await errorOf(updateTeam(orgId, a, owner.token, { name: null }))).toEqual([
      400,
      "validation_error",
    ]);
    // A chain of 3 (a > b > c) under a chain of 3 would reach level 6.
    const x = await createdTeamId(orgId, owner.token);
    const y = await createdTeamId(orgId, owner.token, x);
    const z3 = await createdTeamId(orgId, owner.token, y);
    expect(await errorOf(updateTeam(orgId, a, owner.token, { parent_team_id: z3 }))).toEqual([
      400,
      "team_too_deep",
    ]);
    expect((await updateTeam(orgId, a, owner.token, { parent_team_id: y })).status).toBe(200);
  });

  it("is Owner-only, and 404 for another org's team", async () => {
    const { owner, orgId, member } = await orgWithMember("staff");
    const team = await createdTeamId(orgId, owner.token);
    await joinTeam(orgId, team, owner.token, member.id, "lead");
    expect((await updateTeam(orgId, team, member.token, { name: "" })).status).toBe(403);
    const other = await orgWithOwner();
    expect((await updateTeam(other.orgId, team, other.owner.token, { name: "N" })).status).toBe(
      404,
    );
  });
});

describe("DELETE /api/orgs/:orgId/teams/:teamId", () => {
  it("deletes an empty team with its memberships, and refuses one with children", async () => {
    const { owner, orgId, member } = await orgWithMember("staff");
    const parent = await createdTeamId(orgId, owner.token);
    const child = await createdTeamId(orgId, owner.token, parent);
    await joinTeam(orgId, child, owner.token, member.id, "member");

    expect((await deleteTeam(orgId, child, member.token)).status).toBe(403);
    expect(await errorOf(deleteTeam(orgId, parent, owner.token))).toEqual([409, "team_not_empty"]);
    expect((await deleteTeam(orgId, child, owner.token)).status).toBe(204);
    expect(
      (await api(`/api/orgs/${orgId}/teams/${child}/members`, authed(owner.token))).status,
    ).toBe(404);
    expect((await deleteTeam(orgId, parent, owner.token)).status).toBe(204);
    expect((await deleteTeam(orgId, parent, owner.token)).status).toBe(404);
  });

  // Events can't be given a team through the API until #25, so these set `team_id` in SQL.
  it("refuses a team with a draft or cancelled event", async () => {
    const { owner, orgId } = await orgWithOwner();
    const team = await createdTeamId(orgId, owner.token);
    const draft = await createdEventId(orgId, owner.token);
    const cancelled = await createdEventId(orgId, owner.token);
    expect((await eventAction(orgId, cancelled, "cancel", owner.token)).status).toBe(200);

    for (const eventId of [draft, cancelled]) {
      await psql(`UPDATE events SET team_id = '${team}' WHERE id = '${eventId}'`);
      expect(await errorOf(deleteTeam(orgId, team, owner.token))).toEqual([409, "team_not_empty"]);
      await psql(`UPDATE events SET team_id = NULL WHERE id = '${eventId}'`);
    }
    expect((await deleteTeam(orgId, team, owner.token)).status).toBe(204);
  });

  it("refuses a team that an event is given while the delete runs", async () => {
    const { owner, orgId } = await orgWithOwner();
    const team = await createdTeamId(orgId, owner.token);
    const eventId = await createdEventId(orgId, owner.token);

    // Give the event the team in an open transaction, and commit only once the delete is
    // blocked behind it: the delete's emptiness check passed, so only the FK can stop it.
    const assign = psql(`DO $$ BEGIN
      UPDATE events SET team_id = '${team}' WHERE id = '${eventId}';
      FOR i IN 1..200 LOOP
        PERFORM pg_stat_clear_snapshot();
        EXIT WHEN EXISTS (SELECT 1 FROM pg_stat_activity
          WHERE wait_event_type = 'Lock' AND query LIKE 'DELETE FROM teams%');
        PERFORM pg_sleep(0.05);
      END LOOP;
    END $$`);
    await expect
      .poll(() =>
        psql(`SELECT count(*) FROM pg_stat_activity WHERE pid <> pg_backend_pid()
          AND wait_event = 'PgSleep' AND query LIKE '%${eventId}%'`),
      )
      .toBe("1");

    expect(await errorOf(deleteTeam(orgId, team, owner.token))).toEqual([409, "team_not_empty"]);
    await assign;
    expect(await psql(`SELECT team_id FROM events WHERE id = '${eventId}'`)).toBe(team);
  });
});

describe("403 before 400 for unjudgeable bodies", () => {
  it("gives Staff 403 for a malformed team or membership body, an Owner 400", async () => {
    const { owner, orgId, member } = await orgWithMember("staff");
    const team = await createdTeamId(orgId, owner.token);
    const bad = { name: "A", parent_team_id: 5 };
    expect((await createTeam(orgId, member.token, bad)).status).toBe(403);
    expect((await createTeam(orgId, owner.token, bad)).status).toBe(400);
    const huge = { name: "x".repeat(1024 * 1024 + 1) };
    expect((await createTeam(orgId, member.token, huge)).status).toBe(403);
    expect((await addTeamMember(orgId, team, member.token, huge)).status).toBe(403);
    expect((await addTeamMember(orgId, team, member.token, { user_id: 5 })).status).toBe(403);
    expect((await addTeamMember(orgId, team, owner.token, { user_id: 5 })).status).toBe(400);
    await joinTeam(orgId, team, owner.token, member.id, "lead");
    expect((await addTeamMember(orgId, team, member.token, {})).status).toBe(400);
  });
});

describe("unknown parents are 404 before any 403", () => {
  it("gives Staff 404 for an unknown or other-org parent on create and PATCH", async () => {
    const { owner, orgId, member } = await orgWithMember("staff");
    const team = await createdTeamId(orgId, owner.token);
    const other = await orgWithOwner();
    const foreign = await createdTeamId(other.orgId, other.owner.token);
    for (const parent of [foreign, "00000000-0000-4000-8000-000000000000", "nope"]) {
      const body = { name: "X", parent_team_id: parent };
      expect((await createTeam(orgId, member.token, body)).status).toBe(404);
      expect((await updateTeam(orgId, team, member.token, body)).status).toBe(404);
    }
    expect((await updateTeam(orgId, team, member.token, { parent_team_id: null })).status).toBe(
      403,
    );
    expect((await updateTeam(orgId, team, member.token, "not json")).status).toBe(403);
  });
});
