import { describe, expect, it } from "vitest";
import { z } from "zod";
import { registeredUser } from "./test/auth.ts";
import { api, type ApiResponse } from "./test/http.ts";
import { addMember, authed, orgWithOwner, removeMember } from "./test/orgs.ts";
import {
  addTeamMember,
  createdTeamId,
  joinTeam,
  removeTeamMember,
  updateTeam,
} from "./test/teams.ts";

const errorBody = z.object({ error: z.object({ code: z.string() }) });
const memberList = z.object({
  items: z.array(z.object({ user: z.object({ id: z.string() }), role: z.string() })),
  next_cursor: z.string().nullable(),
});

async function errorOf(response: Promise<ApiResponse>): Promise<[number, string]> {
  const { status, body } = await response;
  return [status, errorBody.parse(body).error.code];
}

/** An org with an Owner and `count` Staff members. */
async function orgWithStaff(count: number) {
  const org = await orgWithOwner();
  const staff = [];
  for (let i = 0; i < count; i++) {
    const user = await registeredUser(`Staff ${i}`);
    await addMember(org.orgId, org.owner.token, { email: user.email, role: "staff" });
    staff.push(user);
  }
  return { ...org, staff };
}

const membersOf = async (orgId: string, teamId: string, token: string) =>
  memberList.parse((await api(`/api/orgs/${orgId}/teams/${teamId}/members`, authed(token))).body);

describe("POST /api/orgs/:orgId/teams/:teamId/members", () => {
  it("lets an Owner add an org Member, returning the membership", async () => {
    const { orgId, owner, staff } = await orgWithStaff(1);
    const user = staff[0]!;
    const team = await createdTeamId(orgId, owner.token);
    const response = await addTeamMember(orgId, team, owner.token, {
      user_id: user.id,
      role: "lead",
    });
    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      team_id: team,
      user: { id: user.id, email: user.email, name: "Staff 0", created_at: expect.any(String) },
      role: "lead",
    });
    const list = await membersOf(orgId, team, user.token);
    expect(list.items).toEqual([expect.objectContaining({ role: "lead" })]);
  });

  it("checks 404 → 403 → 400 → 409", async () => {
    const { orgId, owner, staff } = await orgWithStaff(2);
    const [a, b] = [staff[0]!, staff[1]!];
    const outsider = await registeredUser();
    const team = await createdTeamId(orgId, owner.token);
    const other = await orgWithOwner();
    const foreignTeam = await createdTeamId(other.orgId, other.owner.token);

    expect(
      await errorOf(
        addTeamMember(orgId, foreignTeam, owner.token, { user_id: a.id, role: "member" }),
      ),
    ).toEqual([404, "not_found"]);
    expect(
      await errorOf(addTeamMember(orgId, team, a.token, { user_id: outsider.id, role: "x" })),
    ).toEqual([404, "not_found"]);
    expect(
      await errorOf(addTeamMember(orgId, team, a.token, { user_id: b.id, role: "x" })),
    ).toEqual([403, "forbidden"]);
    expect(
      await errorOf(addTeamMember(orgId, team, owner.token, { user_id: b.id, role: "owner" })),
    ).toEqual([400, "validation_error"]);
    expect(await errorOf(addTeamMember(orgId, team, owner.token, { role: "member" }))).toEqual([
      400,
      "validation_error",
    ]);
    await joinTeam(orgId, team, owner.token, b.id, "member");
    expect(
      await errorOf(addTeamMember(orgId, team, owner.token, { user_id: b.id, role: "lead" })),
    ).toEqual([409, "already_member"]);
  });

  it("lets a Lead add only users already in the Lead's Subtree", async () => {
    const { orgId, owner, staff } = await orgWithStaff(4);
    const [lead, inside, fresh, elsewhere] = [staff[0]!, staff[1]!, staff[2]!, staff[3]!];
    const root = await createdTeamId(orgId, owner.token);
    const child = await createdTeamId(orgId, owner.token, root);
    const grandchild = await createdTeamId(orgId, owner.token, child);
    const unrelated = await createdTeamId(orgId, owner.token);
    await joinTeam(orgId, root, owner.token, lead.id, "lead");
    await joinTeam(orgId, unrelated, owner.token, lead.id, "lead");
    await joinTeam(orgId, child, owner.token, inside.id, "member");
    await joinTeam(orgId, unrelated, owner.token, elsewhere.id, "member");

    // Already in the Subtree: can be added deeper, as a lead or a member.
    const ok = await addTeamMember(orgId, grandchild, lead.token, {
      user_id: inside.id,
      role: "lead",
    });
    expect(ok.status).toBe(201);
    // First team: only an Owner.
    expect(
      (await addTeamMember(orgId, child, lead.token, { user_id: fresh.id, role: "member" })).status,
    ).toBe(403);
    // In another Subtree the Lead leads, but not this one.
    expect(
      (await addTeamMember(orgId, child, lead.token, { user_id: elsewhere.id, role: "member" }))
        .status,
    ).toBe(403);
    // `inside` now leads the grandchild and is in it already: 409, not 403.
    expect(
      (await addTeamMember(orgId, grandchild, inside.token, { user_id: inside.id, role: "member" }))
        .status,
    ).toBe(409);
    // But leading the grandchild gives no rights over its ancestors.
    expect(
      (await addTeamMember(orgId, root, inside.token, { user_id: lead.id, role: "member" })).status,
    ).toBe(403);
  });
});

describe("DELETE /api/orgs/:orgId/teams/:teamId/members/:userId", () => {
  it("lets a Lead remove within the Subtree, but never someone's last team", async () => {
    const { orgId, owner, staff } = await orgWithStaff(2);
    const [lead, user] = [staff[0]!, staff[1]!];
    const root = await createdTeamId(orgId, owner.token);
    const child = await createdTeamId(orgId, owner.token, root);
    await joinTeam(orgId, root, owner.token, lead.id, "lead");
    await joinTeam(orgId, root, owner.token, user.id, "member");
    await joinTeam(orgId, child, owner.token, user.id, "member");

    expect((await removeTeamMember(orgId, child, user.id, lead.token)).status).toBe(204);
    expect(await errorOf(removeTeamMember(orgId, root, user.id, lead.token))).toEqual([
      403,
      "forbidden",
    ]);
    // Leads can't remove themselves from their last team either.
    expect((await removeTeamMember(orgId, root, lead.id, lead.token)).status).toBe(403);
    // A Team Member can't remove anyone.
    expect((await removeTeamMember(orgId, root, lead.id, user.token)).status).toBe(403);
    expect((await removeTeamMember(orgId, root, user.id, owner.token)).status).toBe(204);
  });

  it("gives 404 for someone not in the team, even without rights", async () => {
    const { orgId, owner, staff } = await orgWithStaff(2);
    const team = await createdTeamId(orgId, owner.token);
    expect(await errorOf(removeTeamMember(orgId, team, staff[0]!.id, staff[1]!.token))).toEqual([
      404,
      "not_found",
    ]);
    expect((await removeTeamMember(orgId, team, "not-a-uuid", owner.token)).status).toBe(404);
  });

  it("removes Team Memberships when the user leaves the org", async () => {
    const { orgId, owner, staff } = await orgWithStaff(1);
    const user = staff[0]!;
    const team = await createdTeamId(orgId, owner.token);
    await joinTeam(orgId, team, owner.token, user.id, "member");
    expect((await removeMember(orgId, user.id, owner.token)).status).toBe(204);
    expect((await membersOf(orgId, team, owner.token)).items).toEqual([]);
  });
});

describe("Team concurrency", () => {
  it("two Leads removing a user from their last two teams leave them in one", async () => {
    for (let round = 0; round < 5; round++) {
      const { orgId, owner, staff } = await orgWithStaff(3);
      const [leadA, leadB, user] = [staff[0]!, staff[1]!, staff[2]!];
      const a = await createdTeamId(orgId, owner.token);
      const b = await createdTeamId(orgId, owner.token);
      await joinTeam(orgId, a, owner.token, leadA.id, "lead");
      await joinTeam(orgId, b, owner.token, leadB.id, "lead");
      await joinTeam(orgId, a, owner.token, user.id, "member");
      await joinTeam(orgId, b, owner.token, user.id, "member");

      const statuses = (
        await Promise.all([
          removeTeamMember(orgId, a, user.id, leadA.token),
          removeTeamMember(orgId, b, user.id, leadB.token),
        ])
      ).map((response) => response.status);
      expect(statuses.toSorted((x, y) => x - y)).toEqual([204, 403]);
      const left = [
        ...(await membersOf(orgId, a, owner.token)).items,
        ...(await membersOf(orgId, b, owner.token)).items,
      ].filter((member) => member.user.id === user.id);
      expect(left).toHaveLength(1);
    }
  });

  it("concurrent opposite moves never create a cycle", async () => {
    for (let round = 0; round < 5; round++) {
      const { orgId, owner } = await orgWithOwner();
      const a = await createdTeamId(orgId, owner.token);
      const b = await createdTeamId(orgId, owner.token);
      const statuses = (
        await Promise.all([
          updateTeam(orgId, a, owner.token, { parent_team_id: b }),
          updateTeam(orgId, b, owner.token, { parent_team_id: a }),
        ])
      ).map((response) => response.status);
      expect(statuses.toSorted((x, y) => x - y)).toEqual([200, 400]);
      const teams = z
        .object({ items: z.array(z.object({ parent_team_id: z.string().nullable() })) })
        .parse((await api(`/api/orgs/${orgId}/teams`, authed(owner.token))).body);
      expect(teams.items.filter((team) => team.parent_team_id === null)).toHaveLength(1);
    }
  });
});
