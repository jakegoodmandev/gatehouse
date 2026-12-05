import { Hono } from "hono";
import { z } from "zod";
import { readJson } from "../lib/http/body.ts";
import { ApiError } from "../lib/http/errors.ts";
import { assertOwner, type MemberEnv } from "../lib/http/require-member.ts";
import { parsePageQuery } from "../lib/pagination.ts";
import {
  addTeamMember,
  listTeamMembers,
  removeTeamMember,
  type TeamRole,
} from "../lib/teams/members.ts";
import {
  createTeam,
  deleteTeam,
  getTeam,
  listTeams,
  mightManageTeams,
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

/** A parent team id from the body: a UUID or null (root). A non-UUID string names no team: 404. */
function parentField(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value === "string") {
    const id = parseId(value);
    if (!id) throw TEAM_ERRORS.parent_not_found();
    return id;
  }
  throw new ApiError("validation_error", "parent_team_id must be a team id or null.");
}

/** The name, or null when invalid (the lib reports it after the 403 check). */
const nameField = (value: unknown): string | null => {
  const parsed = nameSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
};

/**
 * Runs `parse`, but when it fails with 400 or 413 and the caller couldn't manage any team here
 * anyway, answers 403 instead, keeping 403 before 400 for bodies too broken to judge.
 */
async function forbiddenBeforeInvalid<T>(
  c: { var: { orgId: string; user: { id: string } } },
  teamId: string | null,
  parse: () => Promise<T>,
): Promise<T> {
  try {
    return await parse();
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.code === "validation_error" || error.code === "payload_too_large") &&
      !(await mightManageTeams(c.var.orgId, c.var.user.id, teamId))
    ) {
      throw TEAM_ERRORS.forbidden();
    }
    throw error;
  }
}

teamRoutes.post("/orgs/:orgId/teams", async (c) => {
  const { body, parent } = await forbiddenBeforeInvalid(c, null, async () => {
    const raw = await readJson(c.req.raw, looseBody);
    return { body: raw, parent: parentField(raw.parent_team_id ?? null) };
  });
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
  // The body is read before the Owner check, since an unknown parent is 404 before any
  // 403. A body too broken to judge is 403 for anyone but an Owner.
  let body: z.output<typeof looseBody>;
  let parent: string | null | undefined;
  try {
    body = await readJson(c.req.raw, looseBody);
    parent = body.parent_team_id === undefined ? undefined : parentField(body.parent_team_id);
    if (body.name === undefined && parent === undefined) {
      throw new ApiError("validation_error", "Send name, parent_team_id or both.");
    }
  } catch (error) {
    if (error instanceof ApiError && error.code === "validation_error") assertOwner(c);
    throw error;
  }
  const result = await updateTeam(c.var.orgId, c.var.user.id, teamId, {
    name: body.name === undefined ? undefined : nameField(body.name),
    parentTeamId: parent,
  });
  if (!result.ok) throw TEAM_ERRORS[result.code]();
  return c.json({ team: result.team });
});

teamRoutes.delete("/orgs/:orgId/teams/:teamId", async (c) => {
  const teamId = await orgTeamId(c.var.orgId, c.req.param("teamId"));
  assertOwner(c);
  const result = await deleteTeam(c.var.orgId, c.var.user.id, teamId);
  if (!result.ok) {
    if (result.code === "team_not_empty") {
      throw new ApiError("team_not_empty", "This team still has child teams or events.");
    }
    throw TEAM_ERRORS[result.code]();
  }
  return c.body(null, 204);
});

teamRoutes.get("/orgs/:orgId/teams/:teamId/members", async (c) => {
  const teamId = await orgTeamId(c.var.orgId, c.req.param("teamId"));
  const scope = `team-members:${teamId}`;
  const page = parsePageQuery(c.req.query(), scope);
  return c.json(await listTeamMembers(teamId, page, scope));
});

const memberNotFound = () => new ApiError("not_found", "Member not found.");
const cantManage = () =>
  new ApiError("forbidden", "Only owners, or Leads within their Subtree, can change this.");

teamRoutes.post("/orgs/:orgId/teams/:teamId/members", async (c) => {
  const teamId = await orgTeamId(c.var.orgId, c.req.param("teamId"));
  const body = await forbiddenBeforeInvalid(c, teamId, async () => {
    const raw = await readJson(c.req.raw, looseBody);
    if (typeof raw.user_id !== "string") {
      throw new ApiError("validation_error", "user_id must be a user id.");
    }
    return { user_id: raw.user_id, role: raw.role };
  });
  const userId = parseId(body.user_id);
  if (!userId) throw memberNotFound();
  const role: TeamRole | null = body.role === "lead" || body.role === "member" ? body.role : null;
  const result = await addTeamMember(c.var.orgId, c.var.user.id, teamId, userId, role);
  if (!result.ok) {
    switch (result.code) {
      case "not_found":
        throw memberNotFound();
      case "forbidden":
        throw cantManage();
      case "validation_error":
        throw new ApiError("validation_error", "role must be lead or member.");
      case "already_member":
        throw new ApiError("already_member", "This user is already in this team.");
    }
  }
  return c.json(result.membership, 201);
});

teamRoutes.delete("/orgs/:orgId/teams/:teamId/members/:userId", async (c) => {
  const teamId = await orgTeamId(c.var.orgId, c.req.param("teamId"));
  const userId = parseId(c.req.param("userId"));
  if (!userId) throw memberNotFound();
  const result = await removeTeamMember(c.var.orgId, c.var.user.id, teamId, userId);
  if (!result.ok) throw result.code === "forbidden" ? cantManage() : memberNotFound();
  return c.body(null, 204);
});
