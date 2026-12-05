import { describe, expect, it } from "vitest";
import { api } from "./test/http.ts";
import { authed, orgWithOwner } from "./test/orgs.ts";
import { createTeam } from "./test/teams.ts";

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
      items: [(response.body as { team: unknown }).team],
      next_cursor: null,
    });
  });
});
