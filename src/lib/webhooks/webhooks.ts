import { randomBytes } from "node:crypto";
import { db, type Sql } from "../../db/client.ts";
import { afterCursor, sortKey } from "../../db/pagination.ts";
import { buildPage, type Page, type PageRequest } from "../pagination.ts";

/** The occurrence types a Webhook can subscribe to (SPEC "Event types"). */
export const WEBHOOK_EVENT_TYPES = [
  "order.paid",
  "order.refunded",
  "ticket.checked_in",
  "waitlist.promoted",
  "event.cancelled",
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

/** `org` for a Webhook an Owner created, `lead` for one a non-owner Lead created. */
export type WebhookKind = "org" | "lead";

/** A Webhook as returned by the API: never with its secret. */
export type Webhook = {
  id: string;
  org_id: string;
  url: string;
  events: string[];
  kind: WebhookKind;
  created_by: string;
  created_at: string;
};

type WebhookRow = Omit<Webhook, "created_at"> & { created_at: Date };

const WEBHOOK_COLUMNS = ["id", "org_id", "url", "events", "kind", "created_by", "created_at"];

const toWebhook = (row: WebhookRow): Webhook => ({
  ...row,
  created_at: row.created_at.toISOString(),
});

/** A Webhook secret: 256 random bits, hex, prefixed so it is easy to spot if leaked. */
const newSecret = () => `whsec_${randomBytes(32).toString("hex")}`;

export type CreateWebhookInput = {
  orgId: string;
  createdBy: string;
  kind: WebhookKind;
  url: string;
  events: readonly WebhookEventType[];
};

/** Registers a Webhook and returns it with its secret, which is shown only this once. */
export async function createWebhook(
  input: CreateWebhookInput,
): Promise<{ webhook: Webhook; secret: string }> {
  const secret = newSecret();
  const sql = db();
  const [row] = await sql<WebhookRow[]>`
    INSERT INTO webhooks (org_id, created_by, kind, url, events, secret)
    VALUES (${input.orgId}, ${input.createdBy}, ${input.kind}, ${input.url},
      ${[...input.events]}::text[], ${secret})
    RETURNING ${sql(WEBHOOK_COLUMNS)}`;
  if (!row) throw new Error("webhook insert returned no row");
  return { webhook: toWebhook(row), secret };
}

/**
 * Whose Webhooks a caller may see and delete: an Owner sees every Webhook of the org, a
 * Lead only the Lead Webhooks they created, not an Org Webhook they made before being
 * demoted.
 */
export type WebhookViewer = { owner: true } | { owner: false; leadId: string };

const visibleTo = (sql: Sql, viewer: WebhookViewer) =>
  viewer.owner ? sql`` : sql`AND created_by = ${viewer.leadId} AND kind = 'lead'`;

/** A page of the Webhooks of an Organization that `viewer` sees, oldest first. */
export async function listWebhooks(
  orgId: string,
  viewer: WebhookViewer,
  page: PageRequest,
  scope: string,
): Promise<Page<Webhook>> {
  const sql = db();
  const rows = await sql<(WebhookRow & { sort_us: number })[]>`
    SELECT ${sql(WEBHOOK_COLUMNS)}, ${sortKey(sql)}
    FROM webhooks
    WHERE org_id = ${orgId} ${visibleTo(sql, viewer)} ${afterCursor(sql, page.after)}
    ORDER BY created_at, id
    LIMIT ${page.limit + 1}`;
  const built = buildPage(rows, page.limit, scope);
  return { next_cursor: built.next_cursor, items: built.items.map(toWebhook) };
}

/** True when the Webhook exists in this Organization and, if given, `viewer` sees it. */
export async function webhookExists(
  orgId: string,
  webhookId: string,
  viewer: WebhookViewer = { owner: true },
): Promise<boolean> {
  const sql = db();
  const [row] = await sql`
    SELECT 1 FROM webhooks
    WHERE id = ${webhookId} AND org_id = ${orgId} ${visibleTo(sql, viewer)}`;
  return row !== undefined;
}

/**
 * Deletes a Webhook that `viewer` sees, with its Deliveries and Delivery Attempts. A
 * Delivery being sent right now still finishes its request, but nothing is recorded for
 * it. False if not found.
 */
export async function deleteWebhook(
  orgId: string,
  webhookId: string,
  viewer: WebhookViewer,
): Promise<boolean> {
  const sql = db();
  const deleted = await sql`
    DELETE FROM webhooks
    WHERE id = ${webhookId} AND org_id = ${orgId} ${visibleTo(sql, viewer)}
    RETURNING id`;
  return deleted.length === 1;
}

/** A Delivery Attempt as returned by the API. */
export type DeliveryAttempt = {
  id: string;
  /** The Delivery's `id`, as sent in the body: the occurrence's id. */
  delivery_id: string;
  type: string;
  attempt: number;
  status_code: number | null;
  created_at: string;
};

type AttemptRow = Omit<DeliveryAttempt, "created_at"> & { created_at: Date; sort_us: number };

/** A page of a Webhook's Delivery Attempts, oldest first. */
export async function listDeliveryAttempts(
  webhookId: string,
  page: PageRequest,
  scope: string,
): Promise<Page<DeliveryAttempt>> {
  const sql = db();
  const rows = await sql<AttemptRow[]>`
    SELECT a.id, d.occurrence_id AS delivery_id, d.type, a.attempt, a.status_code,
      a.created_at, ${sortKey(sql, "a.created_at")}
    FROM webhook_delivery_attempts a JOIN webhook_deliveries d ON d.id = a.delivery_id
    WHERE a.webhook_id = ${webhookId} ${afterCursor(sql, page.after, "a")}
    ORDER BY a.created_at, a.id
    LIMIT ${page.limit + 1}`;
  const built = buildPage(rows, page.limit, scope);
  return {
    next_cursor: built.next_cursor,
    items: built.items.map((row) => ({ ...row, created_at: row.created_at.toISOString() })),
  };
}
