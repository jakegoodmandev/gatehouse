import { describe, expect, it } from "vitest";
import { z } from "zod";
import { registeredUser } from "./test/auth.ts";
import { api } from "./test/http.ts";
import { authed, createOrg, uniqueSlug } from "./test/orgs.ts";

describe("POST /api/orgs", () => {
  it("creates an org and returns 201 {org}", async () => {
    const user = await registeredUser();
    const slug = uniqueSlug();
    const response = await createOrg(user.token, { name: "Acme Events", slug });
    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      org: {
        id: expect.any(String),
        name: "Acme Events",
        slug,
        created_at: expect.stringMatching(/Z$/),
      },
    });
  });

  it("gives 401 without a token", async () => {
    const response = await api("/api/orgs", { method: "POST", body: "{}" });
    expect(response.status).toBe(401);
  });

  it("gives 409 slug_taken for a duplicate slug, also under concurrency", async () => {
    const user = await registeredUser();
    const slug = uniqueSlug();
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => createOrg(user.token, { name: "Acme", slug })),
    );
    const statuses = responses.map((r) => r.status).toSorted((a, b) => a - b);
    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    expect(responses.find((r) => r.status === 409)?.body).toMatchObject({
      error: { code: "slug_taken" },
    });
  });

  it.each([
    ["too short", "ab"],
    ["too long", "a".repeat(41)],
    ["uppercase", "Acme-events"],
    ["underscore", "acme_events"],
    ["space", "acme events"],
    ["not a string", 123],
  ])("rejects a slug that is %s with 400", async (_label, slug) => {
    const user = await registeredUser();
    const response = await createOrg(user.token, { name: "Acme", slug });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: "validation_error" } });
  });

  it("accepts 3- and 40-character slugs of letters, digits and hyphens", async () => {
    const user = await registeredUser();
    const base = uniqueSlug().slice(4); // 8 hex characters
    for (const slug of [`${base}-0-9`.padEnd(40, "x"), base.slice(0, 3)]) {
      const response = await createOrg(user.token, { name: "Acme", slug });
      // A 3-character slug may already exist from another run; only format matters here.
      expect([201, 409]).toContain(response.status);
    }
  });

  it("rejects a missing name with 400", async () => {
    const user = await registeredUser();
    const response = await createOrg(user.token, { slug: uniqueSlug() });
    expect(response.status).toBe(400);
  });

  it("makes the creator an owner", async () => {
    const user = await registeredUser();
    const created = await createOrg(user.token, { name: "Acme", slug: uniqueSlug() });
    const { org } = z.object({ org: z.object({ id: z.string() }) }).parse(created.body);
    const members = await api(`/api/orgs/${org.id}/members`, authed(user.token));
    expect(members.status).toBe(200);
    expect(members.body).toEqual({
      items: [{ user: expect.objectContaining({ id: user.id }), role: "owner" }],
      next_cursor: null,
    });
  });
});
