import { z } from "zod";
import { jsonRequest } from "./auth.ts";
import { api } from "./http.ts";
import { authed } from "./orgs.ts";

export const createTeam = (orgId: string, token: string, body: unknown) =>
  api(`/api/orgs/${orgId}/teams`, jsonRequest("POST", body, token));

export const updateTeam = (orgId: string, teamId: string, token: string, body: unknown) =>
  api(`/api/orgs/${orgId}/teams/${teamId}`, jsonRequest("PATCH", body, token));

export const deleteTeam = (orgId: string, teamId: string, token: string) =>
  api(`/api/orgs/${orgId}/teams/${teamId}`, { method: "DELETE", ...authed(token) });

export const addTeamMember = (orgId: string, teamId: string, token: string, body: unknown) =>
  api(`/api/orgs/${orgId}/teams/${teamId}/members`, jsonRequest("POST", body, token));

export const removeTeamMember = (orgId: string, teamId: string, userId: string, token: string) =>
  api(`/api/orgs/${orgId}/teams/${teamId}/members/${userId}`, {
    method: "DELETE",
    ...authed(token),
  });

const teamBody = z.object({ team: z.object({ id: z.string() }) });

/** Creates a team (a root team unless `parentTeamId` is given) and returns its id. */
export async function createdTeamId(
  orgId: string,
  token: string,
  parentTeamId: string | null = null,
  name = "Team",
) {
  const response = await createTeam(orgId, token, { name, parent_team_id: parentTeamId });
  if (response.status !== 201) throw new Error(`create team failed: ${response.status}`);
  return teamBody.parse(response.body).team.id;
}

/** Adds a user to a team, failing the test setup on anything but 201. */
export async function joinTeam(
  orgId: string,
  teamId: string,
  token: string,
  userId: string,
  role: "lead" | "member",
) {
  const response = await addTeamMember(orgId, teamId, token, { user_id: userId, role });
  if (response.status !== 201) throw new Error(`add team member failed: ${response.status}`);
}
