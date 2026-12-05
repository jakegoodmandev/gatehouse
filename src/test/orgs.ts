import { randomUUID } from "node:crypto";
import { z } from "zod";
import { jsonRequest, registeredUser } from "./auth.ts";
import { api } from "./http.ts";

/** A slug no other test uses. */
export const uniqueSlug = () => `org-${randomUUID().slice(0, 8)}`;

export const authed = (token: string): RequestInit => ({
  headers: { authorization: `Bearer ${token}` },
});

export const createOrg = (token: string, body: unknown) =>
  api("/api/orgs", jsonRequest("POST", body, token));

const orgBody = z.object({ org: z.object({ id: z.string() }) });

/** Registers a user who owns a fresh org. */
export async function orgWithOwner() {
  const owner = await registeredUser("Owner");
  const response = await createOrg(owner.token, { name: "Acme", slug: uniqueSlug() });
  if (response.status !== 201) throw new Error(`create org failed: ${response.status}`);
  return { owner, orgId: orgBody.parse(response.body).org.id };
}

export const addMember = (orgId: string, token: string, body: unknown) =>
  api(`/api/orgs/${orgId}/members`, jsonRequest("POST", body, token));

export const changeRole = (orgId: string, userId: string, token: string, body: unknown) =>
  api(`/api/orgs/${orgId}/members/${userId}`, jsonRequest("PATCH", body, token));

export const removeMember = (orgId: string, userId: string, token: string) =>
  api(`/api/orgs/${orgId}/members/${userId}`, { method: "DELETE", ...authed(token) });

/** An org with an owner and a member of the given role. */
export async function orgWithMember(role: "owner" | "staff") {
  const org = await orgWithOwner();
  const member = await registeredUser("Member");
  const response = await addMember(org.orgId, org.owner.token, { email: member.email, role });
  if (response.status !== 201) throw new Error(`add member failed: ${response.status}`);
  return { ...org, member };
}
