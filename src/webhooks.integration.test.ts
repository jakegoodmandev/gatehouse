import { describe, expect, it } from "vitest";
import { api } from "./test/http.ts";
import { orgWithMember, orgWithOwner } from "./test/orgs.ts";
import {
  createWebhook,
  deleteWebhook,
  listDeliveries,
  listWebhooks,
  PUBLIC_URL,
  webhookBody,
} from "./test/webhooks.ts";

describe("webhook registration", () => {
  it("creates a webhook and shows its secret only once", async () => {
    const { owner, orgId } = await orgWithOwner();

    const created = await createWebhook(orgId, owner.token, {
      url: PUBLIC_URL,
      events: ["order.paid", "order.refunded"],
    });

    expect(created.status).toBe(201);
    const { webhook, secret } = webhookBody.parse(created.body);
    expect(webhook).toMatchObject({ url: PUBLIC_URL, events: ["order.paid", "order.refunded"] });
    expect(webhook.created_at).toMatch(/Z$/);
    expect(secret.length).toBeGreaterThanOrEqual(32);
    expect(JSON.stringify(webhook)).not.toContain(secret);

    const listed = await listWebhooks(orgId, owner.token);
    expect(listed.status).toBe(200);
    expect(listed.body).toMatchObject({ items: [{ id: webhook.id }], next_cursor: null });
    expect(listed.text).not.toContain(secret);
  });

  it("deletes a webhook", async () => {
    const { owner, orgId } = await orgWithOwner();
    const created = await createWebhook(orgId, owner.token, {
      url: PUBLIC_URL,
      events: ["order.paid"],
    });
    const { id } = webhookBody.parse(created.body).webhook;

    expect((await deleteWebhook(orgId, id, owner.token)).status).toBe(204);
    expect((await deleteWebhook(orgId, id, owner.token)).status).toBe(404);
    expect((await listDeliveries(orgId, id, owner.token)).status).toBe(404);
    expect(await listWebhooks(orgId, owner.token)).toMatchObject({ body: { items: [] } });
  });

  it("gives Unscoped Staff 403, and outsiders and other orgs 404", async () => {
    const { owner, orgId, member } = await orgWithMember("staff");
    const created = await createWebhook(orgId, owner.token, {
      url: PUBLIC_URL,
      events: ["order.paid"],
    });
    const { id } = webhookBody.parse(created.body).webhook;
    const body = { url: PUBLIC_URL, events: ["order.paid"] };

    expect((await createWebhook(orgId, member.token, body)).status).toBe(403);
    expect((await listWebhooks(orgId, member.token)).status).toBe(403);
    expect((await deleteWebhook(orgId, id, member.token)).status).toBe(403);
    expect((await listDeliveries(orgId, id, member.token)).status).toBe(403);
    // Invalid bodies from Staff are still 403 (403 before 400).
    expect((await createWebhook(orgId, member.token, { url: 1 })).status).toBe(403);

    const other = await orgWithOwner();
    expect((await deleteWebhook(other.orgId, id, other.owner.token)).status).toBe(404);
    expect((await listDeliveries(other.orgId, id, other.owner.token)).status).toBe(404);
    expect((await createWebhook(orgId, other.owner.token, body)).status).toBe(404);
    expect((await api(`/api/orgs/${orgId}/webhooks`)).status).toBe(401);
  });

  it("validates events and the url", async () => {
    const { owner, orgId } = await orgWithOwner();
    const bad = [
      { url: PUBLIC_URL, events: [] },
      { url: PUBLIC_URL, events: ["order.created"] },
      { url: PUBLIC_URL },
      { url: "not a url", events: ["order.paid"] },
      { url: "ftp://93.184.215.14/x", events: ["order.paid"] },
      { url: "file:///etc/passwd", events: ["order.paid"] },
      { url: `https://${"a".repeat(3000)}.com/`, events: ["order.paid"] },
      "nope",
    ];
    for (const body of bad) {
      const response = await createWebhook(orgId, owner.token, body);
      expect({ body, status: response.status, error: response.body }).toMatchObject({
        status: 400,
        error: { error: { code: "validation_error" } },
      });
    }
  });

  it("paginates the webhook list", async () => {
    const { owner, orgId } = await orgWithOwner();
    for (let i = 0; i < 3; i++) {
      await createWebhook(orgId, owner.token, { url: PUBLIC_URL, events: ["order.paid"] });
    }
    const first = await listWebhooks(orgId, owner.token, "?limit=2");
    const page = first.body as { items: unknown[]; next_cursor: string };
    expect(page.items).toHaveLength(2);
    const second = await listWebhooks(orgId, owner.token, `?limit=2&cursor=${page.next_cursor}`);
    expect(second.body).toMatchObject({ next_cursor: null });
    expect((second.body as { items: unknown[] }).items).toHaveLength(1);
    expect((await listWebhooks(orgId, owner.token, "?cursor=junk")).status).toBe(400);
  });
});

describe("webhook URL rules at registration", () => {
  it.each([
    "http://127.0.0.1/hook",
    "http://localhost:8080/hook",
    "http://LOCALHOST/hook",
    "http://10.0.0.5/hook",
    "http://172.20.1.1/hook",
    "http://192.168.0.10/hook",
    "http://169.254.169.254/latest/meta-data/",
    "http://metadata.google.internal/computeMetadata/v1/",
    "http://[::1]/hook",
    "http://[fd00:ec2::254]/hook",
    "http://[::ffff:127.0.0.1]/hook",
    "http://2130706433/hook",
    "http://0x7f.0.0.1/hook",
    "http://0/hook",
    "http://localtest.me/hook",
  ])("rejects %s with 400", async (url) => {
    const { owner, orgId } = await orgWithOwner();
    const response = await createWebhook(orgId, owner.token, { url, events: ["order.paid"] });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: "validation_error" } });
  });
});
