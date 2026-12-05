import { z } from "zod";
import { jsonRequest } from "./auth.ts";
import { api } from "./http.ts";
import { authed } from "./orgs.ts";

export const createWebhook = (orgId: string, token: string, body: unknown) =>
  api(`/api/orgs/${orgId}/webhooks`, jsonRequest("POST", body, token));

export const listWebhooks = (orgId: string, token: string, query = "") =>
  api(`/api/orgs/${orgId}/webhooks${query}`, authed(token));

export const deleteWebhook = (orgId: string, webhookId: string, token: string) =>
  api(`/api/orgs/${orgId}/webhooks/${webhookId}`, { method: "DELETE", ...authed(token) });

export const listDeliveries = (orgId: string, webhookId: string, token: string, query = "") =>
  api(`/api/orgs/${orgId}/webhooks/${webhookId}/deliveries${query}`, authed(token));

export const webhookBody = z.object({
  webhook: z.object({
    id: z.string(),
    url: z.string(),
    events: z.array(z.string()),
    created_at: z.string(),
  }),
  secret: z.string(),
});

/** A public-looking URL that is never contacted in tests that don't deliver. */
export const PUBLIC_URL = "https://93.184.215.14/hooks";
