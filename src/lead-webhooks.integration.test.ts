import { describe, expect, it } from "vitest";
import { z } from "zod";
import { registeredUser } from "./test/auth.ts";
import { addMember, orgWithOwner } from "./test/orgs.ts";
import { createdTeamId, joinTeam } from "./test/teams.ts";
import { createWebhook, PUBLIC_URL } from "./test/webhooks.ts";

const createdWebhook = z.object({
  webhook: z.object({ id: z.string(), kind: z.string(), created_by: z.string() }),
});

const hookBody = { url: PUBLIC_URL, events: ["order.paid"] };

/** An org with a team, and a Staff member who leads it. */
async function orgWithLead() {
  const { owner, orgId } = await orgWithOwner();
  const teamId = await createdTeamId(orgId, owner.token);
  const staff = async () => {
    const user = await registeredUser("Staff");
    const added = await addMember(orgId, owner.token, { email: user.email, role: "staff" });
    if (added.status !== 201) throw new Error(`add member failed: ${added.status}`);
    return user;
  };
  const lead = await staff();
  await joinTeam(orgId, teamId, owner.token, lead.id, "lead");
  return { owner, orgId, teamId, lead, staff };
}

describe("Lead Webhooks", () => {
  it("lets a Lead of a team with no events create a Lead Webhook", async () => {
    const { orgId, lead } = await orgWithLead();

    const created = await createWebhook(orgId, lead.token, hookBody);

    expect(created.status).toBe(201);
    expect(createdWebhook.parse(created.body).webhook).toMatchObject({
      kind: "lead",
      created_by: lead.id,
    });
  });

  it("gives an Owner an Org Webhook, even one who also leads a team", async () => {
    const { owner, orgId, teamId } = await orgWithLead();
    await joinTeam(orgId, teamId, owner.token, owner.id, "lead");

    const created = await createWebhook(orgId, owner.token, hookBody);

    expect(created.status).toBe(201);
    expect(createdWebhook.parse(created.body).webhook.kind).toBe("org");
  });
});
