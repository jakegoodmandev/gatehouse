import { type Context, Hono } from "hono";
import { z } from "zod";
import type { MemberEnv } from "../lib/http/require-member.ts";
import { readJson } from "../lib/http/body.ts";
import { ApiError } from "../lib/http/errors.ts";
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
  type WebhookViewer,
} from "../lib/webhooks/webhooks.ts";

/**
 * Webhook routes, under `/orgs/:orgId/webhooks`, for Owners and Leads (DECISIONS "Teams").
 * Auth and the Member check are mounted in src/app.ts.
 */
export const webhookRoutes = new Hono<MemberEnv>();

/**
 * The caller as a WebhookViewer, or 403: Owners see every Webhook, Leads (a `lead` Team
 * Membership, whether or not their teams have Events) their own Lead Webhooks. Other
 * Staff, Unscoped Staff included, lead nothing.
 */
function webhookViewer(c: Context<MemberEnv>): WebhookViewer {
  if (c.var.role === "owner") return { owner: true };
  const { led } = c.var.eventScope;
  // A non-owner's led Subtrees include each team they lead, so non-empty means a Lead.
  if (led !== "all" && led.length > 0) return { owner: false, leadId: c.var.user.id };
  throw new ApiError("forbidden", "Only owners and team leads can manage webhooks.");
}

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
  const viewer = webhookViewer(c);
  const body = await readJson(c.req.raw, createWebhookBody);
  const url = parseWebhookUrl(body.url);
  if (!url || !(await isRegistrableUrl(url))) {
    throw new ApiError("validation_error", "url must not point at a private address.");
  }
  const created = await createWebhook({
    orgId: c.var.orgId,
    createdBy: c.var.user.id,
    kind: viewer.owner ? "org" : "lead",
    url: body.url,
    events: body.events,
  });
  return c.json(created, 201);
});

webhookRoutes.get("/orgs/:orgId/webhooks", async (c) => {
  const viewer = webhookViewer(c);
  const scope = `webhooks:${c.var.orgId}${viewer.owner ? "" : `:lead:${viewer.leadId}`}`;
  const page = parsePageQuery(c.req.query(), scope);
  return c.json(await listWebhooks(c.var.orgId, viewer, page, scope));
});

/**
 * The `:webhookId` of this org that the caller sees, with the caller as a viewer. A
 * Webhook of another org is 404 for anyone, then Staff who lead nothing get 403, then a
 * Lead gets 404 for any Webhook that isn't one of their Lead Webhooks.
 */
async function targetWebhook(c: Context<MemberEnv>) {
  const webhookId = parseId(c.req.param("webhookId") ?? "");
  if (!webhookId || !(await webhookExists(c.var.orgId, webhookId))) {
    throw new ApiError("not_found", "Webhook not found.");
  }
  const viewer = webhookViewer(c);
  if (!viewer.owner && !(await webhookExists(c.var.orgId, webhookId, viewer))) {
    throw new ApiError("not_found", "Webhook not found.");
  }
  return { webhookId, viewer };
}

webhookRoutes.delete("/orgs/:orgId/webhooks/:webhookId", async (c) => {
  const { webhookId, viewer } = await targetWebhook(c);
  if (!(await deleteWebhook(c.var.orgId, webhookId, viewer))) {
    throw new ApiError("not_found", "Webhook not found.");
  }
  return c.body(null, 204);
});

webhookRoutes.get("/orgs/:orgId/webhooks/:webhookId/deliveries", async (c) => {
  const { webhookId } = await targetWebhook(c);
  const scope = `webhook-deliveries:${webhookId}`;
  const page = parsePageQuery(c.req.query(), scope);
  return c.json(await listDeliveryAttempts(webhookId, page, scope));
});
