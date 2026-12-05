import { Hono } from "hono";
import { z } from "zod";
import { readJson } from "../lib/http/body.ts";
import { ApiError } from "../lib/http/errors.ts";
import { requireAuth } from "../lib/http/require-auth.ts";
import { assertOwner, type MemberEnv, requireMember } from "../lib/http/require-member.ts";
import {
  addMember,
  changeMemberRole,
  isMember,
  listMembers,
  type MemberChangeFailure,
  removeMember,
} from "../lib/orgs/members.ts";
import { createOrg, getOrg, listOrgsForUser } from "../lib/orgs/orgs.ts";
import { parsePageQuery } from "../lib/pagination.ts";
import { emailSchema, isId, nameSchema, roleSchema, slugSchema } from "../lib/validation.ts";
import { orgEventRoutes } from "./events.ts";

export const orgRoutes = new Hono<MemberEnv>();

// In Hono `/x/*` also matches `/x`, so these two cover the bare paths too.
orgRoutes.use("/orgs/*", requireAuth);
orgRoutes.use("/orgs/:orgId/*", requireMember);

// Everything under an org shares the checks above.
orgRoutes.route("/", orgEventRoutes);

const createOrgBody = z.object({ name: nameSchema, slug: slugSchema });

orgRoutes.post("/orgs", async (c) => {
  const body = await readJson(c.req.raw, createOrgBody);
  const result = await createOrg(c.var.user.id, body);
  if (!result.ok) throw new ApiError(result.code, "This slug is already taken.");
  return c.json({ org: result.org }, 201);
});

orgRoutes.get("/orgs", async (c) => {
  const scope = `orgs:${c.var.user.id}`;
  const page = parsePageQuery(c.req.query(), scope);
  return c.json(await listOrgsForUser(c.var.user.id, page, scope));
});

orgRoutes.get("/orgs/:orgId", async (c) => {
  const org = await getOrg(c.var.orgId);
  if (!org) throw new ApiError("not_found", "Organization not found.");
  return c.json({ org });
});

orgRoutes.get("/orgs/:orgId/members", async (c) => {
  const scope = `org-members:${c.var.orgId}`;
  const page = parsePageQuery(c.req.query(), scope);
  return c.json(await listMembers(c.var.orgId, page, scope));
});

const addMemberBody = z.object({ email: emailSchema, role: roleSchema });

orgRoutes.post("/orgs/:orgId/members", async (c) => {
  assertOwner(c);
  const body = await readJson(c.req.raw, addMemberBody);
  const result = await addMember(c.var.orgId, c.var.user.id, body.email, body.role);
  if (!result.ok) {
    if (result.code === "already_member") {
      throw new ApiError("already_member", "This user is already a member.");
    }
    throw result.code === "forbidden"
      ? new ApiError("forbidden", "Only owners can do this.")
      : new ApiError("not_found", "No user has this email.");
  }
  return c.json(result.member, 201);
});

/** The `:userId` Member, or 404. Runs before the owner check: the order is 404 → 403. */
async function targetMemberId(c: { req: { param: (name: "userId") => string } }, orgId: string) {
  const userId = c.req.param("userId");
  if (!isId(userId) || !(await isMember(orgId, userId))) {
    throw new ApiError("not_found", "Member not found.");
  }
  return userId;
}

const changeRoleBody = z.object({ role: roleSchema });

orgRoutes.patch("/orgs/:orgId/members/:userId", async (c) => {
  const userId = await targetMemberId(c, c.var.orgId);
  assertOwner(c);
  const body = await readJson(c.req.raw, changeRoleBody);
  const result = await changeMemberRole(c.var.orgId, c.var.user.id, userId, body.role);
  if (!result.ok) throw memberChangeError(result.code);
  return c.json(result.member);
});

orgRoutes.delete("/orgs/:orgId/members/:userId", async (c) => {
  const userId = await targetMemberId(c, c.var.orgId);
  assertOwner(c);
  const result = await removeMember(c.var.orgId, c.var.user.id, userId);
  if (!result.ok) throw memberChangeError(result.code);
  return c.body(null, 204);
});

const MEMBER_CHANGE_ERRORS: Record<MemberChangeFailure, () => ApiError> = {
  last_owner: () => new ApiError("last_owner", "An organization must keep at least one owner."),
  forbidden: () => new ApiError("forbidden", "Only owners can do this."),
  not_found: () => new ApiError("not_found", "Member not found."),
};

const memberChangeError = (code: MemberChangeFailure): ApiError => MEMBER_CHANGE_ERRORS[code]();
