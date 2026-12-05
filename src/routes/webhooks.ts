import { Hono } from "hono";
import { z } from "zod";
import { readJson } from "../lib/http/body.ts";
import { ApiError } from "../lib/http/errors.ts";
import { assertOwner, type MemberEnv } from "../lib/http/require-member.ts";
import { parsePageQuery } from "../lib/pagination.ts";
import { parseId } from "../lib/validation.ts";
import { isRegistrableUrl, MAX_URL_LENGTH, parseWebhookUrl } from "../lib/webhooks/destination.ts";
import {
  createWebhook,
  deleteWebhook,
  listDeliveryAttempts,
  listWebhooks,
  WEBHOOK_EVENT_TYPES,
  webhookExists,
} from "../lib/webhooks/webhooks.ts";

/**
 * Webhook routes, under `/orgs/:orgId/webhooks`. Owner only. Auth and the Member check are
 * mounted in src/app.ts.
 */
export const webhookRoutes = new Hono<MemberEnv>();

const createWebhookBody = z.object({
  url: z
    .string()
    .max(MAX_URL_LENGTH)
    .refine((url) => parseWebhookUrl(url) !== null, "url must be an http or https URL."),
  events: z
    .array(z.enum(WEBHOOK_EVENT_TYPES))
    .min(1)
    .max(WEBHOOK_EVENT_TYPES.length * 4)
    .transform((events) => [...new Set(events)]),
});

webhookRoutes.post("/orgs/:orgId/webhooks", async (c) => {
  assertOwner(c);
  const body = await readJson(c.req.raw, createWebhookBody);
  const url = parseWebhookUrl(body.url);
  if (!url || !(await isRegistrableUrl(url))) {
    throw new ApiError("validation_error", "url must not point at a private address.");
  }
  const created = await createWebhook({
    orgId: c.var.orgId,
    createdBy: c.var.user.id,
    kind: "org",
    url: body.url,
    events: body.events,
  });
  return c.json(created, 201);
});

webhookRoutes.get("/orgs/:orgId/webhooks", async (c) => {
  assertOwner(c);
  const scope = `webhooks:${c.var.orgId}`;
  const page = parsePageQuery(c.req.query(), scope);
  return c.json(await listWebhooks(c.var.orgId, page, scope));
});

/** The `:webhookId` of this org, or 404. */
async function targetWebhookId(orgId: string, raw: string): Promise<string> {
  const webhookId = parseId(raw);
  if (!webhookId || !(await webhookExists(orgId, webhookId))) {
    throw new ApiError("not_found", "Webhook not found.");
  }
  return webhookId;
}

webhookRoutes.delete("/orgs/:orgId/webhooks/:webhookId", async (c) => {
  const webhookId = await targetWebhookId(c.var.orgId, c.req.param("webhookId"));
  assertOwner(c);
  if (!(await deleteWebhook(c.var.orgId, webhookId))) {
    throw new ApiError("not_found", "Webhook not found.");
  }
  return c.body(null, 204);
});

webhookRoutes.get("/orgs/:orgId/webhooks/:webhookId/deliveries", async (c) => {
  const webhookId = await targetWebhookId(c.var.orgId, c.req.param("webhookId"));
  assertOwner(c);
  const scope = `webhook-deliveries:${webhookId}`;
  const page = parsePageQuery(c.req.query(), scope);
  return c.json(await listDeliveryAttempts(webhookId, page, scope));
});
