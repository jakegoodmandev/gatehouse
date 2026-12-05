import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { registeredUser, uniqueEmail } from "./test/auth.ts";
import { api } from "./test/http.ts";
import {
  addMember,
  authed,
  changeRole,
  createOrg,
  orgWithMember,
  orgWithOwner,
  removeMember,
  uniqueSlug,
} from "./test/orgs.ts";

const page = z.object({ items: z.array(z.unknown()), next_cursor: z.string().nullable() });
const orgBody = z.object({ org: z.object({ id: z.string() }).loose() });
const memberRoles = z.object({ items: z.array(z.object({ role: z.string() })) });

describe("GET /api/orgs", () => {
  it("lists only the caller's orgs, oldest first, each with the caller's role", async () => {
    const user = await registeredUser();
    const owned = await createOrg(user.token, { name: "Mine", slug: uniqueSlug() });
    const other = await orgWithOwner();
    await addMember(other.orgId, other.owner.token, { email: user.email, role: "staff" });
    await orgWithOwner(); // someone else's org, not listed

    const response = await api("/api/orgs", authed(user.token));
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      items: [
        { ...orgBody.parse(owned.body).org, role: "owner" },
        expect.objectContaining({ id: other.orgId, role: "staff" }),
      ],
      next_cursor: null,
    });
  });

  it("paginates with limit and cursor", async () => {
    const user = await registeredUser();
    for (let i = 0; i < 3; i++) {
      await createOrg(user.token, { name: `Org ${i}`, slug: uniqueSlug() });
    }
    const first = await api("/api/orgs?limit=2", authed(user.token));
    const firstPage = page.parse(first.body);
    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.next_cursor).toEqual(expect.any(String));
    const second = await api(
      `/api/orgs?limit=2&cursor=${encodeURIComponent(firstPage.next_cursor ?? "")}`,
      authed(user.token),
    );
    expect(second.body).toMatchObject({ items: [expect.anything()], next_cursor: null });
  });

  it("gives 401 without a token", async () => {
    expect((await api("/api/orgs")).status).toBe(401);
  });
});

describe("GET /api/orgs/{orgId}", () => {
  it("returns the org to a staff member", async () => {
    const { orgId, member } = await orgWithMember("staff");
    const response = await api(`/api/orgs/${orgId}`, authed(member.token));
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      org: { id: orgId, name: "Acme", slug: expect.any(String), created_at: expect.any(String) },
    });
  });

  it.each([
    ["a non-member", "outsider"],
    ["an unknown org", "unknown"],
    ["a non-UUID org id", "garbage"],
  ])("gives 404 not_found for %s", async (_label, kind) => {
    const { orgId } = await orgWithOwner();
    const outsider = await registeredUser();
    const id = kind === "unknown" ? randomUUID() : kind === "garbage" ? "not-a-uuid" : orgId;
    const response = await api(`/api/orgs/${id}`, authed(outsider.token));
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ error: { code: "not_found" } });
  });

  it("gives 401 before 404", async () => {
    expect((await api(`/api/orgs/${randomUUID()}`)).status).toBe(401);
  });
});

describe("non-members get 404 for anything inside an org", () => {
  it("covers the member routes, before body validation", async () => {
    const { orgId, owner } = await orgWithOwner();
    const outsider = await registeredUser();
    const responses = await Promise.all([
      api(`/api/orgs/${orgId}/members`, authed(outsider.token)),
      addMember(orgId, outsider.token, { email: "bad" }),
      changeRole(orgId, owner.id, outsider.token, { role: "nope" }),
      removeMember(orgId, owner.id, outsider.token),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({ error: { code: "not_found" } });
    }
  });
});

describe("GET /api/orgs/{orgId}/members", () => {
  it("lists {user, role} for staff too, without secrets", async () => {
    const { orgId, owner, member } = await orgWithMember("staff");
    const response = await api(`/api/orgs/${orgId}/members`, authed(member.token));
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      items: [
        {
          user: { id: owner.id, email: owner.email, name: "Owner", created_at: expect.any(String) },
          role: "owner",
        },
        {
          user: {
            id: member.id,
            email: member.email,
            name: "Member",
            created_at: expect.any(String),
          },
          role: "staff",
        },
      ],
      next_cursor: null,
    });
  });

  it("paginates", async () => {
    const { orgId, owner } = await orgWithMember("staff");
    const first = await api(`/api/orgs/${orgId}/members?limit=1`, authed(owner.token));
    const cursor = page.parse(first.body).next_cursor ?? "";
    const second = await api(
      `/api/orgs/${orgId}/members?limit=1&cursor=${encodeURIComponent(cursor)}`,
      authed(owner.token),
    );
    expect(second.body).toMatchObject({ items: [{ role: "staff" }], next_cursor: null });
  });
});

describe("POST /api/orgs/{orgId}/members", () => {
  it("adds an existing user by email in any case and returns 201 {user, role}", async () => {
    const { orgId, owner } = await orgWithOwner();
    const user = await registeredUser("Grace");
    const response = await addMember(orgId, owner.token, {
      email: user.email.toUpperCase(),
      role: "staff",
    });
    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      user: { id: user.id, email: user.email, name: "Grace", created_at: expect.any(String) },
      role: "staff",
    });
    // The new member can now see the org.
    expect((await api(`/api/orgs/${orgId}`, authed(user.token))).status).toBe(200);
  });

  it("gives 404 for an unknown email", async () => {
    const { orgId, owner } = await orgWithOwner();
    const response = await addMember(orgId, owner.token, { email: uniqueEmail(), role: "staff" });
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ error: { code: "not_found" } });
  });

  it("gives 409 already_member whatever the role", async () => {
    const { orgId, owner, member } = await orgWithMember("staff");
    for (const role of ["staff", "owner"]) {
      const response = await addMember(orgId, owner.token, { email: member.email, role });
      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ error: { code: "already_member" } });
    }
  });

  it.each([
    ["a bad role", { role: "admin" }],
    ["a malformed email", { email: "nope" }],
    ["a missing role", { role: undefined }],
  ])("gives 400 for %s", async (_label, override) => {
    const { orgId, owner } = await orgWithOwner();
    const user = await registeredUser();
    const response = await addMember(orgId, owner.token, {
      email: user.email,
      role: "staff",
      ...override,
    });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: "validation_error" } });
  });

  it("gives staff 403 forbidden, before body validation", async () => {
    const { orgId, member } = await orgWithMember("staff");
    const response = await addMember(orgId, member.token, { email: "bad" });
    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ error: { code: "forbidden" } });
  });
});

describe("PATCH /api/orgs/{orgId}/members/{userId}", () => {
  it("promotes staff to owner and returns 200 {user, role}", async () => {
    const { orgId, owner, member } = await orgWithMember("staff");
    const response = await changeRole(orgId, member.id, owner.token, { role: "owner" });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ user: { id: member.id }, role: "owner" });
    // The promoted owner can now manage members.
    const demote = await changeRole(orgId, owner.id, member.token, { role: "staff" });
    expect(demote.status).toBe(200);
  });

  it("gives 404 for a user who isn't a member, or an id that isn't a UUID", async () => {
    const { orgId, owner } = await orgWithOwner();
    const stranger = await registeredUser();
    for (const id of [stranger.id, randomUUID(), "nope"]) {
      const response = await changeRole(orgId, id, owner.token, { role: "staff" });
      expect(response.status).toBe(404);
    }
  });

  it("accepts org and user ids in uppercase", async () => {
    const { orgId, owner, member } = await orgWithMember("staff");
    const upperOrg = orgId.toUpperCase();
    const upperUser = member.id.toUpperCase();
    const patched = await changeRole(upperOrg, upperUser, owner.token, { role: "owner" });
    expect(patched.status).toBe(200);
    expect(patched.body).toMatchObject({ user: { id: member.id }, role: "owner" });
    expect((await removeMember(upperOrg, upperUser, owner.token)).status).toBe(204);
  });

  it("gives staff 403 forbidden", async () => {
    const { orgId, owner, member } = await orgWithMember("staff");
    const response = await changeRole(orgId, owner.id, member.token, { role: "staff" });
    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ error: { code: "forbidden" } });
  });

  it("gives 400 for an invalid role", async () => {
    const { orgId, owner, member } = await orgWithMember("staff");
    const response = await changeRole(orgId, member.id, owner.token, { role: "admin" });
    expect(response.status).toBe(400);
  });

  it("gives 409 last_owner when the only owner demotes themselves", async () => {
    const { orgId, owner } = await orgWithOwner();
    const response = await changeRole(orgId, owner.id, owner.token, { role: "staff" });
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ error: { code: "last_owner" } });
  });

  it("lets the only owner keep the owner role", async () => {
    const { orgId, owner } = await orgWithOwner();
    const response = await changeRole(orgId, owner.id, owner.token, { role: "owner" });
    expect(response.status).toBe(200);
  });

  it("keeps one owner when two owners demote each other at the same moment", async () => {
    for (let round = 0; round < 30; round++) {
      const { orgId, owner, member } = await orgWithMember("owner");
      const responses = await Promise.all([
        changeRole(orgId, member.id, owner.token, { role: "staff" }),
        changeRole(orgId, owner.id, member.token, { role: "staff" }),
      ]);
      const statuses = responses.map((r) => r.status).toSorted((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);
      expect(responses.find((r) => r.status === 409)?.body).toMatchObject({
        error: { code: "last_owner" },
      });
      const members = await api(`/api/orgs/${orgId}/members`, authed(owner.token));
      const roles = memberRoles.parse(members.body).items.map((m) => m.role);
      expect(roles.filter((role) => role === "owner")).toHaveLength(1);
    }
  });

  it("gives 403 to an owner who was demoted before their request arrived", async () => {
    const { orgId, owner, member } = await orgWithMember("owner");
    expect((await changeRole(orgId, member.id, owner.token, { role: "staff" })).status).toBe(200);
    const response = await changeRole(orgId, owner.id, member.token, { role: "staff" });
    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ error: { code: "forbidden" } });
  });
});

describe("DELETE /api/orgs/{orgId}/members/{userId}", () => {
  it("removes a member, who then gets 404 for the org", async () => {
    const { orgId, owner, member } = await orgWithMember("staff");
    const response = await removeMember(orgId, member.id, owner.token);
    expect(response.status).toBe(204);
    expect(response.body).toBeNull();
    expect((await api(`/api/orgs/${orgId}`, authed(member.token))).status).toBe(404);
    expect((await removeMember(orgId, member.id, owner.token)).status).toBe(404);
  });

  it("gives 409 last_owner when removing the only owner", async () => {
    const { orgId, owner } = await orgWithMember("staff");
    const response = await removeMember(orgId, owner.id, owner.token);
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ error: { code: "last_owner" } });
  });

  it("lets an owner leave when another owner remains", async () => {
    const { orgId, owner } = await orgWithMember("owner");
    expect((await removeMember(orgId, owner.id, owner.token)).status).toBe(204);
  });

  it("keeps one owner when two owners remove each other at the same moment", async () => {
    for (let round = 0; round < 30; round++) {
      const { orgId, owner, member } = await orgWithMember("owner");
      const responses = await Promise.all([
        removeMember(orgId, member.id, owner.token),
        removeMember(orgId, owner.id, member.token),
      ]);
      // The loser gets 409 if it passed the membership check before the winner committed,
      // otherwise 404: it is no longer a Member (DECISIONS.md).
      const winner = responses.findIndex((r) => r.status === 204);
      const loser = responses[1 - winner];
      expect(winner).not.toBe(-1);
      expect(loser?.body).toMatchObject({
        error: { code: loser?.status === 404 ? "not_found" : "last_owner" },
      });
      expect([404, 409]).toContain(loser?.status);

      const survivor = winner === 0 ? owner : member;
      const members = await api(`/api/orgs/${orgId}/members`, authed(survivor.token));
      expect(memberRoles.parse(members.body).items.map((m) => m.role)).toEqual(["owner"]);
    }
  });

  it("gives staff 403 forbidden", async () => {
    const { orgId, owner, member } = await orgWithMember("staff");
    const response = await removeMember(orgId, owner.id, member.token);
    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ error: { code: "forbidden" } });
  });
});
