import { Hono } from "hono";
import { z } from "zod";
import type { MemberEnv } from "../lib/http/require-member.ts";
import { readJson } from "../lib/http/body.ts";
import { ApiError } from "../lib/http/errors.ts";
import { parsePageQuery } from "../lib/pagination.ts";
import {
  createTeam,
  deleteTeam,
  getTeam,
  listTeams,
  type TeamChangeFailure,
  updateTeam,
} from "../lib/teams/teams.ts";
import { nameSchema, parseId } from "../lib/validation.ts";

/**
 * Team routes, under `/orgs/:orgId/teams`. Auth and the Member check are mounted for all
 * of /api/orgs in src/app.ts. Bodies are read loosely and each field is judged in the
 * lib's 404 → 403 → 400 order, since who may act depends on the body's parent team.
 */
export const teamRoutes = new Hono<MemberEnv>();

const looseBody = z.looseObject({});

/** A parent team id from the body: a UUID, null (root), or "missing" for a string naming nothing. */
function parentField(value: unknown): string | null | "missing" {
  if (value === null) return null;
  if (typeof value === "string") return parseId(value) ?? "missing";
  throw new ApiError("validation_error", "parent_team_id must be a team id or null.");
}

/** The name, or null when invalid (the lib reports it after the 403 check). */
const nameField = (value: unknown): string | null => {
  const parsed = nameSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
};

const TEAM_ERRORS: Record<TeamChangeFailure, () => ApiError> = {
  not_found: () => new ApiError("not_found", "Team not found."),
  parent_not_found: () => new ApiError("not_found", "Parent team not found."),
  forbidden: () => new ApiError("forbidden", "You can't manage this team."),
  validation_error: () =>
    new ApiError("validation_error", "name: Name must be 1 to 200 characters."),
  team_cycle: () =>
    new ApiError("team_cycle", "A team can't be moved under itself or one of its descendants."),
  team_too_deep: () => new ApiError("team_too_deep", "Teams nest at most 5 levels deep."),
};

teamRoutes.post("/orgs/:orgId/teams", async (c) => {
  const body = await readJson(c.req.raw, looseBody);
  const parent = parentField(body.parent_team_id ?? null);
  if (parent === "missing") throw TEAM_ERRORS.parent_not_found();
  const result = await createTeam(c.var.orgId, c.var.user.id, {
    name: nameField(body.name),
    parentTeamId: parent,
  });
  if (!result.ok) throw TEAM_ERRORS[result.code]();
  return c.json({ team: result.team }, 201);
});

teamRoutes.get("/orgs/:orgId/teams", async (c) => {
  const scope = `org-teams:${c.var.orgId}`;
  const page = parsePageQuery(c.req.query(), scope);
  return c.json(await listTeams(c.var.orgId, page, scope));
});

/** The `:teamId` team's id if it is a team of this org, or 404. */
export async function orgTeamId(orgId: string, rawTeamId: string): Promise<string> {
  const teamId = parseId(rawTeamId);
  if (!teamId || !(await getTeam(orgId, teamId))) throw TEAM_ERRORS.not_found();
  return teamId;
}

teamRoutes.patch("/orgs/:orgId/teams/:teamId", async (c) => {
  const teamId = await orgTeamId(c.var.orgId, c.req.param("teamId"));
  if (c.var.role !== "owner") throw TEAM_ERRORS.forbidden();
  const body = await readJson(c.req.raw, looseBody);
  if (body.name === undefined && body.parent_team_id === undefined) {
    throw new ApiError("validation_error", "Send name, parent_team_id or both.");
  }
  const parent = body.parent_team_id === undefined ? undefined : parentField(body.parent_team_id);
  if (parent === "missing") throw TEAM_ERRORS.parent_not_found();
  const result = await updateTeam(c.var.orgId, c.var.user.id, teamId, {
    name: body.name === undefined ? undefined : nameField(body.name),
    parentTeamId: parent,
  });
  if (!result.ok) throw TEAM_ERRORS[result.code]();
  return c.json({ team: result.team });
});

teamRoutes.delete("/orgs/:orgId/teams/:teamId", async (c) => {
  const teamId = await orgTeamId(c.var.orgId, c.req.param("teamId"));
  if (c.var.role !== "owner") throw TEAM_ERRORS.forbidden();
  const result = await deleteTeam(c.var.orgId, c.var.user.id, teamId);
  if (!result.ok) {
    if (result.code === "team_not_empty") {
      throw new ApiError("team_not_empty", "This team still has child teams or events.");
    }
    throw TEAM_ERRORS[result.code]();
  }
  return c.body(null, 204);
});
